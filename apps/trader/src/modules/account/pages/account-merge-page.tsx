"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  GitMerge,
  Layers,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  validateAccountMerge,
  type MergeCandidateAccount,
} from "@pfaas/platform-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { PageHeader, formatUsd } from "@/components/trader/shared";
import { useTraderStore } from "@/lib/trader-store";

const MAX_ALLOCATION_CAP_USD = 400_000;

interface PostCheckoutAddon {
  id: string;
  name: string;
  description: string;
  priceUsd: number;
  benefitTag: string;
}

const POST_CHECKOUT_ADDONS: PostCheckoutAddon[] = [
  {
    id: "addon-split-90",
    name: "90% Profit Split Upgrade",
    description: "Permanently lift your funded profit split from 80% to 90% on all subsequent payouts.",
    priceUsd: 199,
    benefitTag: "80% → 90% Split",
  },
  {
    id: "addon-weekly-payout",
    name: "Weekly On-Demand Payouts",
    description: "Reduce your payout cooldown cycle from 14 days to 7-day rolling withdrawals.",
    priceUsd: 149,
    benefitTag: "7-Day Cycle",
  },
  {
    id: "addon-swap-free",
    name: "Islamic Swap-Free Mode",
    description: "Zero overnight rollover interest on FX Majors, Gold, and Indices (admin fee after 7d).",
    priceUsd: 89,
    benefitTag: "Zero Swap",
  },
  {
    id: "addon-weekend-hold",
    name: "Weekend & News Hold Pass",
    description: "Permit holding swing positions across Friday close and tier-1 CPI/NFP releases.",
    priceUsd: 129,
    benefitTag: "News & Weekend",
  },
];

interface MergeRequestItem {
  id: string;
  sourceIds: string[];
  combinedCapitalUsd: number;
  programName: string;
  status: "submitted" | "completed";
  createdAt: string;
}

export function AccountMergePage() {
  const store = useTraderStore();
  const { toast } = useToast();

  // Build merge candidates from store accounts + a seeded flat $100K funded sibling so traders can test merging immediately
  const candidates = useMemo<MergeCandidateAccount[]>(() => {
    const base: MergeCandidateAccount[] = store.accounts.map((a) => ({
      id: a.id,
      programName: a.programName,
      phase: a.phase,
      status: a.status,
      startingBalance: a.startingBalance,
      openPositionCount: store.positions.filter((p) => p.accountId === a.id).length,
    }));
    const hasSecondaryFunded =
      base.filter((a) => a.phase === "funded" && a.status === "active").length >= 2;
    if (!hasSecondaryFunded) {
      const primaryProgram =
        base.find((a) => a.phase === "funded")?.programName ?? "2-Step Prime";
      base.push({
        id: "ACC-90455",
        programName: primaryProgram,
        phase: "funded",
        status: "active",
        startingBalance: 100_000,
        openPositionCount: 0,
      });
    }
    return base;
  }, [store.accounts, store.positions]);

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    candidates
      .filter((c) => c.phase === "funded" && c.status === "active" && c.openPositionCount === 0)
      .slice(0, 2)
      .map((c) => c.id),
  );
  const [mergeRequests, setMergeRequests] = useState<MergeRequestItem[]>([]);
  const [purchasedAddons, setPurchasedAddons] = useState<string[]>([]);

  const selectedCandidates = candidates.filter((c) => selectedIds.includes(c.id));
  const validation = useMemo(
    () => validateAccountMerge(selectedCandidates, MAX_ALLOCATION_CAP_USD),
    [selectedCandidates],
  );

  const toggleAccount = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleSubmitMerge = () => {
    if (!validation.eligible) {
      toast({
        title: "Merge eligibility check failed",
        description: validation.reasons[0],
        variant: "destructive",
      });
      return;
    }
    const req: MergeRequestItem = {
      id: `MRG-${Date.now().toString(36).toUpperCase().slice(-5)}`,
      sourceIds: selectedCandidates.map((c) => c.id),
      combinedCapitalUsd: validation.combinedCapitalUsd,
      programName: selectedCandidates[0]?.programName ?? "Funded Program",
      status: "submitted",
      createdAt: new Date().toISOString(),
    };
    setMergeRequests((prev) => [req, ...prev]);
    emitLifecycle({
      entity: { kind: "account", id: req.id },
      name: "account.merge-requested",
      actor: "trader",
      payload: {
        sourceIds: req.sourceIds,
        combinedCapitalUsd: req.combinedCapitalUsd,
      },
      key: req.id,
    });
    toast({
      title: `Merge Request ${req.id} Submitted`,
      description: `Combining ${req.sourceIds.join(" + ")} into a single ${formatUsd(req.combinedCapitalUsd)} funded allocation.`,
    });
  };

  const handlePurchaseAddon = (addon: PostCheckoutAddon) => {
    if (purchasedAddons.includes(addon.id)) return;
    setPurchasedAddons((prev) => [...prev, addon.id]);
    emitLifecycle({
      entity: { kind: "account", id: selectedIds[0] ?? store.accounts[0]?.id ?? "ACC-90210" },
      name: "account.addon-upgraded",
      actor: "trader",
      payload: { addonId: addon.id, name: addon.name, priceUsd: addon.priceUsd },
      key: `upgrade:${addon.id}`,
    });
    toast({
      title: `${addon.name} Activated`,
      description: `Entitlement applied immediately (${addon.benefitTag}).`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Funded Account Merge & Post-Checkout Add-Ons"
        description="Consolidate multiple flat funded accounts up to the $400,000 capital cap, or upgrade existing accounts with 90% profit split, weekly payouts, and swap-free mode."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/web-terminal">
              <Layers className="me-1.5 h-3.5 w-3.5" />
              Open Own-Account Copier in Terminal
            </Link>
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Account Merge Builder */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <GitMerge className="h-4 w-4 text-primary" />
              Multi-Account Capital Merge Builder
            </CardTitle>
            <CardDescription>
              Select 2 or more flat, active funded accounts from the same program family (max combined allocation {formatUsd(MAX_ALLOCATION_CAP_USD)}).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              {candidates.map((acc) => {
                const checked = selectedIds.includes(acc.id);
                return (
                  <label
                    key={acc.id}
                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-3 transition ${
                      checked ? "border-primary bg-primary/[0.05]" : "border-border hover:bg-muted/30"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => toggleAccount(acc.id)}
                        aria-label={`Select ${acc.id} for merge`}
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-bold">{acc.id}</span>
                          <span className="text-xs font-medium">{acc.programName}</span>
                          <span className="text-[11px] font-medium text-muted-foreground capitalize">
                            · {acc.phase.replace(/_/g, " ")}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          {acc.openPositionCount === 0
                            ? "Flat · Ready to merge"
                            : `${acc.openPositionCount} open ${acc.openPositionCount === 1 ? "position" : "positions"} — close before merging`}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-sm font-bold tabular-nums">
                      {formatUsd(acc.startingBalance)}
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="rounded-lg border bg-muted/30 p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Combined Allocation</span>
                <span className="font-mono text-base font-bold tabular-nums">
                  {formatUsd(validation.combinedCapitalUsd)} / {formatUsd(validation.capUsd)}
                </span>
              </div>
              {validation.reasons.length > 0 ? (
                <ul className="mt-2 space-y-1 text-destructive">
                  {validation.reasons.map((r) => (
                    <li key={r} className="flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mt-2 flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>All merge rules satisfied — ready to consolidate into one funded login.</span>
                </div>
              )}
            </div>

            <Button
              type="button"
              onClick={handleSubmitMerge}
              disabled={!validation.eligible}
              className="w-full gap-2"
            >
              <GitMerge className="h-4 w-4" />
              Submit Merge Request ({selectedCandidates.length} Accounts → {formatUsd(validation.combinedCapitalUsd)})
            </Button>

            {mergeRequests.length > 0 ? (
              <div className="space-y-2 border-t pt-3">
                <div className="text-xs font-semibold text-foreground">Submitted Merge Queue</div>
                {mergeRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-center justify-between rounded-lg border bg-card px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-mono font-bold">{req.id}</span> ·{" "}
                      <span>{req.sourceIds.join(" + ")}</span> →{" "}
                      <strong className="font-mono">{formatUsd(req.combinedCapitalUsd)}</strong>
                    </div>
                    <Badge variant="secondary">Queued for Bridge Consolidation</Badge>
                  </div>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Post-Checkout Add-On Upgrades */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-primary" />
              Post-Checkout Account Add-On Upgrades
            </CardTitle>
            <CardDescription>
              Enhance an existing funded account without purchasing a brand-new evaluation.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {POST_CHECKOUT_ADDONS.map((addon) => {
              const owned = purchasedAddons.includes(addon.id);
              return (
                <div
                  key={addon.id}
                  className="flex flex-col gap-2.5 rounded-lg border p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold">{addon.name}</div>
                      <p className="mt-0.5 text-xs text-muted-foreground">{addon.description}</p>
                    </div>
                    <Badge variant="outline" className="shrink-0 font-mono text-[10px]">
                      {addon.benefitTag}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="font-mono text-sm font-bold tabular-nums">
                      ${addon.priceUsd} one-time
                    </span>
                    <Button
                      size="sm"
                      variant={owned ? "secondary" : "default"}
                      disabled={owned}
                      onClick={() => handlePurchaseAddon(addon)}
                      className="gap-1.5"
                    >
                      {owned ? (
                        <>
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Active on Account
                        </>
                      ) : (
                        <>
                          <Zap className="h-3.5 w-3.5" />
                          Add Upgrade
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
