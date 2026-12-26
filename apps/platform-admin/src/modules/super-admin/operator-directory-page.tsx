"use client";

/**
 * Platform Operator Directory (gap S-01 / S-02 — P0-3).
 *
 * - Real per-operator MFA status and persisted lifecycle patches merged from
 *   `pfaas:userOverrides`.
 * - Dynamic tenant name resolution via `useTenants()`.
 * - Reconciles against `useStaff()` (Platform Staff Roster) with a clear link
 *   so operators can never hit silent split-brain between both views.
 * - Edit / Suspend / Activate stage `operator.*` two-operator requests.
 */

import { useMemo, useState } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { DataTable, type Column } from "@/components/platform/data-table";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { users as allUsers } from "@/lib/platform/mock-data";
import {
  usePlatform,
  useUserOverrides,
  type OperatorMutation,
} from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { useStaff } from "@/lib/platform/staff-store";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import type { AuthUser } from "@/lib/platform/types";
import { toast } from "@/hooks/use-toast";
import {
  Users,
  ShieldCheck,
  KeyRound,
  Clock,
  AlertTriangle,
  UserPlus,
  Pencil,
  Sparkles,
  Download,
  Lock,
  ArrowUpRight,
  Building2,
} from "lucide-react";
import { cn } from "@/lib/utils";

const demoOperators = allUsers.filter(
  (u) => u.application === "super-admin" || u.application === "prop-admin",
);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const roleBadge = (r: string) =>
  r === "super-admin"
    ? "border-rose-500/30 text-rose-700 dark:text-rose-400"
    : r === "prop-admin"
      ? "border-teal-500/30 text-teal-700 dark:text-teal-400"
      : "border-slate-500/30 text-slate-700 dark:text-slate-400";

const mfaLabel: Record<string, string> = {
  enabled: "Enabled",
  pending: "Pending",
  disabled: "Disabled",
};

type EditFlow = {
  kind: "suspend" | "activate" | "edit";
  op: AuthUser;
  name: string;
  email: string;
  mfa: NonNullable<AuthUser["mfa"]>;
};

export function OperatorDirectoryPage() {
  const { user, navigate } = usePlatform();
  const isReadOnly = getRoleWorkspaceProfile(user).accessLevel === "Read-only review";
  const tenants = useTenants();
  const staffRoster = useStaff();

  const tenantNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tenants) {
      map.set(t.id, t.name);
    }
    return map;
  }, [tenants]);

  const resolveTenantLabel = (u: AuthUser): string => {
    if (!u.tenantId || u.application === "super-admin") return "Platform Console";
    return tenantNameById.get(u.tenantId) ?? u.tenantId;
  };

  const {
    data: loadedData,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => demoOperators, { delayMs: 450 }), []);
  const overrides = useUserOverrides();

  const operators = useMemo(
    () => (loadedData ?? []).map((u) => ({ ...u, ...overrides[u.id] })),
    [loadedData, overrides],
  );

  const total = operators.length;
  const withMfa = operators.filter((u) => u.mfa === "enabled").length;
  const suspended = operators.filter((u) => u.status === "suspended").length;
  const active = total - suspended;

  // Reconciliation against Platform Staff roster (avoid silent split-brain).
  const platformAdminCount = useMemo(
    () => operators.filter((u) => u.application === "super-admin").length,
    [operators],
  );
  const staffStats = useMemo(() => {
    const activeStaff = staffRoster.filter((s) => s.status === "active").length;
    const invitedStaff = staffRoster.filter((s) => s.status === "invited").length;
    const suspendedStaff = staffRoster.filter((s) => s.status === "suspended").length;
    const directoryEmails = new Set(operators.map((o) => o.email.toLowerCase()));
    const onlyInStaff = staffRoster.filter(
      (s) => !directoryEmails.has(s.email.toLowerCase()),
    ).length;
    return { total: staffRoster.length, activeStaff, invitedStaff, suspendedStaff, onlyInStaff };
  }, [staffRoster, operators]);

  /* Edit form (S-01 directory Edit) */
  const [editTarget, setEditTarget] = useState<AuthUser | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editMfa, setEditMfa] = useState<string>("enabled");

  /* Staged maker-checker flow (suspend / activate / edit) */
  const [flow, setFlow] = useState<EditFlow | null>(null);

  const openEdit = (u: AuthUser) => {
    setEditTarget(u);
    setEditName(u.name);
    setEditEmail(u.email);
    setEditMfa(u.mfa ?? "enabled");
  };

  const handleExportCsv = () => {
    exportToCsv(
      operators,
      [
        { key: "id", header: "User ID", value: (u) => u.id },
        { key: "name", header: "Operator", value: (u) => u.name },
        { key: "email", header: "Email", value: (u) => u.email },
        { key: "tenant", header: "Tenant", value: (u) => resolveTenantLabel(u) },
        { key: "roles", header: "Roles", value: (u) => u.roles.join("; ") },
        { key: "application", header: "Application", value: (u) => u.application },
        { key: "mfa", header: "MFA", value: (u) => u.mfa ?? "enabled" },
        { key: "status", header: "Status", value: (u) => u.status ?? "active" },
      ],
      `operator-directory-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const emailOk = EMAIL_RE.test(editEmail.trim());
  const editFormOk = editName.trim().length >= 2 && emailOk;
  const editDirty =
    editTarget !== null &&
    (editName.trim() !== editTarget.name ||
      editEmail.trim() !== editTarget.email ||
      editMfa !== (editTarget.mfa ?? "enabled"));

  const columns: Column<AuthUser>[] = [
    {
      key: "name",
      header: "Operator",
      cell: (u) => (
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-bold">
            {u.initials}
          </span>
          <div className="min-w-0">
            <p className="truncate font-medium text-foreground">{u.name}</p>
            <p className="truncate text-[11px] text-muted-foreground">{u.email}</p>
          </div>
        </div>
      ),
      sortValue: (u) => u.name,
    },
    {
      key: "tenant",
      header: "Tenant / Realm",
      cell: (u) => (
        <span className="inline-flex items-center gap-1.5 text-xs text-foreground">
          <Building2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate">{resolveTenantLabel(u)}</span>
        </span>
      ),
      sortValue: (u) => resolveTenantLabel(u),
    },
    {
      key: "role",
      header: "Role",
      cell: (u) => (
        <div className="flex flex-wrap gap-1">
          {u.roles.map((r) => (
            <Badge
              key={r}
              variant="outline"
              className={cn("text-[10px] capitalize", roleBadge(r))}
            >
              {r}
            </Badge>
          ))}
        </div>
      ),
      sortValue: (u) => u.roles[0] ?? "",
    },
    {
      key: "app",
      header: "Application",
      cell: (u) => (
        <Badge variant="outline" className="text-[10px]">
          {u.application}
        </Badge>
      ),
      sortValue: (u) => u.application,
    },
    {
      key: "mfa",
      header: "MFA",
      cell: (u) =>
        u.mfa === "pending" ? (
          <StatusBadge tone="warning">
            <Clock className="me-1 h-3 w-3" />
            Pending
          </StatusBadge>
        ) : u.mfa === "disabled" ? (
          <StatusBadge tone="danger">
            <KeyRound className="me-1 h-3 w-3" />
            Disabled
          </StatusBadge>
        ) : (
          <StatusBadge tone="success">
            <KeyRound className="me-1 h-3 w-3" />
            Enabled
          </StatusBadge>
        ),
      sortValue: (u) => u.mfa ?? "enabled",
    },
    {
      key: "lastActive",
      header: "Last Active",
      cell: (u) => <span className="text-xs text-muted-foreground">{u.lastActiveAt}</span>,
      sortValue: (u) => u.lastActiveAt,
    },
    {
      key: "status",
      header: "Status",
      cell: (u) => (
        <span className="inline-flex items-center gap-1.5">
          <StatusBadge tone={u.status === "suspended" ? "danger" : "success"}>
            {u.status === "suspended" ? "Suspended" : "Active"}
          </StatusBadge>
          {u.id === user.id && (
            <Badge variant="outline" className="text-[9px]">
              You
            </Badge>
          )}
        </span>
      ),
      sortValue: (u) => u.status ?? "active",
    },
    {
      key: "actions",
      header: "Actions",
      cell: (u) => {
        const isSelf = u.id === user.id;
        if (isReadOnly) {
          return <span className="text-xs text-muted-foreground">View only</span>;
        }
        return (
          <div className="flex items-center justify-end gap-1">
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              title="Edit — name, email, MFA status (2FA and second operator)"
              onClick={() => openEdit(u)}
            >
              <Pencil className="me-1 h-3 w-3" /> Edit
            </Button>
            {u.status === "suspended" ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs"
                title="Reactivate — 2FA and second-operator approval"
                onClick={() =>
                  setFlow({
                    kind: "activate",
                    op: u,
                    name: u.name,
                    email: u.email,
                    mfa: u.mfa ?? "enabled",
                  })
                }
              >
                Activate
              </Button>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs text-rose-600 hover:text-rose-600"
                disabled={isSelf}
                title={
                  isSelf
                    ? "You cannot suspend your own account."
                    : "Suspend — 2FA and second-operator approval (reason required)"
                }
                onClick={() =>
                  setFlow({
                    kind: "suspend",
                    op: u,
                    name: u.name,
                    email: u.email,
                    mfa: u.mfa ?? "enabled",
                  })
                }
              >
                Suspend
              </Button>
            )}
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
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  suspended > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    suspended > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {active} active · {withMfa}/{total} MFA enrolled · {staffStats.total} on staff roster
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Platform Operator Directory
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Console and tenant admin accounts with live tenant resolution, MFA compliance, and maker-checker lifecycle controls.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExportCsv}
              disabled={operators.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("platform-staff")}
            >
              Platform Staff ({staffStats.total})
              <ArrowUpRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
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
                onClick={() => navigate("platform-staff", { invite: "1" })}
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" /> Invite Operator
              </Button>
            ) : null}
          </div>
        </header>

        {/* 4-Column KPI Strip */}
        <section
          aria-label="Operator directory metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Total Operators</span>
              <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {total}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              {platformAdminCount} platform · {total - platformAdminCount} tenant admins
            </p>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">With MFA</span>
              <KeyRound className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p
              className={cn(
                "mt-2 text-2xl font-semibold tracking-tight tabular-nums",
                withMfa === total
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-amber-700 dark:text-amber-400",
              )}
            >
              {withMfa}
              <span className="ms-1.5 text-xs font-normal text-muted-foreground">/ {total}</span>
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              {total > 0 ? Math.round((withMfa / total) * 100) : 0}% enrollment coverage
            </p>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active</span>
              <ShieldCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-emerald-700 dark:text-emerald-400">
              {active}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Authorized for sign-in
            </p>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Suspended</span>
              <AlertTriangle className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p
              className={cn(
                "mt-2 text-2xl font-semibold tracking-tight tabular-nums",
                suspended > 0
                  ? "text-rose-700 dark:text-rose-400"
                  : "text-foreground",
              )}
            >
              {suspended}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {suspended > 0 ? "Access revoked until reactivated" : "No suspended accounts"}
            </p>
          </div>
        </section>

        {/* Cross-Store Reconciliation Banner (Operator Directory vs Platform Staff Roster) */}
        <div className="flex flex-col gap-3 rounded-xl border border-border/80 bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5 text-xs">
            <p className="font-semibold text-foreground">
              Platform Staff Roster Reconciliation
            </p>
            <p className="text-muted-foreground">
              The persistent{" "}
              <span className="font-medium text-foreground">Platform Staff</span> roster tracks{" "}
              <span className="tabular-nums font-medium text-foreground">{staffStats.total}</span>{" "}
              staff members ({staffStats.activeStaff} active, {staffStats.invitedStaff} invited,{" "}
              {staffStats.suspendedStaff} suspended
              {staffStats.onlyInStaff > 0
                ? `, ${staffStats.onlyInStaff} not mirrored in this login directory`
                : ""}
              ). Invitations and offboardings are governed in Platform Staff.
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-8 shrink-0 gap-1.5 px-3 text-xs whitespace-nowrap"
            onClick={() => navigate("platform-staff")}
          >
            Open Platform Staff
            <ArrowUpRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
          </Button>
        </div>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={loadedData !== undefined}
          loadingLabel="Loading operators…"
        >
          <DataTable
            columns={columns}
            data={operators}
            rowKey={(u) => u.id}
            searchableText={(u) =>
              `${u.name} ${u.email} ${resolveTenantLabel(u)} ${u.roles.join(" ")} ${u.mfa ?? ""} ${u.status ?? ""}`
            }
            searchPlaceholder="Search operators or tenants…"
            pageSize={20}
            emptyTitle="No operators"
            emptyDescription="Invite operators to get started."
          />
        </PageAsyncBoundary>
      </PageContent>

      {/* Edit form via maker-checker (S-01 directory Edit) */}
      <Dialog open={editTarget !== null} onOpenChange={(open) => !open && setEditTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit operator</DialogTitle>
            <DialogDescription>
              Profile and MFA-state changes are a two-operator action: after 2FA step-up, a second
              operator approves, and the directory and audit log update together.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="op-name" className="text-xs">
                Name (required)
              </Label>
              <Input
                id="op-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                autoFocus
                maxLength={64}
              />
              {editName.trim() !== "" && editName.trim().length < 2 && (
                <p className="text-[11px] text-destructive">At least 2 characters.</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="op-email" className="text-xs">
                Email (required)
              </Label>
              <Input
                id="op-email"
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
              />
              {editEmail.trim() !== "" && !emailOk && (
                <p className="text-[11px] text-destructive">Enter a valid email address.</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="op-mfa" className="text-xs">
                MFA status
              </Label>
              <Select value={editMfa} onValueChange={setEditMfa}>
                <SelectTrigger id="op-mfa">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="enabled">Enabled — enrolled &amp; verified</SelectItem>
                  <SelectItem value="pending">Pending — enrollment not completed</SelectItem>
                  <SelectItem value="disabled">Disabled — recovery required</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <p className="rounded-md border bg-muted/40 px-2.5 py-2 text-[11px] text-muted-foreground">
              Which fields changed is decided at submit time and spelled out in the audit row the
              approver&apos;s decision triggers.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={!editFormOk || !editDirty}
              title={!editDirty ? "Nothing changed yet." : undefined}
              onClick={() => {
                if (!editTarget) return;
                setFlow({
                  kind: "edit",
                  op: editTarget,
                  name: editName.trim(),
                  email: editEmail.trim(),
                  mfa: editMfa as NonNullable<AuthUser["mfa"]>,
                });
                setEditTarget(null);
              }}
            >
              Continue to 2FA
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Maker-checker (S-09): suspend / activate / edit */}
      {flow ? (
        <SensitiveActionDialog
          open
          onOpenChange={(open) => {
            if (!open) setFlow(null);
          }}
          actionKey={`operator.${flow.kind}`}
          title={
            flow.kind === "suspend"
              ? `Suspend ${flow.name}`
              : flow.kind === "activate"
                ? `Reactivate ${flow.name}`
                : `Update ${flow.name}`
          }
          consequence={
            flow.kind === "suspend"
              ? `Revokes ${flow.name}'s console access — status flips to Suspended the moment operator B approves.`
              : flow.kind === "activate"
                ? `Restores ${flow.name}'s console access and re-enables their roles.`
                : `Persists profile/MFA changes to ${flow.name}'s operator record.`
          }
          blastRadius={
            flow.kind === "suspend"
              ? [
                  "Console access revoked — no sign-in until reactivated",
                  `Roles retained but unusable while suspended: ${flow.op.roles.join(", ")}`,
                  "Directory status and Suspended metric update; one warning audit row records your reason",
                  "Two-operator approval required — the request expires in 10 minutes",
                ]
              : flow.kind === "activate"
                ? [
                    "Status returns to Active; the Suspended metric recalculates",
                    `Roles re-enabled: ${flow.op.roles.join(", ")}`,
                    "One info audit row records the reactivation",
                    "Two-operator approval required — the request expires in 10 minutes",
                  ]
                : [
                    `Name: "${flow.op.name}" to "${flow.name}"`,
                    `Email: ${flow.op.email} to ${flow.email}`,
                    `MFA status: ${mfaLabel[flow.op.mfa ?? "enabled"]} to ${mfaLabel[flow.mfa] ?? flow.mfa}`,
                    "One info audit row names exactly which fields changed",
                    "Two-operator approval required — the request expires in 10 minutes",
                  ]
          }
          detail={`Operator lifecycle · ${flow.email}`}
          requireReason={flow.kind === "suspend"}
          twoOperator
          approvalPayload={{
            kind: flow.kind,
            userId: flow.op.id,
            name: flow.name,
            email: flow.email,
            mfa: flow.mfa,
          } satisfies OperatorMutation}
          onExecute={() => undefined}
          onApprovalInitiated={() =>
            toast({
              title:
                flow.kind === "suspend"
                  ? "Operator suspension pending approval"
                  : flow.kind === "activate"
                    ? "Reactivation pending approval"
                    : "Operator update pending approval",
              description:
                "A peer Super Admin must approve within 10 minutes in the Approval Center.",
            })
          }
        />
      ) : null}
    </Page>
  );
}
