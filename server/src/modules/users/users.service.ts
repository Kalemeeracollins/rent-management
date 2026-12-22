import { hash as hashArgon2id, Algorithm } from "@node-rs/argon2";
import { AppError } from "../../errors/AppError.js";
import { audit } from "../../services/audit.service.js";
import {
  insertUser,
  listUsers as readUsers,
  updateUser as writeUser,
} from "./users.repository.js";
import type { CreateUserInput, UpdateUserInput } from "./users.types.js";
import type { Role } from "../../types/roles.js";

export async function listUsers(filters: {
  search?: string;
  role?: string;
  status?: string;
  sort?: string;
  order?: string;
  page: number;
  limit: number;
}, organizationId: number) {
  return readUsers(filters, organizationId);
}
export async function createUser(
  input: CreateUserInput,
  actorId: number,
  actorRole: Role,
  organizationId: number,
  ip?: string,
) {
  if (["OWNER", "SUPER_ADMIN"].includes(input.role))
    throw new AppError(403, "This role cannot be created from the organization user manager");
  if (actorRole === "MANAGER" && input.role !== "STAFF")
    throw new AppError(403, "Managers may only create staff users");
  try {
    const id = await insertUser(
      input,
      await hashArgon2id(input.password, { algorithm: Algorithm.Argon2id }),
      organizationId,
    );
    await audit(
      actorId,
      "CREATE_USER",
      "USER",
      id,
      `User ${input.email} created`,
      ip,
    );
    return { id };
  } catch (error) {
    if ((error as { code?: string }).code === "ER_DUP_ENTRY")
      throw new AppError(409, "A user with this email already exists");
    throw error;
  }
}
export async function updateUser(
  id: number,
  input: UpdateUserInput,
  actorId: number,
  actorRole: Role,
  organizationId: number,
  ip?: string,
) {
  if (id === actorId && input.status && input.status !== "ACTIVE")
    throw new AppError(409, "You cannot deactivate your own account");
  if (["OWNER", "SUPER_ADMIN"].includes(input.role ?? ""))
    throw new AppError(403, "This role cannot be assigned from the organization user manager");
  if (actorRole === "MANAGER" && input.role && input.role !== "STAFF")
    throw new AppError(403, "Managers may only assign staff users");
  await writeUser(
    id,
    input,
    input.password
      ? await hashArgon2id(input.password, { algorithm: Algorithm.Argon2id })
    : undefined,
    organizationId,
  );
  await audit(actorId, "UPDATE_USER", "USER", id, "User account updated", ip);
  return { id };
}
