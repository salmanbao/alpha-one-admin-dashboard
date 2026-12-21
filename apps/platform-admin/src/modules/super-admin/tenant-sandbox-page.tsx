"use client";

import { useState } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  CheckCircle2,
  FlaskConical,
  GitCompare,
  Plus,
  Rocket,
  ShieldCheck,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";

interface SandboxEnvironment {
  id: string;
  tenantId: string;
  tenantName: string;
  sandboxHost: string;
  prodHost: string;
  snapshotVersion: string;
  status: "ready" | "diff_pending" | "promoted";
  lastSyncedAt: string;
  diffs: Array<{ area: string; prodValue: string; sandboxValue: string }>;
}

const INITIAL_SANDBOXES: SandboxEnvironment[] = [
  {
    id: "SBX-ALPHA",
    tenantId: "tenant-alpha",
    tenantName: "Alpha Capital Markets",
    sandboxHost: "sandbox.apexmarkets.io",
    prodHost: "app.apexmarkets.io",
    snapshotVersion: "snap-2026.12.16-r3",
    status: "diff_pending",
    lastSyncedAt: "2h ago",
    diffs: [
      {
        area: "2-Step Prime 100K Target",
        prodValue: "Phase 1: 8% / Phase 2: 5% · $549",
        sandboxValue: "Phase 1: 8% / Phase 2: 4% · $499 (Holiday Promo)",
      },
      {
        area: "XAUUSD News Embargo",
        prodValue: "±2 min high-impact window",
        sandboxValue: "±5 min high-impact window (Funded only)",
      },
      {
        area: "Funded Contract Template",
        prodValue: "FTA-2026.3",
        sandboxValue: "FTA-2026.4-REV2 (W-8BEN-E auto-gate)",
      },
    ],
  },
  {
    id: "SBX-BETA",
    tenantId: "tenant-beta",
    tenantName: "Beta Funded LLC",
    sandboxHost: "sandbox.betafunded.com",
    prodHost: "portal.betafunded.com",
    snapshotVersion: "snap-2026.12.15-r1",
    status: "ready",
    lastSyncedAt: "1d ago",
    diffs: [
      {
        area: "Futures 50K EOD Trailing DD",
        prodValue: "$2,000 EOD",
        sandboxValue: "$2,500 EOD + Lock at Origin",
      },
    ],
  },
];

export function TenantSandboxPage() {
  const { user } = usePlatform();
  const [sandboxes, setSandboxes] = useState<SandboxEnvironment[]>(INITIAL_SANDBOXES);
  const [selectedId, setSelectedId] = useState<string>(INITIAL_SANDBOXES[0].id);
  const [promoteOpen, setPromoteOpen] = useState(false);
  const [secondApproverConfirmed, setSecondApproverConfirmed] = useState(false);
  const [newTenantChoice, setNewTenantChoice] = useState("Delta Institutional Futures");

  const activeSandbox = sandboxes.find((s) => s.id === selectedId) ?? sandboxes[0];

  const handleProvisionMirror = () => {
    const slug = newTenantChoice.toLowerCase().replace(/[^a-z0-9]+/g, "");
    const created: SandboxEnvironment = {
      id: `SBX-${slug.slice(0, 5).toUpperCase()}`,
      tenantId: `tenant-${slug.slice(0, 8)}`,
      tenantName: newTenantChoice,
      sandboxHost: `sandbox.${slug.slice(0, 12)}.io`,
      prodHost: `app.${slug.slice(0, 12)}.io`,
      snapshotVersion: `snap-${new Date().toISOString().slice(0, 10)}-r1`,
      status: "ready",
      lastSyncedAt: "Just now",
      diffs: [
        {
          area: "Baseline Clone",
          prodValue: "In sync with Production snapshot",
          sandboxValue: "Ready for safe staging edits",
        },
      ],
    };
    setSandboxes((prev) => [created, ...prev.filter((s) => s.tenantName !== created.tenantName)]);
    setSelectedId(created.id);
    recordAudit({
      actor: user.name,
      action: "sandbox.provision",
      target: created.id,
      severity: "info",
      detail: `Provisioned mirrored sandbox ${created.sandboxHost} for ${created.tenantName}.`,
    });
    toast({
      title: `Sandbox Provisioned (${created.sandboxHost})`,
      description: `Isolated database & simulated bridge clone ready for ${created.tenantName}.`,
    });
  };

  const handlePromoteToProduction = () => {
    if (!secondApproverConfirmed) {
      toast({
        title: "Four-eyes sign-off required",
        description: "Confirm peer reviewer verification before promoting sandbox config to production.",
        variant: "destructive",
      });
      return;
    }
    setSandboxes((prev) =>
      prev.map((s) =>
        s.id === activeSandbox.id
          ? { ...s, status: "promoted", lastSyncedAt: "Promoted just now" }
          : s,
      ),
    );
    emitLifecycle({
      entity: { kind: "sandbox", id: activeSandbox.id },
      name: "sandbox.promoted",
      actor: "platform-admin",
      payload: {
        tenantId: activeSandbox.tenantId,
        sandboxHost: activeSandbox.sandboxHost,
        prodHost: activeSandbox.prodHost,
        diffCount: activeSandbox.diffs.length,
        actorName: user.name,
      },
      key: `promote:${activeSandbox.id}:${activeSandbox.snapshotVersion}`,
    });
    recordAudit({
      actor: user.name,
      action: "sandbox.promote_to_prod",
      target: activeSandbox.id,
      severity: "warning",
      detail: `Four-eyes promoted ${activeSandbox.diffs.length} config changes to ${activeSandbox.prodHost}.`,
    });
    toast({
      title: `Promoted to Production (${activeSandbox.prodHost})`,
      description: `Applied ${activeSandbox.diffs.length} validated configuration change(s) with rollback snapshot saved.`,
    });
    setSecondApproverConfirmed(false);
    setPromoteOpen(false);
  };

  return (
    <Page>
      <PageHeader
        title="Tenant Sandbox & Staging Promotion Manager"
        description="Provision isolated staging mirrors (sandbox.<tenant>) so prop firms can safely test challenge pricing, risk rules, and email templates before four-eyes promotion to production."
      />
      <PageContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Active Tenant Sandboxes"
            value={String(sandboxes.length)}
            deltaLabel="Isolated DB + simulated bridge feed"
            icon={FlaskConical}
          />
          <MetricCard
            label="Pending Production Diffs"
            value={String(sandboxes.filter((s) => s.status === "diff_pending").length)}
            deltaLabel="Awaiting four-eyes promotion sign-off"
            icon={GitCompare}
          />
          <MetricCard
            label="Zero-Downtime Rollbacks"
            value="100%"
            deltaLabel="Immutable pre-promotion snapshots"
            tone="positive"
            icon={ShieldCheck}
          />
          <MetricCard
            label="Promoted This Week"
            value={String(sandboxes.filter((s) => s.status === "promoted").length + 4)}
            deltaLabel="All bridge schemas verified"
            tone="positive"
            icon={Rocket}
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Sandbox Inventory + Quick Provision */}
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle className="text-base">Mirrored Sandbox Environments</CardTitle>
              <CardDescription>Select a tenant staging mirror to inspect its config diff.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="space-y-2">
                {sandboxes.map((sbx) => (
                  <button
                    key={sbx.id}
                    type="button"
                    onClick={() => setSelectedId(sbx.id)}
                    className={`w-full rounded-lg border p-3 text-left transition ${
                      sbx.id === activeSandbox.id
                        ? "border-primary bg-primary/5"
                        : "border-border hover:bg-muted/30"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{sbx.tenantName}</span>
                      <Badge
                        variant={
                          sbx.status === "promoted"
                            ? "default"
                            : sbx.status === "diff_pending"
                              ? "secondary"
                              : "outline"
                        }
                        className="font-mono text-[10px]"
                      >
                        {sbx.status.replace("_", " ").toUpperCase()}
                      </Badge>
                    </div>
                    <div className="mt-1 font-mono text-[10.5px] text-muted-foreground">
                      {sbx.sandboxHost} → {sbx.prodHost}
                    </div>
                    <div className="mt-1 text-[10.5px] text-muted-foreground">
                      {sbx.snapshotVersion} · Synced {sbx.lastSyncedAt}
                    </div>
                  </button>
                ))}
              </div>

              <div className="space-y-2 border-t border-border pt-3">
                <Label className="text-xs">Clone New Staging Mirror</Label>
                <div className="flex gap-2">
                  <Select value={newTenantChoice} onValueChange={setNewTenantChoice}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Delta Institutional Futures">
                        Delta Institutional Futures
                      </SelectItem>
                      <SelectItem value="Gamma Starter Prop">Gamma Starter Prop</SelectItem>
                      <SelectItem value="Omega Prop Capital">Omega Prop Capital</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button size="sm" className="shrink-0" onClick={handleProvisionMirror}>
                    <Plus className="me-1 h-3.5 w-3.5" />
                    Clone
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Side-by-Side Config Diff & Promotion Panel */}
          <Card className="lg:col-span-7">
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <GitCompare className="h-4 w-4 text-primary" />
                  Config Diff · {activeSandbox.tenantName}
                </CardTitle>
                <CardDescription>
                  Comparing <span className="font-mono">{activeSandbox.sandboxHost}</span> against{" "}
                  <span className="font-mono">{activeSandbox.prodHost}</span>.
                </CardDescription>
              </div>
              <Button
                size="sm"
                disabled={activeSandbox.status === "promoted"}
                onClick={() => setPromoteOpen(true)}
              >
                {activeSandbox.status === "promoted" ? (
                  <>
                    <CheckCircle2 className="me-1.5 h-3.5 w-3.5" />
                    Promoted
                  </>
                ) : (
                  <>
                    <Rocket className="me-1.5 h-3.5 w-3.5" />
                    Promote to Production
                  </>
                )}
              </Button>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {activeSandbox.diffs.map((d) => (
                <div key={d.area} className="rounded-lg border border-border overflow-hidden">
                  <div className="border-b border-border bg-muted/40 px-3 py-2 font-semibold text-foreground">
                    {d.area}
                  </div>
                  <div className="grid sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-border">
                    <div className="p-3 bg-muted/10">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Production (Current)
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-muted-foreground">
                        {d.prodValue}
                      </div>
                    </div>
                    <div className="p-3 bg-emerald-500/[0.04]">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        Sandbox (Staged)
                      </div>
                      <div className="mt-1 font-mono text-[11px] font-medium text-foreground">
                        {d.sandboxValue}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* Four-Eyes Promotion Confirmation Dialog */}
        <Dialog open={promoteOpen} onOpenChange={setPromoteOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Four-Eyes Sandbox Promotion · {activeSandbox.tenantName}</DialogTitle>
              <DialogDescription>
                Promote {activeSandbox.diffs.length} staged change(s) from {activeSandbox.sandboxHost} to{" "}
                {activeSandbox.prodHost}.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-xs">
              <label className="flex items-start gap-2 rounded-lg border border-border bg-muted/20 p-3 cursor-pointer">
                <Checkbox
                  checked={secondApproverConfirmed}
                  onCheckedChange={(v) => setSecondApproverConfirmed(Boolean(v))}
                  className="mt-0.5"
                />
                <span>
                  I confirm peer engineering &amp; tenant owner sign-off has been recorded and an automated rollback snapshot will be preserved.
                </span>
              </label>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setPromoteOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handlePromoteToProduction}>Execute Production Promotion</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}
