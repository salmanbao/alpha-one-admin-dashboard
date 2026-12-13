"use client";

import { useState } from "react";
import {
  usePayoutPolicyStore,
  useGlobalPayoutPolicy,
  usePayoutPolicyOverrides,
  getTenantName,
} from "@/lib/platform/payout-policy-store";
import { useTenants } from "@/lib/platform/tenant-store";
import { togglePayoutMethod, type PayoutMethod } from "@/lib/platform/payout-filters";
import { Page, PageHeader, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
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
import { toast } from "@/hooks/use-toast";
import { Settings2, CheckCircle2, RotateCcw } from "lucide-react";

const MIN_SLA_DAYS = 1;
const MAX_SLA_DAYS = 30;
const MIN_FEE_BPS = 0;
const MAX_FEE_BPS = 500;
const MIN_VELOCITY = 0;
const MAX_VELOCITY = 50;
const MIN_AMOUNT = 0;
const MAX_AMOUNT = 1_000_000;

const METHOD_OPTIONS: { id: PayoutMethod; label: string }[] = [
  { id: "bank-transfer", label: "Bank Transfer" },
  { id: "crypto", label: "Crypto" },
  { id: "paypal", label: "PayPal" },
  { id: "skrill", label: "Skrill" },
];

export function PayoutPolicyConsolePage() {
  const store = usePayoutPolicyStore();
  const globalPolicy = useGlobalPayoutPolicy();
  const overrides = usePayoutPolicyOverrides();
  const tenants = useTenants();

  const tenantIds = tenants.filter((t) => t.id !== "platform").map((t) => t.id);

  const [confirmGlobalOpen, setConfirmGlobalOpen] = useState(false);
  const [confirmResetTenant, setConfirmResetTenant] = useState<string | null>(null);
  const [editingTenant, setEditingTenant] = useState<string | null>(null);
  const [editingPatch, setEditingPatch] = useState<Partial<{
    onTimeSlaDays: number;
    minRequest: number;
    maxRequest: number;
    processingFeeBps: number;
    cadenceDays: number;
    velocityLimit: number;
    largeAmountThreshold: number;
    methodEnabled: boolean;
    availableMethods: string[];
  }>>({});

  const openTenantEditor = (tid: string) => {
    const effective = store.getEffectivePolicy(tid);
    setEditingTenant(tid);
    setEditingPatch({
      onTimeSlaDays: effective.onTimeSlaDays,
      minRequest: effective.defaultMinRequest,
      maxRequest: effective.defaultMaxRequest,
      processingFeeBps: effective.defaultProcessingFeeBps,
      cadenceDays: effective.defaultCadenceDays,
      velocityLimit: effective.defaultVelocityLimit,
      largeAmountThreshold: effective.largeAmountThreshold,
      availableMethods: effective.availableMethods,
    });
  };

  const onSaveGlobal = () => {
    toast({
      title: "Global policy updated",
      description: `SLA: ${globalPolicy.onTimeSlaDays}d · Max request: $${globalPolicy.defaultMaxRequest} · Fee: ${globalPolicy.defaultProcessingFeeBps}bps · Velocity: ${globalPolicy.defaultVelocityLimit}/cadence`,
    });
    setConfirmGlobalOpen(false);
  };

  const onSaveTenant = () => {
    if (!editingTenant) return;

    const override: Record<string, unknown> = { tenantId: editingTenant };
    if (editingPatch.onTimeSlaDays !== undefined) override.onTimeSlaDays = editingPatch.onTimeSlaDays;
    if (editingPatch.minRequest !== undefined) override.minRequest = editingPatch.minRequest;
    if (editingPatch.maxRequest !== undefined) override.maxRequest = editingPatch.maxRequest;
    if (editingPatch.processingFeeBps !== undefined) override.processingFeeBps = editingPatch.processingFeeBps;
    if (editingPatch.cadenceDays !== undefined) override.cadenceDays = editingPatch.cadenceDays;
    if (editingPatch.velocityLimit !== undefined) override.velocityLimit = editingPatch.velocityLimit;
    if (editingPatch.largeAmountThreshold !== undefined) override.largeAmountThreshold = editingPatch.largeAmountThreshold;
    if (editingPatch.methodEnabled !== undefined) override.methodEnabled = editingPatch.methodEnabled;
    if (editingPatch.availableMethods !== undefined) override.availableMethods = editingPatch.availableMethods;

    store.setTenantOverride(override as any);

    toast({
      title: "Tenant policy saved",
      description: `Policy applied for ${getTenantName(editingTenant)}`,
    });

    setEditingTenant(null);
    setEditingPatch({});
  };

  const onResetTenant = (tid: string) => {
    store.removeTenantOverride(tid);
    toast({
      title: "Tenant override cleared",
      description: `${getTenantName(tid)} now inherits global payout policy defaults.`,
    });
    setConfirmResetTenant(null);
    setEditingTenant(null);
    setEditingPatch({});
  };

  return (
    <Page>
      <PageHeader
        title="Payout Policy Console"
        description="Cross-tenant payout policy engine — global defaults and per-tenant overrides. Money-denominated liability and operational thresholds."
        icon={Settings2}
      />
      <PageContent>
        {/* Global defaults card */}
        <Card className="mb-6">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-sm font-semibold">Global Defaults</span>
            <StatusBadge tone="default">Active across all tenants</StatusBadge>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>On-time SLA (days)</Label>
                <Input
                  type="number"
                  min={MIN_SLA_DAYS}
                  max={MAX_SLA_DAYS}
                  value={globalPolicy.onTimeSlaDays}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= MIN_SLA_DAYS && v <= MAX_SLA_DAYS) {
                      store.updateGlobalDefaults({ onTimeSlaDays: v });
                    }
                  }}
                />
              </div>
              <div>
                <Label>Default Min Request (USD)</Label>
                <Input
                  type="number"
                  min={MIN_AMOUNT}
                  max={MAX_AMOUNT}
                  value={globalPolicy.defaultMinRequest}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= MIN_AMOUNT) {
                      store.updateGlobalDefaults({ defaultMinRequest: v });
                    }
                  }}
                />
              </div>
              <div>
                <Label>Default Max Request (USD)</Label>
                <Input
                  type="number"
                  min={MIN_AMOUNT}
                  max={MAX_AMOUNT}
                  value={globalPolicy.defaultMaxRequest}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= MIN_AMOUNT) {
                      store.updateGlobalDefaults({ defaultMaxRequest: v });
                    }
                  }}
                />
              </div>
              <div>
                <Label>Processing Fee (bps)</Label>
                <Input
                  type="number"
                  min={MIN_FEE_BPS}
                  max={MAX_FEE_BPS}
                  value={globalPolicy.defaultProcessingFeeBps}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= MIN_FEE_BPS) {
                      store.updateGlobalDefaults({ defaultProcessingFeeBps: v });
                    }
                  }}
                />
                <span className="text-xs text-muted-foreground">(100 = 1%)</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Default Cadence (days)</Label>
                <Input
                  type="number"
                  min={1}
                  max={90}
                  value={globalPolicy.defaultCadenceDays}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 1) {
                      store.updateGlobalDefaults({ defaultCadenceDays: v });
                    }
                  }}
                />
              </div>
              <div>
                <Label>Velocity Limit per Cadence</Label>
                <Input
                  type="number"
                  min={MIN_VELOCITY}
                  max={MAX_VELOCITY}
                  value={globalPolicy.defaultVelocityLimit}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= MIN_VELOCITY) {
                      store.updateGlobalDefaults({ defaultVelocityLimit: v });
                    }
                  }}
                />
                <span className="text-xs text-muted-foreground">max payouts</span>
              </div>
              <div>
                <Label>Large-Amount Review Threshold (USD)</Label>
                <Input
                  type="number"
                  min={MIN_AMOUNT}
                  max={MAX_AMOUNT}
                  value={globalPolicy.largeAmountThreshold}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= MIN_AMOUNT) {
                      store.updateGlobalDefaults({ largeAmountThreshold: v });
                    }
                  }}
                />
                <span className="text-xs text-muted-foreground">above triggers review</span>
              </div>
              <div>
                <Label className="mb-2 block">Available Methods</Label>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {METHOD_OPTIONS.map((m) => {
                    const checked = globalPolicy.availableMethods.includes(m.id);
                    return (
                      <label key={m.id} className="flex items-center gap-2 text-xs cursor-pointer">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(v) =>
                            store.updateGlobalDefaults({
                              availableMethods: togglePayoutMethod(
                                globalPolicy.availableMethods as PayoutMethod[],
                                m.id,
                                v === true,
                              ),
                            })
                          }
                        />
                        <span>{m.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="pt-4">
              <Button
                onClick={() => setConfirmGlobalOpen(true)}
                variant="default"
                className="w-full"
              >
                <CheckCircle2 className="mr-1 h-4 w-4" /> Save Global Defaults
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Per-tenant overrides section */}
        <Card className="mt-6">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-sm font-semibold">Per-Tenant Overrides</span>
            <Badge variant="outline" className="text-xs">
              {overrides.length} tenant(s) customized
            </Badge>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tenantIds.map((tid) => {
              const effective = store.getEffectivePolicy(tid);
              const tenantName = getTenantName(tid);
              const hasOverride = overrides.some((o) => o.tenantId === tid);
              return (
                <div key={tid} className="border rounded-lg p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-medium text-sm">{tenantName}</span>
                    <div className="flex items-center gap-1.5">
                      {hasOverride && <Badge variant="secondary" className="text-[10px]">Custom</Badge>}
                      <StatusBadge tone="success">{effective.onTimeSlaDays}d SLA</StatusBadge>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                    <div>Min: ${effective.defaultMinRequest}</div>
                    <div>Max: ${effective.defaultMaxRequest}</div>
                    <div>Fee: {effective.defaultProcessingFeeBps}bps</div>
                    <div>Vel: {effective.defaultVelocityLimit}/cadence</div>
                  </div>
                  <div className="mt-3 pt-2 border-t flex items-center justify-between gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2.5 text-xs"
                      onClick={() => openTenantEditor(tid)}
                    >
                      <Settings2 className="mr-1.5 h-3.5 w-3.5" />
                      {hasOverride ? "Configure" : "Override"}
                    </Button>
                    {hasOverride && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs text-muted-foreground"
                        onClick={() => setConfirmResetTenant(tid)}
                      >
                        <RotateCcw className="mr-1 h-3 w-3" /> Reset
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </PageContent>

      {/* Edit tenant override Dialog */}
      <Dialog
        open={editingTenant !== null}
        onOpenChange={(open) => {
          if (!open) {
            setEditingTenant(null);
            setEditingPatch({});
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Edit Payout Policy — {editingTenant ? getTenantName(editingTenant) : ""}
            </DialogTitle>
            <DialogDescription>
              Configure tenant-specific SLA, thresholds, and processing fees.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-2 text-sm">
            <div>
              <Label>On-time SLA (days)</Label>
              <Input
                type="number"
                min={MIN_SLA_DAYS}
                max={MAX_SLA_DAYS}
                value={editingPatch.onTimeSlaDays ?? globalPolicy.onTimeSlaDays}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v >= MIN_SLA_DAYS && v <= MAX_SLA_DAYS) {
                    setEditingPatch((prev) => ({ ...prev, onTimeSlaDays: v }));
                  }
                }}
              />
            </div>
            <div>
              <Label>Min Request (USD)</Label>
              <Input
                type="number"
                min={MIN_AMOUNT}
                max={MAX_AMOUNT}
                value={editingPatch.minRequest ?? globalPolicy.defaultMinRequest}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v >= MIN_AMOUNT) {
                    setEditingPatch((prev) => ({ ...prev, minRequest: v }));
                  }
                }}
              />
            </div>
            <div>
              <Label>Max Request (USD)</Label>
              <Input
                type="number"
                min={MIN_AMOUNT}
                max={MAX_AMOUNT}
                value={editingPatch.maxRequest ?? globalPolicy.defaultMaxRequest}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v >= MIN_AMOUNT) {
                    setEditingPatch((prev) => ({ ...prev, maxRequest: v }));
                  }
                }}
              />
            </div>
            <div>
              <Label>Processing Fee (bps)</Label>
              <Input
                type="number"
                min={MIN_FEE_BPS}
                max={MAX_FEE_BPS}
                value={editingPatch.processingFeeBps ?? globalPolicy.defaultProcessingFeeBps}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v >= MIN_FEE_BPS) {
                    setEditingPatch((prev) => ({ ...prev, processingFeeBps: v }));
                  }
                }}
              />
              <span className="text-xs text-muted-foreground">(100 = 1%)</span>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:justify-between">
            <div>
              {editingTenant && overrides.some((o) => o.tenantId === editingTenant) && (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-destructive"
                  onClick={() => setConfirmResetTenant(editingTenant)}
                >
                  <RotateCcw className="mr-1 h-3.5 w-3.5" /> Reset to Global
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEditingTenant(null);
                  setEditingPatch({});
                }}
              >
                Cancel
              </Button>
              <Button type="button" onClick={onSaveTenant}>
                <CheckCircle2 className="mr-1 h-4 w-4" /> Save Tenant Policy
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Save global confirmation */}
      <AlertDialog open={confirmGlobalOpen} onOpenChange={setConfirmGlobalOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apply Global Payout Defaults?</AlertDialogTitle>
            <AlertDialogDescription>
              Updates platform-wide defaults (SLA: {globalPolicy.onTimeSlaDays}d, Fee: {globalPolicy.defaultProcessingFeeBps}bps) for all non-overridden tenants.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onSaveGlobal}>Confirm Defaults</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Reset tenant override confirmation */}
      <AlertDialog open={confirmResetTenant !== null} onOpenChange={(o) => !o && setConfirmResetTenant(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset Override for {confirmResetTenant ? getTenantName(confirmResetTenant) : ""}?</AlertDialogTitle>
            <AlertDialogDescription>
              Removes the custom payout policy override so this tenant reverts immediately to platform global defaults.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => confirmResetTenant && onResetTenant(confirmResetTenant)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Reset to Global
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}