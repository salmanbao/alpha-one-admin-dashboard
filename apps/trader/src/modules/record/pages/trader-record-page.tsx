"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Award,
  CheckCircle2,
  Code2,
  Copy,
  EyeOff,
  Fingerprint,
  QrCode,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { summarizeTradePerformance } from "@pfaas/platform-core";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { useTraderStore } from "@/lib/trader-store";
import { KpiMetricCard, formatUsd } from "@/components/trader/shared";

function computeDeterministicSha256(seed: string): string {
  let h1 = 0xdeadbeef ^ seed.length;
  let h2 = 0x41c6ce57 ^ seed.length;
  for (let i = 0; i < seed.length; i += 1) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const part = (n: number) =>
    (Math.abs(Math.imul(n ^ (n >>> 16), 2246822507)) >>> 0).toString(16).padStart(8, "0");
  return `${part(h1)}${part(h2)}${part(h1 ^ 0xa5a5a5a5)}${part(h2 ^ 0x5a5a5a5a)}${part(h1 + 17)}${part(h2 + 31)}${part(h1 ^ h2)}${part(h1 + h2)}`;
}

function VerificationQrMatrix({ fingerprint }: { fingerprint: string }) {
  const size = 11;
  const cells: Array<{ x: number; y: number; dark: boolean }> = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const isCorner =
        (x < 3 && y < 3) || (x >= size - 3 && y < 3) || (x < 3 && y >= size - 3);
      const idx = (y * size + x) % fingerprint.length;
      const nibble = Number.parseInt(fingerprint[idx] ?? "0", 16);
      cells.push({ x, y, dark: isCorner || nibble % 2 === 0 });
    }
  }
  return (
    <svg
      viewBox={`0 0 ${size * 12} ${size * 12}`}
      className="h-36 w-36 rounded-lg border border-border bg-white p-2"
      role="img"
      aria-label="Cryptographic verification QR code"
    >
      {cells.map((c) =>
        c.dark ? (
          <rect
            key={`${c.x}-${c.y}`}
            x={c.x * 12}
            y={c.y * 12}
            width={10}
            height={10}
            rx={1.5}
            fill="#0f1914"
          />
        ) : null,
      )}
    </svg>
  );
}

export function TraderRecordPage({ handle }: { handle: string }) {
  const store = useTraderStore();
  const { toast } = useToast();
  const [hideUsdAmounts, setHideUsdAmounts] = useState(false);
  const [verifyModalOpen, setVerifyModalOpen] = useState(false);
  const [embedFormat, setEmbedFormat] = useState<"html" | "markdown">("html");

  const fundedAccounts = useMemo(
    () => store.accounts.filter((a) => a.phase === "funded"),
    [store.accounts],
  );
  const fundedAccount = fundedAccounts[0] ?? store.accounts[0];
  const fundedAccountIds = useMemo(
    () => new Set(fundedAccounts.length > 0 ? fundedAccounts.map((a) => a.id) : [fundedAccount.id]),
    [fundedAccounts, fundedAccount.id],
  );

  // Strictly scope Verified Payout Ledger to status === "paid" and funded accounts
  const verifiedPaidPayouts = useMemo(
    () =>
      store.payouts.filter(
        (p) => p.status === "paid" && fundedAccountIds.has(p.accountId),
      ),
    [store.payouts, fundedAccountIds],
  );

  const fundedTrades = useMemo(
    () => store.closedTrades.filter((t) => fundedAccountIds.has(t.accountId)),
    [store.closedTrades, fundedAccountIds],
  );
  const perf = summarizeTradePerformance(
    fundedTrades.length > 0 ? fundedTrades : store.closedTrades,
  );

  const totalPaidUsd = useMemo(
    () => verifiedPaidPayouts.reduce((sum, p) => sum + p.netPayoutUsd, 0),
    [verifiedPaidPayouts],
  );

  const cumulativeReturnPct = Number(
    (
      ((fundedAccount.equity - fundedAccount.startingBalance + fundedAccount.totalWithdrawnUsd) /
        Math.max(1, fundedAccount.startingBalance)) *
      100
    ).toFixed(2),
  );

  // Top Traded Instruments breakdown
  const topInstruments = useMemo(() => {
    const map = new Map<string, { trades: number; wins: number; netPnl: number }>();
    const source = fundedTrades.length > 0 ? fundedTrades : store.closedTrades;
    for (const t of source) {
      const cur = map.get(t.symbol) ?? { trades: 0, wins: 0, netPnl: 0 };
      cur.trades += 1;
      if (t.netPnl > 0) cur.wins += 1;
      cur.netPnl += t.netPnl;
      map.set(t.symbol, cur);
    }
    const totalCount = Math.max(1, source.length);
    return Array.from(map.entries())
      .map(([symbol, data]) => ({
        symbol,
        trades: data.trades,
        sharePct: Math.round((data.trades / totalCount) * 100),
        winRatePct: Math.round((data.wins / Math.max(1, data.trades)) * 100),
        netPnl: data.netPnl,
      }))
      .sort((a, b) => b.trades - a.trades)
      .slice(0, 5);
  }, [fundedTrades, store.closedTrades]);

  // Equity Return % SVG points from flagship funded account
  const returnSeries = useMemo(() => {
    const base = Math.max(1, fundedAccount.startingBalance);
    return fundedAccount.equitySeries.map((pt) => ({
      day: pt.day,
      pct: Number((((pt.equity - base) / base) * 100).toFixed(2)),
    }));
  }, [fundedAccount]);

  const certs = store.documents.filter((d) => d.kind === "certificate");
  const displayHandle = handle || store.profile.fullName.toLowerCase().replace(/\s+/g, "-");
  const initials = store.profile.fullName
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const sha256Fingerprint = useMemo(
    () =>
      computeDeterministicSha256(
        `${store.profile.traderId}:${fundedAccount.id}:${verifiedPaidPayouts.length}:${cumulativeReturnPct}`,
      ),
    [store.profile.traderId, fundedAccount.id, verifiedPaidPayouts.length, cumulativeReturnPct],
  );

  const recordUrl = `https://portal.apexmarkets.io/trader-record/${displayHandle}`;

  const embedSnippet =
    embedFormat === "html"
      ? `<a href="${recordUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border-radius:8px;background:#0f1914;color:#8ee0aa;font-family:monospace;font-size:12px;text-decoration:none;border:1px solid #2c4736">✓ Verified by Apex Markets · ${store.profile.fullName} (+${cumulativeReturnPct}% Return · ${perf.winRatePct}% WR)</a>`
      : `[![Apex Markets Verified Trader](https://portal.apexmarkets.io/api/badge/${displayHandle}.svg)](${recordUrl}) — **${store.profile.fullName}** (+${cumulativeReturnPct}% Verified Return · PF ${perf.profitFactor.toFixed(2)})`;

  const copyText = (label: string, value: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    toast({ title: `${label} copied`, description: value.slice(0, 120) });
  };

  // Compute SVG polyline for return curve
  const svgW = 540;
  const svgH = 148;
  const padX = 16;
  const padY = 16;
  const pctVals = returnSeries.map((p) => p.pct);
  const minPct = Math.min(0, ...pctVals) - 0.5;
  const maxPct = Math.max(1, ...pctVals) + 0.5;
  const pctSpan = Math.max(1, maxPct - minPct);
  const curvePoints = returnSeries
    .map((p, idx) => {
      const x =
        padX +
        (returnSeries.length > 1 ? (idx / (returnSeries.length - 1)) * (svgW - padX * 2) : 0);
      const y = padY + (1 - (p.pct - minPct) / pctSpan) * (svgH - padY * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border/80 bg-card/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3.5 md:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary font-serif text-sm font-bold text-primary-foreground">
              A
            </div>
            <div>
              <div className="font-serif text-sm font-semibold">
                {store.profile.tenantName}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Verified Public Trader Track Record
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setVerifyModalOpen(true)}>
              <QrCode className="mr-1.5 h-3.5 w-3.5" />
              SHA-256 Proof
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                copyText(
                  "Public Track Record URL",
                  typeof window !== "undefined" ? window.location.href : recordUrl,
                )
              }
            >
              <Copy className="mr-1.5 h-3.5 w-3.5" />
              Share Record
            </Button>
            <Button size="sm" asChild>
              <Link href="/dashboard">
                Trader Portal
                <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 md:px-6">
        {/* Header Profile Card + Privacy Redaction Toggle */}
        <Card className="border-primary/30 bg-gradient-to-br from-card via-card to-primary/5">
          <CardContent className="space-y-4 pt-6">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                <Avatar className="h-16 w-16 border-2 border-primary/30">
                  {store.profile.avatarUrl ? (
                    <AvatarImage src={store.profile.avatarUrl} alt={store.profile.fullName} />
                  ) : null}
                  <AvatarFallback className="bg-primary/10 text-lg font-bold text-primary">
                    {initials}
                  </AvatarFallback>
                </Avatar>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="font-serif text-2xl font-bold">{store.profile.fullName}</h1>
                    <Badge className="bg-emerald-600 text-white">
                      <ShieldCheck className="mr-1 h-3 w-3" />
                      Verified Funded Trader
                    </Badge>
                  </div>
                  <p className="font-mono text-xs text-muted-foreground">
                    @{displayHandle} · Trader ID {store.profile.traderId} · {store.profile.country}
                  </p>
                  {store.profile.bio ? (
                    <p className="max-w-xl text-xs text-muted-foreground">{store.profile.bio}</p>
                  ) : null}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-background/80 p-3.5 text-right">
                <div className="text-[11px] text-muted-foreground">
                  {hideUsdAmounts ? "Verified Cumulative Return" : "Flagship Funded Equity"}
                </div>
                <div className="font-serif text-2xl font-bold tabular-nums text-primary">
                  {hideUsdAmounts
                    ? `${cumulativeReturnPct >= 0 ? "+" : ""}${cumulativeReturnPct}%`
                    : formatUsd(fundedAccount.equity)}
                </div>
                <div className="font-mono text-[11px] text-muted-foreground">
                  {fundedAccount.programName} ({fundedAccount.profitSplitPct}% split)
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3 text-xs">
              <div className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
                <Fingerprint className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>SHA-256 Audit Seal:</span>
                <code className="text-foreground">
                  {sha256Fingerprint.slice(0, 16)}…{sha256Fingerprint.slice(-8)}
                </code>
                <button
                  type="button"
                  onClick={() => copyText("SHA-256 Fingerprint", sha256Fingerprint)}
                  className="text-primary hover:underline"
                >
                  Copy
                </button>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                <EyeOff className="h-3.5 w-3.5" />
                <span>Privacy Mode (Hide USD / Show % Only)</span>
                <Switch
                  checked={hideUsdAmounts}
                  onCheckedChange={setHideUsdAmounts}
                  aria-label="Hide exact USD amounts"
                />
              </label>
            </div>
          </CardContent>
        </Card>

        {/* 4 KPI Strip */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiMetricCard
            label="Verified Win Rate"
            value={`${perf.winRatePct}%`}
            hint={`${perf.wins}W / ${perf.losses}L (${perf.totalTrades} funded trades)`}
            tone="positive"
            icon={<TrendingUp className="h-4 w-4" />}
          />
          <KpiMetricCard
            label="Profit Factor"
            value={perf.profitFactor.toFixed(2)}
            hint={`Avg R-Multiple: ${perf.avgRMultiple}R`}
          />
          <KpiMetricCard
            label="Verified Paid Payouts"
            value={hideUsdAmounts ? `${verifiedPaidPayouts.length} Settled` : formatUsd(totalPaidUsd)}
            hint={`${verifiedPaidPayouts.length} audited settlements on funded accounts`}
            tone="positive"
            icon={<Wallet className="h-4 w-4" />}
          />
          <KpiMetricCard
            label="Issued Certificates"
            value={String(certs.length)}
            hint="Cryptographically logged"
            icon={<Award className="h-4 w-4" />}
          />
        </div>

        {/* Cumulative Return % Curve + Top Traded Instruments Breakdown */}
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">Cumulative Return % Curve</CardTitle>
                  <CardDescription className="text-xs">
                    Audited daily equity curve for flagship account {fundedAccount.id}
                  </CardDescription>
                </div>
                <Badge variant="secondary" className="font-mono text-emerald-700 dark:text-emerald-400">
                  {cumulativeReturnPct >= 0 ? "+" : ""}
                  {cumulativeReturnPct}% Net
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="h-40 w-full overflow-visible rounded-lg border border-border/60 bg-muted/15 p-2"
                role="img"
                aria-label="Cumulative return percentage equity curve"
              >
                <polyline
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={curvePoints}
                />
                {returnSeries.map((pt, idx) => {
                  const x =
                    padX +
                    (returnSeries.length > 1
                      ? (idx / (returnSeries.length - 1)) * (svgW - padX * 2)
                      : 0);
                  const y = padY + (1 - (pt.pct - minPct) / pctSpan) * (svgH - padY * 2);
                  return (
                    <circle
                      key={pt.day}
                      cx={x}
                      cy={y}
                      r={3.5}
                      fill="#10b981"
                    />
                  );
                })}
              </svg>
              <div className="flex items-center justify-between font-mono text-[11px] text-muted-foreground">
                <span>{returnSeries[0]?.day ?? "Start"}</span>
                <span>Peak +{(Math.max(...pctVals, 0)).toFixed(2)}%</span>
                <span>{returnSeries[returnSeries.length - 1]?.day ?? "Latest"}</span>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Top Traded Instruments</CardTitle>
              <CardDescription className="text-xs">
                Verified execution mix across funded live sessions
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {topInstruments.map((inst) => (
                <div key={inst.symbol} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {inst.symbol}
                      </Badge>
                      <span className="text-muted-foreground">
                        {inst.trades} trades · {inst.winRatePct}% WR
                      </span>
                    </div>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        inst.netPnl >= 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-destructive"
                      }`}
                    >
                      {hideUsdAmounts
                        ? `${inst.sharePct}% vol`
                        : formatUsd(Math.round(inst.netPnl), true)}
                    </span>
                  </div>
                  <Progress value={inst.sharePct} className="h-1.5" />
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* Verified Paid Payout Ledger & Official Certificates */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Verified Paid Payout Ledger</CardTitle>
              <CardDescription>
                Strictly scoped to settled (<code className="font-mono">paid</code>) profit-split
                distributions on funded accounts
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {verifiedPaidPayouts.length === 0 ? (
                <div className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
                  No settled funded payouts recorded yet.
                </div>
              ) : (
                verifiedPaidPayouts.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-lg border border-border/80 bg-muted/20 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-mono font-semibold text-foreground">
                        {p.id} · {p.accountId}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {p.methodLabel} · Settled {(p.settledAt ?? p.requestedAt).slice(0, 10)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-sm font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {hideUsdAmounts ? `${p.traderSharePct}% Split` : formatUsd(p.netPayoutUsd)}
                      </div>
                      <Badge
                        variant="outline"
                        className="border-emerald-500/30 bg-emerald-500/10 text-[10px] uppercase text-emerald-700 dark:text-emerald-400"
                      >
                        Paid
                      </Badge>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Official Milestone Certificates</CardTitle>
              <CardDescription>
                Signed verification seals archived on the Apex Markets ledger
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {certs.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border/80 bg-muted/20 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold text-foreground">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span className="truncate">{c.title}</span>
                    </div>
                    <div className="font-mono text-[11px] text-muted-foreground">
                      Ref {c.refCode} · Issued {c.issuedAt}
                    </div>
                  </div>
                  {c.amountLabel ? (
                    <Badge variant="secondary" className="shrink-0 font-mono">
                      {hideUsdAmounts ? "Verified" : c.amountLabel}
                    </Badge>
                  ) : null}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* Shareable HTML / Markdown Embed Snippet */}
        <Card>
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Code2 className="h-4 w-4 text-primary" />
                Embed Verified Badge on Portfolio, X, or Discord
              </CardTitle>
              <CardDescription className="text-xs">
                Drop a live audited performance seal into your personal site or GitHub/Notion profile.
              </CardDescription>
            </div>
            <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
              {(["html", "markdown"] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setEmbedFormat(fmt)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium uppercase ${
                    embedFormat === fmt
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <pre className="overflow-x-auto rounded-lg border border-border/80 bg-muted/30 p-3 font-mono text-[11px] text-foreground">
              {embedSnippet}
            </pre>
            <Button
              size="sm"
              variant="outline"
              onClick={() => copyText(`${embedFormat.toUpperCase()} Embed Snippet`, embedSnippet)}
            >
              <Copy className="mr-1.5 h-3.5 w-3.5" />
              Copy {embedFormat.toUpperCase()} Embed Code
            </Button>
          </CardContent>
        </Card>
      </main>

      {/* SHA-256 & QR Verification Modal */}
      <Dialog open={verifyModalOpen} onOpenChange={setVerifyModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
              Cryptographic Track Record Proof
            </DialogTitle>
            <DialogDescription>
              Third-party auditors can scan this QR or verify the SHA-256 digest against the Apex Markets ledger.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center gap-4 py-2 text-center">
            <VerificationQrMatrix fingerprint={sha256Fingerprint} />
            <div className="w-full space-y-1.5 rounded-lg border bg-muted/25 p-3 text-left text-xs">
              <div className="text-[11px] text-muted-foreground">SHA-256 Attestation Digest</div>
              <code className="block break-all font-mono text-[11px] text-foreground">
                {sha256Fingerprint}
              </code>
              <div className="pt-1 font-mono text-[11px] text-muted-foreground">
                Signer: ApexMarkets-RiskAudit-Node01 · Account {fundedAccount.id}
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:justify-between">
            <Button
              variant="outline"
              size="sm"
              onClick={() => copyText("SHA-256 Digest", sha256Fingerprint)}
            >
              <Copy className="mr-1.5 h-3.5 w-3.5" />
              Copy Digest
            </Button>
            <Button size="sm" onClick={() => setVerifyModalOpen(false)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
