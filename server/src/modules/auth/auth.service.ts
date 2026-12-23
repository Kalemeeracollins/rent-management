import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { verify as verifyArgon2id } from "@node-rs/argon2";
import jwt from "jsonwebtoken";
import { pool } from "../../database/pool.js";
import { env } from "../../config/env.js";
import { AppError } from "../../errors/AppError.js";
import { audit } from "../../services/audit.service.js";
import { findUserByEmail, getMfaSecret, revokeRefreshToken, updateLastLogin } from "./auth.repository.js";
import { decryptMfaSecret, verifyMfaToken } from "./mfa.js";
import type { AuthClaims } from "./auth.types.js";

export async function authenticateUser(
  email: string,
  password: string,
  mfaToken?: string,
  ip?: string,
) {
  const user = await findUserByEmail(email);
  const passwordValid = user
    ? user.password_hash.startsWith("$argon2")
      ? await verifyArgon2id(user.password_hash, password)
      : await bcrypt.compare(password, user.password_hash)
    : false;
  if (
    !user ||
    user.status !== "ACTIVE" ||
    !passwordValid
  ) {
    await audit(
      undefined,
      "LOGIN_FAILED",
      "AUTH",
      undefined,
      "Failed login attempt",
      ip,
    );
    throw new AppError(401, "Invalid email or password");
  }

  if (user.mfa_enabled_at) {
    if (!mfaToken || !user.mfa_secret || !(await verifyMfaToken(decryptMfaSecret(user.mfa_secret), mfaToken))) {
      throw new AppError(401, "MFA verification required");
    }
  }

  await updateLastLogin(user.id);
  await audit(user.id, "LOGIN", "AUTH", user.id, "User logged in", ip);
  const claims: AuthClaims = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    organizationId: Number(user.organization_id),
    buildingId: user.organization_building_id ?? null,
    assignedBuildingId: user.assigned_building_id ?? null,
  };
  return {
    token: jwt.sign(claims, env.jwtSecret, { expiresIn: env.accessTokenExpiresIn as jwt.SignOptions["expiresIn"] }),
    refreshToken: await createRefreshSession(claims, ip),
    user: claims,
  };
}

function hashRefreshToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

async function createRefreshSession(claims: AuthClaims, ip?: string) {
  const token = crypto.randomBytes(48).toString("base64url");
  await pool.execute(
    "INSERT INTO refresh_sessions(id,organization_id,user_id,token_hash,ip_address,expires_at) VALUES(UUID(),?,?,?,?,DATE_ADD(NOW(),INTERVAL 30 DAY))",
    [claims.organizationId, claims.id, hashRefreshToken(token), ip ?? null],
  );
  return token;
}

export async function refreshAccessToken(refreshToken: string, ip?: string) {
  const tokenHash = hashRefreshToken(refreshToken);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[session]] = (await connection.execute(
      `SELECT rs.id,rs.user_id,rs.organization_id,u.name,u.email,m.role
       FROM refresh_sessions rs
       INNER JOIN users u ON u.id=rs.user_id AND u.status='ACTIVE'
       INNER JOIN organization_memberships m ON m.user_id=u.id AND m.organization_id=rs.organization_id AND m.status='ACTIVE'
       INNER JOIN organizations o ON o.id=rs.organization_id AND o.status='ACTIVE'
       WHERE rs.token_hash=? AND rs.revoked_at IS NULL AND rs.expires_at>NOW() FOR UPDATE`,
      [tokenHash],
    )) as unknown as [[{ id: string; user_id: number; organization_id: number; name: string; email: string; role: AuthClaims["role"] }?], unknown];
    if (!session) throw new AppError(401, "Invalid or expired refresh token");
    await connection.execute("UPDATE refresh_sessions SET revoked_at=NOW() WHERE id=?", [session.id]);
    const claims: AuthClaims = {
      id: session.user_id,
      name: session.name,
      email: session.email,
      role: session.role,
      organizationId: session.organization_id,
      buildingId: null,
      assignedBuildingId: null,
    };
    const newToken = crypto.randomBytes(48).toString("base64url");
    await connection.execute(
      "INSERT INTO refresh_sessions(id,organization_id,user_id,token_hash,ip_address,expires_at) VALUES(UUID(),?,?,?,?,DATE_ADD(NOW(),INTERVAL 30 DAY))",
      [claims.organizationId, claims.id, hashRefreshToken(newToken), ip ?? null],
    );
    await connection.commit();
    return { token: jwt.sign(claims, env.jwtSecret, { expiresIn: env.accessTokenExpiresIn as jwt.SignOptions["expiresIn"] }), refreshToken: newToken, user: claims };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function logoutRefreshToken(refreshToken?: string) {
  if (refreshToken) await revokeRefreshToken(hashRefreshToken(refreshToken));
}
