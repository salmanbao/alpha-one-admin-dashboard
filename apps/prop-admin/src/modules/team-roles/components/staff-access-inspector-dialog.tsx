"use client";

import { useMemo } from "react";
import {
  PROP_MODULE_RESOURCES,
  PROP_MODULE_CATEGORY_LABELS,
  PROP_MODULE_CATEGORY_ORDER,
  PROP_ROLE_TYPE_META,
  getEffectivePermissionsForStaff,
  type CustomRole,
  type StaffMember,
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
import { StatusBadge } from "@/components/platform/status";
import { Shield, AlertTriangle, Edit3, Sliders, LogOut, KeyRound, ShieldCheck } from "lucide-react";

const STATUS_TONE: Record<StaffMember["status"], "success" | "muted" | "danger" | "warning"> = {
  active: "success",
  invited: "warning",
  suspended: "danger",
  offboarded: "muted",
};

export interface StaffAccessInspectorDialogProps {
  staff: StaffMember | null;
  roles: readonly CustomRole[];
  tenantEnabledModules: readonly string[];
  tenantName: string;
  approvalLimitUsd?: number | null;
  lastSessionRevokedAt?: string | null;
  lastPasswordResetAt?: string | null;
  onClose: () => void;
  onChangeRole: (staff: StaffMember) => void;
  onEditRole: (role: CustomRole) => void;
  onRevokeSessions?: (staff: StaffMember) => void;
  onForcePasswordReset?: (staff: StaffMember) => void;
}

export function StaffAccessInspectorDialog({
  staff,
  roles,
  tenantEnabledModules,
  tenantName,
  approvalLimitUsd,
  lastSessionRevokedAt,
  lastPasswordResetAt,
  onClose,
  onChangeRole,
  onEditRole,
  onRevokeSessions,
  onForcePasswordReset,
}: StaffAccessInspectorDialogProps) {
  const effective = useMemo(() => {
    if (!staff) return null;
    return getEffectivePermissionsForStaff(staff, roles, tenantEnabledModules);
  }, [staff, roles, tenantEnabledModules]);

  if (!staff || !effective) return null;

  const permMap = new Map(effective.permissions.map((p) => [p.moduleId, p]));
  const gapIds = new Set(effective.entitlementGaps.map((g) => g.moduleId));

  return (
    <Dialog open={Boolean(staff)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="border-b border-border px-6 py-4">
          <div className="flex items-center gap-3">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
              style={{ backgroundColor: effective.role?.color ?? "#0f766e" }}
            >
              {staff.initials}
            </div>
            <div className="min-w-0 flex-1">
              <DialogTitle className="flex flex-wrap items-center gap-2 text-base font-semibold">
                <span>{staff.name}</span>
                <StatusBadge tone={STATUS_TONE[staff.status]}>
                  {staff.status.charAt(0).toUpperCase() + staff.status.slice(1)}
                </StatusBadge>
              </DialogTitle>
              <DialogDescription className="text-xs">
                {staff.email} · Scope: {staff.tenantAccess}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4 text-xs">
          {/* Role & Coverage Summary */}
          <div className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-muted/20 p-3.5 sm:grid-cols-3">
            <div>
              <p className="text-[11px] text-muted-foreground">Assigned Role</p>
              <div className="mt-1 flex items-center gap-1.5 font-semibold text-foreground">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: effective.role?.color ?? "#0f766e" }}
                />
                <span className="truncate">{effective.role?.name ?? staff.roleName}</span>
              </div>
              {effective.role ? (
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {PROP_ROLE_TYPE_META[effective.role.roleType].label}
                </p>
              ) : null}
            </div>

            <div>
              <p className="text-[11px] text-muted-foreground">Effective Read Access</p>
              <p className="mt-1 font-mono text-sm font-semibold text-foreground tabular-nums">
                {effective.coverage.readCount} / {effective.coverage.totalModules} modules
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                {effective.coverage.readPct}% of firm workspace
              </p>
            </div>

            <div>
              <p className="text-[11px] text-muted-foreground">Effective Write Access</p>
              <p className="mt-1 font-mono text-sm font-semibold text-foreground tabular-nums">
                {effective.coverage.writeCount} / {effective.coverage.totalModules} modules
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                {effective.coverage.writePct}% mutation · Limit:{" "}
                {approvalLimitUsd === null
                  ? "Unlimited"
                  : `$${(approvalLimitUsd ?? 0).toLocaleString()}`}
              </p>
            </div>
          </div>

          {/* Security & Session Governance Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5">
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 font-medium text-foreground">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                <span>
                  2FA: {staff.status === "invited" ? "Pending Enrollment" : "TOTP / Passkey Active"}
                </span>
                <span className="text-muted-foreground">·</span>
                <span className="text-muted-foreground">
                  Last active: {staff.lastActiveAt ? new Date(staff.lastActiveAt).toLocaleString() : "Never"}
                </span>
              </div>
              {(lastSessionRevokedAt || lastPasswordResetAt) ? (
                <p className="text-[11px] text-amber-700 dark:text-amber-400">
                  {lastSessionRevokedAt ? `Sessions revoked ${new Date(lastSessionRevokedAt).toLocaleTimeString()}` : ""}
                  {lastSessionRevokedAt && lastPasswordResetAt ? " · " : ""}
                  {lastPasswordResetAt ? `Password reset forced ${new Date(lastPasswordResetAt).toLocaleTimeString()}` : ""}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {onRevokeSessions ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 px-2.5 text-[11px] text-amber-700 hover:text-amber-800 dark:text-amber-400"
                  onClick={() => onRevokeSessions(staff)}
                >
                  <LogOut className="h-3 w-3" />
                  <span>Revoke Sessions</span>
                </Button>
              ) : null}
              {onForcePasswordReset ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 px-2.5 text-[11px] text-destructive hover:text-destructive"
                  onClick={() => onForcePasswordReset(staff)}
                >
                  <KeyRound className="h-3 w-3" />
                  <span>Force Password Reset</span>
                </Button>
              ) : null}
            </div>
          </div>

          {/* Entitlement Gap Banner */}
          {effective.entitlementGaps.length > 0 ? (
            <div className="flex items-start gap-2.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-semibold">
                  {effective.entitlementGaps.length} granted module
                  {effective.entitlementGaps.length === 1 ? "" : "s"} currently disabled on {tenantName}
                </p>
                <p className="mt-0.5 text-[11px] opacity-90">
                  {effective.entitlementGaps.map((g) => `${g.moduleName} (${g.grantedLevel})`).join(", ")}. Permissions activate automatically if these modules are enabled for {tenantName}.
                </p>
              </div>
            </div>
          ) : null}

          {/* Module Breakdown by Category */}
          <div className="space-y-3">
            {PROP_MODULE_CATEGORY_ORDER.map((category) => {
              const mods = PROP_MODULE_RESOURCES.filter((m) => m.category === category);
              return (
                <div key={category} className="overflow-hidden rounded-lg border border-border">
                  <div className="border-b border-border bg-muted/30 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {PROP_MODULE_CATEGORY_LABELS[category]}
                  </div>
                  <div className="divide-y divide-border/60">
                    {mods.map((mod) => {
                      const p = permMap.get(mod.id);
                      const level = p?.canWrite ? "R/W" : p?.canRead ? "Read" : "None";
                      const hasGap = gapIds.has(mod.id);
                      return (
                        <div
                          key={mod.id}
                          className="flex items-center justify-between gap-3 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <span className="font-medium text-foreground">{mod.name}</span>
                            {hasGap ? (
                              <span className="ms-2 text-[10px] text-amber-700 dark:text-amber-400">
                                (disabled on tenant)
                              </span>
                            ) : null}
                          </div>
                          <span
                            className={
                              level === "R/W"
                                ? "font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400"
                                : level === "Read"
                                  ? "font-mono text-[11px] font-medium text-sky-700 dark:text-sky-400"
                                  : "font-mono text-[11px] text-muted-foreground"
                            }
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
        </div>

        <DialogFooter className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/20 px-6 py-3">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => {
                onClose();
                onChangeRole(staff);
              }}
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>Reassign Role / Scope</span>
            </Button>
            {effective.role ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => {
                  const r = effective.role!;
                  onClose();
                  onEditRole(r);
                }}
              >
                <Sliders className="h-3.5 w-3.5" />
                <span>Edit Role Matrix</span>
              </Button>
            ) : null}
          </div>
          <Button type="button" size="sm" onClick={onClose}>
            <Shield className="me-1.5 h-3.5 w-3.5" />
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
