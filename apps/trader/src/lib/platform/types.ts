export type PermissionCheck = string | string[];

export interface ModuleRuntimeContext {
  tenantId: string;
  userId: string;
  roles: string[];
  permissions: string[];
}

export interface AuditEntry {
  id: string;
  action: string;
  actor: string;
  target: string;
  at: string;
  detail?: string;
}
