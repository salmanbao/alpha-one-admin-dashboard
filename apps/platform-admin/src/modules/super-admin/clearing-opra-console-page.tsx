"use client";

import { useState } from "react";
import { Activity, Layers, Network, ShieldCheck } from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/hooks/use-toast";

interface ClearingRouteRow {
  id: string;
  tenantName: string;
  executionBroker: "DAS Trader" | "Sterling Trader" | "IBKR" | "Alpaca";
  marketDataLicense: "OPRA Pro + SIP" | "Polygon Stocks + Options" | "Nasdaq TotalView";
  htbLocatePoolUsd: number;
  zeroDteCutoffEt: string;
  autoLiquidate0Dte: boolean;
  status: "active" | "throttled";
}

const INITIAL_CLEARING_ROUTES: ClearingRouteRow[] = [
  {
    id: "clr-delta-das",
    tenantName: "Delta Equities Desk",
    executionBroker: "DAS Trader",
    marketDataLicense: "OPRA Pro + SIP",
    htbLocatePoolUsd: 420000,
    zeroDteCutoffEt: "15:30 ET",
    autoLiquidate0Dte: true,
    status: "active",
  },
  {
    id: "clr-delta-sterling",
    tenantName: "Delta Equities Desk",
    executionBroker: "Sterling Trader",
    marketDataLicense: "Nasdaq TotalView",
    htbLocatePoolUsd: 180000,
    zeroDteCutoffEt: "15:30 ET",
    autoLiquidate0Dte: true,
    status: "active",
  },
  {
    id: "clr-summit-alpaca",
    tenantName: "Summit Options Prop",
    executionBroker: "Alpaca",
    marketDataLicense: "Polygon Stocks + Options",
    htbLocatePoolUsd: 95000,
    zeroDteCutoffEt: "15:45 ET",
    autoLiquidate0Dte: true,
    status: "active",
  },
];

export function ClearingOpraConsolePage() {
  const [routes, setRoutes] = useState<ClearingRouteRow[]>(INITIAL_CLEARING_ROUTES);

  const totalLocateCapacity = routes.reduce((s, r) => s + r.htbLocatePoolUsd, 0);

  return (
    <Page>
      <PageHeader
        title="Equities Clearing & OPRA Options Licensing Console"
        description="Manage clearing broker routing (DAS Trader, Sterling, IBKR, Alpaca), Polygon/OPRA options feeds, HTB locate inventory pools, and 0DTE liquidation guards."
        icon={Network}
      />

      <PageContent>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Connected Clearing Venues"
            value={routes.length}
            deltaLabel="FIX / REST gateways active"
            icon={Network}
          />
          <MetricCard
            label="OPRA / SIP Active Feeds"
            value={routes.length}
            deltaLabel="Sub-5ms options chain quotes"
            icon={Activity}
            tone="positive"
          />
          <MetricCard
            label="HTB Locate Inventory"
            value={`$${(totalLocateCapacity / 1000).toFixed(0)}k`}
            deltaLabel="Pre-funded short-borrow credit"
            icon={Layers}
          />
          <MetricCard
            label="0DTE Guard Coverage"
            value={`${routes.filter((r) => r.autoLiquidate0Dte).length}/${routes.length}`}
            deltaLabel="Auto-close before 16:00 ET"
            icon={ShieldCheck}
            tone="positive"
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tenant Clearing Gateways & Options Licensing</CardTitle>
            <CardDescription>
              Toggle automated 0DTE expiration liquidation and inspect OPRA redistribution compliance per Equities & Options firm.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tenant</TableHead>
                  <TableHead>Clearing Broker</TableHead>
                  <TableHead>Data License</TableHead>
                  <TableHead className="text-right">HTB Credit Line</TableHead>
                  <TableHead>0DTE Cutoff</TableHead>
                  <TableHead>Auto-Liquidate 0DTE</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Route Control</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {routes.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium">{row.tenantName}</TableCell>
                    <TableCell>{row.executionBroker}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{row.marketDataLicense}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      ${row.htbLocatePoolUsd.toLocaleString()}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{row.zeroDteCutoffEt}</TableCell>
                    <TableCell>
                      <Switch
                        checked={row.autoLiquidate0Dte}
                        onCheckedChange={(checked) => {
                          setRoutes((prev) =>
                            prev.map((r) =>
                              r.id === row.id ? { ...r, autoLiquidate0Dte: checked } : r,
                            ),
                          );
                          toast({
                            title: checked ? "0DTE auto-close armed" : "0DTE auto-close paused",
                            description: `${row.tenantName} (${row.executionBroker}) policy updated.`,
                          });
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={row.status === "active" ? "success" : "warning"}>
                        {row.status}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setRoutes((prev) =>
                            prev.map((r) =>
                              r.id === row.id
                                ? { ...r, status: r.status === "active" ? "throttled" : "active" }
                                : r,
                            ),
                          );
                          toast({
                            title: "Clearing route toggled",
                            description: `Updated ${row.executionBroker} gateway for ${row.tenantName}.`,
                          });
                        }}
                      >
                        {row.status === "active" ? "Throttle" : "Restore"}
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
