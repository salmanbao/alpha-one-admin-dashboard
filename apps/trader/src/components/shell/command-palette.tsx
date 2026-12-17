"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { setActiveAccountId, useTraderStore } from "@/lib/trader-store";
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
  const [query, setQuery] = useState("");

  const allItems = useMemo<TraderCommandItem[]>(() => {
    const seenHrefs = new Set<string>();
    const pages: TraderCommandItem[] = [];
    for (const group of NAV_GROUPS) {
      for (const item of group.items) {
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
  }, [store.accounts, store.quotes]);

  const results = useMemo(
    () => filterTraderCommandItems(allItems, query),
    [allItems, query],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base">Quick Jump &amp; Workspace Search</DialogTitle>
          <DialogDescription>
            Jump directly to any portal tool, switch active accounts, or open an instrument ticket.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input
            autoFocus
            placeholder="Search pages, accounts, or symbols (e.g. XAUUSD, futures, battle arena, challenges)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
            {results.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No matching pages, accounts, or instruments.
              </p>
            ) : (
              results.map((item) => (
                <button
                  key={`${item.kind}-${item.href}-${item.title}`}
                  type="button"
                  onClick={() => {
                    if (item.accountId) {
                      setActiveAccountId(item.accountId);
                    }
                    onOpenChange(false);
                    setQuery("");
                    router.push(item.href);
                  }}
                  className="flex w-full items-center justify-between rounded-lg border border-transparent px-3 py-2 text-left text-xs transition hover:border-border hover:bg-muted/60"
                >
                  <div>
                    <div className="font-medium text-foreground">{item.title}</div>
                    <div className="text-[11px] text-muted-foreground">{item.subtitle}</div>
                  </div>
                  <span className="font-mono text-[11px] text-muted-foreground">{item.kind}</span>
                </button>
              ))
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
