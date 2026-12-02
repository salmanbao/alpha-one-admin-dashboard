import type { ModuleRuntimeContext, PermissionCheck } from "./types";

export function hasPermission(
  ctx: ModuleRuntimeContext | { permissions?: string[] },
  check?: PermissionCheck,
): boolean {
  if (!check) return true;
  const perms = new Set(ctx.permissions ?? ["trader.self"]);
  if (perms.has("*")) return true;
  if (Array.isArray(check)) return check.some((p) => perms.has(p));
  return perms.has(check);
}
