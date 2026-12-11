"use client";

import { useState, useMemo } from "react";
import {
  PROP_MODULE_RESOURCES,
  PROP_MODULE_CATEGORY_LABELS,
  PROP_MODULE_CATEGORY_ORDER,
  PROP_ROLE_TYPE_META,
  PROP_ROLE_COLOR_SWATCHES,
  buildPropPermissionsPreset,
  togglePropModulePermission,
  setPropCategoryPermissions,
  computePropRoleCoverage,
  validatePropRoleInput,
  normalizePropPermissions,
  type CustomRole,
  type PropRoleType,
  type PropPermissionPresetId,
  type PropRoleInput,
  type ModuleResourcePermission,
} from "@/lib/team-roles-store";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { cn } from "@/lib/utils";
import { Shield, AlertTriangle, Sparkles, Check } from "lucide-react";

const PRESETS: Array<{ id: PropPermissionPresetId; label: string }> = [
  { id: "full-rw", label: "Full Super-Admin (R/W)" },
  { id: "sub-admin", label: "Delegated Sub-Admin" },
  { id: "risk-ops", label: "Risk Ops" },
  { id: "finance-ops", label: "Finance Ops" },
  { id: "support-ops", label: "Support Ops" },
  { id: "read-only", label: "Read-Only Audit" },
  { id: "none", label: "Clear All" },
];

export interface PropRoleEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingRole: CustomRole | null;
  existingRoles: readonly CustomRole[];
  tenantEnabledModules: readonly string[];
  tenantName: string;
  onSave: (input: PropRoleInput, editingRoleId: string | null) => void;
}

export function PropRoleEditorDialog({
  open,
  onOpenChange,
  editingRole,
  existingRoles,
  tenantEnabledModules,
  tenantName,
  onSave,
}: PropRoleEditorDialogProps) {
  const [name, setName] = useState(editingRole?.name ?? "");
  const [description, setDescription] = useState(editingRole?.description ?? "");
  const [roleType, setRoleType] = useState<PropRoleType>(editingRole?.roleType ?? "sub-admin");
  const [color, setColor] = useState(
    editingRole?.color ?? PROP_ROLE_TYPE_META["sub-admin"].defaultColor,
  );
  const [permissions, setPermissions] = useState<ModuleResourcePermission[]>(() =>
    editingRole
      ? normalizePropPermissions(editingRole.permissions)
      : buildPropPermissionsPreset("sub-admin"),
  );
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  const enabledSet = useMemo(() => new Set(tenantEnabledModules), [tenantEnabledModules]);

  const isModuleEntitled = (catalogId: string): boolean => {
    if (catalogId === "settings") return true;
    if (catalogId === "ai") return enabledSet.has("ai") || enabledSet.has("ai-copilot");
    if (catalogId === "crm") return enabledSet.has("crm") || enabledSet.has("support");
    return enabledSet.has(catalogId);
  };

  const coverage = useMemo(() => computePropRoleCoverage({ permissions }), [permissions]);

  const permByModuleId = useMemo(() => {
    const map = new Map<string, ModuleResourcePermission>();
    for (const p of permissions) map.set(p.moduleId, p);
    return map;
  }, [permissions]);

  const handleRoleTypeChange = (nextType: PropRoleType) => {
    setRoleType(nextType);
    if (!editingRole) {
      setColor(PROP_ROLE_TYPE_META[nextType].defaultColor);
      if (nextType === "super-admin") setPermissions(buildPropPermissionsPreset("full-rw"));
      else if (nextType === "sub-admin") setPermissions(buildPropPermissionsPreset("sub-admin"));
      else if (nextType === "risk-manager") setPermissions(buildPropPermissionsPreset("risk-ops"));
      else if (nextType === "finance-manager") setPermissions(buildPropPermissionsPreset("finance-ops"));
      else if (nextType === "support-lead") setPermissions(buildPropPermissionsPreset("support-ops"));
      else if (nextType === "viewer") setPermissions(buildPropPermissionsPreset("read-only"));
    }
    if (validationErrors.length > 0) setValidationErrors([]);
  };

  const handleSubmit = () => {
    const payload: PropRoleInput = {
      name,
      description,
      roleType,
      color,
      permissions,
    };
    const check = validatePropRoleInput(payload, existingRoles, editingRole?.id ?? null);
    if (!check.valid) {
      setValidationErrors(check.errors);
      return;
    }
    setValidationErrors([]);
    onSave(payload, editingRole?.id ?? null);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="border-b border-border px-6 py-4">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <Shield className="h-4 w-4 text-primary" />
            <span>
              {editingRole ? `Configure Role — ${editingRole.name}` : "Create Prop Firm Role"}
            </span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Define the role classification and explicit per-module Read vs. Write (configure, approve, override) privileges for {tenantName}.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-4 text-xs">
          {editingRole?.source === "platform" ? (
            <div className="flex items-start gap-2.5 rounded-md border border-border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>
                This role originated as a <strong className="text-foreground">Platform Admin template</strong>. Saving changes updates permissions for this firm workspace; consider cloning it if you want a separate firm-only custom policy.
              </span>
            </div>
          ) : null}

          {validationErrors.length > 0 ? (
            <div
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-xs text-destructive"
            >
              <p className="font-semibold">Fix the following before saving:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {validationErrors.map((err) => (
                  <li key={err}>{err}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* Role Identity & Classification */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="prop-role-name">Role Title</Label>
              <Input
                id="prop-role-name"
                placeholder="e.g. Senior Risk Sub-Admin"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (validationErrors.length > 0) setValidationErrors([]);
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prop-role-type">Role Type Classification</Label>
              <Select
                value={roleType}
                onValueChange={(v) => handleRoleTypeChange(v as PropRoleType)}
              >
                <SelectTrigger id="prop-role-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(PROP_ROLE_TYPE_META) as PropRoleType[]).map((key) => (
                    <SelectItem key={key} value={key}>
                      {PROP_ROLE_TYPE_META[key].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                {PROP_ROLE_TYPE_META[roleType].description}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="prop-role-desc">Responsibilities & Scope Notes</Label>
              <Textarea
                id="prop-role-desc"
                rows={2}
                placeholder="Describe approval thresholds, desk scope, and separation-of-duties boundaries..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="resize-none text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Role Identifier Color</Label>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {PROP_ROLE_COLOR_SWATCHES.map((swatch) => {
                  const selected = color.toLowerCase() === swatch.hex.toLowerCase();
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      aria-label={`Select color ${swatch.label}`}
                      aria-pressed={selected}
                      onClick={() => setColor(swatch.hex)}
                      className={cn(
                        "flex h-6 w-6 items-center justify-center rounded-full transition",
                        selected ? "ring-2 ring-foreground ring-offset-2 ring-offset-background" : "opacity-80 hover:opacity-100",
                      )}
                      style={{ backgroundColor: swatch.hex }}
                    >
                      {selected ? <Check className="h-3 w-3 text-white" /> : null}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Quick Permission Presets */}
          <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-medium text-foreground">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                <span>Quick Permission Presets</span>
              </div>
              <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                {coverage.readCount}/{coverage.totalModules} Read · {coverage.writeCount}/{coverage.totalModules} Write
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((preset) => (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-[11px]"
                  onClick={() => {
                    setPermissions(buildPropPermissionsPreset(preset.id));
                    if (validationErrors.length > 0) setValidationErrors([]);
                  }}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          </div>

          {/* Category-Grouped Resource Permission Matrix */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-foreground">
                  Module & Resource Access Matrix
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Enabling Write automatically grants Read. Revoking Read clears Write for that module.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {PROP_MODULE_CATEGORY_ORDER.map((category) => {
                const categoryModules = PROP_MODULE_RESOURCES.filter(
                  (m) => m.category === category,
                );
                return (
                  <div
                    key={category}
                    className="overflow-hidden rounded-lg border border-border bg-card"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-3 py-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {PROP_MODULE_CATEGORY_LABELS[category]}
                      </span>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-[10px]"
                          onClick={() =>
                            setPermissions((prev) =>
                              setPropCategoryPermissions(prev, category, "rw"),
                            )
                          }
                        >
                          All R/W
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-[10px]"
                          onClick={() =>
                            setPermissions((prev) =>
                              setPropCategoryPermissions(prev, category, "read"),
                            )
                          }
                        >
                          Read Only
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-[10px] text-muted-foreground"
                          onClick={() =>
                            setPermissions((prev) =>
                              setPropCategoryPermissions(prev, category, "none"),
                            )
                          }
                        >
                          None
                        </Button>
                      </div>
                    </div>

                    <div className="divide-y divide-border/60">
                      {categoryModules.map((mod) => {
                        const perm = permByModuleId.get(mod.id) ?? {
                          moduleId: mod.id,
                          moduleName: mod.name,
                          canRead: false,
                          canWrite: false,
                        };
                        const entitled = isModuleEntitled(mod.catalogId);
                        return (
                          <div
                            key={mod.id}
                            className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 transition-colors hover:bg-muted/30"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-medium text-foreground">{mod.name}</span>
                                {!entitled ? (
                                  <span className="text-[10px] font-medium text-amber-700 dark:text-amber-400">
                                    · Not enabled on {tenantName}
                                  </span>
                                ) : null}
                              </div>
                              <p className="mt-0.5 text-[11px] text-muted-foreground">
                                {mod.description}
                              </p>
                            </div>

                            <div className="flex shrink-0 items-center gap-5">
                              <label className="flex cursor-pointer items-center gap-1.5 text-xs">
                                <Checkbox
                                  checked={perm.canRead}
                                  aria-label={`${mod.name} Read access`}
                                  onCheckedChange={() => {
                                    setPermissions((prev) =>
                                      togglePropModulePermission(prev, mod.id, "canRead"),
                                    );
                                    if (validationErrors.length > 0) setValidationErrors([]);
                                  }}
                                />
                                <span>Read</span>
                              </label>
                              <label className="flex cursor-pointer items-center gap-1.5 text-xs">
                                <Checkbox
                                  checked={perm.canWrite}
                                  aria-label={`${mod.name} Write and configure access`}
                                  onCheckedChange={() => {
                                    setPermissions((prev) =>
                                      togglePropModulePermission(prev, mod.id, "canWrite"),
                                    );
                                    if (validationErrors.length > 0) setValidationErrors([]);
                                  }}
                                />
                                <span>Write</span>
                              </label>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <DialogFooter className="border-t border-border bg-muted/20 px-6 py-3">
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" size="sm" onClick={handleSubmit}>
            {editingRole ? "Save Role Permissions" : "Create Prop Firm Role"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
