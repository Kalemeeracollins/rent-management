import { pool } from "../../database/pool.js";
import type { AuthUser } from "./auth.types.js";

export async function findUserByEmail(
  email: string,
): Promise<AuthUser | undefined> {
  const [rows] = await pool.execute(
    `SELECT u.id,u.name,u.email,u.password_hash,m.role,u.status,m.organization_id,
            ms.secret_ciphertext AS mfa_secret, ms.enabled_at AS mfa_enabled_at
     FROM users u
     INNER JOIN organization_memberships m ON m.user_id=u.id AND m.status='ACTIVE'
     INNER JOIN organizations o ON o.id=m.organization_id AND o.status='ACTIVE'
     LEFT JOIN mfa_secrets ms ON ms.user_id=u.id
     WHERE u.email=? AND u.status='ACTIVE' LIMIT 1`,
    [email.toLowerCase()],
  );
  return (rows as AuthUser[])[0];
}

export async function saveMfaSecret(userId: number, organizationId: number, secret: Buffer) {
  await pool.execute(
    `INSERT INTO mfa_secrets(user_id,organization_id,secret_ciphertext,enabled_at)
     VALUES(?,?,?,NULL)
     ON DUPLICATE KEY UPDATE organization_id=VALUES(organization_id),secret_ciphertext=VALUES(secret_ciphertext),enabled_at=NULL`,
    [userId, organizationId, secret],
  );
}

export async function enableMfa(userId: number, organizationId: number) {
  const [result] = await pool.execute(
    "UPDATE mfa_secrets SET enabled_at=NOW() WHERE user_id=? AND organization_id=?",
    [userId, organizationId],
  );
  return (result as { affectedRows: number }).affectedRows > 0;
}

export async function getMfaSecret(userId: number, organizationId: number) {
  const [rows] = await pool.execute(
    "SELECT secret_ciphertext,enabled_at FROM mfa_secrets WHERE user_id=? AND organization_id=?",
    [userId, organizationId],
  );
  return (rows as Array<{ secret_ciphertext: Buffer; enabled_at: Date | null }>)[0];
}

export async function revokeRefreshToken(tokenHash: string) {
  await pool.execute("UPDATE refresh_sessions SET revoked_at=NOW() WHERE token_hash=? AND revoked_at IS NULL", [tokenHash]);
}

export async function updateLastLogin(userId: number): Promise<void> {
  await pool.execute("UPDATE users SET last_login=NOW() WHERE id=?", [userId]);
}
