"use client";

import { useEffect, useMemo, useState } from "react";
import {
  PLATFORM_PROP_MODULES,
  PROP_FIRM_MODULE_CATEGORY_LABELS,
  PROP_FIRM_ROLE_TYPE_META,
  buildPermissionsPreset,
  computeRoleCoverage,
  setCategoryPermissions,
  toggleModulePermission,
  validateRoleInput,
  type PermissionPresetId,
  type PlatformPropFirmRole,
  type PropFirmModuleCategory,
  type PropFirmModulePermission,
  type PropFirmRoleInput,
  type PropFirmRoleType,
} from "@/lib/platform-prop-firm-roles-store";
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AlertCircle, Shield } from "lucide-react";

const ROLE_SWATCHES = [
  { hex: "#b83230", name: "Crimson" },
  { hex: "#0284c7", name: "Cerulean" },
  { hex: "#7c3aed", name: "Violet" },
  { hex: "#15803d", name: "Forest" },
  { hex: "#c2410c", name: "Burnt Orange" },
  { hex: "#0f766e", name: "Teal" },
  { hex: "#475569", name: "Slate" },
  { hex: "#4f46e5", name: "Indigo" },
];

const QUICK_PRESETS: Array<{ id: PermissionPresetId; label: string }> = [
  { id: "full-rw", label: "Full Super-Admin R/W" },
  { id: "sub-admin", label: "Delegated Sub-Admin" },
  { id: "risk-ops", label: "Risk Ops" },
  { id: "finance-ops", label: "Finance Ops" },
  { id: "read-only", label: "Read-Only Audit" },
  { id: "none", label: "Clear All" },
];

const CATEGORIES: PropFirmModuleCategory[] = [
  "core",
  "risk-finance",
  "growth",
  "compliance-ops",
];

interface PropFirmRoleEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingRole: PlatformPropFirmRole | null;
  onSubmit: (input: PropFirmRoleInput, editingRoleId: string | null) => void;
}

export function PropFirmRoleEditorDialog({
  open,
  onOpenChange,
  editingRole,
  onSubmit,
}: PropFirmRoleEditorDialogProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [roleType, setRoleType] = useState<PropFirmRoleType>("sub-admin");
  const [color, setColor] = useState("#0284c7");
  const [permissions, setPermissions] = useState<PropFirmModulePermission[]>(() =>
    buildPermissionsPreset("sub-admin"),
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setValidationError(null);
    if (editingRole) {
      setName(editingRole.name);
      setDescription(editingRole.description);
      setRoleType(editingRole.roleType);
      setColor(editingRole.color);
      setPermissions(editingRole.permissions.map((p) => ({ ...p })));
    } else {
      setName("");
      setDescription("");
      setRoleType("sub-admin");
      setColor(PROP_FIRM_ROLE_TYPE_META["sub-admin"].defaultColor);
      setPermissions(buildPermissionsPreset("sub-admin"));
    }
  }, [open, editingRole]);

  const coverage = useMemo(() => computeRoleCoverage({ permissions }), [permissions]);

  const handleRoleTypeChange = (nextType: PropFirmRoleType) => {
    setRoleType(nextType);
    if (!editingRole) {
      setColor(PROP_FIRM_ROLE_TYPE_META[nextType].defaultColor);
      if (nextType === "super-admin") setPermissions(buildPermissionsPreset("full-rw"));
      else if (nextType === "sub-admin") setPermissions(buildPermissionsPreset("sub-admin"));
      else if (nextType === "risk-manager") setPermissions(buildPermissionsPreset("risk-ops"));
      else if (nextType === "finance-manager") setPermissions(buildPermissionsPreset("finance-ops"));
      else if (nextType === "support-lead") setPermissions(buildPermissionsPreset("support-ops"));
      else if (nextType === "viewer") setPermissions(buildPermissionsPreset("read-only"));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateRoleInput({ name, permissions });
    if (!check.valid) {
      setValidationError(check.error ?? "Please check the role details.");
      return;
    }
    setValidationError(null);
    onSubmit(
      {
        name: name.trim(),
        description: description.trim(),
        roleType,
        color,
        permissions,
      },
      editingRole?.id ?? null,
    );
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <Shield className="h-4 w-4 text-primary" />
            <span>
              {editingRole
                ? `Configure Role: ${editingRole.name}`
                : "Create Prop Firm Role Template"}
            </span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Define the Prop Firm role hierarchy and explicit Read vs. Write / Configure rights
            across all 12 prop firm modules. Enabling Write automatically enables Read.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5 pt-1 text-xs">
          {validationError ? (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pf-role-name" className="text-xs font-medium">
                Role Title
              </Label>
              <Input
                id="pf-role-name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                placeholder="e.g. Regional Operations Sub-Admin"
                maxLength={64}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pf-role-type" className="text-xs font-medium">
                Role Type Classification
              </Label>
              <Select
                value={roleType}
                onValueChange={(v) => handleRoleTypeChange(v as PropFirmRoleType)}
              >
                <SelectTrigger id="pf-role-type" aria-label="Role Type Classification">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(PROP_FIRM_ROLE_TYPE_META) as PropFirmRoleType[]).map((key) => (
                    <SelectItem key={key} value={key}>
                      {PROP_FIRM_ROLE_TYPE_META[key].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                {PROP_FIRM_ROLE_TYPE_META[roleType].description}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="pf-role-desc" className="text-xs font-medium">
                Operational Scope & Notes
              </Label>
              <Input
                id="pf-role-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe responsibilities and delegation boundaries for this prop firm role..."
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Role Identifier Color</Label>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {ROLE_SWATCHES.map((swatch) => (
                  <button
                    key={swatch.hex}
                    type="button"
                    aria-label={`Select color ${swatch.name}`}
                    aria-pressed={color === swatch.hex}
                    onClick={() => setColor(swatch.hex)}
                    className={`h-6 w-6 rounded-full transition-transform ${
                      color === swatch.hex
                        ? "ring-2 ring-primary ring-offset-2 ring-offset-background scale-105"
                        : "opacity-75 hover:opacity-100"
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Preset Bar & Live Coverage Counter */}
          <div className="space-y-2.5 border-t border-border pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-foreground">
                  Module & Resource Access Matrix
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Apply a baseline preset or toggle Read and Write privileges per resource.
                </p>
              </div>
              <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                <span className="text-emerald-700 dark:text-emerald-400">
                  {coverage.readCount}/{coverage.totalModules} Read
                </span>
                <span className="text-muted-foreground">/</span>
                <span className="text-blue-700 dark:text-blue-400">
                  {coverage.writeCount}/{coverage.totalModules} Write
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {QUICK_PRESETS.map((preset) => (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-[11px] whitespace-nowrap shrink-0"
                  onClick={() => {
                    setPermissions(buildPermissionsPreset(preset.id));
                    if (validationError) setValidationError(null);
                  }}
                >
                  {preset.label}
                </Button>
              ))}
            </div>

            {/* Grouped Matrix */}
            <div className="max-h-[340px] space-y-3 overflow-y-auto rounded-lg border border-border bg-muted/20 p-3">
              {CATEGORIES.map((category) => {
                const mods = PLATFORM_PROP_MODULES.filter((m) => m.category === category);
                return (
                  <div key={category} className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-1">
                      <span className="text-[11px] font-semibold text-foreground">
                        {PROP_FIRM_MODULE_CATEGORY_LABELS[category]}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setPermissions((prev) => setCategoryPermissions(prev, category, "rw"))
                          }
                          className="rounded px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          All R/W
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPermissions((prev) => setCategoryPermissions(prev, category, "read"))
                          }
                          className="rounded px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          Read Only
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPermissions((prev) => setCategoryPermissions(prev, category, "none"))
                          }
                          className="rounded px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          None
                        </button>
                      </div>
                    </div>

                    <div className="divide-y divide-border/50">
                      {mods.map((mod) => {
                        const perm = permissions.find((p) => p.moduleId === mod.id) ?? {
                          moduleId: mod.id,
                          moduleName: mod.name,
                          canRead: false,
                          canWrite: false,
                        };
                        return (
                          <div
                            key={mod.id}
                            className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0 flex-1 pr-3">
                              <div className="font-medium text-foreground">{mod.name}</div>
                              <div className="text-[11px] text-muted-foreground">
                                {mod.description}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-5">
                              <label className="flex cursor-pointer items-center gap-1.5 text-xs select-none">
                                <Checkbox
                                  checked={perm.canRead}
                                  aria-label={`${mod.name} Read access`}
                                  onCheckedChange={() => {
                                    setPermissions((prev) =>
                                      toggleModulePermission(prev, mod.id, "canRead"),
                                    );
                                    if (validationError) setValidationError(null);
                                  }}
                                />
                                <span>Read</span>
                              </label>
                              <label className="flex cursor-pointer items-center gap-1.5 text-xs select-none">
                                <Checkbox
                                  checked={perm.canWrite}
                                  aria-label={`${mod.name} Write access`}
                                  onCheckedChange={() => {
                                    setPermissions((prev) =>
                                      toggleModulePermission(prev, mod.id, "canWrite"),
                                    );
                                    if (validationError) setValidationError(null);
                                  }}
                                />
                                <span>Write / Configure</span>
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

          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm">
              {editingRole ? "Save Role Policy" : "Create Role Template"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
