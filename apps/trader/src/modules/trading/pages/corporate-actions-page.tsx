"use client";

import Link from "next/link";
import { ArrowLeft, CalendarClock, CheckCircle2, Layers, ShieldAlert } from "lucide-react";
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
import { KpiMetricCard, PageHeader } from "@/components/trader/shared";
import { useTenantArchetype } from "@/lib/use-tenant-archetype";

export function CorporateActionsPage() {
  const { ops } = useTenantArchetype();

  const scheduledCount = ops.corporateActions.filter((c) => c.status === "scheduled").length;
  const appliedCount = ops.corporateActions.filter((c) => c.status === "applied").length;
  const autoAdjustCount = ops.corporateActions.filter((c) => c.autoAdjustOpenOrders).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Corporate Actions, Splits & Dividend Adjustments"
        description="Upcoming stock splits, ex-dividend P&L adjustments, ticker migrations, and trading halts synced with Platform Super Admin feeds."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/equities-margin">
              <ArrowLeft className="me-1.5 h-3.5 w-3.5" />
              Back to Buying-Power
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label="Scheduled Events"
          value={String(scheduledCount)}
          hint="Upcoming ex-dates & splits"
          icon={<CalendarClock className="h-4 w-4 text-primary" />}
        />
        <KpiMetricCard
          label="Applied Adjustments"
          value={String(appliedCount)}
          hint="Historical cash/share settlements"
          tone="positive"
          icon={<CheckCircle2 className="h-4 w-4 text-emerald-500" />}
        />
        <KpiMetricCard
          label="Auto-Adjusted Working Orders"
          value={String(autoAdjustCount)}
          hint="GTC/stop orders scaled on ex-date"
          icon={<Layers className="h-4 w-4 text-primary" />}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Corporate Action Calendar &amp; Position Impact</CardTitle>
          <CardDescription>
            Splits and cash dividends automatically adjust open share counts, cost basis, and pending working stops prior to market open.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-xs">Symbol</TableHead>
                <TableHead className="text-xs">Action Type</TableHead>
                <TableHead className="text-xs">Effective Date</TableHead>
                <TableHead className="text-xs">Ratio / Cash Amount</TableHead>
                <TableHead className="text-xs">Working Orders</TableHead>
                <TableHead className="text-xs">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ops.corporateActions.map((ca) => (
                <TableRow key={ca.id}>
                  <TableCell className="font-mono text-xs font-semibold">{ca.symbol}</TableCell>
                  <TableCell className="text-xs capitalize">{ca.actionType.replace("_", " ")}</TableCell>
                  <TableCell className="font-mono text-xs tabular-nums">{ca.effectiveDate}</TableCell>
                  <TableCell className="text-xs font-medium">{ca.ratioOrAmount}</TableCell>
                  <TableCell>
                    <Badge variant={ca.autoAdjustOpenOrders ? "secondary" : "outline"} className="text-[10px]">
                      {ca.autoAdjustOpenOrders ? "Auto-Adjust" : "Manual Cancel"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={ca.status === "applied" ? "default" : "outline"}
                      className="text-[10px] capitalize"
                    >
                      {ca.status}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card className="border-amber-500/30 bg-amber-500/[0.04]">
        <CardContent className="flex items-start gap-3 p-4 text-xs">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <div className="space-y-1">
            <div className="font-semibold text-foreground">Short Position Dividend Liability Policy</div>
            <p className="text-muted-foreground">
              Traders holding short equity shares past 16:00 ET on the day prior to an ex-dividend date are debited the cash dividend equivalent from realized balance at open.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
