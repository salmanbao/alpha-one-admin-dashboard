"use client";

import { useMemo, useState } from "react";
import { Activity, RefreshCw, Server, ShieldAlert, Wifi } from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { BarSeries } from "@/components/platform/charts";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";

interface BridgeClusterNode {
  id: string;
  tenantName: string;
  platform: "MT5 Manager" | "MT4" | "cTrader Open API" | "TradeLocker" | "Match-Trader" | "DXTrade";
  region: string;
  activeLogins: number;
  seatQuota: number;
  rateLimitPct: number;
  webhookLagMs: number;
  reconnects15m: number;
  status: "healthy" | "degraded" | "draining";
}

const INITIAL_CLUSTERS: BridgeClusterNode[] = [
  {
    id: "bc-alpha-mt5",
    tenantName: "Alpha Capital",
    platform: "MT5 Manager",
    region: "LD4-London",
    activeLogins: 14820,
    seatQuota: 20000,
    rateLimitPct: 41,
    webhookLagMs: 18,
    reconnects15m: 2,
    status: "healthy",
  },
  {
    id: "bc-alpha-tl",
    tenantName: "Alpha Capital",
    platform: "TradeLocker",
    region: "NY4-Secaucus",
    activeLogins: 6410,
    seatQuota: 10000,
    rateLimitPct: 68,
    webhookLagMs: 142,
    reconnects15m: 19,
    status: "degraded",
  },
  {
    id: "bc-alpha-ct",
    tenantName: "Alpha Capital",
    platform: "cTrader Open API",
    region: "LD4-London",
    activeLogins: 4120,
    seatQuota: 8000,
    rateLimitPct: 33,
    webhookLagMs: 24,
    reconnects15m: 0,
    status: "healthy",
  },
  {
    id: "bc-beta-dx",
    tenantName: "Beta Prop",
    platform: "DXTrade",
    region: "FR2-Frankfurt",
    activeLogins: 3890,
    seatQuota: 6000,
    rateLimitPct: 52,
    webhookLagMs: 39,
    reconnects15m: 3,
    status: "healthy",
  },
  {
    id: "bc-match-eu",
    tenantName: "Vanguard FX",
    platform: "Match-Trader",
    region: "WAW-Warsaw",
    activeLogins: 2740,
    seatQuota: 5000,
    rateLimitPct: 29,
    webhookLagMs: 31,
    reconnects15m: 1,
    status: "healthy",
  },
];

export function BridgeClusterTelemetryPage() {
  const { user } = usePlatform();
  const [clusters, setClusters] = useState<BridgeClusterNode[]>(INITIAL_CLUSTERS);
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return clusters;
    return clusters.filter(
      (c) =>
        c.tenantName.toLowerCase().includes(q) ||
        c.platform.toLowerCase().includes(q) ||
        c.region.toLowerCase().includes(q),
    );
  }, [clusters, query]);

  const totalLogins = clusters.reduce((s, c) => s + c.activeLogins, 0);
  const totalQuota = clusters.reduce((s, c) => s + c.seatQuota, 0);
  const degradedCount = clusters.filter((c) => c.status !== "healthy").length;
  const maxLagMs = Math.max(...clusters.map((c) => c.webhookLagMs));

  const recyclePool = (id: string) => {
    const target = clusters.find((c) => c.id === id);
    if (!target) return;
    setClusters((prev) =>
      prev.map((c) =>
        c.id === id
          ? { ...c, webhookLagMs: 22, reconnects15m: 0, rateLimitPct: Math.max(25, c.rateLimitPct - 20), status: "healthy" }
          : c,
      ),
    );
    recordAudit({
      actor: user.name,
      action: "bridge.cluster_recycled",
      target: `${target.tenantName} (${target.platform})`,
      severity: "warning",
      detail: `Recycled manager connection pool on ${target.region}; lag cleared to 22ms.`,
    });
    toast({
      title: "Bridge pool recycled",
      description: `${target.platform} pool for ${target.tenantName} reconnected cleanly.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Multi-Bridge Cluster Health & Seat Metering"
        description="Live visibility into MT4/MT5 Manager connection pools, cTrader Open API rate limits, TradeLocker webhook lag, and Match-Trader / DXTrade seat utilization."
        icon={Wifi}
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setClusters((prev) =>
                prev.map((c) => ({
                  ...c,
                  webhookLagMs: Math.max(14, Math.round(c.webhookLagMs * 0.85)),
                })),
              );
              toast({
                title: "Telemetry refreshed",
                description: "Polled all regional liquidity bridge probes.",
              });
            }}
          >
            <RefreshCw className="me-1.5 h-3.5 w-3.5" />
            Poll Bridge Probes
          </Button>
        }
      />

      <PageContent>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Active Bridge Logins"
            value={totalLogins.toLocaleString()}
            deltaLabel={`of ${totalQuota.toLocaleString()} licensed seats`}
            icon={Server}
          />
          <MetricCard
            label="Seat Utilization"
            value={`${Math.round((totalLogins / totalQuota) * 100)}%`}
            deltaLabel="Across 5 regional bridge clusters"
            icon={Activity}
          />
          <MetricCard
            label="Peak Webhook Lag"
            value={`${maxLagMs} ms`}
            deltaLabel={maxLagMs > 100 ? "Above 100ms SLA threshold" : "Within 100ms SLA"}
            icon={Wifi}
            tone={maxLagMs > 100 ? "warning" : "positive"}
          />
          <MetricCard
            label="Degraded Pools"
            value={degradedCount}
            deltaLabel="Reconnect / rate-limit alerts"
            icon={ShieldAlert}
            tone={degradedCount > 0 ? "negative" : "positive"}
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Active Trading Logins by Bridge Cluster</CardTitle>
              <CardDescription>Real-time manager seat load across connected broker venues</CardDescription>
            </CardHeader>
            <CardContent>
              <BarSeries
                data={clusters.map((c) => ({ cluster: c.platform.split(" ")[0], logins: c.activeLogins }))}
                xKey="cluster"
                yKey="logins"
                color="#0284c7"
                height={200}
                formatValue={(v) => v.toLocaleString()}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Webhook &amp; Bridge Latency (ms)</CardTitle>
              <CardDescription>End-to-end execution feed lag per regional liquidity cluster</CardDescription>
            </CardHeader>
            <CardContent>
              <BarSeries
                data={clusters.map((c) => ({ cluster: c.platform.split(" ")[0], lagMs: c.webhookLagMs }))}
                xKey="cluster"
                yKey="lagMs"
                color="#d97706"
                height={200}
                formatValue={(v) => `${v}ms`}
              />
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">Regional Bridge Clusters & Rate-Limit Telemetry</CardTitle>
              <CardDescription>
                Inspect active trading logins against provisioned seat quotas and recycle stalled websocket pools.
              </CardDescription>
            </div>
            <Input
              className="h-8 w-64 text-xs"
              placeholder="Filter tenant, platform, or region..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tenant & Platform</TableHead>
                  <TableHead>Region</TableHead>
                  <TableHead className="text-end">Active Seats / Quota</TableHead>
                  <TableHead className="text-end">API Rate Limit</TableHead>
                  <TableHead className="text-end">Webhook Lag</TableHead>
                  <TableHead className="text-end">Reconnects (15m)</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-end">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((node) => (
                  <TableRow key={node.id}>
                    <TableCell>
                      <div className="font-medium">{node.tenantName}</div>
                      <div className="text-xs text-muted-foreground">{node.platform}</div>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{node.region}</TableCell>
                    <TableCell className="text-end font-mono tabular-nums">
                      {node.activeLogins.toLocaleString()} / {node.seatQuota.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-end font-mono tabular-nums">
                      {node.rateLimitPct}%
                    </TableCell>
                    <TableCell className="text-end font-mono tabular-nums">
                      {node.webhookLagMs} ms
                    </TableCell>
                    <TableCell className="text-end font-mono tabular-nums">
                      {node.reconnects15m}
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={node.status === "healthy" ? "success" : "warning"}>
                        {node.status}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-end">
                      <Button size="sm" variant="outline" onClick={() => recyclePool(node.id)}>
                        Recycle Pool
                      </Button>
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
