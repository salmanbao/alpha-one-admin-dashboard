"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Award, Download, FileSpreadsheet, FileText } from "lucide-react";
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
import { getActiveAccount, useTraderStore } from "@/lib/trader-store";
import { PageHeader, formatUsd } from "@/components/trader/shared";

export function CertificatesPage() {
  const store = useTraderStore();
  const certs = store.documents.filter((d) => d.kind === "certificate");
  return (
    <div className="space-y-6">
      <PageHeader
        title="Funded & Payout Certificates"
        description="Official signed milestone certificates verifiable by QR/reference ID."
      />
      <div className="grid gap-5 md:grid-cols-2">
        {certs.map((c) => (
          <Card key={c.id} className="border-primary/30 bg-gradient-to-br from-card to-primary/5">
            <CardHeader>
              <div className="flex items-center justify-between">
                <Award className="h-6 w-6 text-primary" />
                <Badge variant="outline" className="font-mono text-[11px]">{c.refCode}</Badge>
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
          <Button size="sm" onClick={downloadCsv}>
            <Download className="mr-1.5 h-4 w-4" />
            Download CSV Statement
          </Button>
        }
      />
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
                <TableHead className="text-right">Net P&L</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {trades.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="font-mono text-xs">{t.id}</TableCell>
                  <TableCell className="font-mono text-xs">{t.closedAt.slice(0, 10)}</TableCell>
                  <TableCell className="font-mono font-semibold">{t.symbol}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {formatUsd(t.commissionUsd)} / {formatUsd(t.swapUsd)}
                  </TableCell>
                  <TableCell className="text-right font-mono font-semibold">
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
                    <Badge variant="outline" className="uppercase text-[10px]">
                      {d.kind}
                    </Badge>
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
  const doc = store.documents.find((d) => d.id === params.get("id")) ?? store.documents[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title={doc ? doc.title : "Document Viewer"}
        description={doc ? `${doc.subtitle} · Ref ${doc.refCode}` : ""}
      />
      {doc ? (
        <Card className="border-primary/20">
          <CardContent className="space-y-4 py-8">
            <div className="flex items-center justify-between border-b pb-4">
              <div className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-primary" />
                <span className="font-serif text-lg font-semibold">{store.profile.tenantName}</span>
              </div>
              <Badge>{doc.refCode}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              Issued to <strong>{store.profile.fullName}</strong> ({store.profile.traderId}) on{" "}
              <strong>{doc.issuedAt}</strong>.
              {doc.amountLabel ? ` Verified amount: ${doc.amountLabel}.` : ""}
            </p>
            <Button variant="outline" asChild>
              <Link href="/documents">Back to Documents Vault</Link>
            </Button>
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
              <span className="font-mono text-lg font-semibold">{d.amountLabel ?? "$11,400.00"}</span>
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
      />
      {purchase ? (
        <Card>
          <CardContent className="grid gap-4 pt-6 sm:grid-cols-3 text-sm">
            <div>
              <div className="text-xs text-muted-foreground">Program</div>
              <div className="font-semibold">{purchase.planName}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Payment Method</div>
              <div>{purchase.paymentMethodLabel}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Amount Paid</div>
              <div className="font-mono text-lg font-bold">${purchase.amountPaidUsd.toFixed(2)}</div>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
