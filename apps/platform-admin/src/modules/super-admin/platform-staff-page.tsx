"use client";

/**
 * Platform Staff Page — Terra Operations Control Plane.
 *
 * Tier 1 — Manage platform operators, their roles, and access permissions.
 * Roster lives in the persisted staff store. Invites and lifecycle actions
 * (activate / suspend / offboard) run through 2FA + two-operator approval.
 * Preserves the `?invite=1` deep-link opening the Invite modal.
 */

import { useState, useMemo, useEffect, useRef } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import {
  useStaff,
  type StoredStaff,
  type StaffMutation,
  type StaffLifecycleMutation,
} from "@/lib/platform/staff-store";
import { useRoles } from "@/lib/platform/role-store";
import { useTenants } from "@/lib/platform/tenant-store";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  Users,
  Shield,
  ShieldCheck,
  Plus,
  Search,
  MoreHorizontal,
  Mail,
  ShieldAlert,
  LogOut,
  Key,
  Download,
  Lock,
  Sparkles,
} from "lucide-react";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const staffTone: Record<string, "success" | "muted" | "danger" | "warning"> = {
  active: "success",
  inactive: "muted",
  suspended: "danger",
  invited: "warning",
  offboarded: "muted",
};

export function PlatformStaffPage() {
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 320 }), []);
  const { navigate, router, user } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";

  const staff = useStaff();
  const platformRoles = useRoles("platform");
  const tenants = useTenants();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [roleFilter, setRoleFilter] = useState<string>("all");

  /* Invite flow: form dialog -> 2FA -> staged two-operator request */
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("");
  const [inviteAccess, setInviteAccess] = useState("All Tenants");
  const [inviteFlow, setInviteFlow] = useState<StaffMutation | null>(null);

  const selectedRolePermissions =
    platformRoles.find((r) => r.name === inviteRole)?.permissions.length ?? 0;
  const emailOk = EMAIL_RE.test(inviteEmail.trim());
  const inviteFormOk = emailOk && inviteRole !== "";

  const openInvite = () => {
    if (isReadOnly) return;
    setInviteEmail("");
    setInviteRole(platformRoles[0]?.name ?? "");
    setInviteAccess("All Tenants");
    setInviteOpen(true);
  };

  /* Row lifecycle: activate / suspend / offboard */
  const [lifecycleFlow, setLifecycleFlow] = useState<{
    kind: StaffLifecycleMutation["kind"];
    staff: StoredStaff;
  } | null>(null);

  // Preserve deep-link ?invite=1 opening the Invite modal (one-shot).
  const inviteDeepLinked = useRef(false);
  useEffect(() => {
    if (inviteDeepLinked.current || router.params.invite !== "1") return;
    if (isReadOnly) return;
    inviteDeepLinked.current = true;
    setInviteEmail("");
    setInviteRole(platformRoles[0]?.name ?? "");
    setInviteAccess("All Tenants");
    setInviteOpen(true);
  }, [router.params.invite, isReadOnly, platformRoles]);

  const uniqueRoles = useMemo(
    () => Array.from(new Set(staff.map((s) => s.role))).sort(),
    [staff],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staff.filter((s) => {
      const matchesSearch =
        q === "" ||
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.role.toLowerCase().includes(q);
      const matchesStatus = statusFilter === "all" || s.status === statusFilter;
      const matchesRole = roleFilter === "all" || s.role === roleFilter;
      return matchesSearch && matchesStatus && matchesRole;
    });
  }, [staff, search, statusFilter, roleFilter]);

  const stats = useMemo(() => {
    const total = staff.length;
    const active = staff.filter((s) => s.status === "active").length;
    const inactive = staff.filter((s) => s.status === "inactive").length;
    const suspended = staff.filter((s) => s.status === "suspended").length;
    const invited = staff.filter((s) => s.status === "invited").length;
    const activePct = total > 0 ? Math.round((active / total) * 100) : 0;
    const totalPermissions = staff.reduce((sum, s) => sum + s.permissions, 0);
    return { total, active, inactive, suspended, invited, activePct, totalPermissions };
  }, [staff]);

  const roleDistribution = useMemo(() => {
    const counts: Record<string, number> = {};
    staff.forEach((s) => {
      counts[s.role] = (counts[s.role] ?? 0) + 1;
    });
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([role, count]) => ({
        role,
        count,
        pct: stats.total > 0 ? Math.round((count / stats.total) * 100) : 0,
        color: platformRoles.find((r) => r.name === role)?.color,
      }));
  }, [staff, stats.total, platformRoles]);

  const handleExport = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "ID", value: (s) => s.id },
        { key: "name", header: "Name", value: (s) => s.name },
        { key: "email", header: "Email", value: (s) => s.email },
        { key: "role", header: "Role", value: (s) => s.role },
        { key: "level", header: "Level", value: (s) => s.level },
        { key: "tenantAccess", header: "Tenant Scope", value: (s) => s.tenantAccess },
        { key: "permissions", header: "Permissions", value: (s) => s.permissions },
        { key: "status", header: "Status", value: (s) => s.status },
        { key: "lastActive", header: "Last Active", value: (s) => s.lastActive },
      ],
      `platform-staff-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const columns: Column<StoredStaff>[] = [
    {
      key: "name",
      header: "Operator",
      sortValue: (s) => s.name,
      cell: (s) => (
        <div className="flex items-center gap-3">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-foreground"
            style={s.color ? { backgroundColor: s.color, color: "var(--primary-foreground)" } : undefined}
          >
            {s.initials}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-foreground">{s.name}</p>
            <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
              <Mail className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{s.email}</span>
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      sortValue: (s) => s.role,
      cell: (s) => (
        <Badge variant="outline" className="text-[11px] font-medium whitespace-nowrap">
          {s.role}
        </Badge>
      ),
    },
    {
      key: "level",
      header: "Level",
      sortValue: (s) => s.level,
      cell: (s) => (
        <Badge variant="secondary" className="font-mono text-[11px]">
          {s.level}
        </Badge>
      ),
    },
    {
      key: "tenantAccess",
      header: "Firm Scope",
      sortValue: (s) => s.tenantAccess,
      cell: (s) => {
        const isRevoked = s.tenantAccess === "Access revoked";
        return (
          <span
            className={cn(
              "text-xs",
              isRevoked ? "font-medium text-rose-700 dark:text-rose-400" : "text-muted-foreground",
            )}
          >
            {s.tenantAccess}
          </span>
        );
      },
    },
    {
      key: "permissions",
      header: "Permissions",
      numeric: true,
      sortValue: (s) => s.permissions,
      cell: (s) => (
        <div className="flex items-center justify-end gap-1 text-xs tabular-nums text-muted-foreground">
          <Key className="h-3 w-3" aria-hidden="true" />
          <span className={cn(s.permissions === 0 && "text-rose-700 dark:text-rose-400 font-medium")}>
            {s.permissions}
          </span>
        </div>
      ),
    },
    {
      key: "lastActive",
      header: "Last Active",
      sortValue: (s) => s.lastActive,
      cell: (s) => <span className="text-xs tabular-nums text-muted-foreground whitespace-nowrap">{s.lastActive}</span>,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (s) => s.status,
      cell: (s) => <StatusBadge tone={staffTone[s.status] ?? "muted"}>{s.status}</StatusBadge>,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (s) => (
        <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8"
                aria-label={`Actions for ${s.name}`}
                disabled={isReadOnly}
              >
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {s.status !== "active" && s.status !== "invited" && (
                <DropdownMenuItem
                  onSelect={() => setLifecycleFlow({ kind: "activate", staff: s })}
                >
                  Activate (restore access)
                </DropdownMenuItem>
              )}
              {s.status === "active" && (
                <DropdownMenuItem
                  onSelect={() => setLifecycleFlow({ kind: "suspend", staff: s })}
                >
                  Suspend (revoke access)
                </DropdownMenuItem>
              )}
              {s.status !== "offboarded" && (
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => setLifecycleFlow({ kind: "offboard", staff: s })}
                >
                  Offboard (deactivate and revoke)
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    },
  ];

  const isHealthy = stats.suspended === 0;

  return (
    <Page>
      <PageContent>
        {/* Editorial Command Header */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  isHealthy
                    ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                    : "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    isHealthy ? "bg-emerald-600 dark:bg-emerald-400" : "bg-amber-600 dark:bg-amber-400",
                  )}
                />
                {isHealthy
                  ? `Roster clear · ${stats.activePct}% active`
                  : `${stats.suspended} suspended account${stats.suspended === 1 ? "" : "s"} · access revoked`}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Platform Staff
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Manage platform operators, role assignments, tenant scopes, and dual-controlled access revocation.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExport}
              disabled={filtered.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("platform-roles")}
            >
              <Shield className="h-3.5 w-3.5" aria-hidden="true" /> Platform Roles
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("operator-directory")}
            >
              Directory
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> Ask Copilot
            </Button>
            {!isReadOnly ? (
              <Button
                size="sm"
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                onClick={openInvite}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Invite Staff
              </Button>
            ) : null}
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading platform staff…"
        >
          {/* 4-Column Executive KPI Strip */}
          <section
            aria-label="Platform staff metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <button
              type="button"
              onClick={() => {
                setStatusFilter("all");
                setRoleFilter("all");
              }}
              className={cn(
                "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:bg-muted/30",
                statusFilter === "all" && roleFilter === "all" && "ring-1 ring-primary/40",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Total Staff</span>
                <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.total}
              </p>
              <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                {stats.totalPermissions} assigned permission grants
              </p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter((cur) => (cur === "active" ? "all" : "active"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:bg-muted/30",
                statusFilter === "active" && "ring-1 ring-primary/40",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Active Operators</span>
                <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.active}
              </p>
              <p className="mt-1 text-[11px] tabular-nums text-emerald-700 dark:text-emerald-400">
                {stats.activePct}% of roster · {stats.invited} pending invite{stats.invited === 1 ? "" : "s"}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter((cur) => (cur === "inactive" ? "all" : "inactive"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:bg-muted/30",
                statusFilter === "inactive" && "ring-1 ring-primary/40",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Inactive</span>
                <LogOut className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.inactive}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Dormant operator accounts
              </p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter((cur) => (cur === "suspended" ? "all" : "suspended"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:bg-muted/30",
                statusFilter === "suspended" && "ring-1 ring-primary/40",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Suspended</span>
                <ShieldAlert
                  className={cn(
                    "h-4 w-4",
                    stats.suspended > 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-emerald-600 dark:text-emerald-400",
                  )}
                  aria-hidden="true"
                />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.suspended}
              </p>
              <p
                className={cn(
                  "mt-1 text-[11px]",
                  stats.suspended > 0
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              >
                {stats.suspended > 0 ? "All permissions and scope revoked" : "Zero revoked sessions"}
              </p>
            </button>
          </section>

          {/* Search + filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                placeholder="Search by name, email, or role…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-9 ps-9 text-sm"
              />
            </div>
            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger className="h-9 w-[190px] text-xs" aria-label="Filter by role">
                <SelectValue placeholder="All roles" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All roles</SelectItem>
                {uniqueRoles.map((role) => (
                  <SelectItem key={role} value={role}>
                    {role}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-9 w-[150px] text-xs" aria-label="Filter by status">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="invited">Invited</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
                <SelectItem value="suspended">Suspended</SelectItem>
                <SelectItem value="offboarded">Offboarded</SelectItem>
              </SelectContent>
            </Select>
            <span className="ms-auto text-xs tabular-nums text-muted-foreground">
              Showing {filtered.length} of {staff.length}
            </span>
          </div>

          {/* Role distribution */}
          <Card className="border-border/80">
            <CardHeader className="pb-2">
              <h2 className="text-sm font-semibold">Role Distribution</h2>
            </CardHeader>
            <CardContent>
              {roleDistribution.length === 0 ? (
                <p className="text-xs text-muted-foreground">No staff records available.</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {roleDistribution.map((r) => (
                    <div key={r.role} className="flex items-center gap-3">
                      <div
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-muted text-[10px] font-bold text-foreground"
                        style={r.color ? { backgroundColor: r.color, color: "var(--primary-foreground)" } : undefined}
                      >
                        {r.role.slice(0, 2).toUpperCase()}
                      </div>
                      <span className="flex-1 truncate text-xs font-medium">{r.role}</span>
                      <div className="flex items-center gap-2">
                        <Progress value={r.pct} className="h-1.5 w-20" />
                        <span className="w-14 text-end text-xs tabular-nums text-muted-foreground">
                          {r.count} ({r.pct}%)
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Staff DataTable */}
          <Card className="border-border/80">
            <CardContent className="p-4">
              <DataTable
                columns={columns}
                data={filtered}
                rowKey={(s) => s.id}
                pageSize={10}
                emptyTitle="No staff members match"
                emptyDescription="Try clearing your search, role, or status filter."
              />
            </CardContent>
          </Card>
        </PageAsyncBoundary>
      </PageContent>

      {/* Invite form dialog */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Invite platform staff</DialogTitle>
            <DialogDescription>
              The invite is a two-operator action: after 2FA, a second operator approves and
              the row appears as <strong>invited</strong> in the roster (audited).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="invite-email" className="text-xs">
                Work email (required)
              </Label>
              <Input
                id="invite-email"
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="operator@pfaas.io"
                autoFocus
              />
              {inviteEmail.trim() !== "" && !emailOk && (
                <p className="text-[11px] text-destructive">
                  Enter a valid email address.
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invite-role" className="text-xs">
                Role (required)
              </Label>
              <Select value={inviteRole} onValueChange={setInviteRole}>
                <SelectTrigger id="invite-role">
                  <SelectValue placeholder="Pick a platform role…" />
                </SelectTrigger>
                <SelectContent>
                  {platformRoles.map((r) => (
                    <SelectItem key={r.id} value={r.name}>
                      {r.name} · {r.permissions.length} perms
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invite-access" className="text-xs">
                Tenant access
              </Label>
              <Select value={inviteAccess} onValueChange={setInviteAccess}>
                <SelectTrigger id="invite-access">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All Tenants">All Tenants</SelectItem>
                  {tenants
                    .filter((t) => t.id !== "platform")
                    .map((t) => (
                      <SelectItem key={t.id} value={t.name}>
                        {t.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <p className="rounded-md border bg-muted/40 px-2.5 py-2 text-[11px] text-muted-foreground">
              The role&apos;s current permission set ({selectedRolePermissions}{" "}
              {selectedRolePermissions === 1 ? "permission" : "permissions"}) is
              applied when the invitee accepts — approvers see this count.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!inviteFormOk}
              onClick={() => {
                setInviteFlow({
                  kind: "invite",
                  email: inviteEmail.trim(),
                  role: inviteRole,
                  tenantAccess: inviteAccess,
                });
                setInviteOpen(false);
              }}
            >
              <Mail className="me-1 h-4 w-4" aria-hidden="true" /> Continue to 2FA
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Maker-checker invite dialog */}
      {inviteFlow ? (
        <SensitiveActionDialog
          open
          onOpenChange={(open) => {
            if (!open) setInviteFlow(null);
          }}
          actionKey="staff.invite"
          title={`Invite ${inviteFlow.email}`}
          consequence={`Sends an invitation email granting the "${inviteFlow.role}" role.`}
          blastRadius={[
            `New operator account with role "${inviteFlow.role}" (${selectedRolePermissions} permissions)`,
            `Tenant access: ${inviteFlow.tenantAccess}`,
            "The invitee appears in the roster as invited until they accept",
            "Two-operator approval required — the request expires in 10 minutes",
          ]}
          detail={`Staff invite · ${inviteFlow.email}`}
          twoOperator
          beforeState={{ status: "not_invited", permissions: 0 }}
          afterState={{
            status: "invited",
            role: inviteFlow.role,
            tenantAccess: inviteFlow.tenantAccess,
            permissions: selectedRolePermissions,
          }}
          approvalPayload={inviteFlow}
          onExecute={() => undefined}
          onApprovalInitiated={() =>
            toast({
              title: "Staff invite pending approval",
              description: "A peer Super Admin must approve within 10 minutes in the Approval Center.",
            })
          }
        />
      ) : null}

      {/* Row lifecycle dialog */}
      {lifecycleFlow ? (
        <SensitiveActionDialog
          open
          onOpenChange={(open) => {
            if (!open) setLifecycleFlow(null);
          }}
          actionKey={`staff.${lifecycleFlow.kind}`}
          title={`${lifecycleFlow.kind.charAt(0).toUpperCase()}${lifecycleFlow.kind.slice(1)} ${lifecycleFlow.staff.name}`}
          consequence={
            lifecycleFlow.kind === "suspend"
              ? `Revokes ${lifecycleFlow.staff.name}'s platform access — they cannot act until reactivated.`
              : lifecycleFlow.kind === "offboard"
                ? `Deactivates ${lifecycleFlow.staff.name}'s account and revokes all access permanently.`
                : `Restores ${lifecycleFlow.staff.name}'s previous permissions and tenant access.`
          }
          blastRadius={
            lifecycleFlow.kind === "activate"
              ? [
                  `Restores ${lifecycleFlow.staff.revoked?.permissions ?? lifecycleFlow.staff.permissions} permissions (stashed at revocation)`,
                  `Tenant access restored: ${lifecycleFlow.staff.revoked?.tenantAccess ?? lifecycleFlow.staff.tenantAccess}`,
                  "The row returns to active in the roster and metrics recalculate",
                  "Two-operator approval required — the request expires in 10 minutes",
                ]
              : [
                  `${lifecycleFlow.staff.revoked?.permissions ?? lifecycleFlow.staff.permissions} permissions revoked${lifecycleFlow.kind === "offboard" ? " and account deactivated" : ""}`,
                  `Tenant access "${lifecycleFlow.staff.revoked?.tenantAccess ?? lifecycleFlow.staff.tenantAccess}" cut to "Access revoked"`,
                  "An audit row lands with your typed reason (actor = approver)",
                  "Two-operator approval required — the request expires in 10 minutes",
                ]
          }
          beforeState={{
            status: lifecycleFlow.staff.status,
            permissions: lifecycleFlow.staff.permissions,
            tenantAccess: lifecycleFlow.staff.tenantAccess,
          }}
          afterState={
            lifecycleFlow.kind === "activate"
              ? {
                  status: "active",
                  permissions: lifecycleFlow.staff.revoked?.permissions ?? lifecycleFlow.staff.permissions,
                  tenantAccess: lifecycleFlow.staff.revoked?.tenantAccess ?? lifecycleFlow.staff.tenantAccess,
                }
              : {
                  status: lifecycleFlow.kind === "offboard" ? "offboarded" : "suspended",
                  permissions: 0,
                  tenantAccess: "Access revoked",
                }
          }
          detail={`Staff lifecycle · ${lifecycleFlow.staff.email}`}
          requireReason={lifecycleFlow.kind !== "activate"}
          twoOperator
          approvalPayload={{
            kind: lifecycleFlow.kind,
            staffId: lifecycleFlow.staff.id,
            name: lifecycleFlow.staff.name,
          } satisfies StaffLifecycleMutation}
          onExecute={() => undefined}
          onApprovalInitiated={() =>
            toast({
              title: `${lifecycleFlow.kind === "activate" ? "Reactivation" : lifecycleFlow.kind === "suspend" ? "Suspension" : "Offboarding"} pending approval`,
              description: "A peer Super Admin must approve within 10 minutes in the Approval Center.",
            })
          }
        />
      ) : null}
    </Page>
  );
}
