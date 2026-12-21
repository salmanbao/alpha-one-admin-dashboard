"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  evaluateEodTrailingDrawdown,
  evaluateIntradayTrailingDrawdown,
  evaluateSessionFlatten,
} from "@pfaas/lifecycle";
import { Activity, ArrowLeft, CalendarClock, Lock, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { KpiMetricCard, PageHeader, formatUsd } from "@/components/trader/shared";
import { TraderDetailDrawer, TraderEmptyState } from "@/components/trader/page-micro-states";
import { useTenantArchetype } from "@/lib/use-tenant-archetype";

const FLATTEN_EVENTS = [
  {
    id: "FLT-904",
    date: "2026-12-18",
    cutoffEt: "16:59:00 ET",
    accountId: "FUT-150K-9012",
    contractsClosed: "2 NQH27",
    reason: "CME RTH Session Auto-Flatten",
    eodHwmUsd: 154620,
    intradayHwmUsd: 155480,
  },
  {
    id: "FLT-881",
    date: "2026-12-17",
    cutoffEt: "16:59:00 ET",
    accountId: "FUT-150K-9012",
    contractsClosed: "4 MNQH27",
    reason: "CME RTH Session Auto-Flatten",
    eodHwmUsd: 153890,
    intradayHwmUsd: 154210,
  },
  {
    id: "FLT-842",
    date: "2026-12-16",
    cutoffEt: "14:30:00 ET",
    accountId: "FUT-50K-4108",
    contractsClosed: "1 ESH27",
    reason: "CME Early Half-Day Close Cutoff",
    eodHwmUsd: 52150,
    intradayHwmUsd: 52490,
  },
];

export function FuturesFlattenLogPage() {
  const { ops } = useTenantArchetype();
  const [mode, setMode] = useState<"eod" | "intraday">("eod");
  const [inspectedEvent, setInspectedEvent] = useState<(typeof FLATTEN_EVENTS)[number] | null>(null);

  const ddEval = useMemo(() => {
    const input = {
      initialBalance: 150000,
      maxLossUsd: 4500,
      previousHighWaterMark: 154620,
      sessionCloseBalance: 154620,
      currentEquity: 153980,
      lockAtStartingBalance: true,
      lockBufferUsd: 100,
    };
    return mode === "eod"
      ? evaluateEodTrailingDrawdown(input)
      : evaluateIntradayTrailingDrawdown({ ...input, previousHighWaterMark: 155480 });
  }, [mode]);

  const sessionStatus = useMemo(
    () =>
      evaluateSessionFlatten({
        currentEtTime: "16:48",
        cutoffEtTime: ops.futuresSessionConfig.rthFlattenEt,
        openContracts: 2,
        autoFlattenEnabled: ops.futuresSessionConfig.autoFlattenEnabled,
      }),
    [ops.futuresSessionConfig],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Futures Session Flatten Log & Trailing Watermarks"
        description="Inspect EOD vs. Intraday Unrealized trailing high-water mark progression, starting-balance lock status, and CME session auto-flatten history."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Futures Hub", href: "/futures-hub" },
          { label: "Session Flatten Log" },
        ]}
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/futures-hub">
              <ArrowLeft className="me-1.5 h-3.5 w-3.5" />
              Back to Futures Hub
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label="Active Watermark"
          value={formatUsd(ddEval.highWaterMarkUsd)}
          hint={mode === "eod" ? "Updated at 17:00 ET close" : "Tick-by-tick unrealized peak"}
          icon={<Activity className="h-4 w-4 text-primary" />}
        />
        <KpiMetricCard
          label="Trailing Breach Floor"
          value={formatUsd(ddEval.breachFloorUsd)}
          hint={ddEval.lockedAtStartFloor ? "Locked at Start + $100" : "Trailing HWM - $4,500"}
          tone={ddEval.lockedAtStartFloor ? "positive" : "default"}
          icon={<Lock className="h-4 w-4 text-emerald-500" />}
        />
        <KpiMetricCard
          label="Remaining DD Buffer"
          value={formatUsd(ddEval.headroomUsd)}
          hint={`${ddEval.utilizationPct}% used`}
          icon={<ShieldCheck className="h-4 w-4 text-primary" />}
        />
        <KpiMetricCard
          label="RTH Auto-Flatten Cutoff"
          value={`${ops.futuresSessionConfig.rthFlattenEt} ET`}
          hint={sessionStatus.statusLabel}
          tone={sessionStatus.warningActive ? "warning" : "default"}
          icon={<CalendarClock className="h-4 w-4 text-amber-500" />}
        />
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">Trailing Watermark &amp; Auto-Flatten Audit Trail</CardTitle>
            <CardDescription>
              Compare EOD settlement watermarks with intraday peak unrealized equity across recent sessions.
            </CardDescription>
          </div>
          <div className="inline-flex rounded-lg border bg-muted/40 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setMode("eod")}
              className={`rounded-md px-3 py-1 font-medium transition ${
                mode === "eod" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
              }`}
            >
              EOD Trailing
            </button>
            <button
              type="button"
              onClick={() => setMode("intraday")}
              className={`rounded-md px-3 py-1 font-medium transition ${
                mode === "intraday" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
              }`}
            >
              Intraday Unrealized
            </button>
          </div>
        </CardHeader>
        <CardContent>
          {FLATTEN_EVENTS.length === 0 ? (
            <TraderEmptyState
              icon={CalendarClock}
              title="No session flatten events recorded"
              description="CME RTH cutoff executions and trailing high-water mark snapshots will appear here."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Event ID</TableHead>
                  <TableHead className="text-xs">Session Date &amp; Cutoff</TableHead>
                  <TableHead className="text-xs">Account</TableHead>
                  <TableHead className="text-xs">Flattened Contracts</TableHead>
                  <TableHead className="text-end text-xs">EOD HWM</TableHead>
                  <TableHead className="text-end text-xs">Intraday HWM</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {FLATTEN_EVENTS.map((row) => (
                  <TableRow
                    key={row.id}
                    className="cursor-pointer hover:bg-muted/40"
                    onClick={() => setInspectedEvent(row)}
                  >
                    <TableCell className="font-mono text-xs font-semibold">{row.id}</TableCell>
                    <TableCell className="text-xs">
                      <div>{row.date}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">{row.cutoffEt}</div>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{row.accountId}</TableCell>
                    <TableCell className="text-xs">
                      <Badge variant="outline" className="me-1.5 font-mono text-[10px]">
                        {row.contractsClosed}
                      </Badge>
                      <span className="text-muted-foreground">{row.reason}</span>
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs tabular-nums">
                      {formatUsd(row.eodHwmUsd)}
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs tabular-nums">
                      {formatUsd(row.intradayHwmUsd)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <TraderDetailDrawer
        open={Boolean(inspectedEvent)}
        onClose={() => setInspectedEvent(null)}
        title={inspectedEvent ? `Flatten Event ${inspectedEvent.id}` : "Flatten Audit"}
        subtitle={inspectedEvent ? `${inspectedEvent.date} · ${inspectedEvent.cutoffEt}` : undefined}
      >
        {inspectedEvent ? (
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border p-3">
              <div className="text-muted-foreground">Account</div>
              <div className="mt-1 font-mono font-semibold">{inspectedEvent.accountId}</div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-muted-foreground">Contracts Liquidated</div>
              <div className="mt-1 font-mono font-semibold">{inspectedEvent.contractsClosed}</div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-muted-foreground">EOD Settlement HWM</div>
              <div className="mt-1 font-mono font-semibold tabular-nums">{formatUsd(inspectedEvent.eodHwmUsd)}</div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-muted-foreground">Intraday Peak HWM</div>
              <div className="mt-1 font-mono font-semibold tabular-nums">{formatUsd(inspectedEvent.intradayHwmUsd)}</div>
            </div>
          </div>
        ) : null}
      </TraderDetailDrawer>
    </div>
  );
}
