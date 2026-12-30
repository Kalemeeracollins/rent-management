import { AppError } from "../../errors/AppError.js";
import { audit } from "../../services/audit.service.js";
import * as repository from "./units.repository.js";
import type { UnitInput, UnitPatch } from "./units.types.js";

export const listUnits = (organizationId: number, search?: string) => repository.listUnits(organizationId, search);
export async function getUnit(id: number, organizationId: number) {
  const unit = await repository.findUnit(id, organizationId);
  if (!unit) throw new AppError(404, "Unit not found");
  return unit;
}
export async function createUnit(
  input: UnitInput,
  actorId: number,
  organizationId: number,
  ip?: string,
) {
  try {
    await validateLocation(input.building_id, input.floor_id, organizationId);
    const id = await repository.insertUnit(input, organizationId);
    await audit(actorId, "CREATE_UNIT", "UNIT", id, "Room created", ip);
    return { id };
  } catch (error) {
    if ((error as { code?: string }).code === "ER_DUP_ENTRY")
      throw new AppError(
        409,
        "This room number already exists in the building",
      );
    throw error;
  }
}
export async function updateUnit(
  id: number,
  input: UnitPatch,
  actorId: number,
  organizationId: number,
  ip?: string,
) {
  const current = await repository.findUnit(id, organizationId);
  if (!current) throw new AppError(404, "Unit not found");
  const buildingId =
    input.building_id ?? Number(current.building_id);
  const floorId =
    input.floor_id === undefined
      ? current.floor_id === null
        ? undefined
        : Number(current.floor_id)
      : input.floor_id;
  await validateLocation(buildingId, floorId, organizationId);
  if (!(await repository.updateUnit(id, input, organizationId)))
    throw new AppError(404, "Unit not found or no fields to update");
  await audit(actorId, "UPDATE_UNIT", "UNIT", id, "Room updated", ip);
  return { id };
}
export async function deleteUnit(id: number, actorId: number, organizationId: number, ip?: string) {
  if (await repository.countActiveLeases(id, organizationId))
    throw new AppError(409, "A room with an active lease cannot be deleted");
  await repository.deleteUnit(id, organizationId);
  await audit(actorId, "DELETE_UNIT", "UNIT", id, "Room deleted", ip);
  return { id };
}

async function validateLocation(
  buildingId: number,
  floorId: number | null | undefined,
  organizationId: number,
) {
  if (
    !(await repository.buildingBelongsToOrganization(
      buildingId,
      organizationId,
    ))
  ) {
    throw new AppError(404, "Building not found");
  }
  if (
    floorId !== undefined &&
    floorId !== null &&
    !(await repository.floorBelongsToBuilding(
      floorId,
      buildingId,
      organizationId,
    ))
  ) {
    throw new AppError(404, "Floor not found in the selected building");
  }
}
