"use client";

/**
 * Manage Permissions (gap S-04/S-05) — Role permission editor with:
 * - Dot-boundary wildcard expansion so roles using `*` or `platform.*` display
 *   all matching catalog checkboxes as granted/inherited rather than 0 checked.
 * - Unsaved-draft protection: unrelated store updates never overwrite the
 *   operator's active draft; re-sync happens only when switching roles or
 *   clicking Reset.
 * - Clear diff summary for rename, description-only, and permission edits.
 * - Maker-checker two-operator approval via SensitiveActionDialog.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageContent } from "@/components/platform/page";
import { PermissionPicker } from "@/components/platform/permission-picker";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { EmptyState } from "@/components/platform/guards";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  diffPermissions,
  permissionCatalog,
  roleEditBlockReason,
  useRoles,
  type PermissionOption,
  type RoleMutation,
  type StoredRole,
} from "@/lib/platform/role-store";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { toast } from "@/hooks/use-toast";
import {
  ArrowLeft,
  History,
  Lock,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Users,
  KeyRound,
  Layers,
  X,
} from "lucide-react";

const ACTION_TONES: Record<string, "default" | "secondary" | "outline"> = {
  create: "default",
  clone: "secondary",
  update: "outline",
  delete: "outline",
};

/** Dot-boundary wildcard matcher: `platform.audit.*` matches `platform.audit.read`, NOT `platform.auditor`. */
function matchesRule(rule: string, permId: string): boolean {
  if (rule === "*" || rule === permId) return true;
  if (rule.endsWith(".*")) {
    return permId.startsWith(rule.slice(0, -1));
  }
  return false;
}

function isWildcardRule(rule: string): boolean {
  return rule === "*" || rule.endsWith(".*");
}

function expandRulesToCatalog(
  rules: Iterable<string>,
  catalog: PermissionOption[],
): Set<string> {
  const ruleList = Array.from(rules);
  const out = new Set<string>();
  for (const opt of catalog) {
    if (ruleList.some((r) => matchesRule(r, opt.id))) {
      out.add(opt.id);
    }
  }
  // Keep explicit non-wildcard rules so nothing is silently hidden.
  for (const r of ruleList) {
    if (!isWildcardRule(r)) out.add(r);
  }
  return out;
}

export function ManagePermissionsPage() {
  const { navigate, router, user } = usePlatform();
  const roles = useRoles();
  const roleId = router.params.role ?? roles[0]?.id ?? "";
  const role: StoredRole | undefined = roles.find((r) => r.id === roleId) ?? roles[0];

  const isReadOnly = getRoleWorkspaceProfile(user).accessLevel === "Read-only review";

  const catalog = useMemo(
    () => permissionCatalog(role?.scope ?? "app"),
    [role?.scope],
  );

  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [selected, setSelected] = useState<Set<string>>(() => new Set(role?.permissions ?? []));
  const [dialogOpen, setDialogOpen] = useState(false);

  // Only sync the draft when the selected roleId changes (never wipe unsaved edits on unrelated store updates).
  const activeRoleId = role?.id ?? "";
  const syncedRoleIdRef = useRef<string>("");

  useEffect(() => {
    if (!activeRoleId) return;
    if (syncedRoleIdRef.current === activeRoleId) return;
    const r = roles.find((x) => x.id === activeRoleId);
    if (!r) return;
    syncedRoleIdRef.current = activeRoleId;
    setName(r.name);
    setDescription(r.description);
    setSelected(new Set(r.permissions));
  }, [activeRoleId, roles]);

  const handleResetDraft = () => {
    if (!role) return;
    setName(role.name);
    setDescription(role.description);
    setSelected(new Set(role.permissions));
    toast({
      title: "Draft reset",
      description: `Restored saved configuration for "${role.name}".`,
    });
  };

  // Wildcard rules currently active on the draft, plus expanded checkboxes for visual fidelity.
  const activeWildcards = useMemo(
    () => [...selected].filter(isWildcardRule).sort(),
    [selected],
  );

  const displaySelected = useMemo(
    () => expandRulesToCatalog(selected, catalog),
    [selected, catalog],
  );

  const effectiveGrantedCount = useMemo(
    () => catalog.filter((opt) => displaySelected.has(opt.id)).length,
    [catalog, displaySelected],
  );

  const editBlock = roleEditBlockReason(role) ?? (isReadOnly ? "Read-only review access — editing is disabled." : null);
  const diff = role
    ? diffPermissions(role.permissions, [...selected])
    : { added: [], removed: [] };
  const renamed = !!role && name.trim() !== role.name;
  const descChanged = !!role && description.trim() !== role.description;
  const permsChanged = diff.added.length > 0 || diff.removed.length > 0;
  const dirty = renamed || descChanged || permsChanged;
  const nameOk = name.trim().length >= 3;
  const canSave = !!role && !editBlock && dirty && nameOk;

  const toggle = (permissionId: string, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) {
        next.add(permissionId);
        return next;
      }
      // If unchecking a permission currently granted via wildcard, expand covering wildcard(s) into concrete permissions minus this one.
      const coveringWildcards = [...next].filter(
        (r) => isWildcardRule(r) && matchesRule(r, permissionId),
      );
      if (coveringWildcards.length > 0) {
        for (const wc of coveringWildcards) {
          next.delete(wc);
          for (const opt of catalog) {
            if (opt.id !== permissionId && matchesRule(wc, opt.id)) {
              next.add(opt.id);
            }
          }
        }
      }
      next.delete(permissionId);
      return next;
    });
  };

  const removeWildcard = (rule: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.delete(rule);
      return next;
    });
  };

  if (!role) {
    return (
      <Page>
        <EmptyState
          title="No roles left"
          description="Every role has been deleted — create a new one to manage its permissions."
          icon={Plus}
          hint="Open Role Management to create a new role."
        />
      </Page>
    );
  }

  const mutation: RoleMutation = {
    kind: "update",
    roleId: role.id,
    name: name.trim(),
    description: description.trim(),
    permissions: [...selected].sort(),
    added: diff.added,
    removed: diff.removed,
  };

  const blastRadius = [
    diff.added.length > 0 ? `+${diff.added.length} permission rule${diff.added.length === 1 ? "" : "s"} granted` : null,
    diff.removed.length > 0 ? `-${diff.removed.length} permission rule${diff.removed.length === 1 ? "" : "s"} removed` : null,
    renamed ? `Renamed "${role.name}" to "${name.trim()}"` : null,
    descChanged ? "Description updated" : null,
    `Affects ${role.assignedUsers} assigned ${role.assignedUsers === 1 ? "operator" : "operators"}`,
    "Two-operator approval required — the request expires in 10 minutes",
  ].filter((line): line is string => line !== null);

  const history = [...role.versions].reverse();
  const backTarget = role.scope === "platform" ? "platform-roles" : "role-management";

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
                {dirty ? "Unsaved draft changes" : "In sync with saved role"} · {role.scope} scope
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Manage Permissions
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Editing &ldquo;{role.name}&rdquo; — every save is diffed, versioned, and second-operator approved.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Select
              value={role.id}
              onValueChange={(v) => navigate("manage-permissions", { role: v })}
            >
              <SelectTrigger className="h-8 w-56 text-xs">
                <SelectValue placeholder="Pick a role…" />
              </SelectTrigger>
              <SelectContent>
                {roles.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name} ({r.scope}){r.builtIn ? " · built-in" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {dirty && !editBlock ? (
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                onClick={handleResetDraft}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset
              </Button>
            ) : null}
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
          aria-label="Selected role metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Role Scope</span>
              <Layers className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight capitalize text-foreground">
              {role.scope}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">{role.application}</p>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Assigned Operators</span>
              <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {role.assignedUsers}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Impacted once approval lands
            </p>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Effective Permissions</span>
              <KeyRound className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {effectiveGrantedCount}
              <span className="ms-1 text-xs font-normal text-muted-foreground">
                of {catalog.length}
              </span>
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              {activeWildcards.length > 0
                ? `${activeWildcards.length} wildcard rule${activeWildcards.length === 1 ? "" : "s"} expanded`
                : `${selected.size} explicit rule${selected.size === 1 ? "" : "s"}`}
            </p>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Version History</span>
              <History className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {history.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Approved revisions logged
            </p>
          </div>
        </section>

        <div className="grid gap-4 lg:grid-cols-3">
          {/* Details + history */}
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold">Details</h2>
                  <Badge variant="outline" className="text-[10px]">
                    {role.scope === "platform" ? "platform" : role.application}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {editBlock ? (
                  <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-50/60 px-2.5 py-2 text-xs text-amber-900 dark:bg-amber-950/20 dark:text-amber-200">
                    <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{editBlock}</span>
                  </div>
                ) : null}
                <div className="space-y-1.5">
                  <Label htmlFor="perm-role-name" className="text-xs">
                    Name
                  </Label>
                  <Input
                    id="perm-role-name"
                    value={name}
                    disabled={!!editBlock}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={48}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="perm-role-desc" className="text-xs">
                    Description
                  </Label>
                  <Textarea
                    id="perm-role-desc"
                    value={description}
                    disabled={!!editBlock}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={3}
                    maxLength={200}
                  />
                </div>
                <div className="flex gap-4 text-xs text-muted-foreground">
                  <span>
                    Assigned: <strong className="tabular-nums text-foreground">{role.assignedUsers}</strong>
                  </span>
                  <span>
                    Rules: <strong className="tabular-nums text-foreground">{role.permissions.length}</strong>
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Role id <code className="font-mono">{role.id}</code> · last updated{" "}
                  {new Date(role.updatedAt).toLocaleDateString()}
                </p>
              </CardContent>
            </Card>

            {/* Version history (S-05) */}
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-1.5 text-base font-semibold">
                    <History className="h-4 w-4" /> Version history
                  </h2>
                  <Badge variant="secondary" className="text-[10px] tabular-nums">
                    {history.length}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent>
                {history.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No changes recorded yet — history starts with the first approved edit.
                  </p>
                ) : (
                  <ol className="space-y-2.5">
                    {history.map((v, i) => (
                      <li key={`${v.at}-${i}`} className="rounded-md border px-2.5 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <Badge
                            variant={ACTION_TONES[v.action] ?? "outline"}
                            className="text-[10px]"
                          >
                            {v.action}
                          </Badge>
                          <span className="text-[10px] text-muted-foreground">
                            {new Date(v.at).toLocaleString()}
                          </span>
                        </div>
                        <p className="mt-1 text-xs">{v.summary}</p>
                        <p className="text-[10px] text-muted-foreground">by {v.actor}</p>
                      </li>
                    ))}
                  </ol>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Editor + diff */}
          <div className="space-y-4 lg:col-span-2">
            <Card>
              <CardHeader className="space-y-2 pb-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold">Permission set</h2>
                  <Badge variant="secondary" className="text-[10px] tabular-nums">
                    {effectiveGrantedCount} of {catalog.length} granted
                  </Badge>
                </div>
                {activeWildcards.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-md border bg-muted/30 px-2.5 py-2 text-xs">
                    <span className="text-muted-foreground">Inherited via wildcard:</span>
                    {activeWildcards.map((rule) => (
                      <Badge key={rule} variant="outline" className="gap-1 font-mono text-[10px]">
                        {rule}
                        {!editBlock ? (
                          <button
                            type="button"
                            aria-label={`Remove wildcard ${rule}`}
                            onClick={() => removeWildcard(rule)}
                            className="rounded hover:text-destructive"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        ) : null}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </CardHeader>
              <CardContent>
                <PermissionPicker
                  catalog={catalog}
                  selected={displaySelected}
                  onToggle={toggle}
                  disabled={!!editBlock}
                />
              </CardContent>
            </Card>

            {/* Live diff + save */}
            <Card>
              <CardContent className="space-y-3 py-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Diff vs saved state</h3>
                  {dirty ? (
                    <Badge
                      variant="outline"
                      className="border-amber-500/50 text-[10px] text-amber-700 dark:text-amber-300"
                    >
                      unsaved changes
                    </Badge>
                  ) : (
                    <Badge variant="secondary" className="text-[10px]">
                      in sync
                    </Badge>
                  )}
                </div>
                {!dirty ? (
                  <p className="text-xs text-muted-foreground">
                    Toggle permissions or edit the details above — the exact change appears here
                    before it is sent for approval.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {renamed ? (
                      <p className="text-xs">
                        <span className="font-medium">Name changed:</span>{" "}
                        <span className="text-muted-foreground line-through">{role.name}</span>
                        {" to "}
                        <span className="font-medium text-foreground">{name.trim()}</span>
                      </p>
                    ) : null}
                    {descChanged ? (
                      <div className="rounded-md border bg-muted/20 p-2.5 text-xs">
                        <p className="font-medium text-foreground">Description updated</p>
                        <p className="mt-1 text-muted-foreground line-through">
                          {role.description || "(empty)"}
                        </p>
                        <p className="mt-0.5 text-foreground">
                          {description.trim() || "(empty)"}
                        </p>
                      </div>
                    ) : null}
                    {permsChanged ? (
                      <div className="flex flex-wrap gap-1.5">
                        {diff.added.map((p) => (
                          <Badge
                            key={`+${p}`}
                            className="border border-emerald-500/40 bg-emerald-50 text-[10px] font-normal text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200"
                          >
                            + {p}
                          </Badge>
                        ))}
                        {diff.removed.map((p) => (
                          <Badge
                            key={`-${p}`}
                            variant="outline"
                            className="border-destructive/40 bg-destructive/5 text-[10px] font-normal text-destructive"
                          >
                            − {p}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {editBlock
                      ? editBlock
                      : "Save opens the 2FA and two-operator flow; nothing applies before approval."}
                  </span>
                  <div className="flex items-center gap-2">
                    {dirty && !editBlock ? (
                      <Button variant="outline" size="sm" onClick={handleResetDraft}>
                        <RotateCcw className="me-1 h-3.5 w-3.5" /> Reset
                      </Button>
                    ) : null}
                    <Button disabled={!canSave} onClick={() => setDialogOpen(true)}>
                      <Save className="me-1 h-4 w-4" /> Save changes
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </PageContent>

      {/* Maker-checker (S-09) */}
      <SensitiveActionDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        actionKey="role.update"
        title={`Update role "${role.name}"`}
        consequence={`Configuration changes for a role assigned to ${role.assignedUsers} ${role.assignedUsers === 1 ? "operator" : "operators"}.`}
        blastRadius={blastRadius}
        detail={`RBAC change · id ${role.id}`}
        twoOperator
        approvalPayload={mutation}
        onExecute={() => undefined}
        onApprovalInitiated={() =>
          toast({
            title: "Role update pending approval",
            description:
              "A peer Super Admin must approve within 10 minutes in the Approval Center.",
          })
        }
      />
    </Page>
  );
}
