"use client";

/**
 * Platform Admin — Prop Firm Roles & Resource Access Governance
 *
 * Full multi-tenant RBAC control plane enabling Platform Super Admins to:
 *  1. Author, edit, clone, and retire Prop Firm role templates (Super Admin,
 *     Sub-Admin, Risk Manager, Finance Lead, Support Lead, Operator, Viewer,
 *     Custom) with granular per-module Read & Write access.
 *  2. Govern per-tenant role deployments, detect entitlement mismatches where
 *     a role grants access to modules disabled for a tenant, and invite or
 *     reassign tenant operators directly.
 *  3. Audit least-privilege separation across all roles via a unified
 *     Module × Role comparison matrix.
 */

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { recordAudit } from "@/lib/platform/console-store";
import {
  useTenantUsers,
  inviteTenantUser,
  updateTenantUserRole,
  suspendTenantUser,
  reactivateTenantUser,
  removeTenantUser,
  type TenantUser,
} from "@/lib/platform/tenant-users-store";
import {
  PLATFORM_PROP_MODULES,
  PROP_FIRM_MODULE_CATEGORY_LABELS,
  PROP_FIRM_ROLE_TYPE_META,
  canDeletePlatformPropFirmRole,
  computeEntitlementGaps,
  computeRoleCoverage,
  getTenantAssignedRoleIds,
  usePlatformPropFirmRoles,
  type PlatformPropFirmRole,
  type PropFirmModuleCategory,
  type PropFirmRoleInput,
  type PropFirmRoleType,
} from "@/lib/platform-prop-firm-roles-store";
import { PropFirmRoleEditorDialog } from "./prop-firm-role-editor-dialog";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "@/hooks/use-toast";
import {
  AlertTriangle,
  ArrowUpRight,
  Ban,
  Building2,
  Check,
  Copy,
  Download,
  Edit3,
  Grid3X3,
  Layers,
  Lock,
  Play,
  Plus,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";

const MODULE_CATEGORIES: PropFirmModuleCategory[] = [
  "core",
  "risk-finance",
  "growth",
  "compliance-ops",
];

/** Map legacy mock-data role IDs onto canonical prop-firm template IDs. */
const LEGACY_PROP_ROLE_ALIASES: Record<string, string> = {
  "prop-admin": "prop-super-admin",
  "risk-manager": "prop-risk-manager",
  "finance-manager": "prop-finance-manager",
  "support-agent": "prop-support-lead",
};

function canonicalPropRoleId(roleId: string): string {
  return LEGACY_PROP_ROLE_ALIASES[roleId] ?? roleId;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function PlatformPropFirmRolesPage() {
  const { navigate, user } = usePlatform();
  const isReadOnly = getRoleWorkspaceProfile(user).accessLevel === "Read-only review";
  const tenants = useTenants();
  const propTenants = useMemo(
    () => tenants.filter((t) => t.id !== "platform"),
    [tenants],
  );
  const allTenantUsers = useTenantUsers();

  const {
    roles,
    tenantAssignments,
    createRole,
    updateRole,
    cloneRole,
    toggleTenantRole,
  } = usePlatformPropFirmRoles();

  // Tabs & filters
  const [activeTab, setActiveTab] = useState("templates");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [selectedRoleId, setSelectedRoleId] = useState<string>(
    roles[0]?.id ?? "prop-super-admin",
  );
  const [selectedTenantId, setSelectedTenantId] = useState<string>(
    propTenants[0]?.id ?? "tenant-alpha",
  );

  // Role create/edit/delete state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<PlatformPropFirmRole | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PlatformPropFirmRole | null>(null);

  // Tenant operator invite / role assignment dialog state
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRoleIds, setInviteRoleIds] = useState<string[]>(["prop-sub-admin"]);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const [reassignUser, setReassignUser] = useState<TenantUser | null>(null);
  const [reassignRoleIds, setReassignRoleIds] = useState<string[]>([]);
  const [suspendTarget, setSuspendTarget] = useState<TenantUser | null>(null);
  const [removeTarget, setRemoveTarget] = useState<TenantUser | null>(null);

  // Derived selections
  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? roles[0] ?? null,
    [roles, selectedRoleId],
  );

  const selectedTenant = useMemo(
    () => propTenants.find((t) => t.id === selectedTenantId) ?? propTenants[0] ?? null,
    [propTenants, selectedTenantId],
  );

  const filteredRoles = useMemo(
    () =>
      typeFilter === "all"
        ? roles
        : roles.filter((r) => r.roleType === typeFilter),
    [roles, typeFilter],
  );

  const operatorCountByRoleId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const u of allTenantUsers) {
      const seen = new Set<string>();
      for (const rId of u.roles) {
        const canonical = canonicalPropRoleId(rId);
        if (!seen.has(canonical)) {
          seen.add(canonical);
          counts.set(canonical, (counts.get(canonical) ?? 0) + 1);
        }
        if (canonical !== rId && !seen.has(rId)) {
          seen.add(rId);
          counts.set(rId, (counts.get(rId) ?? 0) + 1);
        }
      }
    }
    return counts;
  }, [allTenantUsers]);

  const tenantAuthorizedRoleIds = useMemo(() => {
    if (!selectedTenant) return [];
    return tenantAssignments[selectedTenant.id] ?? getTenantAssignedRoleIds(selectedTenant.id);
  }, [selectedTenant, tenantAssignments]);

  const selectedTenantUsers = useMemo(
    () =>
      selectedTenant
        ? allTenantUsers.filter((u) => u.tenantId === selectedTenant.id)
        : [],
    [allTenantUsers, selectedTenant],
  );

  const selectedRoleAssignedUsers = useMemo(() => {
    if (!selectedRole) return [];
    return allTenantUsers.filter((u) =>
      u.roles.some(
        (r) =>
          canonicalPropRoleId(r) === selectedRole.id ||
          r === selectedRole.id ||
          r.toLowerCase() === selectedRole.name.toLowerCase(),
      ),
    );
  }, [allTenantUsers, selectedRole]);

  // Metrics
  const adminTierCount = useMemo(
    () =>
      roles.filter((r) => r.roleType === "super-admin" || r.roleType === "sub-admin").length,
    [roles],
  );
  const customRolesCount = useMemo(
    () => roles.filter((r) => !r.isSystem).length,
    [roles],
  );
  const activeOperatorCount = useMemo(
    () => allTenantUsers.filter((u) => u.status === "active").length,
    [allTenantUsers],
  );

  /* ---- Handlers ---- */

  const handleOpenCreate = () => {
    setEditingRole(null);
    setEditorOpen(true);
  };

  const handleOpenEdit = (role: PlatformPropFirmRole) => {
    setEditingRole(role);
    setEditorOpen(true);
  };

  const handleSaveRole = (input: PropFirmRoleInput, editingId: string | null) => {
    if (editingId) {
      const updated = updateRole(editingId, input);
      if (!updated) return;
      const cov = computeRoleCoverage(updated);
      recordAudit({
        actor: user.name,
        action: "prop_roles.updated",
        target: updated.id,
        severity: "info",
        detail: `Updated Prop Firm role "${updated.name}" (${updated.roleType}) — ${cov.readCount} Read / ${cov.writeCount} Write modules.`,
      });
      toast({
        title: "Role policy saved",
        description: `"${updated.name}" updated (${cov.readCount} Read, ${cov.writeCount} Write) and synced to prop firm workspaces.`,
      });
      setSelectedRoleId(updated.id);
    } else {
      const created = createRole(input);
      const cov = computeRoleCoverage(created);
      recordAudit({
        actor: user.name,
        action: "prop_roles.created",
        target: created.id,
        severity: "info",
        detail: `Created Prop Firm role "${created.name}" (${created.roleType}) — ${cov.readCount} Read / ${cov.writeCount} Write modules.`,
      });
      toast({
        title: "Prop Firm role created",
        description: `"${created.name}" (${PROP_FIRM_ROLE_TYPE_META[created.roleType].label}) is ready for tenant deployment.`,
      });
      setSelectedRoleId(created.id);
    }
  };

  const handleCloneRole = (role: PlatformPropFirmRole) => {
    const cloned = cloneRole(role.id);
    if (!cloned) return;
    recordAudit({
      actor: user.name,
      action: "prop_roles.cloned",
      target: cloned.id,
      severity: "info",
      detail: `Cloned Prop Firm role "${role.name}" into customizable template "${cloned.name}".`,
    });
    toast({
      title: "Role cloned",
      description: `Created customizable copy "${cloned.name}".`,
    });
    setSelectedRoleId(cloned.id);
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredRoles,
      [
        { key: "id", header: "Role ID", value: (r) => r.id },
        { key: "name", header: "Role Name", value: (r) => r.name },
        { key: "roleType", header: "Type", value: (r) => r.roleType },
        { key: "isSystem", header: "Baseline", value: (r) => (r.isSystem ? "Yes" : "No") },
        { key: "readModules", header: "Read Modules", value: (r) => computeRoleCoverage(r).readCount },
        { key: "writeModules", header: "Write Modules", value: (r) => computeRoleCoverage(r).writeCount },
        { key: "tenants", header: "Assigned Tenants", value: (r) => r.assignedTenantsCount },
        { key: "operators", header: "Assigned Operators", value: (r) => operatorCountByRoleId.get(r.id) ?? 0 },
      ],
      `prop-firm-roles-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const handleToggleTenantTemplate = (role: PlatformPropFirmRole) => {
    if (!selectedTenant) return;
    const wasEnabled = tenantAuthorizedRoleIds.includes(role.id);
    toggleTenantRole(selectedTenant.id, role.id);
    recordAudit({
      actor: user.name,
      action: wasEnabled ? "prop_roles.tenant_revoked" : "prop_roles.tenant_deployed",
      target: role.id,
      tenantId: selectedTenant.id,
      severity: wasEnabled ? "warning" : "info",
      detail: `${wasEnabled ? "Revoked" : "Deployed"} role template "${role.name}" for ${selectedTenant.name}.`,
    });
    toast({
      title: wasEnabled ? "Role template revoked" : "Role template deployed",
      description: `${role.name} ${wasEnabled ? "removed from" : "authorized for"} ${selectedTenant.name}.`,
    });
  };

  const handleOpenInvite = () => {
    setInviteName("");
    setInviteEmail("");
    setInviteRoleIds(
      tenantAuthorizedRoleIds.includes("prop-sub-admin")
        ? ["prop-sub-admin"]
        : [tenantAuthorizedRoleIds[0] ?? roles[0]?.id ?? "prop-sub-admin"],
    );
    setInviteError(null);
    setInviteOpen(true);
  };

  const handleSubmitInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTenant) return;
    if (inviteName.trim().length < 2) {
      setInviteError("Enter the operator's full name.");
      return;
    }
    if (!EMAIL_RE.test(inviteEmail.trim())) {
      setInviteError("Enter a valid corporate email address.");
      return;
    }
    if (inviteRoleIds.length === 0) {
      setInviteError("Assign at least one Prop Firm role template.");
      return;
    }
    const res = inviteTenantUser(
      selectedTenant.id,
      selectedTenant.name,
      inviteName.trim(),
      inviteEmail.trim(),
      inviteRoleIds,
      "prop-admin",
    );
    toast({ title: res.title, description: res.description });
    setInviteOpen(false);
  };

  const handleSaveReassign = () => {
    if (!reassignUser || !selectedTenant) return;
    if (reassignRoleIds.length === 0) {
      toast({
        title: "Role required",
        description: "Select at least one role template for this operator.",
        variant: "destructive",
      });
      return;
    }
    const res = updateTenantUserRole(
      reassignUser.id,
      selectedTenant.id,
      selectedTenant.name,
      reassignRoleIds,
    );
    toast({ title: res.title, description: res.description });
    setReassignUser(null);
  };

  /* ---- Table Columns ---- */

  const roleColumns: Column<PlatformPropFirmRole>[] = [
    {
      key: "name",
      header: "Role Template",
      sortValue: (r) => r.name,
      cell: (r) => (
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[11px] font-bold text-white"
            style={{ backgroundColor: r.color }}
          >
            {r.name.slice(0, 2).toUpperCase()}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate font-medium text-foreground">{r.name}</span>
              {r.isSystem ? (
                <span className="text-[11px] text-muted-foreground">· Baseline</span>
              ) : (
                <span className="text-[11px] text-primary">· Custom</span>
              )}
            </div>
            <p className="max-w-md truncate text-xs text-muted-foreground">
              {PROP_FIRM_ROLE_TYPE_META[r.roleType].label} · {r.description}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "coverage",
      header: "Resource Access",
      sortValue: (r) => computeRoleCoverage(r).writeCount * 100 + computeRoleCoverage(r).readCount,
      cell: (r) => {
        const cov = computeRoleCoverage(r);
        return (
          <div className="font-mono text-xs tabular-nums">
            <span className="font-medium text-emerald-700 dark:text-emerald-400">
              {cov.readCount}/{cov.totalModules} Read
            </span>
            <span className="mx-1.5 text-muted-foreground">/</span>
            <span className="font-medium text-blue-700 dark:text-blue-400">
              {cov.writeCount}/{cov.totalModules} Write
            </span>
          </div>
        );
      },
    },
    {
      key: "tenants",
      header: "Tenants",
      numeric: true,
      sortValue: (r) => r.assignedTenantsCount,
      cell: (r) => (
        <span className="font-mono text-xs tabular-nums text-foreground">
          {r.assignedTenantsCount}
        </span>
      ),
    },
    {
      key: "operators",
      header: "Operators",
      numeric: true,
      sortValue: (r) => operatorCountByRoleId.get(r.id) ?? 0,
      cell: (r) => (
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {operatorCountByRoleId.get(r.id) ?? 0}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (r) => {
        const assignedOps = operatorCountByRoleId.get(r.id) ?? 0;
        const delCheck = canDeletePlatformPropFirmRole(r, assignedOps);
        return (
          <div
            className="flex items-center justify-end gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs whitespace-nowrap shrink-0"
              aria-label={`Edit permissions for ${r.name}`}
              onClick={() => handleOpenEdit(r)}
            >
              <Edit3 className="me-1 h-3 w-3" />
              Edit
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs whitespace-nowrap shrink-0"
              aria-label={`Clone ${r.name}`}
              onClick={() => handleCloneRole(r)}
            >
              <Copy className="me-1 h-3 w-3" />
              Clone
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive disabled:opacity-40 whitespace-nowrap shrink-0"
              disabled={!delCheck.allowed}
              title={delCheck.reason ?? `Delete ${r.name}`}
              aria-label={`Delete ${r.name}`}
              onClick={() => setDeleteTarget(r)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        );
      },
    },
  ];

  const tenantUserColumns: Column<TenantUser>[] = [
    {
      key: "name",
      header: "Operator",
      sortValue: (u) => u.name,
      cell: (u) => (
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted text-[11px] font-semibold text-foreground">
            {u.initials}
          </span>
          <div className="min-w-0">
            <p className="truncate font-medium text-foreground">{u.name}</p>
            <p className="truncate text-xs text-muted-foreground">{u.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: "roles",
      header: "Assigned Prop Firm Roles",
      sortValue: (u) => u.roles.join(","),
      cell: (u) => (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          {u.roles.map((rId, idx) => {
            const canonical = canonicalPropRoleId(rId);
            const matched = roles.find(
              (r) =>
                r.id === canonical ||
                r.id === rId ||
                r.name.toLowerCase() === rId.toLowerCase(),
            );
            const cov = matched ? computeRoleCoverage(matched) : null;
            return (
              <span key={rId} className="inline-flex items-center gap-1 text-foreground">
                {idx > 0 ? <span className="text-muted-foreground">/</span> : null}
                <span className="font-medium">{matched?.name ?? rId}</span>
                {canonical !== rId ? (
                  <span className="font-mono text-[10px] text-muted-foreground">
                    [{rId}]
                  </span>
                ) : null}
                {cov ? (
                  <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                    ({cov.readCount}R·{cov.writeCount}W)
                  </span>
                ) : null}
              </span>
            );
          })}
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (u) => u.status,
      cell: (u) => (
        <StatusBadge
          tone={
            u.status === "active"
              ? "success"
              : u.status === "suspended"
                ? "danger"
                : "warning"
          }
        >
          {u.status}
        </StatusBadge>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (u) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs whitespace-nowrap shrink-0"
            aria-label={`Change roles for ${u.name}`}
            onClick={() => {
              setReassignUser(u);
              setReassignRoleIds([...u.roles]);
            }}
          >
            <Edit3 className="me-1 h-3 w-3" />
            Roles
          </Button>
          {u.status === "active" ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-destructive hover:text-destructive whitespace-nowrap shrink-0"
              aria-label={`Suspend ${u.name}`}
              onClick={() => setSuspendTarget(u)}
            >
              <Ban className="me-1 h-3 w-3" />
              Suspend
            </Button>
          ) : u.status === "suspended" ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs whitespace-nowrap shrink-0"
              aria-label={`Reactivate ${u.name}`}
              onClick={() => {
                if (!selectedTenant) return;
                const res = reactivateTenantUser(u.id, selectedTenant.id, selectedTenant.name);
                toast({ title: res.title, description: res.description });
              }}
            >
              <Play className="me-1 h-3 w-3" />
              Reactivate
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs text-destructive hover:text-destructive whitespace-nowrap shrink-0"
            aria-label={`Remove ${u.name}`}
            onClick={() => setRemoveTarget(u)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageContent className="space-y-5">
        {/* Editorial Command Header */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-600/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400"
                />
                {roles.length} templates synced across {propTenants.length} prop firms
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Prop Firm Role Governance
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Define Super Admin, Sub-Admin, and scoped desk roles with granular module Read and Write permissions across all prop firm tenants.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExportCsv}
              disabled={filteredRoles.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export CSV
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("platform-roles")}
            >
              Platform Staff Roles
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Ask Copilot
            </Button>
            {!isReadOnly ? (
              <Button
                type="button"
                size="sm"
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                onClick={handleOpenCreate}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Create Prop Firm Role
              </Button>
            ) : null}
          </div>
        </header>

        {/* 4-Column KPI Strip */}
        <section
          aria-label="Prop firm role metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Role Templates</span>
              <Shield className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {roles.length}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              {roles.length - customRolesCount} baseline · {customRolesCount} custom
            </p>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Admin Hierarchy Profiles</span>
              <Lock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {adminTierCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Super Admin &amp; Sub-Admin tiers
            </p>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Tenant Operators</span>
              <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {activeOperatorCount}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              {allTenantUsers.length} total across {propTenants.length} firms
            </p>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Governed Resource Modules</span>
              <Layers className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {PLATFORM_PROP_MODULES.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Read &amp; Write RBAC boundaries
            </p>
          </div>
        </section>

        {/* Main Workspace Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-4">
          <TabsList className="flex w-fit flex-wrap justify-start">
            <TabsTrigger value="templates" className="gap-1.5 whitespace-nowrap">
              <Shield className="h-3.5 w-3.5" />
              Role Templates & Access ({roles.length})
            </TabsTrigger>
            <TabsTrigger value="tenants" className="gap-1.5 whitespace-nowrap">
              <Building2 className="h-3.5 w-3.5" />
              Tenant Policies & Sub-Admins
            </TabsTrigger>
            <TabsTrigger value="matrix" className="gap-1.5 whitespace-nowrap">
              <Grid3X3 className="h-3.5 w-3.5" />
              Permission Matrix Comparison
            </TabsTrigger>
          </TabsList>

          {/* ------------------------------------------------------------ */}
          {/* Tab 1: Role Templates & Resource Matrix Inspector            */}
          {/* ------------------------------------------------------------ */}
          <TabsContent value="templates" className="space-y-5">
            <DataTable
              columns={roleColumns}
              data={filteredRoles}
              rowKey={(r) => r.id}
              searchableText={(r) =>
                `${r.name} ${r.id} ${r.roleType} ${r.description}`
              }
              searchPlaceholder="Search prop firm roles..."
              pageSize={8}
              onRowClick={(r) => setSelectedRoleId(r.id)}
              toolbar={
                <Select value={typeFilter} onValueChange={setTypeFilter}>
                  <SelectTrigger className="h-9 w-[190px] text-xs" aria-label="Filter by role type">
                    <SelectValue placeholder="All role types" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All role types</SelectItem>
                    {(Object.keys(PROP_FIRM_ROLE_TYPE_META) as PropFirmRoleType[]).map((key) => (
                      <SelectItem key={key} value={key}>
                        {PROP_FIRM_ROLE_TYPE_META[key].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              }
              emptyTitle="No matching prop firm roles"
              emptyDescription="Clear the role-type filter or create a new prop firm role template."
              emptyAction={
                <Button type="button" size="sm" onClick={handleOpenCreate}>
                  <Plus className="me-1.5 h-3.5 w-3.5" />
                  Create Prop Firm Role
                </Button>
              }
            />

            {/* Selected Role Resource Inspector */}
            {selectedRole ? (
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex items-start gap-3">
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white"
                        style={{ backgroundColor: selectedRole.color }}
                      >
                        {selectedRole.name.slice(0, 2).toUpperCase()}
                      </span>
                      <div>
                        <CardTitle className="text-base font-semibold">
                          {selectedRole.name}
                        </CardTitle>
                        <CardDescription className="mt-0.5 text-xs">
                          {PROP_FIRM_ROLE_TYPE_META[selectedRole.roleType].label} ·{" "}
                          {selectedRole.isSystem ? "System Baseline" : "Custom Policy"} ·{" "}
                          {selectedRole.description}
                        </CardDescription>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="whitespace-nowrap shrink-0"
                        onClick={() => handleCloneRole(selectedRole)}
                      >
                        <Copy className="me-1.5 h-3.5 w-3.5" />
                        Clone as Custom
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className="whitespace-nowrap shrink-0"
                        onClick={() => handleOpenEdit(selectedRole)}
                      >
                        <Edit3 className="me-1.5 h-3.5 w-3.5" />
                        Edit Resource Matrix
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Grouped Read/Write Breakdown */}
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {MODULE_CATEGORIES.map((category) => {
                      const mods = PLATFORM_PROP_MODULES.filter((m) => m.category === category);
                      return (
                        <div
                          key={category}
                          className="rounded-lg border border-border p-3"
                        >
                          <h3 className="mb-2 text-xs font-semibold text-foreground">
                            {PROP_FIRM_MODULE_CATEGORY_LABELS[category]}
                          </h3>
                          <div className="divide-y divide-border/60">
                            {mods.map((mod) => {
                              const perm = selectedRole.permissions.find(
                                (p) => p.moduleId === mod.id,
                              );
                              const canWrite = Boolean(perm?.canWrite);
                              const canRead = Boolean(perm?.canRead);
                              return (
                                <div
                                  key={mod.id}
                                  className="flex items-center justify-between gap-2 py-2 text-xs"
                                >
                                  <span className="truncate text-foreground">{mod.name}</span>
                                  <span
                                    className={`shrink-0 font-mono text-[11px] font-semibold ${
                                      canWrite
                                        ? "text-emerald-700 dark:text-emerald-400"
                                        : canRead
                                          ? "text-blue-700 dark:text-blue-400"
                                          : "text-muted-foreground"
                                    }`}
                                  >
                                    {canWrite ? "Read + Write" : canRead ? "Read Only" : "No Access"}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Assigned Operators Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
                    <span>
                      Assigned across{" "}
                      <strong className="font-mono tabular-nums text-foreground">
                        {selectedRole.assignedTenantsCount}
                      </strong>{" "}
                      prop firm tenants ·{" "}
                      <strong className="font-mono tabular-nums text-foreground">
                        {selectedRoleAssignedUsers.length}
                      </strong>{" "}
                      active operator assignment{selectedRoleAssignedUsers.length === 1 ? "" : "s"}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs"
                      onClick={() => setActiveTab("tenants")}
                    >
                      Manage Tenant Assignments
                      <ArrowUpRight className="ms-1 h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : null}
          </TabsContent>

          {/* ------------------------------------------------------------ */}
          {/* Tab 2: Per-Tenant Policies, Entitlements & Operator Roster   */}
          {/* ------------------------------------------------------------ */}
          <TabsContent value="tenants" className="space-y-5">
            {/* Tenant Context Bar */}
            <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <Label htmlFor="pf-tenant-select" className="text-xs font-semibold">
                  Prop Firm Tenant
                </Label>
                <Select value={selectedTenant?.id ?? ""} onValueChange={setSelectedTenantId}>
                  <SelectTrigger
                    id="pf-tenant-select"
                    className="h-9 w-[240px] text-xs"
                    aria-label="Select prop firm tenant"
                  >
                    <SelectValue placeholder="Choose a tenant" />
                  </SelectTrigger>
                  <SelectContent>
                    {propTenants.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name} ({t.plan})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedTenant ? (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {selectedTenant.enabledModules.length} enabled modules ·{" "}
                    {tenantAuthorizedRoleIds.length} authorized roles ·{" "}
                    {selectedTenantUsers.length} operators
                  </span>
                ) : null}
              </div>

              {selectedTenant ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="whitespace-nowrap shrink-0 text-xs"
                    onClick={() =>
                      navigate("tenant-detail", { id: selectedTenant.id, tab: "modules" })
                    }
                  >
                    Manage Tenant Modules
                    <ArrowUpRight className="ms-1 h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="whitespace-nowrap shrink-0 text-xs"
                    onClick={handleOpenInvite}
                  >
                    <UserPlus className="me-1.5 h-3.5 w-3.5" />
                    Invite Tenant Sub-Admin
                  </Button>
                </div>
              ) : null}
            </div>

            {selectedTenant ? (
              <>
                {/* Authorized Role Templates + Entitlement Gap Guard */}
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-semibold">
                      Authorized Role Templates for {selectedTenant.name}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Toggle which Prop Firm role templates this tenant can assign to its staff.
                      Roles referencing modules outside the tenant&apos;s plan entitlements are
                      flagged automatically.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="divide-y divide-border">
                    {roles.map((role) => {
                      const isDeployed = tenantAuthorizedRoleIds.includes(role.id);
                      const cov = computeRoleCoverage(role);
                      const gaps = computeEntitlementGaps(role, selectedTenant.enabledModules);
                      return (
                        <div
                          key={role.id}
                          className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className="inline-block h-2.5 w-2.5 rounded-sm"
                                style={{ backgroundColor: role.color }}
                                aria-hidden="true"
                              />
                              <span className="text-sm font-medium text-foreground">
                                {role.name}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                · {PROP_FIRM_ROLE_TYPE_META[role.roleType].label}
                              </span>
                              <span className="font-mono text-xs tabular-nums text-muted-foreground">
                                · {cov.readCount}R / {cov.writeCount}W
                              </span>
                            </div>

                            {isDeployed && gaps.length > 0 ? (
                              <div className="flex flex-wrap items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                <span>
                                  Entitlement gap: grants access to{" "}
                                  {gaps.map((g) => `${g.moduleName} (${g.grantedLevel})`).join(", ")}{" "}
                                  — disabled on {selectedTenant.name}.
                                </span>
                              </div>
                            ) : (
                              <p className="text-xs text-muted-foreground">
                                {isDeployed
                                  ? "All granted module permissions align with this tenant's enabled modules."
                                  : "Not deployed to this tenant workspace."}
                              </p>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-3">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-xs"
                              onClick={() => handleOpenEdit(role)}
                            >
                              Inspect
                            </Button>
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-muted-foreground">
                                {isDeployed ? "Authorized" : "Disabled"}
                              </span>
                              <Switch
                                checked={isDeployed}
                                aria-label={`Authorize ${role.name} for ${selectedTenant.name}`}
                                onCheckedChange={() => handleToggleTenantTemplate(role)}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>

                {/* Tenant Operators Roster */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-foreground">
                      {selectedTenant.name} Operator & Sub-Admin Assignments
                    </h2>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {selectedTenantUsers.length} operator
                      {selectedTenantUsers.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  <DataTable
                    columns={tenantUserColumns}
                    data={selectedTenantUsers}
                    rowKey={(u) => u.id}
                    searchableText={(u) =>
                      `${u.name} ${u.email} ${u.roles.join(" ")} ${u.status}`
                    }
                    searchPlaceholder={`Search ${selectedTenant.name} operators...`}
                    pageSize={6}
                    emptyTitle="No operators assigned to this tenant"
                    emptyDescription="Invite a Super Admin or Sub-Admin operator to manage this prop firm workspace."
                    emptyAction={
                      <Button type="button" size="sm" onClick={handleOpenInvite}>
                        <UserPlus className="me-1.5 h-3.5 w-3.5" />
                        Invite Tenant Sub-Admin
                      </Button>
                    }
                  />
                </div>
              </>
            ) : null}
          </TabsContent>

          {/* ------------------------------------------------------------ */}
          {/* Tab 3: Cross-Role Permission Comparison Matrix               */}
          {/* ------------------------------------------------------------ */}
          <TabsContent value="matrix">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm font-semibold">
                      Module × Role Least-Privilege Matrix
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Side-by-side audit of Read and Write permissions across all {roles.length}{" "}
                      Prop Firm role templates and {PLATFORM_PROP_MODULES.length} resource modules.
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                      R/W = Read &amp; Write
                    </span>
                    <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                      Read = Read-Only
                    </span>
                    <span className="font-mono text-muted-foreground">— = No Access</span>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-start text-xs">
                    <thead>
                      <tr className="border-y border-border bg-muted/40">
                        <th className="sticky start-0 z-10 min-w-[220px] bg-muted/40 px-4 py-2.5 font-semibold text-foreground">
                          Prop Firm Module Resource
                        </th>
                        {roles.map((r) => (
                          <th
                            key={r.id}
                            className="min-w-[130px] px-3 py-2.5 text-center font-semibold text-foreground"
                          >
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(r)}
                              className="inline-flex flex-col items-center gap-0.5 hover:underline"
                            >
                              <span className="whitespace-nowrap">{r.name}</span>
                              <span className="text-[10px] font-normal text-muted-foreground">
                                {PROP_FIRM_ROLE_TYPE_META[r.roleType].shortLabel}
                              </span>
                            </button>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {PLATFORM_PROP_MODULES.map((mod) => (
                        <tr key={mod.id} className="hover:bg-muted/30">
                          <td className="sticky start-0 z-10 bg-card px-4 py-2.5">
                            <div className="font-medium text-foreground">{mod.name}</div>
                            <div className="text-[11px] text-muted-foreground">
                              {PROP_FIRM_MODULE_CATEGORY_LABELS[mod.category]}
                            </div>
                          </td>
                          {roles.map((r) => {
                            const perm = r.permissions.find((p) => p.moduleId === mod.id);
                            const isRW = Boolean(perm?.canWrite);
                            const isRead = Boolean(perm?.canRead);
                            return (
                              <td
                                key={`${mod.id}-${r.id}`}
                                className="px-3 py-2.5 text-center font-mono text-[11px]"
                              >
                                {isRW ? (
                                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                    R/W
                                  </span>
                                ) : isRead ? (
                                  <span className="font-medium text-blue-700 dark:text-blue-400">
                                    Read
                                  </span>
                                ) : (
                                  <span className="text-muted-foreground">—</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-border bg-muted/30 font-mono text-[11px] tabular-nums">
                        <td className="sticky start-0 z-10 bg-muted/30 px-4 py-2.5 font-sans font-semibold text-foreground">
                          Total Module Coverage
                        </td>
                        {roles.map((r) => {
                          const cov = computeRoleCoverage(r);
                          return (
                            <td key={`tot-${r.id}`} className="px-3 py-2.5 text-center">
                              <span className="text-emerald-700 dark:text-emerald-400">
                                {cov.readCount}R
                              </span>
                              <span className="mx-1 text-muted-foreground">/</span>
                              <span className="text-blue-700 dark:text-blue-400">
                                {cov.writeCount}W
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* Role Create / Edit Dialog */}
      <PropFirmRoleEditorDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        editingRole={editingRole}
        onSubmit={handleSaveRole}
      />

      {/* Delete Role via Maker-Checker */}
      {deleteTarget ? (
        <SensitiveActionDialog
          open
          onOpenChange={(open) => {
            if (!open) setDeleteTarget(null);
          }}
          actionKey="prop_role.delete"
          title={`Delete role "${deleteTarget.name}"`}
          consequence="Removes this custom Prop Firm role template from the global governance catalog and unlinks it from tenant authorizations."
          blastRadius={[
            `Template ID: ${deleteTarget.id}`,
            `Assigned tenants: ${deleteTarget.assignedTenantsCount}`,
            `Assigned operators (including legacy aliases): ${operatorCountByRoleId.get(deleteTarget.id) ?? 0}`,
            "Two-operator approval required — the request expires in 10 minutes",
          ]}
          detail={`Prop firm role deletion · ${deleteTarget.id}`}
          requireReason
          twoOperator
          approvalPayload={{
            roleId: deleteTarget.id,
            assignedOperatorsCount: operatorCountByRoleId.get(deleteTarget.id) ?? 0,
          }}
          onExecute={() => undefined}
          onApprovalInitiated={() =>
            toast({
              title: "Role deletion pending approval",
              description:
                "A peer Super Admin must approve within 10 minutes in the Approval Center.",
            })
          }
        />
      ) : null}

      {/* Invite Tenant Sub-Admin / Operator Dialog */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <UserPlus className="h-4 w-4 text-primary" />
              <span>Invite Operator to {selectedTenant?.name}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Provision a new Prop Firm Super Admin, Sub-Admin, or desk operator with explicit
              module Read/Write role bindings.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitInvite} className="space-y-4 pt-1 text-xs">
            {inviteError ? (
              <div
                role="alert"
                className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-destructive"
              >
                {inviteError}
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="invite-op-name">Full Name</Label>
                <Input
                  id="invite-op-name"
                  value={inviteName}
                  onChange={(e) => {
                    setInviteName(e.target.value);
                    if (inviteError) setInviteError(null);
                  }}
                  placeholder="e.g. Elena Rostova"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="invite-op-email">Corporate Email</Label>
                <Input
                  id="invite-op-email"
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => {
                    setInviteEmail(e.target.value);
                    if (inviteError) setInviteError(null);
                  }}
                  placeholder="elena@alphacapital.io"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Assign Prop Firm Role Templates</Label>
              <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-md border border-border p-2">
                {roles.map((r) => {
                  const selected = inviteRoleIds.includes(r.id);
                  const cov = computeRoleCoverage(r);
                  const isAuth = tenantAuthorizedRoleIds.includes(r.id);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() =>
                        setInviteRoleIds((prev) =>
                          prev.includes(r.id)
                            ? prev.filter((id) => id !== r.id)
                            : [...prev, r.id],
                        )
                      }
                      className={`flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-start transition-colors ${
                        selected
                          ? "border-primary bg-primary/10"
                          : "border-transparent hover:bg-muted/50"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-medium text-foreground">
                          <span>{r.name}</span>
                          {!isAuth ? (
                            <span className="text-[10px] text-amber-600 dark:text-amber-400">
                              (Not yet authorized on tenant)
                            </span>
                          ) : null}
                        </div>
                        <div className="font-mono text-[11px] tabular-nums text-muted-foreground">
                          {PROP_FIRM_ROLE_TYPE_META[r.roleType].shortLabel} · {cov.readCount} Read ·{" "}
                          {cov.writeCount} Write
                        </div>
                      </div>
                      {selected ? <Check className="h-4 w-4 shrink-0 text-primary" /> : null}
                    </button>
                  );
                })}
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setInviteOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm">
                Send Operator Invite
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reassign Existing Operator Roles Dialog */}
      <Dialog
        open={reassignUser !== null}
        onOpenChange={(open) => {
          if (!open) setReassignUser(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base">
              Manage Roles for {reassignUser?.name}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Select the Prop Firm role templates applied to {reassignUser?.email} in{" "}
              {selectedTenant?.name}.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-64 space-y-1.5 overflow-y-auto rounded-md border border-border p-2 text-xs">
            {roles.map((r) => {
              const selected = reassignRoleIds.includes(r.id);
              const cov = computeRoleCoverage(r);
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() =>
                    setReassignRoleIds((prev) =>
                      prev.includes(r.id)
                        ? prev.filter((id) => id !== r.id)
                        : [...prev, r.id],
                    )
                  }
                  className={`flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-start transition-colors ${
                    selected
                      ? "border-primary bg-primary/10"
                      : "border-transparent hover:bg-muted/50"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-medium text-foreground">{r.name}</div>
                    <div className="font-mono text-[11px] tabular-nums text-muted-foreground">
                      {PROP_FIRM_ROLE_TYPE_META[r.roleType].shortLabel} · {cov.readCount} Read ·{" "}
                      {cov.writeCount} Write
                    </div>
                  </div>
                  {selected ? <Check className="h-4 w-4 shrink-0 text-primary" /> : null}
                </button>
              );
            })}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setReassignUser(null)}
            >
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={handleSaveReassign}>
              Save Role Assignments
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Suspend Tenant Operator Confirmation */}
      <AlertDialog
        open={suspendTarget !== null}
        onOpenChange={(open) => {
          if (!open) setSuspendTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Suspend {suspendTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Suspending {suspendTarget?.email} revokes their active workspace access in {selectedTenant?.name} until reactivated.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (suspendTarget && selectedTenant) {
                  const res = suspendTenantUser(suspendTarget.id, selectedTenant.id, selectedTenant.name);
                  toast({ title: res.title, description: res.description });
                }
                setSuspendTarget(null);
              }}
            >
              Suspend Operator
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Remove Tenant Operator Confirmation */}
      <AlertDialog
        open={removeTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRemoveTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removeTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Removing {removeTarget?.email} detaches their operator account and role assignments from {selectedTenant?.name}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (removeTarget && selectedTenant) {
                  const res = removeTenantUser(removeTarget.id, selectedTenant.id, selectedTenant.name);
                  toast({ title: res.title, description: res.description });
                }
                setRemoveTarget(null);
              }}
            >
              Remove Operator
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
