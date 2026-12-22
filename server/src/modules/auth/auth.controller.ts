import type { RequestHandler } from "express";
import { audit } from "../../services/audit.service.js";
import { ok } from "../../utils/response.js";
import { authenticateUser, logoutRefreshToken, refreshAccessToken } from "./auth.service.js";
import { enableMfa, getMfaSecret, saveMfaSecret } from "./auth.repository.js";
import { encryptMfaSecret, newMfaEnrollment, decryptMfaSecret, verifyMfaToken } from "./mfa.js";
import { AppError } from "../../errors/AppError.js";

export const login: RequestHandler = async (req, res) => {
  ok(
    res,
    await authenticateUser(req.body.email, req.body.password, req.body.mfaToken, req.ip),
    "Login successful",
  );
};

export const me: RequestHandler = (req, res) => ok(res, req.user);

export const logout: RequestHandler = async (req, res) => {
  await logoutRefreshToken(req.body?.refreshToken);
  await audit(
    req.user?.id,
    "LOGOUT",
    "AUTH",
    req.user?.id,
    "User logged out",
    req.ip,
  );
  ok(res, null, "Logged out successfully");
};

export const refresh: RequestHandler = async (req, res) => {
  ok(res, await refreshAccessToken(req.body.refreshToken, req.ip), "Token refreshed");
};

export const mfaSetup: RequestHandler = async (req, res) => {
  const enrollment = newMfaEnrollment(req.user!.email);
  await saveMfaSecret(req.user!.id, req.user!.organizationId, encryptMfaSecret(enrollment.secret));
  ok(res, { uri: enrollment.uri }, "MFA enrollment created. Verify a token to enable it.");
};

export const mfaVerify: RequestHandler = async (req, res) => {
  const record = await getMfaSecret(req.user!.id, req.user!.organizationId);
  if (!record) throw new AppError(404, "MFA enrollment not found");
  const secret = decryptMfaSecret(Buffer.from(record.secret_ciphertext));
  if (!(await verifyMfaToken(secret, req.body.token))) throw new AppError(422, "Invalid MFA token");
  await enableMfa(req.user!.id, req.user!.organizationId);
  ok(res, { enabled: true }, "MFA enabled");
};
