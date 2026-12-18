import type { Role } from "./models.js";

export const ROLES: readonly Role[] = ["customer", "manager", "admin"];

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  image: string | null;
}