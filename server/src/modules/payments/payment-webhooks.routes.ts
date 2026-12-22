import crypto from "node:crypto";
import { Router, type Request } from "express";
import { pool } from "../../database/pool.js";
import { AppError } from "../../errors/AppError.js";
import { ok } from "../../utils/response.js";
import { asyncHandler } from "../../controllers/api.controller.js";

export const paymentWebhooksRouter = Router();

function verifySignature(req: Request, secret: string, header: string): void {
  const supplied = req.header(header);
  if (!secret || !supplied) throw new AppError(401, "Webhook signature required");
  const bodyHash = crypto.createHmac("sha256", secret).update(JSON.stringify(req.body)).digest("hex");
  const actual = Buffer.from(supplied.replace(/^sha256=/, ""), "hex");
  const expected = Buffer.from(bodyHash, "hex");
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
    throw new AppError(401, "Invalid webhook signature");
  }
}

async function receiveWebhook(req: Request, provider: "MTN" | "AIRTEL", secretHeader: string) {
  const secret = process.env[provider === "MTN" ? "MTN_WEBHOOK_SECRET" : "AIRTEL_WEBHOOK_SECRET"];
  if (!secret) throw new AppError(503, "Webhook provider is not configured");
  verifySignature(req, secret, secretHeader);
  const eventKey = String(req.body.eventId ?? req.body.referenceId ?? req.body.transactionId ?? "");
  if (!eventKey) throw new AppError(400, "Webhook event identifier is required");
  const payloadHash = crypto.createHash("sha256").update(JSON.stringify(req.body)).digest("hex");
  try {
    await pool.execute(
      "INSERT INTO payment_webhook_events(provider,event_key,payload_hash,status) VALUES(?,?,?, 'RECEIVED')",
      [provider,eventKey,payloadHash],
    );
  } catch (error) {
    if ((error as { code?: string }).code === "ER_DUP_ENTRY") {
      return { duplicate: true };
    }
    throw error;
  }
  return { duplicate: false };
}

paymentWebhooksRouter.post(
  "/mtn",
  asyncHandler(async (req, res) => {
    const result = await receiveWebhook(req, "MTN", "x-mtn-signature");
    ok(res, result, result.duplicate ? "Duplicate webhook ignored" : "Webhook accepted");
  }),
);

paymentWebhooksRouter.post(
  "/airtel",
  asyncHandler(async (req, res) => {
    const result = await receiveWebhook(req, "AIRTEL", "x-airtel-signature");
    ok(res, result, result.duplicate ? "Duplicate webhook ignored" : "Webhook accepted");
  }),
);
