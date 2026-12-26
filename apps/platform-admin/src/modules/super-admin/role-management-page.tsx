"use client";

/**
 * Role Management — platform-admin
 * Manage both Platform-scope and Application-scope roles across super-admin,
 * prop-admin, and trader realms with maker-checker deletion guardrails.
 */

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  roleDeleteBlockReason,
  useRoles,
  type RoleMutation,
  type RoleScope,
  type StoredRole,
} from "@/lib/platform/role-store";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import {
  Shield,
  Users,
  Lock,
  Plus,
  AlertTriangle,
  Sparkles,
  Download,
  Layers,
  ShieldCheck,
} from "lucide-react";

type ScopeTab = "all" | RoleScope;

export function RoleManagementPage() {
  const { navigate, user } = usePlatform();
  const roles = useRoles();
  const [scopeTab, setScopeTab] = useState<ScopeTab>("all");
  const [appFilter, setAppFilter] = useState<string>("all");
  const [deleteTarget, setDeleteTarget] = useState<StoredRole | null>(null);

  const isReadOnly = getRoleWorkspaceProfile(user).accessLevel === "Read-only review";

  const scopedRoles = useMemo(
    () => (scopeTab === "all" ? roles : roles.filter((r) => r.scope === scopeTab)),
    [roles, scopeTab],
  );

  const filtered = useMemo(
    () =>
      scopeTab === "platform" || appFilter === "all"
        ? scopedRoles
        : scopedRoles.filter((r) => r.application === appFilter),
    [scopedRoles, scopeTab, appFilter],
  );

  const kpis = useMemo(() => {
    const platformCount = roles.filter((r) => r.scope === "platform").length;
    const appCount = roles.filter((r) => r.scope === "app").length;
    const deletableCustom = roles.filter((r) => !roleDeleteBlockReason(r)).length;
    return {
      total: roles.length,
      platformCount,
      appCount,
      deletableCustom,
    };
  }, [roles]);

  const handleExportCsv = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "Role ID", value: (r) => r.id },
        { key: "name", header: "Role Name", value: (r) => r.name },
        { key: "scope", header: "Scope", value: (r) => r.scope },
        { key: "application", header: "Application", value: (r) => r.application },
        { key: "assignedUsers", header: "Assigned Users", value: (r) => r.assignedUsers },
        { key: "permissionsCount", header: "Permissions", value: (r) => r.permissions.length },
        { key: "builtIn", header: "Built-in", value: (r) => (r.builtIn ? "Yes" : "No") },
      ],
      `role-catalog-${scopeTab}-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const columns: Column<StoredRole>[] = [
    {
      key: "id",
      header: "Role ID",
      cell: (r) => <span className="font-mono text-xs text-muted-foreground">{r.id}</span>,
      sortValue: (r) => r.id,
    },
    {
      key: "name",
      header: "Role Name",
      cell: (r) => (
        <Button
          size="sm"
          variant="outline"
          className="h-7 px-2.5 text-xs font-medium hover:underline"
          onClick={(e) => {
            e.stopPropagation();
            navigate("manage-permissions", { role: r.id });
          }}
        >
          {r.name}
        </Button>
      ),
      sortValue: (r) => r.name,
    },
    {
      key: "scope",
      header: "Scope",
      cell: (r) => (
        <Badge variant={r.scope === "platform" ? "default" : "outline"} className="text-[10px]">
          {r.scope === "platform" ? "Platform" : "App"}
        </Badge>
      ),
      sortValue: (r) => r.scope,
    },
    {
      key: "application",
      header: "Application",
      cell: (r) => (
        <Badge variant={r.application === "super-admin" ? "secondary" : "outline"} className="text-[10px]">
          {r.application}
        </Badge>
      ),
      sortValue: (r) => r.application,
    },
    {
      key: "description",
      header: "Description",
      cell: (r) => (
        <span className="block max-w-xs truncate text-xs text-muted-foreground">
          {r.description}
        </span>
      ),
      sortValue: (r) => r.description,
    },
    {
      key: "users",
      header: "Assigned",
      cell: (r) => (
        <span
          className={`inline-flex items-center gap-1 text-xs tabular-nums ${
            r.assignedUsers > 0
              ? "text-amber-700 dark:text-amber-300"
              : "text-muted-foreground"
          }`}
          title={
            r.assignedUsers > 0
              ? `${r.assignedUsers} users assigned — deletion blocked until they are reassigned`
              : "No users assigned"
          }
        >
          <Users className="h-3 w-3" />
          {r.assignedUsers}
          {r.assignedUsers > 0 && <AlertTriangle className="h-3 w-3" />}
        </span>
      ),
      sortValue: (r) => r.assignedUsers,
      numeric: true,
    },
    {
      key: "permissions-count",
      header: "Perms",
      cell: (r) => <span className="font-mono text-xs tabular-nums">{r.permissions.length}</span>,
      sortValue: (r) => r.permissions.length,
      numeric: true,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (r) => {
        const blockReason = roleDeleteBlockReason(r);
        return (
          <div className="flex items-center justify-end gap-1">
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={(e) => {
                e.stopPropagation();
                navigate("manage-permissions", { role: r.id });
              }}
            >
              Edit
            </Button>
            {!isReadOnly ? (
              <Button
                size="sm"
                variant="destructive"
                className="h-7 px-2 text-xs"
                disabled={!!blockReason}
                title={blockReason ?? "Delete needs 2FA and a second operator's approval"}
                onClick={(e) => {
                  e.stopPropagation();
                  setDeleteTarget(r);
                }}
              >
                Delete
              </Button>
            ) : null}
          </div>
        );
      },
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
                {kpis.platformCount} platform · {kpis.appCount} app roles governed
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Role Management
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Inspect, edit, and retire both platform-level and application-level roles from one unified RBAC catalog.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("manage-permissions")}
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" /> Manage Permissions
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("platform-prop-firm-roles")}
            >
              <Shield className="h-3.5 w-3.5" aria-hidden="true" /> Prop Firm Roles
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> Ask Copilot
            </Button>
            {!isReadOnly ? (
              <Button
                size="sm"
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                onClick={() =>
                  navigate("create-role", scopeTab === "platform" ? { scope: "platform" } : undefined)
                }
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> New Role
              </Button>
            ) : null}
          </div>
        </header>

        {/* 4-Column KPI Strip */}
        <section
          aria-label="Role catalog metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Total Roles</span>
              <Shield className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {kpis.total}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Combined platform and app scopes
            </p>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Platform Scope</span>
              <ShieldCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {kpis.platformCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Super-admin matrix roles
            </p>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Application Scope</span>
              <Layers className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {kpis.appCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Prop-admin and trader realm roles
            </p>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Deletable Custom</span>
              <Lock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {kpis.deletableCustom}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Unassigned, non-built-in roles
            </p>
          </div>
        </section>

        {/* Scope switcher tabs & application filter */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs value={scopeTab} onValueChange={(v) => setScopeTab(v as ScopeTab)}>
            <TabsList>
              <TabsTrigger value="all" className="tabular-nums">
                All Scopes ({roles.length})
              </TabsTrigger>
              <TabsTrigger value="platform" className="tabular-nums">
                Platform ({kpis.platformCount})
              </TabsTrigger>
              <TabsTrigger value="app" className="tabular-nums">
                App ({kpis.appCount})
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {scopeTab !== "platform" ? (
            <Select value={appFilter} onValueChange={setAppFilter}>
              <SelectTrigger className="h-9 w-48 text-xs">
                <SelectValue placeholder="Filter application" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All applications</SelectItem>
                <SelectItem value="super-admin">Super Admin</SelectItem>
                <SelectItem value="prop-admin">Prop Admin</SelectItem>
                <SelectItem value="trader">Trader</SelectItem>
              </SelectContent>
            </Select>
          ) : null}
        </div>

        <DataTable
          columns={columns}
          data={filtered}
          rowKey={(r) => r.id}
          onRowClick={(r) => navigate("manage-permissions", { role: r.id })}
          searchableText={(r) => `${r.id} ${r.name} ${r.scope} ${r.application} ${r.description}`}
          searchPlaceholder="Search roles…"
          pageSize={12}
          emptyTitle="No roles found"
          emptyDescription="Adjust your scope filter or create a new role to get started."
        />
      </PageContent>

      {/* Guardrailed delete via maker-checker (S-05 + S-09) */}
      {deleteTarget ? (
        <SensitiveActionDialog
          open
          onOpenChange={(open) => {
            if (!open) setDeleteTarget(null);
          }}
          actionKey="role.delete"
          title={`Delete role "${deleteTarget.name}"`}
          consequence={`Removes this ${deleteTarget.scope} role from the RBAC catalog permanently.`}
          blastRadius={[
            `${deleteTarget.permissions.length} permission rule${deleteTarget.permissions.length === 1 ? "" : "s"} leave the catalog`,
            `Currently assigned operators: ${deleteTarget.assignedUsers}`,
            "Version history for the role is discarded",
            "Two-operator approval required — the request expires in 10 minutes",
          ]}
          detail={`RBAC change · ${deleteTarget.scope} role ${deleteTarget.id}`}
          requireReason
          twoOperator
          approvalPayload={{ kind: "delete", role: deleteTarget } satisfies RoleMutation}
          onExecute={() => undefined}
          onApprovalInitiated={() =>
            toast({
              title: "Role deletion pending approval",
              description: "A peer Super Admin must approve within 10 minutes in the Approval Center.",
            })
          }
        />
      ) : null}
    </Page>
  );
}
