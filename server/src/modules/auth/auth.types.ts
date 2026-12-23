import type { Role } from "../../types/roles.js";

export type AuthUser = {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  role: Role;
  status: string;
  organization_id: number;
  organization_building_id: number | null;
  assigned_building_id: number | null;
  mfa_secret?: Buffer | null;
  mfa_enabled_at?: Date | null;
};

export type AuthClaims = Pick<AuthUser, "id" | "name" | "email" | "role"> & {
  organizationId: number;
  buildingId: number | null;
  assignedBuildingId: number | null;
};
