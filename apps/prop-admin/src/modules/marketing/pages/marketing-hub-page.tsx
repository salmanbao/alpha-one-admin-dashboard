"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Code2,
  Crown,
  DollarSign,
  FileCode,
  FileEdit,
  FileText,
  FlaskConical,
  FormInput,
  GitBranch,
  Globe,
  HeartPulse,
  Image as ImageIcon,
  Inbox,
  Layers,
  LayoutGrid,
  LayoutList,
  Link,
  Mail,
  Megaphone,
  MessageSquare,
  Plug,
  Plus,
  RefreshCw,
  ScrollText,
  Search,
  Send,
  Server,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { usePlatform, useRouter } from "@/lib/platform/platform-context";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

type MarketingHubTab =
  | "campaigns"
  | "automation"
  | "pages"
  | "ads"
  | "deliverability";

interface HubDestination {
  viewId: string;
  title: string;
  description: string;
  icon: LucideIcon;
  badge?: string;
}

const MARKETING_TABS: Array<{
  id: MarketingHubTab;
  label: string;
  summary: string;
  items: HubDestination[];
}> = [
  {
    id: "campaigns",
    label: "Overview & Campaigns",
    summary: "Launch multi-channel campaigns, A/B experiments, VIP coupons, and localized schedules.",
    items: [
      { viewId: "marketing", title: "Marketing Overview", description: "Channel performance summary, active spend, and ROI pulse.", icon: Target, badge: "Core" },
      { viewId: "marketing-dashboard", title: "Marketing Dashboard", description: "Executive conversion funnel and attribution metrics.", icon: BarChart3 },
      { viewId: "marketing-campaigns", title: "Campaigns Directory", description: "All scheduled, live, and completed trader campaigns.", icon: LayoutList },
      { viewId: "campaign-new", title: "Campaign Composer", description: "Author new email, SMS, push, or in-app promotions.", icon: Plus, badge: "Create" },
      { viewId: "marketing-email-campaigns", title: "Email Campaigns", description: "Broadcast sends, open/click telemetry, and lifecycle drips.", icon: Mail },
      { viewId: "marketing-vip-campaigns", title: "VIP Campaigns & Coupons", description: "High-value trader offers and exclusive promo tiers.", icon: Crown },
      { viewId: "campaign-ab", title: "A/B Test Builder", description: "Split-test subject lines, CTAs, and payout-proof creatives.", icon: FlaskConical },
      { viewId: "campaign-approvals", title: "Campaign Approvals", description: "Four-eyes compliance review before promotional blasts.", icon: CheckCircle2 },
      { viewId: "marketing-calendar", title: "Campaign Calendar", description: "Monthly launch schedule and blackout date coordination.", icon: Calendar },
      { viewId: "marketing-templates", title: "Template Library", description: "Reusable MJML/HTML layouts and brand blocks.", icon: FileCode },
      { viewId: "locales-manager", title: "Campaign Localization", description: "Regional language variants including RTL Arabic copy.", icon: Globe },
      { viewId: "social-proof-publisher", title: "Social Proof Publisher", description: "Verified payout proof cards for social & landing banners.", icon: Megaphone },
    ],
  },
  {
    id: "automation",
    label: "Automation & Audiences",
    summary: "Build behavioral flows, dynamic trader segments, lead queues, and consent governance.",
    items: [
      { viewId: "automation-flows", title: "Automation Flows", description: "Trigger-based journeys for failed challenges, resets, and wins.", icon: Workflow, badge: "Live" },
      { viewId: "segments", title: "Audience Segments", description: "Saved cohorts by challenge tier, win rate, and funding stage.", icon: Layers },
      { viewId: "marketing-audience-builder", title: "Segment Builder", description: "Visual rule builder for real-time trader audience queries.", icon: SlidersHorizontal },
      { viewId: "lead-inbox", title: "Lead Inbox", description: "Triage inbound trader inquiries and sales assignments.", icon: Inbox },
      { viewId: "contact-sync", title: "Contact Sync", description: "Bi-directional CRM & ESP audience synchronization status.", icon: RefreshCw },
      { viewId: "consent-center", title: "Consent & Suppression", description: "Opt-out lists, frequency caps, and channel preferences.", icon: ShieldCheck },
      { viewId: "consent-receipts", title: "Consent Receipts & DSR", description: "Verifiable GDPR/CCPA opt-in proofs and data subject requests.", icon: FileText },
    ],
  },
  {
    id: "pages",
    label: "Pages, Forms & On-Site",
    summary: "Publish conversion landing pages, embeddable widgets, surveys, and UTM tracking.",
    items: [
      { viewId: "landing-pages", title: "Landing Pages", description: "High-converting challenge storefronts and promo microsites.", icon: FileEdit, badge: "Studio" },
      { viewId: "forms", title: "Forms & Lead Capture", description: "Embedded capture forms with attribution and spam filtering.", icon: FormInput },
      { viewId: "onsite-campaigns", title: "On-Site Studio", description: "Contextual banners, slide-ins, and trader portal promos.", icon: Sparkles },
      { viewId: "widget-studio", title: "Embeddable Widget Studio", description: "Live challenge pricing tables and verified payout tickers.", icon: Code2 },
      { viewId: "surveys", title: "Surveys & NPS", description: "Post-payout satisfaction polls and trader feedback loops.", icon: ClipboardList },
      { viewId: "asset-library", title: "Asset Library", description: "Brand logos, certificates, and campaign creative files.", icon: ImageIcon },
      { viewId: "link-tracking", title: "Link Tracking & UTM", description: "Governed short links and affiliate UTM parameter templates.", icon: Link },
    ],
  },
  {
    id: "ads",
    label: "Ads & Attribution",
    summary: "Control paid acquisition budgets, server-side conversion events, and channel ROI.",
    items: [
      { viewId: "marketing-ad-spend", title: "Ad Spend & ROAS", description: "Daily acquisition spend against challenge checkout revenue.", icon: DollarSign, badge: "ROI" },
      { viewId: "marketing-ad-accounts", title: "Ad Accounts", description: "Connected Meta, Google, X, and TikTok ad accounts.", icon: Briefcase },
      { viewId: "ad-budget-approvals", title: "Ad Budget Approvals", description: "Dual-control sign-off on paid campaign budget increases.", icon: CheckCircle2 },
      { viewId: "events-manager", title: "Events Manager", description: "Server-side CAPI & conversion pixel delivery telemetry.", icon: Activity },
      { viewId: "attribution-settings", title: "Attribution Settings", description: "Multi-touch lookback windows and first/last-click models.", icon: GitBranch },
      { viewId: "marketing-performance", title: "Marketing Performance", description: "Cross-channel CAC, LTV, and challenge repeat-buy ratios.", icon: BarChart3 },
    ],
  },
  {
    id: "deliverability",
    label: "Deliverability & Compliance",
    summary: "Protect sender reputation, authenticate domains, monitor send queues, and archive sends.",
    items: [
      { viewId: "deliverability", title: "Deliverability Dashboard", description: "Inbox placement, spam complaints, and IP warm-up health.", icon: HeartPulse, badge: "Health" },
      { viewId: "deliverability-incidents", title: "Deliverability Incidents", description: "Blocklist alerts, throttling spikes, and remediation steps.", icon: AlertTriangle },
      { viewId: "send-queue", title: "Send Queue & Gateway", description: "Live outbound queue, dead-letter replays, and kill switch.", icon: Send },
      { viewId: "bounce-queue", title: "Bounce & Complaint Queue", description: "Hard bounce suppression and ISP feedback loop triage.", icon: ShieldAlert },
      { viewId: "sending-domains", title: "Sending Domains & Auth", description: "SPF, DKIM, and DMARC DNS verification status.", icon: Globe },
      { viewId: "channel-providers", title: "Channel Providers", description: "Email, SMS, and WhatsApp gateway failover priorities.", icon: Server },
      { viewId: "whatsapp-templates", title: "WhatsApp Templates", description: "Meta-approved utility and marketing message templates.", icon: MessageSquare },
      { viewId: "marketing-integrations", title: "External Integrations Hub", description: "Unified 35-category BYOK marketplace, ESP, analytics & webhooks.", icon: Plug },
      { viewId: "compliance-workspace", title: "Compliance Workspace", description: "Regional financial-promotion disclosures and deadlines.", icon: ShieldCheck },
      { viewId: "message-archive", title: "Message Archive", description: "Immutable searchable archive of outbound marketing sends.", icon: Archive },
      { viewId: "marketing-audit-log", title: "Marketing Audit Log", description: "Operator changes to segments, budgets, and templates.", icon: ScrollText },
    ],
  },
];

export function MarketingHubPage() {
  const { tenant } = usePlatform();
  const { navigate } = useRouter();
  const [activeTab, setActiveTab] = useState<MarketingHubTab>("campaigns");
  const [search, setSearch] = useState("");

  const totalWorkspaces = useMemo(
    () => MARKETING_TABS.reduce((sum, tab) => sum + tab.items.length, 0),
    [],
  );

  const normalizedQuery = search.trim().toLowerCase();
  const currentTab = MARKETING_TABS.find((t) => t.id === activeTab) ?? MARKETING_TABS[0];

  const visibleItems = useMemo(() => {
    if (!normalizedQuery) return currentTab.items;
    return MARKETING_TABS.flatMap((tab) =>
      tab.items.filter(
        (item) =>
          item.title.toLowerCase().includes(normalizedQuery) ||
          item.description.toLowerCase().includes(normalizedQuery) ||
          item.viewId.toLowerCase().includes(normalizedQuery),
      ),
    );
  }, [currentTab, normalizedQuery]);

  return (
    <Page>
      <PageHeader
        title="Marketing Command Hub"
        description={`Unified 5-domain growth workspace for ${tenant.branding.name} — all ${totalWorkspaces} deep routes organized into clean operational tabs.`}
        icon={LayoutGrid}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => navigate("marketing")}>
              <BarChart3 className="me-1.5 h-3.5 w-3.5" />
              Overview Metrics
            </Button>
            <Button size="sm" onClick={() => navigate("campaign-new")}>
              <Plus className="me-1.5 h-3.5 w-3.5" />
              New Campaign
            </Button>
          </div>
        }
      />
      <PageContent className="space-y-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Growth Domains" value="5" icon={LayoutGrid} />
          <MetricCard label="Connected Tools" value={String(totalWorkspaces)} icon={Megaphone} />
          <MetricCard label="Active Tab Tools" value={String(currentTab.items.length)} icon={Layers} />
          <MetricCard label="Deep Routes Preserved" value="100%" icon={CheckCircle2} tone="positive" />
        </div>

        {/* Tab bar + instant cross-domain search */}
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Marketing Hub Domains">
              {MARKETING_TABS.map((tab) => {
                const selected = !normalizedQuery && activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => {
                      setSearch("");
                      setActiveTab(tab.id);
                    }}
                    className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      selected
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    {tab.label}
                    <span className="ms-1.5 font-mono text-[10px] opacity-80 tabular-nums">
                      ({tab.items.length})
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="relative w-full lg:w-64">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search all 43 marketing tools…"
                className="h-9 ps-8 text-xs"
                aria-label="Search marketing tools"
              />
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            {normalizedQuery
              ? `Showing ${visibleItems.length} matching workspace(s) across all marketing domains.`
              : currentTab.summary}
          </p>

          {visibleItems.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center text-xs text-muted-foreground">
              No marketing tools match &ldquo;{search}&rdquo;. Clear the filter to browse tabs.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.viewId}
                    type="button"
                    onClick={() => navigate(item.viewId)}
                    className="group flex flex-col justify-between rounded-xl border border-border bg-background p-4 text-start transition-all hover:border-primary/50 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="flex items-center gap-1.5">
                          {item.badge ? (
                            <Badge variant="secondary" className="text-[10px]">
                              {item.badge}
                            </Badge>
                          ) : null}
                          <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary" />
                        </div>
                      </div>
                      <p className="text-sm font-semibold text-foreground">{item.title}</p>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {item.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </PageContent>
    </Page>
  );
}
