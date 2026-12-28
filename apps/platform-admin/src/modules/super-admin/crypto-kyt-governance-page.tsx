"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  Download,
  Eye,
  Lock,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  getArchetypeOpsVersion,
  readArchetypeOpsState,
  subscribeArchetypeOps,
  writeArchetypeOpsState,
  type CryptoWhitelistWallet,
} from "@pfaas/platform-core";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { DrawerCopyButton } from "@/components/platform/drawer-parts";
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
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type PendingWalletAction = {
  wallet: CryptoWhitelistWallet;
  action: "quarantine" | "clear";
};

export function CryptoKytGovernancePage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.security.manage", "platform.config.manage"], user);

  useSyncExternalStore(subscribeArchetypeOps, getArchetypeOpsVersion, () => 0);
  const ops = readArchetypeOpsState();

  const savedMaxScore = ops.cryptoRiskConfig.maxKytRiskScore ?? 70;
  const savedCooldownHours = ops.cryptoRiskConfig.whitelistedCooldownHours;

  const [maxRiskScore, setMaxRiskScore] = useState<string>(String(savedMaxScore));
  const [cooldownHours, setCooldownHours] = useState<string>(String(savedCooldownHours));

  useEffect(() => {
    setMaxRiskScore(String(savedMaxScore));
  }, [savedMaxScore]);

  useEffect(() => {
    setCooldownHours(String(savedCooldownHours));
  }, [savedCooldownHours]);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [chainFilter, setChainFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  // Override audit notes preserved alongside original KYT score
  const [overrideNotes, setOverrideNotes] = useState<
    Record<string, { action: "quarantine" | "clear"; reason: string; by: string; at: string }>
  >({});

  // Dialogs & Sheets
  const [pendingAction, setPendingAction] = useState<PendingWalletAction | null>(null);
  const [inspectedWallet, setInspectedWallet] = useState<CryptoWhitelistWallet | null>(null);
  const [screenOpen, setScreenOpen] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newChain, setNewChain] = useState<CryptoWhitelistWallet["chain"]>("TRC20");
  const [newAddress, setNewAddress] = useState("");
  const [newKytScore, setNewKytScore] = useState("15");

  const resetScreenForm = () => {
    setNewLabel("");
    setNewChain("TRC20");
    setNewAddress("");
    setNewKytScore("15");
  };

  const handleSavePolicy = () => {
    if (!canManage) return;
    const scoreNum = Number(maxRiskScore);
    const hoursNum = Number(cooldownHours);
    if (!Number.isFinite(scoreNum) || scoreNum < 1 || scoreNum > 100) {
      toast({
        title: "Invalid KYT score threshold",
        description: "Auto-quarantine KYT risk score must be between 1 and 100.",
        variant: "destructive",
      });
      return;
    }
    if (!Number.isFinite(hoursNum) || hoursNum < 0 || hoursNum > 168) {
      toast({
        title: "Invalid cooldown window",
        description: "Whitelist cooldown hours must be between 0 and 168 (7 days).",
        variant: "destructive",
      });
      return;
    }
    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        cryptoRiskConfig: {
          ...prev.cryptoRiskConfig,
          maxKytRiskScore: Math.round(scoreNum),
          whitelistedCooldownHours: Math.round(hoursNum),
        },
      }),
      "KYT Governance Thresholds Updated",
      `Auto-quarantine score >= ${Math.round(scoreNum)} with ${Math.round(hoursNum)}h cooldown window.`,
      user.name,
      { source: "platform-admin" },
    );
    recordAudit({
      actor: user.name,
      action: "crypto_kyt.policy_updated",
      target: "crypto-risk-config",
      severity: "warning",
      detail: `Updated auto-quarantine KYT score >= ${Math.round(scoreNum)} and whitelist cooldown to ${Math.round(hoursNum)}h.`,
    });
    toast({
      title: "KYT governance policy saved",
      description: `Threshold set to score >= ${Math.round(scoreNum)} with ${Math.round(hoursNum)}h cooldown lock.`,
    });
  };

  const executeWalletAction = (pending: PendingWalletAction, reason: string) => {
    const nextStatus = pending.action === "quarantine" ? "blocked" : "active";
    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        cryptoWallets: prev.cryptoWallets.map((w) =>
          // Preserve original kytScore so compliance history is never falsified
          w.id === pending.wallet.id ? { ...w, status: nextStatus } : w,
        ),
      }),
      pending.action === "quarantine" ? "KYT Wallet Quarantined" : "KYT Wallet Hold Cleared",
      `${pending.action === "quarantine" ? "Blocked" : "Cleared"} ${pending.wallet.address} (KYT ${pending.wallet.kytScore}/100) — ${reason}`,
      user.name,
      { source: "platform-admin" },
    );
    recordAudit({
      actor: user.name,
      action: pending.action === "quarantine" ? "crypto_kyt.wallet_quarantined" : "crypto_kyt.wallet_cleared",
      target: pending.wallet.address,
      severity: pending.action === "quarantine" ? "critical" : "warning",
      detail: `${pending.action === "quarantine" ? "Quarantined" : "Cleared hold on"} ${pending.wallet.label} (${pending.wallet.chain}, original KYT ${pending.wallet.kytScore}/100). Reason: ${reason}`,
    });
    setOverrideNotes((prev) => ({
      ...prev,
      [pending.wallet.id]: {
        action: pending.action,
        reason,
        by: user.name,
        at: new Date().toISOString(),
      },
    }));
    toast({
      title: pending.action === "quarantine" ? "Wallet quarantined" : "Hold cleared",
      description: `${pending.wallet.label} marked ${nextStatus}. Original KYT score (${pending.wallet.kytScore}/100) preserved.`,
    });
  };

  const handleScreenAndAddWallet = () => {
    if (!canManage) return;
    const label = newLabel.trim();
    const address = newAddress.trim();
    const score = Number(newKytScore);
    if (!label || !address) {
      toast({
        title: "Missing wallet details",
        description: "Provide a wallet label and destination address.",
        variant: "destructive",
      });
      return;
    }
    if (address.length < 16) {
      toast({
        title: "Invalid address format",
        description: "Enter a valid on-chain wallet address.",
        variant: "destructive",
      });
      return;
    }
    if (!Number.isFinite(score) || score < 0 || score > 100) {
      toast({
        title: "Invalid KYT score",
        description: "Enter a simulated screening score between 0 and 100.",
        variant: "destructive",
      });
      return;
    }
    const autoBlocked = score >= savedMaxScore;
    const now = new Date();
    const cooldownEnds =
      !autoBlocked && savedCooldownHours > 0
        ? new Date(now.getTime() + savedCooldownHours * 3_600_000).toISOString()
        : undefined;
    const wallet: CryptoWhitelistWallet = {
      id: `w-${Date.now().toString(36)}`,
      label,
      chain: newChain,
      address,
      status: autoBlocked ? "blocked" : savedCooldownHours > 0 ? "cooldown" : "active",
      kytScore: Math.round(score),
      addedAtIso: now.toISOString(),
      ...(cooldownEnds ? { cooldownEndsAtIso: cooldownEnds } : {}),
    };
    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        cryptoWallets: [wallet, ...prev.cryptoWallets],
      }),
      autoBlocked ? "Wallet Auto-Quarantined on Intake" : "Wallet Screened & Whitelisted",
      `${label} (${newChain}) scored KYT ${wallet.kytScore}/100 — status: ${wallet.status}.`,
      user.name,
      { source: "platform-admin" },
    );
    recordAudit({
      actor: user.name,
      action: autoBlocked ? "crypto_kyt.wallet_auto_blocked" : "crypto_kyt.wallet_whitelisted",
      target: wallet.address,
      severity: autoBlocked ? "critical" : "info",
      detail: `Screened "${wallet.label}" (${wallet.chain}) with KYT ${wallet.kytScore}/100 (threshold >= ${savedMaxScore}) -> ${wallet.status}.`,
    });
    setScreenOpen(false);
    resetScreenForm();
    toast({
      title: autoBlocked ? "Wallet auto-quarantined" : "Wallet whitelisted",
      description: autoBlocked
        ? `KYT score ${wallet.kytScore}/100 breached threshold (${savedMaxScore}).`
        : `${wallet.label} entered ${wallet.status} status${cooldownEnds ? ` (${savedCooldownHours}h cooldown)` : ""}.`,
      variant: autoBlocked ? "destructive" : undefined,
    });
  };

  const blockedCount = ops.cryptoWallets.filter((w) => w.status === "blocked").length;
  const cooldownCount = ops.cryptoWallets.filter((w) => w.status === "cooldown").length;
  const avgKytScore = useMemo(() => {
    if (ops.cryptoWallets.length === 0) return 0;
    const sum = ops.cryptoWallets.reduce((s, w) => s + w.kytScore, 0);
    return Math.round(sum / ops.cryptoWallets.length);
  }, [ops.cryptoWallets]);

  const filteredWallets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ops.cryptoWallets.filter((w) => {
      if (chainFilter !== "all" && w.chain !== chainFilter) return false;
      if (statusFilter !== "all" && w.status !== statusFilter) return false;
      if (!q) return true;
      return (
        w.label.toLowerCase().includes(q) ||
        w.address.toLowerCase().includes(q) ||
        w.chain.toLowerCase().includes(q)
      );
    });
  }, [ops.cryptoWallets, searchQuery, chainFilter, statusFilter]);

  const handleExportCsv = () => {
    exportToCsv(
      filteredWallets,
      [
        { key: "id", header: "ID", value: (w) => w.id },
        { key: "label", header: "Label", value: (w) => w.label },
        { key: "chain", header: "Chain", value: (w) => w.chain },
        { key: "address", header: "Address", value: (w) => w.address },
        { key: "kytScore", header: "KYT Score", value: (w) => w.kytScore },
        { key: "status", header: "Status", value: (w) => w.status },
        { key: "addedAt", header: "Added At", value: (w) => w.addedAtIso },
        { key: "cooldownEnds", header: "Cooldown Ends", value: (w) => w.cooldownEndsAtIso ?? "" },
        {
          key: "overrideReason",
          header: "Manual Override Note",
          value: (w) => overrideNotes[w.id]?.reason ?? "",
        },
      ],
      `crypto-kyt-wallets-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    recordAudit({
      actor: user.name,
      action: "crypto_kyt.export",
      target: "crypto-kyt-governance",
      severity: "info",
      detail: `Exported ${filteredWallets.length} monitored wallet(s) to CSV.`,
    });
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
                  blockedCount > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    blockedCount > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {blockedCount > 0
                  ? `${blockedCount} quarantined wallet${blockedCount === 1 ? "" : "s"} blocked`
                  : "All destination wallets cleared"}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Crypto KYT &amp; Sanctions Governance
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Configure Chainalysis &amp; TRM Labs KYT risk thresholds, mandatory address cooldown windows, and cross-tenant stablecoin wallet quarantine enforcement.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              disabled={filteredWallets.length === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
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
            {canManage ? (
              <Button
                size="sm"
                onClick={() => setScreenOpen(true)}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Screen &amp; Whitelist Wallet
              </Button>
            ) : null}
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Crypto KYT metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              statusFilter === "all" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Whitelisted Addresses</span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {ops.cryptoWallets.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Tracked across Crypto tenants
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter((s) => (s === "cooldown" ? "all" : "cooldown"))}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              statusFilter === "cooldown"
                ? "border-primary ring-1 ring-primary/30"
                : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                {savedCooldownHours}h Cooldown Active
              </span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  cooldownCount > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {cooldownCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Pending settlement unlock
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter((s) => (s === "blocked" ? "all" : "blocked"))}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              statusFilter === "blocked"
                ? "border-primary ring-1 ring-primary/30"
                : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Quarantined / Blocked</span>
              <ShieldAlert
                className={cn(
                  "h-4 w-4 shrink-0",
                  blockedCount > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {blockedCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              OFAC / mixer exposure holds
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Auto-Quarantine / Avg KYT</span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              &ge;{savedMaxScore}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                (avg {avgKytScore})
              </span>
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Persisted fleet threshold
            </p>
          </div>
        </section>

        {/* Threshold Policy Card */}
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="text-base">
              Platform KYT &amp; Address Whitelisting Thresholds
            </CardTitle>
            <CardDescription>
              Any destination address scoring at or above the threshold is automatically quarantined before signing.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-end gap-4">
            <div className="space-y-1">
              <Label htmlFor="kyt-max-score" className="text-xs">
                Auto-Quarantine KYT Score (1–100)
              </Label>
              <Input
                id="kyt-max-score"
                type="number"
                min={1}
                max={100}
                disabled={!canManage}
                className="h-9 w-44 text-xs tabular-nums"
                value={maxRiskScore}
                onChange={(e) => setMaxRiskScore(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="kyt-cooldown" className="text-xs">
                Whitelist Cooldown Hours (0–168)
              </Label>
              <Input
                id="kyt-cooldown"
                type="number"
                min={0}
                max={168}
                disabled={!canManage}
                className="h-9 w-44 text-xs tabular-nums"
                value={cooldownHours}
                onChange={(e) => setCooldownHours(e.target.value)}
              />
            </div>
            {canManage ? (
              <Button size="sm" onClick={handleSavePolicy}>
                Save KYT Governance Policy
              </Button>
            ) : (
              <Badge variant="outline" className="text-xs text-muted-foreground">
                Read-only policy view
              </Badge>
            )}
          </CardContent>
        </Card>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search wallet label, address, or chain…"
              className="ps-8"
              aria-label="Search wallets"
            />
          </div>
          <Select value={chainFilter} onValueChange={setChainFilter}>
            <SelectTrigger className="h-9 w-[140px] text-xs" aria-label="Filter by chain">
              <SelectValue placeholder="All chains" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All chains</SelectItem>
              <SelectItem value="TRC20">TRC20</SelectItem>
              <SelectItem value="ERC20">ERC20</SelectItem>
              <SelectItem value="SOL">SOL</SelectItem>
              <SelectItem value="ARB">ARB</SelectItem>
              <SelectItem value="BASE">BASE</SelectItem>
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-9 w-[145px] text-xs" aria-label="Filter by status">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="cooldown">Cooldown</SelectItem>
              <SelectItem value="blocked">Blocked</SelectItem>
            </SelectContent>
          </Select>
          {(searchQuery || chainFilter !== "all" || statusFilter !== "all") ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-9 text-xs"
              onClick={() => {
                setSearchQuery("");
                setChainFilter("all");
                setStatusFilter("all");
              }}
            >
              Reset
            </Button>
          ) : null}
        </div>

        {/* Wallets Table */}
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="text-base">Monitored Stablecoin Destination Wallets</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Label &amp; Chain</TableHead>
                  <TableHead>Address</TableHead>
                  <TableHead className="text-end">KYT Risk Score</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-end">Governance Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredWallets.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                      No monitored wallets match the current filters.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredWallets.map((w) => {
                    const note = overrideNotes[w.id];
                    return (
                      <TableRow key={w.id}>
                        <TableCell>
                          <div className="font-medium">{w.label}</div>
                          <div className="text-xs text-muted-foreground">{w.chain}</div>
                        </TableCell>
                        <TableCell className="font-mono text-xs">{w.address}</TableCell>
                        <TableCell className="text-end">
                          <span
                            className={cn(
                              "font-mono tabular-nums font-medium",
                              w.kytScore >= savedMaxScore
                                ? "text-rose-700 dark:text-rose-400"
                                : "text-foreground",
                            )}
                          >
                            {w.kytScore}/100
                          </span>
                          {note ? (
                            <div className="mt-0.5 text-[10px] text-amber-800 dark:text-amber-300">
                              Manual override ({note.action})
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          <StatusBadge
                            tone={
                              w.status === "active"
                                ? "success"
                                : w.status === "cooldown"
                                  ? "warning"
                                  : "danger"
                            }
                          >
                            {w.status}
                          </StatusBadge>
                        </TableCell>
                        <TableCell className="text-end">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-8 px-2 text-xs"
                              onClick={() => setInspectedWallet(w)}
                            >
                              <Eye className="me-1 h-3.5 w-3.5" /> Inspect
                            </Button>
                            {canManage ? (
                              w.status === "blocked" ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 text-xs"
                                  onClick={() => setPendingAction({ wallet: w, action: "clear" })}
                                >
                                  Clear Hold
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  className="h-8 text-xs"
                                  onClick={() =>
                                    setPendingAction({ wallet: w, action: "quarantine" })
                                  }
                                >
                                  Quarantine
                                </Button>
                              )
                            ) : (
                              <span className="text-[11px] text-muted-foreground">View only</span>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </PageContent>

      {/* Screen & Whitelist Wallet Dialog */}
      <Dialog
        open={screenOpen}
        onOpenChange={(open) => {
          setScreenOpen(open);
          if (!open) resetScreenForm();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Screen &amp; Whitelist Wallet</DialogTitle>
            <DialogDescription>
              Run KYT risk screening against the active auto-quarantine threshold (&ge;{savedMaxScore}) and cooldown window ({savedCooldownHours}h).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="w-label">Wallet Label</Label>
              <Input
                id="w-label"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Treasury Cold Sweep (TRC20)"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Chain</Label>
                <Select
                  value={newChain}
                  onValueChange={(v) => setNewChain(v as CryptoWhitelistWallet["chain"])}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="TRC20">TRC20</SelectItem>
                    <SelectItem value="ERC20">ERC20</SelectItem>
                    <SelectItem value="SOL">SOL</SelectItem>
                    <SelectItem value="ARB">ARB</SelectItem>
                    <SelectItem value="BASE">BASE</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="w-score">KYT Score (0–100)</Label>
                <Input
                  id="w-score"
                  type="number"
                  min={0}
                  max={100}
                  value={newKytScore}
                  onChange={(e) => setNewKytScore(e.target.value)}
                  className="tabular-nums"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="w-address">Destination Address</Label>
              <Input
                id="w-address"
                value={newAddress}
                onChange={(e) => setNewAddress(e.target.value)}
                placeholder="T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb"
                className="font-mono text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setScreenOpen(false);
                resetScreenForm();
              }}
            >
              Cancel
            </Button>
            <Button onClick={handleScreenAndAddWallet} disabled={!canManage}>
              Screen &amp; Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Wallet Inspector Sheet */}
      <Sheet
        open={inspectedWallet !== null}
        onOpenChange={(open) => {
          if (!open) setInspectedWallet(null);
        }}
      >
        <SheetContent size="lg">
          {inspectedWallet ? (() => {
            const note = overrideNotes[inspectedWallet.id];
            return (
              <>
                <SheetHeader>
                  <SheetTitle className="flex flex-wrap items-center gap-2">
                    <span>{inspectedWallet.label}</span>
                    <StatusBadge
                      tone={
                        inspectedWallet.status === "active"
                          ? "success"
                          : inspectedWallet.status === "cooldown"
                            ? "warning"
                            : "danger"
                      }
                    >
                      {inspectedWallet.status}
                    </StatusBadge>
                  </SheetTitle>
                  <SheetDescription>
                    {inspectedWallet.chain} destination wallet screening record.
                  </SheetDescription>
                </SheetHeader>
                <SheetBody className="space-y-4 text-xs">
                  <div className="rounded-md border bg-muted/20 p-3 space-y-2">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-muted-foreground">Address</p>
                        <DrawerCopyButton
                          value={inspectedWallet.address}
                          label="Copy address"
                          toastTitle="Wallet address copied"
                          variant="ghost"
                          className="h-6 px-1.5 text-[10px]"
                        />
                      </div>
                      <p className="mt-0.5 break-all font-mono">{inspectedWallet.address}</p>
                    </div>
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <p className="text-muted-foreground">Original KYT Score</p>
                        <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                          {inspectedWallet.kytScore}/100
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Auto-Quarantine Limit</p>
                        <p className="mt-0.5 font-mono text-sm tabular-nums">
                          &ge;{savedMaxScore}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <p className="text-muted-foreground">Added At</p>
                        <p className="mt-0.5 tabular-nums">
                          {new Date(inspectedWallet.addedAtIso).toLocaleString()}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Cooldown Ends</p>
                        <p className="mt-0.5 tabular-nums">
                          {inspectedWallet.cooldownEndsAtIso
                            ? new Date(inspectedWallet.cooldownEndsAtIso).toLocaleString()
                            : "—"}
                        </p>
                      </div>
                    </div>
                  </div>

                  {note ? (
                    <div className="rounded-md border border-amber-600/30 bg-amber-500/10 p-3 space-y-1">
                      <p className="font-medium text-amber-900 dark:text-amber-300">
                        Manual Override Recorded ({note.action})
                      </p>
                      <p className="text-foreground">{note.reason}</p>
                      <p className="text-[10px] text-muted-foreground tabular-nums">
                        {note.by} · {new Date(note.at).toLocaleString()}
                      </p>
                    </div>
                  ) : null}
                </SheetBody>

                <SheetFooter className="sm:justify-between">
                  <Button variant="outline" size="sm" onClick={() => setInspectedWallet(null)}>
                    Close
                  </Button>
                  {canManage ? (
                    inspectedWallet.status === "blocked" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const w = inspectedWallet;
                          setInspectedWallet(null);
                          setPendingAction({ wallet: w, action: "clear" });
                        }}
                      >
                        Clear Hold
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => {
                          const w = inspectedWallet;
                          setInspectedWallet(null);
                          setPendingAction({ wallet: w, action: "quarantine" });
                        }}
                      >
                        Quarantine Wallet
                      </Button>
                    )
                  ) : null}
                </SheetFooter>
              </>
            );
          })() : null}
        </SheetContent>
      </Sheet>

      {/* Sensitive Action Dialog for Quarantine / Clear Hold */}
      <SensitiveActionDialog
        open={pendingAction !== null}
        onOpenChange={(open) => {
          if (!open) setPendingAction(null);
        }}
        actionKey={
          pendingAction?.action === "quarantine"
            ? "crypto_kyt.wallet_quarantined"
            : "crypto_kyt.wallet_cleared"
        }
        title={
          pendingAction?.action === "quarantine"
            ? `Quarantine wallet ${pendingAction.wallet.label}`
            : pendingAction
              ? `Clear hold on ${pendingAction.wallet.label}`
              : "Wallet action"
        }
        consequence={
          pendingAction?.action === "quarantine"
            ? "All stablecoin payout dispatches to this destination address will be blocked immediately."
            : "This address will be re-enabled for stablecoin withdrawals. Its original KYT risk score will remain preserved for audit traceability."
        }
        blastRadius={
          pendingAction
            ? [
                `Address: ${pendingAction.wallet.address} (${pendingAction.wallet.chain})`,
                `Original KYT Score: ${pendingAction.wallet.kytScore}/100`,
              ]
            : undefined
        }
        requireReason
        beforeState={
          pendingAction
            ? { status: pendingAction.wallet.status, kytScore: pendingAction.wallet.kytScore }
            : undefined
        }
        afterState={
          pendingAction
            ? {
                status: pendingAction.action === "quarantine" ? "blocked" : "active",
                kytScore: pendingAction.wallet.kytScore,
              }
            : undefined
        }
        onExecute={(reason) => {
          if (!pendingAction) return;
          executeWalletAction(pendingAction, reason);
          setPendingAction(null);
        }}
      />
    </Page>
  );
}
