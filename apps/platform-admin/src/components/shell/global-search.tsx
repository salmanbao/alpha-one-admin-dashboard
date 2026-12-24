"use client";

/**
 * PFaaS Platform — Global Search Dialog (/)
 *
 * Dynamically indexes:
 *   - ALL permitted console links across all 6 top-level sidebar pillars
 *     (from `resolveNavigation(runtime)` + remaining `superAdminModule.routes`)
 *   - Standalone routes (e.g. `/apply` Founder Intake & KYB Tracker)
 *   - All 48 Step-by-Step User-Flow Playbooks (`USER_FLOW_GUIDES`)
 *   - All 290 External Providers (`BYOK_PROVIDER_CATALOG`)
 *   - Cross-tenant entities (Tenants, Traders, Accounts, Challenges, Payouts,
 *     Affiliates, Transactions, Support Tickets, KYC Records, AI Insights)
 *
 * Uses `shouldFilter={false}` so `cmdk` never silently hides hits matched
 * by our multi-field matcher (label, viewId, description, group/pillar, tags),
 * and shows all permitted links browsably when the query is empty.
 */

import { useMemo, useState } from "react";
import { useRouter as useNextRouter } from "next/navigation";
import {
  BookOpen,
  Brain,
  Building2,
  ChevronRight,
  Compass,
  CreditCard,
  ExternalLink,
  LifeBuoy,
  Megaphone,
  Plug,
  Receipt,
  ShieldCheck,
  Target as TargetIcon,
  Users,
  Wallet,
} from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { usePlatform } from "@/lib/platform/platform-context";
import { resolveNavigation } from "@/lib/platform/navigation-engine";
import { hasPermission } from "@/lib/platform/permission-engine";
import {
  PLATFORM_SIX_PILLARS,
  mapGroupToPillar,
} from "@/lib/platform/role-workspace";
import { resolveTermsInString } from "@/lib/platform/terminology";
import { superAdminModule } from "@/modules/super-admin/super-admin-module";
import { getUserGuideEntry } from "@/lib/platform/user-guide-data";
import { USER_FLOW_GUIDES } from "@/lib/platform/user-guide-flows";
import { viewRegistry } from "@/lib/platform/view-router";
import {
  BYOK_PROVIDER_CATALOG,
  INTEGRATION_CATEGORY_MAP,
} from "@pfaas/platform-core";
import {
  getTenantTraders,
  getTenantAccounts,
  getTenantChallenges,
  getTenantPayouts,
  getTenantAffiliates,
  getTenantTransactions,
  getTenantTickets,
  getTenantKyc,
  getTenantAiInsights,
  tenants as allTenants,
} from "@/lib/platform/mock-data";

/** Parameterized detail views requiring an entity ID — excluded from blank-link browse list. */
const PARAMETERIZED_VIEWS = new Set([
  "tenant-detail",
  "invoice-detail",
  "payout-detail",
  "module-detail",
]);

function tenantTarget(tenantId: string | number): {
  navigateTo: string;
  navigateParams?: Record<string, string>;
} {
  return { navigateTo: "tenant-detail", navigateParams: { id: String(tenantId) } };
}

interface SearchHit {
  id: string;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  group: string;
  navigateTo: string;
  navigateParams?: Record<string, string>;
  externalPath?: string;
  keywords?: string;
}

const PILLAR_ORDER = new Map<string, number>([
  ...PLATFORM_SIX_PILLARS.map((p, idx) => [p, idx] as const),
  ["All Console Views", 10],
  ["Standalone Routes", 11],
  ["User-Flow Playbooks", 20],
  ["External Providers", 21],
  ["Tenants", 30],
  ["Traders", 31],
  ["Accounts", 32],
  ["Challenges", 33],
  ["Payouts", 34],
  ["Affiliates", 35],
  ["Transactions", 36],
  ["Support Tickets", 37],
  ["KYC Records", 38],
  ["AI Insights", 39],
]);

export function GlobalSearchDialog() {
  const { searchOpen, setSearchOpen, runtime, navigate, tenant, user } = usePlatform();
  const nextRouter = useNextRouter();
  const [query, setQuery] = useState("");
  const tid = runtime.tenant?.id ?? "platform";

  // Build complete list of permitted console links (sidebar + all registered routes + /apply).
  const consoleLinks = useMemo<SearchHit[]>(() => {
    const out: SearchHit[] = [];
    const seenViewIds = new Set<string>();
    const routePermMap = new Map<string, string | string[] | undefined>();

    for (const r of superAdminModule.routes ?? []) {
      routePermMap.set(r.viewId, r.permission);
    }

    const navItems = resolveNavigation(runtime);
    const pushLink = (
      id: string,
      label: string,
      rawHref: string,
      icon: React.ComponentType<{ className?: string }>,
      rawGroup?: string,
    ) => {
      const [viewId, qs] = rawHref.split("?");
      if (!viewId || seenViewIds.has(viewId)) return;
      if (!viewRegistry[viewId]) return;
      const perm = routePermMap.get(viewId);
      if (perm && !hasPermission(user, perm)) return;
      seenViewIds.add(viewId);

      const params: Record<string, string> | undefined = qs
        ? Object.fromEntries(new URLSearchParams(qs).entries())
        : undefined;
      const pillar = rawGroup ? mapGroupToPillar(rawGroup) : "All Console Views";
      const guide = getUserGuideEntry(viewId);
      const description =
        guide?.purpose ?? `${rawGroup ?? pillar} · ?view=${viewId}`;

      out.push({
        id,
        label,
        description,
        icon,
        group: pillar,
        navigateTo: viewId,
        navigateParams: params && Object.keys(params).length > 0 ? params : undefined,
        keywords: `${label} ${viewId} ${rawGroup ?? ""} ${pillar} ${guide?.purpose ?? ""}`.toLowerCase(),
      });
    };

    for (const item of navItems) {
      if (item.effectiveHref) {
        pushLink(`nav-${item.id}`, item.label, item.effectiveHref, item.icon ?? Compass, item.group);
      }
      for (const child of item.children ?? []) {
        if (child.href) {
          pushLink(
            `nav-${child.id}`,
            child.label,
            child.href,
            child.icon ?? item.icon ?? Compass,
            child.group,
          );
        }
      }
    }

    // Add every remaining permitted non-parameterized route from superAdminModule.routes
    for (const route of superAdminModule.routes ?? []) {
      const viewId = route.viewId;
      if (!viewId || seenViewIds.has(viewId)) continue;
      if (PARAMETERIZED_VIEWS.has(viewId)) continue;
      if (!viewRegistry[viewId]) continue;
      if (route.permission && !hasPermission(user, route.permission)) continue;
      seenViewIds.add(viewId);

      const guide = getUserGuideEntry(viewId);
      const group = guide?.group ? mapGroupToPillar(guide.group) : "All Console Views";
      out.push({
        id: `route-${viewId}`,
        label: route.label,
        description: guide?.purpose ?? `Console view · ?view=${viewId}`,
        icon: Compass,
        group,
        navigateTo: viewId,
        keywords: `${route.label} ${route.path} ${viewId} ${guide?.group ?? ""} ${group} ${guide?.purpose ?? ""}`.toLowerCase(),
      });
    }

    // Standalone Next.js route: /apply (Founder Self-Serve Intake & KYB Tracker)
    out.push({
      id: "standalone-apply",
      label: "Self-Serve Firm Application (/apply)",
      description: "Public prop firm onboarding wizard & KYB status tracker",
      icon: ExternalLink,
      group: "Standalone Routes",
      navigateTo: "super-overview",
      externalPath: "/apply",
      keywords: "apply onboarding kyb founder intake self-serve tracker standalone",
    });

    return out;
  }, [runtime, user]);

  const hits = useMemo<SearchHit[]>(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      // Browse-all mode: show every permitted console link across all 6 pillars + standalone routes.
      return consoleLinks;
    }

    const q = trimmed.toLowerCase();
    const out: SearchHit[] = [];

    // 1. ALL matching console links (never truncated by .slice(0, 30)!)
    const matchedLinks = consoleLinks
      .filter((l) => (l.keywords ?? `${l.label} ${l.description} ${l.navigateTo}`).toLowerCase().includes(q))
      .sort((a, b) => {
        const aExact = a.label.toLowerCase().includes(q) || a.navigateTo.toLowerCase().includes(q) ? 0 : 1;
        const bExact = b.label.toLowerCase().includes(q) || b.navigateTo.toLowerCase().includes(q) ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        return a.label.localeCompare(b.label);
      });
    out.push(...matchedLinks);

    // 2. User-Flow Playbooks (all 48 guides)
    if (viewRegistry["user-guide"]) {
      for (const f of USER_FLOW_GUIDES) {
        const hay = `${f.title} ${f.id} ${f.category} ${f.summary}`.toLowerCase();
        if (hay.includes(q)) {
          out.push({
            id: `flow-${f.id}`,
            label: f.title,
            description: `${f.category} · ${f.steps.length} steps · ${f.estimatedTime}`,
            icon: BookOpen,
            group: "User-Flow Playbooks",
            navigateTo: "user-guide",
            navigateParams: { flow: f.id },
          });
        }
      }
    }

    // 3. External Providers (all 290 canonical providers -> Integrations Tenant Setup)
    if (viewRegistry["integrations"] && hasPermission(user, "platform.config.manage")) {
      let providerMatches = 0;
      for (const p of BYOK_PROVIDER_CATALOG) {
        if (providerMatches >= 12) break;
        const catMeta = INTEGRATION_CATEGORY_MAP[p.category];
        const hay = `${p.name} ${p.id} ${p.legacyRegistryId ?? ""} ${catMeta?.label ?? ""} ${catMeta?.shortLabel ?? ""} ${(p.tags ?? []).join(" ")}`.toLowerCase();
        if (hay.includes(q)) {
          providerMatches += 1;
          out.push({
            id: `prov-${p.id}`,
            label: p.name,
            description: `${catMeta?.shortLabel ?? p.category} · ${p.ownershipPolicy.replace(/_/g, " ")} · Configure in Integrations`,
            icon: Plug,
            group: "External Providers",
            navigateTo: "integrations",
          });
        }
      }
    }

    // 4. Tenants
    for (const t of allTenants) {
      if (`${t.name} ${t.plan} ${t.status}`.toLowerCase().includes(q)) {
        out.push({
          id: `tenant-${t.id}`,
          label: t.name,
          description: `${t.plan} plan · ${t.status} · ${t.currency}`,
          icon: Building2,
          group: "Tenants",
          ...tenantTarget(t.id),
        });
      }
    }

    // 5. Traders (cross-tenant observability)
    for (const t of getTenantTraders(tid)) {
      if (`${t.name} ${t.email} ${t.country}`.toLowerCase().includes(q)) {
        out.push({
          id: `trader-${t.id}`,
          label: t.name,
          description: `${t.email} · ${t.country} · ${t.status}`,
          icon: Users,
          group: "Traders",
          ...tenantTarget(t.tenantId),
        });
      }
    }

    // 6. Accounts (capped per entity category so link hits remain clear)
    let acctCount = 0;
    for (const a of getTenantAccounts(tid)) {
      if (acctCount >= 10) break;
      if (`${a.login} ${a.traderName} ${a.platform}`.toLowerCase().includes(q)) {
        acctCount += 1;
        out.push({
          id: `acct-${a.id}`,
          label: `Account ${a.login}`,
          description: `${a.traderName} · ${a.platform} · ${a.phase}`,
          icon: CreditCard,
          group: "Accounts",
          navigateTo: "cross-tenant-queues",
        });
      }
    }

    // 7. Challenges
    let chalCount = 0;
    for (const c of getTenantChallenges(tid)) {
      if (chalCount >= 10) break;
      if (`${c.traderName} ${c.name} ${c.phase}`.toLowerCase().includes(q)) {
        chalCount += 1;
        out.push({
          id: `chal-${c.id}`,
          label: c.name,
          description: `${c.traderName} · ${c.phase} · ${c.progressPct}%`,
          icon: TargetIcon,
          group: "Challenges",
          navigateTo: "cross-tenant-queues",
        });
      }
    }

    // 8. Payouts
    let payCount = 0;
    for (const p of getTenantPayouts(tid)) {
      if (payCount >= 10) break;
      if (`${p.reference} ${p.traderName} ${p.method} ${p.status}`.toLowerCase().includes(q)) {
        payCount += 1;
        out.push({
          id: `pay-${p.id}`,
          label: p.reference,
          description: `${p.traderName} · ${p.amount} ${p.currency} · ${p.status}`,
          icon: Wallet,
          group: "Payouts",
          navigateTo: "platform-transactions",
        });
      }
    }

    // 9. Affiliates
    for (const a of getTenantAffiliates(tid).slice(0, 10)) {
      if (`${a.name} ${a.code} ${a.tier}`.toLowerCase().includes(q)) {
        out.push({
          id: `aff-${a.id}`,
          label: a.name,
          description: `${a.code} · ${a.tier} tier · ${a.referrals} referrals`,
          icon: Megaphone,
          group: "Affiliates",
          ...tenantTarget(tid),
        });
      }
    }

    // 10. Transactions
    let txnCount = 0;
    for (const t of getTenantTransactions(tid)) {
      if (txnCount >= 10) break;
      if (`${t.reference} ${t.description} ${t.type} ${t.category}`.toLowerCase().includes(q)) {
        txnCount += 1;
        out.push({
          id: `txn-${t.id}`,
          label: t.reference,
          description: `${t.description} · ${t.amount} ${t.currency}`,
          icon: Receipt,
          group: "Transactions",
          navigateTo: "platform-transactions",
        });
      }
    }

    // 11. Support tickets
    let tktCount = 0;
    for (const t of getTenantTickets(tid)) {
      if (tktCount >= 10) break;
      if (`${t.subject} ${t.traderName} ${t.category}`.toLowerCase().includes(q)) {
        tktCount += 1;
        out.push({
          id: `tkt-${t.id}`,
          label: t.subject,
          description: `${t.traderName} · ${t.priority} · ${t.status}`,
          icon: LifeBuoy,
          group: "Support Tickets",
          navigateTo: "support-assist",
        });
      }
    }

    // 12. KYC records
    let kycCount = 0;
    for (const k of getTenantKyc(tid)) {
      if (kycCount >= 10) break;
      if (`${k.traderName} ${k.documentType} ${k.country} ${k.status}`.toLowerCase().includes(q)) {
        kycCount += 1;
        out.push({
          id: `kyc-${k.id}`,
          label: k.traderName,
          description: `${k.documentType} · ${k.country} · ${k.status}`,
          icon: ShieldCheck,
          group: "KYC Records",
          navigateTo: "cross-tenant-queues",
        });
      }
    }

    // 13. AI insights
    for (const ins of getTenantAiInsights(tid).slice(0, 3)) {
      if (`${ins.title} ${ins.summary} ai insight`.toLowerCase().includes(q)) {
        out.push({
          id: `ai-${ins.id}`,
          label: ins.title,
          description: `${ins.summary} · AI Insight`,
          icon: Brain,
          group: "AI Insights",
          navigateTo: "platform-analytics",
        });
      }
    }

    return out.filter((h) => Boolean(h.externalPath) || Boolean(viewRegistry[h.navigateTo]));
  }, [query, tid, consoleLinks, user]);

  const grouped = useMemo(() => {
    const map = new Map<string, SearchHit[]>();
    for (const h of hits) {
      if (!map.has(h.group)) map.set(h.group, []);
      map.get(h.group)!.push(h);
    }
    return Array.from(map.entries()).sort(
      (a, b) => (PILLAR_ORDER.get(a[0]) ?? 99) - (PILLAR_ORDER.get(b[0]) ?? 99),
    );
  }, [hits]);

  const handleSelect = (hit: SearchHit) => {
    setSearchOpen(false);
    setQuery("");
    if (hit.externalPath) {
      nextRouter.push(hit.externalPath);
      return;
    }
    navigate(hit.navigateTo, hit.navigateParams);
  };

  return (
    <CommandDialog
      open={searchOpen}
      shouldFilter={false}
      title="Search Platform Admin"
      description="Search all console links, user-flow playbooks, external providers, and tenants."
      className="sm:max-w-2xl"
      onOpenChange={(o) => {
        setSearchOpen(o);
        if (!o) setQuery("");
      }}
    >
      <CommandInput
        placeholder={resolveTermsInString(
          `Search all ${consoleLinks.length} links, ${BYOK_PROVIDER_CATALOG.length} providers, ${USER_FLOW_GUIDES.length} playbooks, tenants…`,
          tenant,
        )}
        value={query}
        onValueChange={setQuery}
      />
      <CommandList className="max-h-[65vh]">
        <CommandEmpty>
          {query.trim()
            ? `No results for "${query}"`
            : "No permitted links available for this role."}
        </CommandEmpty>
        {grouped.map(([group, items]) => (
          <CommandGroup
            key={group}
            heading={`${resolveTermsInString(group, tenant)} (${items.length})`}
          >
            {items.map((hit) => {
              const Icon = hit.icon;
              return (
                <CommandItem
                  key={hit.id}
                  value={hit.id}
                  onSelect={() => handleSelect(hit)}
                >
                  <Icon className="me-2 h-4 w-4 shrink-0 text-muted-foreground" />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium text-foreground">
                      {hit.label}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {hit.description}
                    </span>
                  </div>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-60" />
                </CommandItem>
              );
            })}
          </CommandGroup>
        ))}
        {grouped.length > 0 ? <CommandSeparator /> : null}
        {hits.length > 0 ? (
          <CommandGroup heading="Summary">
            <CommandItem disabled value="__summary__">
              <span className="text-xs text-muted-foreground">
                {query.trim()
                  ? `${hits.length} result${hits.length !== 1 ? "s" : ""} across ${grouped.length} section${grouped.length !== 1 ? "s" : ""}`
                  : `Showing all ${consoleLinks.length} permitted console links across ${grouped.length} sections — type to search providers, playbooks & tenants`}
              </span>
            </CommandItem>
          </CommandGroup>
        ) : null}
      </CommandList>
    </CommandDialog>
  );
}
