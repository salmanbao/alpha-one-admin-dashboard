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
  Download,
  Clock,
} from "lucide-react";

type TabId = "staff" | "roles" | "matrix";

const ROLE_DEFAULT_LIMITS: Record<PropRoleType, number | null> = {
  "super-admin": null,
  "sub-admin": 10000,
  "finance-manager": 25000,
  "risk-manager": 5000,
  "support-lead": 1000,
  operator: 500,
  viewer: 0,
  custom: 2500,
};

interface SodConflict {
  id: string;
  modules: [string, string];
  label: string;
}

function getRoleSodConflicts(role: CustomRole): SodConflict[] {
  if (role.roleType === "super-admin") return [];
  const writes = new Set(role.permissions.filter((p) => p.canWrite).map((p) => p.moduleId));
  const conflicts: SodConflict[] = [];
  if (writes.has("payouts") && writes.has("risk")) {
    conflicts.push({
      id: "payouts-risk",
      modules: ["payouts", "risk"],
      label: "Payouts + Risk Write (can clear breach & self-approve payout)",
    });
  }
  if (writes.has("payouts") && writes.has("trading")) {
    conflicts.push({
      id: "payouts-trading",
      modules: ["payouts", "trading"],
      label: "Payouts + Trading Write (can adjust account state & release funds)",
    });
  }
  if (writes.has("payouts") && writes.has("accounting")) {
    conflicts.push({
      id: "payouts-accounting",
      modules: ["payouts", "accounting"],
      label: "Payouts + Accounting Write (self-reconciliation risk)",
    });
  }
  if (writes.has("payouts") && writes.has("settings")) {
    conflicts.push({
      id: "payouts-settings",
      modules: ["payouts", "settings"],
      label: "Payouts + Settings Write (can modify rules & approve payouts)",
    });
  }
  return conflicts;
}

function formatLastActive(iso: string): string {
  if (!iso) return "Never";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 2) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.round(diffHr / 24);
  if (diffDays <= 30) return `${diffDays}d ago`;
  return new Date(ts).toISOString().slice(0, 10);
}

function formatApprovalLimit(limit: number | null): string {
  if (limit === null) return "Unlimited";
  if (limit === 0) return "$0 (No approval)";
  return `$${limit.toLocaleString()}`;
}

function readStoredApprovalLimits(): Record<string, number | null> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem("pfaas:demo:role-approval-limits-v1");
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, number | null>) : {};
  } catch {
    return {};
  }
}

function writeStoredApprovalLimits(next: Record<string, number | null>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem("pfaas:demo:role-approval-limits-v1", JSON.stringify(next));
  } catch {
    // ignore storage quota failures
  }
}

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

  // Confirmations (Delete Role, Suspend Staff & Offboard Staff)
  const [pendingDeleteRole, setPendingDeleteRole] = useState<CustomRole | null>(null);
  const [pendingSuspendStaff, setPendingSuspendStaff] = useState<StaffMember | null>(null);
  const [pendingOffboardStaff, setPendingOffboardStaff] = useState<StaffMember | null>(null);

  // Per-role structured approval spending limits (persisted)
  const [approvalLimits, setApprovalLimits] = useState<Record<string, number | null>>(() =>
    readStoredApprovalLimits(),
  );

  // Session revocation & forced password reset timestamps per staff id
  const [securityEvents, setSecurityEvents] = useState<
    Record<string, { revokedAt?: string; passwordResetAt?: string }>
  >({});

  const getRoleApprovalLimit = (role: CustomRole | undefined | null): number | null => {
    if (!role) return 0;
    if (Object.prototype.hasOwnProperty.call(approvalLimits, role.id)) {
      return approvalLimits[role.id] ?? null;
    }
    return ROLE_DEFAULT_LIMITS[role.roleType];
  };

  const rolesSodMap = useMemo(() => {
    const map = new Map<string, SodConflict[]>();
    for (const r of store.roles) {
      map.set(r.id, getRoleSodConflicts(r));
    }
    return map;
  }, [store.roles]);

  const totalSodConflicts = useMemo(() => {
    let count = 0;
    for (const list of rolesSodMap.values()) count += list.length;
    return count;
  }, [rolesSodMap]);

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

  const handleSaveRole = (
    input: PropRoleInput,
    editingRoleId: string | null,
    approvalLimitUsd: number | null,
  ) => {
    if (editingRoleId) {
      const updated = updateCustomRole(editingRoleId, input);
      if (updated) {
        const nextLimits = { ...approvalLimits, [updated.id]: approvalLimitUsd };
        setApprovalLimits(nextLimits);
        writeStoredApprovalLimits(nextLimits);
        const cov = computePropRoleCoverage(updated);
        recordAudit({
          action: "Updated prop firm role",
          entity: "role",
          entityId: updated.id,
          module: "settings",
          summary: `${updated.name} (${PROP_ROLE_TYPE_META[updated.roleType].label}) — ${cov.readCount}R / ${cov.writeCount}W · Limit ${formatApprovalLimit(approvalLimitUsd)}`,
          severity: updated.roleType === "super-admin" ? "warning" : "info",
        });
        toast({
          title: "Role permissions saved",
          description: `"${updated.name}" updated (${cov.readCount}/${cov.totalModules} Read · ${cov.writeCount}/${cov.totalModules} Write · Cap ${formatApprovalLimit(approvalLimitUsd)}).`,
        });
      }
    } else {
      const created = createCustomRole(input);
      const nextLimits = { ...approvalLimits, [created.id]: approvalLimitUsd };
      setApprovalLimits(nextLimits);
      writeStoredApprovalLimits(nextLimits);
      const cov = computePropRoleCoverage(created);
      setSelectedRoleId(created.id);
      recordAudit({
        action: "Created prop firm role",
        entity: "role",
        entityId: created.id,
        module: "settings",
        summary: `${created.name} (${PROP_ROLE_TYPE_META[created.roleType].label}) — ${cov.readCount}R / ${cov.writeCount}W · Limit ${formatApprovalLimit(approvalLimitUsd)}`,
        severity: created.roleType === "super-admin" ? "warning" : "info",
      });
      toast({
        title: "Custom role created",
        description: `"${created.name}" is now available for staff assignment.`,
      });
    }
  };

  const handleCycleMatrixCell = (role: CustomRole, moduleId: string, moduleName: string) => {
    const existing = role.permissions.find((p) => p.moduleId === moduleId);
    const currentLevel = existing?.canWrite ? "rw" : existing?.canRead ? "read" : "none";
    const nextLevel = currentLevel === "none" ? "read" : currentLevel === "read" ? "rw" : "none";
    const nextPerms = PROP_MODULE_RESOURCES.map((m) => {
      const prev = role.permissions.find((p) => p.moduleId === m.id);
      if (m.id !== moduleId) {
        return (
          prev ?? {
            moduleId: m.id,
            moduleName: m.name,
            canRead: false,
            canWrite: false,
          }
        );
      }
      return {
        moduleId: m.id,
        moduleName: m.name,
        canRead: nextLevel === "read" || nextLevel === "rw",
        canWrite: nextLevel === "rw",
      };
    });
    const updated = updateCustomRole(role.id, {
      name: role.name,
      description: role.description,
      roleType: role.roleType,
      color: role.color,
      permissions: nextPerms,
    });
    if (updated) {
      const nextLabel = nextLevel === "rw" ? "R/W" : nextLevel === "read" ? "Read" : "None";
      const conflicts = getRoleSodConflicts(updated);
      recordAudit({
        action: "Toggled role permission in matrix",
        entity: "role",
        entityId: role.id,
        module: "settings",
        summary: `${role.name} · ${moduleName} → ${nextLabel}${conflicts.length > 0 ? ` (${conflicts.length} SoD warning)` : ""}`,
        severity: nextLevel === "rw" ? "warning" : "info",
      });
      toast({
        title: `${role.name} — ${moduleName}`,
        description:
          conflicts.length > 0 && nextLevel === "rw"
            ? `Set to ${nextLabel}. Warning: Separation-of-Duties conflict detected.`
            : `Access updated to ${nextLabel}.`,
        variant: conflicts.length > 0 && nextLevel === "rw" ? "destructive" : "default",
      });
    }
  };

  const handleRevokeStaffSessions = (member: StaffMember) => {
    const now = new Date().toISOString();
    setSecurityEvents((prev) => ({
      ...prev,
      [member.id]: { ...prev[member.id], revokedAt: now },
    }));
    recordAudit({
      action: "Revoked staff operator sessions",
      entity: "staff",
      entityId: member.id,
      module: "settings",
      summary: `Invalidated all active JWT/SSO sessions for ${member.name} (${member.email})`,
      severity: "warning",
    });
    toast({
      title: "Active sessions revoked",
      description: `All active console sessions for ${member.name} have been terminated.`,
    });
  };

  const handleForcePasswordReset = (member: StaffMember) => {
    const now = new Date().toISOString();
    setSecurityEvents((prev) => ({
      ...prev,
      [member.id]: { ...prev[member.id], passwordResetAt: now },
    }));
    recordAudit({
      action: "Forced operator password reset",
      entity: "staff",
      entityId: member.id,
      module: "settings",
      summary: `Enforced mandatory password & MFA re-verification on next sign-in for ${member.name} (${member.email})`,
      severity: "warning",
    });
    toast({
      title: "Password reset enforced",
      description: `${member.name} must reset their password and re-verify 2FA on next login.`,
    });
  };

  const handleExportSoc2Csv = () => {
    const exportedAt = new Date().toISOString();
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const headers = [
      "Staff ID",
      "Operator Name",
      "Email",
      "Status",
      "2FA Enrolled",
      "Last Active (UTC)",
      "Assigned Role",
      "Role Type",
      "Approval Limit (USD)",
      "Read Modules",
      "Write Modules",
      "SoD Conflicts",
      "Desk Scope",
      "Exported At (UTC)",
    ];
    const rows = store.staff.map((m) => {
      const role = rolesById.get(m.roleId);
      const readMods = role
        ? role.permissions.filter((p) => p.canRead).map((p) => p.moduleId).join(";")
        : "";
      const writeMods = role
        ? role.permissions.filter((p) => p.canWrite).map((p) => p.moduleId).join(";")
        : "";
      const sod = role ? getRoleSodConflicts(role).map((c) => c.id).join(";") : "";
      const limit = getRoleApprovalLimit(role);
      return [
        m.id,
        m.name,
        m.email,
        m.status,
        m.status === "invited" ? "Pending" : "Enrolled (TOTP)",
        m.lastActiveAt || "Never",
        role?.name ?? m.roleName,
        role?.roleType ?? "unknown",
        limit === null ? "Unlimited" : limit,
        readMods || "None",
        writeMods || "None",
        sod || "None",
        m.tenantAccess,
        exportedAt,
      ]
        .map(esc)
        .join(",");
    });
    const csv = [headers.map(esc).join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `soc2-access-review-${tenant.id}-${exportedAt.slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    recordAudit({
      action: "Exported SOC-2 access review CSV",
      entity: "staff",
      entityId: tenant.id,
      module: "settings",
      summary: `Exported ${store.staff.length} operators and ${store.roles.length} roles for SOC-2 compliance review`,
      severity: "info",
    });
    toast({
      title: "SOC-2 Access Review exported",
      description: `Downloaded ${store.staff.length} operator access records with RBAC & SoD flags.`,
    });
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

  const handleConfirmSuspend = () => {
    if (!pendingSuspendStaff) return;
    const target = pendingSuspendStaff;
    setPendingSuspendStaff(null);
    handleToggleSuspend(target);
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
        title="Team & Role Access"
        description={`Manage ${tenant.name} firm admins and specialist roles (Risk, Finance, Support, Marketing) with clear per-module view and edit access.`}
        icon={Shield}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportSoc2Csv}
              className="gap-1.5 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Access CSV</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleOpenCreateRole}
              className="gap-1.5 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create Custom Role</span>
            </Button>
            <Button type="button" size="sm" onClick={handleOpenInvite} className="gap-1.5 whitespace-nowrap">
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
                    Firm Team &amp; Specialist Roles
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Assign firm roles, inspect effective module permissions, and manage staff onboarding or suspension.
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
                      <th className="px-4 py-2.5 font-semibold">Assigned Role &amp; Cap</th>
                      <th className="px-4 py-2.5 font-semibold">Module Coverage</th>
                      <th className="px-4 py-2.5 font-semibold">Security &amp; Last Active</th>
                      <th className="px-4 py-2.5 font-semibold">Desk / Region</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {filteredStaff.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                          No staff operators match your current filters.
                        </td>
                      </tr>
                    ) : (
                      filteredStaff.map((member) => {
                        const roleObj = rolesById.get(member.roleId);
                        const cov = roleObj ? computePropRoleCoverage(roleObj) : null;
                        const roleLimit = getRoleApprovalLimit(roleObj);
                        const twoFaEnrolled = member.status !== "invited";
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
                              <div className="font-medium text-foreground">
                                {roleObj?.name ?? member.roleName}
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                {roleObj ? PROP_ROLE_TYPE_META[roleObj.roleType].shortLabel : "Role"} · Cap{" "}
                                <span className="font-mono tabular-nums text-foreground">
                                  {formatApprovalLimit(roleLimit)}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3 font-mono text-[11px] tabular-nums">
                              {cov ? (
                                <span className="text-foreground">
                                  {cov.readCount} view · {cov.writeCount} edit{" "}
                                  <span className="text-muted-foreground">
                                    / {cov.totalModules}
                                  </span>
                                </span>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-col gap-0.5">
                                <span
                                  className={cn(
                                    "inline-flex w-fit items-center gap-1 text-[11px] font-medium",
                                    twoFaEnrolled
                                      ? "text-emerald-700 dark:text-emerald-400"
                                      : "text-amber-700 dark:text-amber-400",
                                  )}
                                >
                                  <ShieldCheck className="h-3 w-3" />
                                  {twoFaEnrolled ? "2FA enrolled" : "2FA pending"}
                                </span>
                                <span className="inline-flex items-center gap-1 text-[11px] tabular-nums text-muted-foreground">
                                  <Clock className="h-3 w-3" />
                                  {formatLastActive(member.lastActiveAt)}
                                </span>
                              </div>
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
                                        onClick={() => setPendingSuspendStaff(member)}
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
                        <span>
                          Approval Cap:{" "}
                          <strong className="font-mono text-foreground">
                            {formatApprovalLimit(getRoleApprovalLimit(selectedRole))}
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
            <CardHeader className="space-y-3 pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-sm font-semibold">
                    Side-by-Side Role Permission Matrix (Interactive)
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Audit least-privilege separation across all {store.roles.length} firm roles and 12 platform modules. Click any cell to cycle access (— → Read → R/W), or click a role header to configure limits.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-[11px] text-muted-foreground">
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    R/W = Read &amp; Write
                  </span>
                  <span className="font-mono font-medium text-sky-700 dark:text-sky-400">
                    Read = View Only
                  </span>
                  <span className="font-mono">— = No Access</span>
                  {totalSodConflicts > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 font-medium text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="h-3 w-3" />
                      {totalSodConflicts} SoD Conflict{totalSodConflicts === 1 ? "" : "s"}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-700 dark:text-emerald-400">
                      <ShieldCheck className="h-3 w-3" />
                      SoD Clean
                    </span>
                  )}
                </div>
              </div>
              {totalSodConflicts > 0 ? (
                <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <div>
                    <span className="font-semibold">Separation-of-Duties (SoD) Review Required: </span>
                    Highlighted cells indicate non-Super-Admin roles holding Write privileges across conflicting control domains (e.g., Payouts + Risk/Trading/Accounting).
                  </div>
                </div>
              ) : null}
            </CardHeader>

            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-y border-border bg-muted/30">
                      <th className="sticky left-0 z-10 min-w-[230px] bg-muted/95 px-4 py-3 font-semibold text-foreground">
                        Module Resource
                      </th>
                      {store.roles.map((role) => {
                        const sod = rolesSodMap.get(role.id) ?? [];
                        return (
                          <th key={role.id} className="min-w-[138px] px-3 py-3 text-center">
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
                              {sod.length > 0 ? (
                                <span
                                  title={sod.map((c) => c.label).join(" | ")}
                                  className="mt-0.5 inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800 dark:text-amber-300"
                                >
                                  <AlertTriangle className="h-2.5 w-2.5" />
                                  {sod.length} SoD
                                </span>
                              ) : null}
                            </button>
                          </th>
                        );
                      })}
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
                                const roleConflicts = rolesSodMap.get(role.id) ?? [];
                                const cellConflict =
                                  level === "R/W"
                                    ? roleConflicts.find((c) => c.modules.includes(mod.id))
                                    : undefined;
                                return (
                                  <td
                                    key={`${role.id}-${mod.id}`}
                                    className={cn(
                                      "px-2 py-1.5 text-center font-mono text-[11px]",
                                      cellConflict && "bg-amber-500/10",
                                    )}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => handleCycleMatrixCell(role, mod.id, mod.name)}
                                      title={
                                        cellConflict
                                          ? `SoD Conflict: ${cellConflict.label} — click to cycle permission`
                                          : `Click to cycle ${role.name} access for ${mod.name} (None → Read → R/W)`
                                      }
                                      className={cn(
                                        "inline-flex min-w-[54px] items-center justify-center gap-1 rounded px-2 py-1 transition-colors hover:bg-muted",
                                        cellConflict
                                          ? "border border-amber-500/50 font-semibold text-amber-800 dark:text-amber-300"
                                          : level === "R/W"
                                            ? "font-semibold text-emerald-700 dark:text-emerald-400"
                                            : level === "Read"
                                              ? "font-medium text-sky-700 dark:text-sky-400"
                                              : "text-muted-foreground/60",
                                      )}
                                    >
                                      {cellConflict ? <AlertTriangle className="h-3 w-3 shrink-0" /> : null}
                                      <span>{level === "None" ? "—" : level}</span>
                                    </button>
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
                        Total Coverage &amp; Cap
                      </td>
                      {store.roles.map((role) => {
                        const cov = computePropRoleCoverage(role);
                        return (
                          <td key={`tot-${role.id}`} className="px-3 py-2.5 text-center">
                            <div className="font-semibold text-foreground">
                              {cov.readCount}R / {cov.writeCount}W
                            </div>
                            <div className="text-[10px] text-muted-foreground">
                              {formatApprovalLimit(getRoleApprovalLimit(role))}
                            </div>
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
        initialApprovalLimitUsd={editingRole ? getRoleApprovalLimit(editingRole) : undefined}
        onSave={handleSaveRole}
      />

      {/* ───────── EFFECTIVE ACCESS INSPECTOR DIALOG ───────── */}
      <StaffAccessInspectorDialog
        staff={inspectingStaff}
        roles={store.roles}
        tenantEnabledModules={tenant.enabledModules}
        tenantName={tenant.name}
        approvalLimitUsd={
          inspectingStaff ? getRoleApprovalLimit(rolesById.get(inspectingStaff.roleId)) : undefined
        }
        lastSessionRevokedAt={inspectingStaff ? securityEvents[inspectingStaff.id]?.revokedAt : null}
        lastPasswordResetAt={
          inspectingStaff ? securityEvents[inspectingStaff.id]?.passwordResetAt : null
        }
        onClose={() => setInspectingStaff(null)}
        onChangeRole={handleOpenReassign}
        onEditRole={handleOpenEditRole}
        onRevokeSessions={handleRevokeStaffSessions}
        onForcePasswordReset={handleForcePasswordReset}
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

      {/* ───────── SUSPEND STAFF CONFIRMATION ───────── */}
      <AlertDialog
        open={Boolean(pendingSuspendStaff)}
        onOpenChange={(o) => !o && setPendingSuspendStaff(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Suspend {pendingSuspendStaff?.name}&apos;s access?</AlertDialogTitle>
            <AlertDialogDescription>
              Active sessions for {pendingSuspendStaff?.email} ({pendingSuspendStaff?.roleName}) will be immediately revoked until you reactivate their access.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmSuspend}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Suspend Access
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
