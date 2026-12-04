"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowLeft, ShieldAlert, Sliders } from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantPositions } from "@/lib/platform/mock-data";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { formatCurrency } from "@/components/platform/status";
import { BarSeries } from "@/components/platform/charts";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import {
  aggregateTenantExposure,
  computeBookResidual,
  getBookRoutingMap,
  hedgeHighConcentrationSymbols,
  setSymbolRoutingMode,
  updateSymbolCap,
  useBookRoutingVersion,
  type BookRoutingMode,
  type SymbolExposureSummary,
} from "@/modules/economics/economics-math";

const ROUTING_LABEL: Record<BookRoutingMode, string> = {
  "b-book": "B-Book",
  "partial-hedge": "Partial STP",
  "a-book": "A-Book STP",
};

export function FirmExposure() {
  const { runtime, navigate, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "tenant-alpha";
  const currency = runtime.tenant?.currency ?? "USD";

  const routingVersion = useBookRoutingVersion();
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [draftHedgePct, setDraftHedgePct] = useState<number>(50);
  const [draftCapUsd, setDraftCapUsd] = useState<string>("1000000");

  const positions = useMemo(() => getTenantPositions(tid), [tid]);

  const { rows, hedgedPairs } = useMemo(() => {
    void routingVersion;
    return aggregateTenantExposure(positions, getBookRoutingMap());
  }, [positions, routingVersion]);

  const selectedRow = useMemo(
    () => (selectedSymbol ? rows.find((r) => r.symbol === selectedSymbol) ?? null : null),
    [rows, selectedSymbol],
  );

  const totalGross = rows.reduce((s, r) => s + r.grossNotional, 0);
  const totalAbsNet = rows.reduce((s, r) => s + r.absNetNotional, 0);
  const totalRetainedBBook = rows.reduce((s, r) => s + r.retainedBBookNet, 0);
  const totalOffloadedABook = rows.reduce((s, r) => s + r.offloadedABookNet, 0);
  const totalOffsetNotional = hedgedPairs.reduce((s, p) => s + p.offsetNotional, 0);

  const topConcentration = rows[0];
  const topConcentrationPct = topConcentration
    ? (topConcentration.grossNotional / Math.max(1, totalGross)) * 100
    : 0;

  const openRoutingSheet = (row: SymbolExposureSummary) => {
    setSelectedSymbol(row.symbol);
    setDraftHedgePct(row.routing.hedgePct > 0 ? row.routing.hedgePct : 50);
    setDraftCapUsd(String(row.routing.capUsd));
  };

  const handleQuickMode = (row: SymbolExposureSummary, mode: BookRoutingMode) => {
    const pct = mode === "partial-hedge" ? (row.routing.hedgePct > 0 && row.routing.hedgePct < 100 ? row.routing.hedgePct : 50) : undefined;
    setSymbolRoutingMode(row.symbol, mode, pct, user.name);
    toast({
      title: `${row.symbol} switched to ${ROUTING_LABEL[mode]}`,
      description: `Book routing updated and recorded in the audit log.`,
    });
  };

  const handleHedgeConcentrated = () => {
    const updated = hedgeHighConcentrationSymbols(rows, 25, user.name);
    if (updated.length === 0) {
      toast({
        title: "No unhedged concentrated symbols",
        description: "Every symbol at or above 25% gross concentration already has STP routing active.",
      });
      return;
    }
    toast({
      title: `Applied 75% STP hedge to ${updated.length} symbol(s)`,
      description: updated.join(", "),
    });
  };

  const chartData = rows.slice(0, 6).map((r) => ({
    name: r.symbol,
    retained: Math.round(r.retainedBBookNet / 1000),
  }));

  const columns: Column<SymbolExposureSummary>[] = [
    {
      key: "symbol",
      header: "Symbol",
      cell: (row) => (
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-semibold text-foreground">{row.symbol}</span>
          <span className="text-[11px] text-muted-foreground">({row.positionCount})</span>
        </div>
      ),
    },
    {
      key: "grossNotional",
      header: "Gross Notional",
      numeric: true,
      cell: (row) => (
        <span className="tabular-nums font-medium">{formatCurrency(row.grossNotional, currency)}</span>
      ),
    },
    {
      key: "absNetNotional",
      header: "Net Book",
      numeric: true,
      cell: (row) => (
        <span className="tabular-nums">{formatCurrency(row.absNetNotional, currency)}</span>
      ),
    },
    {
      key: "retainedBBookNet",
      header: "B-Book Retained",
      numeric: true,
      cell: (row) => (
        <span className="tabular-nums font-semibold">
          {formatCurrency(row.retainedBBookNet, currency)}
        </span>
      ),
    },
    {
      key: "utilizationPct",
      header: "Cap Utilization",
      cell: (row) => {
        const pct = Math.min(100, row.utilizationPct);
        const overCap = row.utilizationPct >= 80;
        return (
          <div className="min-w-28 space-y-1">
            <div className="flex items-center justify-between text-[11px] tabular-nums">
              <span className={overCap ? "font-semibold text-rose-600" : "text-muted-foreground"}>
                {row.utilizationPct.toFixed(1)}%
              </span>
              <span className="text-muted-foreground">
                / {formatCurrency(row.routing.capUsd, currency)}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full rounded-full ${overCap ? "bg-rose-500" : "bg-emerald-600"}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      },
    },
    {
      key: "direction",
      header: "Bias",
      cell: (row) => (
        <span
          className={`inline-flex items-center gap-1 text-xs font-medium capitalize ${
            row.direction === "bullish"
              ? "text-emerald-600"
              : row.direction === "bearish"
                ? "text-rose-600"
                : "text-muted-foreground"
          }`}
        >
          {row.direction === "bullish" ? (
            <ArrowUp className="h-3.5 w-3.5" />
          ) : row.direction === "bearish" ? (
            <ArrowDown className="h-3.5 w-3.5" />
          ) : null}
          {row.direction}
        </span>
      ),
    },
    {
      key: "routing",
      header: "Book Routing",
      cell: (row) => (
        <div className="flex flex-wrap items-center gap-1">
          {(["b-book", "partial-hedge", "a-book"] as BookRoutingMode[]).map((mode) => {
            const active = row.routing.mode === mode;
            return (
              <Button
                key={mode}
                variant={active ? "default" : "outline"}
                size="sm"
                className="h-7 whitespace-nowrap px-2 text-[11px]"
                onClick={() => handleQuickMode(row, mode)}
              >
                {mode === "b-book" ? "B-Book" : mode === "partial-hedge" ? `${row.routing.mode === "partial-hedge" ? row.routing.hedgePct : 50}% STP` : "A-Book"}
              </Button>
            );
          })}
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[11px]"
            aria-label={`Configure ${row.symbol} cap and hedge`}
            onClick={() => openRoutingSheet(row)}
          >
            <Sliders className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  const previewResidual = selectedRow
    ? computeBookResidual(selectedRow.absNetNotional, {
        mode: selectedRow.routing.mode,
        hedgePct:
          selectedRow.routing.mode === "partial-hedge"
            ? draftHedgePct
            : selectedRow.routing.hedgePct,
        capUsd: Math.max(50_000, Number(draftCapUsd) || selectedRow.routing.capUsd),
      })
    : null;

  return (
    <Page>
      <PageHeader
        icon={ShieldAlert}
        title="Firm Exposure & Book Routing"
        description="Aggregate tenant notional exposure, natural pair offsets, and B-Book / A-Book STP routing controls."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("economics-cockpit")}
            >
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
              Economics Cockpit
            </Button>
            <Button size="sm" onClick={handleHedgeConcentrated}>
              Hedge Concentrated (&ge;25%)
            </Button>
          </>
        }
      />

      <PageContent>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Gross Open Notional"
            value={formatCurrency(totalGross, currency)}
            deltaLabel={`${positions.length} active positions`}
          />
          <MetricCard
            label="B-Book Retained Net"
            value={formatCurrency(totalRetainedBBook, currency)}
            deltaLabel={`Unhedged net: ${formatCurrency(totalAbsNet, currency)}`}
            tone="warning"
          />
          <MetricCard
            label="A-Book Hedged (STP)"
            value={formatCurrency(totalOffloadedABook, currency)}
            deltaLabel="Offloaded to liquidity provider"
            tone="info"
          />
          <MetricCard
            label="Natural Offset Pairs"
            value={hedgedPairs.length}
            deltaLabel={`${formatCurrency(totalOffsetNotional, currency)} netted`}
            tone="positive"
          />
        </div>

        <DataTable
          columns={columns}
          data={rows}
          searchableText={(row) => row.symbol}
          pageSize={10}
          rowKey={(row) => row.symbol}
        />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-lg border bg-card p-4">
            <div className="flex items-center justify-between pb-3">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Natural Two-Way Offset Pairs
                </h2>
                <p className="text-xs text-muted-foreground">
                  Symbols carrying simultaneous long and short tenant flow
                </p>
              </div>
              {topConcentration ? (
                <Badge variant="outline">
                  Top: {topConcentration.symbol} ({topConcentrationPct.toFixed(1)}%)
                </Badge>
              ) : null}
            </div>

            {hedgedPairs.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No hedged pairs detected across current open positions.
              </p>
            ) : (
              <div className="divide-y">
                {hedgedPairs.map((pair) => (
                  <div
                    key={pair.symbol}
                    className="flex items-center justify-between py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-mono font-semibold text-foreground">{pair.symbol}</p>
                      <p className="text-muted-foreground">
                        {pair.longLots} lots long ({pair.longCount}) &harr; {pair.shortLots} lots short ({pair.shortCount})
                      </p>
                    </div>
                    <span className="font-mono font-medium tabular-nums text-emerald-600">
                      {formatCurrency(pair.offsetNotional, currency)} offset
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-lg border bg-card p-4">
            <div className="pb-3">
              <h2 className="text-sm font-semibold text-foreground">
                Retained B-Book Exposure ($K)
              </h2>
              <p className="text-xs text-muted-foreground">
                Updates live when symbols shift between B-Book, Partial STP, and A-Book
              </p>
            </div>
            <BarSeries
              data={chartData}
              xKey="name"
              yKey="retained"
              formatValue={(v) => `$${v}K`}
              height={210}
              label="Retained B-Book exposure in thousands by symbol"
            />
          </div>
        </div>
      </PageContent>

      <Sheet open={!!selectedRow} onOpenChange={(o) => !o && setSelectedSymbol(null)}>
        <SheetContent className="overflow-y-auto p-6 sm:max-w-md">
          {selectedRow && previewResidual ? (
            <div className="space-y-5">
              <SheetHeader className="p-0">
                <SheetTitle className="font-mono">{selectedRow.symbol} Book Control</SheetTitle>
                <SheetDescription>
                  Adjust STP hedge ratio and B-Book exposure ceiling. Changes persist and log to audit.
                </SheetDescription>
              </SheetHeader>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-md border p-3">
                  <p className="text-[11px] uppercase text-muted-foreground">Gross Notional</p>
                  <p className="mt-1 text-base font-semibold tabular-nums">
                    {formatCurrency(selectedRow.grossNotional, currency)}
                  </p>
                </div>
                <div className="rounded-md border p-3">
                  <p className="text-[11px] uppercase text-muted-foreground">Unhedged Net</p>
                  <p className="mt-1 text-base font-semibold tabular-nums">
                    {formatCurrency(selectedRow.absNetNotional, currency)}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-xs">Routing Mode</Label>
                <div className="grid grid-cols-3 gap-2">
                  {(["b-book", "partial-hedge", "a-book"] as BookRoutingMode[]).map((mode) => (
                    <Button
                      key={mode}
                      variant={selectedRow.routing.mode === mode ? "default" : "outline"}
                      size="sm"
                      onClick={() =>
                        setSymbolRoutingMode(
                          selectedRow.symbol,
                          mode,
                          mode === "partial-hedge" ? draftHedgePct : undefined,
                          user.name,
                        )
                      }
                    >
                      {ROUTING_LABEL[mode]}
                    </Button>
                  ))}
                </div>
              </div>

              {selectedRow.routing.mode === "partial-hedge" ? (
                <div className="space-y-2 rounded-md border bg-muted/30 p-3">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <label htmlFor="stp-hedge-pct">STP Offload Ratio</label>
                    <span className="font-mono">{draftHedgePct}%</span>
                  </div>
                  <input
                    id="stp-hedge-pct"
                    type="range"
                    min={10}
                    max={90}
                    step={5}
                    value={draftHedgePct}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setDraftHedgePct(next);
                      setSymbolRoutingMode(selectedRow.symbol, "partial-hedge", next, user.name);
                    }}
                    className="w-full accent-primary cursor-pointer"
                  />
                </div>
              ) : null}

              <div className="space-y-2">
                <Label htmlFor="symbol-cap-usd" className="text-xs">
                  B-Book Exposure Cap ({currency})
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="symbol-cap-usd"
                    type="number"
                    min={50000}
                    step={50000}
                    value={draftCapUsd}
                    onChange={(e) => setDraftCapUsd(e.target.value)}
                  />
                  <Button
                    size="sm"
                    onClick={() => {
                      const num = Number(draftCapUsd);
                      if (!Number.isFinite(num) || num < 50_000) {
                        toast({
                          title: "Invalid exposure cap",
                          description: "Minimum symbol cap is $50,000.",
                          variant: "destructive",
                        });
                        return;
                      }
                      updateSymbolCap(selectedRow.symbol, num, user.name);
                      toast({
                        title: `${selectedRow.symbol} cap updated`,
                        description: `Ceiling set to ${formatCurrency(num, currency)}.`,
                      });
                    }}
                  >
                    Save Cap
                  </Button>
                </div>
              </div>

              <div className="rounded-md border bg-muted/20 p-3 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">B-Book Retained Residual</span>
                  <span className="font-mono font-semibold">
                    {formatCurrency(previewResidual.retainedBBookNet, currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">A-Book LP Offload</span>
                  <span className="font-mono font-semibold text-sky-600">
                    {formatCurrency(previewResidual.offloadedABookNet, currency)}
                  </span>
                </div>
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </Page>
  );
}