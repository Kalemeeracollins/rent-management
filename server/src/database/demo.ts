import { hash as hashArgon2id, Algorithm } from "@node-rs/argon2";
import { pool } from "./pool.js";

const demoOwnerEmail = process.env.DEMO_OWNER_EMAIL ?? "demo.owner@example.com";
const demoOwnerPassword = process.env.DEMO_OWNER_PASSWORD ?? "DemoPassword123!";
const demoAdminEmail = process.env.DEMO_ADMIN_EMAIL ?? "demo.admin@example.com";
const demoAdminPassword = process.env.DEMO_ADMIN_PASSWORD ?? "AdminDemo123!";

export async function ensureDemoAccounts(): Promise<void> {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();
    const [[organization]] = (await connection.execute(
      "SELECT id FROM organizations WHERE slug='default-organization'",
    )) as unknown as [[{ id: number }], unknown];

    const demoAccounts = [
      {
        name: "Joseph Owino",
        email: demoOwnerEmail,
        phone: "0700 000 000",
        password: demoOwnerPassword,
        role: "OWNER",
      },
      {
        name: "Demo Administrator",
        email: demoAdminEmail,
        phone: "0700 111 111",
        password: demoAdminPassword,
        role: "ADMIN",
      },
      { name: "Demo Super Admin", email: "demo.superadmin@example.com", phone: "0700 222 222", password: "DemoPass123!", role: "SUPER_ADMIN" },
      { name: "Demo Manager", email: "demo.manager@example.com", phone: "0700 333 333", password: "DemoPass123!", role: "MANAGER" },
      { name: "Demo Accountant", email: "demo.accountant@example.com", phone: "0700 444 444", password: "DemoPass123!", role: "ACCOUNTANT" },
      { name: "Demo Tenant", email: "demo.tenant@example.com", phone: "0700 555 555", password: "DemoPass123!", role: "TENANT" },
      { name: "Demo Caretaker", email: "demo.caretaker@example.com", phone: "0700 666 666", password: "DemoPass123!", role: "CARETAKER" },
      { name: "Demo Security", email: "demo.security@example.com", phone: "0700 777 777", password: "DemoPass123!", role: "SECURITY" },
      { name: "Demo Contractor", email: "demo.contractor@example.com", phone: "0700 888 888", password: "DemoPass123!", role: "CONTRACTOR" },
      { name: "Demo Staff", email: "demo.staff@example.com", phone: "0700 999 999", password: "DemoPass123!", role: "STAFF" },
    ] as const;

    for (const account of demoAccounts) {
      const passwordHash = await hashArgon2id(account.password, {
        algorithm: Algorithm.Argon2id,
      });
      await connection.execute(
        `INSERT INTO users (name, email, phone, password_hash, role, organization_id, status)
         VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')
         ON DUPLICATE KEY UPDATE
           name = VALUES(name),
           phone = VALUES(phone),
           password_hash = VALUES(password_hash),
           role = VALUES(role),
           organization_id = VALUES(organization_id),
           status = 'ACTIVE'`,
        [
          account.name,
          account.email,
          account.phone,
          passwordHash,
          account.role,
          organization.id,
        ],
      );
      const [[user]] = (await connection.execute(
        "SELECT id FROM users WHERE email=?",
        [account.email],
      )) as unknown as [[{ id: number }], unknown];
      await connection.execute(
        `INSERT INTO organization_memberships(organization_id,user_id,role,status)
         VALUES(?,?,?, 'ACTIVE')
         ON DUPLICATE KEY UPDATE role=VALUES(role), status='ACTIVE'`,
        [organization.id, user.id, account.role],
      );
    }

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
