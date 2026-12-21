"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

interface RoleRecord {
  id: string;
  name: string;
  scopeBadge: string;
  scopeKey: "prop" | "trader" | "finance" | "root";
  type: "System" | "Custom";
  members: number;
  permCount: number;
  description: string;
  accentClass: string;
  ringClass: string;
  highlights: string[];
  permissions: Record<string, boolean>;
}

interface PermissionGroup {
  id: string;
  title: string;
  totalRights: number;
  restricted?: boolean;
  items: { key: string; label: string }[];
}

const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    id: "trading",
    title: "Trading & Position Surveillance",
    totalRights: 18,
    items: [
      { key: "trading.force_close_position", label: "Force close live positions" },
      { key: "trading.adjust_drawdown_limit", label: "Adjust trailing drawdown limits" },
      { key: "trading.view_live_positions", label: "View streaming execution logs" },
    ],
  },
  {
    id: "risk",
    title: "Risk Rules & Breach Remediation",
    totalRights: 24,
    items: [
      { key: "risk.resolve_breach_manual", label: "Resolve soft breaches manually" },
      { key: "risk.escalate_aml_flag", label: "Escalate suspicious AML flag" },
      { key: "risk.manage_alerts", label: "Manage risk desk alert thresholds" },
    ],
  },
  {
    id: "payouts",
    title: "Payouts & Disbursements",
    totalRights: 12,
    items: [
      { key: "payouts.authorize_disbursement", label: "Authorize profit-split batches" },
      { key: "payouts.force_settlement", label: "Force hot-wallet bypass settlement" },
      { key: "payouts.reconcile_statements", label: "Reconcile bank & PSP statements" },
    ],
  },
  {
    id: "core",
    title: "Platform Core Configuration",
    totalRights: 16,
    restricted: true,
    items: [
      { key: "core.hsm_key_rotation", label: "Rotate HSM signing keys (Root)" },
      { key: "core.emergency_killswitch", label: "Engage emergency killswitch (Root)" },
    ],
  },
];

const ACCENT_PALETTE = [
  { id: "primary", label: "Forest Primary", dot: "bg-primary", ring: "ring-primary/20" },
  { id: "emerald", label: "Emerald", dot: "bg-[#10b981]", ring: "ring-[#10b981]/20" },
  { id: "blue", label: "Cobalt Blue", dot: "bg-[#3b82f6]", ring: "ring-[#3b82f6]/20" },
  { id: "tertiary", label: "Amber Ochre", dot: "bg-tertiary", ring: "ring-tertiary/20" },
  { id: "error", label: "Crimson Alert", dot: "bg-error", ring: "ring-error/20" },
  { id: "tsc", label: "Slate Charcoal", dot: "bg-muted-foreground", ring: "ring-muted-foreground/20" },
];

const INITIAL_ROLES: RoleRecord[] = [
  {
    id: "role-super-admin",
    name: "Super Admin (CRO)",
    scopeBadge: "Platform Root",
    scopeKey: "root",
    type: "System",
    members: 6,
    permCount: 168,
    description: "Unrestricted operational, risk override, and cryptographic ledger root execution privileges.",
    accentClass: "bg-error",
    ringClass: "ring-error/10",
    highlights: ["Full Risk Control", "WORM Ledger Sign-off", "Fiat & Crypto Payout", "Emergency Killswitch"],
    permissions: {
      "trading.force_close_position": true,
      "trading.adjust_drawdown_limit": true,
      "trading.view_live_positions": true,
      "risk.resolve_breach_manual": true,
      "risk.escalate_aml_flag": true,
      "risk.manage_alerts": true,
      "payouts.authorize_disbursement": true,
      "payouts.force_settlement": true,
      "payouts.reconcile_statements": true,
      "core.hsm_key_rotation": true,
      "core.emergency_killswitch": true,
    },
  },
  {
    id: "role-risk-desk",
    name: "Risk Desk Manager",
    scopeBadge: "Prop Admin",
    scopeKey: "prop",
    type: "System",
    members: 12,
    permCount: 124,
    description: "Full oversight of drawdown breaches, manual position liquidation, trader suspension, and VaR recalculations.",
    accentClass: "bg-primary",
    ringClass: "ring-primary/20",
    highlights: ["Force Close Positions", "Adjust Account Drawdown", "Resolve Breaches", "Manage Risk Alerts"],
    permissions: {
      "trading.force_close_position": true,
      "trading.adjust_drawdown_limit": true,
      "trading.view_live_positions": true,
      "risk.resolve_breach_manual": true,
      "risk.escalate_aml_flag": false,
      "risk.manage_alerts": true,
      "payouts.authorize_disbursement": true,
      "payouts.force_settlement": false,
      "payouts.reconcile_statements": false,
      "core.hsm_key_rotation": false,
      "core.emergency_killswitch": false,
    },
  },
  {
    id: "role-finance",
    name: "Finance & Settlement",
    scopeBadge: "Prop Admin",
    scopeKey: "finance",
    type: "Custom",
    members: 8,
    permCount: 98,
    description: "Disbursement verification, bank reconciliation, PSP invoice approval, and dual-custody payout authorization.",
    accentClass: "bg-[#3b82f6]",
    ringClass: "ring-[#3b82f6]/10",
    highlights: ["Authorize Payouts ($50k+)", "Reconcile Bank Statements", "Generate Tax/VAT Ledgers"],
    permissions: {
      "trading.force_close_position": false,
      "trading.adjust_drawdown_limit": false,
      "trading.view_live_positions": true,
      "risk.resolve_breach_manual": false,
      "risk.escalate_aml_flag": false,
      "risk.manage_alerts": false,
      "payouts.authorize_disbursement": true,
      "payouts.force_settlement": true,
      "payouts.reconcile_statements": true,
      "core.hsm_key_rotation": false,
      "core.emergency_killswitch": false,
    },
  },
  {
    id: "role-compliance",
    name: "Compliance & AML",
    scopeBadge: "Prop Admin",
    scopeKey: "prop",
    type: "System",
    members: 9,
    permCount: 86,
    description: "Document verification, sanctions screening, PEP review, suspicious activity report (SAR) generation.",
    accentClass: "bg-[#8b5cf6]",
    ringClass: "ring-[#8b5cf6]/10",
    highlights: ["Approve/Reject KYC", "Escalate AML Cases", "FINRA 4511 WORM Export"],
    permissions: {
      "trading.force_close_position": false,
      "trading.adjust_drawdown_limit": false,
      "trading.view_live_positions": true,
      "risk.resolve_breach_manual": false,
      "risk.escalate_aml_flag": true,
      "risk.manage_alerts": true,
      "payouts.authorize_disbursement": true,
      "payouts.force_settlement": false,
      "payouts.reconcile_statements": false,
      "core.hsm_key_rotation": false,
      "core.emergency_killswitch": false,
    },
  },
  {
    id: "role-support",
    name: "Senior Support Desk",
    scopeBadge: "Trader Support",
    scopeKey: "trader",
    type: "Custom",
    members: 18,
    permCount: 54,
    description: "Ticket triage, trader credential re-dispatch, trading rule guidance, and SLA escalation handling.",
    accentClass: "bg-[#0d9488]",
    ringClass: "ring-[#0d9488]/10",
    highlights: ["Masked Credentials", "Re-Send Welcome Pack", "Update Ticket SLA"],
    permissions: {
      "trading.force_close_position": false,
      "trading.adjust_drawdown_limit": false,
      "trading.view_live_positions": true,
      "risk.resolve_breach_manual": false,
      "risk.escalate_aml_flag": false,
      "risk.manage_alerts": false,
      "payouts.authorize_disbursement": false,
      "payouts.force_settlement": false,
      "payouts.reconcile_statements": false,
      "core.hsm_key_rotation": false,
      "core.emergency_killswitch": false,
    },
  },
  {
    id: "role-affiliate",
    name: "Affiliate Ops Lead",
    scopeBadge: "Growth Desk",
    scopeKey: "prop",
    type: "Custom",
    members: 11,
    permCount: 62,
    description: "Affiliate tier adjustments, coupon creation, referral tracking audits, and commission statement validation.",
    accentClass: "bg-tertiary-container",
    ringClass: "ring-tertiary/10",
    highlights: ["Create Custom Coupons", "Approve Tier Upgrades", "First-Touch Attribution"],
    permissions: {
      "trading.force_close_position": false,
      "trading.adjust_drawdown_limit": false,
      "trading.view_live_positions": false,
      "risk.resolve_breach_manual": false,
      "risk.escalate_aml_flag": false,
      "risk.manage_alerts": false,
      "payouts.authorize_disbursement": false,
      "payouts.force_settlement": false,
      "payouts.reconcile_statements": true,
      "core.hsm_key_rotation": false,
      "core.emergency_killswitch": false,
    },
  },
];

const PERMISSION_ROWS = [
  { permission: "trading.force_close_position", category: "Trading Operations", impact: "High Impact", note: "Executes emergency market liquidation order across matched LP book." },
  { permission: "trading.adjust_drawdown_limit", category: "Trading Operations", impact: "Desk Override", note: "Overrides maximum trailing threshold on proprietary funded accounts." },
  { permission: "trading.view_live_positions", category: "Trading Operations", impact: "Monitoring", note: "Read-only streaming websocket access to active execution logs and orders." },
  { permission: "risk.resolve_breach_manual", category: "Risk Management", impact: "Level 4 Ops", note: "Authorizes operational resets on hard-stop soft breaches within 24h window." },
  { permission: "risk.escalate_aml_flag", category: "Risk Management", impact: "AML Exclusive", note: "Submits anti-structuring & suspicious account freeze order to compliance silo." },
  { permission: "payouts.authorize_disbursement", category: "Payouts & Disbursements", impact: "Dual-Custody", note: "Authorizes release of profit-split wire batches to verified merchant accounts." },
  { permission: "payouts.force_settlement", category: "Payouts & Disbursements", impact: "Hot-Wallet Bypass", note: "Immediate hot-wallet settlement authorization outside automated batching." },
  { permission: "payouts.reconcile_statements", category: "Payouts & Disbursements", impact: "Treasury", note: "Reconciles PSP invoices and bank clearing statements against ledger." },
];

export function RolesManagementStitchPage() {
  const { navigate, user } = usePlatform();
  const [roles, setRoles] = React.useState<RoleRecord[]>(INITIAL_ROLES);
  const [selectedRoleId, setSelectedRoleId] = React.useState<string>("role-risk-desk");

  const [so0, setSo0] = React.useState(false);
  const [so1, setSo1] = React.useState(false);
  const [tab, setTab] = React.useState<"roles" | "matrix" | "access">("roles");
  const [newRoleOpen, setNewRoleOpen] = React.useState(false);
  const [newRoleName, setNewRoleName] = React.useState("");
  const [newRoleScope, setNewRoleScope] = React.useState<RoleRecord["scopeKey"]>("prop");
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [selectedBulkRoles, setSelectedBulkRoles] = React.useState<string[]>(["Risk Desk Manager", "Compliance & AML"]);

  const [roleSearch, setRoleSearch] = React.useState("");
  const [scopeFilter, setScopeFilter] = React.useState("all");
  const [typeFilter, setTypeFilter] = React.useState("all");

  const [diffFilter, setDiffFilter] = React.useState<"all" | "diff" | "common">("all");
  const [permSearch, setPermSearch] = React.useState("");
  const [compareRoleAId, setCompareRoleAId] = React.useState("role-risk-desk");
  const [compareRoleBId, setCompareRoleBId] = React.useState("role-compliance");

  const [mutation, setMutation] = React.useState<"grant" | "revoke">("revoke");
  const [targetPermKey, setTargetPermKey] = React.useState("payouts.force_settlement");
  const [justification, setJustification] = React.useState(
    "Quarterly least-privilege audit: reassigning force-settlement strictly to Finance Desk Head.",
  );
  const [requireQuorum, setRequireQuorum] = React.useState(true);

  const selectedRole = React.useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? roles[0],
    [roles, selectedRoleId],
  );

  const [draftName, setDraftName] = React.useState(selectedRole.name);
  const [draftDesc, setDraftDesc] = React.useState(selectedRole.description);
  const [draftAccent, setDraftAccent] = React.useState(selectedRole.accentClass);
  const [draftPerms, setDraftPerms] = React.useState<Record<string, boolean>>(selectedRole.permissions);
  const [expandedGroups, setExpandedGroups] = React.useState<Record<string, boolean>>({ payouts: true });

  React.useEffect(() => {
    setDraftName(selectedRole.name);
    setDraftDesc(selectedRole.description);
    setDraftAccent(selectedRole.accentClass);
    setDraftPerms(selectedRole.permissions);
  }, [selectedRole]);

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));
  useEscapeKey(newRoleOpen, () => setNewRoleOpen(false));
  useEscapeKey(bulkOpen, () => setBulkOpen(false));

  const filteredRoles = React.useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    return roles.filter((r) => {
      const scopeOk =
        scopeFilter === "all" ||
        (scopeFilter === "prop" && (r.scopeKey === "prop" || r.scopeKey === "root")) ||
        (scopeFilter === "trader" && r.scopeKey === "trader") ||
        (scopeFilter === "finance" && r.scopeKey === "finance");
      const typeOk =
        typeFilter === "all" ||
        (typeFilter === "system" && r.type === "System") ||
        (typeFilter === "custom" && r.type === "Custom");
      const queryOk =
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.highlights.some((h) => h.toLowerCase().includes(q));
      return scopeOk && typeOk && queryOk;
    });
  }, [roles, roleSearch, scopeFilter, typeFilter]);

  const compareA = roles.find((r) => r.id === compareRoleAId) ?? roles[1] ?? roles[0];
  const compareB = roles.find((r) => r.id === compareRoleBId) ?? roles[3] ?? roles[0];

  const comparisonRows = React.useMemo(() => {
    return PERMISSION_ROWS.map((row) => {
      const aGranted = !!compareA.permissions[row.permission];
      const bGranted = !!compareB.permissions[row.permission];
      const kind = aGranted === bGranted ? "common" : "diff";
      return {
        ...row,
        aGranted,
        bGranted,
        kind,
        roleAStatus: aGranted ? "Granted" : "Not Granted",
        roleBStatus: bGranted ? "Granted" : "Not Granted",
      };
    });
  }, [compareA, compareB]);

  const filteredComparisonRows = React.useMemo(() => {
    const q = permSearch.trim().toLowerCase();
    return comparisonRows.filter(
      (r) =>
        (diffFilter === "all" || diffFilter === r.kind) &&
        (!q || r.permission.toLowerCase().includes(q) || r.category.toLowerCase().includes(q)),
    );
  }, [comparisonRows, diffFilter, permSearch]);

  const toggleBulkRole = (name: string) => {
    setSelectedBulkRoles((prev) => (prev.includes(name) ? prev.filter((r) => r !== name) : [...prev, name]));
  };

  const exportMatrix = () => {
    exportToCsv(
      comparisonRows,
      [
        { key: "permission", header: "Permission", value: (r) => r.permission },
        { key: "category", header: "Category", value: (r) => r.category },
        { key: "kind", header: "Comparison", value: (r) => (r.kind === "diff" ? "Difference" : "Common") },
        { key: "roleA", header: compareA.name, value: (r) => r.roleAStatus },
        { key: "roleB", header: compareB.name, value: (r) => r.roleBStatus },
      ],
      "permission-matrix.csv",
    );
    recordAudit({
      action: "Exported RBAC permission matrix",
      entity: "rbac",
      summary: `Exported matrix (${compareA.name} vs ${compareB.name}) to CSV`,
    });
  };

  const handleSaveRoleChanges = () => {
    const enabledKeys = Object.values(draftPerms).filter(Boolean).length;
    const baseDelta = enabledKeys - Object.values(selectedRole.permissions).filter(Boolean).length;
    const nextPermCount = Math.max(0, Math.min(168, selectedRole.permCount + baseDelta * 6));
    setRoles((prev) =>
      prev.map((r) =>
        r.id === selectedRole.id
          ? {
              ...r,
              name: draftName.trim() || r.name,
              description: draftDesc.trim() || r.description,
              accentClass: draftAccent,
              permissions: { ...draftPerms },
              permCount: nextPermCount,
            }
          : r,
      ),
    );
    recordAudit({
      action: "Saved RBAC role entitlements",
      entity: "rbac",
      entityId: selectedRole.id,
      summary: `Updated "${draftName.trim() || selectedRole.name}" (${enabledKeys} checked modules, ${nextPermCount}/168 rights)`,
    });
    toast({
      title: "Role changes saved",
      description: `${draftName.trim() || selectedRole.name} entitlements signed with HSM key and committed to WORM storage.`,
    });
  };

  const handleExportSingleRoleJson = () => {
    const payload = {
      id: selectedRole.id,
      role: draftName,
      description: draftDesc,
      type: selectedRole.type,
      exportedAt: new Date().toISOString(),
      permissions: draftPerms,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selectedRole.id}-entitlements.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    recordAudit({
      action: "Exported single role manifest",
      entity: "rbac",
      entityId: selectedRole.id,
      summary: `Downloaded ${selectedRole.id}-entitlements.json`,
    });
    toast({ title: "Role exported", description: `${selectedRole.id}-entitlements.json downloaded.` });
  };

  const handleDeleteSelectedRole = () => {
    if (selectedRole.members > 0) {
      toast({
        title: "Delete blocked",
        description: `${selectedRole.members} members are still assigned to ${selectedRole.name}. Reassign them before deleting the role.`,
        variant: "destructive",
      });
      return;
    }
    const remaining = roles.filter((r) => r.id !== selectedRole.id);
    setRoles(remaining);
    setSelectedRoleId(remaining[0]?.id ?? "");
    recordAudit({
      action: "Deleted custom role",
      entity: "rbac",
      entityId: selectedRole.id,
      summary: `Deleted unassigned role "${selectedRole.name}"`,
    });
    toast({ title: "Role deleted", description: `"${selectedRole.name}" removed from tenant RBAC catalog.` });
  };

  const handleCreateCustomRole = () => {
    const trimmed = newRoleName.trim();
    if (!trimmed) return;
    const scopeMap: Record<RoleRecord["scopeKey"], string> = {
      prop: "Prop Admin",
      trader: "Trader Support",
      finance: "Finance Ops",
      root: "Platform Root",
    };
    const created: RoleRecord = {
      id: `role-custom-${Date.now()}`,
      name: trimmed,
      scopeBadge: scopeMap[newRoleScope],
      scopeKey: newRoleScope,
      type: "Custom",
      members: 0,
      permCount: 0,
      description: "Custom extended operator role created in TerraDesk RBAC workbench.",
      accentClass: "bg-primary",
      ringClass: "ring-primary/20",
      highlights: ["Custom Policy Set", "Zero Members Assigned"],
      permissions: {},
    };
    setRoles((prev) => [created, ...prev]);
    setSelectedRoleId(created.id);
    setNewRoleName("");
    setNewRoleOpen(false);
    recordAudit({
      action: "Created custom RBAC role",
      entity: "rbac",
      entityId: created.id,
      summary: `Created custom role "${created.name}" (${created.scopeBadge})`,
    });
    toast({ title: "Role created", description: `"${created.name}" added as a draft custom role — 0 permissions granted.` });
  };

  const handleCloneCombined = () => {
    const unionPerms: Record<string, boolean> = {};
    for (const row of PERMISSION_ROWS) {
      unionPerms[row.permission] = Boolean(compareA.permissions[row.permission] || compareB.permissions[row.permission]);
    }
    const grantedCount = Object.values(unionPerms).filter(Boolean).length;
    const cloned: RoleRecord = {
      id: `role-union-${Date.now()}`,
      name: `${compareA.name.split(" ")[0]} + ${compareB.name.split(" ")[0]} Combined`,
      scopeBadge: "Prop Admin",
      scopeKey: "prop",
      type: "Custom",
      members: 0,
      permCount: Math.min(168, grantedCount * 14),
      description: `Combined union of ${compareA.name} and ${compareB.name} entitlements.`,
      accentClass: "bg-[#3b82f6]",
      ringClass: "ring-[#3b82f6]/15",
      highlights: ["Combined Union", `${grantedCount} Modules Active`],
      permissions: unionPerms,
    };
    setRoles((prev) => [cloned, ...prev]);
    setSelectedRoleId(cloned.id);
    setSo0(false);
    recordAudit({
      action: "Cloned combined role template",
      entity: "rbac",
      entityId: cloned.id,
      summary: `Cloned union of ${compareA.name} + ${compareB.name} as "${cloned.name}"`,
    });
    toast({
      title: "Combined role cloned",
      description: `Saved "${cloned.name}" and opened it in the Role Editor.`,
    });
  };

  const handleExportComparisonDiff = () => {
    const payload = {
      comparedAt: new Date().toISOString(),
      roleA: compareA.name,
      roleB: compareB.name,
      differences: comparisonRows,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rbac-diff-${compareA.id}-vs-${compareB.id}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    recordAudit({
      action: "Exported role comparison diff",
      entity: "rbac",
      summary: `Downloaded diff bundle comparing ${compareA.name} vs ${compareB.name}`,
    });
    toast({ title: "Diff exported", description: `Comparison bundle downloaded as JSON.` });
  };

  const handleApplyCompareTemplate = () => {
    setDraftPerms((prev) => ({ ...prev, ...compareA.permissions }));
    setRoles((prev) =>
      prev.map((r) =>
        r.id === selectedRole.id
          ? { ...r, permissions: { ...r.permissions, ...compareA.permissions } }
          : r,
      ),
    );
    setSo0(false);
    recordAudit({
      action: "Applied comparison role template",
      entity: "rbac",
      entityId: selectedRole.id,
      summary: `Merged ${compareA.name} template entitlements into ${selectedRole.name}`,
    });
    toast({
      title: "Template applied",
      description: `${compareA.name} entitlements merged into ${selectedRole.name}.`,
    });
  };

  const handleConfirmEntitlementMutation = () => {
    if (justification.trim().length < 20) {
      toast({
        title: "Justification too short",
        description: "Operator justification must be at least 20 characters for FINRA Rule 4511.",
        variant: "destructive",
      });
      return;
    }
    const granted = mutation === "grant";
    setRoles((prev) =>
      prev.map((r) =>
        r.id === selectedRole.id
          ? {
              ...r,
              permissions: { ...r.permissions, [targetPermKey]: granted },
              permCount: Math.max(0, Math.min(168, r.permCount + (granted ? 1 : -1))),
            }
          : r,
      ),
    );
    setDraftPerms((prev) => ({ ...prev, [targetPermKey]: granted }));
    setSo1(false);
    recordAudit({
      action: granted ? "Granted cryptographic entitlement" : "Revoked cryptographic entitlement",
      entity: "rbac",
      entityId: selectedRole.id,
      severity: granted ? "info" : "warning",
      summary: `${targetPermKey} ${granted ? "granted to" : "revoked from"} ${selectedRole.name} (quorum=${requireQuorum}) — ${justification.trim()}`,
    });
    toast({
      title: granted ? "Entitlement granted" : "Entitlement revoked",
      description: `${targetPermKey} ${granted ? "granted to" : "revoked from"} ${selectedRole.name} and committed to WORM storage.`,
      variant: granted ? undefined : "destructive",
    });
  };

  const activeDraftCheckedCount = Object.values(draftPerms).filter(Boolean).length;
  const commonCount = comparisonRows.filter((r) => r.kind === "common").length;
  const uniqueACount = comparisonRows.filter((r) => r.aGranted && !r.bGranted).length;
  const uniqueBCount = comparisonRows.filter((r) => !r.aGranted && r.bGranted).length;

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="mb-5 flex items-center justify-between px-4 py-2.5 bg-surface-container rounded-xl text-xs text-on-surface-variant font-mono">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-block w-2 h-2 rounded-full bg-primary animate-pulse"></span>
            <span className="font-semibold text-primary">SEC 17A-4 &amp; FINRA 4511 ENFORCED</span>
            <span>·</span>
            <span>Cryptographic RBAC Engine</span>
            <span>·</span>
            <span>Dual-Quorum Authorization</span>
            <span>·</span>
            <span>SOC 2 Type II Enforced</span>
          </div>
          <div className="hidden lg:flex items-center gap-2 font-body">
            <span className="text-muted-foreground">Active Scope:</span>
            <span className="px-2 py-0.5 rounded bg-surface-container-high text-on-surface font-semibold text-[11px]">
              Alpha Capital Media (Node-04)
            </span>
          </div>
        </div>

        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-6 pb-6">
          <div className="flex items-start gap-4 max-w-3xl">
            <div className="w-12 h-12 rounded-xl bg-[#e8f0ec] text-primary flex items-center justify-center shrink-0 shadow-sm">
              <PortalIcon name="security" className="text-2xl" fill />
            </div>
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-2xl lg:text-3xl font-headline font-bold text-on-surface tracking-tight leading-tight">
                  Roles &amp; Permissions
                </h1>
                <span className="bg-primary/10 text-primary text-xs font-semibold px-2.5 py-1 rounded-full">
                  v4.12 Live Spec
                </span>
              </div>
              <p className="mt-1 text-sm text-on-surface-variant leading-relaxed">
                Configure role-based access control (RBAC), fine-grained platform entitlements, audit matrix policies,
                and member assignments across institutional trading desks.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              className="px-3.5 py-2 rounded-xl bg-surface-container-low text-on-surface text-xs font-semibold hover:bg-surface-container transition-all flex items-center gap-1.5 shadow-sm"
              onClick={() => setSo1(true)}
            >
              <PortalIcon name="local_library" className="text-base" />
              <span>Modify Entitlement</span>
            </button>
            <button
              type="button"
              className="px-3.5 py-2 rounded-xl bg-surface-container-low text-on-surface text-xs font-semibold hover:bg-surface-container transition-all flex items-center gap-1.5 shadow-sm"
              onClick={() => setSo0(true)}
            >
              <PortalIcon name="difference" className="text-base" />
              <span>Compare Roles</span>
            </button>
            <button
              type="button"
              className="px-3.5 py-2 rounded-xl bg-surface-container-low text-on-surface text-xs font-semibold hover:bg-surface-container transition-all flex items-center gap-1.5 shadow-sm"
              onClick={() => navigate("team-members")}
            >
              <PortalIcon name="person_add" className="text-base" />
              <span>Invite Member</span>
            </button>
            <button
              type="button"
              className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-all flex items-center gap-2 shadow-sm"
              id="openNewRoleBtn"
              onClick={() => setNewRoleOpen(true)}
            >
              <PortalIcon name="add" className="text-base" />
              <span>New Role</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
          <div className="p-4 rounded-xl bg-surface-container-low flex flex-col justify-between shadow-sm">
            <div className="flex items-center justify-between text-on-surface-variant">
              <span className="text-xs uppercase tracking-wider font-semibold">Active Roles</span>
              <PortalIcon name="admin_panel_settings" className="text-primary text-lg" />
            </div>
            <div className="my-2">
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-headline font-bold text-on-surface">{roles.length + 10}</span>
                <span className="text-xs font-semibold text-primary bg-primary/10 px-1.5 py-0.5 rounded">+2 this Q</span>
              </div>
              <p className="text-xs text-on-surface-variant mt-1">
                {roles.filter((r) => r.type === "System").length} System · {roles.filter((r) => r.type === "Custom").length} Custom shown
              </p>
            </div>
            <div className="w-full bg-surface-container-high h-1.5 rounded-full overflow-hidden">
              <div className="bg-primary h-full rounded-full" style={{ width: "100%" }}></div>
            </div>
          </div>
          <div className="p-4 rounded-xl bg-surface-container-low flex flex-col justify-between shadow-sm">
            <div className="flex items-center justify-between text-on-surface-variant">
              <span className="text-xs uppercase tracking-wider font-semibold">Custom Roles</span>
              <PortalIcon name="tune" className="text-tertiary text-lg" />
            </div>
            <div className="my-2">
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-headline font-bold text-on-surface">
                  {roles.filter((r) => r.type === "Custom").length + 5}
                </span>
                <span className="text-xs font-semibold text-tertiary bg-tertiary/10 px-1.5 py-0.5 rounded">50% of library</span>
              </div>
              <p className="text-xs text-on-surface-variant mt-1">Desk overrides · 14.8k operations</p>
            </div>
            <div className="w-full bg-surface-container-high h-1.5 rounded-full overflow-hidden">
              <div className="bg-tertiary h-full rounded-full" style={{ width: "50%" }}></div>
            </div>
          </div>
          <div className="p-4 rounded-xl bg-surface-container-low flex flex-col justify-between shadow-sm">
            <div className="flex items-center justify-between text-on-surface-variant">
              <span className="text-xs uppercase tracking-wider font-semibold">Distinct Granted</span>
              <PortalIcon name="fact_check" className="text-primary text-lg" />
            </div>
            <div className="my-2">
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-headline font-bold text-on-surface">142</span>
                <span className="text-xs font-medium text-on-surface-variant">/ 168 (84.5%)</span>
              </div>
              <p className="text-xs text-on-surface-variant mt-1">26 restricted root · Segregation enforced</p>
            </div>
            <div className="w-full bg-surface-container-high h-1.5 rounded-full overflow-hidden">
              <div className="bg-primary-container h-full rounded-full" style={{ width: "84.5%" }}></div>
            </div>
          </div>
          <div className="p-4 rounded-xl bg-surface-container-low flex flex-col justify-between shadow-sm">
            <div className="flex items-center justify-between text-on-surface-variant">
              <span className="text-xs uppercase tracking-wider font-semibold">Members in Scope</span>
              <PortalIcon name="supervised_user_circle" className="text-muted-foreground text-lg" />
            </div>
            <div className="my-2">
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-headline font-bold text-on-surface">
                  {roles.reduce((acc, r) => acc + r.members, 0)}
                </span>
                <span className="text-xs font-semibold text-primary bg-primary/10 px-1.5 py-0.5 rounded">All Verified</span>
              </div>
              <p className="text-xs text-on-surface-variant mt-1">0 expired tokens · Dual-factor WebAuthn</p>
            </div>
            <div className="w-full bg-surface-container-high h-1.5 rounded-full overflow-hidden">
              <div className="bg-primary h-full rounded-full" style={{ width: "100%" }}></div>
            </div>
          </div>
        </div>

        <div className="bg-surface-container-low p-3.5 rounded-xl mb-6 flex flex-col lg:flex-row items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center gap-3 w-full lg:w-auto flex-1">
            <div className="relative flex-1 max-w-md">
              <PortalIcon name="search" className="absolute start-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-base" />
              <input
                className="w-full ps-9 pe-4 py-2 bg-surface rounded-lg text-xs text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                id="searchInput"
                value={roleSearch}
                onChange={(e) => setRoleSearch(e.target.value)}
                placeholder="Search roles, permissions, or assigned operators..."
                type="text"
              />
            </div>
            <div className="hidden md:flex items-center gap-2">
              <select
                value={scopeFilter}
                onChange={(e) => setScopeFilter(e.target.value)}
                className="bg-surface px-3 py-2 rounded-lg text-xs font-semibold text-on-surface focus:outline-none shadow-sm cursor-pointer"
              >
                <option value="all">Scope: All Systems</option>
                <option value="prop">Scope: Prop Firm Operations Only</option>
                <option value="trader">Scope: Trader Terminal &amp; Support</option>
                <option value="finance">Scope: Financial Clearing &amp; Settlement</option>
              </select>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="bg-surface px-3 py-2 rounded-lg text-xs font-semibold text-on-surface focus:outline-none shadow-sm cursor-pointer"
              >
                <option value="all">Type: All (System &amp; Custom)</option>
                <option value="system">Type: System Reserved</option>
                <option value="custom">Type: Custom Extended</option>
              </select>
            </div>
          </div>
          <div className="flex items-center gap-2 w-full lg:w-auto justify-end">
            <button
              type="button"
              className="px-3 py-1.5 rounded-lg bg-surface hover:bg-surface-container text-xs font-medium text-on-surface-variant flex items-center gap-1.5 shadow-sm transition-colors"
              onClick={exportMatrix}
            >
              <PortalIcon name="file_download" className="text-base" />
              <span>Export Matrix</span>
            </button>
            <button
              type="button"
              className="px-3 py-1.5 rounded-lg bg-surface hover:bg-surface-container text-xs font-medium text-on-surface-variant flex items-center gap-1.5 shadow-sm transition-colors"
              onClick={() => navigate("audit-log")}
            >
              <PortalIcon name="history" className="text-base" />
              <span>Audit Timeline</span>
            </button>
            <button
              type="button"
              className="px-3 py-1.5 rounded-lg bg-surface hover:bg-surface-container text-xs font-medium text-on-surface-variant flex items-center gap-1.5 shadow-sm transition-colors"
              onClick={() => setBulkOpen(true)}
            >
              <PortalIcon name="checklist" className="text-base" />
              <span>Bulk Actions</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-6 border-b border-surface-container-high mb-6 text-sm">
          <button
            type="button"
            className={`pb-3 border-b-2 flex items-center gap-2 transition-colors ${tab === "roles" ? "border-primary text-on-surface font-semibold" : "border-transparent text-on-surface-variant hover:text-on-surface"}`}
            onClick={() => setTab("roles")}
          >
            <PortalIcon name="groups" className={`text-base ${tab === "roles" ? "text-primary" : ""}`} />
            <span>{`Roles (${filteredRoles.length})`}</span>
          </button>
          <button
            type="button"
            className={`pb-3 border-b-2 flex items-center gap-2 transition-colors ${tab === "matrix" ? "border-primary text-on-surface font-semibold" : "border-transparent text-on-surface-variant hover:text-on-surface"}`}
            onClick={() => setTab("matrix")}
          >
            <PortalIcon name="table_view" className={`text-base ${tab === "matrix" ? "text-primary" : ""}`} />
            <span>Permission Matrix</span>
          </button>
          <button
            type="button"
            className="pb-3 border-b-2 border-transparent text-on-surface-variant hover:text-on-surface flex items-center gap-2 transition-colors"
            onClick={() => navigate("team-members")}
          >
            <PortalIcon name="badge" className="text-base" />
            <span>{`Team Assignments (${roles.reduce((acc, r) => acc + r.members, 0)})`}</span>
          </button>
          <button
            type="button"
            className={`pb-3 border-b-2 flex items-center gap-2 transition-colors ${tab === "access" ? "border-primary text-on-surface font-semibold" : "border-transparent text-on-surface-variant hover:text-on-surface"}`}
            onClick={() => setTab("access")}
          >
            <PortalIcon name="account_circle" className={`text-base ${tab === "access" ? "text-primary" : ""}`} />
            <span>{`My Access (${user?.name ?? "Marcus Vance"} · Level 4)`}</span>
          </button>
        </div>

        {tab === "roles" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-4" id="rolesCardGrid">
              {filteredRoles.length === 0 ? (
                <div className="md:col-span-2 bg-surface-container-low rounded-xl p-8 text-center">
                  <p className="text-sm font-semibold text-on-surface">No roles match your current filter</p>
                  <button
                    type="button"
                    onClick={() => {
                      setRoleSearch("");
                      setScopeFilter("all");
                      setTypeFilter("all");
                    }}
                    className="mt-3 px-4 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                filteredRoles.map((role) => {
                  const isActive = role.id === selectedRole.id;
                  return (
                    <div
                      key={role.id}
                      onClick={() => setSelectedRoleId(role.id)}
                      className={`bg-surface-container-low rounded-xl p-5 shadow-sm flex flex-col justify-between group relative cursor-pointer transition-all ${
                        isActive ? "ring-2 ring-primary" : "hover:shadow-md"
                      }`}
                    >
                      {isActive && (
                        <span className="absolute -top-2.5 end-4 bg-primary text-primary-foreground text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full shadow-sm">
                          Active in Editor
                        </span>
                      )}
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <span className={`w-2.5 h-2.5 rounded-full ${role.accentClass} ring-4 ${role.ringClass} shrink-0`}></span>
                            <h3 className="font-headline font-semibold text-base text-on-surface leading-tight">
                              {role.name}
                            </h3>
                          </div>
                          <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-surface-container-highest text-on-surface">
                            {role.scopeBadge}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 mt-2">
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 rounded ${
                              role.type === "System"
                                ? "bg-surface-container text-on-surface-variant"
                                : "bg-secondary-container text-on-secondary-container"
                            }`}
                          >
                            {role.type} Role
                          </span>
                          <span className="text-[11px] font-medium text-on-surface-variant">·</span>
                          <span className="text-[11px] font-medium text-on-surface-variant">{role.members} Members</span>
                          <span className="text-[11px] font-medium text-on-surface-variant">·</span>
                          <span className="text-[11px] font-medium text-primary">{role.permCount} / 168 Perms</span>
                        </div>
                        <p className="mt-3 text-xs text-on-surface-variant leading-relaxed">{role.description}</p>
                        <div className="mt-4 pt-3 border-t border-surface-container flex flex-wrap gap-1.5">
                          {role.highlights.map((h) => (
                            <span
                              key={h}
                              className={`text-[10px] px-2 py-0.5 rounded bg-surface ${
                                h.includes("Killswitch") ? "text-error font-medium" : "text-on-surface-variant"
                              }`}
                            >
                              {h}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="mt-5 pt-3 border-t border-surface-container flex items-center justify-between">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate("team-members");
                          }}
                          className="text-xs font-semibold text-primary hover:text-primary/80 flex items-center gap-1 transition-colors"
                        >
                          <span>View {role.members} Members</span>
                          <PortalIcon name="arrow_forward" className="text-sm" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Edit ${role.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedRoleId(role.id);
                          }}
                          className="p-1 rounded hover:bg-surface-container text-on-surface-variant hover:text-on-surface transition-colors"
                        >
                          <PortalIcon name="more_horiz" className="text-lg" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="lg:col-span-4 bg-surface-container-low rounded-xl p-5 shadow-md flex flex-col justify-between border-t-4 border-primary">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-surface-container">
                  <div className="flex items-center gap-2">
                    <PortalIcon name="edit_note" className="text-primary text-xl" />
                    <h2 className="font-headline font-bold text-base text-on-surface">Edit Role Config</h2>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-primary/10 text-primary font-semibold text-[11px]">
                    {selectedRole.scopeBadge}
                  </span>
                </div>
                <div className="mt-4 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-on-surface-variant mb-1">Role Identifier</label>
                    <input
                      className="w-full px-3 py-2 bg-surface rounded-lg text-xs font-semibold text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                      type="text"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-on-surface-variant mb-1">Functional Description</label>
                    <textarea
                      className="w-full px-3 py-2 bg-surface rounded-lg text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm leading-relaxed"
                      rows={2}
                      value={draftDesc}
                      onChange={(e) => setDraftDesc(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-on-surface-variant mb-1">Application Scope</label>
                    <input
                      className="w-full px-3 py-2 bg-surface-container text-xs text-on-surface-variant rounded-lg cursor-not-allowed"
                      disabled
                      type="text"
                      value="Prop Operations Suite (terradesk.trade)"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">Role Accent Color</label>
                    <div className="flex items-center gap-2">
                      {ACCENT_PALETTE.map((swatch) => {
                        const chosen = draftAccent === swatch.dot;
                        return (
                          <button
                            key={swatch.id}
                            type="button"
                            aria-label={`Select ${swatch.label} accent`}
                            onClick={() => setDraftAccent(swatch.dot)}
                            className={`w-6 h-6 rounded-full ${swatch.dot} transition-transform ${
                              chosen
                                ? "ring-2 ring-primary ring-offset-2 ring-offset-surface-container-low scale-110"
                                : "hover:scale-105"
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-surface-container text-[11px] text-on-surface-variant flex items-start gap-2">
                    <PortalIcon name="lock_clock" className="text-sm text-tertiary shrink-0 mt-0.5" />
                    <span>
                      {selectedRole.type === "System" ? (
                        <>
                          System Immutable Template. Changes will sync with WORM sign-off under{" "}
                          <strong className="text-on-surface">{draftName}</strong>.
                        </>
                      ) : (
                        <>
                          Custom Role Configuration. Active across{" "}
                          <strong className="text-on-surface">{selectedRole.members} assigned operators</strong>.
                        </>
                      )}
                    </span>
                  </div>
                  <div className="pt-2">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-on-surface">Permission Picker</span>
                      <span className="text-[11px] font-semibold text-primary">
                        {selectedRole.permCount} Granted ({activeDraftCheckedCount} modules)
                      </span>
                    </div>
                    <div className="space-y-2 max-h-64 overflow-y-auto pe-1">
                      {PERMISSION_GROUPS.map((group) => {
                        const isExpanded = Boolean(expandedGroups[group.id]);
                        const activeInGroup = group.items.filter((i) => draftPerms[i.key]).length;
                        const allChecked = activeInGroup === group.items.length;
                        const partialChecked = activeInGroup > 0 && !allChecked;
                        return (
                          <div key={group.id} className="rounded-lg bg-surface shadow-sm overflow-hidden">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedGroups((prev) => ({ ...prev, [group.id]: !prev[group.id] }))
                              }
                              className="w-full p-2 flex items-center justify-between text-start hover:bg-surface-container transition-colors"
                            >
                              <div className="flex items-center gap-2">
                                <PortalIcon
                                  name={
                                    allChecked
                                      ? "check_box"
                                      : partialChecked
                                        ? "indeterminate_check_box"
                                        : "check_box_outline_blank"
                                  }
                                  className={`text-base ${
                                    allChecked
                                      ? "text-primary"
                                      : partialChecked
                                        ? "text-tertiary"
                                        : "text-on-surface-variant/50"
                                  }`}
                                />
                                <div>
                                  <p className="text-xs font-semibold text-on-surface">{group.title}</p>
                                  <p className="text-[10px] text-on-surface-variant">
                                    {activeInGroup} of {group.items.length} rights active ({group.totalRights} sub-ops)
                                  </p>
                                </div>
                              </div>
                              <PortalIcon
                                name={group.restricted ? "lock" : isExpanded ? "expand_less" : "expand_more"}
                                className="text-sm text-on-surface-variant"
                              />
                            </button>
                            {isExpanded && (
                              <div className="px-3 pb-2.5 pt-1 space-y-1.5 border-t border-surface-container bg-surface-container-low/50">
                                {group.items.map((item) => (
                                  <label
                                    key={item.key}
                                    className="flex items-center justify-between gap-2 text-[11px] cursor-pointer py-0.5"
                                  >
                                    <span className="text-on-surface-variant">{item.label}</span>
                                    <input
                                      type="checkbox"
                                      disabled={group.restricted && selectedRole.scopeKey !== "root"}
                                      checked={Boolean(draftPerms[item.key])}
                                      onChange={(e) =>
                                        setDraftPerms((prev) => ({ ...prev, [item.key]: e.target.checked }))
                                      }
                                      className="accent-primary h-3.5 w-3.5"
                                    />
                                  </label>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
              <div className="mt-6 pt-4 border-t border-surface-container flex flex-col gap-2">
                <button
                  type="button"
                  className="w-full py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-all flex items-center justify-center gap-1.5 shadow-sm"
                  onClick={handleSaveRoleChanges}
                >
                  <PortalIcon name="check_circle" className="text-base" />
                  <span>Save Role Changes</span>
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    className="py-2 rounded-xl bg-surface hover:bg-surface-container text-xs font-semibold text-on-surface-variant transition-colors flex items-center justify-center gap-1 shadow-sm"
                    onClick={handleExportSingleRoleJson}
                  >
                    <PortalIcon name="code" className="text-sm" />
                    <span>Export JSON</span>
                  </button>
                  <button
                    type="button"
                    className="py-2 rounded-xl bg-surface hover:bg-surface-container text-xs font-semibold text-on-surface-variant transition-colors"
                    onClick={() => {
                      setDraftName(selectedRole.name);
                      setDraftDesc(selectedRole.description);
                      setDraftAccent(selectedRole.accentClass);
                      setDraftPerms(selectedRole.permissions);
                      toast({ title: "Changes discarded", description: "Unsaved entitlement edits were reverted." });
                    }}
                  >
                    Cancel
                  </button>
                </div>
                <button
                  type="button"
                  className="w-full py-2 rounded-xl bg-surface-container text-[11px] font-semibold text-on-surface-variant hover:text-error transition-colors flex items-center justify-center gap-1 mt-1"
                  onClick={handleDeleteSelectedRole}
                >
                  <PortalIcon name="delete" className="text-sm" />
                  <span>
                    {selectedRole.members > 0 ? `Delete Role (${selectedRole.members} Assigned)` : "Delete Custom Role"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {tab === "matrix" ? (
          <div className="bg-surface-container-low rounded-xl p-5 shadow-sm overflow-x-auto">
            <table className="w-full text-start border-collapse">
              <thead>
                <tr className="border-b border-surface-container-high">
                  <th className="py-2.5 pe-4 text-xs uppercase tracking-wider font-semibold text-on-surface-variant">
                    Permission
                  </th>
                  <th className="py-2.5 pe-4 text-xs uppercase tracking-wider font-semibold text-on-surface-variant">
                    Category
                  </th>
                  <th className="py-2.5 pe-4 text-xs uppercase tracking-wider font-semibold text-on-surface-variant">
                    {compareA.name}
                  </th>
                  <th className="py-2.5 pe-4 text-xs uppercase tracking-wider font-semibold text-on-surface-variant">
                    {compareB.name}
                  </th>
                  <th className="py-2.5 text-xs uppercase tracking-wider font-semibold text-on-surface-variant">
                    Comparison
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container-high/60">
                {filteredComparisonRows.map((r) => (
                  <tr key={r.permission} className="hover:bg-surface-container-low/40 transition-colors">
                    <td className="py-2.5 pe-4 font-mono text-xs font-semibold text-on-surface">{r.permission}</td>
                    <td className="py-2.5 pe-4 text-xs text-on-surface-variant">{r.category}</td>
                    <td className={`py-2.5 pe-4 text-xs font-semibold ${r.aGranted ? "text-primary" : "text-on-surface-variant"}`}>
                      {r.roleAStatus}
                    </td>
                    <td className={`py-2.5 pe-4 text-xs font-semibold ${r.bGranted ? "text-tertiary" : "text-on-surface-variant"}`}>
                      {r.roleBStatus}
                    </td>
                    <td className="py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                          r.kind === "diff"
                            ? "bg-secondary-container text-on-secondary-container"
                            : "bg-surface-container text-on-surface-variant"
                        }`}
                      >
                        {r.kind === "diff" ? "Difference" : "Common"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <input
                value={permSearch}
                onChange={(e) => setPermSearch(e.target.value)}
                placeholder="Filter permissions…"
                className="w-64 px-3 py-1.5 rounded-lg bg-surface text-on-surface text-xs focus:outline-none shadow-sm"
              />
              <button
                type="button"
                onClick={() => setDiffFilter("all")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${diffFilter === "all" ? "bg-primary text-primary-foreground shadow-sm" : "bg-surface text-on-surface-variant hover:bg-surface-container"}`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setDiffFilter("diff")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${diffFilter === "diff" ? "bg-primary text-primary-foreground shadow-sm" : "bg-surface text-on-surface-variant hover:bg-surface-container"}`}
              >
                Differences
              </button>
              <button
                type="button"
                onClick={() => setDiffFilter("common")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${diffFilter === "common" ? "bg-primary text-primary-foreground shadow-sm" : "bg-surface text-on-surface-variant hover:bg-surface-container"}`}
              >
                Common
              </button>
              <button
                type="button"
                onClick={exportMatrix}
                className="ms-auto px-3 py-1.5 rounded-lg bg-surface text-on-surface text-xs font-semibold hover:bg-surface-container flex items-center gap-1.5 shadow-sm transition-colors"
              >
                <PortalIcon name="file_download" className="text-base" />
                Export Matrix
              </button>
            </div>
          </div>
        ) : null}

        {tab === "access" ? (
          <div className="bg-surface-container-low rounded-xl p-5 shadow-sm">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-[#e8f0ec] text-primary flex items-center justify-center shadow-sm">
                <PortalIcon name="account_circle" className="text-2xl" />
              </div>
              <div>
                <p className="text-sm font-bold text-on-surface">{user?.name ?? "Marcus Vance"}</p>
                <p className="text-xs text-on-surface-variant">{user?.email ?? "marcus.vance@terradesk.io"} · Level 4 · Tenant Root</p>
              </div>
            </div>
            <p className="text-xs uppercase tracking-wider font-semibold text-on-surface-variant mb-2">Effective Roles</p>
            <div className="flex flex-wrap gap-2 mb-4">
              {(user?.roles ?? ["CRO / Level 4 Ops"]).map((role) => (
                <span key={role} className="px-2.5 py-1 rounded-md bg-surface-container text-xs font-semibold text-on-surface">
                  {role}
                </span>
              ))}
            </div>
            <p className="text-xs uppercase tracking-wider font-semibold text-on-surface-variant mb-2">
              {`Granted Permissions (${(user?.permissions ?? []).length})`}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(user?.permissions ?? ["risk.read", "payout.read", "payout.approve", "breach.read", "audit.read"]).map((perm) => (
                <span key={perm} className="px-2 py-0.5 rounded bg-surface-container-high font-mono text-[11px] text-on-surface">
                  {perm}
                </span>
              ))}
            </div>
          </div>
        ) : null}

        <div className="mt-8 mb-6 p-4 rounded-xl bg-surface-container-high/60 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-on-surface-variant">
          <div className="flex items-center gap-3">
            <PortalIcon name="verified" className="text-primary text-xl shrink-0" />
            <p className="leading-relaxed">
              <strong className="text-on-surface">Statutory Access Governance:</strong>
              FINRA Rule 4511 &amp; SEC Rule 17a-4 require all entitlement grants, revocations, and administrative role modifications
              to be signed with HSM cryptographic keys and retained for 7 years.
            </p>
          </div>
          <div className="shrink-0 flex items-center gap-3 font-mono text-[11px]">
            <span className="px-2.5 py-1 rounded bg-surface text-on-surface shadow-sm">SHA-256: #0x4a7c88b419...e021</span>
            <span className="px-2 py-0.5 rounded bg-primary/10 text-primary font-bold">HSM VALID</span>
          </div>
        </div>
      </div>

      {so0 && (
        <div className="fixed inset-0 z-50 bg-inverse-surface/40 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 lg:p-8">
          <div className="relative w-full max-w-[1100px] max-h-[921px] bg-surface-container-lowest rounded-2xl shadow-xl flex flex-col overflow-hidden text-on-surface">
            <div className="px-8 py-6 bg-surface-container-low/70 flex items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-primary-fixed flex items-center justify-center text-primary-foreground-fixed shrink-0">
                  <PortalIcon name="difference" className="text-2xl" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <h2 className="font-headline text-xl font-bold text-on-surface tracking-tight truncate">
                      Compare Role Entitlements
                    </h2>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold tracking-wide uppercase bg-primary/10 text-primary">
                      v4.8 Matrix
                    </span>
                  </div>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Side-by-side permission diff and segregation-of-duties (SoD) conflict analysis
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  className="px-3.5 py-2 rounded-xl bg-surface-container-high hover:bg-surface-dim text-on-surface font-semibold text-xs tracking-wide transition-colors flex items-center gap-2"
                  onClick={handleExportComparisonDiff}
                >
                  <PortalIcon name="download" className="text-[17px]" />
                  Export Diff (JSON)
                </button>
                <button
                  type="button"
                  aria-label="Close comparison"
                  className="w-9 h-9 rounded-xl hover:bg-surface-container-high text-on-surface-variant flex items-center justify-center transition-colors"
                  onClick={() => setSo0(false)}
                >
                  <PortalIcon name="close" className="text-xl" />
                </button>
              </div>
            </div>

            <div className="px-8 py-5 bg-surface-container-lowest flex flex-col gap-4">
              <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-4">
                <div className="p-3.5 rounded-xl bg-surface-container-low flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant block">
                      Role A (Baseline)
                    </span>
                    <select
                      value={compareRoleAId}
                      onChange={(e) => setCompareRoleAId(e.target.value)}
                      className="mt-1 w-full bg-surface px-2.5 py-1.5 rounded-lg font-headline font-bold text-sm text-on-surface focus:outline-none"
                    >
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-2 mt-1.5 text-[11px] text-on-surface-variant font-medium">
                      <span>{compareA.scopeBadge}</span>
                      <span>·</span>
                      <span>{compareA.members} Members</span>
                      <span>·</span>
                      <span className="font-bold text-primary">{compareA.permCount} Permissions</span>
                    </div>
                  </div>
                  <PortalIcon name="shield" className="text-primary/70 text-2xl pe-1" />
                </div>
                <div className="flex justify-center">
                  <div className="w-10 h-10 rounded-full bg-secondary-container text-on-secondary-container font-headline font-bold text-xs flex items-center justify-center shadow-sm">
                    VS
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant block">
                      Role B (Comparison)
                    </span>
                    <select
                      value={compareRoleBId}
                      onChange={(e) => setCompareRoleBId(e.target.value)}
                      className="mt-1 w-full bg-surface px-2.5 py-1.5 rounded-lg font-headline font-bold text-sm text-on-surface focus:outline-none"
                    >
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-2 mt-1.5 text-[11px] text-on-surface-variant font-medium">
                      <span>{compareB.scopeBadge}</span>
                      <span>·</span>
                      <span>{compareB.members} Members</span>
                      <span>·</span>
                      <span className="font-bold text-tertiary">{compareB.permCount} Permissions</span>
                    </div>
                  </div>
                  <PortalIcon name="policy" className="text-tertiary/70 text-2xl pe-1" />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container text-on-surface text-xs font-semibold">
                  <PortalIcon name="handshake" className="text-base text-muted-foreground" />
                  <span>{commonCount} Common Permissions</span>
                </div>
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-fixed/60 text-primary-foreground-fixed-variant text-xs font-semibold">
                  <span className="w-2 h-2 rounded-full bg-primary"></span>
                  <span>
                    {uniqueACount} Unique to {compareA.name.split(" ")[0]}
                  </span>
                </div>
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-secondary-fixed text-on-secondary-fixed-variant text-xs font-semibold">
                  <span className="w-2 h-2 rounded-full bg-tertiary"></span>
                  <span>
                    {uniqueBCount} Unique to {compareB.name.split(" ")[0]}
                  </span>
                </div>
                <div className="ms-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-bold">
                  <PortalIcon name="verified_user" className="text-base" />
                  <span>0 SoD Toxic Combinations</span>
                </div>
              </div>
            </div>

            <div className="px-8 py-3.5 bg-surface-container flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 bg-surface-container-high p-1 rounded-xl" id="filterTabs">
                <button
                  type="button"
                  className={`px-3 py-1.5 rounded-lg text-xs transition-colors ${diffFilter === "all" ? "bg-surface-container-lowest text-primary font-bold shadow-sm" : "font-semibold text-on-surface-variant hover:text-on-surface"}`}
                  onClick={() => setDiffFilter("all")}
                >
                  All Entitlements ({comparisonRows.length})
                </button>
                <button
                  type="button"
                  className={`px-3.5 py-1.5 rounded-lg text-xs transition-colors flex items-center gap-1.5 ${diffFilter === "diff" ? "bg-surface-container-lowest text-primary font-bold shadow-sm" : "font-semibold text-on-surface-variant hover:text-on-surface"}`}
                  onClick={() => setDiffFilter("diff")}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                  <span>Differences Only ({comparisonRows.filter((r) => r.kind === "diff").length})</span>
                </button>
                <button
                  type="button"
                  className={`px-3 py-1.5 rounded-lg text-xs transition-colors ${diffFilter === "common" ? "bg-surface-container-lowest text-primary font-bold shadow-sm" : "font-semibold text-on-surface-variant hover:text-on-surface"}`}
                  onClick={() => setDiffFilter("common")}
                >
                  Common Only ({commonCount})
                </button>
              </div>
              <div className="relative sm:w-72">
                <PortalIcon name="search" className="absolute start-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]" />
                <input
                  className="w-full bg-surface-container-lowest rounded-xl ps-9 pe-3.5 py-1.5 text-xs text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:ring-2 focus:ring-primary/40 font-body"
                  value={permSearch}
                  onChange={(e) => setPermSearch(e.target.value)}
                  placeholder="Filter permissions in comparison..."
                  type="text"
                />
              </div>
            </div>

            <div className="overflow-y-auto max-h-[380px] px-8 py-4 bg-surface-container-lowest space-y-2">
              {filteredComparisonRows.map((row) => (
                <div
                  key={row.permission}
                  className="grid grid-cols-12 items-center p-3 rounded-xl bg-surface hover:bg-surface-container-low/60 transition-colors"
                >
                  <div className="col-span-5 pe-4">
                    <p className="font-mono text-xs font-semibold text-on-surface">{row.permission}</p>
                    <p className="text-[11px] text-on-surface-variant mt-0.5">{row.note}</p>
                  </div>
                  <div className="col-span-3 flex items-center gap-2">
                    <span
                      className={`text-xs font-bold ${row.aGranted ? "text-primary" : "text-on-surface-variant"}`}
                    >
                      {row.roleAStatus}
                    </span>
                  </div>
                  <div className="col-span-2 flex items-center gap-2">
                    <span
                      className={`text-xs font-bold ${row.bGranted ? "text-tertiary" : "text-on-surface-variant"}`}
                    >
                      {row.roleBStatus}
                    </span>
                  </div>
                  <div className="col-span-2 text-end">
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-surface-container text-on-surface-variant">
                      {row.impact}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="px-8 py-4 bg-surface-container-low flex flex-col md:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 text-xs text-on-surface-variant max-w-xl">
                <PortalIcon name="verified" className="text-primary text-lg shrink-0" />
                <span className="leading-relaxed">
                  <span className="font-bold text-on-surface">Segregation of Duties (SoD) Verified:</span> Risk liquidation
                  and AML SAR reporting remain strictly separated unless explicitly united in a custom draft.
                </span>
              </div>
              <div className="flex items-center gap-2.5 w-full md:w-auto justify-end">
                <button
                  type="button"
                  className="px-4 py-2 rounded-xl bg-surface-container text-on-surface font-semibold text-xs tracking-wide hover:bg-surface-container-high transition-colors"
                  onClick={() => setSo0(false)}
                >
                  Close Comparison
                </button>
                <button
                  type="button"
                  className="px-4 py-2 rounded-xl bg-secondary-container text-on-secondary-container font-semibold text-xs tracking-wide hover:bg-surface-container-highest transition-colors"
                  onClick={handleCloneCombined}
                >
                  Clone Combined as New Role...
                </button>
                <button
                  type="button"
                  className="px-5 py-2 rounded-xl bg-primary text-primary-foreground font-semibold text-xs tracking-wide hover:bg-primary/90 transition-colors shadow-sm"
                  onClick={handleApplyCompareTemplate}
                >
                  Apply Role Template
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {so1 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-inverse-surface/40 backdrop-blur-md"
          id="permission-dialog"
        >
          <div className="bg-surface-container-lowest max-w-xl w-full rounded-2xl shadow-2xl p-6 sm:p-8 flex flex-col gap-6 relative">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-error-container text-destructive-foreground-container flex items-center justify-center shrink-0 shadow-sm">
                <PortalIcon name="warning" className="text-2xl" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-tertiary">Cryptographic RBAC Mutation</span>
                  <button
                    type="button"
                    aria-label="Close entitlement modal"
                    className="p-1 rounded-lg text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors"
                    onClick={() => setSo1(false)}
                  >
                    <PortalIcon name="close" className="text-lg" />
                  </button>
                </div>
                <h2 className="text-2xl font-headline font-bold text-on-surface mt-0.5">Modify Role Entitlement?</h2>
                <p className="text-xs text-on-surface-variant font-body mt-0.5">
                  Dual-Quorum Enforcement Protocol · Active Policy Node ACM-OPS-04
                </p>
              </div>
            </div>

            <div className="bg-surface-container p-4 rounded-xl flex flex-col gap-3">
              <div className="flex items-center justify-between bg-surface-container-high/30 px-3 py-2 rounded-lg">
                <div className="flex items-center gap-2">
                  <PortalIcon name="group" className="text-base text-muted-foreground" />
                  <span className="text-xs text-on-surface-variant font-medium">Target Role:</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-on-surface">{selectedRole.name}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-surface-container-highest text-muted-foreground font-semibold">
                    {selectedRole.members} Active Members
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between bg-surface-container-high/30 px-3 py-2 rounded-lg gap-3">
                <div className="flex items-center gap-2">
                  <PortalIcon name="key" className="text-base text-muted-foreground" />
                  <span className="text-xs text-on-surface-variant font-medium">Permission:</span>
                </div>
                <select
                  value={targetPermKey}
                  onChange={(e) => setTargetPermKey(e.target.value)}
                  className="bg-surface px-2.5 py-1 rounded-lg text-xs font-mono font-bold text-error focus:outline-none"
                >
                  {PERMISSION_ROWS.map((p) => (
                    <option key={p.permission} value={p.permission}>
                      {p.permission}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center justify-between pt-1 px-1">
                <span className="text-xs font-semibold text-on-surface">Action to Apply:</span>
                <div className="flex items-center gap-1 bg-surface p-1 rounded-xl shadow-inner">
                  <button
                    type="button"
                    className={`px-3 py-1 rounded-lg text-xs shadow-sm flex items-center gap-1 transition-colors ${mutation === "revoke" ? "font-bold bg-error text-destructive-foreground" : "font-semibold text-on-surface-variant hover:text-on-surface"}`}
                    onClick={() => setMutation("revoke")}
                  >
                    <PortalIcon name="remove_circle" className="text-xs" />
                    Revoke Entitlement
                  </button>
                  <button
                    type="button"
                    className={`px-3 py-1 rounded-lg text-xs shadow-sm flex items-center gap-1 transition-colors ${mutation === "grant" ? "font-bold bg-primary text-primary-foreground" : "font-semibold text-on-surface-variant hover:text-on-surface"}`}
                    onClick={() => setMutation("grant")}
                  >
                    <PortalIcon name="check_circle" className="text-xs" />
                    Grant
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex justify-between items-center">
                <label className="text-xs font-bold text-on-surface" htmlFor="justification">
                  Operator Justification <span className="text-error">*</span>
                </label>
                <span className="text-[11px] text-on-surface-variant">{justification.trim().length} / 20 min chars</span>
              </div>
              <textarea
                className="w-full p-3 bg-surface-container rounded-xl text-xs font-body text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-inner"
                id="justification"
                rows={2}
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
              />
              <label className="flex items-center gap-3 p-3 bg-surface-container rounded-xl cursor-pointer hover:bg-surface-container-high/60 transition-colors mt-1">
                <input
                  checked={requireQuorum}
                  onChange={(e) => setRequireQuorum(e.target.checked)}
                  className="w-4 h-4 rounded text-primary accent-primary cursor-pointer"
                  type="checkbox"
                />
                <div className="text-xs">
                  <span className="font-bold text-on-surface block">
                    Require two-person quorum confirmation before activation
                  </span>
                  <span className="text-on-surface-variant text-[11px]">
                    Secondary sign-off requested from Compliance &amp; AML desk lead.
                  </span>
                </div>
              </label>
            </div>

            <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-3 pt-2">
              <button
                type="button"
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
                onClick={() => setSo1(false)}
              >
                Cancel / Discard
              </button>
              <button
                type="button"
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl text-xs font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-md transition-all flex items-center justify-center gap-2"
                onClick={handleConfirmEntitlementMutation}
              >
                <PortalIcon name="lock" className="text-base" />
                Confirm Entitlement Change
              </button>
            </div>
          </div>
        </div>
      )}

      {newRoleOpen && (
        <div className="fixed inset-0 z-50 bg-inverse-surface/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest w-full max-w-md rounded-2xl shadow-2xl p-6 flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary-fixed flex items-center justify-center text-primary-foreground-fixed">
                <PortalIcon name="add" className="text-xl" />
              </div>
              <div>
                <h2 className="text-lg font-headline font-bold text-on-surface">New Custom Role</h2>
                <p className="text-xs text-on-surface-variant">
                  Start from a blank entitlement set — permissions are granted in the editor.
                </p>
              </div>
            </div>
            <input
              autoFocus
              value={newRoleName}
              onChange={(e) => setNewRoleName(e.target.value)}
              placeholder="Role name (e.g. Desk Payouts Officer)"
              className="w-full px-3 py-2.5 rounded-xl bg-surface-container text-on-surface text-sm focus:outline-none focus:ring-1 focus:ring-primary shadow-inner"
              onKeyDown={(e) => {
                if (e.key === "Enter" && newRoleName.trim()) {
                  handleCreateCustomRole();
                }
              }}
            />
            <select
              value={newRoleScope}
              onChange={(e) => setNewRoleScope(e.target.value as RoleRecord["scopeKey"])}
              className="w-full px-3 py-2.5 rounded-xl bg-surface-container text-on-surface text-xs font-semibold focus:outline-none"
            >
              <option value="prop">Prop Firm Operations (Prop Admin)</option>
              <option value="finance">Financial Clearing &amp; Treasury</option>
              <option value="trader">Trader Support &amp; SLA</option>
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="px-4 py-2 rounded-xl bg-surface text-on-surface text-xs font-semibold hover:bg-surface-container transition-colors"
                onClick={() => {
                  setNewRoleName("");
                  setNewRoleOpen(false);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!newRoleName.trim()}
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-all shadow-sm disabled:opacity-40"
                onClick={handleCreateCustomRole}
              >
                Create Role
              </button>
            </div>
          </div>
        </div>
      )}

      {bulkOpen && (
        <div className="fixed inset-0 z-50 bg-inverse-surface/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" className="bg-surface-container-lowest w-full max-w-lg rounded-2xl shadow-2xl p-6 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-headline font-bold text-on-surface">Role Bulk Actions</h2>
                <p className="text-xs text-on-surface-variant">
                  Select target roles to export entitlements, enforce WebAuthn re-attestation, or open team reassignments.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close bulk modal"
                onClick={() => setBulkOpen(false)}
                className="p-1 rounded-lg hover:bg-surface-container text-on-surface-variant"
              >
                <PortalIcon name="close" className="text-lg" />
              </button>
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {roles.map((r) => (
                <label
                  key={r.id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-surface-container p-3 text-xs cursor-pointer hover:bg-surface-container-high/60"
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={selectedBulkRoles.includes(r.name)}
                      onChange={() => toggleBulkRole(r.name)}
                      className="h-4 w-4 accent-primary"
                    />
                    <span className="font-semibold text-on-surface">{r.name}</span>
                    <span className="px-1.5 py-0.5 rounded bg-surface text-[10px] text-on-surface-variant">{r.type}</span>
                  </div>
                  <span className="text-on-surface-variant">{r.members} members</span>
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-surface-container">
              <span className="text-xs text-on-surface-variant">{selectedBulkRoles.length} role(s) selected</span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={selectedBulkRoles.length === 0}
                  onClick={() => {
                    exportMatrix();
                    setBulkOpen(false);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold disabled:opacity-40"
                >
                  Export Matrix CSV
                </button>
                <button
                  type="button"
                  disabled={selectedBulkRoles.length === 0}
                  onClick={() => {
                    recordAudit({
                      action: "Queued WebAuthn re-attestation",
                      entity: "rbac",
                      summary: `Triggered mandatory WebAuthn key re-attestation across ${selectedBulkRoles.join(", ")}`,
                    });
                    toast({
                      title: "WebAuthn re-attestation queued",
                      description: `Sent quarterly key re-verification notice to ${selectedBulkRoles.length} selected role(s).`,
                    });
                    setBulkOpen(false);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold disabled:opacity-40"
                >
                  Require 2FA Re-Attest
                </button>
                <button
                  type="button"
                  disabled={selectedBulkRoles.length === 0}
                  onClick={() => {
                    setBulkOpen(false);
                    navigate("team-members");
                  }}
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold disabled:opacity-40"
                >
                  Reassign Members
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
