"use client";

import { useState, useMemo, useSyncExternalStore } from "react";
import {
  getTeamRolesStoreSnapshot,
  subscribeTeamRolesStore,
  inviteStaffMember,
  updateStaffMemberRole,
  updateStaffMemberStatus,
  createCustomRole,
  updateCustomRole,
  deleteCustomRole,
  PROP_MODULE_RESOURCES,
  type StaffMember,
  type CustomRole,
  type ModuleResourcePermission,
  type StaffMemberStatus,
} from "@/lib/team-roles-store";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/hooks/use-toast";
import {
  Users,
  Shield,
  UserPlus,
  Plus,
  Search,
  MoreHorizontal,
  Mail,
  ShieldAlert,
  CheckCircle2,
  Lock,
  Unlock,
  Settings,
  Trash2,
  Edit3,
  Key,
} from "lucide-react";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const statusTone: Record<StaffMemberStatus, "success" | "muted" | "danger" | "warning"> = {
  active: "success",
  invited: "warning",
  suspended: "danger",
  offboarded: "muted",
};

export function TeamRolesPage() {
  const store = useSyncExternalStore(
    subscribeTeamRolesStore,
    getTeamRolesStoreSnapshot,
    getTeamRolesStoreSnapshot,
  );

  const [activeTab, setActiveTab] = useState<"staff" | "roles">("staff");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");

  // Invite staff dialog state
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRoleId, setInviteRoleId] = useState(store.roles[0]?.id ?? "");
  const [inviteTenantAccess, setInviteTenantAccess] = useState("Alpha Capital Full Desk");

  // Role create/edit dialog state
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [roleName, setRoleName] = useState("");
  const [roleDescription, setRoleDescription] = useState("");
  const [roleType, setRoleType] = useState<CustomRole["roleType"]>("sub-admin");
  const [roleColor, setRoleColor] = useState("#0284c7");
  const [rolePermissions, setRolePermissions] = useState<ModuleResourcePermission[]>(
    PROP_MODULE_RESOURCES.map((m) => ({
      moduleId: m.id,
      moduleName: m.name,
      canRead: true,
      canWrite: true,
    })),
  );

  // Edit staff role dialog
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [newStaffRoleId, setNewStaffRoleId] = useState("");

  const filteredStaff = useMemo(() => {
    return store.staff.filter((s) => {
      const matchesSearch =
        !search ||
        s.name.toLowerCase().includes(search.toLowerCase()) ||
        s.email.toLowerCase().includes(search.toLowerCase()) ||
        s.roleName.toLowerCase().includes(search.toLowerCase());
      const matchesRole = roleFilter === "all" || s.roleId === roleFilter;
      return matchesSearch && matchesRole;
    });
  }, [store.staff, search, roleFilter]);

  const stats = useMemo(() => {
    const total = store.staff.length;
    const active = store.staff.filter((s) => s.status === "active").length;
    const invited = store.staff.filter((s) => s.status === "invited").length;
    const rolesCount = store.roles.length;
    return { total, active, invited, rolesCount };
  }, [store.staff, store.roles]);

  const handleOpenInvite = () => {
    setInviteName("");
    setInviteEmail("");
    setInviteRoleId(store.roles[0]?.id ?? "");
    setInviteTenantAccess("Alpha Capital Full Desk");
    setInviteOpen(true);
  };

  const handleSendInvite = () => {
    if (!inviteName.trim() || !EMAIL_RE.test(inviteEmail.trim())) {
      toast({
        title: "Invalid invitation details",
        description: "Please enter a valid staff name and corporate email address.",
        variant: "destructive",
      });
      return;
    }
    inviteStaffMember({
      name: inviteName,
      email: inviteEmail,
      roleId: inviteRoleId,
      tenantAccess: inviteTenantAccess,
    });
    setInviteOpen(false);
    toast({
      title: "Invitation sent successfully",
      description: `Staff invite dispatched to ${inviteEmail} with 2FA requirement.`,
    });
  };

  const handleOpenCreateRole = () => {
    setEditingRoleId(null);
    setRoleName("");
    setRoleDescription("");
    setRoleType("sub-admin");
    setRoleColor("#0284c7");
    setRolePermissions(
      PROP_MODULE_RESOURCES.map((m) => ({
        moduleId: m.id,
        moduleName: m.name,
        canRead: true,
        canWrite: true,
      })),
    );
    setRoleModalOpen(true);
  };

  const handleOpenEditRole = (role: CustomRole) => {
    setEditingRoleId(role.id);
    setRoleName(role.name);
    setRoleDescription(role.description);
    setRoleType(role.roleType);
    setRoleColor(role.color);
    setRolePermissions(structuredClone(role.permissions));
    setRoleModalOpen(true);
  };

  const handleSaveRole = () => {
    if (!roleName.trim()) {
      toast({
        title: "Role name required",
        description: "Please enter a clear title for this custom role.",
        variant: "destructive",
      });
      return;
    }
    if (editingRoleId) {
      updateCustomRole(editingRoleId, {
        name: roleName,
        description: roleDescription,
        roleType,
        color: roleColor,
        permissions: rolePermissions,
      });
      toast({
        title: "Role updated",
        description: `Permissions and access scope saved for "${roleName}".`,
      });
    } else {
      createCustomRole({
        name: roleName,
        description: roleDescription,
        roleType,
        color: roleColor,
        permissions: rolePermissions,
      });
      toast({
        title: "Custom role created",
        description: `New role "${roleName}" is now available for staff assignment.`,
      });
    }
    setRoleModalOpen(false);
  };

  const handleDeleteRole = (roleId: string) => {
    const res = deleteCustomRole(roleId);
    if (!res.success) {
      toast({
        title: "Deletion blocked",
        description: res.error,
        variant: "destructive",
      });
    } else {
      toast({
        title: "Role removed",
        description: "Custom role has been deleted successfully.",
      });
    }
  };

  const handleTogglePermission = (moduleId: string, field: "canRead" | "canWrite") => {
    setRolePermissions((prev) =>
      prev.map((p) => {
        if (p.moduleId !== moduleId) return p;
        const nextVal = !p[field];
        // If turning off read, turn off write as well
        if (field === "canRead" && !nextVal) {
          return { ...p, canRead: false, canWrite: false };
        }
        // If turning on write, ensure read is on
        if (field === "canWrite" && nextVal) {
          return { ...p, canRead: true, canWrite: true };
        }
        return { ...p, [field]: nextVal };
      }),
    );
  };

  const handleOpenChangeRole = (staff: StaffMember) => {
    setEditingStaff(staff);
    setNewStaffRoleId(staff.roleId);
  };

  const handleSaveStaffRole = () => {
    if (!editingStaff) return;
    updateStaffMemberRole(editingStaff.id, newStaffRoleId);
    setEditingStaff(null);
    toast({
      title: "Staff role updated",
      description: `${editingStaff.name}'s permissions have been updated.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Team & Access Management"
        description="Manage firm operators, sub-admin hierarchies, and granular resource read/write permissions."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={handleOpenCreateRole} className="gap-1.5">
              <Shield className="h-4 w-4 text-primary" />
              <span>Create Custom Role</span>
            </Button>
            <Button type="button" size="sm" onClick={handleOpenInvite} className="gap-1.5">
              <UserPlus className="h-4 w-4" />
              <span>Invite Staff Member</span>
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-6">
        {/* Metric Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            title="Total Staff"
            value={String(stats.total)}
            subtitle="Active & invited operators"
            icon={Users}
            accentColor="emerald"
          />
          <MetricCard
            title="Active Operators"
            value={String(stats.active)}
            subtitle="Secure 2FA sessions active"
            icon={CheckCircle2}
            accentColor="blue"
          />
          <MetricCard
            title="Pending Invites"
            value={String(stats.invited)}
            subtitle="Awaiting onboarding"
            icon={Mail}
            accentColor="amber"
          />
          <MetricCard
            title="Defined Roles"
            value={String(stats.rolesCount)}
            subtitle="Granular RBAC profiles"
            icon={Shield}
            accentColor="purple"
          />
        </div>

        {/* Tabs & View Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant={activeTab === "staff" ? "default" : "outline"}
              size="sm"
              onClick={() => setActiveTab("staff")}
              className="gap-1.5"
            >
              <Users className="h-3.5 w-3.5" />
              <span>Staff Members ({store.staff.length})</span>
            </Button>
            <Button
              type="button"
              variant={activeTab === "roles" ? "default" : "outline"}
              size="sm"
              onClick={() => setActiveTab("roles")}
              className="gap-1.5"
            >
              <Shield className="h-3.5 w-3.5" />
              <span>Roles & Granular Resource Access ({store.roles.length})</span>
            </Button>
          </div>

          {activeTab === "staff" ? (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Search staff..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-8 w-[220px] pl-8 text-xs"
                />
              </div>
              <Select value={roleFilter} onValueChange={setRoleFilter}>
                <SelectTrigger className="h-8 w-[150px] text-xs">
                  <SelectValue placeholder="All Roles" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">All Roles</SelectItem>
                  {store.roles.map((r) => (
                    <SelectItem key={r.id} value={r.id} className="text-xs">
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
        </div>

        {/* Tab 1: Staff Roster */}
        {activeTab === "staff" ? (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">Prop Firm Staff Roster</CardTitle>
              <CardDescription className="text-xs">
                Staff members have explicit role assignments and scoped resource access across trading desks, risk engines, and payout approvals.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th className="pb-3 font-semibold">Staff Member</th>
                      <th className="pb-3 font-semibold">Assigned Role</th>
                      <th className="pb-3 font-semibold">Tenant Access Scope</th>
                      <th className="pb-3 font-semibold">Status</th>
                      <th className="pb-3 font-semibold">Last Active</th>
                      <th className="pb-3 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {filteredStaff.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-muted-foreground">
                          No staff members found matching your filters.
                        </td>
                      </tr>
                    ) : (
                      filteredStaff.map((member) => {
                        const roleObj = store.roles.find((r) => r.id === member.roleId);
                        return (
                          <tr key={member.id} className="group transition hover:bg-muted/40">
                            <td className="py-3">
                              <div className="flex items-center gap-2.5">
                                <div
                                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white shadow-xs"
                                  style={{ backgroundColor: roleObj?.color ?? "#0f766e" }}
                                >
                                  {member.initials}
                                </div>
                                <div className="min-w-0">
                                  <div className="font-semibold text-foreground">{member.name}</div>
                                  <div className="text-[11px] text-muted-foreground">{member.email}</div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3">
                              <Badge
                                variant="outline"
                                className="font-medium"
                                style={{
                                  borderColor: roleObj?.color ? `${roleObj.color}66` : undefined,
                                  color: roleObj?.color,
                                }}
                              >
                                {member.roleName}
                              </Badge>
                            </td>
                            <td className="py-3 text-muted-foreground font-mono text-[11px]">
                              {member.tenantAccess}
                            </td>
                            <td className="py-3">
                              <StatusBadge
                                tone={statusTone[member.status]}
                                label={member.status.charAt(0).toUpperCase() + member.status.slice(1)}
                              />
                            </td>
                            <td className="py-3 text-muted-foreground tabular-nums">
                              {new Date(member.lastActiveAt).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </td>
                            <td className="py-3 text-right">
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button type="button" variant="ghost" size="sm" className="h-7 w-7 p-0">
                                    <MoreHorizontal className="h-4 w-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-48 text-xs">
                                  <DropdownMenuItem onClick={() => handleOpenChangeRole(member)}>
                                    <Edit3 className="mr-2 h-3.5 w-3.5" />
                                    <span>Change Role...</span>
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  {member.status === "active" ? (
                                    <DropdownMenuItem
                                      onClick={() => {
                                        updateStaffMemberStatus(member.id, "suspended");
                                        toast({ title: "Staff suspended", description: `${member.name} access revoked.` });
                                      }}
                                      className="text-destructive focus:text-destructive"
                                    >
                                      <Lock className="mr-2 h-3.5 w-3.5" />
                                      <span>Suspend Access</span>
                                    </DropdownMenuItem>
                                  ) : member.status === "suspended" ? (
                                    <DropdownMenuItem
                                      onClick={() => {
                                        updateStaffMemberStatus(member.id, "active");
                                        toast({ title: "Staff reinstated", description: `${member.name} access restored.` });
                                      }}
                                      className="text-emerald-600"
                                    >
                                      <Unlock className="mr-2 h-3.5 w-3.5" />
                                      <span>Reactivate Access</span>
                                    </DropdownMenuItem>
                                  ) : member.status === "invited" ? (
                                    <DropdownMenuItem
                                      onClick={() => {
                                        toast({ title: "Invite re-sent", description: `Activation email dispatched to ${member.email}.` });
                                      }}
                                    >
                                      <Mail className="mr-2 h-3.5 w-3.5" />
                                      <span>Resend Invite Email</span>
                                    </DropdownMenuItem>
                                  ) : null}
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    onClick={() => {
                                      updateStaffMemberStatus(member.id, "offboarded");
                                      toast({ title: "Staff offboarded", description: `${member.name} account terminated.` });
                                    }}
                                    className="text-destructive focus:text-destructive"
                                  >
                                    <Trash2 className="mr-2 h-3.5 w-3.5" />
                                    <span>Offboard & Terminate</span>
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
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
        ) : (
          /* Tab 2: Roles & Granular Resource Access Matrix */
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-foreground">Role Permission Matrix</h2>
                <p className="text-xs text-muted-foreground">
                  Define sub-admin and operator roles with explicit read vs. write (configure/approve) permissions across all 12 platform modules.
                </p>
              </div>
              <Button type="button" size="sm" onClick={handleOpenCreateRole} className="gap-1.5">
                <Plus className="h-4 w-4" />
                <span>New Custom Role</span>
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {store.roles.map((role) => {
                const readCount = role.permissions.filter((p) => p.canRead).length;
                const writeCount = role.permissions.filter((p) => p.canWrite).length;
                return (
                  <Card key={role.id} className="relative flex flex-col justify-between overflow-hidden border-border/80">
                    <div
                      className="absolute left-0 top-0 h-full w-1.5"
                      style={{ backgroundColor: role.color }}
                    />
                    <CardHeader className="pb-3 pl-5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <CardTitle className="text-sm font-semibold">{role.name}</CardTitle>
                            <Badge variant="outline" className="text-[10px] capitalize">
                              {role.roleType}
                            </Badge>
                            {role.isSystem ? (
                              <Badge variant="secondary" className="text-[10px]">System</Badge>
                            ) : null}
                          </div>
                          <CardDescription className="mt-1 text-xs">{role.description}</CardDescription>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={() => handleOpenEditRole(role)}
                          >
                            Edit Permissions
                          </Button>
                          {!role.isSystem ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10"
                              onClick={() => handleDeleteRole(role.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4 pl-5">
                      <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground border-t border-border/60 pt-3">
                        <div>Assigned Staff: <strong className="text-foreground">{role.assignedUsersCount}</strong></div>
                        <div>·</div>
                        <div>Module Read Access: <strong className="text-foreground">{readCount} / {PROP_MODULE_RESOURCES.length}</strong></div>
                        <div>·</div>
                        <div>Module Write Access: <strong className="text-foreground">{writeCount} / {PROP_MODULE_RESOURCES.length}</strong></div>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px]">
                        {role.permissions.map((p) => (
                          <div
                            key={p.moduleId}
                            className={cn(
                              "flex items-center justify-between rounded px-2 py-1",
                              p.canWrite
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium"
                                : p.canRead
                                ? "bg-blue-500/10 text-blue-700 dark:text-blue-300"
                                : "bg-muted/40 text-muted-foreground line-through",
                            )}
                          >
                            <span className="truncate">{p.moduleName.split(" ")[0]}</span>
                            <span className="text-[10px] font-mono font-bold">
                              {p.canWrite ? "R/W" : p.canRead ? "Read" : "None"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        )}
      </PageContent>

      {/* Invite Staff Dialog */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-primary" />
              <span>Invite Staff Member</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Dispatches a secure onboarding link with mandatory 2FA enrollment for the selected role.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2 text-xs">
            <div className="space-y-1.5">
              <Label>Full Name</Label>
              <Input
                placeholder="e.g. David Miller"
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Corporate Email Address</Label>
              <Input
                type="email"
                placeholder="david@alphacapital.io"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Assigned Role</Label>
              <Select value={inviteRoleId} onValueChange={setInviteRoleId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {store.roles.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name} ({r.roleType})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Tenant Access Scope</Label>
              <Input
                value={inviteTenantAccess}
                onChange={(e) => setInviteTenantAccess(e.target.value)}
                placeholder="e.g. Alpha Capital Full Desk"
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

      {/* Create / Edit Role Dialog with Granular Resource Matrix */}
      <Dialog open={roleModalOpen} onOpenChange={setRoleModalOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-primary" />
              <span>{editingRoleId ? "Configure Role & Resource Access" : "Create New Custom Role"}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Define role metadata and configure explicit read vs. write privileges for each platform module and resource.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Role Title</Label>
                <Input
                  placeholder="e.g. Senior Risk Auditor"
                  value={roleName}
                  onChange={(e) => setRoleName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Role Type Hierarchy</Label>
                <Select value={roleType} onValueChange={(v) => setRoleType(v as CustomRole["roleType"])}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="super-admin">Super-Admin (Full Tenant Control)</SelectItem>
                    <SelectItem value="sub-admin">Sub-Admin (Delegated Operations)</SelectItem>
                    <SelectItem value="operator">Operator (Module Execution)</SelectItem>
                    <SelectItem value="viewer">Viewer (Read-Only Audit)</SelectItem>
                  </SelectContent>
                </SelectSelect>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Description</Label>
              <Input
                placeholder="Briefly describe what responsibilities this role holds..."
                value={roleDescription}
                onChange={(e) => setRoleDescription(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Badge Color</Label>
              <div className="flex items-center gap-2">
                {["#0f766e", "#0284c7", "#b91c1c", "#15803d", "#b45309", "#7c3aed", "#db2777"].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setRoleColor(c)}
                    className={cn(
                      "h-6 w-6 rounded-full transition",
                      roleColor === c ? "ring-2 ring-primary ring-offset-2" : "opacity-80 hover:opacity-100",
                    )}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between">
                <Label className="font-semibold text-foreground">Granular Resource & Module Permissions</Label>
                <span className="text-[11px] text-muted-foreground">Read vs. Write / Configure access</span>
              </div>

              <div className="max-h-[320px] divide-y divide-border/60 overflow-y-auto rounded-lg border border-border/80 bg-muted/20 p-2">
                {rolePermissions.map((perm) => (
                  <div key={perm.moduleId} className="flex items-center justify-between gap-4 py-2 px-2 transition hover:bg-muted/50 rounded">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-foreground">{perm.moduleName}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {PROP_MODULE_RESOURCES.find((m) => m.id === perm.moduleId)?.description}
                      </div>
                    </div>
                    <div className="flex items-center gap-5 shrink-0">
                      <label className="flex items-center gap-1.5 cursor-pointer text-xs">
                        <Checkbox
                          checked={perm.canRead}
                          onCheckedChange={() => handleTogglePermission(perm.moduleId, "canRead")}
                        />
                        <span>Read</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer text-xs">
                        <Checkbox
                          checked={perm.canWrite}
                          onCheckedChange={() => handleTogglePermission(perm.moduleId, "canWrite")}
                        />
                        <span>Write / Configure</span>
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => setRoleModalOpen(false)}>
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={handleSaveRole}>
              {editingRoleId ? "Save Role Changes" : "Create Custom Role"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Change Staff Role Dialog */}
      {editingStaff ? (
        <Dialog open={Boolean(editingStaff)} onOpenChange={() => setEditingStaff(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Change Role for {editingStaff.name}</DialogTitle>
              <DialogDescription className="text-xs">
                Select a new RBAC role profile for this staff member.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2 text-xs">
              <div className="space-y-1.5">
                <Label>New Role</Label>
                <Select value={newStaffRoleId} onValueChange={setNewStaffRoleId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {store.roles.map((r) => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.name} ({r.roleType})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setEditingStaff(null)}>
                Cancel
              </Button>
              <Button type="button" size="sm" onClick={handleSaveStaffRole}>
                Update Role Assignment
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </Page>
  );
}

function cn(...classes: Array<string | undefined | false | null>) {
  return classes.filter(Boolean).join(" ");
}
