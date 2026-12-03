"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Award,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  PenLine,
  Printer,
  ShieldCheck,
} from "lucide-react";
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
import { useToast } from "@/hooks/use-toast";
import { getActiveAccount, signFundedAgreement, useTraderStore } from "@/lib/trader-store";
import { KpiMetricCard, PageHeader, formatUsd } from "@/components/trader/shared";

export function CertificatesPage() {
  const store = useTraderStore();
  const certs = store.documents.filter((d) => d.kind === "certificate");
  return (
    <div className="space-y-6">
      <PageHeader
        title="Funded & Payout Certificates"
        description="Official signed milestone certificates verifiable by reference ID."
      />
      <div className="grid gap-5 md:grid-cols-2">
        {certs.map((c) => (
          <Card key={c.id} className="border-primary/30 bg-gradient-to-br from-card to-primary/5">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <Award className="h-6 w-6 text-primary" />
                <span className="font-mono text-xs font-medium text-muted-foreground">{c.refCode}</span>
              </div>
              <CardTitle className="mt-2 text-lg">{c.title}</CardTitle>
              <CardDescription>{c.subtitle}</CardDescription>
            </CardHeader>
            <CardContent className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Issued {c.issuedAt}</span>
              <Button variant="outline" size="sm" asChild>
                <Link href={`/document-viewer?id=${c.id}`}>Open Certificate</Link>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function AccountStatementPage() {
  const store = useTraderStore();
  const active = getActiveAccount(store);
  const trades = store.closedTrades.filter((t) => t.accountId === active.id);

  const totalNet = trades.reduce((s, t) => s + t.netPnl, 0);
  const totalFees = trades.reduce((s, t) => s + t.commissionUsd + t.swapUsd, 0);
  const totalGross = totalNet - totalFees;

  const downloadCsv = () => {
    const header = "TradeID,Account,Symbol,Side,Lots,NetPnL,ClosedAt\n";
    const rows = trades
      .map((t) => [t.id, t.accountId, t.symbol, t.side, t.lots, t.netPnl, t.closedAt].join(","))
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${active.id}-statement.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Account Statements"
        description="Consolidated realized ledger, swaps, and commissions for accounting & tax prep."
        actions={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="mr-1.5 h-4 w-4" />
              Print Statement
            </Button>
            <Button size="sm" onClick={downloadCsv}>
              <Download className="mr-1.5 h-4 w-4" />
              Download CSV Statement
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label="Gross Realized Trading P&L"
          value={formatUsd(totalGross, true)}
          hint={`${trades.length} settled tickets`}
          tone={totalGross >= 0 ? "positive" : "danger"}
        />
        <KpiMetricCard
          label="Commissions & Overnight Swaps"
          value={formatUsd(totalFees, true)}
          hint="Institutional raw spread schedule"
        />
        <KpiMetricCard
          label="Net Account Ledger Total"
          value={formatUsd(totalNet, true)}
          hint={`Account ${active.id} (${active.label})`}
          tone={totalNet >= 0 ? "positive" : "danger"}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FileSpreadsheet className="h-4 w-4 text-primary" />
            Statement Ledger — {active.id} ({active.label})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Ticket</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Symbol</TableHead>
                <TableHead>Commission / Swap</TableHead>
                <TableHead className="text-right">Net P&amp;L</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {trades.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="font-mono text-xs">{t.id}</TableCell>
                  <TableCell className="font-mono text-xs">{t.closedAt.slice(0, 10)}</TableCell>
                  <TableCell className="font-mono font-semibold">{t.symbol}</TableCell>
                  <TableCell className="font-mono text-xs tabular-nums text-muted-foreground">
                    {formatUsd(t.commissionUsd)} / {formatUsd(t.swapUsd)}
                  </TableCell>
                  <TableCell
                    className={`text-right font-mono font-semibold tabular-nums ${
                      t.netPnl >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"
                    }`}
                  >
                    {formatUsd(t.netPnl, true)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

export function DocumentsPage() {
  const store = useTraderStore();
  return (
    <div className="space-y-6">
      <PageHeader
        title="Documents Vault"
        description="Signed trader agreements, official certificates, monthly statements, invoices, and tax summaries."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/tax-documents">Tax Center</Link>
          </Button>
        }
      />
      <Card>
        <CardContent className="pt-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Type</TableHead>
                <TableHead>Document</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead>Issued</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {store.documents.map((d) => (
                <TableRow key={d.id}>
                  <TableCell>
                    <span className="font-mono text-xs uppercase text-muted-foreground">
                      {d.kind}
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className="font-medium text-sm">{d.title}</div>
                    <div className="text-xs text-muted-foreground">{d.subtitle}</div>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{d.refCode}</TableCell>
                  <TableCell className="font-mono text-xs">{d.issuedAt}</TableCell>
                  <TableCell className="text-right">
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/document-viewer?id=${d.id}`}>Open</Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

export function DocumentViewerPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const { toast } = useToast();
  const doc = store.documents.find((d) => d.id === params.get("id")) ?? store.documents[0];
  const isSigned = doc ? store.signedAgreementIds.includes(doc.id) : false;

  const copyRef = (val: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(val).catch(() => {});
    }
    toast({ title: "Document reference copied", description: val });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={doc ? doc.title : "Document Viewer"}
        description={doc ? `${doc.subtitle} · Ref ${doc.refCode}` : ""}
        actions={
          doc ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => copyRef(doc.refCode)}>
                <Copy className="mr-1.5 h-3.5 w-3.5" />
                Copy Ref
              </Button>
              <Button size="sm" onClick={() => window.print()}>
                <Printer className="mr-1.5 h-3.5 w-3.5" />
                Print / Save PDF
              </Button>
            </div>
          ) : null
        }
      />
      {doc ? (
        <Card className="border-primary/30 bg-gradient-to-b from-card via-card to-primary/5">
          <CardContent className="space-y-6 py-8">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/80 pb-5">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  {doc.kind === "certificate" ? (
                    <Award className="h-6 w-6" />
                  ) : (
                    <FileText className="h-6 w-6" />
                  )}
                </div>
                <div>
                  <div className="font-serif text-xl font-semibold">{store.profile.tenantName}</div>
                  <div className="text-xs text-muted-foreground">
                    Official Institutional Record · {doc.kind.toUpperCase()}
                  </div>
                </div>
              </div>
              <Badge variant="outline" className="font-mono">
                {doc.refCode}
              </Badge>
            </div>

            <div className="grid gap-4 rounded-xl border border-border/70 bg-background/60 p-5 sm:grid-cols-3 text-sm">
              <div>
                <div className="text-xs text-muted-foreground">Issued To</div>
                <div className="font-semibold text-foreground">{store.profile.fullName}</div>
                <div className="font-mono text-xs text-muted-foreground">{store.profile.traderId}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Issue Date &amp; Account</div>
                <div className="font-mono font-semibold">{doc.issuedAt}</div>
                <div className="font-mono text-xs text-muted-foreground">
                  {doc.accountId ?? "Profile-Wide"}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Verified Value / Seal</div>
                <div className="font-mono font-semibold text-primary">
                  {doc.amountLabel ?? "Verified Authenticated"}
                </div>
                <div className="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Cryptographically Logged
                </div>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-muted-foreground">
              This document certifies that <strong className="text-foreground">{store.profile.fullName}</strong>{" "}
              holds verified standing with <strong className="text-foreground">{store.profile.tenantName}</strong>{" "}
              under reference <span className="font-mono text-foreground">{doc.refCode}</span>.
              {doc.amountLabel ? ` Settled or verified sum: ${doc.amountLabel}.` : ""}
            </p>

            {doc.kind === "agreement" ? (
              <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-sm">
                  <div className="font-semibold">Independent Contractor Counter-Signature</div>
                  <div className="text-xs text-muted-foreground">
                    {isSigned
                      ? `Signed electronically by ${store.profile.fullName}`
                      : "Pending your electronic acceptance"}
                  </div>
                </div>
                {isSigned ? (
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" />
                    Counter-Signed
                  </span>
                ) : (
                  <Button
                    size="sm"
                    onClick={() => {
                      signFundedAgreement(doc.id);
                      toast({ title: "Funded Agreement counter-signed" });
                    }}
                  >
                    <PenLine className="mr-1.5 h-3.5 w-3.5" />
                    Sign Agreement
                  </Button>
                )}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" asChild>
                <Link href="/documents">Back to Documents Vault</Link>
              </Button>
              {doc.kind === "certificate" ? (
                <Button variant="ghost" asChild>
                  <Link href="/certificates">All Certificates</Link>
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

export function TaxDocumentsPage() {
  const store = useTraderStore();
  const taxDocs = store.documents.filter((d) => d.kind === "tax");
  return (
    <div className="space-y-6">
      <PageHeader
        title="Tax Documents & 1099-NEC Summary"
        description="Download annual independent contractor profit-split statements for tax filing."
      />
      <div className="grid gap-4 md:grid-cols-2">
        {taxDocs.map((d) => (
          <Card key={d.id}>
            <CardHeader>
              <CardTitle className="text-base">{d.title}</CardTitle>
              <CardDescription>{d.subtitle}</CardDescription>
            </CardHeader>
            <CardContent className="flex items-center justify-between">
              <span className="font-mono text-lg font-semibold tabular-nums">
                {d.amountLabel ?? "$11,400.00"}
              </span>
              <Button size="sm" asChild>
                <Link href={`/tax-statement-detail?id=${d.id}`}>Inspect Statement</Link>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function TaxStatementDetailPage() {
  return <DocumentViewerPage />;
}

export function InvoiceDetailPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const orderNum = params.get("order");
  const purchase =
    store.purchases.find((p) => p.orderNumber === orderNum) ?? store.purchases[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title={purchase ? `Invoice ${purchase.orderNumber}` : "Invoice Detail"}
        description="Itemized challenge fee receipt."
        actions={
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="mr-1.5 h-4 w-4" />
            Print Invoice
          </Button>
        }
      />
      {purchase ? (
        <Card>
          <CardContent className="grid gap-4 pt-6 text-sm sm:grid-cols-4">
            <div>
              <div className="text-xs text-muted-foreground">Program</div>
              <div className="font-semibold">{purchase.planName}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Platform</div>
              <div className="font-medium">{purchase.platform}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Payment Method</div>
              <div>{purchase.paymentMethodLabel}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Amount Paid</div>
              <div className="font-mono text-lg font-bold tabular-nums">
                ${purchase.amountPaidUsd.toFixed(2)}
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
