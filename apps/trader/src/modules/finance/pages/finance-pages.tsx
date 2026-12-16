"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowUpRight,
  Award,
  Ban,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  PenLine,
  Printer,
  QrCode,
  RotateCcw,
  Search,
  Share2,
  ShieldCheck,
} from "lucide-react";
import {
  CERT_CANVAS_HEIGHT,
  CERT_CANVAS_WIDTH,
  PROP_CERT_ISSUED_STORAGE_KEY,
  buildCertificateSvg,
  buildVerificationUrl,
  computeCertFingerprint,
  createSeedGlobalTemplates,
  type CertType,
  type IssuedCertificateRecord,
} from "@pfaas/platform-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import {
  getActiveAccount,
  signFundedAgreement,
  submitTaxResidencyForm,
  useTraderStore,
  type TraderDocumentItem,
  type TraderStoreState,
} from "@/lib/trader-store";
import { filterDocuments } from "@/lib/trader-flow-helpers";
import { KpiMetricCard, PageHeader, formatUsd } from "@/components/trader/shared";
import { QrCodeSvg, buildQrSvgDataUrl } from "@/components/trader/qr-code-svg";

const SEED_CERT_TEMPLATES = createSeedGlobalTemplates();

function buildTraderCertArtifacts(doc: TraderDocumentItem, store: TraderStoreState) {
  const isPayout = doc.title.toLowerCase().includes("payout");
  const isPhase = doc.title.toLowerCase().includes("phase");
  const certType: CertType = isPayout
    ? "payout"
    : isPhase
      ? "phase_pass"
      : "funded_trader";
  const template =
    SEED_CERT_TEMPLATES.find((t) => t.certType === certType) ?? SEED_CERT_TEMPLATES[0];
  const account = store.accounts.find((a) => a.id === doc.accountId) ?? getActiveAccount(store);
  const verificationUrl = buildVerificationUrl(
    doc.refCode,
    undefined,
    store.profile.tenantId,
  );
  const fingerprint = computeCertFingerprint({
    id: doc.id,
    verificationCode: doc.refCode,
    traderEmail: store.profile.email,
    certType,
    issuedAt: doc.issuedAt,
    metricDisplay: doc.amountLabel ?? formatUsd(account.startingBalance),
  });
  const qrDataUrl = buildQrSvgDataUrl(verificationUrl, 160);
  const svgMarkup = buildCertificateSvg(
    template,
    {
      traderName: store.profile.fullName,
      accountSize: formatUsd(account.startingBalance),
      challengeName: account.programName,
      payoutAmount: doc.amountLabel ?? formatUsd(account.totalWithdrawnUsd || 6375),
      profitSplit: `${account.profitSplitPct}%`,
      issuedDateIso: doc.issuedAt,
      verificationCode: doc.refCode,
      firmName: store.profile.tenantName,
    },
    {
      qrDataUrl,
      fingerprint,
      verificationUrl,
      showHashFooter: true,
    },
  );
  return { svgMarkup, verificationUrl, fingerprint };
}

function downloadCertificateSvg(doc: TraderDocumentItem, svgMarkup: string) {
  const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${doc.refCode.toLowerCase()}.svg`;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadCertificatePng(
  doc: TraderDocumentItem,
  svgMarkup: string,
  onDone?: (ok: boolean) => void,
) {
  const svgBlob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);
  const img = new window.Image();
  img.onload = () => {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = CERT_CANVAS_WIDTH;
      canvas.height = CERT_CANVAS_HEIGHT;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        onDone?.(false);
        return;
      }
      ctx.fillStyle = "#FAF7F0";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const pngUrl = canvas.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = pngUrl;
      a.download = `${doc.refCode.toLowerCase()}.png`;
      a.click();
      onDone?.(true);
    } catch {
      onDone?.(false);
    } finally {
      URL.revokeObjectURL(url);
    }
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    onDone?.(false);
  };
  img.src = url;
}

function CertificateShareVerifyDialog({
  doc,
  store,
  open,
  onOpenChange,
}: {
  doc: TraderDocumentItem | null;
  store: TraderStoreState;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { toast } = useToast();
  if (!doc) return null;
  const { verificationUrl, fingerprint } = buildTraderCertArtifacts(doc, store);

  const copyText = (label: string, val: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(val).catch(() => {});
    }
    toast({ title: `${label} copied`, description: val });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <QrCode className="h-4 w-4 text-primary" />
            Share &amp; Verify Official Certificate
          </DialogTitle>
          <DialogDescription>
            Anyone can verify this credential using the link, reference code, or QR seal below.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center gap-4 rounded-xl border border-border/80 bg-muted/25 p-4 sm:flex-row">
          <div className="shrink-0 overflow-hidden rounded-lg border border-border bg-white p-2">
            <QrCodeSvg value={verificationUrl} size={132} label={`QR verification seal for ${doc.refCode}`} />
          </div>
          <div className="min-w-0 flex-1 space-y-2 text-xs">
            <div className="font-semibold text-foreground">{doc.title}</div>
            <div>
              <div className="text-[11px] text-muted-foreground">Verification Code</div>
              <div className="font-mono font-semibold text-foreground">{doc.refCode}</div>
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground">Cryptographic Seal</div>
              <div className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                {fingerprint}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-medium text-muted-foreground">Public Verification URL</div>
          <div className="flex items-center gap-2">
            <Input readOnly value={verificationUrl} className="font-mono text-xs" />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => copyText("Verification URL", verificationUrl)}
            >
              <Copy className="mr-1.5 h-3.5 w-3.5" />
              Copy Link
            </Button>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => copyText("Reference Code", doc.refCode)}
          >
            Copy Ref Code
          </Button>
          <Button type="button" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

let cachedPropCertRaw: string | null | undefined = undefined;
let cachedPropCertList: IssuedCertificateRecord[] = [];

function readIssuedPropCertificates(): IssuedCertificateRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(PROP_CERT_ISSUED_STORAGE_KEY);
    if (raw === cachedPropCertRaw) return cachedPropCertList;
    cachedPropCertRaw = raw;
    if (!raw) {
      cachedPropCertList = [];
      return cachedPropCertList;
    }
    const parsed = JSON.parse(raw);
    cachedPropCertList = Array.isArray(parsed)
      ? (parsed as IssuedCertificateRecord[])
      : [];
    return cachedPropCertList;
  } catch {
    return [];
  }
}

function subscribePropCertificates(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === PROP_CERT_ISSUED_STORAGE_KEY || e.key === null) {
      cachedPropCertRaw = undefined;
      cb();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

const EMPTY_ISSUED_CERTS: IssuedCertificateRecord[] = [];

export function CertificatesPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [shareDoc, setShareDoc] = useState<TraderDocumentItem | null>(null);
  const propIssued = useSyncExternalStore(
    subscribePropCertificates,
    readIssuedPropCertificates,
    () => EMPTY_ISSUED_CERTS,
  );

  const localCerts = store.documents
    .filter((d) => d.kind === "certificate")
    .map((d) => {
      const match = propIssued.find(
        (r) => r.verificationCode === d.refCode || r.id === d.id,
      );
      return {
        doc: d,
        revoked: match?.status === "revoked",
        revokedReason: match?.revokedReason,
      };
    });

  const extraPropCerts = propIssued
    .filter(
      (r) =>
        !localCerts.some(
          (item) =>
            item.doc.refCode === r.verificationCode || item.doc.id === r.id,
        ),
    )
    .map((r) => ({
      doc: {
        id: r.id,
        kind: "certificate" as const,
        title: `${r.templateName} — ${r.metricDisplay}`,
        subtitle: `Issued by Prop Firm Operations (${r.challengeName})`,
        accountId: store.activeAccountId,
        issuedAt: r.issuedAt.slice(0, 10),
        amountLabel: r.metricDisplay,
        refCode: r.verificationCode,
      },
      revoked: r.status === "revoked",
      revokedReason: r.revokedReason,
    }));

  const certs = [...extraPropCerts, ...localCerts];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Funded & Payout Certificates"
        description="Official signed milestone certificates downloadable as vector SVG, high-resolution PNG, or verifiable QR links."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/trader-record/alex-rivera">
              <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
              Public Track Record
            </Link>
          </Button>
        }
      />
      <div className="grid gap-5 md:grid-cols-2">
        {certs.map(({ doc: c, revoked, revokedReason }) => {
          const { svgMarkup } = buildTraderCertArtifacts(c, store);
          const previewDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
          return (
            <Card
              key={c.id}
              className={`overflow-hidden ${
                revoked
                  ? "border-destructive/50 bg-destructive/5 opacity-85"
                  : "border-primary/30 bg-gradient-to-br from-card to-primary/5"
              }`}
            >
              <div className="border-b border-border/60 bg-muted/30 p-3">
                <img
                  src={previewDataUrl}
                  alt={c.title}
                  className={`aspect-[1120/792] w-full rounded-lg border border-border/70 object-cover shadow-xs ${
                    revoked ? "grayscale" : ""
                  }`}
                />
              </div>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Award className={`h-5 w-5 ${revoked ? "text-destructive" : "text-primary"}`} />
                    {revoked ? (
                      <Badge variant="destructive" className="text-[10px] uppercase">
                        <Ban className="mr-1 h-3 w-3" />
                        Revoked
                      </Badge>
                    ) : null}
                  </div>
                  <span className="font-mono text-xs font-medium text-muted-foreground">{c.refCode}</span>
                </div>
                <CardTitle className="mt-1.5 text-base">{c.title}</CardTitle>
                <CardDescription>
                  {revoked
                    ? revokedReason || "This certificate was revoked by Prop Firm Compliance."
                    : `${c.subtitle} · Issued ${c.issuedAt}`}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-2 pt-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={revoked}
                  onClick={() => {
                    downloadCertificateSvg(c, svgMarkup);
                    toast({ title: `Downloaded ${c.refCode}.svg` });
                  }}
                >
                  <Download className="mr-1.5 h-3.5 w-3.5" />
                  SVG
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={revoked}
                  onClick={() =>
                    downloadCertificatePng(c, svgMarkup, (ok) =>
                      toast({
                        title: ok ? `Downloaded ${c.refCode}.png` : "PNG export failed",
                        variant: ok ? "default" : "destructive",
                      }),
                    )
                  }
                >
                  <ImageIcon className="mr-1.5 h-3.5 w-3.5" />
                  PNG
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={revoked}
                  onClick={() => setShareDoc(c)}
                >
                  <Share2 className="mr-1.5 h-3.5 w-3.5" />
                  Share &amp; Verify
                </Button>
                <Button variant="default" size="sm" className="ml-auto" asChild>
                  <Link href={`/document-viewer?id=${c.id}`}>Inspect</Link>
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <CertificateShareVerifyDialog
        doc={shareDoc}
        store={store}
        open={Boolean(shareDoc)}
        onOpenChange={(open) => !open && setShareDoc(null)}
      />
    </div>
  );
}

export function AccountStatementPage() {
  const store = useTraderStore();
  const active = getActiveAccount(store);
  const trades = store.closedTrades.filter((t) => t.accountId === active.id);
  const [outcomeFilter, setOutcomeFilter] = useState<"ALL" | "WIN" | "LOSS">("ALL");
  const [query, setQuery] = useState("");

  const totalNet = trades.reduce((s, t) => s + t.netPnl, 0);
  const totalFees = trades.reduce((s, t) => s + t.commissionUsd + t.swapUsd, 0);
  const totalGross = totalNet - totalFees;

  const filteredTrades = trades.filter((t) => {
    if (outcomeFilter === "WIN" && t.netPnl < 0) return false;
    if (outcomeFilter === "LOSS" && t.netPnl >= 0) return false;
    const q = query.trim().toLowerCase();
    if (q && !`${t.id} ${t.symbol} ${t.side} ${t.setupTag}`.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  const maxAbsPnl = Math.max(1, ...trades.map((t) => Math.abs(t.netPnl)));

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

      <Card className="gap-0 overflow-hidden border-border/85 py-0 shadow-xs">
        <CardHeader className="flex flex-col gap-3 border-b border-border/65 bg-gradient-to-br from-emerald-500/[0.06] via-card to-card px-6 pt-5 pb-4 xl:flex-row xl:items-end xl:justify-between [.border-b]:pb-4">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
              <FileSpreadsheet className="h-4 w-4 text-primary" />
              Statement Ledger — {active.id} ({active.label})
            </CardTitle>
            <CardDescription className="text-xs">
              Ticket-level execution audit with commissions, overnight swaps, and realized R-multiples.
            </CardDescription>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center shrink-0">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1 shrink-0">
              {[
                { id: "ALL" as const, label: `All (${trades.length})` },
                { id: "WIN" as const, label: `Winners (${trades.filter((t) => t.netPnl >= 0).length})` },
                { id: "LOSS" as const, label: `Losers (${trades.filter((t) => t.netPnl < 0).length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setOutcomeFilter(t.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    outcomeFilter === t.id
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-52">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search ticket or symbol..."
                className="h-9 pl-8 text-xs"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {filteredTrades.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">
                  No ledger tickets match &ldquo;{query.trim() || outcomeFilter}&rdquo;
                </p>
                <p className="text-xs text-muted-foreground">
                  Reset filters to inspect all closed statement entries for {active.id}.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setOutcomeFilter("ALL");
                  setQuery("");
                }}
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                Reset Filters
              </Button>
            </div>
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow className="border-b border-border/70 bg-muted/35 hover:bg-muted/35">
                      <TableHead className="pl-6 text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Ticket &amp; Date
                      </TableHead>
                      <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Instrument
                      </TableHead>
                      <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Entry → Exit
                      </TableHead>
                      <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Comm / Swap
                      </TableHead>
                      <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                        R-Mult
                      </TableHead>
                      <TableHead className="text-right text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Net P&amp;L
                      </TableHead>
                      <TableHead className="pr-6 text-right text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Detail
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredTrades.map((t) => {
                      const barPct = Math.max(8, Math.min(100, Math.round((Math.abs(t.netPnl) / maxAbsPnl) * 100)));
                      return (
                        <TableRow key={t.id} className="transition-colors hover:bg-muted/35">
                          <TableCell className="pl-6 py-3.5 align-middle">
                            <div className="font-mono text-xs font-semibold text-foreground">{t.id}</div>
                            <div className="font-mono text-[11px] text-muted-foreground">
                              {t.closedAt.slice(0, 10)} · {t.setupTag}
                            </div>
                          </TableCell>
                          <TableCell className="py-3.5 align-middle">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-sm font-semibold text-foreground">{t.symbol}</span>
                              <span
                                className={`font-mono text-[11px] font-semibold ${
                                  t.side === "BUY"
                                    ? "text-emerald-700 dark:text-emerald-400"
                                    : "text-destructive"
                                }`}
                              >
                                {t.side}
                              </span>
                            </div>
                            <div className="font-mono text-[11px] text-muted-foreground tabular-nums">
                              {t.lots.toFixed(2)} lots
                            </div>
                          </TableCell>
                          <TableCell className="py-3.5 align-middle font-mono text-xs text-muted-foreground tabular-nums">
                            {t.entryPrice} → {t.exitPrice}
                          </TableCell>
                          <TableCell className="py-3.5 align-middle font-mono text-xs text-muted-foreground tabular-nums">
                            {formatUsd(t.commissionUsd)} / {formatUsd(t.swapUsd)}
                          </TableCell>
                          <TableCell className="py-3.5 align-middle font-mono text-xs font-semibold tabular-nums">
                            {typeof t.rMultiple === "number" ? (
                              <span
                                className={
                                  t.rMultiple >= 0
                                    ? "text-emerald-700 dark:text-emerald-400"
                                    : "text-destructive"
                                }
                              >
                                {t.rMultiple >= 0 ? "+" : ""}
                                {t.rMultiple.toFixed(2)}R
                              </span>
                            ) : (
                              "—"
                            )}
                          </TableCell>
                          <TableCell className="py-3.5 text-right align-middle">
                            <div className="flex items-center justify-end gap-2.5">
                              <div className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-muted sm:block">
                                <div
                                  className={`h-full rounded-full ${
                                    t.netPnl >= 0
                                      ? "bg-emerald-600 dark:bg-emerald-400"
                                      : "bg-destructive"
                                  }`}
                                  style={{ width: `${barPct}%` }}
                                />
                              </div>
                              <span
                                className={`font-mono text-sm font-semibold tabular-nums ${
                                  t.netPnl >= 0
                                    ? "text-emerald-700 dark:text-emerald-400"
                                    : "text-destructive"
                                }`}
                              >
                                {formatUsd(t.netPnl, true)}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className="pr-6 py-3.5 text-right align-middle">
                            <Button variant="ghost" size="sm" asChild>
                              <Link href={`/trade-detail?id=${t.id}`} className="whitespace-nowrap">
                                Inspect
                                <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                              </Link>
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
              <div className="space-y-3 p-4 md:hidden">
                {filteredTrades.map((t) => (
                  <div
                    key={t.id}
                    className="space-y-2 rounded-xl border border-border/80 bg-muted/20 p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-sm font-semibold">{t.symbol}</span>{" "}
                        <span
                          className={`font-mono font-semibold ${
                            t.side === "BUY" ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"
                          }`}
                        >
                          {t.side} {t.lots.toFixed(2)}L
                        </span>
                      </div>
                      <span
                        className={`font-mono text-sm font-semibold tabular-nums ${
                          t.netPnl >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"
                        }`}
                      >
                        {formatUsd(t.netPnl, true)}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-muted-foreground tabular-nums">
                      {t.id} · {t.closedAt.slice(0, 10)} · {t.entryPrice} → {t.exitPrice}
                    </div>
                    <div className="flex items-center justify-between border-t border-border/60 pt-2">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        Comm {formatUsd(t.commissionUsd)} · Swap {formatUsd(t.swapUsd)}
                      </span>
                      <Button variant="outline" size="sm" className="h-7 px-2 text-xs" asChild>
                        <Link href={`/trade-detail?id=${t.id}`}>Inspect</Link>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/65 bg-muted/20 px-6 py-3 text-xs text-muted-foreground">
          <span>
            Showing {filteredTrades.length} of {trades.length} settled tickets on {active.id}.
          </span>
          <Link
            href="/performance-analytics"
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline whitespace-nowrap"
          >
            Open Performance Analytics
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </Card>
    </div>
  );
}

export function DocumentsPage() {
  const store = useTraderStore();
  const [kindFilter, setKindFilter] = useState("all");
  const [query, setQuery] = useState("");

  const filteredDocs = filterDocuments(store.documents, kindFilter, query);

  const kindTabs = [
    { id: "all", label: `All (${store.documents.length})` },
    { id: "certificate", label: "Certificates" },
    { id: "agreement", label: "Agreements" },
    { id: "statement", label: "Statements" },
    { id: "invoice", label: "Invoices" },
    { id: "tax", label: "Tax" },
  ];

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
        <CardContent className="flex flex-col gap-3 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
            {kindTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setKindFilter(t.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  kindFilter === t.id
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="relative w-full lg:w-64">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search document or ref..."
              className="h-9 pl-8 text-xs"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-4">
          {filteredDocs.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
              <p className="text-sm text-muted-foreground">
                No documents match your current category or search query.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setKindFilter("all");
                  setQuery("");
                }}
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                Reset Filters
              </Button>
            </div>
          ) : (
            <>
              <div className="hidden md:block">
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
                    {filteredDocs.map((d) => (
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
              </div>
              <div className="space-y-3 md:hidden">
                {filteredDocs.map((d) => (
                  <div
                    key={d.id}
                    className="space-y-2 rounded-xl border border-border/80 bg-muted/20 p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline" className="font-mono text-[10px] uppercase">
                        {d.kind}
                      </Badge>
                      <span className="font-mono text-[11px] text-muted-foreground">{d.issuedAt}</span>
                    </div>
                    <div className="text-sm font-semibold text-foreground">{d.title}</div>
                    <p className="text-muted-foreground">{d.subtitle}</p>
                    <div className="flex items-center justify-between border-t border-border/60 pt-2">
                      <span className="font-mono text-[11px] text-muted-foreground">{d.refCode}</span>
                      <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs" asChild>
                        <Link href={`/document-viewer?id=${d.id}`}>Open</Link>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function DocumentViewerPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const { toast } = useToast();
  const [shareOpen, setShareOpen] = useState(false);
  const doc = store.documents.find((d) => d.id === params.get("id")) ?? store.documents[0];
  const isSigned = doc ? store.signedAgreementIds.includes(doc.id) : false;
  const certArtifacts = doc && doc.kind === "certificate" ? buildTraderCertArtifacts(doc, store) : null;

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
              {certArtifacts ? (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      downloadCertificateSvg(doc, certArtifacts.svgMarkup);
                      toast({ title: `Downloaded ${doc.refCode}.svg` });
                    }}
                  >
                    <Download className="mr-1.5 h-3.5 w-3.5" />
                    Download SVG
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      downloadCertificatePng(doc, certArtifacts.svgMarkup, (ok) =>
                        toast({
                          title: ok ? `Downloaded ${doc.refCode}.png` : "PNG export failed",
                          variant: ok ? "default" : "destructive",
                        }),
                      )
                    }
                  >
                    <ImageIcon className="mr-1.5 h-3.5 w-3.5" />
                    Download PNG
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setShareOpen(true)}>
                    <Share2 className="mr-1.5 h-3.5 w-3.5" />
                    Share &amp; Verify
                  </Button>
                </>
              ) : (
                <Button variant="outline" size="sm" onClick={() => copyRef(doc.refCode)}>
                  <Copy className="mr-1.5 h-3.5 w-3.5" />
                  Copy Ref
                </Button>
              )}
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
            {certArtifacts ? (
              <div className="overflow-hidden rounded-xl border border-border/80 bg-muted/20 p-3">
                <img
                  src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(certArtifacts.svgMarkup)}`}
                  alt={doc.title}
                  className="mx-auto aspect-[1120/792] w-full max-w-4xl rounded-lg shadow-sm"
                />
              </div>
            ) : null}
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
      <CertificateShareVerifyDialog
        doc={doc ?? null}
        store={store}
        open={shareOpen}
        onOpenChange={setShareOpen}
      />
    </div>
  );
}

export function TaxDocumentsPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const taxDocs = store.documents.filter((d) => d.kind === "tax");
  const [formType, setFormType] = useState<"W-8BEN" | "W-9">(store.taxResidency.formType);
  const [legalName, setLegalName] = useState(store.taxResidency.legalName || store.profile.fullName);
  const [country, setCountry] = useState(store.taxResidency.country || store.profile.country);
  const [tinLast4, setTinLast4] = useState(store.taxResidency.tinLast4 || "4821");

  const handleSignTaxForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (legalName.trim().length < 2 || tinLast4.trim().length < 4) {
      toast({
        title: "Incomplete tax residency fields",
        description: "Enter your full legal name and the last 4 digits of your TIN / SSN.",
        variant: "destructive",
      });
      return;
    }
    submitTaxResidencyForm({
      formType,
      legalName,
      country,
      tinLast4,
    });
    toast({
      title: `${formType} Tax Residency E-Signed`,
      description: `Certificate archived in Documents Vault for ${legalName.trim()}.`,
    });
  };

  const handleExportAnnualTaxCsv = () => {
    const header = "PayoutID,AccountID,GrossProfitUSD,TraderSharePct,NetPayoutUSD,Method,Status,RequestedAt,SettledAt\n";
    const rows = store.payouts
      .map((p) =>
        [
          p.id,
          p.accountId,
          p.grossProfitUsd.toFixed(2),
          p.traderSharePct,
          p.netPayoutUsd.toFixed(2),
          `"${p.methodLabel}"`,
          p.status,
          p.requestedAt,
          p.settledAt ?? "",
        ].join(","),
      )
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `apex-markets-annual-tax-summary-${new Date().getFullYear()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Annual Tax CSV exported" });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tax Documents & 1099-NEC Summary"
        description="Complete W-8BEN / W-9 tax residency certification and download annual independent contractor profit-split statements."
        actions={
          <Button size="sm" variant="outline" onClick={handleExportAnnualTaxCsv}>
            <Download className="mr-1.5 h-4 w-4" />
            Export Annual Tax CSV
          </Button>
        }
      />

      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <PenLine className="h-4 w-4 text-primary" />
              W-8BEN / W-9 Tax Residency E-Sign
            </CardTitle>
            <CardDescription>
              Required once per calendar year for compliant independent contractor profit-split reporting.
            </CardDescription>
          </div>
          <Badge variant={store.taxResidency.status === "signed" ? "default" : "secondary"}>
            {store.taxResidency.status === "signed"
              ? `${store.taxResidency.formType} Signed (${store.taxResidency.signedAt?.slice(0, 10) ?? "On File"})`
              : "Signature Pending"}
          </Badge>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSignTaxForm} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label>Tax Form Type</Label>
              <Select
                value={formType}
                onValueChange={(v) => setFormType(v as "W-8BEN" | "W-9")}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="W-9">Form W-9 (US Person)</SelectItem>
                  <SelectItem value="W-8BEN">Form W-8BEN (Non-US Beneficial Owner)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tax-legal-name">Legal Name (E-Signature)</Label>
              <Input
                id="tax-legal-name"
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tax-country">Tax Residency Country</Label>
              <Input
                id="tax-country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tax-tin">TIN / SSN (Last 4 Digits)</Label>
              <Input
                id="tax-tin"
                maxLength={4}
                value={tinLast4}
                onChange={(e) => setTinLast4(e.target.value.replace(/\D/g, ""))}
                className="font-mono"
              />
            </div>
            <div className="flex items-center justify-between gap-3 sm:col-span-2 lg:col-span-4">
              <p className="text-xs text-muted-foreground">
                By e-signing, you certify under penalties of perjury that the residency and TIN details above are accurate.
              </p>
              <Button type="submit" size="sm">
                <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                E-Sign {formType}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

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
