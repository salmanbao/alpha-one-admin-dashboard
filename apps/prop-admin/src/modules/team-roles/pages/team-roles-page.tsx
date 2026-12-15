"use client";

import { useState, useMemo, useEffect } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { recordAudit } from "@/lib/audit";
import {
  useTeamRolesStore,
  inviteStaffMember,
  updateStaffMemberRole,
  updateStaffMemberStatus,
  resendStaffInvite,
  createCustomRole,
  updateCustomRole,
  cloneCustomRole,
  deleteCustomRole,
  PROP_MODULE_RESOURCES,
  PROP_MODULE_CATEGORY_LABELS,
  PROP_MODULE_CATEGORY_ORDER,
  PROP_ROLE_TYPE_META,
  computePropRoleCoverage,
  computePropEntitlementGaps,
  validateStaffInviteInput,
  canDeletePropRole,
  type StaffMember,
  type CustomRole,
  type PropRoleType,
  type PropRoleInput,
  type StaffMemberStatus,
} from "@/lib/team-roles-store";
import { PropRoleEditorDialog } from "@/modules/team-roles/components/prop-role-editor-dialog";
import { StaffAccessInspectorDialog } from "@/modules/team-roles/components/staff-access-inspector-dialog";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  Users,
  Shield,
  UserPlus,
  Plus,
  Search,
  MoreHorizontal,
  Mail,
  CheckCircle2,
  Lock,
  Unlock,
  Trash2,
  Edit3,
  Copy,
  Eye,
  Table2,
  AlertTriangle,
  ShieldCheck,
  X,
  Globe,
  Building2,
} from "lucide-react";

type TabId = "staff" | "roles" | "matrix";

const STATUS_TONE: Record<StaffMemberStatus, "success" | "muted" | "danger" | "warning"> = {
  active: "success",
  invited: "warning",
  suspended: "danger",
  offboarded: "muted",
};

function parseTabParam(raw: unknown): TabId {
  if (raw === "roles" || raw === "matrix" || raw === "staff") return raw;
  return "staff";
}

export function TeamRolesPage() {
  const { router, tenant, navigate } = usePlatform();
  const store = useTeamRolesStore();

  const tabParam = parseTabParam(router.params.tab);
  const [activeTab, setActiveTab] = useState<TabId>(tabParam);

  useEffect(() => {
    setActiveTab(tabParam);
  }, [tabParam]);

  // Staff filters
  const [staffSearch, setStaffSearch] = useState("");
  const [staffRoleFilter, setStaffRoleFilter] = useState("all");
  const [staffStatusFilter, setStaffStatusFilter] = useState("all");

  // Roles filters & master-detail selection
  const [roleSearch, setRoleSearch] = useState("");
  const [roleTypeFilter, setRoleTypeFilter] = useState<string>("all");
  const [roleSourceFilter, setRoleSourceFilter] = useState<string>("all");
  const [selectedRoleId, setSelectedRoleId] = useState<string>(
    store.roles[0]?.id ?? "prop-admin",
  );

  // Invite Staff dialog
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRoleId, setInviteRoleId] = useState(store.roles[1]?.id ?? store.roles[0]?.id ?? "");
  const [inviteScope, setInviteScope] = useState(`${tenant.name} Operations Desk`);
  const [inviteErrors, setInviteErrors] = useState<string[]>([]);

  // Role Editor dialog
  const [roleEditorOpen, setRoleEditorOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<CustomRole | null>(null);
  const [editorSessionKey, setEditorSessionKey] = useState(0);

  // Staff Access Inspector dialog
  const [inspectingStaff, setInspectingStaff] = useState<StaffMember | null>(null);

  // Reassign Staff Role & Scope dialog
  const [reassignStaff, setReassignStaff] = useState<StaffMember | null>(null);
  const [reassignRoleId, setReassignRoleId] = useState("");
  const [reassignScope, setReassignScope] = useState("");

  // Confirmations (Delete Role & Offboard Staff)
  const [pendingDeleteRole, setPendingDeleteRole] = useState<CustomRole | null>(null);
  const [pendingOffboardStaff, setPendingOffboardStaff] = useState<StaffMember | null>(null);

  const rolesById = useMemo(() => {
    const map = new Map<string, CustomRole>();
    for (const r of store.roles) map.set(r.id, r);
    return map;
  }, [store.roles]);

  const filteredStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return store.staff.filter((s) => {
      if (staffRoleFilter !== "all" && s.roleId !== staffRoleFilter) return false;
      if (staffStatusFilter !== "all" && s.status !== staffStatusFilter) return false;
      if (
        q &&
        !`${s.name} ${s.email} ${s.roleName} ${s.tenantAccess}`.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [store.staff, staffSearch, staffRoleFilter, staffStatusFilter]);

  const filteredRoles = useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    return store.roles.filter((r) => {
      if (roleTypeFilter !== "all" && r.roleType !== roleTypeFilter) return false;
      if (roleSourceFilter !== "all" && r.source !== roleSourceFilter) return false;
      if (
        q &&
        !`${r.name} ${r.description} ${PROP_ROLE_TYPE_META[r.roleType].label}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [store.roles, roleSearch, roleTypeFilter, roleSourceFilter]);

  const selectedRole = useMemo(() => {
    return (
      filteredRoles.find((r) => r.id === selectedRoleId) ??
      store.roles.find((r) => r.id === selectedRoleId) ??
      filteredRoles[0] ??
      store.roles[0] ??
      null
    );
  }, [filteredRoles, store.roles, selectedRoleId]);

  const stats = useMemo(() => {
    const nonOffboarded = store.staff.filter((s) => s.status !== "offboarded");
    const active = store.staff.filter((s) => s.status === "active").length;
    const invited = store.staff.filter((s) => s.status === "invited").length;
    const platformSynced = store.roles.filter((r) => r.source === "platform").length;
    const firmCustom = store.roles.filter((r) => r.source === "firm").length;
    const privilegedWriteRoles = store.roles.filter((r) =>
      r.permissions.some(
        (p) => p.canWrite && ["settings", "payouts", "risk"].includes(p.moduleId),
      ),
    ).length;
    return {
      totalStaff: nonOffboarded.length,
      active,
      invited,
      totalRoles: store.roles.length,
      platformSynced,
      firmCustom,
      privilegedWriteRoles,
    };
  }, [store.staff, store.roles]);

  const enabledModulesSet = useMemo(
    () => new Set(tenant.enabledModules),
    [tenant.enabledModules],
  );

  const isModuleEnabledForFirm = (catalogId: string): boolean => {
    if (catalogId === "settings") return true;
    if (catalogId === "ai") return enabledModulesSet.has("ai") || enabledModulesSet.has("ai-copilot");
    if (catalogId === "crm") return enabledModulesSet.has("crm") || enabledModulesSet.has("support");
    return enabledModulesSet.has(catalogId);
  };

  /* ── Handlers ── */

  const handleOpenCreateRole = () => {
    setEditingRole(null);
    setEditorSessionKey((k) => k + 1);
    setRoleEditorOpen(true);
  };

  const handleOpenEditRole = (role: CustomRole) => {
    setEditingRole(role);
    setEditorSessionKey((k) => k + 1);
    setRoleEditorOpen(true);
  };

  const handleSaveRole = (input: PropRoleInput, editingRoleId: string | null) => {
    if (editingRoleId) {
      const updated = updateCustomRole(editingRoleId, input);
      if (updated) {
        const cov = computePropRoleCoverage(updated);
        recordAudit({
          action: "Updated prop firm role",
          entity: "role",
          entityId: updated.id,
          module: "settings",
          summary: `${updated.name} (${PROP_ROLE_TYPE_META[updated.roleType].label}) — ${cov.readCount}R / ${cov.writeCount}W`,
          severity: updated.roleType === "super-admin" ? "warning" : "info",
        });
        toast({
          title: "Role permissions saved",
          description: `"${updated.name}" updated (${cov.readCount}/${cov.totalModules} Read · ${cov.writeCount}/${cov.totalModules} Write).`,
        });
      }
    } else {
      const created = createCustomRole(input);
      const cov = computePropRoleCoverage(created);
      setSelectedRoleId(created.id);
      recordAudit({
        action: "Created prop firm role",
        entity: "role",
        entityId: created.id,
        module: "settings",
        summary: `${created.name} (${PROP_ROLE_TYPE_META[created.roleType].label}) — ${cov.readCount}R / ${cov.writeCount}W`,
        severity: created.roleType === "super-admin" ? "warning" : "info",
      });
      toast({
        title: "Custom role created",
        description: `"${created.name}" is now available for staff assignment.`,
      });
    }
  };

  const handleCloneRole = (role: CustomRole) => {
    const cloned = cloneCustomRole(role.id);
    if (!cloned) return;
    setSelectedRoleId(cloned.id);
    recordAudit({
      action: "Cloned prop firm role",
      entity: "role",
      entityId: cloned.id,
      module: "settings",
      summary: `Cloned "${role.name}" → "${cloned.name}"`,
      severity: "info",
    });
    toast({
      title: "Role cloned",
      description: `Created editable firm role "${cloned.name}".`,
    });
    handleOpenEditRole(cloned);
  };

  const handleConfirmDeleteRole = () => {
    if (!pendingDeleteRole) return;
    const target = pendingDeleteRole;
    const res = deleteCustomRole(target.id);
    setPendingDeleteRole(null);
    if (!res.success) {
      toast({
        title: "Deletion blocked",
        description: res.error,
        variant: "destructive",
      });
      return;
    }
    recordAudit({
      action: "Deleted prop firm role",
      entity: "role",
      entityId: target.id,
      module: "settings",
      summary: `Removed custom role "${target.name}"`,
      severity: "warning",
    });
    toast({
      title: "Role deleted",
      description: `"${target.name}" has been permanently removed.`,
    });
  };

  const handleOpenInvite = () => {
    setInviteName("");
    setInviteEmail("");
    setInviteRoleId(
      store.roles.find((r) => r.roleType === "sub-admin")?.id ?? store.roles[0]?.id ?? "",
    );
    setInviteScope(`${tenant.name} Operations Desk`);
    setInviteErrors([]);
    setInviteOpen(true);
  };

  const handleSendInvite = () => {
    const check = validateStaffInviteInput(
      {
        name: inviteName,
        email: inviteEmail,
        roleId: inviteRoleId,
        tenantAccess: inviteScope,
        tenantId: tenant.id,
      },
      store.staff,
      store.roles,
    );
    if (!check.valid) {
      setInviteErrors(check.errors);
      return;
    }
    const created = inviteStaffMember({
      name: inviteName,
      email: inviteEmail,
      roleId: inviteRoleId,
      tenantAccess: inviteScope,
      tenantId: tenant.id,
    });
    recordAudit({
      action: "Invited prop firm operator",
      entity: "staff",
      entityId: created.id,
      module: "settings",
      summary: `${created.name} (${created.email}) assigned ${created.roleName}`,
      severity: "info",
    });
    setInviteOpen(false);
    toast({
      title: "Staff invitation sent",
      description: `Onboarding link with 2FA enforcement dispatched to ${created.email}.`,
    });
  };

  const handleOpenReassign = (member: StaffMember) => {
    setReassignStaff(member);
    setReassignRoleId(member.roleId);
    setReassignScope(member.tenantAccess);
  };

  const handleSaveReassign = () => {
    if (!reassignStaff) return;
    const updated = updateStaffMemberRole(reassignStaff.id, reassignRoleId, reassignScope);
    if (updated) {
      recordAudit({
        action: "Updated operator role & scope",
        entity: "staff",
        entityId: updated.id,
        module: "settings",
        summary: `${updated.name} → ${updated.roleName} (${updated.tenantAccess})`,
        severity: "warning",
      });
      toast({
        title: "Staff access updated",
        description: `${updated.name} is now assigned ${updated.roleName}.`,
      });
    }
    setReassignStaff(null);
  };

  const handleToggleSuspend = (member: StaffMember) => {
    const nextStatus: StaffMemberStatus = member.status === "suspended" ? "active" : "suspended";
    updateStaffMemberStatus(member.id, nextStatus);
    recordAudit({
      action: nextStatus === "suspended" ? "Suspended staff operator" : "Reactivated staff operator",
      entity: "staff",
      entityId: member.id,
      module: "settings",
      summary: `${member.name} (${member.roleName}) status → ${nextStatus}`,
      severity: nextStatus === "suspended" ? "warning" : "info",
    });
    toast({
      title: nextStatus === "suspended" ? "Operator access suspended" : "Operator access restored",
      description:
        nextStatus === "suspended"
          ? `${member.name}'s active sessions have been revoked.`
          : `${member.name} can sign in again with ${member.roleName} permissions.`,
    });
  };

  const handleResendInvite = (member: StaffMember) => {
    resendStaffInvite(member.id);
    recordAudit({
      action: "Resent staff invitation",
      entity: "staff",
      entityId: member.id,
      module: "settings",
      summary: `Re-dispatched 2FA onboarding link to ${member.email}`,
      severity: "info",
    });
    toast({
      title: "Invitation resent",
      description: `Fresh onboarding link dispatched to ${member.email}.`,
    });
  };

  const handleConfirmOffboard = () => {
    if (!pendingOffboardStaff) return;
    const member = pendingOffboardStaff;
    updateStaffMemberStatus(member.id, "offboarded");
    setPendingOffboardStaff(null);
    recordAudit({
      action: "Offboarded staff operator",
      entity: "staff",
      entityId: member.id,
      module: "settings",
      summary: `Revoked all access for ${member.name} (${member.email})`,
      severity: "critical",
    });
    toast({
      title: "Operator offboarded",
      description: `${member.name} has been terminated and removed from active role assignments.`,
    });
  };

  const selectedRoleCoverage = selectedRole ? computePropRoleCoverage(selectedRole) : null;
  const selectedRoleGaps = selectedRole
    ? computePropEntitlementGaps(selectedRole, tenant.enabledModules)
    : [];
  const selectedRoleDeleteCheck = selectedRole
    ? canDeletePropRole(selectedRole, store.staff)
    : { allowed: false, reason: "" };
  const selectedRoleStaff = selectedRole
    ? store.staff.filter((s) => s.roleId === selectedRole.id && s.status !== "offboarded")
    : [];

  const invitePreviewRole = rolesById.get(inviteRoleId) ?? null;
  const invitePreviewCoverage = invitePreviewRole
    ? computePropRoleCoverage(invitePreviewRole)
    : null;

  const reassignPreviewRole = rolesById.get(reassignRoleId) ?? null;
  const reassignPreviewCoverage = reassignPreviewRole
    ? computePropRoleCoverage(reassignPreviewRole)
    : null;

  const hasStaffFilters =
    staffSearch.trim().length > 0 || staffRoleFilter !== "all" || staffStatusFilter !== "all";
  const hasRoleFilters =
    roleSearch.trim().length > 0 || roleTypeFilter !== "all" || roleSourceFilter !== "all";

  return (
    <Page>
      <PageHeader
        title="Team & Role Access Governance"
        description={`Manage ${tenant.name} sub-admins, super-admins, and granular per-module Read & Write access across all 12 prop firm modules.`}
        icon={Shield}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleOpenCreateRole}
              className="gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create Custom Role</span>
            </Button>
            <Button type="button" size="sm" onClick={handleOpenInvite} className="gap-1.5">
              <UserPlus className="h-3.5 w-3.5" />
              <span>Invite Staff</span>
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-5">
        {/* KPI Row */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => setActiveTab("staff")}
            className={cn(
              "block w-full rounded-lg text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              activeTab === "staff" && "ring-2 ring-primary/30",
            )}
          >
            <MetricCard
              label="Active & Invited Staff"
              value={String(stats.totalStaff)}
              deltaLabel={`${stats.active} active · ${stats.invited} pending invite`}
              icon={Users}
              tone="positive"
            />
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("roles")}
            className={cn(
              "block w-full rounded-lg text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              activeTab === "roles" && "ring-2 ring-primary/30",
            )}
          >
            <MetricCard
              label="Defined Firm Roles"
              value={String(stats.totalRoles)}
              deltaLabel={`${stats.firmCustom} firm · ${stats.platformSynced} platform synced`}
              icon={Shield}
            />
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("matrix")}
            className={cn(
              "block w-full rounded-lg text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              activeTab === "matrix" && "ring-2 ring-primary/30",
            )}
          >
            <MetricCard
              label="Privileged Write Roles"
              value={String(stats.privilegedWriteRoles)}
              deltaLabel="Risk, Payouts, or Settings write"
              icon={ShieldCheck}
              tone={stats.privilegedWriteRoles > 4 ? "warning" : "info"}
            />
          </button>
          <button
            type="button"
            onClick={() => navigate("settings", { tab: "modules" })}
            className="block w-full rounded-lg text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MetricCard
              label="Entitled Firm Modules"
              value={String(tenant.enabledModules.length)}
              deltaLabel={`${tenant.name} (${tenant.plan} plan)`}
              icon={CheckCircle2}
            />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Team access sections">
            <Button
              type="button"
              role="tab"
              aria-selected={activeTab === "staff"}
              variant={activeTab === "staff" ? "default" : "outline"}
              size="sm"
              onClick={() => setActiveTab("staff")}
              className="gap-1.5"
            >
              <Users className="h-3.5 w-3.5" />
              <span>Staff & Sub-Admins</span>
              <span className="ml-0.5 font-mono text-[11px] opacity-80 tabular-nums">
                ({store.staff.length})
              </span>
            </Button>
            <Button
              type="button"
              role="tab"
              aria-selected={activeTab === "roles"}
              variant={activeTab === "roles" ? "default" : "outline"}
              size="sm"
              onClick={() => setActiveTab("roles")}
              className="gap-1.5"
            >
              <Shield className="h-3.5 w-3.5" />
              <span>Roles & Resource Access</span>
              <span className="ml-0.5 font-mono text-[11px] opacity-80 tabular-nums">
                ({store.roles.length})
              </span>
            </Button>
            <Button
              type="button"
              role="tab"
              aria-selected={activeTab === "matrix"}
              variant={activeTab === "matrix" ? "default" : "outline"}
              size="sm"
              onClick={() => setActiveTab("matrix")}
              className="gap-1.5"
            >
              <Table2 className="h-3.5 w-3.5" />
              <span>Permission Matrix</span>
            </Button>
          </div>

          <p className="text-xs text-muted-foreground">
            All role and operator changes are logged to the firm audit trail.
          </p>
        </div>

        {/* ───────── TAB 1: STAFF & SUB-ADMIN ROSTER ───────── */}
        {activeTab === "staff" ? (
          <Card>
            <CardHeader className="space-y-3 pb-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-sm font-semibold">
                    Prop Firm Staff & Sub-Admin Roster
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Assign granular RBAC profiles, inspect effective module permissions, and manage operator access lifecycles.
                  </CardDescription>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="Search name, email, desk..."
                      aria-label="Search staff members"
                      value={staffSearch}
                      onChange={(e) => setStaffSearch(e.target.value)}
                      className="h-8 w-[210px] pl-8 text-xs"
                    />
                  </div>
                  <Select value={staffRoleFilter} onValueChange={setStaffRoleFilter}>
                    <SelectTrigger className="h-8 w-[160px] text-xs" aria-label="Filter by role">
                      <SelectValue placeholder="All Roles" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all" className="text-xs">
                        All Roles
                      </SelectItem>
                      {store.roles.map((r) => (
                        <SelectItem key={r.id} value={r.id} className="text-xs">
                          {r.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={staffStatusFilter} onValueChange={setStaffStatusFilter}>
                    <SelectTrigger className="h-8 w-[130px] text-xs" aria-label="Filter by status">
                      <SelectValue placeholder="All Statuses" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all" className="text-xs">
                        All Statuses
                      </SelectItem>
                      <SelectItem value="active" className="text-xs">
                        Active
                      </SelectItem>
                      <SelectItem value="invited" className="text-xs">
                        Invited
                      </SelectItem>
                      <SelectItem value="suspended" className="text-xs">
                        Suspended
                      </SelectItem>
                      <SelectItem value="offboarded" className="text-xs">
                        Offboarded
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  {hasStaffFilters ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 gap-1 px-2 text-xs"
                      onClick={() => {
                        setStaffSearch("");
                        setStaffRoleFilter("all");
                        setStaffStatusFilter("all");
                      }}
                    >
                      <X className="h-3 w-3" />
                      Clear
                    </Button>
                  ) : null}
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-y border-border bg-muted/30 text-muted-foreground">
                      <th className="px-4 py-2.5 font-semibold">Operator</th>
                      <th className="px-4 py-2.5 font-semibold">Assigned Role & Scope</th>
                      <th className="px-4 py-2.5 font-semibold">Module Coverage</th>
                      <th className="px-4 py-2.5 font-semibold">Desk / Region</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {filteredStaff.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                          No staff operators match your current filters.
                        </td>
                      </tr>
                    ) : (
                      filteredStaff.map((member) => {
                        const roleObj = rolesById.get(member.roleId);
                        const cov = roleObj ? computePropRoleCoverage(roleObj) : null;
                        return (
                          <tr key={member.id} className="transition-colors hover:bg-muted/30">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2.5">
                                <div
                                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                                  style={{ backgroundColor: roleObj?.color ?? "#0f766e" }}
                                >
                                  {member.initials}
                                </div>
                                <div className="min-w-0">
                                  <div className="font-semibold text-foreground">{member.name}</div>
                                  <div className="text-[11px] text-muted-foreground">
                                    {member.email}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1.5 font-medium text-foreground">
                                <span
                                  className="h-2 w-2 shrink-0 rounded-full"
                                  style={{ backgroundColor: roleObj?.color ?? "#0f766e" }}
                                />
                                <span>{roleObj?.name ?? member.roleName}</span>
                              </div>
                              {roleObj ? (
                                <span className="text-[11px] text-muted-foreground">
                                  {PROP_ROLE_TYPE_META[roleObj.roleType].label}
                                </span>
                              ) : null}
                            </td>
                            <td className="px-4 py-3 font-mono text-[11px] tabular-nums">
                              {cov ? (
                                <span className="text-foreground">
                                  {cov.readCount}R / {cov.writeCount}W{" "}
                                  <span className="text-muted-foreground">
                                    of {cov.totalModules}
                                  </span>
                                </span>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-muted-foreground">
                              {member.tenantAccess}
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge tone={STATUS_TONE[member.status]}>
                                {member.status.charAt(0).toUpperCase() + member.status.slice(1)}
                              </StatusBadge>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center justify-end gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 gap-1 px-2 text-xs"
                                  onClick={() => setInspectingStaff(member)}
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  <span className="hidden sm:inline">Access</span>
                                </Button>
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      aria-label={`Manage ${member.name}`}
                                      className="h-7 w-7 p-0"
                                    >
                                      <MoreHorizontal className="h-4 w-4" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" className="w-52 text-xs">
                                    <DropdownMenuItem onClick={() => setInspectingStaff(member)}>
                                      <Eye className="mr-2 h-3.5 w-3.5" />
                                      <span>Inspect Effective Access</span>
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => handleOpenReassign(member)}>
                                      <Edit3 className="mr-2 h-3.5 w-3.5" />
                                      <span>Change Role & Desk Scope</span>
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    {member.status === "active" ? (
                                      <DropdownMenuItem
                                        onClick={() => handleToggleSuspend(member)}
                                        className="text-destructive focus:text-destructive"
                                      >
                                        <Lock className="mr-2 h-3.5 w-3.5" />
                                        <span>Suspend Access</span>
                                      </DropdownMenuItem>
                                    ) : member.status === "suspended" ? (
                                      <DropdownMenuItem
                                        onClick={() => handleToggleSuspend(member)}
                                        className="text-emerald-700 dark:text-emerald-400"
                                      >
                                        <Unlock className="mr-2 h-3.5 w-3.5" />
                                        <span>Reactivate Access</span>
                                      </DropdownMenuItem>
                                    ) : member.status === "invited" ? (
                                      <DropdownMenuItem onClick={() => handleResendInvite(member)}>
                                        <Mail className="mr-2 h-3.5 w-3.5" />
                                        <span>Resend Invite Link</span>
                                      </DropdownMenuItem>
                                    ) : null}
                                    {member.status !== "offboarded" ? (
                                      <>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem
                                          onClick={() => setPendingOffboardStaff(member)}
                                          className="text-destructive focus:text-destructive"
                                        >
                                          <Trash2 className="mr-2 h-3.5 w-3.5" />
                                          <span>Offboard & Revoke All</span>
                                        </DropdownMenuItem>
                                      </>
                                    ) : null}
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {/* ───────── TAB 2: ROLES & GRANULAR RESOURCE ACCESS ───────── */}
        {activeTab === "roles" ? (
          <div className="space-y-4">
            {/* Filter Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 p-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Search roles or descriptions..."
                    aria-label="Search roles"
                    value={roleSearch}
                    onChange={(e) => setRoleSearch(e.target.value)}
                    className="h-8 w-[220px] pl-8 text-xs"
                  />
                </div>
                <Select value={roleTypeFilter} onValueChange={setRoleTypeFilter}>
                  <SelectTrigger className="h-8 w-[165px] text-xs" aria-label="Filter by role type">
                    <SelectValue placeholder="All Role Types" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-xs">
                      All Role Types
                    </SelectItem>
                    {(Object.keys(PROP_ROLE_TYPE_META) as PropRoleType[]).map((key) => (
                      <SelectItem key={key} value={key} className="text-xs">
                        {PROP_ROLE_TYPE_META[key].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={roleSourceFilter} onValueChange={setRoleSourceFilter}>
                  <SelectTrigger className="h-8 w-[155px] text-xs" aria-label="Filter by source">
                    <SelectValue placeholder="All Sources" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-xs">
                      All Sources
                    </SelectItem>
                    <SelectItem value="firm" className="text-xs">
                      Firm Roles
                    </SelectItem>
                    <SelectItem value="platform" className="text-xs">
                      Platform Templates
                    </SelectItem>
                  </SelectContent>
                </Select>
                {hasRoleFilters ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 gap-1 px-2 text-xs"
                    onClick={() => {
                      setRoleSearch("");
                      setRoleTypeFilter("all");
                      setRoleSourceFilter("all");
                    }}
                  >
                    <X className="h-3 w-3" />
                    Clear
                  </Button>
                ) : null}
              </div>

              <Button
                type="button"
                size="sm"
                onClick={handleOpenCreateRole}
                className="h-8 gap-1.5 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New Custom Role</span>
              </Button>
            </div>

            {/* Master-Detail Role Governance Layout */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Left: Role Directory List */}
              <div className="space-y-2 lg:col-span-5">
                {filteredRoles.length === 0 ? (
                  <Card>
                    <CardContent className="py-10 text-center text-xs text-muted-foreground">
                      No roles match your filters.
                    </CardContent>
                  </Card>
                ) : (
                  filteredRoles.map((role) => {
                    const cov = computePropRoleCoverage(role);
                    const gaps = computePropEntitlementGaps(role, tenant.enabledModules);
                    const isSelected = selectedRole?.id === role.id;
                    return (
                      <button
                        key={role.id}
                        type="button"
                        onClick={() => setSelectedRoleId(role.id)}
                        className={cn(
                          "w-full rounded-lg border bg-card p-3.5 text-left transition-colors",
                          isSelected
                            ? "border-primary bg-accent/30"
                            : "border-border hover:border-primary/40 hover:bg-muted/30",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: role.color }}
                              />
                              <span className="truncate text-sm font-semibold text-foreground">
                                {role.name}
                              </span>
                            </div>
                            <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                              {role.description}
                            </p>
                          </div>
                          <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                            {PROP_ROLE_TYPE_META[role.roleType].shortLabel}
                          </span>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/60 pt-2 text-[11px] text-muted-foreground tabular-nums">
                          <span>
                            <strong className="text-foreground">{cov.readCount}</strong> Read
                          </span>
                          <span>
                            <strong className="text-foreground">{cov.writeCount}</strong> Write
                          </span>
                          <span>
                            <strong className="text-foreground">{role.assignedUsersCount}</strong>{" "}
                            staff
                          </span>
                          <span className="ml-auto inline-flex items-center gap-1">
                            {role.source === "platform" ? (
                              <>
                                <Globe className="h-3 w-3" />
                                Platform
                              </>
                            ) : (
                              <>
                                <Building2 className="h-3 w-3" />
                                {role.isSystem ? "Baseline" : "Custom"}
                              </>
                            )}
                          </span>
                        </div>

                        {gaps.length > 0 ? (
                          <p className="mt-1.5 flex items-center gap-1 text-[10px] text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            <span>
                              {gaps.length} module{gaps.length === 1 ? "" : "s"} disabled on{" "}
                              {tenant.name}
                            </span>
                          </p>
                        ) : null}
                      </button>
                    );
                  })
                )}
              </div>

              {/* Right: Selected Role Resource Access Inspector */}
              <div className="lg:col-span-7">
                {selectedRole && selectedRoleCoverage ? (
                  <Card>
                    <CardHeader className="border-b border-border pb-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="h-3 w-3 shrink-0 rounded-full"
                              style={{ backgroundColor: selectedRole.color }}
                            />
                            <CardTitle className="text-base font-semibold">
                              {selectedRole.name}
                            </CardTitle>
                            <span className="text-xs text-muted-foreground">
                              · {PROP_ROLE_TYPE_META[selectedRole.roleType].label}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              ·{" "}
                              {selectedRole.source === "platform"
                                ? "Platform Template"
                                : selectedRole.isSystem
                                  ? "Firm Baseline"
                                  : "Firm Custom"}
                            </span>
                          </div>
                          <CardDescription className="mt-1 text-xs">
                            {selectedRole.description}
                          </CardDescription>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1.5 text-xs"
                            onClick={() => handleOpenEditRole(selectedRole)}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Edit Access</span>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1.5 text-xs"
                            onClick={() => handleCloneRole(selectedRole)}
                          >
                            <Copy className="h-3.5 w-3.5" />
                            <span>Clone</span>
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={!selectedRoleDeleteCheck.allowed}
                            title={selectedRoleDeleteCheck.reason ?? "Delete custom role"}
                            aria-label={`Delete ${selectedRole.name}`}
                            className="h-8 w-8 p-0 text-destructive hover:bg-destructive/10 disabled:opacity-40"
                            onClick={() => setPendingDeleteRole(selectedRole)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>

                      {/* Coverage & Assigned Staff Summary */}
                      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground tabular-nums">
                        <span>
                          Read Access:{" "}
                          <strong className="text-foreground">
                            {selectedRoleCoverage.readCount}/{selectedRoleCoverage.totalModules} (
                            {selectedRoleCoverage.readPct}%)
                          </strong>
                        </span>
                        <span>
                          Write Access:{" "}
                          <strong className="text-foreground">
                            {selectedRoleCoverage.writeCount}/{selectedRoleCoverage.totalModules} (
                            {selectedRoleCoverage.writePct}%)
                          </strong>
                        </span>
                        <span>
                          Assigned Staff:{" "}
                          <strong className="text-foreground">
                            {selectedRoleStaff.length}
                          </strong>
                        </span>
                      </div>

                      {!selectedRoleDeleteCheck.allowed && selectedRoleDeleteCheck.reason ? (
                        <p className="mt-2 text-[11px] text-muted-foreground">
                          Delete protection: {selectedRoleDeleteCheck.reason}
                        </p>
                      ) : null}
                    </CardHeader>

                    <CardContent className="space-y-4 pt-4">
                      {/* Entitlement Gap Notice */}
                      {selectedRoleGaps.length > 0 ? (
                        <div className="flex items-start gap-2.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                          <div>
                            <p className="font-semibold">
                              Tenant Module Entitlement Notice ({selectedRoleGaps.length})
                            </p>
                            <p className="mt-0.5 text-[11px] opacity-90">
                              This role grants access to{" "}
                              {selectedRoleGaps
                                .map((g) => `${g.moduleName} (${g.grantedLevel})`)
                                .join(", ")}
                              , which {selectedRoleGaps.length === 1 ? "is" : "are"} not currently
                              enabled on {tenant.name}.
                            </p>
                          </div>
                        </div>
                      ) : null}

                      {/* Assigned Operators Strip */}
                      {selectedRoleStaff.length > 0 ? (
                        <div className="space-y-1.5">
                          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                            Assigned Staff Operators ({selectedRoleStaff.length})
                          </h3>
                          <div className="flex flex-wrap gap-2">
                            {selectedRoleStaff.map((member) => (
                              <button
                                key={member.id}
                                type="button"
                                onClick={() => setInspectingStaff(member)}
                                className="inline-flex items-center gap-2 rounded-md border border-border bg-muted/30 px-2.5 py-1 text-xs transition-colors hover:border-primary/40 hover:bg-muted/60"
                              >
                                <span
                                  className="flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-bold text-white"
                                  style={{ backgroundColor: selectedRole.color }}
                                >
                                  {member.initials}
                                </span>
                                <span className="font-medium text-foreground">{member.name}</span>
                                <span className="text-[10px] text-muted-foreground capitalize">
                                  · {member.status}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      {/* Category-grouped Resource Permissions */}
                      <div className="space-y-3">
                        {PROP_MODULE_CATEGORY_ORDER.map((category) => {
                          const mods = PROP_MODULE_RESOURCES.filter(
                            (m) => m.category === category,
                          );
                          return (
                            <div
                              key={category}
                              className="overflow-hidden rounded-lg border border-border"
                            >
                              <div className="border-b border-border bg-muted/30 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                                {PROP_MODULE_CATEGORY_LABELS[category]}
                              </div>
                              <div className="divide-y divide-border/60">
                                {mods.map((mod) => {
                                  const p = selectedRole.permissions.find(
                                    (x) => x.moduleId === mod.id,
                                  );
                                  const level = p?.canWrite
                                    ? "R/W"
                                    : p?.canRead
                                      ? "Read"
                                      : "None";
                                  const entitled = isModuleEnabledForFirm(mod.catalogId);
                                  return (
                                    <div
                                      key={mod.id}
                                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                                    >
                                      <div className="min-w-0">
                                        <span className="font-medium text-foreground">
                                          {mod.name}
                                        </span>
                                        {!entitled && level !== "None" ? (
                                          <span className="ml-2 text-[10px] text-amber-700 dark:text-amber-400">
                                            (not enabled)
                                          </span>
                                        ) : null}
                                      </div>
                                      <span
                                        className={cn(
                                          "shrink-0 font-mono text-[11px]",
                                          level === "R/W"
                                            ? "font-semibold text-emerald-700 dark:text-emerald-400"
                                            : level === "Read"
                                              ? "font-medium text-sky-700 dark:text-sky-400"
                                              : "text-muted-foreground",
                                        )}
                                      >
                                        {level === "None" ? "—" : level}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </CardContent>
                  </Card>
                ) : (
                  <Card>
                    <CardContent className="py-12 text-center text-xs text-muted-foreground">
                      Select a role to inspect its module permissions.
                    </CardContent>
                  </Card>
                )}
              </div>
            </div>
          </div>
        ) : null}

        {/* ───────── TAB 3: PERMISSION MATRIX COMPARISON ───────── */}
        {activeTab === "matrix" ? (
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-sm font-semibold">
                    Side-by-Side Role Permission Matrix
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Audit least-privilege separation across all {store.roles.length} firm roles and 12 platform modules. Click any role header to edit permissions.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-4 text-[11px] text-muted-foreground">
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    R/W = Read & Write
                  </span>
                  <span className="font-mono font-medium text-sky-700 dark:text-sky-400">
                    Read = View Only
                  </span>
                  <span className="font-mono">— = No Access</span>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-y border-border bg-muted/30">
                      <th className="sticky left-0 z-10 min-w-[230px] bg-muted/95 px-4 py-3 font-semibold text-foreground">
                        Module Resource
                      </th>
                      {store.roles.map((role) => (
                        <th key={role.id} className="min-w-[130px] px-3 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => handleOpenEditRole(role)}
                            className="group inline-flex flex-col items-center gap-0.5 text-center hover:text-primary"
                          >
                            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground group-hover:text-primary">
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: role.color }}
                              />
                              <span className="max-w-[110px] truncate">{role.name}</span>
                            </span>
                            <span className="text-[10px] font-normal text-muted-foreground">
                              {PROP_ROLE_TYPE_META[role.roleType].shortLabel} ·{" "}
                              {role.assignedUsersCount} staff
                            </span>
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-border/60">
                    {PROP_MODULE_CATEGORY_ORDER.map((category) => {
                      const mods = PROP_MODULE_RESOURCES.filter((m) => m.category === category);
                      return [
                        <tr key={`cat-${category}`} className="bg-muted/20">
                          <td
                            colSpan={store.roles.length + 1}
                            className="px-4 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"
                          >
                            {PROP_MODULE_CATEGORY_LABELS[category]}
                          </td>
                        </tr>,
                        ...mods.map((mod) => {
                          const entitled = isModuleEnabledForFirm(mod.catalogId);
                          return (
                            <tr key={mod.id} className="transition-colors hover:bg-muted/20">
                              <td className="sticky left-0 z-10 bg-card px-4 py-2.5">
                                <div className="font-medium text-foreground">{mod.name}</div>
                                {!entitled ? (
                                  <span className="text-[10px] text-amber-700 dark:text-amber-400">
                                    Disabled on {tenant.name}
                                  </span>
                                ) : null}
                              </td>
                              {store.roles.map((role) => {
                                const p = role.permissions.find((x) => x.moduleId === mod.id);
                                const level = p?.canWrite
                                  ? "R/W"
                                  : p?.canRead
                                    ? "Read"
                                    : "None";
                                return (
                                  <td
                                    key={`${role.id}-${mod.id}`}
                                    className="px-3 py-2.5 text-center font-mono text-[11px]"
                                  >
                                    <span
                                      className={cn(
                                        level === "R/W"
                                          ? "font-semibold text-emerald-700 dark:text-emerald-400"
                                          : level === "Read"
                                            ? "font-medium text-sky-700 dark:text-sky-400"
                                            : "text-muted-foreground/60",
                                      )}
                                    >
                                      {level === "None" ? "—" : level}
                                    </span>
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        }),
                      ];
                    })}
                  </tbody>

                  <tfoot>
                    <tr className="border-t border-border bg-muted/30 font-mono text-[11px] tabular-nums">
                      <td className="sticky left-0 z-10 bg-muted/95 px-4 py-2.5 font-sans font-semibold text-foreground">
                        Total Module Coverage
                      </td>
                      {store.roles.map((role) => {
                        const cov = computePropRoleCoverage(role);
                        return (
                          <td key={`tot-${role.id}`} className="px-3 py-2.5 text-center">
                            <span className="font-semibold text-foreground">
                              {cov.readCount}R / {cov.writeCount}W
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
        ) : null}
      </PageContent>

      {/* ───────── ROLE CREATE / EDIT DIALOG ───────── */}
      <PropRoleEditorDialog
        key={editorSessionKey}
        open={roleEditorOpen}
        onOpenChange={setRoleEditorOpen}
        editingRole={editingRole}
        existingRoles={store.roles}
        tenantEnabledModules={tenant.enabledModules}
        tenantName={tenant.name}
        onSave={handleSaveRole}
      />

      {/* ───────── EFFECTIVE ACCESS INSPECTOR DIALOG ───────── */}
      <StaffAccessInspectorDialog
        staff={inspectingStaff}
        roles={store.roles}
        tenantEnabledModules={tenant.enabledModules}
        tenantName={tenant.name}
        onClose={() => setInspectingStaff(null)}
        onChangeRole={handleOpenReassign}
        onEditRole={handleOpenEditRole}
      />

      {/* ───────── INVITE STAFF DIALOG ───────── */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-semibold">
              <UserPlus className="h-4 w-4 text-primary" />
              <span>Invite Staff Operator</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Send a 2FA-enforced onboarding invite scoped to a specific Prop Firm role.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 py-1 text-xs">
            {inviteErrors.length > 0 ? (
              <div
                role="alert"
                className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                <ul className="list-disc space-y-0.5 pl-4">
                  {inviteErrors.map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="invite-name">Full Name</Label>
              <Input
                id="invite-name"
                placeholder="e.g. David Miller"
                value={inviteName}
                onChange={(e) => {
                  setInviteName(e.target.value);
                  if (inviteErrors.length > 0) setInviteErrors([]);
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="invite-email">Corporate Email Address</Label>
              <Input
                id="invite-email"
                type="email"
                placeholder="david@alphacapital.io"
                value={inviteEmail}
                onChange={(e) => {
                  setInviteEmail(e.target.value);
                  if (inviteErrors.length > 0) setInviteErrors([]);
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="invite-role">Assigned RBAC Role</Label>
              <Select value={inviteRoleId} onValueChange={setInviteRoleId}>
                <SelectTrigger id="invite-role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {store.roles.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name} ({PROP_ROLE_TYPE_META[r.roleType].shortLabel})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {invitePreviewRole && invitePreviewCoverage ? (
                <div className="rounded-md border border-border bg-muted/30 px-2.5 py-2 text-[11px] text-muted-foreground">
                  <div className="flex items-center justify-between font-medium text-foreground">
                    <span>{PROP_ROLE_TYPE_META[invitePreviewRole.roleType].label}</span>
                    <span className="font-mono tabular-nums">
                      {invitePreviewCoverage.readCount}R / {invitePreviewCoverage.writeCount}W
                    </span>
                  </div>
                  <p className="mt-0.5 line-clamp-2">{invitePreviewRole.description}</p>
                </div>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="invite-scope">Desk / Region Access Scope</Label>
              <Input
                id="invite-scope"
                value={inviteScope}
                onChange={(e) => setInviteScope(e.target.value)}
                placeholder={`e.g. ${tenant.name} Risk & Payouts Desk`}
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={handleSendInvite}>
              Send Secure Invite
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ───────── REASSIGN ROLE & SCOPE DIALOG ───────── */}
      <Dialog open={Boolean(reassignStaff)} onOpenChange={(o) => !o && setReassignStaff(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              Reassign Role — {reassignStaff?.name}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Update this operator&apos;s RBAC role and desk scope. Effective module permissions apply immediately.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 py-1 text-xs">
            <div className="space-y-1.5">
              <Label htmlFor="reassign-role">Role Assignment</Label>
              <Select value={reassignRoleId} onValueChange={setReassignRoleId}>
                <SelectTrigger id="reassign-role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {store.roles.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name} ({PROP_ROLE_TYPE_META[r.roleType].shortLabel})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {reassignPreviewRole && reassignPreviewCoverage ? (
                <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                  Grants {reassignPreviewCoverage.readCount}/{reassignPreviewCoverage.totalModules}{" "}
                  Read and {reassignPreviewCoverage.writeCount}/
                  {reassignPreviewCoverage.totalModules} Write permissions.
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="reassign-scope">Desk / Region Scope</Label>
              <Input
                id="reassign-scope"
                value={reassignScope}
                onChange={(e) => setReassignScope(e.target.value)}
                placeholder="e.g. Global Risk Desk"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setReassignStaff(null)}
            >
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={handleSaveReassign}>
              Save Access Assignment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ───────── DELETE ROLE CONFIRMATION ───────── */}
      <AlertDialog
        open={Boolean(pendingDeleteRole)}
        onOpenChange={(o) => !o && setPendingDeleteRole(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &ldquo;{pendingDeleteRole?.name}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              This custom Prop Firm role will be permanently deleted from {tenant.name}&apos;s RBAC catalog and recorded in the audit log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDeleteRole}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete Role
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ───────── OFFBOARD STAFF CONFIRMATION ───────── */}
      <AlertDialog
        open={Boolean(pendingOffboardStaff)}
        onOpenChange={(o) => !o && setPendingOffboardStaff(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Offboard {pendingOffboardStaff?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              All active sessions, API tokens, and {pendingOffboardStaff?.roleName} privileges for{" "}
              {pendingOffboardStaff?.email} will be immediately revoked and logged.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmOffboard}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Offboard &amp; Revoke Access
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
