"use client";

import { useMemo } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  GitBranch,
  Pin,
  RotateCcw,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  moveTenantReleaseRing,
  useEnterpriseFleet,
  type ReleaseRingName,
} from "@/lib/platform/enterprise-fleet-store";
import { evaluateReleaseRingGate } from "@/lib/platform/enterprise-fleet-logic";

const RING_LABELS: Record<ReleaseRingName, string> = {
  canary_5: "Canary (5%)",
  early_20: "Early Adopter (20%)",
  ga_standard: "GA Standard",
  enterprise_lts: "Enterprise LTS Pinned",
};

const NEXT_RING: Partial<Record<ReleaseRingName, ReleaseRingName>> = {
  canary_5: "early_20",
  early_20: "ga_standard",
};

export function ReleaseRingsPage() {
  const { user } = usePlatform();
  const { releaseRings } = useEnterpriseFleet();

  const evaluated = useMemo(
    () =>
      releaseRings.map((rec) => ({
        rec,
        gate: evaluateReleaseRingGate({
          errorRatePct: rec.errorRatePct,
          p95LatencyMs: rec.p95LatencyMs,
        }),
      })),
    [releaseRings],
  );

  const summary = useMemo(() => {
    const ltsCount = releaseRings.filter((r) => r.ring === "enterprise_lts").length;
    const canaryCount = releaseRings.filter((r) => r.ring === "canary_5" || r.ring === "early_20").length;
    const blockedCount = evaluated.filter((x) => !x.gate.canPromote).length;
    return { ltsCount, canaryCount, blockedCount };
  }, [releaseRings, evaluated]);

  const handlePromote = (id: string, tenantName: string, currentRing: ReleaseRingName) => {
    const target = NEXT_RING[currentRing];
    if (!target) return;
    moveTenantReleaseRing(id, target, user.name, "Passed automated canary error-rate & P95 SLO gate");
    toast({
      title: `Promoted ${tenantName} to ${RING_LABELS[target]}`,
      description: "Portal bundle and API schema cohort updated cleanly.",
    });
  };

  const handleRollback = (id: string, tenantName: string) => {
    moveTenantReleaseRing(id, "enterprise_lts", user.name, "1-click emergency rollback to verified LTS version");
    toast({
      title: `Rolled back ${tenantName} to Enterprise LTS`,
      description: "Pinned to v4.8.2-lts to restore 99.99% stability.",
    });
  };

  return (
    <Page>
      <PageHeader
        title="Tenant UI/API Version Pinning & Canary Rollout Rings"
        description="Assign prop firms to staged rollout cohorts (Canary 5% → Early Adopter 20% → GA → Enterprise LTS Pinned) with automated error-rate promotion gates and 1-click rollback."
        icon={GitBranch}
      />

      <PageContent>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Managed Tenant Fleet"
            value={releaseRings.length}
            deltaLabel="Active UI & API ring assignments"
            icon={GitBranch}
          />
          <MetricCard
            label="Enterprise LTS Pinned"
            value={summary.ltsCount}
            deltaLabel="Protected during high-volume promos"
            icon={Pin}
            tone="positive"
          />
          <MetricCard
            label="Canary / Early Cohorts"
            value={summary.canaryCount}
            deltaLabel="Validating v4.10.0-rc3"
            icon={ArrowUpRight}
          />
          <MetricCard
            label="Promotion Gate Halts"
            value={summary.blockedCount}
            deltaLabel="Error rate >0.50% or P95 >350ms"
            icon={AlertTriangle}
            tone={summary.blockedCount > 0 ? "negative" : "positive"}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tenant Rollout Ring Matrix & Live Canary Gate</CardTitle>
            <CardDescription>
              Automatic gate blocks ring promotion whenever a tenant&apos;s live error rate exceeds 0.50% or P95 API latency breaches 350ms.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tenant</TableHead>
                  <TableHead>Rollout Cohort</TableHead>
                  <TableHead>Pinned Versions</TableHead>
                  <TableHead className="text-right">Live Telemetry</TableHead>
                  <TableHead>SLO Gate</TableHead>
                  <TableHead className="text-right">Release Controls</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {evaluated.map(({ rec, gate }) => (
                  <TableRow key={rec.id}>
                    <TableCell>
                      <div className="font-medium">{rec.tenantName}</div>
                      <div className="text-xs text-muted-foreground">
                        {rec.pinnedUntil ? `LTS Freeze until ${rec.pinnedUntil}` : `Updated ${rec.lastUpdatedAt}`}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="w-44">
                        <Select
                          value={rec.ring}
                          onValueChange={(val) => {
                            moveTenantReleaseRing(
                              rec.id,
                              val as ReleaseRingName,
                              user.name,
                              "Manual cohort assignment from Release Rings console",
                            );
                            toast({
                              title: `Reassigned ${rec.tenantName}`,
                              description: `Cohort changed to ${RING_LABELS[val as ReleaseRingName]}.`,
                            });
                          }}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="canary_5">Canary (5%)</SelectItem>
                            <SelectItem value="early_20">Early Adopter (20%)</SelectItem>
                            <SelectItem value="ga_standard">GA Standard</SelectItem>
                            <SelectItem value="enterprise_lts">Enterprise LTS Pinned</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs tabular-nums">
                      <div>Portal: {rec.traderPortalVersion}</div>
                      <div className="text-muted-foreground">API: {rec.apiSchemaVersion}</div>
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">
                      <div className={rec.errorRatePct > 0.5 ? "font-semibold text-rose-600" : "text-emerald-600"}>
                        Err: {rec.errorRatePct.toFixed(2)}%
                      </div>
                      <div className="text-muted-foreground">P95: {rec.p95LatencyMs}ms</div>
                    </TableCell>
                    <TableCell>
                      {gate.canPromote ? (
                        <StatusBadge tone="success">
                          <CheckCircle2 className="mr-1 h-3 w-3" />
                          Gate Passing
                        </StatusBadge>
                      ) : (
                        <div>
                          <StatusBadge tone="danger">Gate Blocked</StatusBadge>
                          <div className="mt-1 max-w-48 text-[11px] text-rose-600 dark:text-rose-400">
                            {gate.blockedReason}
                          </div>
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        {NEXT_RING[rec.ring] ? (
                          <Button
                            size="sm"
                            disabled={!gate.canPromote}
                            onClick={() => handlePromote(rec.id, rec.tenantName, rec.ring)}
                          >
                            Promote
                          </Button>
                        ) : null}
                        {rec.ring !== "enterprise_lts" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleRollback(rec.id, rec.tenantName)}
                          >
                            <RotateCcw className="mr-1 h-3 w-3" />
                            Rollback LTS
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
