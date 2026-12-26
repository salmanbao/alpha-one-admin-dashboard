"use client";

/**
 * Platform Admin — Prop Firm Role Governance & Resource Access Store
 *
 * Manages global Prop Firm role templates (Super Admin, Sub-Admin, Risk Manager,
 * Finance Lead, Support Lead, Operator, Viewer, Custom) with granular per-module
 * Read & Write permissions, plus per-tenant role deployment assignments and
 * module-entitlement gap detection.
 *
 * Persists roles under `pfaas_platform_prop_firm_roles_v1` so the Prop Firm
 * Admin dashboard (`apps/prop-admin`) automatically synchronizes newly
 * provisioned role templates.
 */

import { useSyncExternalStore } from "react";

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export type PropFirmRoleType =
  | "super-admin"
  | "sub-admin"
  | "risk-manager"
  | "finance-manager"
  | "support-lead"
  | "operator"
  | "viewer"
  | "custom";

export type PropFirmModuleCategory =
  | "core"
  | "risk-finance"
  | "growth"
  | "compliance-ops";

export interface PropFirmModuleDefinition {
  /** Shared module resource id aligned with prop-admin's team-roles-store. */
  id: string;
  /** Corresponding id in platform-admin's tenant.enabledModules / module-catalog. */
  catalogId: string;
  name: string;
  shortName: string;
  category: PropFirmModuleCategory;
  description: string;
}

export interface PropFirmModulePermission {
  moduleId: string;
  moduleName: string;
  canRead: boolean;
  canWrite: boolean;
}

export interface PlatformPropFirmRole {
  id: string;
  name: string;
  description: string;
  roleType: PropFirmRoleType;
  color: string;
  isSystem: boolean;
  permissions: PropFirmModulePermission[];
  assignedTenantsCount: number;
  createdAt: string;
  updatedAt: string;
}

export type PermissionPresetId =
  | "full-rw"
  | "sub-admin"
  | "risk-ops"
  | "finance-ops"
  | "support-ops"
  | "read-only"
  | "none";

export interface EntitlementGap {
  moduleId: string;
  moduleName: string;
  catalogId: string;
  grantedLevel: "R/W" | "Read";
}

export interface RoleCoverageSummary {
  readCount: number;
  writeCount: number;
  totalModules: number;
  readPct: number;
  writePct: number;
}

export interface PropFirmRoleInput {
  name: string;
  description: string;
  roleType: PropFirmRoleType;
  color: string;
  permissions: PropFirmModulePermission[];
  assignedTenantsCount?: number;
}

/* ------------------------------------------------------------------ */
/* Module & Role Type Metadata                                         */
/* ------------------------------------------------------------------ */

export const PROP_FIRM_ROLE_TYPE_META: Record<
  PropFirmRoleType,
  { label: string; shortLabel: string; description: string; defaultColor: string }
> = {
  "super-admin": {
    label: "Super Admin",
    shortLabel: "Super Admin",
    description: "Unrestricted tenant governance across all entitled modules, security, and team access.",
    defaultColor: "#b83230",
  },
  "sub-admin": {
    label: "Sub-Admin",
    shortLabel: "Sub-Admin",
    description: "Delegated operational leadership across day-to-day desks without destructive tenant settings.",
    defaultColor: "#0284c7",
  },
  "risk-manager": {
    label: "Risk Manager",
    shortLabel: "Risk Manager",
    description: "Drawdown enforcement, breach remediation, collusion flags, and trading surveillance.",
    defaultColor: "#7c3aed",
  },
  "finance-manager": {
    label: "Finance Manager",
    shortLabel: "Finance Lead",
    description: "Payout queue approvals, ledger reconciliations, firm economics, and affiliate settlements.",
    defaultColor: "#15803d",
  },
  "support-lead": {
    label: "Support Lead",
    shortLabel: "Support Lead",
    description: "Trader support tickets, CRM pipelines, challenge lookups, and read-only payout visibility.",
    defaultColor: "#c2410c",
  },
  operator: {
    label: "Desk Operator",
    shortLabel: "Operator",
    description: "Scoped module execution role for specialized desk workflows.",
    defaultColor: "#0f766e",
  },
  viewer: {
    label: "Read-Only Auditor",
    shortLabel: "Viewer",
    description: "Audit and executive read-only visibility with zero mutation rights.",
    defaultColor: "#475569",
  },
  custom: {
    label: "Custom Policy",
    shortLabel: "Custom",
    description: "Bespoke least-privilege permission set tailored to a specific prop firm structure.",
    defaultColor: "#4f46e5",
  },
};

export const PROP_FIRM_MODULE_CATEGORY_LABELS: Record<PropFirmModuleCategory, string> = {
  core: "Core Trading & Challenges",
  "risk-finance": "Risk, Payouts & Finance",
  growth: "Growth, CRM & Arena",
  "compliance-ops": "Compliance, AI & Settings",
};

export const PLATFORM_PROP_MODULES: PropFirmModuleDefinition[] = [
  {
    id: "trading",
    catalogId: "trading",
    name: "Trading & Bridge Servers",
    shortName: "Trading",
    category: "core",
    description: "Account workspace, quote feeds, bridge logs, and live order execution controls.",
  },
  {
    id: "challenges",
    catalogId: "challenges",
    name: "Challenges & Checkout",
    shortName: "Challenges",
    category: "core",
    description: "Evaluation specs, phase progression rules, pricing tiers, and checkout methods.",
  },
  {
    id: "risk",
    catalogId: "risk",
    name: "Risk Engine & Breaches",
    shortName: "Risk",
    category: "risk-finance",
    description: "Drawdown rules, daily loss limits, breach register, and collusion clusters.",
  },
  {
    id: "payouts",
    catalogId: "payouts",
    name: "Payouts & Fraud Queue",
    shortName: "Payouts",
    category: "risk-finance",
    description: "Trader withdrawal requests, approval workflows, and fraud review holds.",
  },
  {
    id: "economics",
    catalogId: "economics",
    name: "Firm Economics & Exposure",
    shortName: "Economics",
    category: "risk-finance",
    description: "Net/gross notional exposure, cohort margins, and commercial fee splits.",
  },
  {
    id: "accounting",
    catalogId: "accounting",
    name: "Accounting & Invoices",
    shortName: "Accounting",
    category: "risk-finance",
    description: "Ledger reconciliations, P&L statements, and billing settlement records.",
  },
  {
    id: "affiliates",
    catalogId: "affiliates",
    name: "Affiliates & Coupons",
    shortName: "Affiliates",
    category: "growth",
    description: "Partner commission tiers, referral tracking, and promo coupon campaigns.",
  },
  {
    id: "crm",
    catalogId: "crm",
    name: "CRM & Support Pipeline",
    shortName: "CRM",
    category: "growth",
    description: "Trader support tickets, retention queues, and customer lifecycle pipelines.",
  },
  {
    id: "battle_arena",
    catalogId: "battle-arena",
    name: "Battle Arena & Duels",
    shortName: "Arena",
    category: "growth",
    description: "Same and cross-challenge duels, escrow settlement, and integrity moderation.",
  },
  {
    id: "kyc",
    catalogId: "kyc",
    name: "KYC & AML Compliance",
    shortName: "KYC / AML",
    category: "compliance-ops",
    description: "Identity verification queues, sanctions screening, and compliance cases.",
  },
  {
    id: "ai",
    catalogId: "ai",
    name: "AI Task Assistant",
    shortName: "AI Copilot",
    category: "compliance-ops",
    description: "AI-powered copilot workflows, operational prompts, and model controls.",
  },
  {
    id: "settings",
    catalogId: "settings",
    name: "Firm Settings & Team",
    shortName: "Settings",
    category: "compliance-ops",
    description: "Tenant branding, security policies, webhook endpoints, and team RBAC.",
  },
];

/* ------------------------------------------------------------------ */
/* Pure Permission & Governance Logic                                  */
/* ------------------------------------------------------------------ */

export function buildPermissionsPreset(preset: PermissionPresetId): PropFirmModulePermission[] {
  return PLATFORM_PROP_MODULES.map((m) => {
    switch (preset) {
      case "full-rw":
        return { moduleId: m.id, moduleName: m.name, canRead: true, canWrite: true };
      case "sub-admin":
        return {
          moduleId: m.id,
          moduleName: m.name,
          canRead: true,
          canWrite: m.id !== "settings" && m.id !== "accounting",
        };
      case "risk-ops":
        return {
          moduleId: m.id,
          moduleName: m.name,
          canRead: ["trading", "challenges", "risk", "economics", "battle_arena", "kyc", "ai"].includes(m.id),
          canWrite: ["risk", "trading", "battle_arena"].includes(m.id),
        };
      case "finance-ops":
        return {
          moduleId: m.id,
          moduleName: m.name,
          canRead: ["payouts", "accounting", "economics", "affiliates", "challenges", "kyc"].includes(m.id),
          canWrite: ["payouts", "accounting", "affiliates"].includes(m.id),
        };
      case "support-ops":
        return {
          moduleId: m.id,
          moduleName: m.name,
          canRead: ["crm", "trading", "challenges", "payouts", "kyc", "battle_arena", "ai"].includes(m.id),
          canWrite: ["crm", "kyc"].includes(m.id),
        };
      case "read-only":
        return { moduleId: m.id, moduleName: m.name, canRead: true, canWrite: false };
      case "none":
        return { moduleId: m.id, moduleName: m.name, canRead: false, canWrite: false };
    }
  });
}

/**
 * Enforces the Read/Write permission invariant:
 * - Enabling Write automatically enables Read.
 * - Disabling Read automatically disables Write.
 */
export function toggleModulePermission(
  permissions: PropFirmModulePermission[],
  moduleId: string,
  field: "canRead" | "canWrite",
): PropFirmModulePermission[] {
  return permissions.map((p) => {
    if (p.moduleId !== moduleId) return p;
    const nextValue = !p[field];
    if (field === "canRead" && !nextValue) {
      return { ...p, canRead: false, canWrite: false };
    }
    if (field === "canWrite" && nextValue) {
      return { ...p, canRead: true, canWrite: true };
    }
    return { ...p, [field]: nextValue };
  });
}

export function setCategoryPermissions(
  permissions: PropFirmModulePermission[],
  category: PropFirmModuleCategory,
  access: "rw" | "read" | "none",
): PropFirmModulePermission[] {
  const categoryModuleIds = new Set(
    PLATFORM_PROP_MODULES.filter((m) => m.category === category).map((m) => m.id),
  );
  return permissions.map((p) => {
    if (!categoryModuleIds.has(p.moduleId)) return p;
    if (access === "rw") return { ...p, canRead: true, canWrite: true };
    if (access === "read") return { ...p, canRead: true, canWrite: false };
    return { ...p, canRead: false, canWrite: false };
  });
}

export function normalizePermissions(
  input: PropFirmModulePermission[],
): PropFirmModulePermission[] {
  const byId = new Map(input.map((p) => [p.moduleId, p]));
  return PLATFORM_PROP_MODULES.map((m) => {
    const found = byId.get(m.id);
    if (!found) {
      return { moduleId: m.id, moduleName: m.name, canRead: false, canWrite: false };
    }
    const canWrite = Boolean(found.canWrite);
    const canRead = Boolean(found.canRead) || canWrite;
    return {
      moduleId: m.id,
      moduleName: m.name,
      canRead,
      canWrite,
    };
  });
}

export function computeRoleCoverage(role: Pick<PlatformPropFirmRole, "permissions">): RoleCoverageSummary {
  const totalModules = PLATFORM_PROP_MODULES.length;
  const readCount = role.permissions.filter((p) => p.canRead).length;
  const writeCount = role.permissions.filter((p) => p.canWrite).length;
  return {
    readCount,
    writeCount,
    totalModules,
    readPct: totalModules > 0 ? Math.round((readCount / totalModules) * 100) : 0,
    writePct: totalModules > 0 ? Math.round((writeCount / totalModules) * 100) : 0,
  };
}

/**
 * Identifies modules where a Prop Firm role grants Read or Write privileges,
 * but the target tenant does NOT currently have that module enabled.
 */
export function computeEntitlementGaps(
  role: Pick<PlatformPropFirmRole, "permissions">,
  tenantEnabledModules: string[],
): EntitlementGap[] {
  const enabledSet = new Set(tenantEnabledModules);
  const gaps: EntitlementGap[] = [];
  for (const perm of role.permissions) {
    if (!perm.canRead && !perm.canWrite) continue;
    const def = PLATFORM_PROP_MODULES.find((m) => m.id === perm.moduleId);
    if (!def) continue;
    if (!enabledSet.has(def.catalogId) && !enabledSet.has(def.id)) {
      gaps.push({
        moduleId: def.id,
        moduleName: def.name,
        catalogId: def.catalogId,
        grantedLevel: perm.canWrite ? "R/W" : "Read",
      });
    }
  }
  return gaps;
}

export function validateRoleInput(input: {
  name: string;
  permissions: PropFirmModulePermission[];
}): { valid: boolean; error?: string } {
  const trimmed = input.name.trim();
  if (trimmed.length < 2) {
    return { valid: false, error: "Role title must be at least 2 characters." };
  }
  if (trimmed.length > 64) {
    return { valid: false, error: "Role title must be 64 characters or fewer." };
  }
  const hasAnyAccess = input.permissions.some((p) => p.canRead || p.canWrite);
  if (!hasAnyAccess) {
    return { valid: false, error: "Grant Read or Write access to at least one module resource." };
  }
  return { valid: true };
}

export function canDeletePlatformPropFirmRole(
  role: PlatformPropFirmRole,
  assignedOperatorsCount: number,
): { allowed: boolean; reason?: string } {
  if (role.isSystem) {
    return {
      allowed: false,
      reason: "System baseline roles cannot be deleted. Clone and customize instead.",
    };
  }
  if (assignedOperatorsCount > 0) {
    return {
      allowed: false,
      reason: `Reassign ${assignedOperatorsCount} active tenant operator${assignedOperatorsCount === 1 ? "" : "s"} before deleting this role.`,
    };
  }
  return { allowed: true };
}

export function slugifyPropRoleId(name: string, existingIds: string[]): string {
  const base =
    "prop-" +
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32);
  const candidate = base === "prop-" ? "prop-custom-role" : base;
  if (!existingIds.includes(candidate)) return candidate;
  let suffix = 2;
  while (existingIds.includes(`${candidate}-${suffix}`)) {
    suffix += 1;
  }
  return `${candidate}-${suffix}`;
}

export function createRoleRecord(
  input: PropFirmRoleInput,
  existingIds: string[],
  nowIso: string = new Date().toISOString(),
): PlatformPropFirmRole {
  return {
    id: slugifyPropRoleId(input.name, existingIds),
    name: input.name.trim(),
    description:
      input.description.trim() ||
      PROP_FIRM_ROLE_TYPE_META[input.roleType].description,
    roleType: input.roleType,
    color: input.color || PROP_FIRM_ROLE_TYPE_META[input.roleType].defaultColor,
    isSystem: false,
    permissions: normalizePermissions(input.permissions),
    assignedTenantsCount: input.assignedTenantsCount ?? 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function cloneRoleRecord(
  source: PlatformPropFirmRole,
  existingIds: string[],
  nowIso: string = new Date().toISOString(),
): PlatformPropFirmRole {
  const nextName = `${source.name} (Copy)`;
  return {
    ...source,
    id: slugifyPropRoleId(nextName, existingIds),
    name: nextName,
    isSystem: false,
    assignedTenantsCount: 0,
    permissions: source.permissions.map((p) => ({ ...p })),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/* ------------------------------------------------------------------ */
/* Seed Data                                                           */
/* ------------------------------------------------------------------ */

export const INITIAL_PLATFORM_PROP_FIRM_ROLES: PlatformPropFirmRole[] = [
  {
    id: "prop-super-admin",
    name: "Prop Firm Super Admin",
    description:
      "Full administrative ownership of a prop firm workspace, including security settings, webhooks, payouts, and team RBAC.",
    roleType: "super-admin",
    color: "#b83230",
    isSystem: true,
    permissions: buildPermissionsPreset("full-rw"),
    assignedTenantsCount: 8,
    createdAt: "2025-01-10T00:00:00.000Z",
    updatedAt: "2025-11-01T00:00:00.000Z",
  },
  {
    id: "prop-sub-admin",
    name: "Operations Sub-Admin",
    description:
      "Delegated operations leadership with Read/Write across trading, challenges, risk, payouts, and CRM—excluding destructive tenant settings and ledger writes.",
    roleType: "sub-admin",
    color: "#0284c7",
    isSystem: true,
    permissions: buildPermissionsPreset("sub-admin"),
    assignedTenantsCount: 6,
    createdAt: "2025-01-10T00:00:00.000Z",
    updatedAt: "2025-11-12T00:00:00.000Z",
  },
  {
    id: "prop-risk-manager",
    name: "Risk & Surveillance Manager",
    description:
      "Monitors drawdown rules, breach events, trading bridge interventions, and Battle Arena integrity with scoped write control.",
    roleType: "risk-manager",
    color: "#7c3aed",
    isSystem: true,
    permissions: buildPermissionsPreset("risk-ops"),
    assignedTenantsCount: 7,
    createdAt: "2025-01-15T00:00:00.000Z",
    updatedAt: "2025-10-20T00:00:00.000Z",
  },
  {
    id: "prop-finance-manager",
    name: "Finance & Payouts Lead",
    description:
      "Approves trader withdrawals, reconciles ledgers, audits firm exposure margins, and settles affiliate payouts.",
    roleType: "finance-manager",
    color: "#15803d",
    isSystem: true,
    permissions: buildPermissionsPreset("finance-ops"),
    assignedTenantsCount: 5,
    createdAt: "2025-02-01T00:00:00.000Z",
    updatedAt: "2025-10-28T00:00:00.000Z",
  },
  {
    id: "prop-support-lead",
    name: "Trader Support & KYC Lead",
    description:
      "Manages CRM tickets and KYC document escalations while retaining read-only visibility into trading accounts and payouts.",
    roleType: "support-lead",
    color: "#c2410c",
    isSystem: true,
    permissions: buildPermissionsPreset("support-ops"),
    assignedTenantsCount: 6,
    createdAt: "2025-02-12T00:00:00.000Z",
    updatedAt: "2025-11-05T00:00:00.000Z",
  },
  {
    id: "prop-readonly-auditor",
    name: "Executive Compliance Viewer",
    description:
      "Read-only audit visibility across all 12 prop firm modules for external compliance reviewers and board observers.",
    roleType: "viewer",
    color: "#475569",
    isSystem: false,
    permissions: buildPermissionsPreset("read-only"),
    assignedTenantsCount: 3,
    createdAt: "2025-04-18T00:00:00.000Z",
    updatedAt: "2025-11-18T00:00:00.000Z",
  },
];

const INITIAL_TENANT_ASSIGNMENTS: Record<string, string[]> = {
  "tenant-alpha": [
    "prop-super-admin",
    "prop-sub-admin",
    "prop-risk-manager",
    "prop-finance-manager",
    "prop-support-lead",
    "prop-readonly-auditor",
  ],
  "tenant-beta": [
    "prop-super-admin",
    "prop-sub-admin",
    "prop-risk-manager",
    "prop-finance-manager",
  ],
  "tenant-gamma": [
    "prop-super-admin",
    "prop-risk-manager",
    "prop-support-lead",
  ],
  "tenant-delta": [
    "prop-super-admin",
    "prop-sub-admin",
    "prop-support-lead",
  ],
};

/* ------------------------------------------------------------------ */
/* Persistent Store (stable snapshot for React useSyncExternalStore)   */
/* ------------------------------------------------------------------ */

export const PLATFORM_PROP_ROLES_STORAGE_KEY = "pfaas:platform-admin:prop-firm-roles:v1";
const TENANT_ASSIGNMENTS_STORAGE_KEY = "pfaas:platform-admin:prop-firm-role-assignments:v1";
const SHARED_PROP_ROLES_MIRROR = "pfaas:demo:prop-firm-roles:v1";
const LEGACY_PROP_ROLES_MIRROR = "pfaas_platform_prop_firm_roles_v1";
const LEGACY_ASSIGNMENTS_MIRROR = "pfaas_platform_prop_firm_tenant_assignments_v1";
const STORE_EVENT = "pfaas:platform:prop-firm-roles-updated";

interface StoreSnapshot {
  roles: PlatformPropFirmRole[];
  tenantAssignments: Record<string, string[]>;
}

const SERVER_SNAPSHOT: StoreSnapshot = {
  roles: INITIAL_PLATFORM_PROP_FIRM_ROLES,
  tenantAssignments: INITIAL_TENANT_ASSIGNMENTS,
};

let cachedRawKey: string | null = null;
let cachedSnapshot: StoreSnapshot = SERVER_SNAPSHOT;
const listeners = new Set<() => void>();

function readRolesFromStorage(): PlatformPropFirmRole[] {
  if (typeof window === "undefined") return INITIAL_PLATFORM_PROP_FIRM_ROLES;
  try {
    const raw =
      window.localStorage.getItem(PLATFORM_PROP_ROLES_STORAGE_KEY) ??
      window.localStorage.getItem(SHARED_PROP_ROLES_MIRROR) ??
      window.localStorage.getItem(LEGACY_PROP_ROLES_MIRROR);
    if (!raw) return INITIAL_PLATFORM_PROP_FIRM_ROLES;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return INITIAL_PLATFORM_PROP_FIRM_ROLES;
    }
    return parsed.map((r: PlatformPropFirmRole) => ({
      ...r,
      permissions: normalizePermissions(Array.isArray(r.permissions) ? r.permissions : []),
    }));
  } catch {
    return INITIAL_PLATFORM_PROP_FIRM_ROLES;
  }
}

function readAssignmentsFromStorage(): Record<string, string[]> {
  if (typeof window === "undefined") return INITIAL_TENANT_ASSIGNMENTS;
  try {
    const raw =
      window.localStorage.getItem(TENANT_ASSIGNMENTS_STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_ASSIGNMENTS_MIRROR);
    if (!raw) return INITIAL_TENANT_ASSIGNMENTS;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return INITIAL_TENANT_ASSIGNMENTS;
    }
    return parsed as Record<string, string[]>;
  } catch {
    return INITIAL_TENANT_ASSIGNMENTS;
  }
}

function getSnapshot(): StoreSnapshot {
  if (typeof window === "undefined") return SERVER_SNAPSHOT;
  const rolesRaw = window.localStorage.getItem(PLATFORM_PROP_ROLES_STORAGE_KEY) ?? "__default__";
  const assignRaw = window.localStorage.getItem(TENANT_ASSIGNMENTS_STORAGE_KEY) ?? "__default__";
  const compositeKey = `${rolesRaw}::${assignRaw}`;
  if (cachedRawKey === compositeKey) {
    return cachedSnapshot;
  }
  cachedRawKey = compositeKey;
  cachedSnapshot = {
    roles: readRolesFromStorage(),
    tenantAssignments: readAssignmentsFromStorage(),
  };
  return cachedSnapshot;
}

function getServerSnapshot(): StoreSnapshot {
  return SERVER_SNAPSHOT;
}

function emitChange(): void {
  cachedRawKey = null;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(STORE_EVENT));
  }
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window !== "undefined") {
    const onStorage = () => {
      cachedRawKey = null;
      listener();
    };
    window.addEventListener(STORE_EVENT, onStorage);
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener(STORE_EVENT, onStorage);
      window.removeEventListener("storage", onStorage);
    };
  }
  return () => {
    listeners.delete(listener);
  };
}

export function getPlatformPropFirmRoles(): PlatformPropFirmRole[] {
  return getSnapshot().roles;
}

export function savePlatformPropFirmRoles(nextRoles: PlatformPropFirmRole[]): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(nextRoles);
    window.localStorage.setItem(PLATFORM_PROP_ROLES_STORAGE_KEY, serialized);
    window.localStorage.setItem(SHARED_PROP_ROLES_MIRROR, serialized);
    window.localStorage.setItem(LEGACY_PROP_ROLES_MIRROR, serialized);
  } catch {
    /* ignore quota errors */
  }
  emitChange();
}

export function getTenantRoleAssignments(): Record<string, string[]> {
  return getSnapshot().tenantAssignments;
}

export function getTenantAssignedRoleIds(tenantId: string): string[] {
  const assignments = getSnapshot().tenantAssignments;
  if (assignments[tenantId]) return assignments[tenantId];
  // Default every new/unmapped tenant to baseline Super Admin + Sub-Admin templates
  return ["prop-super-admin", "prop-sub-admin"];
}

function saveTenantRoleAssignments(next: Record<string, string[]>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TENANT_ASSIGNMENTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  emitChange();
}

export function createPlatformPropFirmRole(input: PropFirmRoleInput): PlatformPropFirmRole {
  const current = getPlatformPropFirmRoles();
  const created = createRoleRecord(
    input,
    current.map((r) => r.id),
  );
  savePlatformPropFirmRoles([created, ...current]);
  return created;
}

export function updatePlatformPropFirmRole(
  roleId: string,
  patch: Partial<PropFirmRoleInput>,
): PlatformPropFirmRole | null {
  const current = getPlatformPropFirmRoles();
  let updated: PlatformPropFirmRole | null = null;
  const next = current.map((role) => {
    if (role.id !== roleId) return role;
    updated = {
      ...role,
      name: patch.name !== undefined ? patch.name.trim() : role.name,
      description: patch.description !== undefined ? patch.description.trim() : role.description,
      roleType: patch.roleType ?? role.roleType,
      color: patch.color ?? role.color,
      permissions: patch.permissions ? normalizePermissions(patch.permissions) : role.permissions,
      assignedTenantsCount: patch.assignedTenantsCount ?? role.assignedTenantsCount,
      updatedAt: new Date().toISOString(),
    };
    return updated;
  });
  if (!updated) return null;
  savePlatformPropFirmRoles(next);
  return updated;
}

export function clonePlatformPropFirmRole(roleId: string): PlatformPropFirmRole | null {
  const current = getPlatformPropFirmRoles();
  const source = current.find((r) => r.id === roleId);
  if (!source) return null;
  const cloned = cloneRoleRecord(
    source,
    current.map((r) => r.id),
  );
  savePlatformPropFirmRoles([cloned, ...current]);
  return cloned;
}

export function deletePlatformPropFirmRole(
  roleId: string,
  assignedOperatorsCount = 0,
): { ok: boolean; error?: string } {
  const current = getPlatformPropFirmRoles();
  const target = current.find((r) => r.id === roleId);
  if (!target) return { ok: false, error: "Role template not found." };
  const check = canDeletePlatformPropFirmRole(target, assignedOperatorsCount);
  if (!check.allowed) {
    return { ok: false, error: check.reason };
  }
  savePlatformPropFirmRoles(current.filter((r) => r.id !== roleId));

  // Remove deleted role id from any tenant assignment lists
  const assignments = getTenantRoleAssignments();
  const nextAssignments: Record<string, string[]> = {};
  for (const [tid, roleIds] of Object.entries(assignments)) {
    nextAssignments[tid] = roleIds.filter((id) => id !== roleId);
  }
  saveTenantRoleAssignments(nextAssignments);
  return { ok: true };
}

export function toggleTenantRoleAssignment(tenantId: string, roleId: string): string[] {
  const assignments = getTenantRoleAssignments();
  const existing = getTenantAssignedRoleIds(tenantId);
  const exists = existing.includes(roleId);
  const nextForTenant = exists
    ? existing.filter((id) => id !== roleId)
    : [...existing, roleId];
  const nextMap = { ...assignments, [tenantId]: nextForTenant };
  saveTenantRoleAssignments(nextMap);

  // Recalculate assignedTenantsCount on the affected role
  const currentRoles = getPlatformPropFirmRoles();
  const count = Object.values(nextMap).filter((ids) => ids.includes(roleId)).length;
  savePlatformPropFirmRoles(
    currentRoles.map((r) =>
      r.id === roleId ? { ...r, assignedTenantsCount: Math.max(count, exists ? 0 : 1) } : r,
    ),
  );
  return nextForTenant;
}

export function setTenantRoleAssignments(tenantId: string, roleIds: string[]): string[] {
  const assignments = getTenantRoleAssignments();
  const deduped = Array.from(new Set(roleIds));
  const nextMap = { ...assignments, [tenantId]: deduped };
  saveTenantRoleAssignments(nextMap);
  return deduped;
}

export function resetPlatformPropFirmRolesStore(): void {
  if (typeof window !== "undefined") {
    window.localStorage.removeItem(PLATFORM_PROP_ROLES_STORAGE_KEY);
    window.localStorage.removeItem(TENANT_ASSIGNMENTS_STORAGE_KEY);
    window.localStorage.removeItem(SHARED_PROP_ROLES_MIRROR);
    window.localStorage.removeItem(LEGACY_PROP_ROLES_MIRROR);
    window.localStorage.removeItem(LEGACY_ASSIGNMENTS_MIRROR);
  }
  emitChange();
}

export function usePlatformPropFirmRoles() {
  const snap = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return {
    roles: snap.roles,
    tenantAssignments: snap.tenantAssignments,
    createRole: createPlatformPropFirmRole,
    updateRole: updatePlatformPropFirmRole,
    cloneRole: clonePlatformPropFirmRole,
    deleteRole: deletePlatformPropFirmRole,
    toggleTenantRole: toggleTenantRoleAssignment,
    setTenantRoles: setTenantRoleAssignments,
    resetStore: resetPlatformPropFirmRolesStore,
  };
}
