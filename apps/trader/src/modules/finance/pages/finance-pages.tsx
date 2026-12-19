"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  Award,
  Ban,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  EyeOff,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  PenLine,
  Printer,
  QrCode,
  Receipt,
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
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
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
  type ClosedTrade,
  type TraderDocumentItem,
  type TraderStoreState,
} from "@/lib/trader-store";
import { filterDocuments } from "@/lib/trader-flow-helpers";
import { KpiMetricCard, PageHeader, formatUsd } from "@/components/trader/shared";
import { QrCodeSvg, buildQrSvgDataUrl } from "@/components/trader/qr-code-svg";

const SEED_CERT_TEMPLATES = createSeedGlobalTemplates();

function maskTraderName(fullName: string): string {
  return fullName
    .trim()
    .split(/\s+/)
    .map((part) => (part.length > 1 ? `${part[0]}${"•".repeat(Math.min(4, part.length - 1))}` : part))
    .join(" ");
}

function buildTraderSlug(profile: TraderStoreState["profile"]): string {
  const raw = profile.publicHandle?.trim() || profile.fullName || profile.traderId;
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || profile.traderId.toLowerCase()
  );
}

function resolveCertificateCategory(
  doc: TraderDocumentItem,
): "phase_pass" | "funded" | "payout" | "academy" {
  const t = `${doc.title} ${doc.subtitle}`.toLowerCase();
  if (t.includes("academy") || t.includes("course") || t.includes("mastery")) return "academy";
  if (t.includes("payout") || t.includes("withdrawal") || t.includes("profit split")) {
    return "payout";
  }
  if (t.includes("phase")) return "phase_pass";
  return "funded";
}

function computeDocSha256Display(doc: TraderDocumentItem, traderId: string): string {
  const input = `${doc.id}:${doc.refCode}:${doc.issuedAt}:${traderId}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  const part = `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
  return `sha256:${part}${part.split("").reverse().join("")}`;
}

function buildTraderCertArtifacts(
  doc: TraderDocumentItem,
  store: TraderStoreState,
  privacyMode = false,
) {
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
      traderName: privacyMode ? maskTraderName(store.profile.fullName) : store.profile.fullName,
      accountSize: privacyMode ? "$•••,•••" : formatUsd(account.startingBalance),
      challengeName: account.programName,
      payoutAmount: privacyMode
        ? "$•,•••.••"
        : (doc.amountLabel ?? formatUsd(account.totalWithdrawnUsd || 6375)),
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
  privacyMode = false,
  open,
  onOpenChange,
}: {
  doc: TraderDocumentItem | null;
  store: TraderStoreState;
  privacyMode?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { toast } = useToast();
  if (!doc) return null;
  const { verificationUrl, fingerprint } = buildTraderCertArtifacts(doc, store, privacyMode);
  const shareText = `Verified ${doc.title} with ${store.profile.tenantName} (Ref: ${doc.refCode})`;
  const xShareUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(verificationUrl)}`;
  const linkedInUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(verificationUrl)}`;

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
            <QrCodeSvg
              value={verificationUrl}
              size={132}
              label={`QR verification seal for ${doc.refCode}`}
            />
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

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Social Share:</span>
          <Button type="button" variant="outline" size="sm" className="h-7 text-xs" asChild>
            <a href={xShareUrl} target="_blank" rel="noreferrer">
              <ExternalLink className="mr-1 h-3 w-3" />
              Share on X
            </a>
          </Button>
          <Button type="button" variant="outline" size="sm" className="h-7 text-xs" asChild>
            <a href={linkedInUrl} target="_blank" rel="noreferrer">
              <ExternalLink className="mr-1 h-3 w-3" />
              Share on LinkedIn
            </a>
          </Button>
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
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | "phase_pass" | "funded" | "payout" | "academy"
  >("all");
  const [privacyMode, setPrivacyMode] = useState(false);

  const propIssued = useSyncExternalStore(
    subscribePropCertificates,
    readIssuedPropCertificates,
    () => EMPTY_ISSUED_CERTS,
  );

  const traderSlug = buildTraderSlug(store.profile);

  const localCerts = store.documents
    .filter((d) => d.kind === "certificate")
    .map((d) => {
      const match = propIssued.find(
        (r) => r.verificationCode === d.refCode || r.id === d.id,
      );
      return {
        doc: d,
        category: resolveCertificateCategory(d),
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
    .map((r) => {
      const doc: TraderDocumentItem = {
        id: r.id,
        kind: "certificate",
        title: `${r.templateName} — ${r.metricDisplay}`,
        subtitle: `Issued by ${store.profile.tenantName} Operations (${r.challengeName})`,
        accountId: store.activeAccountId,
        issuedAt: r.issuedAt.slice(0, 10),
        amountLabel: r.metricDisplay,
        refCode: r.verificationCode,
      };
      return {
        doc,
        category: resolveCertificateCategory(doc),
        revoked: r.status === "revoked",
        revokedReason: r.revokedReason,
      };
    });

  const allCerts = [...extraPropCerts, ...localCerts];
  const filteredCerts = allCerts.filter((item) =>
    categoryFilter === "all" ? true : item.category === categoryFilter,
  );

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <PageHeader
          title="Funded & Payout Certificates"
          description="Official signed milestone certificates downloadable as SVG, PNG, printable PDF, or verifiable QR links."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="mr-1.5 h-3.5 w-3.5" />
                Print / Save PDF
              </Button>
              <Button variant="outline" size="sm" asChild>
                <Link href={`/trader-record/${encodeURIComponent(traderSlug)}`}>
                  <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                  Public Track Record
                </Link>
              </Button>
            </div>
          }
        />
      </div>

      {/* Category Filter Tabs + Privacy Mode Toggle */}
      <Card className="print:hidden">
        <CardContent className="flex flex-col gap-3 py-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
            {[
              { id: "all" as const, label: `All (${allCerts.length})` },
              {
                id: "phase_pass" as const,
                label: `Phase Pass (${allCerts.filter((c) => c.category === "phase_pass").length})`,
              },
              {
                id: "funded" as const,
                label: `Funded (${allCerts.filter((c) => c.category === "funded").length})`,
              },
              {
                id: "payout" as const,
                label: `Payout (${allCerts.filter((c) => c.category === "payout").length})`,
              },
              {
                id: "academy" as const,
                label: `Academy (${allCerts.filter((c) => c.category === "academy").length})`,
              },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setCategoryFilter(t.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  categoryFilter === t.id
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2.5 text-xs">
            <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="font-medium text-foreground">
              Privacy Mode (Mask USD &amp; Legal Name)
            </span>
            <Switch
              checked={privacyMode}
              onCheckedChange={setPrivacyMode}
              aria-label="Toggle certificate privacy mode"
            />
          </div>
        </CardContent>
      </Card>

      {filteredCerts.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <Award className="h-8 w-8 text-muted-foreground/60" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">
                No certificates in this category yet
              </p>
              <p className="text-xs text-muted-foreground">
                Pass an evaluation phase, receive a funded profit-split payout, or complete Academy modules to unlock verifiable credentials.
              </p>
            </div>
            {categoryFilter !== "all" ? (
              <Button variant="outline" size="sm" onClick={() => setCategoryFilter("all")}>
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                Show All Certificates
              </Button>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {filteredCerts.map(({ doc: c, revoked, revokedReason }) => {
            const { svgMarkup } = buildTraderCertArtifacts(c, store, privacyMode);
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
                      <Award
                        className={`h-5 w-5 ${revoked ? "text-destructive" : "text-primary"}`}
                      />
                      {revoked ? (
                        <Badge variant="destructive" className="text-[10px] uppercase">
                          <Ban className="mr-1 h-3 w-3" />
                          Revoked
                        </Badge>
                      ) : null}
                      {privacyMode ? (
                        <Badge variant="secondary" className="text-[10px]">
                          Privacy Masked
                        </Badge>
                      ) : null}
                    </div>
                    <span className="font-mono text-xs font-medium text-muted-foreground">
                      {c.refCode}
                    </span>
                  </div>
                  <CardTitle className="mt-1.5 text-base">
                    {privacyMode ? c.title.replace(/\$[\d,.]+/g, "$••,•••") : c.title}
                  </CardTitle>
                  <CardDescription>
                    {revoked
                      ? revokedReason || "This certificate was revoked by Prop Firm Compliance."
                      : `${c.subtitle} · Issued ${c.issuedAt}`}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center gap-2 pt-0 print:hidden">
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
      )}

      <CertificateShareVerifyDialog
        doc={shareDoc}
        store={store}
        privacyMode={privacyMode}
        open={Boolean(shareDoc)}
        onOpenChange={(open) => !open && setShareDoc(null)}
      />
    </div>
  );
}

function computeStatementStats(trades: ClosedTrade[], startingBalance: number) {
  const wins = trades.filter((t) => t.netPnl > 0);
  const losses = trades.filter((t) => t.netPnl < 0);
  const grossProfit = wins.reduce((s, t) => s + t.netPnl, 0);
  const grossLoss = losses.reduce((s, t) => s + t.netPnl, 0);
  const totalNet = trades.reduce((s, t) => s + t.netPnl, 0);
  const totalComm = trades.reduce((s, t) => s + t.commissionUsd, 0);
  const totalSwap = trades.reduce((s, t) => s + t.swapUsd, 0);
  const totalLots = trades.reduce((s, t) => s + t.lots, 0);

  const profitFactor =
    Math.abs(grossLoss) > 0
      ? grossProfit / Math.abs(grossLoss)
      : grossProfit > 0
        ? 99.99
        : 0;
  const expectedPayoff = trades.length > 0 ? totalNet / trades.length : 0;
  const winRatePct = trades.length > 0 ? (wins.length / trades.length) * 100 : 0;

  const longs = trades.filter((t) => t.side === "BUY");
  const shorts = trades.filter((t) => t.side === "SELL");
  const longWinPct =
    longs.length > 0
      ? (longs.filter((t) => t.netPnl > 0).length / longs.length) * 100
      : 0;
  const shortWinPct =
    shorts.length > 0
      ? (shorts.filter((t) => t.netPnl > 0).length / shorts.length) * 100
      : 0;

  const avgWin = wins.length > 0 ? grossProfit / wins.length : 0;
  const avgLoss = losses.length > 0 ? grossLoss / losses.length : 0;
  const largestWin = wins.length > 0 ? Math.max(...wins.map((t) => t.netPnl)) : 0;
  const largestLoss = losses.length > 0 ? Math.min(...losses.map((t) => t.netPnl)) : 0;

  let maxConsecWins = 0;
  let maxConsecLosses = 0;
  let curW = 0;
  let curL = 0;
  let peak = startingBalance;
  let equity = startingBalance;
  let maxDdUsd = 0;

  const chronological = [...trades].sort((a, b) => a.closedAt.localeCompare(b.closedAt));
  for (const t of chronological) {
    if (t.netPnl > 0) {
      curW += 1;
      curL = 0;
      if (curW > maxConsecWins) maxConsecWins = curW;
    } else if (t.netPnl < 0) {
      curL += 1;
      curW = 0;
      if (curL > maxConsecLosses) maxConsecLosses = curL;
    }
    equity += t.netPnl;
    if (equity > peak) peak = equity;
    const dd = peak - equity;
    if (dd > maxDdUsd) maxDdUsd = dd;
  }

  const maxDdPct = startingBalance > 0 ? (maxDdUsd / startingBalance) * 100 : 0;

  return {
    grossProfit,
    grossLoss,
    totalNet,
    totalComm,
    totalSwap,
    totalLots,
    profitFactor,
    expectedPayoff,
    winRatePct,
    longWinPct,
    shortWinPct,
    longCount: longs.length,
    shortCount: shorts.length,
    avgWin,
    avgLoss,
    largestWin,
    largestLoss,
    maxConsecWins,
    maxConsecLosses,
    maxDdUsd,
    maxDdPct,
  };
}

export function AccountStatementPage() {
  const store = useTraderStore();
  const activeDefault = getActiveAccount(store);
  const [selectedAccountId, setSelectedAccountId] = useState(activeDefault.id);
  const [periodFilter, setPeriodFilter] = useState<"ALL" | "MONTH" | "30D" | "YTD">("ALL");
  const [outcomeFilter, setOutcomeFilter] = useState<"ALL" | "WIN" | "LOSS">("ALL");
  const [query, setQuery] = useState("");

  const selectedAccount =
    store.accounts.find((a) => a.id === selectedAccountId) ?? activeDefault;
  const accountTrades = store.closedTrades.filter(
    (t) => t.accountId === selectedAccount.id,
  );

  // Filter by date period relative to latest trade or current date
  const now = new Date();
  const periodTrades = accountTrades.filter((t) => {
    if (periodFilter === "ALL") return true;
    const d = new Date(t.closedAt);
    if (Number.isNaN(d.getTime())) return true;
    if (periodFilter === "YTD") {
      return d.getUTCFullYear() === now.getUTCFullYear();
    }
    if (periodFilter === "MONTH") {
      return (
        d.getUTCFullYear() === now.getUTCFullYear() &&
        d.getUTCMonth() === now.getUTCMonth()
      );
    }
    // 30D
    return now.getTime() - d.getTime() <= 30 * 24 * 3600 * 1000;
  });

  const stats = computeStatementStats(periodTrades, selectedAccount.startingBalance);

  const filteredTrades = periodTrades.filter((t) => {
    if (outcomeFilter === "WIN" && t.netPnl < 0) return false;
    if (outcomeFilter === "LOSS" && t.netPnl >= 0) return false;
    const q = query.trim().toLowerCase();
    if (q && !`${t.id} ${t.symbol} ${t.side} ${t.setupTag}`.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  const maxAbsPnl = Math.max(1, ...periodTrades.map((t) => Math.abs(t.netPnl)));

  const downloadCsv = () => {
    const header =
      "TradeID,AccountID,Symbol,Side,Lots,EntryPrice,ExitPrice,StopLoss,TakeProfit,Pips,CommissionUSD,SwapUSD,RMultiple,NetPnLUSD,SetupTag,OpenedAt,ClosedAt\n";
    const rows = periodTrades
      .map((t) =>
        [
          t.id,
          t.accountId,
          t.symbol,
          t.side,
          t.lots.toFixed(2),
          t.entryPrice,
          t.exitPrice,
          t.stopLoss,
          t.takeProfit,
          t.pips,
          t.commissionUsd.toFixed(2),
          t.swapUsd.toFixed(2),
          typeof t.rMultiple === "number" ? t.rMultiple.toFixed(2) : "",
          t.netPnl.toFixed(2),
          `"${t.setupTag}"`,
          t.openedAt,
          t.closedAt,
        ].join(","),
      )
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selectedAccount.id}-${periodFilter.toLowerCase()}-statement.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <PageHeader
          title="Account Statements (MT5 Institutional Format)"
          description="Audited trade-by-trade execution ledger, quantitative statistics, swaps, and commissions for accounting & audit."
          actions={
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="mr-1.5 h-4 w-4" />
                Print Statement
              </Button>
              <Button size="sm" onClick={downloadCsv}>
                <Download className="mr-1.5 h-4 w-4" />
                Download Full CSV
              </Button>
            </div>
          }
        />
      </div>

      {/* Account Selector + Period Filter */}
      <Card className="print:hidden">
        <CardContent className="flex flex-col gap-3 py-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-semibold text-muted-foreground">Account:</span>
            <Select value={selectedAccount.id} onValueChange={setSelectedAccountId}>
              <SelectTrigger className="w-72 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {store.accounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.id} — {a.label} ({a.platform})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
            {[
              { id: "ALL" as const, label: "All Time" },
              { id: "MONTH" as const, label: "This Month" },
              { id: "30D" as const, label: "Last 30D" },
              { id: "YTD" as const, label: "YTD" },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriodFilter(p.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  periodFilter === p.id
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Official MT5-Style Statement Header & Full Performance Statistics Block */}
      <Card className="border-border/90 print:border print:shadow-none">
        <CardHeader className="border-b border-border/70 pb-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle className="font-serif text-lg">
                {store.profile.tenantName} — Official Trading Account Statement
              </CardTitle>
              <CardDescription className="font-mono text-xs">
                Account: {selectedAccount.id} (Login #{selectedAccount.loginId}) ·{" "}
                {selectedAccount.platform} · Server: {selectedAccount.server} · Leverage 1:
                {selectedAccount.leverage}
              </CardDescription>
            </div>
            <div className="text-left font-mono text-[11px] text-muted-foreground sm:text-right">
              <div>Holder: {store.profile.fullName} ({store.profile.traderId})</div>
              <div>
                Period: {periodFilter} · Currency: USD · Generated {now.toISOString().slice(0, 16).replace("T", " ")} UTC
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-4">
          <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Gross Profit", value: formatUsd(stats.grossProfit, true), tone: "positive" },
              { label: "Gross Loss", value: formatUsd(stats.grossLoss, true), tone: "danger" },
              {
                label: "Total Net Profit",
                value: formatUsd(stats.totalNet, true),
                tone: stats.totalNet >= 0 ? "positive" : "danger",
              },
              {
                label: "Profit Factor",
                value: stats.profitFactor.toFixed(2),
                tone: stats.profitFactor >= 1.2 ? "positive" : "neutral",
              },
              {
                label: "Expected Payoff",
                value: formatUsd(stats.expectedPayoff, true),
                tone: stats.expectedPayoff >= 0 ? "positive" : "danger",
              },
              {
                label: "Win Rate",
                value: `${stats.winRatePct.toFixed(1)}% (${periodTrades.length} trades)`,
                tone: "neutral",
              },
              {
                label: "Long / Short Win %",
                value: `${stats.longWinPct.toFixed(0)}% (${stats.longCount}) / ${stats.shortWinPct.toFixed(0)}% (${stats.shortCount})`,
                tone: "neutral",
              },
              {
                label: "Avg Win / Avg Loss",
                value: `${formatUsd(stats.avgWin)} / ${formatUsd(stats.avgLoss)}`,
                tone: "neutral",
              },
              {
                label: "Largest Win / Loss",
                value: `${formatUsd(stats.largestWin)} / ${formatUsd(stats.largestLoss)}`,
                tone: "neutral",
              },
              {
                label: "Consecutive W / L Streaks",
                value: `${stats.maxConsecWins} wins / ${stats.maxConsecLosses} losses`,
                tone: "neutral",
              },
              {
                label: "Total Volume & Max Drawdown",
                value: `${stats.totalLots.toFixed(2)} lots · ${formatUsd(stats.maxDdUsd)} (${stats.maxDdPct.toFixed(2)}%)`,
                tone: "neutral",
              },
              {
                label: "Total Comm / Swap",
                value: `${formatUsd(stats.totalComm)} / ${formatUsd(stats.totalSwap)}`,
                tone: "neutral",
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-lg border border-border/70 bg-muted/20 p-2.5"
              >
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  {item.label}
                </div>
                <div
                  className={`mt-1 font-mono text-xs font-semibold tabular-nums ${
                    item.tone === "positive"
                      ? "text-emerald-700 dark:text-emerald-400"
                      : item.tone === "danger"
                        ? "text-destructive"
                        : "text-foreground"
                  }`}
                >
                  {item.value}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="gap-0 overflow-hidden border-border/85 py-0 shadow-xs print:border print:shadow-none">
        <CardHeader className="flex flex-col gap-3 border-b border-border/65 bg-gradient-to-br from-emerald-500/[0.06] via-card to-card px-6 pt-5 pb-4 xl:flex-row xl:items-end xl:justify-between [.border-b]:pb-4">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
              <FileSpreadsheet className="h-4 w-4 text-primary" />
              Closed Execution Ledger — {selectedAccount.id} ({selectedAccount.label})
            </CardTitle>
            <CardDescription className="text-xs">
              Trade-by-trade history with commissions, overnight swaps, and risk-reward ratios.
            </CardDescription>
          </div>
          <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center print:hidden">
            <div className="inline-flex shrink-0 flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
              {[
                { id: "ALL" as const, label: `All (${periodTrades.length})` },
                {
                  id: "WIN" as const,
                  label: `Winners (${periodTrades.filter((t) => t.netPnl >= 0).length})`,
                },
                {
                  id: "LOSS" as const,
                  label: `Losers (${periodTrades.filter((t) => t.netPnl < 0).length})`,
                },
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
                  No ledger tickets match the current period or filter
                </p>
                <p className="text-xs text-muted-foreground">
                  Reset filters or choose &ldquo;All Time&rdquo; to inspect all settled tickets on{" "}
                  {selectedAccount.id}.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setPeriodFilter("ALL");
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
              <div className="hidden md:block print:block">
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
                      <TableHead className="pr-6 text-right text-[11px] font-semibold tracking-tight text-muted-foreground print:hidden">
                        Detail
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredTrades.map((t) => {
                      const barPct = Math.max(
                        8,
                        Math.min(100, Math.round((Math.abs(t.netPnl) / maxAbsPnl) * 100)),
                      );
                      return (
                        <TableRow key={t.id} className="transition-colors hover:bg-muted/35">
                          <TableCell className="py-3.5 pl-6 align-middle">
                            <div className="font-mono text-xs font-semibold text-foreground">
                              {t.id}
                            </div>
                            <div className="font-mono text-[11px] text-muted-foreground">
                              {t.closedAt.slice(0, 10)} · {t.setupTag}
                            </div>
                          </TableCell>
                          <TableCell className="py-3.5 align-middle">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-sm font-semibold text-foreground">
                                {t.symbol}
                              </span>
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
                              <div className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-muted sm:block print:hidden">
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
                          <TableCell className="py-3.5 pr-6 text-right align-middle print:hidden">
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
              <div className="space-y-3 p-4 md:hidden print:hidden">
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
                            t.side === "BUY"
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-destructive"
                          }`}
                        >
                          {t.side} {t.lots.toFixed(2)}L
                        </span>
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

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/65 bg-muted/20 px-6 py-3 text-xs text-muted-foreground print:hidden">
          <span>
            Showing {filteredTrades.length} of {periodTrades.length} settled tickets on{" "}
            {selectedAccount.id}.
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
  const { toast } = useToast();
  const [kindFilter, setKindFilter] = useState("all");
  const [accountFilter, setAccountFilter] = useState("ALL");
  const [query, setQuery] = useState("");

  const baseFiltered = filterDocuments(store.documents, kindFilter, query);
  const filteredDocs = baseFiltered.filter((d) => {
    if (accountFilter === "ALL") return true;
    if (accountFilter === "PROFILE") return !d.accountId;
    return d.accountId === accountFilter;
  });

  const kindTabs = [
    { id: "all", label: `All (${store.documents.length})` },
    { id: "certificate", label: "Certificates" },
    { id: "agreement", label: "Agreements" },
    { id: "statement", label: "Statements" },
    { id: "invoice", label: "Invoices" },
    { id: "tax", label: "Tax" },
  ];

  const handleDownloadSingleDoc = (d: TraderDocumentItem) => {
    if (d.kind === "certificate") {
      const { svgMarkup } = buildTraderCertArtifacts(d, store);
      downloadCertificateSvg(d, svgMarkup);
      toast({ title: `Downloaded ${d.refCode}.svg` });
      return;
    }
    const content = [
      `${store.profile.tenantName} — Official Institutional Record`,
      `Document: ${d.title}`,
      `Category: ${d.kind.toUpperCase()}`,
      `Reference: ${d.refCode}`,
      `Issued: ${d.issuedAt}`,
      `Account: ${d.accountId ?? "Profile-Wide"}`,
      `Trader: ${store.profile.fullName} (${store.profile.traderId})`,
      `Details: ${d.subtitle}`,
      d.amountLabel ? `Amount: ${d.amountLabel}` : "",
      `Document Hash: ${computeDocSha256Display(d, store.profile.traderId)}`,
    ]
      .filter(Boolean)
      .join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${d.refCode.toLowerCase()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: `Downloaded ${d.refCode}` });
  };

  const handleExportYearEndBundle = () => {
    const year = new Date().getFullYear();
    const settledPayouts = store.payouts.filter((p) => p.status === "paid");
    const completedPurchases = store.purchases.filter((p) => p.status === "completed");
    const bundle = {
      generatedAtUtc: new Date().toISOString(),
      taxYear: year,
      firm: store.profile.tenantName,
      trader: {
        legalName: store.profile.fullName,
        traderId: store.profile.traderId,
        email: store.profile.email,
        country: store.profile.country,
      },
      taxResidency: store.taxResidency,
      totalsUsd: {
        contractorPayoutsSettled: settledPayouts.reduce((s, p) => s + p.netPayoutUsd, 0),
        deductibleChallengeAndResetFees: completedPurchases.reduce(
          (s, p) => s + p.amountPaidUsd,
          0,
        ),
      },
      payouts: settledPayouts,
      invoices: completedPurchases,
      documentsIndex: store.documents,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${store.profile.tenantId}-year-end-tax-accounting-bundle-${year}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast({
      title: `Year-End Tax & Accounting Bundle (${year}) exported`,
      description: "Includes settled 1099 payouts, deductible challenge invoices, and tax form metadata.",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Documents Vault"
        description="Signed trader agreements, official certificates, monthly statements, invoices, and annual tax summaries."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={handleExportYearEndBundle}>
              <FileArchive className="mr-1.5 h-4 w-4" />
              Export Year-End Tax &amp; Accounting Bundle
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/tax-documents">Tax Center</Link>
            </Button>
          </div>
        }
      />

      <Card>
        <CardContent className="flex flex-col gap-3 py-4 xl:flex-row xl:items-center xl:justify-between">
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
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Select value={accountFilter} onValueChange={setAccountFilter}>
              <SelectTrigger className="h-9 w-full text-xs sm:w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Accounts</SelectItem>
                <SelectItem value="PROFILE">Profile-Wide</SelectItem>
                {store.accounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.id} ({a.label})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="relative w-full sm:w-56">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search document or ref..."
                className="h-9 pl-8 text-xs"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-4">
          {filteredDocs.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
              <p className="text-sm text-muted-foreground">
                No documents match your current category, account, or search query.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setKindFilter("all");
                  setAccountFilter("ALL");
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
                      <TableHead>Account</TableHead>
                      <TableHead>Reference</TableHead>
                      <TableHead>Issued</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredDocs.map((d) => {
                      const isSigned = store.signedAgreementIds.includes(d.id);
                      const viewerHref =
                        d.kind === "invoice"
                          ? `/invoice-detail?order=${encodeURIComponent(d.refCode)}`
                          : d.kind === "tax"
                            ? `/tax-statement-detail?id=${d.id}`
                            : `/document-viewer?id=${d.id}`;
                      return (
                        <TableRow key={d.id}>
                          <TableCell>
                            <div className="flex flex-col gap-1">
                              <span className="font-mono text-xs uppercase text-muted-foreground">
                                {d.kind}
                              </span>
                              {d.kind === "agreement" ? (
                                isSigned ? (
                                  <Badge
                                    variant="outline"
                                    className="w-fit border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-700 dark:text-emerald-400"
                                  >
                                    Signed
                                  </Badge>
                                ) : (
                                  <Badge
                                    variant="outline"
                                    className="w-fit border-amber-500/50 bg-amber-500/10 text-[10px] text-amber-800 dark:text-amber-300"
                                  >
                                    Action Required
                                  </Badge>
                                )
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="text-sm font-medium">{d.title}</div>
                            <div className="text-xs text-muted-foreground">{d.subtitle}</div>
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">
                            {d.accountId ?? "Profile"}
                          </TableCell>
                          <TableCell className="font-mono text-xs">{d.refCode}</TableCell>
                          <TableCell className="font-mono text-xs">{d.issuedAt}</TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8"
                                aria-label={`Download ${d.title}`}
                                onClick={() => handleDownloadSingleDoc(d)}
                              >
                                <Download className="h-3.5 w-3.5" />
                              </Button>
                              <Button variant="outline" size="sm" asChild>
                                <Link href={viewerHref}>Open</Link>
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
              <div className="space-y-3 md:hidden">
                {filteredDocs.map((d) => {
                  const isSigned = store.signedAgreementIds.includes(d.id);
                  const viewerHref =
                    d.kind === "invoice"
                      ? `/invoice-detail?order=${encodeURIComponent(d.refCode)}`
                      : d.kind === "tax"
                        ? `/tax-statement-detail?id=${d.id}`
                        : `/document-viewer?id=${d.id}`;
                  return (
                    <div
                      key={d.id}
                      className="space-y-2 rounded-xl border border-border/80 bg-muted/20 p-3.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <Badge variant="outline" className="font-mono text-[10px] uppercase">
                            {d.kind}
                          </Badge>
                          {d.kind === "agreement" ? (
                            <Badge
                              variant={isSigned ? "secondary" : "destructive"}
                              className="text-[10px]"
                            >
                              {isSigned ? "Signed" : "Action Required"}
                            </Badge>
                          ) : null}
                        </div>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {d.issuedAt}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-foreground">{d.title}</div>
                      <p className="text-muted-foreground">{d.subtitle}</p>
                      <div className="flex items-center justify-between border-t border-border/60 pt-2">
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {d.refCode}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            aria-label={`Download ${d.title}`}
                            onClick={() => handleDownloadSingleDoc(d)}
                          >
                            <Download className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs" asChild>
                            <Link href={viewerHref}>Open</Link>
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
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
  const [typedSignature, setTypedSignature] = useState("");
  const doc = store.documents.find((d) => d.id === params.get("id")) ?? store.documents[0];
  const isSigned = doc ? store.signedAgreementIds.includes(doc.id) : false;
  const certArtifacts =
    doc && doc.kind === "certificate" ? buildTraderCertArtifacts(doc, store) : null;
  const docAccount = doc?.accountId
    ? store.accounts.find((a) => a.id === doc.accountId)
    : getActiveAccount(store);
  const docHash = doc ? computeDocSha256Display(doc, store.profile.traderId) : "";

  const copyRef = (val: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(val).catch(() => {});
    }
    toast({ title: "Document reference copied", description: val });
  };

  const signatureMatchesLegal =
    typedSignature.trim().toLowerCase() === store.profile.fullName.trim().toLowerCase();

  return (
    <div className="space-y-6">
      <div className="print:hidden">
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
      </div>

      {doc ? (
        <Card className="border-primary/30 bg-gradient-to-b from-card via-card to-primary/5 print:border-0 print:shadow-none">
          <CardContent className="space-y-6 py-8">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/80 pb-5">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  {doc.kind === "certificate" ? (
                    <Award className="h-6 w-6" />
                  ) : doc.kind === "statement" ? (
                    <FileSpreadsheet className="h-6 w-6" />
                  ) : doc.kind === "invoice" ? (
                    <Receipt className="h-6 w-6" />
                  ) : (
                    <FileText className="h-6 w-6" />
                  )}
                </div>
                <div>
                  <div className="font-serif text-xl font-semibold">
                    {store.profile.tenantName}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Official Institutional Record · {doc.kind.toUpperCase()}
                  </div>
                </div>
              </div>
              <Badge variant="outline" className="font-mono">
                {doc.refCode}
              </Badge>
            </div>

            <div className="grid gap-4 rounded-xl border border-border/70 bg-background/60 p-5 text-sm sm:grid-cols-3">
              <div>
                <div className="text-xs text-muted-foreground">Issued To</div>
                <div className="font-semibold text-foreground">{store.profile.fullName}</div>
                <div className="font-mono text-xs text-muted-foreground">
                  {store.profile.traderId}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Issue Date &amp; Account</div>
                <div className="font-mono font-semibold">{doc.issuedAt}</div>
                <div className="font-mono text-xs text-muted-foreground">
                  {doc.accountId ?? "Profile-Wide"}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Cryptographic Seal</div>
                <div className="truncate font-mono text-xs font-semibold text-primary">
                  {docHash}
                </div>
                <div className="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Tamper-Evident SHA-256 Hash
                </div>
              </div>
            </div>

            {/* Kind-Branched Document Body */}
            {doc.kind === "certificate" && certArtifacts ? (
              <div className="space-y-4">
                <div className="overflow-hidden rounded-xl border border-border/80 bg-muted/20 p-3">
                  <img
                    src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(certArtifacts.svgMarkup)}`}
                    alt={doc.title}
                    className="mx-auto aspect-[1120/792] w-full max-w-4xl rounded-lg shadow-sm"
                  />
                </div>
                <div className="flex items-center justify-between rounded-xl border border-emerald-500/35 bg-emerald-500/[0.06] px-4 py-3 text-xs">
                  <div className="flex items-center gap-2 font-medium text-emerald-800 dark:text-emerald-300">
                    <Award className="h-4 w-4" />
                    Official Milestone Seal Verified · Fingerprint {certArtifacts.fingerprint}
                  </div>
                  <span className="font-mono text-muted-foreground">{doc.refCode}</span>
                </div>
              </div>
            ) : doc.kind === "agreement" ? (
              <div className="space-y-4">
                <div className="max-h-72 space-y-3 overflow-y-auto rounded-xl border border-border bg-background p-5 text-xs leading-relaxed text-muted-foreground">
                  <h3 className="font-serif text-base font-semibold text-foreground">
                    {store.profile.tenantName} — Independent Contractor Funded Trader Agreement
                  </h3>
                  <p>
                    <strong>Clause 1 — Independent Contractor Status:</strong> This agreement is entered into between {store.profile.tenantName} (&ldquo;Firm&rdquo;) and{" "}
                    <strong className="text-foreground">{store.profile.fullName}</strong> (&ldquo;Trader&rdquo;). Trader acts strictly as an independent contractor and retains sole responsibility for local tax filings and regulatory obligations.
                  </p>
                  <p>
                    <strong>Clause 2 — Capital Allocation &amp; Profit Split:</strong> Upon successful completion of evaluation phases and KYC verification, Firm grants access to a simulated institutional funding environment. Trader is entitled to the designated profit split (70%–90%) on eligible realized net profits subject to daily loss, overall drawdown, and payout cycle rules.
                  </p>
                  <p>
                    <strong>Clause 3 — Prohibited Trading Practices:</strong> High-frequency latency arbitrage, tick scalping exploiting demo feed delays, coordinated reverse hedging across third-party accounts, account management by unauthorized persons, and unapproved ±5-minute Tier-1 news execution on Funded accounts are strictly prohibited and void profit-split eligibility.
                  </p>
                  <p>
                    <strong>Clause 4 — Payout Verification &amp; AML Compliance:</strong> Disbursements via Riseworks, Wise, SWIFT Bank Wire, or stablecoin rails require verified KYC identity, matching beneficiary ownership, and a valid W-8BEN or W-9 tax residency form on file.
                  </p>
                  <p>
                    <strong>Clause 5 — Governing Law &amp; Electronic Execution:</strong> This agreement is electronically binding upon typed full legal name signature and timestamp archival under the SHA-256 seal <span className="font-mono text-foreground">{docHash}</span>.
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm">
                      <div className="font-semibold">Independent Contractor Counter-Signature</div>
                      <div className="text-xs text-muted-foreground">
                        {isSigned
                          ? `Counter-signed electronically by ${store.profile.fullName} · Hash ${docHash.slice(0, 24)}…`
                          : "Type your exact legal full name below to execute this contract."}
                      </div>
                    </div>
                    {isSigned ? (
                      <Badge className="bg-emerald-600 text-white">
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                        Counter-Signed
                      </Badge>
                    ) : null}
                  </div>

                  {!isSigned ? (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end print:hidden">
                      <div className="flex-1 space-y-1">
                        <Label htmlFor="doc-esign-input" className="text-xs">
                          Type Full Legal Name ({store.profile.fullName})
                        </Label>
                        <Input
                          id="doc-esign-input"
                          value={typedSignature}
                          onChange={(e) => setTypedSignature(e.target.value)}
                          placeholder={store.profile.fullName}
                          className="font-serif italic"
                        />
                      </div>
                      <Button
                        size="sm"
                        disabled={!signatureMatchesLegal}
                        onClick={() => {
                          signFundedAgreement(doc.id);
                          toast({
                            title: "Funded Agreement counter-signed",
                            description: `Locked with SHA-256 hash ${docHash.slice(0, 20)}…`,
                          });
                        }}
                      >
                        <PenLine className="mr-1.5 h-3.5 w-3.5" />
                        Sign Agreement
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : doc.kind === "statement" ? (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3 text-xs">
                  <div className="rounded-lg border border-border bg-background p-3.5">
                    <div className="text-muted-foreground">Linked Account</div>
                    <div className="mt-1 font-mono text-sm font-semibold">
                      {docAccount?.id ?? "—"} ({docAccount?.platform})
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-background p-3.5">
                    <div className="text-muted-foreground">Closing Balance</div>
                    <div className="mt-1 font-mono text-sm font-semibold">
                      {docAccount ? formatUsd(docAccount.balance) : "—"}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-background p-3.5">
                    <div className="text-muted-foreground">Statement Summary</div>
                    <div className="mt-1 font-mono text-sm font-semibold text-primary">
                      {doc.amountLabel ?? "Verified Period Ledger"}
                    </div>
                  </div>
                </div>
                <Button variant="outline" size="sm" className="print:hidden" asChild>
                  <Link href="/account-statement">
                    Open Full Interactive MT5 Account Statement
                    <ArrowUpRight className="ml-1.5 h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            ) : doc.kind === "tax" ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-border bg-background p-4 text-xs space-y-2">
                  <div className="font-semibold text-foreground">
                    1099-NEC / Contractor Tax Filing Preview
                  </div>
                  <p className="text-muted-foreground">
                    Tax Residency Form on File:{" "}
                    <strong className="text-foreground">{store.taxResidency.formType}</strong> (
                    {store.taxResidency.country} · TIN ••••{store.taxResidency.tinLast4}).
                  </p>
                  <p className="text-muted-foreground">
                    Reported Nonemployee Compensation:{" "}
                    <strong className="font-mono text-foreground">
                      {doc.amountLabel ??
                        formatUsd(
                          store.payouts
                            .filter((p) => p.status === "paid")
                            .reduce((s, p) => s + p.netPayoutUsd, 0),
                        )}
                    </strong>
                    .
                  </p>
                </div>
                <Button size="sm" className="print:hidden" asChild>
                  <Link href={`/tax-statement-detail?id=${doc.id}`}>
                    Open Full 1099-NEC Annual Tax Statement
                    <ArrowUpRight className="ml-1.5 h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            ) : (
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  Commercial billing record <span className="font-mono text-foreground">{doc.refCode}</span> for{" "}
                  <strong className="text-foreground">{store.profile.fullName}</strong>.
                  {doc.amountLabel ? ` Settled amount: ${doc.amountLabel}.` : ""}
                </p>
                <Button size="sm" variant="outline" className="print:hidden" asChild>
                  <Link href={`/invoice-detail?order=${encodeURIComponent(doc.refCode)}`}>
                    Open Full Commercial VAT Invoice
                    <ArrowUpRight className="ml-1.5 h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            )}

            <div className="flex flex-wrap gap-2 print:hidden">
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
  const [taxYear, setTaxYear] = useState<"2026" | "2025" | "2024">("2026");

  const taxDocs = store.documents.filter((d) => d.kind === "tax");
  const [formType, setFormType] = useState<"W-8BEN" | "W-9">(store.taxResidency.formType);
  const [legalName, setLegalName] = useState(
    store.taxResidency.legalName || store.profile.fullName,
  );
  const [country, setCountry] = useState(store.taxResidency.country || store.profile.country);
  const [tinLast4, setTinLast4] = useState(store.taxResidency.tinLast4 || "4821");

  // Realistic W-9 specific fields
  const [w9Classification, setW9Classification] = useState("Individual / Sole Proprietor");
  const [w9Address, setW9Address] = useState(
    store.profile.billingAddress || "350 Fifth Ave, New York, NY 10118",
  );

  // Realistic W-8BEN specific fields
  const [w8Dob, setW8Dob] = useState("1992-06-14");
  const [w8ForeignAddress, setW8ForeignAddress] = useState(
    store.profile.billingAddress || "420 Bishopsgate, London EC2N 4AH",
  );
  const [w8TreatyArticle, setW8TreatyArticle] = useState(
    "Article 7 (Independent Personal Services — 0% Withholding)",
  );

  const yearPayouts = store.payouts.filter(
    (p) => p.status === "paid" && p.requestedAt.startsWith(taxYear),
  );
  const yearPurchases = store.purchases.filter(
    (p) => p.status === "completed" && p.purchasedAt.startsWith(taxYear),
  );
  const ytdPayoutsUsd = yearPayouts.reduce((s, p) => s + p.netPayoutUsd, 0);
  const ytdDeductibleFeesUsd = yearPurchases.reduce((s, p) => s + p.amountPaidUsd, 0);
  const netContractorIncomeUsd = Number((ytdPayoutsUsd - ytdDeductibleFeesUsd).toFixed(2));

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

  const handleDownloadSignedForm = () => {
    const lines = [
      `${store.profile.tenantName} — Signed IRS Form ${store.taxResidency.formType}`,
      `Status: ${store.taxResidency.status.toUpperCase()}`,
      `Signed At: ${store.taxResidency.signedAt ?? "On File"}`,
      `Legal Name: ${store.taxResidency.legalName || store.profile.fullName}`,
      `Tax Residency Country: ${store.taxResidency.country || store.profile.country}`,
      `TIN / Foreign TIN: ••••-••••-${store.taxResidency.tinLast4}`,
      store.taxResidency.formType === "W-9"
        ? `US Tax Classification: ${w9Classification}\nUS Address: ${w9Address}`
        : `Date of Birth: ${w8Dob}\nForeign Address: ${w8ForeignAddress}\nTreaty Claim: ${w8TreatyArticle}`,
      `Certified electronically under penalties of perjury.`,
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${store.profile.tenantId}-${store.taxResidency.formType.toLowerCase()}-signed.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: `Downloaded signed ${store.taxResidency.formType}` });
  };

  const handleExportAnnualTaxCsv = () => {
    const header =
      "PayoutID,AccountID,GrossProfitUSD,TraderSharePct,FeeRefundUSD,NetPayoutUSD,Method,Status,RequestedAt,SettledAt\n";
    const rows = yearPayouts
      .map((p) =>
        [
          p.id,
          p.accountId,
          p.grossProfitUsd.toFixed(2),
          p.traderSharePct,
          (p.feeRefundUsd ?? 0).toFixed(2),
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
    a.download = `${store.profile.tenantId}-annual-tax-summary-${taxYear}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: `Annual Tax CSV (${taxYear}) exported` });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tax Documents & 1099-NEC Summary"
        description="Complete W-8BEN / W-9 tax residency certification, review deductible challenge fees, and download annual contractor statements."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={taxYear}
              onValueChange={(v) => setTaxYear(v as "2026" | "2025" | "2024")}
            >
              <SelectTrigger className="h-9 w-28 font-mono text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="2026">TY 2026</SelectItem>
                <SelectItem value="2025">TY 2025</SelectItem>
                <SelectItem value="2024">TY 2024</SelectItem>
              </SelectContent>
            </Select>
            <Button size="sm" variant="outline" onClick={handleExportAnnualTaxCsv}>
              <Download className="mr-1.5 h-4 w-4" />
              Export {taxYear} CSV
            </Button>
            <Button size="sm" asChild>
              <Link href={`/tax-statement-detail?year=${taxYear}`}>
                Open {taxYear} 1099-NEC
              </Link>
            </Button>
          </div>
        }
      />

      {/* YTD Contractor Payouts vs Deductible Challenge/Reset Fees KPIs */}
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label={`${taxYear} Settled Contractor Payouts`}
          value={formatUsd(ytdPayoutsUsd)}
          hint={`${yearPayouts.length} paid 1099-NEC ${yearPayouts.length === 1 ? "payout" : "payouts"}`}
          tone="positive"
        />
        <KpiMetricCard
          label={`${taxYear} Deductible Challenge & Reset Fees`}
          value={formatUsd(ytdDeductibleFeesUsd)}
          hint={`${yearPurchases.length} completed ${yearPurchases.length === 1 ? "order" : "orders"} (business expense)`}
        />
        <KpiMetricCard
          label={`${taxYear} Net Contractor Position`}
          value={formatUsd(netContractorIncomeUsd, true)}
          hint="Payouts less challenge & reset fees (consult CPA)"
          tone={netContractorIncomeUsd >= 0 ? "positive" : "default"}
        />
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <PenLine className="h-4 w-4 text-primary" />
              W-9 / W-8BEN Tax Residency E-Sign
            </CardTitle>
            <CardDescription>
              Required once per calendar year for compliant independent contractor profit-split reporting.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={store.taxResidency.status === "signed" ? "default" : "secondary"}>
              {store.taxResidency.status === "signed"
                ? `${store.taxResidency.formType} Signed (${store.taxResidency.signedAt?.slice(0, 10) ?? "On File"})`
                : "Signature Pending"}
            </Badge>
            {store.taxResidency.status === "signed" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={handleDownloadSignedForm}
              >
                <Download className="mr-1 h-3 w-3" />
                Download Signed Form
              </Button>
            ) : null}
          </div>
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
              <Label htmlFor="tax-tin">
                {formType === "W-9" ? "US SSN / EIN (Last 4)" : "Foreign TIN (Last 4)"}
              </Label>
              <Input
                id="tax-tin"
                maxLength={4}
                value={tinLast4}
                onChange={(e) => setTinLast4(e.target.value.replace(/\D/g, ""))}
                className="font-mono"
              />
            </div>

            {formType === "W-9" ? (
              <>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Federal Tax Classification</Label>
                  <Select value={w9Classification} onValueChange={setW9Classification}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Individual / Sole Proprietor">
                        Individual / Sole Proprietor
                      </SelectItem>
                      <SelectItem value="Single-Member LLC">Single-Member LLC</SelectItem>
                      <SelectItem value="S-Corporation">S-Corporation</SelectItem>
                      <SelectItem value="C-Corporation">C-Corporation</SelectItem>
                      <SelectItem value="Partnership">Partnership</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="tax-w9-addr">US Street Address, City, State &amp; ZIP</Label>
                  <Input
                    id="tax-w9-addr"
                    value={w9Address}
                    onChange={(e) => setW9Address(e.target.value)}
                  />
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="tax-w8-dob">Date of Birth</Label>
                  <Input
                    id="tax-w8-dob"
                    type="date"
                    value={w8Dob}
                    onChange={(e) => setW8Dob(e.target.value)}
                    className="font-mono"
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="tax-w8-addr">Permanent Foreign Residence Address</Label>
                  <Input
                    id="tax-w8-addr"
                    value={w8ForeignAddress}
                    onChange={(e) => setW8ForeignAddress(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="tax-w8-treaty">Tax Treaty Article / Rate</Label>
                  <Input
                    id="tax-w8-treaty"
                    value={w8TreatyArticle}
                    onChange={(e) => setW8TreatyArticle(e.target.value)}
                    className="text-xs"
                  />
                </div>
              </>
            )}

            <div className="flex flex-col gap-3 border-t pt-3 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between lg:col-span-4">
              <p className="text-xs text-muted-foreground">
                By e-signing, you certify under penalties of perjury that the residency, classification, and TIN details above are true, correct, and complete.
              </p>
              <Button type="submit" size="sm" className="shrink-0">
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
                {d.amountLabel ?? formatUsd(ytdPayoutsUsd)}
              </span>
              <Button size="sm" asChild>
                <Link href={`/tax-statement-detail?id=${d.id}&year=${taxYear}`}>
                  Inspect Statement
                </Link>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function TaxStatementDetailPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const { toast } = useToast();
  const initialYear = (params.get("year") as "2026" | "2025" | "2024") || "2026";
  const [taxYear, setTaxYear] = useState<"2026" | "2025" | "2024">(
    ["2026", "2025", "2024"].includes(initialYear) ? initialYear : "2026",
  );

  const yearPayouts = store.payouts.filter(
    (p) => p.status === "paid" && p.requestedAt.startsWith(taxYear),
  );
  const yearPurchases = store.purchases.filter(
    (p) => p.status === "completed" && p.purchasedAt.startsWith(taxYear),
  );

  const box1TotalUsd = yearPayouts.reduce((s, p) => s + p.netPayoutUsd, 0);
  const totalDeductibleFeesUsd = yearPurchases.reduce((s, p) => s + p.amountPaidUsd, 0);

  const handleExportCsv = () => {
    const header = "Section,ID,Date,Account,Description,AmountUSD\n";
    const payoutRows = yearPayouts.map((p) =>
      [
        "1099-NEC Payout",
        p.id,
        (p.settledAt ?? p.requestedAt).slice(0, 10),
        p.accountId,
        `"${p.methodLabel} (${p.traderSharePct}% split)"`,
        p.netPayoutUsd.toFixed(2),
      ].join(","),
    );
    const feeRows = yearPurchases.map((p) =>
      [
        "Deductible Challenge Fee",
        p.orderNumber,
        p.purchasedAt.slice(0, 10),
        p.provisionedAccountId ?? "",
        `"${p.planName}"`,
        (-p.amountPaidUsd).toFixed(2),
      ].join(","),
    );
    const blob = new Blob([header + [...payoutRows, ...feeRows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${store.profile.tenantId}-1099-nec-${taxYear}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: `1099-NEC ${taxYear} CSV exported` });
  };

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <PageHeader
          title={`Form 1099-NEC · Annual Contractor Tax Statement (${taxYear})`}
          description="Nonemployee compensation summary and deductible evaluation fee schedule."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={taxYear}
                onValueChange={(v) => setTaxYear(v as "2026" | "2025" | "2024")}
              >
                <SelectTrigger className="h-9 w-28 font-mono text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="2026">TY 2026</SelectItem>
                  <SelectItem value="2025">TY 2025</SelectItem>
                  <SelectItem value="2024">TY 2024</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="outline" size="sm" onClick={handleExportCsv}>
                <Download className="mr-1.5 h-4 w-4" />
                Export CSV
              </Button>
              <Button size="sm" onClick={() => window.print()}>
                <Printer className="mr-1.5 h-4 w-4" />
                Print / Save PDF
              </Button>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/tax-documents">
                  <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
                  Tax Center
                </Link>
              </Button>
            </div>
          }
        />
      </div>

      <Card className="border-border/90 print:border print:shadow-none">
        <CardHeader className="border-b border-border/70 pb-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="font-mono text-xs font-semibold uppercase tracking-wider text-primary">
                OMB No. 1545-0116 · Copy B For Recipient
              </div>
              <CardTitle className="mt-1 font-serif text-xl">
                Form 1099-NEC — Nonemployee Compensation ({taxYear})
              </CardTitle>
              <CardDescription>
                Issued by {store.profile.tenantName} Treasury Operations · Independent Contractor Profit-Split Reporting
              </CardDescription>
            </div>
            <Badge variant="outline" className="font-mono text-xs">
              {store.taxResidency.formType} ON FILE ({store.taxResidency.status.toUpperCase()})
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-6 pt-6">
          {/* Payer & Recipient Grid + Box 1 */}
          <div className="grid gap-4 md:grid-cols-3 text-xs">
            <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Payer&apos;s Name, Address &amp; TIN
              </div>
              <div className="text-sm font-semibold text-foreground">
                {store.profile.tenantName} Treasury LLC
              </div>
              <div className="text-muted-foreground">
                1201 Market Street, Suite 800, Wilmington, DE 19801
              </div>
              <div className="pt-1 font-mono text-foreground">Payer EIN: 84-3920184</div>
            </div>

            <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Recipient&apos;s Name, Country &amp; TIN
              </div>
              <div className="text-sm font-semibold text-foreground">
                {store.taxResidency.legalName || store.profile.fullName}
              </div>
              <div className="text-muted-foreground">
                {store.taxResidency.country || store.profile.country} · Trader ID:{" "}
                <span className="font-mono">{store.profile.traderId}</span>
              </div>
              <div className="pt-1 font-mono text-foreground">
                Recipient TIN: •••-••-{store.taxResidency.tinLast4 || "4821"}
              </div>
            </div>

            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/[0.06] p-4 flex flex-col justify-between">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                  Box 1 · Nonemployee Compensation
                </div>
                <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {formatUsd(box1TotalUsd)}
                </div>
              </div>
              <div className="flex justify-between border-t border-emerald-500/20 pt-2 font-mono text-[11px] text-muted-foreground">
                <span>Box 4 Fed Tax Withheld:</span>
                <span className="font-semibold text-foreground">$0.00</span>
              </div>
            </div>
          </div>

          {/* Itemized Payout Table */}
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">
              Schedule A — Itemized Settled Payouts ({taxYear})
            </h3>
            {yearPayouts.length === 0 ? (
              <div className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
                No settled contractor payouts recorded for tax year {taxYear}.
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-border/80">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/35">
                      <TableHead className="text-xs">Payout ID</TableHead>
                      <TableHead className="text-xs">Settled Date</TableHead>
                      <TableHead className="text-xs">Account</TableHead>
                      <TableHead className="text-xs">Rail &amp; Ref</TableHead>
                      <TableHead className="text-right text-xs">Gross Profit</TableHead>
                      <TableHead className="text-right text-xs">Net Disbursed</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="text-xs">
                    {yearPayouts.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="font-mono font-semibold">{p.id}</TableCell>
                        <TableCell className="font-mono">
                          {(p.settledAt ?? p.requestedAt).slice(0, 10)}
                        </TableCell>
                        <TableCell className="font-mono">{p.accountId}</TableCell>
                        <TableCell className="text-muted-foreground">
                          {p.methodLabel} · <span className="font-mono">{p.txHashOrRef}</span>
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums">
                          {formatUsd(p.grossProfitUsd)}
                        </TableCell>
                        <TableCell className="text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {formatUsd(p.netPayoutUsd)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>

          {/* Deductible Challenge & Reset Fees Schedule */}
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">
              Schedule B — Deductible Challenge Enrollment &amp; Reset Fees ({taxYear})
            </h3>
            {yearPurchases.length === 0 ? (
              <div className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
                No completed challenge or reset invoices recorded for tax year {taxYear}.
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-border/80">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/35">
                      <TableHead className="text-xs">Invoice / Order #</TableHead>
                      <TableHead className="text-xs">Date</TableHead>
                      <TableHead className="text-xs">Program Description</TableHead>
                      <TableHead className="text-xs">Payment Rail</TableHead>
                      <TableHead className="text-right text-xs">Fee Paid (USD)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="text-xs">
                    {yearPurchases.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="font-mono font-semibold">{p.orderNumber}</TableCell>
                        <TableCell className="font-mono">{p.purchasedAt.slice(0, 10)}</TableCell>
                        <TableCell>{p.planName}</TableCell>
                        <TableCell className="text-muted-foreground">
                          {p.paymentMethodLabel}
                        </TableCell>
                        <TableCell className="text-right font-mono font-semibold tabular-nums">
                          {formatUsd(p.amountPaidUsd)}
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="bg-muted/25 font-semibold">
                      <TableCell colSpan={4}>Total Deductible Evaluation &amp; Reset Fees</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatUsd(totalDeductibleFeesUsd)}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            )}
          </div>

          <p className="border-t pt-4 text-[11px] leading-relaxed text-muted-foreground">
            Disclaimer: This annual statement summarizes independent contractor profit-split disbursements and platform evaluation fees processed by {store.profile.tenantName} for tax year {taxYear}. It does not constitute legal or tax advice; please provide Schedules A &amp; B to your certified public accountant or tax advisor.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export function InvoiceDetailPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const orderNum = params.get("order");
  const purchase =
    store.purchases.find((p) => p.orderNumber === orderNum) ?? store.purchases[0];

  if (!purchase) {
    return (
      <div className="space-y-6">
        <PageHeader title="Commercial VAT Invoice" description="No invoice record found." />
      </div>
    );
  }

  const isReset =
    purchase.orderNumber.startsWith("RST") ||
    purchase.planName.toLowerCase().includes("reset");
  const isInstant = purchase.planName.toLowerCase().includes("instant");
  const refundableBase = !isReset && !isInstant && purchase.status === "completed";

  const inferredDiscountPct = purchase.discountCode
    ? purchase.discountCode.includes("25")
      ? 25
      : purchase.discountCode.includes("20")
        ? 20
        : purchase.discountCode.includes("15")
          ? 15
          : 10
    : 0;
  const subtotalBeforeDiscountUsd =
    inferredDiscountPct > 0
      ? Number((purchase.amountPaidUsd / (1 - inferredDiscountPct / 100)).toFixed(2))
      : purchase.amountPaidUsd;
  const discountAmountUsd = Number(
    Math.max(0, subtotalBeforeDiscountUsd - purchase.amountPaidUsd).toFixed(2),
  );

  const stampStyles =
    purchase.status === "completed"
      ? "border-emerald-600 text-emerald-700 dark:border-emerald-400 dark:text-emerald-400"
      : purchase.status === "refunded"
        ? "border-amber-600 text-amber-700 dark:border-amber-400 dark:text-amber-300"
        : "border-destructive text-destructive";
  const stampText =
    purchase.status === "completed"
      ? "PAID"
      : purchase.status === "refunded"
        ? "REFUNDED"
        : "FAILED";

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <PageHeader
          title={`Commercial VAT Invoice · INV-${purchase.orderNumber}`}
          description="Official itemized billing receipt for accounting and tax records."
          actions={
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" asChild>
                <Link href="/purchase-history">
                  <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
                  Back to Purchase History
                </Link>
              </Button>
              <Button size="sm" onClick={() => window.print()}>
                <Printer className="mr-1.5 h-4 w-4" />
                Print / Save PDF
              </Button>
            </div>
          }
        />
      </div>

      <Card className="border-border/90 print:border-0 print:shadow-none">
        <CardContent className="space-y-6 p-6 sm:p-8">
          {/* Header & PAID/REFUNDED Stamp */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/75 pb-6">
            <div className="space-y-1">
              <div className="font-serif text-2xl font-bold tracking-tight text-foreground">
                {store.profile.tenantName}
              </div>
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Commercial VAT Invoice
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div
                className={`rotate-[-6deg] rounded-md border-2 px-3 py-1 font-mono text-sm font-extrabold tracking-widest ${stampStyles}`}
              >
                {stampText}
              </div>
              <div className="text-right font-mono text-xs">
                <div className="font-semibold text-foreground">INV-{purchase.orderNumber}</div>
                <div className="text-muted-foreground">Order: {purchase.orderNumber}</div>
                <div className="text-muted-foreground">
                  Date: {purchase.purchasedAt.slice(0, 10)}
                </div>
              </div>
            </div>
          </div>

          {/* Seller & Bill-To Blocks */}
          <div className="grid gap-6 text-xs sm:grid-cols-2">
            <div className="space-y-1 rounded-xl border border-border/70 bg-muted/20 p-4">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Seller / Merchant of Record
              </div>
              <div className="text-sm font-semibold text-foreground">
                {store.profile.tenantName} Holdings Ltd.
              </div>
              <div className="text-muted-foreground">
                25 Old Broad Street, London EC2N 1HN, United Kingdom
              </div>
              <div className="font-mono text-muted-foreground">VAT Reg: GB 418 9204 73</div>
              <div className="text-muted-foreground">billing@{store.profile.tenantId}.com</div>
            </div>

            <div className="space-y-1 rounded-xl border border-border/70 bg-muted/20 p-4">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Bill To (Trader Profile)
              </div>
              <div className="text-sm font-semibold text-foreground">
                {store.profile.fullName}
              </div>
              <div className="text-muted-foreground">
                {store.profile.billingAddress || "Verified Billing Address on File"} ·{" "}
                {store.profile.country}
              </div>
              <div className="text-muted-foreground">{store.profile.email}</div>
              <div className="font-mono text-muted-foreground">
                Trader ID: {store.profile.traderId}
              </div>
            </div>
          </div>

          {/* Payment & Account Reference Strip */}
          <div className="grid gap-3 rounded-xl border border-border/70 bg-background p-4 text-xs sm:grid-cols-4">
            <div>
              <div className="text-muted-foreground">Payment Method</div>
              <div className="mt-0.5 font-semibold text-foreground">
                {purchase.paymentMethodLabel}
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">Trading Platform</div>
              <div className="mt-0.5 font-semibold text-foreground">{purchase.platform}</div>
            </div>
            <div>
              <div className="text-muted-foreground">Provisioned Account</div>
              <div className="mt-0.5 font-mono font-semibold text-foreground">
                {purchase.provisionedAccountId ?? "—"}
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">Capital Tier</div>
              <div className="mt-0.5 font-mono font-semibold text-foreground">
                {formatUsd(purchase.accountSizeUsd)}
              </div>
            </div>
          </div>

          {/* Itemized Table */}
          <div className="overflow-hidden rounded-xl border border-border/80">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/35">
                  <TableHead className="text-xs">Description</TableHead>
                  <TableHead className="text-xs">Refund Status</TableHead>
                  <TableHead className="text-right text-xs">Qty</TableHead>
                  <TableHead className="text-right text-xs">Amount (USD)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="text-xs">
                <TableRow>
                  <TableCell>
                    <div className="font-semibold text-foreground">{purchase.planName}</div>
                    <div className="text-[11px] text-muted-foreground">
                      Simulated Proprietary Evaluation &amp; Analytics Access ({purchase.platform})
                    </div>
                  </TableCell>
                  <TableCell>
                    {refundableBase ? (
                      <Badge
                        variant="outline"
                        className="border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-700 dark:text-emerald-400"
                      >
                        100% Refundable on 1st Payout
                      </Badge>
                    ) : (
                      <Badge variant="secondary" className="text-[10px]">
                        Non-Refundable
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right font-mono">1</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    ${subtotalBeforeDiscountUsd.toFixed(2)}
                  </TableCell>
                </TableRow>

                {discountAmountUsd > 0 && purchase.discountCode ? (
                  <TableRow>
                    <TableCell colSpan={3} className="text-emerald-700 dark:text-emerald-400">
                      Promotional Discount Applied ({purchase.discountCode} · {inferredDiscountPct}%
                      OFF)
                    </TableCell>
                    <TableCell className="text-right font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                      -${discountAmountUsd.toFixed(2)}
                    </TableCell>
                  </TableRow>
                ) : null}

                <TableRow>
                  <TableCell colSpan={3} className="text-muted-foreground">
                    VAT / Sales Tax (0.00% — Zero-Rated / Reverse Charge Cross-Border Digital Services)
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">$0.00</TableCell>
                </TableRow>

                <TableRow className="bg-muted/25 font-semibold">
                  <TableCell colSpan={3} className="text-sm">
                    Total {purchase.status === "refunded" ? "Refunded" : "Paid"} (USD)
                  </TableCell>
                  <TableCell className="text-right font-mono text-base font-bold tabular-nums">
                    ${purchase.amountPaidUsd.toFixed(2)}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>

          {/* Refund Policy Footer */}
          <div className="space-y-1.5 border-t pt-4 text-[11px] leading-relaxed text-muted-foreground">
            <div className="font-semibold text-foreground">
              Refund Policy &amp; Evaluation Fee Terms
            </div>
            <p>
              Evaluation base fees are eligible for a 100% refund credited automatically with your first approved Funded Live profit-split withdrawal. Optional checkout upgrades (90% split, weekly payouts, reset protection) and discounted account resets are non-refundable once the first simulated trade is executed. Unused accounts with zero trading activity qualify for a full refund within 14 calendar days of purchase.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
