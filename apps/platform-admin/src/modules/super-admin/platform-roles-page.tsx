"use client";

/**
 * Platform Roles Page — Multi-tenant RBAC matrix & plain-English role directory.
 *
 * Connects every platform role to its plain-English mission, capabilities,
 * boundaries, permission matrix (with Granted-only filtering), and a 1-click
 * "Preview as role" action so Super Admins can verify each sub-role workspace.
 */

import { useState, useMemo } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  permissionCatalog,
  slugifyRole,
  useRoles,
  type RoleMutation,
  type StoredRole,
} from "@/lib/platform/role-store";
import { users as platformUsers } from "@/lib/platform/mock-data";
import { resolveRoleProfileForStoredRole } from "@/lib/platform/role-workspace";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  ShieldCheck,
  Plus,
  Edit2,
  Copy,
  CheckCircle2,
  Lock,
  Search,
  ArrowUpRight,
  Eye,
  ShieldAlert,
  Minus,
} from "lucide-react";

export function PlatformRolesPage() {
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 400 }), []);
  const { navigate, user, setUser } = usePlatform();
  const roles = useRoles("platform");
  const platformPermissions = useMemo(() => permissionCatalog("platform"), []);
  const [selectedRole, setSelectedRole] = useState<string | null>(null);
  const [cloneTarget, setCloneTarget] = useState<StoredRole | null>(null);
  const [roleSearch, setRoleSearch] = useState("");
  const [matrixFilter, setMatrixFilter] = useState<"granted" | "all">("granted");

  const filteredRoles = useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    if (!q) return roles;
    return roles.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q),
    );
  }, [roles, roleSearch]);

  const role = useMemo(
    () => roles.find((r) => r.id === selectedRole) ?? filteredRoles[0] ?? roles[0],
    [roles, filteredRoles, selectedRole],
  );

  const roleProfile = useMemo(
    () => (role ? resolveRoleProfileForStoredRole(role.id) : null),
    [role],
  );

  const previewPersona = useMemo(() => {
    if (!roleProfile) return null;
    return (
      platformUsers.find(
        (u) =>
          u.application === "super-admin" &&
          u.roles.includes(roleProfile.id) &&
          u.id !== user.id,
      ) ?? null
    );
  }, [roleProfile, user.id]);

  const permissionRows = useMemo(() => {
    if (!role) return [];
    return platformPermissions.map((perm) => {
      const granted = role.permissions.some(
        (p) =>
          p === "*" ||
          p === perm.id ||
          (p.endsWith(".*") && perm.id.startsWith(p.replace(".*", ""))),
      );
      return { ...perm, granted };
    });
  }, [role, platformPermissions]);

  const grantedPermissionCount = useMemo(
    () => permissionRows.filter((p) => p.granted).length,
    [permissionRows],
  );

  const displayedPermissions = useMemo(
    () =>
      matrixFilter === "granted"
        ? permissionRows.filter((p) => p.granted)
        : permissionRows,
    [permissionRows, matrixFilter],
  );

  const handlePreviewRole = () => {
    if (!previewPersona || !roleProfile) return;
    setUser(previewPersona);
    navigate("super-overview");
    toast({
      title: `Viewing as ${roleProfile.title}`,
      description: `Switched perspective to ${previewPersona.name}. Use the topbar Role Switcher to return to Super Admin.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Platform Roles"
        description="Understand what each platform sub-role owns, inspect granted permissions, and test their workspace."
        icon={ShieldCheck}
        actions={
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("platform-prop-firm-roles")}
            >
              Prop Firm Roles
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("role-management")}>
              Role Editor
            </Button>
            <Button
              size="sm"
              onClick={() => navigate("create-role", { scope: "platform" })}
            >
              <Plus className="me-1.5 h-4 w-4" /> Create Role
            </Button>
          </>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading roles…"
        >
          {!role ? (
            <p className="text-sm text-muted-foreground">No platform roles configured yet.</p>
          ) : (
            <div className="grid gap-4 lg:grid-cols-3">
              {/* Role directory list */}
              <Card className="self-start">
                <CardHeader className="space-y-2.5 pb-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-foreground">Platform Roles</h2>
                    <Badge variant="secondary" className="text-[11px] tabular-nums">
                      {filteredRoles.length}
                    </Badge>
                  </div>
                  <div className="relative">
                    <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      value={roleSearch}
                      onChange={(e) => setRoleSearch(e.target.value)}
                      placeholder="Filter roles…"
                      className="h-8 ps-8 text-xs"
                    />
                  </div>
                </CardHeader>
                <CardContent className="p-2 pt-0">
                  <div className="space-y-1">
                    {filteredRoles.map((r) => {
                      const profile = resolveRoleProfileForStoredRole(r.id);
                      const isSelected = role.id === r.id;
                      return (
                        <button
                          type="button"
                          key={r.id}
                          onClick={() => setSelectedRole(r.id)}
                          className={cn(
                            "flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-start transition-colors",
                            isSelected
                              ? "border border-primary/25 bg-primary/10"
                              : "border border-transparent hover:bg-muted/50",
                          )}
                        >
                          <div
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-xs font-bold text-white"
                            style={{ background: r.color }}
                          >
                            {r.name.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-foreground">
                              {r.name}
                            </p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              {profile ? profile.badgeLabel : "Custom role"} ·{" "}
                              <span className="tabular-nums">{r.assignedUsers}</span> staff
                            </p>
                          </div>
                          {r.builtIn ? (
                            <Lock
                              className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                              aria-label="Built-in, immutable"
                            />
                          ) : null}
                        </button>
                      );
                    })}
                    {filteredRoles.length === 0 && (
                      <p className="py-6 text-center text-xs text-muted-foreground">
                        No roles match &ldquo;{roleSearch}&rdquo;.
                      </p>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Role detail & capabilities */}
              <div className="space-y-4 lg:col-span-2">
                <Card>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white"
                          style={{ background: role.color }}
                        >
                          {role.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-lg font-semibold text-foreground">{role.name}</h2>
                            {roleProfile ? (
                              <Badge variant="outline" className="text-[11px]">
                                {roleProfile.accessLevel}
                              </Badge>
                            ) : null}
                          </div>
                          <p className="mt-0.5 text-sm text-muted-foreground">
                            {roleProfile ? roleProfile.mission : role.description}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {previewPersona ? (
                          <Button size="sm" variant="outline" onClick={handlePreviewRole}>
                            <Eye className="me-1.5 h-3.5 w-3.5" />
                            Preview as {roleProfile?.shortTitle}
                          </Button>
                        ) : null}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => navigate("manage-permissions", { role: role.id })}
                        >
                          <Edit2 className="me-1.5 h-3.5 w-3.5" /> Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={role.builtIn}
                          title={
                            role.builtIn
                              ? "Built-in role — immutable by policy"
                              : "Create an unassigned copy (requires peer approval)"
                          }
                          onClick={() => setCloneTarget(role)}
                        >
                          <Copy className="me-1.5 h-3.5 w-3.5" /> Duplicate
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    {/* Hairline-divided role summary strip */}
                    <div className="grid grid-cols-3 divide-x rounded-md border">
                      <button
                        type="button"
                        onClick={() => navigate("platform-staff")}
                        className="group px-4 py-3 text-start transition-colors hover:bg-muted/40"
                      >
                        <p className="flex items-center justify-between text-xs text-muted-foreground">
                          <span>Assigned Staff</span>
                          <ArrowUpRight className="h-3.5 w-3.5 opacity-60 group-hover:opacity-100" />
                        </p>
                        <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                          {role.assignedUsers}
                        </p>
                      </button>
                      <div className="px-4 py-3">
                        <p className="text-xs text-muted-foreground">Granted Permissions</p>
                        <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                          {grantedPermissionCount}
                          <span className="ms-1 text-xs font-normal text-muted-foreground">
                            of {platformPermissions.length}
                          </span>
                        </p>
                      </div>
                      <div className="px-4 py-3">
                        <p className="text-xs text-muted-foreground">Role Type</p>
                        <div className="mt-1.5">
                          <StatusBadge tone={role.builtIn ? "muted" : "success"}>
                            {role.builtIn ? "Built-in (locked)" : "Custom (editable)"}
                          </StatusBadge>
                        </div>
                      </div>
                    </div>

                    {/* Plain-English Role Responsibilities & Guardrails (replaces broken Tenant Access list) */}
                    {roleProfile ? (
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="rounded-md border bg-muted/20 p-3.5">
                          <h3 className="text-xs font-semibold text-foreground">
                            What this role can do
                          </h3>
                          <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
                            {roleProfile.canDo.map((line) => (
                              <li key={line} className="flex items-start gap-2">
                                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                <span>{line}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                        <div className="rounded-md border bg-muted/20 p-3.5">
                          <h3 className="text-xs font-semibold text-foreground">
                            Boundaries &amp; Guardrails
                          </h3>
                          <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
                            {roleProfile.boundaries.map((line) => (
                              <li key={line} className="flex items-start gap-2">
                                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                                <span>{line}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-md border bg-muted/20 p-3.5 text-xs text-muted-foreground">
                        <p className="font-medium text-foreground">Custom Platform Role</p>
                        <p className="mt-1">
                          {role.description || "This custom role grants only the explicit permissions checked below."}
                        </p>
                      </div>
                    )}

                    <Separator />

                    {/* Permissions matrix with Granted-only / All toggle */}
                    <div>
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-foreground">Permission Matrix</h3>
                          <p className="text-xs text-muted-foreground">
                            Exact platform capabilities authorized for operators holding this role.
                          </p>
                        </div>
                        <div className="flex items-center gap-1 rounded-md border bg-muted/40 p-0.5 text-xs">
                          <button
                            type="button"
                            onClick={() => setMatrixFilter("granted")}
                            className={cn(
                              "rounded px-2.5 py-1 transition-colors tabular-nums",
                              matrixFilter === "granted"
                                ? "bg-background font-medium text-foreground shadow-xs"
                                : "text-muted-foreground hover:text-foreground",
                            )}
                          >
                            Granted ({grantedPermissionCount})
                          </button>
                          <button
                            type="button"
                            onClick={() => setMatrixFilter("all")}
                            className={cn(
                              "rounded px-2.5 py-1 transition-colors tabular-nums",
                              matrixFilter === "all"
                                ? "bg-background font-medium text-foreground shadow-xs"
                                : "text-muted-foreground hover:text-foreground",
                            )}
                          >
                            All ({platformPermissions.length})
                          </button>
                        </div>
                      </div>

                      {displayedPermissions.length === 0 ? (
                        <p className="rounded-md border border-dashed py-6 text-center text-xs text-muted-foreground">
                          No platform permissions granted to this role yet.
                        </p>
                      ) : (
                        <div className="divide-y rounded-md border">
                          {displayedPermissions.map((perm) => (
                            <div
                              key={perm.id}
                              className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                            >
                              <span className="flex items-center gap-2.5 min-w-0">
                                {perm.granted ? (
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                ) : (
                                  <Minus className="h-3.5 w-3.5 shrink-0 text-muted-foreground/40" />
                                )}
                                <span
                                  className={cn(
                                    "truncate",
                                    perm.granted
                                      ? "font-medium text-foreground"
                                      : "text-muted-foreground",
                                  )}
                                >
                                  {perm.label}
                                </span>
                              </span>
                              <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                                {perm.id}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>
          )}
        </PageAsyncBoundary>
      </PageContent>

      {/* Duplicate → maker-checker clone */}
      {cloneTarget ? (
        <SensitiveActionDialog
          open
          onOpenChange={(open) => {
            if (!open) setCloneTarget(null);
          }}
          actionKey="role.clone"
          title={`Duplicate role "${cloneTarget.name}"`}
          consequence={`Creates an unassigned copy granting the same ${cloneTarget.permissions.length} permissions.`}
          blastRadius={[
            "Copy starts with 0 assigned operators",
            `Same ${cloneTarget.permissions.length} permissions as "${cloneTarget.name}"`,
            "The copy is editable — it is not protected like the original",
            "Two-operator approval required — the request expires in 10 minutes",
          ]}
          detail={`RBAC change · clone of ${cloneTarget.id}`}
          twoOperator
          approvalPayload={
            {
              kind: "clone",
              sourceName: cloneTarget.name,
              role: {
                ...cloneTarget,
                id: slugifyRole(`${cloneTarget.name} copy`),
                name: `${cloneTarget.name} (Copy)`,
                assignedUsers: 0,
                builtIn: false,
                createdAt: Date.now(),
                updatedAt: Date.now(),
                versions: [],
              },
            } satisfies RoleMutation
          }
          onExecute={() => undefined}
          onApprovalInitiated={() =>
            toast({
              title: "Role duplication submitted",
              description: "Another operator must approve within 10 minutes in Approval Center.",
            })
          }
        />
      ) : null}
    </Page>
  );
}
