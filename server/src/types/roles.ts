export const roles = [
  "SUPER_ADMIN",
  "OWNER",
  "MANAGER",
  "ADMIN",
  "ACCOUNTANT",
  "TENANT",
  "CARETAKER",
  "SECURITY",
  "CONTRACTOR",
  "STAFF",
] as const;
export type Role = (typeof roles)[number];
