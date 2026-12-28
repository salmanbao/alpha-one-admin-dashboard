"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Building,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Receipt,
  Send,
  Sparkles,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  flagCmeTenantAuditNotice,
  resolveCmeTenantDiscrepancy,
  useEnterpriseFleet,
  type CmeTenantAuditRecord,
} from "@/lib/platform/enterprise-fleet-store";
import { reconcileCmeExchangeFees } from "@/lib/platform/enterprise-fleet-logic";

function formatUtcDate(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(d)} UTC`;
}

export function ExchangeDataCompliancePage() {
  const { user, navigate } = usePlatform();
  const { cmeAudits } = useEnterpriseFleet();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.security.manage", "platform.config.manage"], user);

  const [vendorFilter, setVendorFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [resolveTarget, setResolveTarget] = useState<CmeTenantAuditRecord | null>(null);

  const rows = useMemo(
    () =>
      cmeAudits.map((row) => ({
        row,
        recon: reconcileCmeExchangeFees(row),
      })),
    [cmeAudits],
  );

  const filteredRows = useMemo(
    () =>
      rows.filter(({ row, recon }) => {
        if (vendorFilter !== "all" && row.feedVendor !== vendorFilter) return false;
        if (statusFilter !== "all" && recon.status !== statusFilter) return false;
        return true;
      }),
    [rows, vendorFilter, statusFilter],
  );

  const totals = useMemo(() => {
    const totalNonPro = cmeAudits.reduce((s, r) => s + r.nonProSeats, 0);
    const totalPro = cmeAudits.reduce((s, r) => s + r.proSeats, 0);
    const discrepancies = cmeAudits.reduce((s, r) => s + r.flaggedProDiscrepancies, 0);
    const penaltyExposure = rows.reduce((s, r) => s + r.recon.discrepancyPenaltyExposureUsd, 0);
    const underbilledCount = rows.filter((r) => r.recon.status === "underbilled").length;
    return { totalNonPro, totalPro, discrepancies, penaltyExposure, underbilledCount };
  }, [cmeAudits, rows]);

  const selectedEntry = useMemo(
    () => rows.find((x) => x.row.id === selectedRecordId) ?? null,
    [rows, selectedRecordId],
  );

  const handleExportMonthlyCmeReport = () => {
    exportToCsv(
      filteredRows,
      [
        { key: "tenant", header: "Tenant", value: (r) => r.row.tenantName },
        { key: "vendor", header: "Feed Vendor", value: (r) => r.row.feedVendor },
        { key: "exchanges", header: "Exchanges", value: (r) => r.row.exchanges.join(" / ") },
        { key: "nonPro", header: "Non-Pro Attested Seats", value: (r) => r.row.nonProSeats },
        { key: "pro", header: "Professional Seats", value: (r) => r.row.proSeats },
        { key: "flagged", header: "Pro Discrepancies", value: (r) => r.row.flaggedProDiscrepancies },
        { key: "expected", header: "Expected CME Fee (USD)", value: (r) => r.recon.expectedExchangeFeeUsd },
        { key: "billed", header: "Billed to Tenant (USD)", value: (r) => r.row.billedToTenantUsd },
        { key: "variance", header: "Variance (USD)", value: (r) => r.recon.varianceUsd },
        { key: "auditNotifiedAt", header: "Notice Sent At (UTC)", value: (r) => r.row.auditNotifiedAt ?? "" },
        { key: "status", header: "Audit Status", value: (r) => r.recon.status },
      ],
      "cme-monthly-redistribution-audit.csv",
    );
  };

  const handleResolveDiscrepancy = (mode: "converted_to_pro" | "verified_non_pro") => {
    if (!resolveTarget || !canManage) return;
    resolveCmeTenantDiscrepancy(resolveTarget.id, mode, user.name);
    toast({
      title: "CME discrepancy resolved",
      description:
        mode === "converted_to_pro"
          ? `Converted ${resolveTarget.flaggedProDiscrepancies} seat(s) to Professional for ${resolveTarget.tenantName}.`
          : `Verified ${resolveTarget.flaggedProDiscrepancies} seat(s) as eligible Non-Pro for ${resolveTarget.tenantName}.`,
    });
    setResolveTarget(null);
  };

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  totals.discrepancies > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : totals.underbilledCount > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    totals.discrepancies > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : totals.underbilledCount > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {totals.discrepancies > 0
                  ? `${totals.discrepancies} Pro-status discrepanc${totals.discrepancies === 1 ? "y" : "ies"} open`
                  : totals.underbilledCount > 0
                    ? `${totals.underbilledCount} tenant${totals.underbilledCount === 1 ? "" : "s"} underbilled`
                    : "All exchange feeds reconciled"}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Exchange Data (CME) Redistribution Audit
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Reconcile Non-Professional vs. Professional market-data attestations across CME, CBOT, NYMEX, and COMEX via Rithmic, Tradovate, and CQG.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportMonthlyCmeReport}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export Monthly CME CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("exchange-data-metering")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Activity className="h-3.5 w-3.5" />
              Data Metering
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("platform-billing")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Receipt className="h-3.5 w-3.5" />
              Platform Billing
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="CME redistribution audit metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Non-Pro Attested Seats
              </span>
              <Building className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totals.totalNonPro.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              $12/mo bundle pass-through
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Professional Seats
              </span>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totals.totalPro.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">$135/mo exchange fee</p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Pro-Status Discrepancies
              </span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  totals.discrepancies > 0
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totals.discrepancies}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Corporate/registered mismatches
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Audit Penalty Exposure
              </span>
              <FileSpreadsheet
                className={cn(
                  "h-4 w-4 shrink-0",
                  totals.penaltyExposure > 0
                    ? "text-amber-700 dark:text-amber-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(totals.penaltyExposure)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Monthly retroactive fee risk
            </p>
          </div>
        </section>

        {/* ══ ZONE 3: Reconciliation Table ══ */}
        <Card>
          <CardHeader className="gap-3">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">
                  Tenant Exchange Feed Attestation &amp; Fee Reconciliation
                </CardTitle>
                <CardDescription>
                  Two-step remediation: issuing a Pro Notice keeps discrepancies open until re-attestation is verified. Underbilled feeds route directly to Platform Billing.
                </CardDescription>
              </div>
              <Badge variant="outline" className="w-fit font-mono text-[10.5px] tabular-nums">
                {filteredRows.length} of {rows.length} feeds
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={vendorFilter} onValueChange={setVendorFilter}>
                <SelectTrigger className="h-8 w-40 text-xs" aria-label="Filter by feed vendor">
                  <SelectValue placeholder="All Vendors" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Vendors</SelectItem>
                  <SelectItem value="Rithmic">Rithmic</SelectItem>
                  <SelectItem value="Tradovate">Tradovate</SelectItem>
                  <SelectItem value="CQG">CQG</SelectItem>
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-8 w-40 text-xs" aria-label="Filter by audit status">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="reconciled">Reconciled</SelectItem>
                  <SelectItem value="underbilled">Underbilled</SelectItem>
                  <SelectItem value="audit_risk">Audit Risk</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent className="min-w-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tenant &amp; Feed Vendor</TableHead>
                  <TableHead>Exchanges</TableHead>
                  <TableHead className="text-end">Non-Pro / Pro</TableHead>
                  <TableHead className="text-end">Flagged Pro</TableHead>
                  <TableHead className="text-end">Expected vs. Billed</TableHead>
                  <TableHead className="text-end">Variance</TableHead>
                  <TableHead>Audit Status</TableHead>
                  <TableHead className="text-end">Remediation</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRows.map(({ row, recon }) => (
                  <TableRow
                    key={row.id}
                    className="cursor-pointer"
                    onClick={() => setSelectedRecordId(row.id)}
                  >
                    <TableCell>
                      <button
                        type="button"
                        className="text-start font-medium text-primary hover:underline"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedRecordId(row.id);
                        }}
                      >
                        {row.tenantName}
                      </button>
                      <div className="text-xs text-muted-foreground">
                        Vendor: {row.feedVendor} · Synced {formatUtcDate(row.lastAttestationSyncAt)}
                      </div>
                      {row.auditNotifiedAt && row.flaggedProDiscrepancies > 0 ? (
                        <Badge
                          variant="outline"
                          className="mt-1 border-amber-600/30 text-[10px] text-amber-800 dark:border-amber-400/30 dark:text-amber-300"
                        >
                          Notice sent {formatUtcDate(row.auditNotifiedAt)}
                        </Badge>
                      ) : null}
                    </TableCell>
                    <TableCell className="whitespace-normal font-mono text-xs">
                      {row.exchanges.join(", ")}
                    </TableCell>
                    <TableCell className="text-end font-mono tabular-nums">
                      {row.nonProSeats.toLocaleString()} / {row.proSeats}
                    </TableCell>
                    <TableCell className="text-end font-mono font-semibold tabular-nums">
                      <span
                        className={
                          row.flaggedProDiscrepancies > 0
                            ? "text-rose-700 dark:text-rose-400"
                            : "text-emerald-700 dark:text-emerald-400"
                        }
                      >
                        {row.flaggedProDiscrepancies}
                      </span>
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs tabular-nums">
                      <div>Exp: {formatCurrency(recon.expectedExchangeFeeUsd)}</div>
                      <div className="text-muted-foreground">
                        Billed: {formatCurrency(row.billedToTenantUsd)}
                      </div>
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs font-semibold tabular-nums">
                      <span
                        className={
                          recon.varianceUsd < -50
                            ? "text-amber-700 dark:text-amber-400"
                            : recon.varianceUsd >= 0
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-muted-foreground"
                        }
                      >
                        {recon.varianceUsd > 0 ? "+" : ""}
                        {formatCurrency(recon.varianceUsd)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        tone={
                          recon.status === "reconciled"
                            ? "success"
                            : recon.status === "audit_risk"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {recon.status.replace(/_/g, " ")}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-end">
                      <div
                        className="flex flex-wrap justify-end gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {row.flaggedProDiscrepancies > 0 && canManage ? (
                          <>
                            <Button
                              size="sm"
                              variant={row.auditNotifiedAt ? "outline" : "default"}
                              className="h-7 px-2 text-xs"
                              onClick={() => {
                                flagCmeTenantAuditNotice(row.id, user.name);
                                toast({
                                  title: "CME re-attestation notice dispatched",
                                  description: `Discrepancies remain open for ${row.tenantName} until re-attestation is verified.`,
                                });
                              }}
                            >
                              <Send className="me-1 h-3 w-3" />
                              {row.auditNotifiedAt ? "Re-Send Notice" : "Issue Pro Notice"}
                            </Button>
                            {row.auditNotifiedAt ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                className="h-7 px-2 text-xs"
                                onClick={() => setResolveTarget(row)}
                              >
                                <CheckCircle2 className="me-1 h-3 w-3" />
                                Verify &amp; Close
                              </Button>
                            ) : null}
                          </>
                        ) : recon.status === "underbilled" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs"
                            onClick={() => navigate("platform-billing")}
                          >
                            <Receipt className="me-1 h-3 w-3" />
                            Open True-Up Billing
                            <ArrowUpRight className="ms-1 h-3 w-3 rtl:-scale-x-100" />
                          </Button>
                        ) : recon.status === "reconciled" ? (
                          <StatusBadge tone="success">Compliant</StatusBadge>
                        ) : (
                          <span className="text-xs text-muted-foreground">Read-only</span>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </PageContent>

      {/* Tenant Exchange Feed Detail Sheet */}
      <Sheet
        open={selectedEntry !== null}
        onOpenChange={(open) => !open && setSelectedRecordId(null)}
      >
        <SheetContent size="lg">
          {selectedEntry ? (
            <>
              <SheetHeader>
                <SheetTitle>{selectedEntry.row.tenantName}</SheetTitle>
                <SheetDescription>
                  {selectedEntry.row.feedVendor} · {selectedEntry.row.exchanges.join(", ")}
                </SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border p-3">
                    <p className="text-muted-foreground">Non-Pro Seats</p>
                    <p className="mt-1 font-mono text-base font-semibold tabular-nums">
                      {selectedEntry.row.nonProSeats.toLocaleString()}
                    </p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="text-muted-foreground">Professional Seats</p>
                    <p className="mt-1 font-mono text-base font-semibold tabular-nums">
                      {selectedEntry.row.proSeats.toLocaleString()}
                    </p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="text-muted-foreground">Expected Fee</p>
                    <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
                      {formatCurrency(selectedEntry.recon.expectedExchangeFeeUsd)}
                    </p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="text-muted-foreground">Billed / Variance</p>
                    <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
                      {formatCurrency(selectedEntry.row.billedToTenantUsd)}
                    </p>
                    <p
                      className={cn(
                        "font-mono text-[11px] tabular-nums",
                        selectedEntry.recon.varianceUsd < -50
                          ? "text-amber-700 dark:text-amber-400"
                          : "text-emerald-700 dark:text-emerald-400",
                      )}
                    >
                      {selectedEntry.recon.varianceUsd > 0 ? "+" : ""}
                      {formatCurrency(selectedEntry.recon.varianceUsd)}
                    </p>
                  </div>
                </div>

                <div className="rounded-lg border bg-muted/20 p-3 space-y-1">
                  <p className="font-medium text-foreground">Attestation Timeline</p>
                  <p className="text-muted-foreground">
                    Last sync: {formatUtcDate(selectedEntry.row.lastAttestationSyncAt)}
                  </p>
                  <p className="text-muted-foreground">
                    Last Pro notice: {formatUtcDate(selectedEntry.row.auditNotifiedAt)}
                  </p>
                  <p className="text-muted-foreground">
                    Open discrepancies: {selectedEntry.row.flaggedProDiscrepancies}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const id = selectedEntry.row.tenantId;
                      setSelectedRecordId(null);
                      navigate("tenant-detail", { id });
                    }}
                  >
                    Open Tenant Detail
                    <ArrowUpRight className="ms-1 h-3.5 w-3.5 rtl:-scale-x-100" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelectedRecordId(null);
                      navigate("exchange-data-metering");
                    }}
                  >
                    <Activity className="me-1.5 h-3.5 w-3.5" />
                    Exchange Data Metering
                  </Button>
                </div>
              </SheetBody>
              <SheetFooter className="sm:justify-end">
                <Button variant="outline" size="sm" onClick={() => setSelectedRecordId(null)}>
                  Close
                </Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Verify Re-Attestation / Close Discrepancy Dialog */}
      <Dialog
        open={resolveTarget !== null}
        onOpenChange={(open) => !open && setResolveTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Verify Re-Attestation — {resolveTarget?.tenantName ?? ""}
            </DialogTitle>
            <DialogDescription>
              Choose how the {resolveTarget?.flaggedProDiscrepancies ?? 0} flagged{" "}
              {resolveTarget?.feedVendor ?? ""} seat(s) were resolved after tenant outreach.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2.5 text-xs">
            <Button
              className="h-auto w-full flex-col items-start gap-1 py-3 text-start"
              onClick={() => handleResolveDiscrepancy("converted_to_pro")}
            >
              <span className="font-semibold">Convert Flagged Seats to Professional</span>
              <span className="text-[11px] font-normal opacity-90">
                Moves {resolveTarget?.flaggedProDiscrepancies ?? 0} seats from Non-Pro ($12/mo) to
                Professional ($135/mo) and clears the discrepancy flag.
              </span>
            </Button>
            <Button
              variant="outline"
              className="h-auto w-full flex-col items-start gap-1 py-3 text-start"
              onClick={() => handleResolveDiscrepancy("verified_non_pro")}
            >
              <span className="font-semibold">Verified Eligible Non-Professional</span>
              <span className="text-[11px] font-normal text-muted-foreground">
                Keeps seats on Non-Pro tier after confirming signed non-commercial trader declarations.
              </span>
            </Button>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setResolveTarget(null)}>
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
