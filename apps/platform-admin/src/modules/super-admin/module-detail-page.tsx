"use client";

import { useMemo, useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { moduleRegistry } from "@/lib/platform/module-registry";
import { useKillSwitches, toggleKillSwitch } from "@/lib/platform/module-kill-switch-store";
import { useTenants, updateTenant } from "@/lib/platform/tenant-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { recordAudit } from "@/lib/platform/console-store";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  Blocks,
  ShieldAlert,
  ShieldCheck,
  Building2,
  GitBranch,
  LayoutGrid,
  ArrowLeft,
  Lock,
} from "lucide-react";

export function ModuleDetailPage({ params }: { params?: Record<string, string> }) {
  const { navigate, user } = usePlatform();
  const [confirmKillSwitchOpen, setConfirmKillSwitchOpen] = useState(false);
  const allModules = moduleRegistry.getAll();
  const moduleId = params?.module;
  const selectedModule = useMemo(
    () => (moduleId ? allModules.find((m) => m.manifest.id === moduleId) : undefined) ?? allModules[0],
    [allModules, moduleId],
  );

  const activeId = selectedModule?.manifest.id ?? "";
  const activeName = selectedModule?.manifest.name ?? "Unknown Module";
  const killSwitches = useKillSwitches();
  const killSwitchRecord = killSwitches.find((k) => k.moduleId === activeId);
  const fleetDisabled = killSwitchRecord?.disabled ?? false;

  const tenants = useTenants();
  const nonPlatformTenants = useMemo(() => tenants.filter((t) => t.id !== "platform"), [tenants]);
  const entitledCount = useMemo(
    () => nonPlatformTenants.filter((t) => t.enabledModules.includes(activeId)).length,
    [nonPlatformTenants, activeId],
  );

  const handleToggleKillSwitch = (reason?: string) => {
    if (!selectedModule) return;
    const nextDisabled = !fleetDisabled;
    const res = toggleKillSwitch(activeId, activeName, nextDisabled, {
      id: user.id,
      name: user.name,
    });
    recordAudit({
      actor: user.name,
      action: nextDisabled ? "module.kill_switch_engaged" : "module.kill_switch_released",
      target: activeId,
      severity: nextDisabled ? "critical" : "info",
      detail: `${nextDisabled ? "Engaged" : "Released"} fleet kill switch for ${activeName}${reason ? ` — reason: ${reason}` : ""}`,
    });
    toast({ title: res.title, description: res.description });
  };

  const handleToggleTenantEntitlement = (tenantId: string, currentlyEnabled: boolean) => {
    const target = tenants.find((t) => t.id === tenantId);
    if (!target || !selectedModule) return;
    const nextModules = currentlyEnabled
      ? target.enabledModules.filter((id) => id !== activeId)
      : Array.from(new Set([...target.enabledModules, activeId]));
    updateTenant(tenantId, { enabledModules: nextModules });
    recordAudit({
      actor: user.name,
      action: currentlyEnabled ? "module.tenant_revoked" : "module.tenant_granted",
      target: `${tenantId}:${activeId}`,
      severity: currentlyEnabled ? "warning" : "info",
      detail: `${currentlyEnabled ? "Revoked" : "Granted"} module ${activeName} (${activeId}) for ${target.name}`,
    });
    toast({
      title: currentlyEnabled ? "Entitlement revoked" : "Entitlement granted",
      description: `${activeName} ${currentlyEnabled ? "disabled" : "enabled"} for ${target.name}.`,
    });
  };

  const manifest = selectedModule?.manifest;
  const widgets = selectedModule?.widgets ?? [];
  const routes = selectedModule?.routes ?? [];
  const permissions = manifest?.permissions ?? [];
  const dependencies = manifest?.dependencies ?? [];

  return (
    <Page>
      <PageHeader
        title={manifest ? manifest.name : "Module Governance"}
        description={
          manifest?.description ||
          "Inspect module capabilities, fleet kill switches, dependencies, and per-tenant entitlements."
        }
        icon={Blocks}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => navigate("module-catalog")}>
              <ArrowLeft className="me-1.5 h-3.5 w-3.5" />
              All Modules
            </Button>
            {selectedModule && (
              <Button
                size="sm"
                variant={fleetDisabled ? "default" : "destructive"}
                onClick={() => setConfirmKillSwitchOpen(true)}
              >
                {fleetDisabled ? (
                  <>
                    <ShieldCheck className="me-1.5 h-3.5 w-3.5" />
                    Release Kill Switch
                  </>
                ) : (
                  <>
                    <ShieldAlert className="me-1.5 h-3.5 w-3.5" />
                    Engage Kill Switch
                  </>
                )}
              </Button>
            )}
          </div>
        }
      />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Fleet State"
            value={fleetDisabled ? "Kill-Switched" : "Operational"}
            icon={fleetDisabled ? ShieldAlert : ShieldCheck}
            tone={fleetDisabled ? "negative" : "positive"}
          />
          <MetricCard
            label="Entitled Tenants"
            value={`${entitledCount}/${nonPlatformTenants.length}`}
            icon={Building2}
          />
          <MetricCard label="Widgets & Routes" value={`${widgets.length} / ${routes.length}`} icon={LayoutGrid} />
          <MetricCard label="Permissions" value={permissions.length} icon={Lock} />
        </div>

        <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
          <Card>
            <CardHeader className="pb-2">
              <span className="text-sm font-medium">Module Catalog ({allModules.length})</span>
            </CardHeader>
            <CardContent className="max-h-[600px] space-y-1.5 overflow-y-auto">
              {allModules.map((m) => {
                const isSelected = m.manifest.id === activeId;
                const isKilled = killSwitches.some((k) => k.moduleId === m.manifest.id && k.disabled);
                const ModIcon = m.manifest.icon ?? Blocks;
                return (
                  <button
                    key={m.manifest.id}
                    type="button"
                    onClick={() => navigate("module-detail", { module: m.manifest.id })}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-start transition-colors",
                      isSelected
                        ? "border-primary/50 bg-primary/10 text-foreground"
                        : "border-border bg-card hover:bg-muted/50",
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ModIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium">{m.manifest.name}</p>
                        <p className="truncate font-mono text-[10px] text-muted-foreground">{m.manifest.id}</p>
                      </div>
                    </div>
                    {isKilled && (
                      <Badge variant="destructive" className="shrink-0 text-[9px]">
                        OFF
                      </Badge>
                    )}
                  </button>
                );
              })}
            </CardContent>
          </Card>

          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">{activeName}</span>
                      <Badge variant="outline" className="font-mono text-[10px] tabular-nums">
                        v{manifest?.version ?? "1.0.0"}
                      </Badge>
                      {manifest?.category && (
                        <Badge variant="secondary" className="text-[10px] capitalize">
                          {manifest.category}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-muted-foreground">{activeId}</p>
                  </div>
                  <StatusBadge tone={fleetDisabled ? "danger" : "success"}>
                    {fleetDisabled ? "Fleet Disabled" : "Fleet Active"}
                  </StatusBadge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {fleetDisabled && (
                  <div className="rounded-md border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                    <p className="font-semibold">Fleet Kill Switch Engaged</p>
                    <p className="mt-0.5">
                      Disabled by {killSwitchRecord?.disabledBy ?? "Platform Admin"}
                      {killSwitchRecord?.disabledAt
                        ? ` on ${new Date(killSwitchRecord.disabledAt).toLocaleString()}`
                        : ""}
                      . Release the kill switch above to restore access across tenants.
                    </p>
                  </div>
                )}

                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-md border bg-muted/30 p-3">
                    <div className="flex items-center gap-1.5 text-xs font-medium">
                      <GitBranch className="h-3.5 w-3.5 text-muted-foreground" />
                      Dependencies ({dependencies.length})
                    </div>
                    {dependencies.length === 0 ? (
                      <p className="mt-2 text-xs text-muted-foreground">No upstream module dependencies.</p>
                    ) : (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {dependencies.map((dep) => (
                          <button
                            key={dep}
                            type="button"
                            onClick={() => navigate("module-detail", { module: dep })}
                            className="rounded border bg-background px-2 py-0.5 font-mono text-[11px] hover:bg-muted"
                          >
                            {dep}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-md border bg-muted/30 p-3">
                    <div className="flex items-center gap-1.5 text-xs font-medium">
                      <LayoutGrid className="h-3.5 w-3.5 text-muted-foreground" />
                      Supported Applications & Capabilities
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {(manifest?.supportedApplications ?? ["super-admin"]).map((app) => (
                        <Badge key={app} variant="outline" className="font-mono text-[10px]">
                          {app}
                        </Badge>
                      ))}
                      {(manifest?.capabilities ?? []).map((cap) => (
                        <Badge key={cap} variant="secondary" className="text-[10px]">
                          {cap}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </div>

                {widgets.length > 0 && (
                  <div>
                    <p className="mb-2 text-xs font-medium text-muted-foreground">
                      Registered Widgets ({widgets.length})
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {widgets.map((w) => (
                        <div key={w.id} className="rounded-md border bg-card p-2.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium">{w.title}</span>
                            <Badge variant="outline" className="font-mono text-[9px] tabular-nums">
                              {w.defaultSize.w}x{w.defaultSize.h}
                            </Badge>
                          </div>
                          <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                            {w.id} · {w.category}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {permissions.length > 0 && (
                  <div>
                    <p className="mb-2 text-xs font-medium text-muted-foreground">
                      Declared Permissions ({permissions.length})
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {permissions.map((perm) => (
                        <Badge key={perm.id} variant="outline" className="font-mono text-[10px]">
                          {perm.id}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">Per-Tenant Entitlements</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {entitledCount} of {nonPlatformTenants.length} enabled
                  </span>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                {nonPlatformTenants.map((t) => {
                  const isEntitled = t.enabledModules.includes(activeId);
                  return (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-3 rounded-md border px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium">{t.name}</span>
                          <Badge variant="outline" className="text-[10px] capitalize">
                            {t.plan}
                          </Badge>
                        </div>
                        <p className="font-mono text-[10px] text-muted-foreground">
                          {t.domain} · rollout {t.moduleRollout[activeId] ?? (isEntitled ? 100 : 0)}%
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs"
                          onClick={() => navigate("tenant-detail", { tenant: t.id })}
                        >
                          Inspect Tenant
                        </Button>
                        <span className="text-xs text-muted-foreground">
                          {isEntitled ? "Enabled" : "Disabled"}
                        </span>
                        <Switch
                          checked={isEntitled}
                          aria-label={`Toggle ${activeName} for ${t.name}`}
                          onCheckedChange={() => handleToggleTenantEntitlement(t.id, isEntitled)}
                        />
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>
        </div>
      </PageContent>

      <SensitiveActionDialog
        open={confirmKillSwitchOpen}
        onOpenChange={setConfirmKillSwitchOpen}
        actionKey={fleetDisabled ? "module.kill_switch_release" : "module.kill_switch_engage"}
        title={
          fleetDisabled
            ? `Release fleet kill switch for ${activeName}`
            : `Engage fleet kill switch for ${activeName}`
        }
        consequence={
          fleetDisabled
            ? `Restores ${activeName} routes and widgets across all ${entitledCount} entitled tenant workspaces.`
            : `Immediately disables ${activeName} across all ${entitledCount} entitled tenants fleet-wide and logs an emergency governance event.`
        }
        blastRadius={[
          `${entitledCount} entitled tenant workspace(s) affected`,
          fleetDisabled ? "Module routes and widgets re-enabled" : "Module routes and widgets blocked fleet-wide",
        ]}
        confirmPhrase={fleetDisabled ? undefined : activeId}
        requireReason
        onExecute={(reason) => {
          handleToggleKillSwitch(reason);
          setConfirmKillSwitchOpen(false);
        }}
      />
    </Page>
  );
}