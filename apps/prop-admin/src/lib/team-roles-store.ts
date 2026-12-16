"use client";

/**
 * Prop Firm Admin — Team & Granular Role Access Management Store
 *
 * Manages prop firm staff members, role hierarchies (Super Admin, Sub-Admin,
 * Risk Manager, Finance Lead, Support Lead, Operator, Viewer, Custom), and
 * granular per-module Read & Write permissions across all 12 prop-firm modules.
 *
 * Automatically merges global Prop Firm role templates published by Platform
 * Admin under `pfaas_platform_prop_firm_roles_v1` while allowing the Prop Firm
 * Admin to clone templates, create firm-scoped custom roles, audit module
 * entitlement gaps against their tenant's enabled modules, and manage staff
 * lifecycle (invite, reassign role/scope, suspend, reactivate, offboard).
 */

import { useSyncExternalStore } from "react";

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export type StaffMemberStatus = "active" | "invited" | "suspended" | "offboarded";

export type PropRoleType =
  | "super-admin"
  | "sub-admin"
  | "risk-manager"
  | "finance-manager"
  | "support-lead"
  | "operator"
  | "viewer"
  | "custom";

export type PropModuleCategory =
  | "core"
  | "risk-finance"
  | "growth"
  | "compliance-ops";

export type PropRoleSource = "platform" | "firm";

export type PropPermissionPresetId =
  | "full-rw"
  | "sub-admin"
  | "risk-ops"
  | "finance-ops"
  | "support-ops"
  | "read-only"
  | "none";

export interface PropModuleResourceDef {
  id: string;
  /** Corresponding module id in tenant.enabledModules */
  catalogId: string;
  name: string;
  shortName: string;
  category: PropModuleCategory;
  description: string;
}

export interface StaffMember {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  initials: string;
  roleId: string;
  roleName: string;
  status: StaffMemberStatus;
  tenantAccess: string;
  lastActiveAt: string;
  createdAt: string;
}

export interface ModuleResourcePermission {
  moduleId: string;
  moduleName: string;
  canRead: boolean;
  canWrite: boolean;
}

export interface CustomRole {
  id: string;
  name: string;
  description: string;
  roleType: PropRoleType;
  color: string;
  isSystem: boolean;
  source: PropRoleSource;
  permissions: ModuleResourcePermission[];
  assignedUsersCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface TeamRolesStoreState {
  staff: StaffMember[];
  roles: CustomRole[];
}

export interface PropRoleCoverageSummary {
  readCount: number;
  writeCount: number;
  totalModules: number;
  readPct: number;
  writePct: number;
}

export interface PropEntitlementGap {
  moduleId: string;
  moduleName: string;
  catalogId: string;
  grantedLevel: "R/W" | "Read";
}

export interface EffectiveStaffAccess {
  staff: StaffMember;
  role: CustomRole | null;
  permissions: ModuleResourcePermission[];
  coverage: PropRoleCoverageSummary;
  entitlementGaps: PropEntitlementGap[];
}

export interface PropRoleInput {
  name: string;
  description: string;
  roleType: PropRoleType;
  color: string;
  permissions: ModuleResourcePermission[];
}

export interface StaffInviteInput {
  name: string;
  email: string;
  roleId: string;
  tenantAccess: string;
  tenantId?: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

/* ------------------------------------------------------------------ */
/* Metadata & Catalog                                                  */
/* ------------------------------------------------------------------ */

export const PROP_ROLE_TYPE_META: Record<
  PropRoleType,
  { label: string; shortLabel: string; description: string; defaultColor: string }
> = {
  "super-admin": {
    label: "Super Admin",
    shortLabel: "Super Admin",
    description: "Unrestricted firm control across all modules, security policies, and team access.",
    defaultColor: "#0f766e",
  },
  "sub-admin": {
    label: "Sub-Admin",
    shortLabel: "Sub-Admin",
    description: "Delegated operational authority across desks without destructive tenant settings.",
    defaultColor: "#0284c7",
  },
  "risk-manager": {
    label: "Risk Manager",
    shortLabel: "Risk Manager",
    description: "Real-time drawdown rules, breach remediation, collusion flags, and trading surveillance.",
    defaultColor: "#b91c1c",
  },
  "finance-manager": {
    label: "Finance Manager",
    shortLabel: "Finance Lead",
    description: "Trader payout approvals, accounting ledger reconciliations, and firm economics.",
    defaultColor: "#15803d",
  },
  "support-lead": {
    label: "Support Lead",
    shortLabel: "Support Lead",
    description: "Trader support tickets, CRM pipelines, challenge lookups, and read-only payouts.",
    defaultColor: "#c2410c",
  },
  operator: {
    label: "Desk Operator",
    shortLabel: "Operator",
    description: "Scoped module execution role tailored to specific daily desk operations.",
    defaultColor: "#0d9488",
  },
  viewer: {
    label: "Read-Only Auditor",
    shortLabel: "Viewer",
    description: "Audit and executive read-only visibility across selected modules with zero write rights.",
    defaultColor: "#475569",
  },
  custom: {
    label: "Custom Policy",
    shortLabel: "Custom",
    description: "Bespoke least-privilege permission matrix designed for your firm's hierarchy.",
    defaultColor: "#4f46e5",
  },
};

export const PROP_MODULE_CATEGORY_LABELS: Record<PropModuleCategory, string> = {
  core: "Core Trading & Challenges",
  "risk-finance": "Risk, Payouts & Finance",
  growth: "Growth, CRM & Engagement",
  "compliance-ops": "Compliance, AI & Firm Settings",
};

export const PROP_MODULE_CATEGORY_ORDER: PropModuleCategory[] = [
  "core",
  "risk-finance",
  "growth",
  "compliance-ops",
];

export const PROP_ROLE_COLOR_SWATCHES: Array<{ hex: string; label: string }> = [
  { hex: "#0f766e", label: "Deep Teal" },
  { hex: "#0284c7", label: "Ocean Blue" },
  { hex: "#b91c1c", label: "Crimson Red" },
  { hex: "#15803d", label: "Forest Green" },
  { hex: "#c2410c", label: "Burnt Amber" },
  { hex: "#7c3aed", label: "Royal Violet" },
  { hex: "#4f46e5", label: "Indigo Slate" },
  { hex: "#475569", label: "Graphite" },
];

export const PROP_MODULE_RESOURCES: PropModuleResourceDef[] = [
  {
    id: "trading",
    catalogId: "trading",
    name: "Trading & Bridge Servers",
    shortName: "Trading",
    category: "core",
    description: "Account workspace, quote feeds, bridge server sync logs, and live positions.",
  },
  {
    id: "challenges",
    catalogId: "challenges",
    name: "Challenges & Checkout",
    shortName: "Challenges",
    category: "core",
    description: "Evaluation specs, pricing tiers, scaling plans, and checkout payment methods.",
  },
  {
    id: "risk",
    catalogId: "risk",
    name: "Risk Engine & Breaches",
    shortName: "Risk",
    category: "risk-finance",
    description: "Drawdown rules, daily loss guardrails, breach register, and collusion clusters.",
  },
  {
    id: "payouts",
    catalogId: "payouts",
    name: "Payouts & Fraud Queue",
    shortName: "Payouts",
    category: "risk-finance",
    description: "Trader withdrawal approvals, split holds, fraud screening, and settlement rails.",
  },
  {
    id: "economics",
    catalogId: "economics",
    name: "Firm Economics & Exposure",
    shortName: "Economics",
    category: "risk-finance",
    description: "Net/gross notional exposure, payout ratios, fee splits, and profit margins.",
  },
  {
    id: "accounting",
    catalogId: "accounting",
    name: "Accounting & Invoices",
    shortName: "Accounting",
    category: "risk-finance",
    description: "Ledger reconciliations, P&L statements, and billing/dunning records.",
  },
  {
    id: "affiliates",
    catalogId: "affiliates",
    name: "Affiliates & Coupons",
    shortName: "Affiliates",
    category: "growth",
    description: "Partner commission tiers, referral attribution, and promo coupon campaigns.",
  },
  {
    id: "crm",
    catalogId: "crm",
    name: "CRM & Support Pipeline",
    shortName: "CRM & Support",
    category: "growth",
    description: "Trader support tickets, appeals desk, merchant CRM leads, and campaigns.",
  },
  {
    id: "battle_arena",
    catalogId: "battle-arena",
    name: "Battle Arena & Duels",
    shortName: "Battle Arena",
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
    name: "AI Task Copilot",
    shortName: "AI Copilot",
    category: "compliance-ops",
    description: "Deterministic task copilot workflows, prompt execution, and desk briefs.",
  },
  {
    id: "settings",
    catalogId: "settings",
    name: "Firm Settings & Team Access",
    shortName: "Settings",
    category: "compliance-ops",
    description: "Tenant branding, operator 2FA security, webhooks, and team role governance.",
  },
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* ------------------------------------------------------------------ */
/* Pure Permission & Validation Helpers (Unit-Testable)                */
/* ------------------------------------------------------------------ */

export function buildPropPermissionsPreset(
  preset: PropPermissionPresetId,
): ModuleResourcePermission[] {
  return PROP_MODULE_RESOURCES.map((m) => {
    switch (preset) {
      case "full-rw":
        return { moduleId: m.id, moduleName: m.name, canRead: true, canWrite: true };
      case "sub-admin":
        return {
          moduleId: m.id,
          moduleName: m.name,
          canRead: true,
          canWrite: m.id !== "settings",
        };
      case "risk-ops":
        return {
          moduleId: m.id,
          moduleName: m.name,
          canRead: ["trading", "risk", "challenges", "payouts", "battle_arena", "ai"].includes(m.id),
          canWrite: ["risk", "trading"].includes(m.id),
        };
      case "finance-ops":
        return {
          moduleId: m.id,
          moduleName: m.name,
          canRead: ["payouts", "accounting", "economics", "affiliates", "kyc"].includes(m.id),
          canWrite: ["payouts", "accounting"].includes(m.id),
        };
      case "support-ops":
        return {
          moduleId: m.id,
          moduleName: m.name,
          canRead: ["crm", "trading", "challenges", "payouts", "kyc", "ai"].includes(m.id),
          canWrite: ["crm"].includes(m.id),
        };
      case "read-only":
        return { moduleId: m.id, moduleName: m.name, canRead: true, canWrite: false };
      case "none":
      default:
        return { moduleId: m.id, moduleName: m.name, canRead: false, canWrite: false };
    }
  });
}

/**
 * Normalizes any partial or unordered permission array into a complete 12-module
 * array while enforcing the Read/Write dependency invariant (canWrite => canRead).
 */
export function normalizePropPermissions(
  rawPermissions: ReadonlyArray<Partial<ModuleResourcePermission>> | undefined,
): ModuleResourcePermission[] {
  const byId = new Map<string, Partial<ModuleResourcePermission>>();
  for (const p of rawPermissions ?? []) {
    if (p && typeof p.moduleId === "string") {
      byId.set(p.moduleId, p);
    }
  }
  return PROP_MODULE_RESOURCES.map((m) => {
    const existing = byId.get(m.id);
    const canWrite = Boolean(existing?.canWrite);
    const canRead = canWrite ? true : Boolean(existing?.canRead);
    return {
      moduleId: m.id,
      moduleName: m.name,
      canRead,
      canWrite,
    };
  });
}

/**
 * Pure toggle enforcing Read/Write dependency invariant:
 *  - Turning Read OFF also turns Write OFF.
 *  - Turning Write ON also turns Read ON.
 */
export function togglePropModulePermission(
  permissions: readonly ModuleResourcePermission[],
  moduleId: string,
  field: "canRead" | "canWrite",
): ModuleResourcePermission[] {
  return permissions.map((p) => {
    if (p.moduleId !== moduleId) return p;
    const nextVal = !p[field];
    if (field === "canRead" && !nextVal) {
      return { ...p, canRead: false, canWrite: false };
    }
    if (field === "canWrite" && nextVal) {
      return { ...p, canRead: true, canWrite: true };
    }
    return { ...p, [field]: nextVal };
  });
}

/**
 * Bulk-sets all modules within a category to full R/W, Read-Only, or None.
 */
export function setPropCategoryPermissions(
  permissions: readonly ModuleResourcePermission[],
  category: PropModuleCategory,
  level: "rw" | "read" | "none",
): ModuleResourcePermission[] {
  const targetIds = new Set(
    PROP_MODULE_RESOURCES.filter((m) => m.category === category).map((m) => m.id),
  );
  return permissions.map((p) => {
    if (!targetIds.has(p.moduleId)) return p;
    if (level === "rw") return { ...p, canRead: true, canWrite: true };
    if (level === "read") return { ...p, canRead: true, canWrite: false };
    return { ...p, canRead: false, canWrite: false };
  });
}

export function computePropRoleCoverage(
  role: Pick<CustomRole, "permissions">,
): PropRoleCoverageSummary {
  const totalModules = PROP_MODULE_RESOURCES.length;
  const normalized = normalizePropPermissions(role.permissions);
  const readCount = normalized.filter((p) => p.canRead).length;
  const writeCount = normalized.filter((p) => p.canWrite).length;
  return {
    readCount,
    writeCount,
    totalModules,
    readPct: totalModules > 0 ? Math.round((readCount / totalModules) * 100) : 0,
    writePct: totalModules > 0 ? Math.round((writeCount / totalModules) * 100) : 0,
  };
}

/**
 * Flags permissions granted by a role for modules that are not currently
 * enabled in the firm's tenant entitlements (`tenant.enabledModules`).
 */
export function computePropEntitlementGaps(
  role: Pick<CustomRole, "permissions">,
  tenantEnabledModules: readonly string[],
): PropEntitlementGap[] {
  const enabled = new Set(tenantEnabledModules);
  // Core settings and AI copilot aliasing
  const isEnabled = (catalogId: string): boolean => {
    if (catalogId === "settings") return true;
    if (catalogId === "ai") return enabled.has("ai") || enabled.has("ai-copilot");
    if (catalogId === "crm") return enabled.has("crm") || enabled.has("support");
    return enabled.has(catalogId);
  };

  const gaps: PropEntitlementGap[] = [];
  const normalized = normalizePropPermissions(role.permissions);
  for (const perm of normalized) {
    if (!perm.canRead && !perm.canWrite) continue;
    const def = PROP_MODULE_RESOURCES.find((m) => m.id === perm.moduleId);
    if (!def) continue;
    if (!isEnabled(def.catalogId)) {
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

export function validatePropRoleInput(
  input: PropRoleInput,
  existingRoles: readonly CustomRole[],
  editingRoleId?: string | null,
): ValidationResult {
  const errors: string[] = [];
  const trimmedName = input.name.trim();

  if (trimmedName.length < 2) {
    errors.push("Role title must be at least 2 characters.");
  } else if (trimmedName.length > 60) {
    errors.push("Role title must be 60 characters or fewer.");
  }

  const duplicate = existingRoles.find(
    (r) => r.id !== editingRoleId && r.name.trim().toLowerCase() === trimmedName.toLowerCase(),
  );
  if (duplicate) {
    errors.push(`A role named "${duplicate.name}" already exists.`);
  }

  if (!(input.roleType in PROP_ROLE_TYPE_META)) {
    errors.push("Select a valid role classification.");
  }

  const normalized = normalizePropPermissions(input.permissions);
  const readCount = normalized.filter((p) => p.canRead).length;
  if (readCount === 0) {
    errors.push("Grant Read access to at least one module resource.");
  }

  return { valid: errors.length === 0, errors };
}

export function validateStaffInviteInput(
  input: StaffInviteInput,
  existingStaff: readonly StaffMember[],
  roles: readonly CustomRole[],
): ValidationResult {
  const errors: string[] = [];
  const trimmedName = input.name.trim();
  const trimmedEmail = input.email.trim().toLowerCase();

  if (trimmedName.length < 2) {
    errors.push("Enter the staff member's full name (at least 2 characters).");
  }
  if (!EMAIL_RE.test(trimmedEmail)) {
    errors.push("Enter a valid corporate email address.");
  }
  const existingEmail = existingStaff.find(
    (s) => s.email.trim().toLowerCase() === trimmedEmail && s.status !== "offboarded",
  );
  if (existingEmail) {
    errors.push(`${existingEmail.email} is already assigned as ${existingEmail.roleName}.`);
  }
  if (!roles.some((r) => r.id === input.roleId)) {
    errors.push("Select a valid role for this staff member.");
  }
  return { valid: errors.length === 0, errors };
}

export function canDeletePropRole(
  role: CustomRole,
  staff: readonly StaffMember[],
): { allowed: boolean; reason?: string } {
  if (role.isSystem) {
    return { allowed: false, reason: "Built-in baseline roles cannot be deleted." };
  }
  if (role.source === "platform") {
    return {
      allowed: false,
      reason: "Platform-governed templates are managed by Platform Admin. Clone this role to customize it locally.",
    };
  }
  const activeAssignees = staff.filter(
    (s) => s.roleId === role.id && s.status !== "offboarded",
  );
  if (activeAssignees.length > 0) {
    return {
      allowed: false,
      reason: `Reassign ${activeAssignees.length} active/invited staff member${activeAssignees.length === 1 ? "" : "s"} before deleting "${role.name}".`,
    };
  }
  return { allowed: true };
}

export function getEffectivePermissionsForStaff(
  staffMember: StaffMember,
  roles: readonly CustomRole[],
  tenantEnabledModules: readonly string[] = [],
): EffectiveStaffAccess {
  const role = roles.find((r) => r.id === staffMember.roleId) ?? null;
  const permissions = role
    ? normalizePropPermissions(role.permissions)
    : buildPropPermissionsPreset("none");
  const coverage = computePropRoleCoverage({ permissions });
  const entitlementGaps =
    tenantEnabledModules.length > 0
      ? computePropEntitlementGaps({ permissions }, tenantEnabledModules)
      : [];
  return {
    staff: staffMember,
    role,
    permissions,
    coverage,
    entitlementGaps,
  };
}

export function syncAssignedUserCounts(
  roles: readonly CustomRole[],
  staff: readonly StaffMember[],
): CustomRole[] {
  const counts = new Map<string, number>();
  for (const s of staff) {
    if (s.status === "offboarded") continue;
    counts.set(s.roleId, (counts.get(s.roleId) ?? 0) + 1);
  }
  return roles.map((r) => ({
    ...r,
    assignedUsersCount: counts.get(r.id) ?? 0,
  }));
}

export function isValidPropRoleType(value: unknown): value is PropRoleType {
  return typeof value === "string" && value in PROP_ROLE_TYPE_META;
}

/* ------------------------------------------------------------------ */
/* Seed State                                                          */
/* ------------------------------------------------------------------ */

const INITIAL_STAFF: StaffMember[] = [
  {
    id: "staff-1",
    tenantId: "tenant-alpha",
    name: "Sarah Chen",
    email: "sarah@alphacapital.io",
    initials: "SC",
    roleId: "prop-admin",
    roleName: "Prop Firm Super Admin",
    status: "active",
    tenantAccess: "All Desks & Regions",
    lastActiveAt: "2026-04-02T14:20:00.000Z",
    createdAt: "2025-01-15T00:00:00.000Z",
  },
  {
    id: "staff-2",
    tenantId: "tenant-alpha",
    name: "Marcus Webb",
    email: "marcus@alphacapital.io",
    initials: "MW",
    roleId: "risk-manager",
    roleName: "Risk Manager",
    status: "active",
    tenantAccess: "Alpha Capital Risk Desk",
    lastActiveAt: "2026-04-02T13:10:00.000Z",
    createdAt: "2025-03-10T00:00:00.000Z",
  },
  {
    id: "staff-3",
    tenantId: "tenant-alpha",
    name: "Priya Nair",
    email: "priya@alphacapital.io",
    initials: "PN",
    roleId: "finance-manager",
    roleName: "Finance & Payouts Lead",
    status: "active",
    tenantAccess: "Global Treasury & Payouts",
    lastActiveAt: "2026-04-02T11:45:00.000Z",
    createdAt: "2025-04-01T00:00:00.000Z",
  },
  {
    id: "staff-4",
    tenantId: "tenant-alpha",
    name: "Alex Vance",
    email: "alex.vance@alphacapital.io",
    initials: "AV",
    roleId: "sub-admin",
    roleName: "Sub-Admin / Operations",
    status: "invited",
    tenantAccess: "EMEA & North America Desks",
    lastActiveAt: "2026-04-01T16:00:00.000Z",
    createdAt: "2026-03-30T10:00:00.000Z",
  },
  {
    id: "staff-5",
    tenantId: "tenant-alpha",
    name: "Elena Morales",
    email: "elena@alphacapital.io",
    initials: "EM",
    roleId: "support-agent",
    roleName: "Support Lead",
    status: "active",
    tenantAccess: "Trader Support & Appeals",
    lastActiveAt: "2026-04-02T12:05:00.000Z",
    createdAt: "2025-07-12T00:00:00.000Z",
  },
];

const INITIAL_ROLES: CustomRole[] = syncAssignedUserCounts(
  [
    {
      id: "prop-admin",
      name: "Prop Firm Super Admin",
      description: "Unrestricted control over tenant configuration, team hierarchy, risk, payouts, and security.",
      roleType: "super-admin",
      color: "#0f766e",
      isSystem: true,
      source: "firm",
      permissions: buildPropPermissionsPreset("full-rw"),
      assignedUsersCount: 1,
      createdAt: "2025-01-01T00:00:00.000Z",
      updatedAt: "2025-01-01T00:00:00.000Z",
    },
    {
      id: "sub-admin",
      name: "Sub-Admin / Operations",
      description: "Delegated leadership across trading, challenges, risk, payouts, and CRM without modifying tenant security settings.",
      roleType: "sub-admin",
      color: "#0284c7",
      isSystem: false,
      source: "firm",
      permissions: buildPropPermissionsPreset("sub-admin"),
      assignedUsersCount: 1,
      createdAt: "2025-02-10T00:00:00.000Z",
      updatedAt: "2025-02-10T00:00:00.000Z",
    },
    {
      id: "risk-manager",
      name: "Risk Manager",
      description: "Monitors real-time equity drawdown, breach registers, collusion flags, and pre-trade restrictions.",
      roleType: "risk-manager",
      color: "#b91c1c",
      isSystem: true,
      source: "firm",
      permissions: buildPropPermissionsPreset("risk-ops"),
      assignedUsersCount: 1,
      createdAt: "2025-01-01T00:00:00.000Z",
      updatedAt: "2025-01-01T00:00:00.000Z",
    },
    {
      id: "finance-manager",
      name: "Finance & Payouts Lead",
      description: "Approves trader withdrawals, reconciles ledgers, and reviews firm margin and affiliate splits.",
      roleType: "finance-manager",
      color: "#15803d",
      isSystem: true,
      source: "firm",
      permissions: buildPropPermissionsPreset("finance-ops"),
      assignedUsersCount: 1,
      createdAt: "2025-01-01T00:00:00.000Z",
      updatedAt: "2025-01-01T00:00:00.000Z",
    },
    {
      id: "support-agent",
      name: "Support Lead",
      description: "Resolves trader support tickets, reviews challenge states, and triages KYC and payout inquiries.",
      roleType: "support-lead",
      color: "#c2410c",
      isSystem: true,
      source: "firm",
      permissions: buildPropPermissionsPreset("support-ops"),
      assignedUsersCount: 1,
      createdAt: "2025-01-01T00:00:00.000Z",
      updatedAt: "2025-01-01T00:00:00.000Z",
    },
    {
      id: "compliance-auditor",
      name: "Compliance Auditor",
      description: "Read-only executive and compliance oversight across all firm modules with zero write privileges.",
      roleType: "viewer",
      color: "#475569",
      isSystem: false,
      source: "firm",
      permissions: buildPropPermissionsPreset("read-only"),
      assignedUsersCount: 0,
      createdAt: "2025-06-15T00:00:00.000Z",
      updatedAt: "2025-06-15T00:00:00.000Z",
    },
  ],
  INITIAL_STAFF,
);

const INITIAL_TEAM_ROLES_STATE: TeamRolesStoreState = {
  staff: INITIAL_STAFF,
  roles: INITIAL_ROLES,
};

/* ------------------------------------------------------------------ */
/* Persistence & Platform Admin Synchronization                        */
/* ------------------------------------------------------------------ */

const STORAGE_KEY = "pfaas:demo:team-roles";
const PLATFORM_ROLES_KEY = "pfaas:demo:prop-firm-roles:v1";
const PLATFORM_ROLE_ASSIGNMENTS_KEY = "pfaas:demo:prop-firm-role-assignments:v1";
const EVENT_NAME = "pfaas:prop:team-roles-updated";

export function mergePlatformRoles(
  baseRoles: readonly CustomRole[],
  platformRolesRaw: string | null,
): CustomRole[] {
  const normalizedBase: CustomRole[] = baseRoles.map((r) => ({
    ...r,
    roleType: isValidPropRoleType(r.roleType) ? r.roleType : "sub-admin",
    source: r.source ?? "firm",
    updatedAt: r.updatedAt ?? r.createdAt,
    permissions: normalizePropPermissions(r.permissions),
  }));

  if (!platformRolesRaw) return normalizedBase;
  try {
    const platformRoles = JSON.parse(platformRolesRaw);
    if (!Array.isArray(platformRoles)) return normalizedBase;
    const combined = [...normalizedBase];
    for (const pr of platformRoles) {
      if (!pr || typeof pr !== "object" || typeof pr.id !== "string") continue;
      const roleType: PropRoleType = isValidPropRoleType(pr.roleType)
        ? pr.roleType
        : "sub-admin";
      const mappedPerms = normalizePropPermissions(
        Array.isArray(pr.permissions) ? pr.permissions : undefined,
      );
      const existingIdx = combined.findIndex((r) => r.id === pr.id);
      if (existingIdx >= 0) {
        combined[existingIdx] = {
          ...combined[existingIdx],
          name: String(pr.name ?? combined[existingIdx].name),
          description: String(pr.description ?? combined[existingIdx].description),
          roleType,
          color: String(pr.color ?? combined[existingIdx].color),
          source: "platform",
          permissions: mappedPerms,
          updatedAt: String(pr.updatedAt ?? combined[existingIdx].updatedAt),
        };
      } else {
        combined.push({
          id: pr.id,
          name: String(pr.name ?? "Platform Role Template"),
          description: String(pr.description ?? "Provisioned by Platform Admin."),
          roleType,
          color: String(pr.color ?? PROP_ROLE_TYPE_META[roleType].defaultColor),
          isSystem: Boolean(pr.isSystem),
          source: "platform",
          permissions: mappedPerms,
          assignedUsersCount: 0,
          createdAt: String(pr.createdAt ?? new Date().toISOString()),
          updatedAt: String(pr.updatedAt ?? pr.createdAt ?? new Date().toISOString()),
        });
      }
    }
    return combined;
  } catch {
    return normalizedBase;
  }
}

let cachedSnapshotKey: string | null = null;
let cachedSnapshot: TeamRolesStoreState = INITIAL_TEAM_ROLES_STATE;

function readStoreState(): TeamRolesStoreState {
  if (typeof window === "undefined") return INITIAL_TEAM_ROLES_STATE;
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ??
      window.localStorage.getItem("pfaas:prop:team-roles:v1");
    const platformRolesRaw =
      window.localStorage.getItem(PLATFORM_ROLES_KEY) ??
      window.localStorage.getItem("pfaas_platform_prop_firm_roles_v1");
    const assignmentsRaw = window.localStorage.getItem(PLATFORM_ROLE_ASSIGNMENTS_KEY);
    const compositeKey = `${raw ?? "__init__"}::${platformRolesRaw ?? "__none__"}::${assignmentsRaw ?? "__none__"}`;
    if (cachedSnapshotKey === compositeKey) {
      return cachedSnapshot;
    }

    let baseStaff = INITIAL_TEAM_ROLES_STATE.staff;
    let baseRoles = INITIAL_TEAM_ROLES_STATE.roles;

    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.staff)) baseStaff = parsed.staff;
      if (Array.isArray(parsed?.roles)) baseRoles = parsed.roles;
    }

    const mergedRoles = mergePlatformRoles(baseRoles, platformRolesRaw);
    const syncedRoles = syncAssignedUserCounts(mergedRoles, baseStaff);

    cachedSnapshotKey = compositeKey;
    cachedSnapshot = {
      staff: baseStaff,
      roles: syncedRoles,
    };
    return cachedSnapshot;
  } catch {
    return INITIAL_TEAM_ROLES_STATE;
  }
}

function writeStoreState(state: TeamRolesStoreState): void {
  if (typeof window === "undefined") return;
  try {
    const syncedState: TeamRolesStoreState = {
      staff: state.staff,
      roles: syncAssignedUserCounts(state.roles, state.staff),
    };
    cachedSnapshotKey = null;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(syncedState));
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  } catch (e) {
    console.error("Failed to write team roles state", e);
  }
}

export function getTeamRolesStoreSnapshot(): TeamRolesStoreState {
  return readStoreState();
}

export function getTeamRolesServerSnapshot(): TeamRolesStoreState {
  return INITIAL_TEAM_ROLES_STATE;
}

export function subscribeTeamRolesStore(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => {
    cachedSnapshotKey = null;
    callback();
  };
  window.addEventListener(EVENT_NAME, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(EVENT_NAME, handler);
    window.removeEventListener("storage", handler);
  };
}

export function useTeamRolesStore(): TeamRolesStoreState {
  return useSyncExternalStore(
    subscribeTeamRolesStore,
    getTeamRolesStoreSnapshot,
    getTeamRolesServerSnapshot,
  );
}

/* ------------------------------------------------------------------ */
/* Store Mutations                                                     */
/* ------------------------------------------------------------------ */

export function inviteStaffMember(input: StaffInviteInput): StaffMember {
  const current = readStoreState();
  const role = current.roles.find((r) => r.id === input.roleId) ?? current.roles[0]!;
  const initials = input.name
    .trim()
    .split(/\s+/)
    .map((n) => n[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const now = new Date().toISOString();
  const newStaff: StaffMember = {
    id: `staff-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tenantId: input.tenantId ?? "tenant-alpha",
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    initials: initials || "ST",
    roleId: role.id,
    roleName: role.name,
    status: "invited",
    tenantAccess: input.tenantAccess.trim() || "All Desks",
    lastActiveAt: now,
    createdAt: now,
  };

  writeStoreState({
    staff: [newStaff, ...current.staff],
    roles: current.roles,
  });
  return newStaff;
}

export function updateStaffMemberRole(
  staffId: string,
  newRoleId: string,
  tenantAccess?: string,
): StaffMember | null {
  const current = readStoreState();
  const targetStaff = current.staff.find((s) => s.id === staffId);
  if (!targetStaff) return null;
  const newRole = current.roles.find((r) => r.id === newRoleId);
  if (!newRole) return null;

  let updatedMember: StaffMember | null = null;
  const updatedStaff = current.staff.map((s) => {
    if (s.id !== staffId) return s;
    updatedMember = {
      ...s,
      roleId: newRole.id,
      roleName: newRole.name,
      tenantAccess: tenantAccess !== undefined ? tenantAccess.trim() || s.tenantAccess : s.tenantAccess,
    };
    return updatedMember;
  });

  writeStoreState({ staff: updatedStaff, roles: current.roles });
  return updatedMember;
}

export function updateStaffMemberScope(staffId: string, tenantAccess: string): void {
  const current = readStoreState();
  const trimmed = tenantAccess.trim();
  if (!trimmed) return;
  const updatedStaff = current.staff.map((s) =>
    s.id === staffId ? { ...s, tenantAccess: trimmed } : s,
  );
  writeStoreState({ ...current, staff: updatedStaff });
}

export function updateStaffMemberStatus(staffId: string, status: StaffMemberStatus): void {
  const current = readStoreState();
  const updatedStaff = current.staff.map((s) =>
    s.id === staffId ? { ...s, status, lastActiveAt: new Date().toISOString() } : s,
  );
  writeStoreState({ staff: updatedStaff, roles: current.roles });
}

export function resendStaffInvite(staffId: string): StaffMember | null {
  const current = readStoreState();
  let found: StaffMember | null = null;
  const updatedStaff = current.staff.map((s) => {
    if (s.id !== staffId) return s;
    found = { ...s, lastActiveAt: new Date().toISOString() };
    return found;
  });
  if (found) {
    writeStoreState({ staff: updatedStaff, roles: current.roles });
  }
  return found;
}

export function createCustomRole(input: PropRoleInput): CustomRole {
  const current = readStoreState();
  const now = new Date().toISOString();
  const newRole: CustomRole = {
    id: `role-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: input.name.trim(),
    description: input.description.trim() || PROP_ROLE_TYPE_META[input.roleType].description,
    roleType: input.roleType,
    color: input.color || PROP_ROLE_TYPE_META[input.roleType].defaultColor,
    isSystem: false,
    source: "firm",
    permissions: normalizePropPermissions(input.permissions),
    assignedUsersCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  writeStoreState({
    ...current,
    roles: [...current.roles, newRole],
  });
  return newRole;
}

export function updateCustomRole(roleId: string, input: PropRoleInput): CustomRole | null {
  const current = readStoreState();
  const now = new Date().toISOString();
  let updatedRole: CustomRole | null = null;

  const updatedRoles = current.roles.map((r) => {
    if (r.id !== roleId) return r;
    updatedRole = {
      ...r,
      name: input.name.trim(),
      description: input.description.trim(),
      roleType: input.roleType,
      color: input.color,
      permissions: normalizePropPermissions(input.permissions),
      updatedAt: now,
    };
    return updatedRole;
  });

  if (!updatedRole) return null;

  // Keep denormalized staff.roleName synced with renamed roles
  const updatedStaff = current.staff.map((s) =>
    s.roleId === roleId ? { ...s, roleName: updatedRole!.name } : s,
  );

  writeStoreState({ staff: updatedStaff, roles: updatedRoles });
  return updatedRole;
}

export function cloneCustomRole(roleId: string): CustomRole | null {
  const current = readStoreState();
  const sourceRole = current.roles.find((r) => r.id === roleId);
  if (!sourceRole) return null;

  const existingNames = new Set(current.roles.map((r) => r.name.toLowerCase()));
  let candidateName = `${sourceRole.name} (Copy)`;
  let suffix = 2;
  while (existingNames.has(candidateName.toLowerCase())) {
    candidateName = `${sourceRole.name} (Copy ${suffix})`;
    suffix += 1;
  }

  return createCustomRole({
    name: candidateName,
    description: sourceRole.description,
    roleType: sourceRole.roleType === "super-admin" ? "sub-admin" : sourceRole.roleType,
    color: sourceRole.color,
    permissions: sourceRole.permissions.map((p) => ({ ...p })),
  });
}

export function deleteCustomRole(roleId: string): { success: boolean; error?: string } {
  const current = readStoreState();
  const role = current.roles.find((r) => r.id === roleId);
  if (!role) return { success: false, error: "Role not found." };

  const check = canDeletePropRole(role, current.staff);
  if (!check.allowed) {
    return { success: false, error: check.reason };
  }

  const updatedRoles = current.roles.filter((r) => r.id !== roleId);
  writeStoreState({ staff: current.staff, roles: updatedRoles });
  return { success: true };
}

export function resetTeamRolesStore(): void {
  writeStoreState(structuredClone(INITIAL_TEAM_ROLES_STATE));
}
