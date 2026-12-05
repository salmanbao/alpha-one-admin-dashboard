"use client";

import type { CompetitionStandingRow } from "@pfaas/platform-core";
import type { CompetitionItem } from "@/lib/trader-store";
import { cn } from "@/lib/utils";

export function competitionStatusLabel(status: CompetitionItem["status"]): string {
  switch (status) {
    case "live":
      return "Live Tournament";
    case "upcoming":
      return "Upcoming Registration";
    case "completed":
      return "Completed";
  }
}

export function competitionStatusClass(status: CompetitionItem["status"]): string {
  switch (status) {
    case "live":
      return "text-emerald-700 dark:text-emerald-400 font-semibold";
    case "upcoming":
      return "text-amber-700 dark:text-amber-400 font-semibold";
    case "completed":
      return "text-muted-foreground font-medium";
  }
}

const COUNTRY_CODE_MAP: Record<string, string> = {
  "united states": "US",
  "usa": "US",
  "united kingdom": "UK",
  "uk": "UK",
  "germany": "DE",
  "united arab emirates": "AE",
  "uae": "AE",
  "singapore": "SG",
  "canada": "CA",
  "australia": "AU",
  "switzerland": "CH",
  "japan": "JP",
  "sweden": "SE",
  "netherlands": "NL",
  "poland": "PL",
  "austria": "AT",
};

export function toCountryCode(country: string): string {
  const trimmed = country.trim();
  if (!trimmed) return "US";
  if (/^[A-Za-z]{2}$/.test(trimmed)) return trimmed.toUpperCase();
  const mapped = COUNTRY_CODE_MAP[trimmed.toLowerCase()];
  if (mapped) return mapped;
  return trimmed.slice(0, 2).toUpperCase();
}

export function buildCompetitionStandingsWithSelf(
  comp: CompetitionItem,
  traderName: string,
  countryCode: string,
): CompetitionStandingRow[] {
  const base = [...(comp.standings ?? [])];
  if (!comp.joined || base.length === 0) {
    return base.sort((a, b) => a.rank - b.rank);
  }

  const startEquity = comp.startingEquityUsd ?? 100_000;
  const selfReturn = comp.myReturnPct ?? 0;
  const selfEquity = Math.round(startEquity * (1 + selfReturn / 100));
  const selfRank = comp.myRank ?? 412;

  const selfRow: CompetitionStandingRow = {
    rank: selfRank,
    handle: `${traderName} (You)`,
    country: toCountryCode(countryCode),
    returnPct: selfReturn,
    equityUsd: selfEquity,
    maxDrawdownPct: comp.myMaxDrawdownUsedPct ?? 0,
    winRatePct: comp.myTradesCount && comp.myTradesCount > 0 ? 63 : 0,
    profitFactor: comp.myTradesCount && comp.myTradesCount > 0 ? 1.94 : 0,
    tradesCount: comp.myTradesCount ?? 0,
    isSelf: true,
  };

  return [...base.filter((r) => r.rank !== selfRank), selfRow].sort(
    (a, b) => a.rank - b.rank,
  );
}

export function CompetitionMetaStrip({
  items,
}: {
  items: Array<{ label: string; value: string; tone?: "default" | "positive" | "warning" }>;
}) {
  return (
    <div className="grid grid-cols-3 gap-3 border-y border-border/60 py-3">
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <div className="text-xs text-muted-foreground truncate">{item.label}</div>
          <div
            className={cn(
              "mt-0.5 font-mono text-sm font-semibold tabular-nums truncate",
              item.tone === "positive"
                ? "text-emerald-700 dark:text-emerald-400"
                : item.tone === "warning"
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-foreground",
            )}
          >
            {item.value}
          </div>
        </div>
      ))}
    </div>
  );
}
