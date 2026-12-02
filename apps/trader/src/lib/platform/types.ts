export type PermissionCheck = string | string[];

export interface ModuleRuntimeContext {
  application?: "super-admin" | "prop-admin" | "trader";
  tenantId: string;
  userId: string;
  tenant?: {
    id: string;
    name?: string;
    slug?: string;
    enabledModules?: string[];
    enabledFeatures?: string[];
    [key: string]: unknown;
  };
  user?: {
    id: string;
    name: string;
    email: string;
    roles: string[];
    permissions: string[];
  };
  roles: string[];
  permissions: string[];
  enabledModules: string[];
  enabledFeatures: string[];
}

export interface AuditEntry {
  id: string;
  action: string;
  actor: string;
  target: string;
  at: string;
  detail?: string;
}
