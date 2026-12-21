"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  CopyPlus,
  GitCompare,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePlatform } from "@/lib/platform/platform-context";
import { toast } from "@/hooks/use-toast";
import {
  cloneGoldenBlueprintToBrand,
  reconcileSiblingDrift,
  useEnterpriseFleet,
} from "@/lib/platform/enterprise-fleet-store";
import { computeConfigDrift } from "@/lib/platform/enterprise-fleet-logic";

export function TenantBlueprintsPage() {
  const { user, navigate } = usePlatform();
  const { blueprints, holdingGroups } = useEnterpriseFleet();

  const [cloneBlueprintId, setCloneBlueprintId] = useState<string | null>(null);
  const [brandName, setBrandName] = useState("");
  const [slug, setSlug] = useState("");
  const [holdingGroupName, setHoldingGroupName] = useState(
    holdingGroups[0]?.name ?? "Apex Quantitative Holdings",
  );

  const driftAnalysis = useMemo(() => {
    let totalSiblings = 0;
    let driftedSiblings = 0;
    let criticalDrifts = 0;
    const rows = blueprints.map((bp) => {
      const siblingDiffs = bp.siblings.map((sib) => {
        totalSiblings += 1;
        const diffs = computeConfigDrift(bp.goldenConfig, sib.currentConfig);
        if (diffs.length > 0) driftedSiblings += 1;
        criticalDrifts += diffs.filter((d) => d.severity === "critical").length;
        return { sibling: sib, diffs };
      });
      return { blueprint: bp, siblingDiffs };
    });
    return { rows, totalSiblings, driftedSiblings, criticalDrifts };
  }, [blueprints]);

  const handleClone = () => {
    if (!cloneBlueprintId || !brandName.trim() || !slug.trim()) {
      toast({
        title: "Missing sister brand details",
        description: "Provide the new sister brand name and subdomain slug.",
        variant: "destructive",
      });
      return;
    }
    const created = cloneGoldenBlueprintToBrand(
      cloneBlueprintId,
      { brandName, slug, holdingGroupName },
      user.name,
    );
    if (!created) return;
    toast({
      title: "Sister brand cloned from Golden Blueprint",
      description: `${created.name} (${created.domain}) created with 0 config drift.`,
    });
    setBrandName("");
    setSlug("");
    setCloneBlueprintId(null);
  };

  const handleReconcile = (blueprintId: string, tenantId: string, tenantName: string) => {
    reconcileSiblingDrift(blueprintId, tenantId, user.name);
    toast({
      title: "Configuration drift reconciled",
      description: `${tenantName} synchronized back to golden blueprint parameters.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Golden Blueprint Cloning & Config Drift Detector"
        description="Clone a verified golden prop-firm template—challenge catalog, drawdown caps, KYC, checkout stack, email templates, and RBAC—to launch sister brands in minutes and eliminate sibling drift."
        icon={GitCompare}
        actions={
          <Button
            size="sm"
            onClick={() => {
              if (blueprints[0]) setCloneBlueprintId(blueprints[0].id);
            }}
          >
            <CopyPlus className="me-1.5 h-3.5 w-3.5" />
            Clone Golden Blueprint
          </Button>
        }
      />

      <PageContent>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Golden Blueprints"
            value={blueprints.length}
            deltaLabel="Versioned canonical templates"
            icon={CopyPlus}
          />
          <MetricCard
            label="Tracked Sibling Brands"
            value={driftAnalysis.totalSiblings}
            deltaLabel="Linked across holding groups"
            icon={GitCompare}
          />
          <MetricCard
            label="Drifted Siblings"
            value={driftAnalysis.driftedSiblings}
            deltaLabel="Deviating from golden template"
            icon={ShieldAlert}
            tone={driftAnalysis.driftedSiblings > 0 ? "warning" : "positive"}
          />
          <MetricCard
            label="Critical Risk Drifts"
            value={driftAnalysis.criticalDrifts}
            deltaLabel="Drawdown / payout split mismatches"
            icon={CheckCircle2}
            tone={driftAnalysis.criticalDrifts > 0 ? "negative" : "positive"}
          />
        </div>

        {driftAnalysis.rows.map(({ blueprint, siblingDiffs }) => (
          <Card key={blueprint.id}>
            <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-base">{blueprint.name}</CardTitle>
                  <StatusBadge tone="info">v{blueprint.version}</StatusBadge>
                  <StatusBadge tone="muted">{blueprint.assetFocus}</StatusBadge>
                </div>
                <CardDescription className="mt-1">
                  Source Golden Tenant: {blueprint.sourceTenantName} · Daily DD {blueprint.goldenConfig.dailyDrawdownLimitPct}% / Max DD {blueprint.goldenConfig.maxDrawdownLimitPct}% · Split Cap {blueprint.goldenConfig.payoutSplitCapPct}% · KYC {blueprint.goldenConfig.kycProvider}
                </CardDescription>
              </div>
              <Button size="sm" variant="outline" onClick={() => setCloneBlueprintId(blueprint.id)}>
                <CopyPlus className="me-1.5 h-3.5 w-3.5" />
                Launch Sister Brand
              </Button>
            </CardHeader>

            <CardContent className="space-y-4">
              {siblingDiffs.map(({ sibling, diffs }) => (
                <div key={sibling.tenantId} className="rounded-lg border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">{sibling.tenantName}</span>
                        <span className="text-xs text-muted-foreground">({sibling.holdingGroupName})</span>
                        <StatusBadge tone={diffs.length === 0 ? "success" : diffs.some((d) => d.severity === "critical") ? "danger" : "warning"}>
                          {diffs.length === 0 ? "In Sync" : `${diffs.length} Drift Field${diffs.length > 1 ? "s" : ""}`}
                        </StatusBadge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Last reconciled: {new Date(sibling.lastReconciledAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button variant="ghost" size="sm" onClick={() => navigate("tenants")}>
                        Open Tenant
                      </Button>
                      <Button
                        size="sm"
                        variant={diffs.length > 0 ? "default" : "outline"}
                        disabled={diffs.length === 0}
                        onClick={() => handleReconcile(blueprint.id, sibling.tenantId, sibling.tenantName)}
                      >
                        <RefreshCw className="me-1.5 h-3.5 w-3.5" />
                        Reconcile Drift
                      </Button>
                    </div>
                  </div>

                  {diffs.length > 0 ? (
                    <div className="mt-3">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Configuration Field</TableHead>
                            <TableHead>Golden Blueprint Value</TableHead>
                            <TableHead>Sibling Current Value</TableHead>
                            <TableHead>Severity</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {diffs.map((d) => (
                            <TableRow key={d.key}>
                              <TableCell className="font-medium">{d.label}</TableCell>
                              <TableCell className="font-mono text-xs text-emerald-700 dark:text-emerald-400">
                                {d.goldenValue}
                              </TableCell>
                              <TableCell className="font-mono text-xs text-rose-700 dark:text-rose-400">
                                {d.siblingValue}
                              </TableCell>
                              <TableCell>
                                <StatusBadge tone={d.severity === "critical" ? "danger" : d.severity === "warning" ? "warning" : "info"}>
                                  {d.severity}
                                </StatusBadge>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  ) : null}
                </div>
              ))}
            </CardContent>
          </Card>
        ))}
      </PageContent>

      <Dialog open={!!cloneBlueprintId} onOpenChange={(o) => !o && setCloneBlueprintId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Clone Golden Blueprint to Sister Brand</DialogTitle>
            <DialogDescription>
              Provinces a new onboarding tenant with identical challenge catalog, risk caps, checkout stack, and RBAC template.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="bp-brand">New Sister Brand Name</Label>
              <Input
                id="bp-brand"
                placeholder="e.g. Alpha Futures MENA"
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="bp-slug">Subdomain Slug</Label>
              <Input
                id="bp-slug"
                placeholder="alpha-mena"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="bp-hg">Parent Holding Group</Label>
              <Input
                id="bp-hg"
                value={holdingGroupName}
                onChange={(e) => setHoldingGroupName(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCloneBlueprintId(null)}>Cancel</Button>
            <Button onClick={handleClone}>Clone & Provision</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
