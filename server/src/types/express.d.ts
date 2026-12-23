import type { Role } from "./roles.js";

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: number;
        name: string;
        email: string;
        role: Role;
        organizationId: number;
        buildingId: number | null;
        assignedBuildingId: number | null;
      };
    }
  }
}
export {};
