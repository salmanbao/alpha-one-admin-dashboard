"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { getEffectiveTraderArchetypes, type PropFirmArchetype } from "@pfaas/platform-core";
import { setActiveAccountId, useTraderStore } from "@/lib/trader-store";
import { useTenantArchetype } from "@/lib/use-tenant-archetype";
import { formatUsd, phaseLabel } from "@/components/trader/shared";
import { NAV_GROUPS, SECONDARY_CMD_ROUTES } from "./sidebar";
import { filterTraderCommandItems, type TraderCommandItem } from "./header-helpers";

export function TraderCommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const store = useTraderStore();
  const { config: archetypeConfig } = useTenantArchetype();
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);

  const allItems = useMemo<TraderCommandItem[]>(() => {
    const allowedArchetypes = new Set<PropFirmArchetype>(
      getEffectiveTraderArchetypes(archetypeConfig),
    );
    const seenHrefs = new Set<string>();
    const pages: TraderCommandItem[] = [];
    for (const group of NAV_GROUPS) {
      for (const item of group.items) {
        if (item.archetype && !allowedArchetypes.has(item.archetype)) continue;
        if (seenHrefs.has(item.href)) continue;
        seenHrefs.add(item.href);
        pages.push({
          kind: "Page",
          title: item.label,
          subtitle: group.label,
          href: item.href,
          keywords: item.keywords,
        });
      }
    }

    const secondary: TraderCommandItem[] = [];
    for (const r of SECONDARY_CMD_ROUTES) {
      if (seenHrefs.has(r.href)) continue;
      seenHrefs.add(r.href);
      secondary.push({
        kind: "Tool",
        title: r.title,
        subtitle: r.subtitle,
        href: r.href,
        keywords: r.keywords,
      });
    }

    const symbols: TraderCommandItem[] = store.quotes.map((sym) => ({
      kind: "Instrument",
      title: `Trade ${sym.symbol}`,
      subtitle: `Bid ${sym.bid} · Ask ${sym.ask} · ${sym.session}`,
      href: `/web-terminal?symbol=${sym.symbol}`,
      keywords: [sym.symbol, "chart", "order"],
    }));

    const accounts: TraderCommandItem[] = store.accounts.map((a) => ({
      kind: "Account",
      title: `${a.id} · ${a.label}`,
      subtitle: `${phaseLabel(a.phase)} · ${formatUsd(a.equity)}`,
      accountId: a.id,
      href: `/account-detail?id=${a.id}`,
      keywords: [a.id, a.programName, a.phase],
    }));

    return [...pages, ...secondary, ...symbols, ...accounts];
  }, [store.accounts, store.quotes, archetypeConfig]);

  const results = useMemo(
    () => filterTraderCommandItems(allItems, query),
    [allItems, query],
  );

  const clampedIndex = results.length === 0 ? 0 : Math.min(selectedIndex, results.length - 1);

  const selectItem = (item: TraderCommandItem) => {
    if (item.accountId) {
      setActiveAccountId(item.accountId);
    }
    onOpenChange(false);
    setQuery("");
    setSelectedIndex(0);
    router.push(item.href);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) {
          setQuery("");
          setSelectedIndex(0);
        }
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base">Quick Jump</DialogTitle>
          <DialogDescription>
            Go straight to any page, switch accounts, or open a trading symbol.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="relative">
            <Input
              autoFocus
              placeholder="Search pages, accounts, or symbols (e.g. XAUUSD, payout, rules)..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelectedIndex(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" && results.length > 0) {
                  e.preventDefault();
                  setSelectedIndex((prev) => (prev + 1) % results.length);
                } else if (e.key === "ArrowUp" && results.length > 0) {
                  e.preventDefault();
                  setSelectedIndex((prev) => (prev - 1 + results.length) % results.length);
                } else if (e.key === "Enter" && results[clampedIndex]) {
                  e.preventDefault();
                  selectItem(results[clampedIndex]);
                }
              }}
              className="pr-8"
            />
            {query.length > 0 ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery("");
                  setSelectedIndex(0);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
          <div className="max-h-72 space-y-1 overflow-y-auto pr-1" role="listbox" aria-label="Search results">
            {results.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No matching pages, accounts, or symbols.
              </p>
            ) : (
              results.map((item, idx) => (
                <button
                  key={`${item.kind}-${item.href}-${item.title}`}
                  type="button"
                  role="option"
                  aria-selected={idx === clampedIndex}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => selectItem(item)}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-xs transition",
                    idx === clampedIndex
                      ? "border-border bg-muted/80"
                      : "border-transparent hover:border-border hover:bg-muted/60",
                  )}
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-foreground">{item.title}</div>
                    <div className="truncate text-[11px] text-muted-foreground">{item.subtitle}</div>
                  </div>
                  <span className="shrink-0 text-[11px] text-muted-foreground">{item.kind}</span>
                </button>
              ))
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Use ↑ ↓ arrows to navigate and Enter to open.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

