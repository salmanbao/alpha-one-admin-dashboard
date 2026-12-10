"use client";

/**
 * Platform Admin Prop Firm Role Templates & Tenant Access Governance Store.
 * Manages global and tenant-level prop firm role templates, sub-admin/super-admin definitions,
 * and granular resource module read/write access permissions across all platform modules.
 */

import { useState, useEffect, useCallback } from "react";

export type PropFirmRoleType = "super-admin" | "sub-admin" | "risk-manager" | "finance-manager" | "support-lead" | "custom";

export interface ModuleResourcePermission {
  moduleId: string;
  moduleName: string;
  canRead: boolean;
  canWrite: boolean;
}

export interface PlatformPropFirmRoleTemplate {
  id: string;
  name: string;
  description: string;
  roleType: PropFirmRoleType;
  color: string;
  isSystem: boolean;
  permissions: ModuleResourcePermission[];
  assignedTenantsCount: number;
  createdAt: string;
  updatedAt: string;
}

export const PLATFORM_PROP_MODULES: Array<{ id: string; name: string; description: string }> = [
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

const DEFAULT_FULL: ModuleResourcePermission[] = PLATFORM_PROP_MODULES.map((m) => ({
  moduleId: m.id,
  moduleName: m.name,
  canRead: true,
  canWrite: true,
}));

const DEFAULT_SUBADMIN: ModuleResourcePermission[] = PLATFORM_PROP_MODULES.map((m) => ({
  moduleId: m.id,
  moduleName: m.name,
  canRead: true,
  canWrite: !["settings", "economics"].includes(m.id),
}));

const DEFAULT_RISK: ModuleResourcePermission[] = PLATFORM_PROP_MODULES.map((m) => ({
  moduleId: m.id,
  moduleName: m.name,
  canRead: ["trading", "risk", "challenges", "ai"].includes(m.id),
  canWrite: ["risk"].includes(m.id),
}));

const DEFAULT_FINANCE: ModuleResourcePermission[] = PLATFORM_PROP_MODULES.map((m) => ({
  moduleId: m.id,
  moduleName: m.name,
  canRead: ["payouts", "accounting", "economics", "affiliates"].includes(m.id),
  canWrite: ["payouts", "accounting"].includes(m.id),
}));

const STORAGE_KEY = "pfaas_platform_prop_firm_roles_v1";

const INITIAL_ROLES: PlatformPropFirmRoleTemplate[] = [
  {
    id: "prop-super-admin",
    name: "Prop Firm Super Admin",
    description: "Complete unrestricted access across all 12 modules and tenant settings.",
    roleType: "super-admin",
    color: "#b83230",
    isSystem: true,
    permissions: DEFAULT_FULL,
    assignedTenantsCount: 14,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
  },
  {
    id: "prop-sub-admin",
    name: "Prop Firm Sub-Admin",
    description: "Operational management of trading, risk, payouts, and support with restricted settings write.",
    roleType: "sub-admin",
    color: "#0f766e",
    isSystem: true,
    permissions: DEFAULT_SUBADMIN,
    assignedTenantsCount: 22,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
  },
  {
    id: "prop-risk-manager",
    name: "Risk & Compliance Manager",
    description: "Monitoring drawdowns, daily losses, breach registers, and risk engine rules.",
    roleType: "risk-manager",
    color: "#7c3aed",
    isSystem: true,
    permissions: DEFAULT_RISK,
    assignedTenantsCount: 18,
    createdAt: "2025-01-10T00:00:00.000Z",
    updatedAt: "2025-01-10T00:00:00.000Z",
  },
  {
    id: "prop-finance-lead",
    name: "Finance & Payout Lead",
    description: "Managing trader withdrawals, profit splits, accounting ledger, and fee invoices.",
    roleType: "finance-manager",
    color: "#b45309",
    isSystem: true,
    permissions: DEFAULT_FINANCE,
    assignedTenantsCount: 12,
    createdAt: "2025-01-15T00:00:00.000Z",
    updatedAt: "2025-01-15T00:00:00.000Z",
  },
];

export function getPlatformPropFirmRoles(): PlatformPropFirmRoleTemplate[] {
  if (typeof window === "undefined") return INITIAL_ROLES;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_ROLES;
    return JSON.parse(raw);
  } catch {
    return INITIAL_ROLES;
  }
}

export function savePlatformPropFirmRoles(roles: PlatformPropFirmRoleTemplate[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(roles));
    window.dispatchEvent(new Event("pfaas_platform_prop_roles_changed"));
  } catch {}
}

export function usePlatformPropFirmRoles() {
  const [roles, setRoles] = useState<PlatformPropFirmRoleTemplate[]>(getPlatformPropFirmRoles);

  useEffect(() => {
    const handler = () => setRoles(getPlatformPropFirmRoles());
    window.addEventListener("pfaas_platform_prop_roles_changed", handler);
    window.addEventListener("storage", handler);
    return () => {
      window.removeEventListener("pfaas_platform_prop_roles_changed", handler);
      window.removeEventListener("storage", handler);
    };
  }, []);

  const createRole = useCallback((template: Omit<PlatformPropFirmRoleTemplate, "createdAt" | "updatedAt">) => {
    const current = getPlatformPropFirmRoles();
    const newRole: PlatformPropFirmRoleTemplate = {
      ...template,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const next = [newRole, ...current];
    savePlatformPropFirmRoles(next);
    setRoles(next);
  }, []);

  const updateRole = useCallback((id: string, partial: Partial<PlatformPropFirmRoleTemplate>) => {
    const current = getPlatformPropFirmRoles();
    const next = current.map((r) => (r.id === id ? { ...r, ...partial, updatedAt: new Date().toISOString() } : r));
    savePlatformPropFirmRoles(next);
    setRoles(next);
  }, []);

  const deleteRole = useCallback((id: string) => {
    const current = getPlatformPropFirmRoles();
    const next = current.filter((r) => r.id !== id);
    savePlatformPropFirmRoles(next);
    setRoles(next);
  }, []);

  return {
    roles,
    createRole,
    updateRole,
    deleteRole,
  };
}
