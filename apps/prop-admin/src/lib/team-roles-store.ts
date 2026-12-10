"use client";

/**
 * Prop Firm Team & Access Management Store
 * Manages staff members, custom roles, and granular resource/module read/write permissions.
 */

export type StaffMemberStatus = "active" | "invited" | "suspended" | "offboarded";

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
  roleType: "super-admin" | "sub-admin" | "operator" | "viewer";
  color: string;
  isSystem: boolean;
  permissions: ModuleResourcePermission[];
  assignedUsersCount: number;
  createdAt: string;
}

export interface TeamRolesStoreState {
  staff: StaffMember[];
  roles: CustomRole[];
}

export const PROP_MODULE_RESOURCES: Array<{ id: string; name: string; description: string }> = [
  { id: "trading", name: "Trading & Bridge Servers", description: "Account workspace, quote feed, bridge logs, and order execution." },
  { id: "challenges", name: "Challenges & Checkout", description: "Evaluation specs, pricing tiers, and checkout payment methods." },
  { id: "risk", name: "Risk Engine & Breaches", description: "Drawdown rules, daily loss limits, breach register, and collusion clusters." },
  { id: "payouts", name: "Payouts & Fraud Queue", description: "Trader withdrawal requests, approval workflows, and fraud flags." },
  { id: "economics", name: "Firm Economics & Exposure", description: "Net/gross notional exposure, fee splits, and revenue margins." },
  { id: "affiliates", name: "Affiliates & Coupons", description: "Partner commission tiers, referral tracking, and promo coupon codes." },
  { id: "accounting", name: "Accounting & Invoices", description: "Ledger reconciliations, P&L statements, and dunning invoices." },
  { id: "kyc", name: "KYC & AML Compliance", description: "Identity verification queues, portfolio screening, and risk cases." },
  { id: "crm", name: "CRM & Support Pipeline", description: "Trader support tickets, merchant CRM leads, and campaigns." },
  { id: "battle_arena", name: "Battle Arena & Duels", description: "Same and cross-challenge duels, escrow settlement, and integrity moderation." },
  { id: "ai", name: "AI Task Assistant", description: "AI-powered copilot workflows, prompt history, and model configuration." },
  { id: "settings", name: "Firm Settings & Team", description: "Tenant branding, security policies, webhook endpoints, and team access." },
];

const DEFAULT_FULL_PERMS: ModuleResourcePermission[] = PROP_MODULE_RESOURCES.map((m) => ({
  moduleId: m.id,
  moduleName: m.name,
  canRead: true,
  canWrite: true,
}));

const DEFAULT_RISK_PERMS: ModuleResourcePermission[] = PROP_MODULE_RESOURCES.map((m) => ({
  moduleId: m.id,
  moduleName: m.name,
  canRead: ["trading", "risk", "challenges", "ai"].includes(m.id),
  canWrite: ["risk"].includes(m.id),
}));

const DEFAULT_FINANCE_PERMS: ModuleResourcePermission[] = PROP_MODULE_RESOURCES.map((m) => ({
  moduleId: m.id,
  moduleName: m.name,
  canRead: ["payouts", "accounting", "economics", "affiliates"].includes(m.id),
  canWrite: ["payouts", "accounting"].includes(m.id),
}));

const DEFAULT_SUPPORT_PERMS: ModuleResourcePermission[] = PROP_MODULE_RESOURCES.map((m) => ({
  moduleId: m.id,
  moduleName: m.name,
  canRead: ["crm", "trading", "challenges", "payouts", "support"].includes(m.id),
  canWrite: ["crm"].includes(m.id),
}));

const INITIAL_TEAM_ROLES_STATE: TeamRolesStoreState = {
  staff: [
    {
      id: "staff-1",
      tenantId: "tenant-alpha",
      name: "Sarah Chen",
      email: "sarah@alphacapital.io",
      initials: "SC",
      roleId: "prop-admin",
      roleName: "Prop Firm Admin",
      status: "active",
      tenantAccess: "All Desks & Regions",
      lastActiveAt: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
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
      tenantAccess: "Alpha Capital Desk",
      lastActiveAt: new Date(Date.now() - 1000 * 60 * 120).toISOString(),
      createdAt: "2025-03-10T00:00:00.000Z",
    },
    {
      id: "staff-3",
      tenantId: "tenant-alpha",
      name: "Priya Nair",
      email: "priya@alphacapital.io",
      initials: "PN",
      roleId: "finance-manager",
      roleName: "Finance Manager",
      status: "active",
      tenantAccess: "Global Finance Desk",
      lastActiveAt: new Date(Date.now() - 1000 * 60 * 300).toISOString(),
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
      tenantAccess: "Alpha Capital Desk",
      lastActiveAt: new Date(Date.now() - 1000 * 60 * 1440).toISOString(),
      createdAt: new Date().toISOString(),
    },
  ],
  roles: [
    {
      id: "prop-admin",
      name: "Prop Firm Admin",
      description: "Full administrative control of the prop firm tenant and all modules.",
      roleType: "super-admin",
      color: "#0f766e",
      isSystem: true,
      permissions: DEFAULT_FULL_PERMS,
      assignedUsersCount: 1,
      createdAt: "2025-01-01T00:00:00.000Z",
    },
    {
      id: "sub-admin",
      name: "Sub-Admin / Operations",
      description: "Delegated administrative authority across operations, payouts, and risk overrides.",
      roleType: "sub-admin",
      color: "#0284c7",
      isSystem: false,
      permissions: PROP_MODULE_RESOURCES.map((m) => ({
        moduleId: m.id,
        moduleName: m.name,
        canRead: true,
        canWrite: !["settings"].includes(m.id),
      })),
      assignedUsersCount: 1,
      createdAt: "2025-02-10T00:00:00.000Z",
    },
    {
      id: "risk-manager",
      name: "Risk Manager",
      description: "Monitors real-time equity drawdown, breach flags, and pre-trade restrictions.",
      roleType: "operator",
      color: "#b91c1c",
      isSystem: true,
      permissions: DEFAULT_RISK_PERMS,
      assignedUsersCount: 1,
      createdAt: "2025-01-01T00:00:00.000Z",
    },
    {
      id: "finance-manager",
      name: "Finance Manager",
      description: "Handles trader payout approvals, accounting reconciliations, and fee splits.",
      roleType: "operator",
      color: "#15803d",
      isSystem: true,
      permissions: DEFAULT_FINANCE_PERMS,
      assignedUsersCount: 1,
      createdAt: "2025-01-01T00:00:00.000Z",
    },
    {
      id: "support-agent",
      name: "Support Agent",
      description: "Handles incoming support tickets and trader account inquiries.",
      roleType: "viewer",
      color: "#c2410c",
      isSystem: true,
      permissions: DEFAULT_SUPPORT_PERMS,
      assignedUsersCount: 0,
      createdAt: "2025-01-01T00:00:00.000Z",
    },
  ],
};

const STORAGE_KEY = "pfaas:prop:team-roles:v1";
const EVENT_NAME = "pfaas:prop:team-roles-updated";

function readStoreState(): TeamRolesStoreState {
  if (typeof window === "undefined") return INITIAL_TEAM_ROLES_STATE;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_TEAM_ROLES_STATE;
    const parsed = JSON.parse(raw);
    let combinedRoles: CustomRole[] = Array.isArray(parsed.roles) ? parsed.roles : INITIAL_TEAM_ROLES_STATE.roles;

    // Synchronize global role templates provisioned by Platform Admin
    const platformRolesRaw = localStorage.getItem("pfaas_platform_prop_firm_roles_v1");
    if (platformRolesRaw) {
      try {
        const platformRoles = JSON.parse(platformRolesRaw);
        if (Array.isArray(platformRoles)) {
          for (const pr of platformRoles) {
            if (!combinedRoles.some((r) => r.id === pr.id)) {
              combinedRoles = [
                ...combinedRoles,
                {
                  id: pr.id,
                  name: pr.name,
                  description: pr.description,
                  roleType: pr.roleType === "super-admin" ? "super-admin" : "sub-admin",
                  color: pr.color,
                  isSystem: pr.isSystem,
                  permissions: pr.permissions,
                  assignedUsersCount: 0,
                  createdAt: pr.createdAt,
                },
              ];
            }
          }
        }
      } catch {}
    }

    return {
      staff: Array.isArray(parsed.staff) ? parsed.staff : INITIAL_TEAM_ROLES_STATE.staff,
      roles: combinedRoles,
    };
  } catch {
    return INITIAL_TEAM_ROLES_STATE;
  }
}

function writeStoreState(state: TeamRolesStoreState): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  } catch (e) {
    console.error("Failed to write team roles state", e);
  }
}

export function getTeamRolesStoreSnapshot(): TeamRolesStoreState {
  return readStoreState();
}

export function subscribeTeamRolesStore(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(EVENT_NAME, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT_NAME, callback);
    window.removeEventListener("storage", callback);
  };
}

export function inviteStaffMember(input: {
  name: string;
  email: string;
  roleId: string;
  tenantAccess: string;
  tenantId?: string;
}): StaffMember {
  const current = readStoreState();
  const role = current.roles.find((r) => r.id === input.roleId) ?? current.roles[0]!;
  const initials = input.name
    .split(" ")
    .map((n) => n[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const newStaff: StaffMember = {
    id: `staff-${Date.now()}`,
    tenantId: input.tenantId ?? "tenant-alpha",
    name: input.name.trim(),
    email: input.email.trim(),
    initials: initials || "ST",
    roleId: role.id,
    roleName: role.name,
    status: "invited",
    tenantAccess: input.tenantAccess.trim() || "All Desks",
    lastActiveAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  };

  const updatedRoles = current.roles.map((r) =>
    r.id === role.id ? { ...r, assignedUsersCount: r.assignedUsersCount + 1 } : r,
  );

  writeStoreState({
    staff: [newStaff, ...current.staff],
    roles: updatedRoles,
  });
  return newStaff;
}

export function updateStaffMemberRole(staffId: string, newRoleId: string): void {
  const current = readStoreState();
  const targetStaff = current.staff.find((s) => s.id === staffId);
  if (!targetStaff) return;
  const oldRoleId = targetStaff.roleId;
  const newRole = current.roles.find((r) => r.id === newRoleId);
  if (!newRole) return;

  const updatedStaff = current.staff.map((s) =>
    s.id === staffId ? { ...s, roleId: newRole.id, roleName: newRole.name } : s,
  );

  const updatedRoles = current.roles.map((r) => {
    if (r.id === oldRoleId && r.id !== newRoleId) {
      return { ...r, assignedUsersCount: Math.max(0, r.assignedUsersCount - 1) };
    }
    if (r.id === newRoleId && r.id !== oldRoleId) {
      return { ...r, assignedUsersCount: r.assignedUsersCount + 1 };
    }
    return r;
  });

  writeStoreState({ staff: updatedStaff, roles: updatedRoles });
}

export function updateStaffMemberStatus(staffId: string, status: StaffMemberStatus): void {
  const current = readStoreState();
  const updatedStaff = current.staff.map((s) => (s.id === staffId ? { ...s, status } : s));
  writeStoreState({ ...current, staff: updatedStaff });
}

export function createCustomRole(input: {
  name: string;
  description: string;
  roleType: CustomRole["roleType"];
  color: string;
  permissions: ModuleResourcePermission[];
}): CustomRole {
  const current = readStoreState();
  const newRole: CustomRole = {
    id: `role-${Date.now()}`,
    name: input.name.trim(),
    description: input.description.trim(),
    roleType: input.roleType,
    color: input.color || "#4f46e5",
    isSystem: false,
    permissions: input.permissions,
    assignedUsersCount: 0,
    createdAt: new Date().toISOString(),
  };
  writeStoreState({
    ...current,
    roles: [...current.roles, newRole],
  });
  return newRole;
}

export function updateCustomRole(
  roleId: string,
  input: {
    name: string;
    description: string;
    roleType: CustomRole["roleType"];
    color: string;
    permissions: ModuleResourcePermission[];
  },
): void {
  const current = readStoreState();
  const updatedRoles = current.roles.map((r) => {
    if (r.id !== roleId) return r;
    return {
      ...r,
      name: input.name.trim(),
      description: input.description.trim(),
      roleType: input.roleType,
      color: input.color,
      permissions: input.permissions,
    };
  });
  writeStoreState({ ...current, roles: updatedRoles });
}

export function deleteCustomRole(roleId: string): { success: boolean; error?: string } {
  const current = readStoreState();
  const role = current.roles.find((r) => r.id === roleId);
  if (!role) return { success: false, error: "Role not found" };
  if (role.isSystem) return { success: false, error: "Cannot delete system roles" };
  if (role.assignedUsersCount > 0) {
    return { success: false, error: `Cannot delete role with ${role.assignedUsersCount} active staff assigned.` };
  }
  const updatedRoles = current.roles.filter((r) => r.id !== roleId);
  writeStoreState({ ...current, roles: updatedRoles });
  return { success: true };
}

export function resetTeamRolesStore(): void {
  writeStoreState(structuredClone(INITIAL_TEAM_ROLES_STATE));
}
