"use client";

/**
 * Create Role (gap S-04) — Scope-aware role editor for both platform and app
 * roles backed by the expanded permission catalog and maker-checker approval.
 */

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageContent } from "@/components/platform/page";
import { PermissionPicker } from "@/components/platform/permission-picker";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  permissionCatalog,
  slugifyRole,
  useRoles,
  type RoleMutation,
  type RoleScope,
  type StoredRole,
} from "@/lib/platform/role-store";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { toast } from "@/hooks/use-toast";
import type { ApplicationId } from "@/lib/platform/types";
import {
  ArrowLeft,
  Plus,
  ShieldCheck,
  Lock,
  Sparkles,
  Layers,
  KeyRound,
  Shield,
} from "lucide-react";

/** Stored swatch palette assigned deterministically from the role slug. */
const ROLE_COLORS = [
  "#4a7c59",
  "#705c30",
  "#6b6358",
  "#b83230",
  "#0f766e",
  "#0369a1",
  "#7c3aed",
  "#b45309",
];

export function CreateRolePage() {
  const { navigate, router, user } = usePlatform();
  const initialScope: RoleScope = router.params.scope === "platform" ? "platform" : "app";
  const [scope, setScope] = useState<RoleScope>(initialScope);
  const catalog = useMemo(() => permissionCatalog(scope), [scope]);
  const existingRoles = useRoles();

  const isReadOnly = getRoleWorkspaceProfile(user).accessLevel === "Read-only review";

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [application, setApplication] = useState<ApplicationId>("prop-admin");
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [dialogOpen, setDialogOpen] = useState(false);

  const handleScopeChange = (nextScope: RoleScope) => {
    if (nextScope === scope) return;
    setScope(nextScope);
    // Clear selected permissions when changing scope to prevent invalid cross-scope grants.
    setSelected(new Set());
  };

  const slug = slugifyRole(name);
  const nameOk = name.trim().length >= 3;
  const duplicate = existingRoles.some((r) => r.id === slug);
  const descOk = description.trim().length >= 5;
  const permsOk = selected.size > 0;
  const formOk = !isReadOnly && nameOk && !duplicate && descOk && permsOk;

  const color =
    ROLE_COLORS[[...slug].reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % ROLE_COLORS.length];

  const candidate: StoredRole = {
    id: slug,
    name: name.trim(),
    description: description.trim(),
    permissions: [...selected].sort(),
    application: scope === "platform" ? "super-admin" : application,
    color,
    scope,
    assignedUsers: 0,
    builtIn: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    versions: [],
  };

  const mutation: RoleMutation = { kind: "create", role: candidate };

  const toggle = (permissionId: string, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(permissionId);
      else next.delete(permissionId);
      return next;
    });
  };

  const problems = [
    isReadOnly ? "Read-only reviewers cannot create new roles" : null,
    !nameOk ? "Name needs at least 3 characters" : null,
    duplicate ? `A role with id "${slug}" already exists` : null,
    !descOk ? "Description needs at least 5 characters" : null,
    !permsOk ? "Select at least one permission" : null,
  ].filter(Boolean);

  const backTarget = scope === "platform" ? "platform-roles" : "role-management";

  return (
    <Page>
      <PageContent className="space-y-5">
        <Button
          variant="ghost"
          size="sm"
          className="w-fit px-2"
          onClick={() => navigate(backTarget)}
        >
          <ArrowLeft className="me-1.5 h-4 w-4 rtl:rotate-180" /> Back to roles
        </Button>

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
                {scope === "platform" ? "Platform scope" : "Application scope"} · Two-operator approval required
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Create Role
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {scope === "platform"
                  ? "Author a new platform-matrix role — permissions apply across the console after peer approval."
                  : "Author a new application role — permissions apply inside its target realm after peer approval."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("role-management")}
            >
              Role Catalog
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> Ask Copilot
            </Button>
          </div>
        </header>

        {/* 4-Column KPI Strip */}
        <section
          aria-label="New role metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Role Scope</span>
              <Shield className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight capitalize text-foreground">
              {scope}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {scope === "platform" ? "Super-admin realm" : application}
            </p>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Selected Permissions</span>
              <KeyRound className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {selected.size}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              {catalog.length > 0 ? Math.round((selected.size / catalog.length) * 100) : 0}% of catalog
            </p>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Catalog Size</span>
              <Layers className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {catalog.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Grantable permissions in {scope}
            </p>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Existing Roles</span>
              <ShieldCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {existingRoles.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Unique slug check enforced
            </p>
          </div>
        </section>

        <div className="grid gap-4 lg:grid-cols-3">
          {/* Role details */}
          <Card className="self-start">
            <CardHeader className="pb-2">
              <h2 className="text-base font-semibold">Role details</h2>
            </CardHeader>
            <CardContent className="space-y-3.5">
              <div className="space-y-1.5">
                <Label className="text-xs">Scope</Label>
                <Tabs
                  value={scope}
                  onValueChange={(v) => handleScopeChange(v as RoleScope)}
                >
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="platform" disabled={isReadOnly}>
                      Platform
                    </TabsTrigger>
                    <TabsTrigger value="app" disabled={isReadOnly}>
                      App
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="role-name" className="text-xs">
                  Name (required)
                </Label>
                <Input
                  id="role-name"
                  value={name}
                  disabled={isReadOnly}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Compliance Analyst"
                  maxLength={48}
                />
                {name.trim().length > 0 && (
                  <p className="text-[11px] text-muted-foreground">
                    Role id: <code className="font-mono">{slug}</code>
                    {duplicate ? (
                      <span className="text-destructive"> · already taken</span>
                    ) : null}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="role-desc" className="text-xs">
                  Description (required)
                </Label>
                <Textarea
                  id="role-desc"
                  value={description}
                  disabled={isReadOnly}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What is this role for? Shown to approvers and in the RBAC matrix."
                  rows={3}
                  maxLength={200}
                />
              </div>
              {scope === "app" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="role-app" className="text-xs">
                    Application
                  </Label>
                  <Select
                    value={application}
                    disabled={isReadOnly}
                    onValueChange={(v) => setApplication(v as ApplicationId)}
                  >
                    <SelectTrigger id="role-app">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="super-admin">Super Admin</SelectItem>
                      <SelectItem value="prop-admin">Prop Admin</SelectItem>
                      <SelectItem value="trader">Trader</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <p className="rounded-md border bg-muted/40 px-2.5 py-2 text-xs text-muted-foreground">
                  Platform roles run in the super-admin realm — no application choice needed.
                </p>
              )}
              <div className="flex items-center gap-2 rounded-md border px-2.5 py-2 text-xs">
                <span
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[10px] font-bold text-white"
                  style={{ background: color }}
                >
                  {(name.trim().slice(0, 2) || "??").toUpperCase()}
                </span>
                <span className="text-muted-foreground">
                  Preview · starts with 0 assigned users
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Permission picker */}
          <div className="space-y-4 lg:col-span-2">
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold">Permissions</h2>
                  <Badge variant="secondary" className="text-[10px] tabular-nums">
                    {selected.size} of {catalog.length} selected
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  The exact set this role grants — approvers see this count and the diff on every change.
                </p>
              </CardHeader>
              <CardContent>
                <PermissionPicker
                  catalog={catalog}
                  selected={selected}
                  onToggle={toggle}
                  disabled={isReadOnly}
                />
              </CardContent>
            </Card>

            {/* Save via maker-checker */}
            <Card>
              <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-xs text-muted-foreground">
                  {formOk ? (
                    <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Ready — &ldquo;{candidate.name}&rdquo; will grant{" "}
                      {candidate.permissions.length}{" "}
                      {candidate.permissions.length === 1 ? "permission" : "permissions"}.
                    </span>
                  ) : (
                    <ul className="space-y-0.5">
                      {problems.map((p) => (
                        <li key={p} className="flex items-center gap-1.5">
                          <Lock className="h-3 w-3" /> {p}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => navigate(backTarget)}>
                    Cancel
                  </Button>
                  <Button disabled={!formOk} onClick={() => setDialogOpen(true)}>
                    <Plus className="me-1 h-4 w-4" /> Save role
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </PageContent>

      {/* Maker-checker (S-09): consequences, 2FA, staged request */}
      <SensitiveActionDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        actionKey="role.create"
        title={`Create role "${candidate.name}"`}
        consequence={`New ${scope} role granting ${candidate.permissions.length} permissions.`}
        blastRadius={[
          `${candidate.permissions.length} permissions become grantable to every operator assigned this role`,
          scope === "platform"
            ? "Appears in the platform RBAC matrix immediately after approval"
            : `Scoped to the ${application} application`,
          "Two-operator approval required — the request expires in 10 minutes",
        ]}
        detail={`RBAC change · id ${candidate.id}`}
        twoOperator
        approvalPayload={mutation}
        onExecute={() => undefined}
        onApprovalInitiated={() =>
          toast({
            title: "Role creation pending approval",
            description:
              "A peer Super Admin must approve within 10 minutes in the Approval Center.",
          })
        }
      />
    </Page>
  );
}
