"use client";

import { useMemo, useState } from "react";
import { Building2, Download, FileSpreadsheet, Receipt } from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { BarSeries } from "@/components/platform/charts";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";

interface ExchangeVendorSeatRow {
  id: string;
  tenantName: string;
  vendor: "Rithmic" | "Tradovate" | "CQG" | "ProjectX";
  exchangeBundle: string;
  nonProSeats: number;
  proSeats: number;
  wholesaleRateUsd: number;
  passThroughBilledUsd: number;
  attestationStatus: "verified" | "pending_batch";
}

const INITIAL_VENDOR_ROWS: ExchangeVendorSeatRow[] = [
  {
    id: "ev-gamma-rithmic",
    tenantName: "Gamma Futures Desk",
    vendor: "Rithmic",
    exchangeBundle: "CME / CBOT / NYMEX / COMEX Level 2",
    nonProSeats: 2840,
    proSeats: 24,
    wholesaleRateUsd: 11.5,
    passThroughBilledUsd: 39480,
    attestationStatus: "verified",
  },
  {
    id: "ev-gamma-tradovate",
    tenantName: "Gamma Futures Desk",
    vendor: "Tradovate",
    exchangeBundle: "CME Group Top-of-Book",
    nonProSeats: 1620,
    proSeats: 9,
    wholesaleRateUsd: 9.0,
    passThroughBilledUsd: 18420,
    attestationStatus: "verified",
  },
  {
    id: "ev-apex-cqg",
    tenantName: "Apex Quant Futures",
    vendor: "CQG",
    exchangeBundle: "CME / EUREX Multi-Venue",
    nonProSeats: 910,
    proSeats: 18,
    wholesaleRateUsd: 14.0,
    passThroughBilledUsd: 16180,
    attestationStatus: "pending_batch",
  },
  {
    id: "ev-prime-projectx",
    tenantName: "Prime Contract Prop",
    vendor: "ProjectX",
    exchangeBundle: "CME Micros + Index Futures",
    nonProSeats: 1450,
    proSeats: 6,
    wholesaleRateUsd: 10.0,
    passThroughBilledUsd: 16900,
    attestationStatus: "verified",
  },
];

export function ExchangeDataMeteringPage() {
  const [rows, setRows] = useState<ExchangeVendorSeatRow[]>(INITIAL_VENDOR_ROWS);

  const summary = useMemo(() => {
    const seats = rows.reduce((s, r) => s + r.nonProSeats + r.proSeats, 0);
    const wholesaleCogs = rows.reduce(
      (s, r) => s + r.nonProSeats * r.wholesaleRateUsd + r.proSeats * 135,
      0,
    );
    const billed = rows.reduce((s, r) => s + r.passThroughBilledUsd, 0);
    const netSpread = billed - wholesaleCogs;
    return { seats, wholesaleCogs, billed, netSpread };
  }, [rows]);

  const handleExport = () => {
    exportToCsv(
      rows,
      [
        { key: "tenant", header: "Tenant", value: (r) => r.tenantName },
        { key: "vendor", header: "Data Vendor", value: (r) => r.vendor },
        { key: "bundle", header: "Exchange Bundle", value: (r) => r.exchangeBundle },
        { key: "nonPro", header: "Non-Pro Seats", value: (r) => r.nonProSeats },
        { key: "pro", header: "Pro Seats", value: (r) => r.proSeats },
        { key: "billed", header: "Pass-Through Billed (USD)", value: (r) => r.passThroughBilledUsd },
      ],
      "exchange-data-vendor-metering.csv",
    );
  };

  return (
    <Page>
      <PageHeader
        title="Futures Exchange Data Vendor Metering"
        description="Sub-vendor monthly seat metering and pass-through fee billing across Rithmic, Tradovate, CQG, and ProjectX for CME Group bundles."
        icon={FileSpreadsheet}
        actions={
          <Button size="sm" onClick={handleExport}>
            <Download className="me-1.5 h-3.5 w-3.5" />
            Export Vendor Ledger
          </Button>
        }
      />

      <PageContent>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Total Metered Seats"
            value={summary.seats.toLocaleString()}
            deltaLabel="Active Non-Pro + Pro subscribers"
            icon={Building2}
          />
          <MetricCard
            label="Wholesale Exchange COGS"
            value={formatCurrency(summary.wholesaleCogs)}
            deltaLabel="Monthly CME / vendor payable"
            icon={Receipt}
          />
          <MetricCard
            label="Pass-Through Billed"
            value={formatCurrency(summary.billed)}
            deltaLabel="Invoiced across Futures tenants"
            icon={FileSpreadsheet}
          />
          <MetricCard
            label="Net Data Handling Margin"
            value={formatCurrency(summary.netSpread)}
            deltaLabel="Platform sub-vendor margin"
            icon={FileSpreadsheet}
            tone="positive"
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Metered Non-Pro Seats by Data Vendor</CardTitle>
              <CardDescription>Active monthly CME &amp; multi-venue seat distribution</CardDescription>
            </CardHeader>
            <CardContent>
              <BarSeries
                data={rows.map((r) => ({ vendor: r.vendor, seats: r.nonProSeats + r.proSeats }))}
                xKey="vendor"
                yKey="seats"
                color="#0284c7"
                height={200}
                formatValue={(v) => v.toLocaleString()}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Pass-Through Billed Revenue by Vendor</CardTitle>
              <CardDescription>Monthly sub-vendor exchange billing totals (USD)</CardDescription>
            </CardHeader>
            <CardContent>
              <BarSeries
                data={rows.map((r) => ({ vendor: r.vendor, billed: r.passThroughBilledUsd }))}
                xKey="vendor"
                yKey="billed"
                color="#16a34a"
                height={200}
                formatValue={(v) => `$${Math.round(v / 1000)}k`}
              />
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Monthly Vendor Seat Counts & Pass-Through Invoices</CardTitle>
            <CardDescription>
              Finalize monthly CME Group sub-vendor usage statements before invoice settlement.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tenant & Vendor</TableHead>
                  <TableHead>Exchange Bundle</TableHead>
                  <TableHead className="text-end">Non-Pro</TableHead>
                  <TableHead className="text-end">Pro</TableHead>
                  <TableHead className="text-end">Wholesale / Seat</TableHead>
                  <TableHead className="text-end">Billed Total</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-end">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <div className="font-medium">{row.tenantName}</div>
                      <div className="text-xs text-muted-foreground">{row.vendor}</div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{row.exchangeBundle}</TableCell>
                    <TableCell className="text-end font-mono tabular-nums">
                      {row.nonProSeats.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-end font-mono tabular-nums">{row.proSeats}</TableCell>
                    <TableCell className="text-end font-mono tabular-nums">
                      {formatCurrency(row.wholesaleRateUsd)}
                    </TableCell>
                    <TableCell className="text-end font-mono font-medium tabular-nums">
                      {formatCurrency(row.passThroughBilledUsd)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={row.attestationStatus === "verified" ? "success" : "warning"}>
                        {row.attestationStatus.replace("_", " ")}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-end">
                      <Button
                        size="sm"
                        variant={row.attestationStatus === "pending_batch" ? "default" : "outline"}
                        disabled={row.attestationStatus === "verified"}
                        onClick={() => {
                          setRows((prev) =>
                            prev.map((r) =>
                              r.id === row.id ? { ...r, attestationStatus: "verified" } : r,
                            ),
                          );
                          toast({
                            title: "Vendor batch attested",
                            description: `${row.vendor} seat report for ${row.tenantName} marked verified.`,
                          });
                        }}
                      >
                        {row.attestationStatus === "pending_batch" ? "Verify Batch" : "Verified"}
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
