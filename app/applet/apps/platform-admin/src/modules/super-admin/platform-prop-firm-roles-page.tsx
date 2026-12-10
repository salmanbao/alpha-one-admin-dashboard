"use client";

/**
 * Platform Prop Firm Roles & Access Governance Page.
 * Allows Platform Super Admins to define, create, and manage role templates (Super Admin, Sub-Admin,
 * Risk Manager, Finance Lead, Custom) and granular resource/module read/write permissions for Prop Firm tenants.
 */

import { useState, useMemo } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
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
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  usePlatformPropFirmRoles,
  PLATFORM_PROP_MODULES,
  type PlatformPropFirmRoleTemplate,
  type PropFirmRoleType,
  type ModuleResourcePermission,
} from "@/lib/platform/platform-prop-firm-roles-store";
import { toast } from "@/hooks/use-toast";
import {
  Shield,
  ShieldCheck,
  UserCog,
  Plus,
  MoreHorizontal,
  Lock,
  CheckCircle2,
  AlertCircle,
  Copy,
  Trash2,
  Edit3,
  Building2,
} from "lucide-react";

export function PlatformPropFirmRolesPage() {
  const { navigate } = usePlatform();
  const { roles, createRole, updateRole, deleteRole } = usePlatformPropFirmRoles();

  const [searchQuery, setSearchQuery] = useState("");
  const [roleTypeFilter, setRoleTypeFilter] = useState<string>("all");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<PlatformPropFirmRoleTemplate | null>(null);

  // Form state
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [roleType, setRoleType] = useState<PropFirmRoleType>("sub-admin");
  const [permissions, setPermissions] = useState<ModuleResourcePermission[]>(
    PLATFORM_PROP_MODULES.map((m) => ({ moduleId: m.id, moduleName: m.name, canRead: true, canWrite: true }))
  );

  const filteredRoles = useMemo(() => {
    return roles.filter((r) => {
      const matchesSearch =
        r.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.description.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesType = roleTypeFilter === "all" || r.roleType === roleTypeFilter;
      return matchesSearch && matchesType;
    });
  }, [roles, searchQuery, roleTypeFilter]);

  const metrics = useMemo(() => {
    const totalTemplates = roles.length;
    const systemDefaults = roles.filter((r) => r.isSystem).length;
    const customRoles = roles.filter((r) => !r.isSystem).length;
    const totalAssignments = roles.reduce((acc, r) => acc + r.assignedTenantsCount, 0);
    return { totalTemplates, systemDefaults, customRoles, totalAssignments };
  }, [roles]);

  const handleOpenCreate = () => {
    setEditingRole(null);
    setName("");
    setDescription("");
    setRoleType("sub-admin");
    setPermissions(
      PLATFORM_PROP_MODULES.map((m) => ({ moduleId: m.id, moduleName: m.name, canRead: true, canWrite: true }))
    );
    setDialogOpen(true);
  };

  const handleOpenEdit = (role: PlatformPropFirmRoleTemplate) => {
    setEditingRole(role);
    setName(role.name);
    setDescription(role.description);
    setRoleType(role.roleType);
    setPermissions(JSON.parse(JSON.stringify(role.permissions)));
    setDialogOpen(true);
  };

  const handleToggleRead = (moduleId: string, checked: boolean) => {
    setPermissions((prev) =>
      prev.map((p) => (p.moduleId === moduleId ? { ...p, canRead: checked, canWrite: checked ? p.canWrite : false } : p))
    );
  };

  const handleToggleWrite = (moduleId: string, checked: boolean) => {
    setPermissions((prev) =>
      prev.map((p) => (p.moduleId === moduleId ? { ...p, canWrite: checked, canRead: checked ? true : p.canRead } : p))
    );
  };

  const handleSave = () => {
    if (!name.trim()) {
      toast({ title: "Role Name Required", description: "Please enter a valid role name.", variant: "destructive" });
      return;
    }

    if (editingRole) {
      updateRole(editingRole.id, {
        name: name.trim(),
        description: description.trim(),
        roleType,
        permissions,
      });
      toast({ title: "Role Template Updated", description: `Successfully updated "${name}".` });
    } else {
      const id = "prop-role-" + Math.random().toString(36).substring(2, 8);
      createRole({
        id,
        name: name.trim(),
        description: description.trim(),
        roleType,
        color: roleType === "super-admin" ? "#b83230" : roleType === "risk-manager" ? "#7c3aed" : "#0f766e",
        isSystem: false,
        permissions,
        assignedTenantsCount: 1,
      });
      toast({ title: "Role Template Created", description: `Successfully created prop firm role "${name}".` });
    }
    setDialogOpen(false);
  };

  const handleClone = (role: PlatformPropFirmRoleTemplate) => {
    const id = "prop-role-" + Math.random().toString(36).substring(2, 8);
    createRole({
      id,
      name: `${role.name} (Copy)`,
      description: role.description,
      roleType: role.roleType,
      color: role.color,
      isSystem: false,
      permissions: JSON.parse(JSON.stringify(role.permissions)),
      assignedTenantsCount: 0,
    });
    toast({ title: "Role Cloned", description: `Cloned role template as "${role.name} (Copy)".` });
  };

  const handleDelete = (role: PlatformPropFirmRoleTemplate) => {
    if (role.isSystem) {
      toast({ title: "Cannot Delete System Role", description: "Built-in system default roles are protected.", variant: "destructive" });
      return;
    }
    deleteRole(role.id);
    toast({ title: "Role Deleted", description: `Removed role template "${role.name}".` });
  };

  const columns: Column<PlatformPropFirmRoleTemplate>[] = [
    {
      key: "name",
      header: "Role Template",
      cell: (r) => (
        <div className="flex items-center gap-2">
          <div className="h-3 w-3 rounded-full" style={{ backgroundColor: r.color }} />
          <div>
            <div className="font-semibold">{r.name}</div>
            <div className="text-xs text-muted-foreground">{r.id}</div>
          </div>
        </div>
      ),
      sortValue: (r) => r.name,
    },
    {
      key: "roleType",
      header: "Role Type",
      cell: (r) => (
        <Badge variant={r.roleType === "super-admin" ? "destructive" : r.roleType === "sub-admin" ? "default" : "secondary"}>
          {r.roleType}
        </Badge>
      ),
      sortValue: (r) => r.roleType,
    },
    {
      key: "description",
      header: "Description",
      cell: (r) => <span className="text-xs text-muted-foreground line-clamp-2">{r.description}</span>,
      sortValue: (r) => r.description,
    },
    {
      key: "permissions",
      header: "Module Coverage",
      cell: (r) => {
        const readable = r.permissions.filter((p) => p.canRead).length;
        const writable = r.permissions.filter((p) => p.canWrite).length;
        return (
          <div className="text-xs">
            <span className="font-medium text-emerald-600 dark:text-emerald-400">{readable} Read</span> /{" "}
            <span className="font-medium text-blue-600 dark:text-blue-400">{writable} Write</span>
          </div>
        );
      },
      sortValue: (r) => r.permissions.filter((p) => p.canRead).length,
      numeric: true,
    },
    {
      key: "assignedTenantsCount",
      header: "Assigned Tenants",
      cell: (r) => (
        <div className="flex items-center gap-1 text-xs font-medium">
          <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
          {r.assignedTenantsCount} firms
        </div>
      ),
      sortValue: (r) => r.assignedTenantsCount,
      numeric: true,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (r) => (
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => handleOpenEdit(r)}>
            <Edit3 className="mr-1 h-3.5 w-3.5" /> Edit
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="ghost" className="h-7 w-7 p-0">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => handleClone(r)}>
                <Copy className="mr-2 h-4 w-4" /> Clone Template
              </DropdownMenuItem>
              {!r.isSystem && (
                <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => handleDelete(r)}>
                  <Trash2 className="mr-2 h-4 w-4" /> Delete Template
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Prop Firm Role & Access Governance"
        description="Define and manage global role templates, sub-admin/super-admin privileges, and granular module read/write permissions for Prop Firm tenants."
        icon={ShieldCheck}
        actions={
          <Button onClick={handleOpenCreate} className="gap-2">
            <Plus className="h-4 w-4" /> Create Role Template
          </Button>
        }
      />
      <PageContent className="space-y-6">
        {/* Metric Cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            title="Total Role Templates"
            value={metrics.totalTemplates}
            change="+2 this month"
            trend="up"
            icon={Shield}
          />
          <MetricCard
            title="System Defaults"
            value={metrics.systemDefaults}
            change="Protected baselines"
            trend="neutral"
            icon={Lock}
          />
          <MetricCard
            title="Custom Sub-Admin Roles"
            value={metrics.customRoles}
            change="Tenant-customized"
            trend="up"
            icon={UserCog}
          />
          <MetricCard
            title="Tenant Deployments"
            value={metrics.totalAssignments}
            change="Across active firms"
            trend="up"
            icon={Building2}
          />
        </div>

        {/* Filter & Search Bar */}
        <Card>
          <CardContent className="p-4 flex flex-col md:flex-row gap-4 items-center justify-between">
            <div className="w-full md:w-96">
              <Input
                placeholder="Search role templates by name or description..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2 w-full md:w-auto">
              <Select value={roleTypeFilter} onValueChange={setRoleTypeFilter}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="Filter by type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Role Types</SelectItem>
                  <SelectItem value="super-admin">Super Admin</SelectItem>
                  <SelectItem value="sub-admin">Sub-Admin</SelectItem>
                  <SelectItem value="risk-manager">Risk Manager</SelectItem>
                  <SelectItem value="finance-manager">Finance Manager</SelectItem>
                  <SelectItem value="custom">Custom</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* Data Table */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">Prop Firm Tenant Access Templates</CardTitle>
            <CardDescription>
              Configuring role policies and resource module access enforced across connected prop firm tenants.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable columns={columns} data={filteredRoles} searchable={false} />
          </CardContent>
        </Card>

        {/* Create / Edit Dialog with Granular Matrix */}
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingRole ? `Edit Role Template: ${editingRole.name}` : "Create Prop Firm Role Template"}</DialogTitle>
              <DialogDescription>
                Define role metadata and assign granular Read/Write permissions across all 12 platform modules.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-6 py-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="role-name">Role Template Name</Label>
                  <Input
                    id="role-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Senior Risk & Payout Operator"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="role-type">Role Classification Type</Label>
                  <Select value={roleType} onValueChange={(v) => setRoleType(v as PropFirmRoleType)}>
                    <SelectTrigger id="role-type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="super-admin">Super Admin</SelectItem>
                      <SelectItem value="sub-admin">Sub-Admin</SelectItem>
                      <SelectItem value="risk-manager">Risk Manager</SelectItem>
                      <SelectItem value="finance-manager">Finance Manager</SelectItem>
                      <SelectItem value="support-lead">Support Lead</SelectItem>
                      <SelectItem value="custom">Custom Role</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="role-desc">Description & Purpose</Label>
                <Textarea
                  id="role-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the operational responsibilities and access boundaries of this role..."
                  rows={2}
                />
              </div>

              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Granular Module Resource Permissions</h3>
                  <span className="text-xs text-muted-foreground">12 Core Platform Modules</span>
                </div>
                <div className="border rounded-lg overflow-hidden divide-y">
                  <div className="grid grid-cols-12 bg-muted/50 p-3 text-xs font-semibold text-muted-foreground">
                    <div className="col-span-6">Module & Resource Scope</div>
                    <div className="col-span-3 text-center">Read Access</div>
                    <div className="col-span-3 text-center">Write Access</div>
                  </div>
                  {permissions.map((p) => {
                    const modMeta = PLATFORM_PROP_MODULES.find((m) => m.id === p.moduleId);
                    return (
                      <div key={p.moduleId} className="grid grid-cols-12 p-3 items-center text-xs hover:bg-muted/20">
                        <div className="col-span-6 pr-4">
                          <div className="font-medium text-foreground">{p.moduleName}</div>
                          <div className="text-[11px] text-muted-foreground">{modMeta?.description}</div>
                        </div>
                        <div className="col-span-3 flex justify-center">
                          <Checkbox
                            checked={p.canRead}
                            onCheckedChange={(checked) => handleToggleRead(p.moduleId, !!checked)}
                          />
                        </div>
                        <div className="col-span-3 flex justify-center">
                          <Checkbox
                            checked={p.canWrite}
                            onCheckedChange={(checked) => handleToggleWrite(p.moduleId, !!checked)}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleSave}>
                {editingRole ? "Save Changes" : "Create Role Template"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}
