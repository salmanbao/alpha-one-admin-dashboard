/**
 * Marketing Module — manifest, navigation, routes, widgets, settings.
 *
 * Spec phase 9: Marketing is an optional growth module covering campaigns,
 * spend, channel performance and ROI. Depends on Trading.
 */

import {
  Megaphone,
  LayoutGrid,
  LayoutList,
  Target,
  Workflow,
  Layers,
  HeartPulse,
  FileEdit,
  BarChart3,
  Mail,
  Crown,
  Plus,
  FlaskConical,
  CheckCircle2,
  Calendar,
  Code2,
  FileCode,
  Globe,
  SlidersHorizontal,
  Inbox,
  RefreshCw,
  ShieldCheck,
  FileText,
  FormInput,
  Sparkles,
  ClipboardList,
  Image as ImageIcon,
  Link,
  DollarSign,
  Briefcase,
  Activity,
  GitBranch,
  AlertTriangle,
  Send,
  ShieldAlert,
  Server,
  MessageSquare,
  Plug,
  Archive,
  ScrollText,
} from "lucide-react";
import type { FrontendModule, NavigationItem, RouteDefinition, WidgetDefinition } from "@/lib/platform/types";
import {
  MarketingOverviewWidget,
  CampaignPerformanceWidget,
  ChannelBreakdownWidget,
} from "./widgets/marketing-widgets";

const navigation: NavigationItem[] = [
  {
    id: "marketing",
    label: "Marketing",
    icon: Megaphone,
    order: 65,
    href: "marketing-hub",
    // R11 F3 — any-of union of every child's permission gates.
    permission: [
      "marketing.read",
      "marketing.configure",
      "settings.manage",
      "marketing.ads.manage",
      "marketing.locales.manage",
      "marketing.gateway.operate",
      "marketing.pages.manage",
      "marketing.forms.manage",
      "marketing.leads.operate",
      "marketing.onsite.manage",
      "marketing.assets.manage",
      "marketing.surveys.manage",
      "marketing.automation.manage",
      "marketing.segments.manage",
      "marketing.connect",
      "compliance.workspace.read",
      "compliance.archive.read",
      "marketing.links.manage",
    ],
    children: [
      // ───────── Overview & Campaigns ─────────
      { id: "marketing.hub", label: "Marketing Hub (5 Tabs)", href: "marketing-hub", icon: LayoutGrid, permission: "marketing.read", group: "Overview & Campaigns" },
      { id: "marketing.overview", label: "Overview", href: "marketing", icon: Target, permission: "marketing.read", group: "Overview & Campaigns" },
      { id: "marketing.dashboard", label: "Marketing Dashboard", href: "marketing-dashboard", icon: BarChart3, permission: "marketing.read", group: "Overview & Campaigns" },
      { id: "marketing.campaigns-hub", label: "Campaigns", href: "marketing-campaigns", icon: LayoutList, permission: "marketing.read", group: "Overview & Campaigns" },
      { id: "marketing.campaign-new", label: "Campaign Composer", href: "campaign-new", icon: Plus, permission: ["marketing.configure", "settings.manage"], group: "Overview & Campaigns" },
      { id: "marketing.email-campaigns", label: "Email Campaigns", href: "marketing-email-campaigns", icon: Mail, permission: "marketing.read", group: "Overview & Campaigns" },
      { id: "marketing.vip-campaigns", label: "VIP Campaigns & Coupons", href: "marketing-vip-campaigns", icon: Crown, permission: "marketing.read", group: "Overview & Campaigns" },
      { id: "marketing.campaign-ab", label: "A/B Test Builder", href: "campaign-ab", icon: FlaskConical, permission: ["marketing.configure", "settings.manage"], group: "Overview & Campaigns" },
      { id: "marketing.campaign-approvals", label: "Campaign Approvals", href: "campaign-approvals", icon: CheckCircle2, permission: ["marketing.configure", "settings.manage"], group: "Overview & Campaigns" },
      { id: "marketing.calendar", label: "Campaign Calendar", href: "marketing-calendar", icon: Calendar, permission: "marketing.read", group: "Overview & Campaigns" },
      { id: "marketing.templates", label: "Template Library", href: "marketing-templates", icon: FileCode, permission: "marketing.read", group: "Overview & Campaigns" },
      { id: "marketing.locales", label: "Campaign Localization", href: "locales-manager", icon: Globe, permission: ["marketing.locales.manage", "marketing.read"], group: "Overview & Campaigns" },
      { id: "marketing.social-proof-publisher", label: "Social Proof Publisher", href: "social-proof-publisher", icon: Megaphone, permission: "marketing.read", group: "Overview & Campaigns" },

      // ───────── Automation & Audiences ─────────
      { id: "marketing.automation-hub", label: "Automation Flows", href: "automation-flows", icon: Workflow, permission: ["marketing.automation.manage", "settings.manage"], group: "Automation & Audiences" },
      { id: "marketing.audiences-hub", label: "Segments", href: "segments", icon: Layers, permission: ["marketing.segments.manage", "settings.manage"], group: "Automation & Audiences" },
      { id: "marketing.audience-builder", label: "Segment Builder", href: "marketing-audience-builder", icon: SlidersHorizontal, permission: ["marketing.segments.manage", "settings.manage"], group: "Automation & Audiences" },
      { id: "marketing.lead-inbox", label: "Lead Inbox", href: "lead-inbox", icon: Inbox, permission: "marketing.leads.operate", group: "Automation & Audiences" },
      { id: "marketing.contact-sync", label: "Contact Sync", href: "contact-sync", icon: RefreshCw, permission: ["marketing.segments.manage", "settings.manage"], group: "Automation & Audiences" },
      { id: "marketing.consent-center", label: "Consent & Suppression", href: "consent-center", icon: ShieldCheck, permission: ["marketing.segments.manage", "settings.manage"], group: "Automation & Audiences" },
      { id: "marketing.consent-receipts", label: "Consent Receipts & DSR", href: "consent-receipts", icon: FileText, permission: ["marketing.configure", "settings.manage"], group: "Automation & Audiences" },

      // ───────── Pages, Forms & On-Site ─────────
      { id: "marketing.pages-forms-hub", label: "Landing Pages", href: "landing-pages", icon: FileEdit, permission: ["marketing.pages.manage", "marketing.configure", "settings.manage"], group: "Pages, Forms & On-Site" },
      { id: "marketing.forms", label: "Forms & Lead Capture", href: "forms", icon: FormInput, permission: ["marketing.forms.manage", "marketing.configure", "settings.manage"], group: "Pages, Forms & On-Site" },
      { id: "marketing.onsite", label: "On-Site Studio", href: "onsite-campaigns", icon: Sparkles, permission: ["marketing.onsite.manage", "marketing.configure", "settings.manage"], group: "Pages, Forms & On-Site" },
      { id: "marketing.widget-studio", label: "Embeddable Widget Studio", href: "widget-studio", icon: Code2, permission: ["marketing.onsite.manage", "marketing.configure", "settings.manage"], group: "Pages, Forms & On-Site" },
      { id: "marketing.surveys", label: "Surveys & NPS", href: "surveys", icon: ClipboardList, permission: ["marketing.surveys.manage", "marketing.configure", "settings.manage"], group: "Pages, Forms & On-Site" },
      { id: "marketing.assets", label: "Asset Library", href: "asset-library", icon: ImageIcon, permission: ["marketing.assets.manage", "marketing.configure", "settings.manage"], group: "Pages, Forms & On-Site" },
      { id: "marketing.link-tracking", label: "Link Tracking & UTM", href: "link-tracking", icon: Link, permission: ["marketing.links.manage", "marketing.configure", "settings.manage"], group: "Pages, Forms & On-Site" },

      // ───────── Ads & Attribution ─────────
      { id: "marketing.ad-spend", label: "Ad Spend", href: "marketing-ad-spend", icon: DollarSign, permission: "marketing.read", group: "Ads & Attribution" },
      { id: "marketing.ad-accounts", label: "Ad Accounts", href: "marketing-ad-accounts", icon: Briefcase, permission: ["marketing.ads.manage", "settings.manage"], group: "Ads & Attribution" },
      { id: "marketing.ad-budget-approvals", label: "Ad Budget Approvals", href: "ad-budget-approvals", icon: CheckCircle2, permission: ["marketing.ads.manage", "marketing.read"], group: "Ads & Attribution" },
      { id: "marketing.events-manager", label: "Events Manager", href: "events-manager", icon: Activity, permission: ["marketing.ads.manage", "settings.manage"], group: "Ads & Attribution" },
      { id: "marketing.attribution-settings", label: "Attribution Settings", href: "attribution-settings", icon: GitBranch, permission: ["marketing.ads.manage", "settings.manage"], group: "Ads & Attribution" },
      { id: "marketing.performance", label: "Marketing Performance", href: "marketing-performance", icon: BarChart3, permission: "marketing.read", group: "Ads & Attribution" },

      // ───────── Deliverability & Compliance ─────────
      { id: "marketing.deliverability-hub", label: "Deliverability", href: "deliverability", icon: HeartPulse, permission: ["marketing.read", "settings.manage"], group: "Deliverability & Compliance" },
      { id: "marketing.deliverability-incidents", label: "Deliverability Incidents", href: "deliverability-incidents", icon: AlertTriangle, permission: ["marketing.read", "marketing.configure", "settings.manage"], group: "Deliverability & Compliance" },
      { id: "marketing.send-queue", label: "Send Queue & Gateway", href: "send-queue", icon: Send, permission: "marketing.gateway.operate", group: "Deliverability & Compliance" },
      { id: "marketing.bounce-queue", label: "Bounce & Complaint Queue", href: "bounce-queue", icon: ShieldAlert, permission: ["marketing.configure", "settings.manage"], group: "Deliverability & Compliance" },
      { id: "marketing.sending-domains", label: "Sending Domains & Auth", href: "sending-domains", icon: Globe, permission: ["marketing.configure", "settings.manage"], group: "Deliverability & Compliance" },
      { id: "marketing.channel-providers", label: "Channel Providers", href: "channel-providers", icon: Server, permission: ["marketing.configure", "settings.manage"], group: "Deliverability & Compliance" },
      { id: "marketing.whatsapp-templates", label: "WhatsApp Templates", href: "whatsapp-templates", icon: MessageSquare, permission: ["marketing.configure", "settings.manage"], group: "Deliverability & Compliance" },
      { id: "marketing.integrations", label: "External Integrations Hub", href: "marketing-integrations", icon: Plug, permission: ["marketing.connect", "settings.manage"], group: "Deliverability & Compliance" },
      { id: "marketing.compliance-workspace", label: "Compliance Workspace", href: "compliance-workspace", icon: ShieldCheck, permission: "compliance.workspace.read", group: "Deliverability & Compliance" },
      { id: "marketing.message-archive", label: "Message Archive", href: "message-archive", icon: Archive, permission: ["compliance.archive.read", "marketing.configure", "settings.manage"], group: "Deliverability & Compliance" },
      { id: "marketing.audit-log", label: "Marketing Audit Log", href: "marketing-audit-log", icon: ScrollText, permission: "marketing.read", group: "Deliverability & Compliance" },
    ],
  },
];

const routes: RouteDefinition[] = [
  { path: "marketing-hub", viewId: "marketing-hub", label: "Marketing Command Hub", permission: "marketing.read", module: "marketing" },
  { path: "marketing", viewId: "marketing", label: "Marketing Overview", permission: "marketing.read", module: "marketing" },
  { path: "marketing-campaigns", viewId: "marketing-campaigns", label: "Campaigns", permission: "marketing.read", module: "marketing" },
  { path: "marketing-email-campaigns", viewId: "marketing-email-campaigns", label: "Email Campaigns", permission: "marketing.read", module: "marketing" },
  { path: "marketing-vip-campaigns", viewId: "marketing-vip-campaigns", label: "VIP Campaigns & Coupons", permission: "marketing.read", module: "marketing" },
  { path: "marketing-ad-spend", viewId: "marketing-ad-spend", label: "Ad Spend", permission: "marketing.read", module: "marketing" },
  // R3-05 — Ad Budget Approvals (queue readable via ads.manage or read; decisions gated in-page)
  { path: "ad-budget-approvals", viewId: "ad-budget-approvals", label: "Ad Budget Approvals", permission: ["marketing.ads.manage", "marketing.read"], module: "marketing" },
  // R3-03 — Campaign Localization Manager (mutation gate marketing.locales.manage)
  { path: "locales-manager", viewId: "locales-manager", label: "Campaign Localization", permission: ["marketing.locales.manage", "marketing.read"], module: "marketing" },
  // M5 — Ads & Attribution (spec §9)
  { path: "events-manager", viewId: "events-manager", label: "Events Manager", permission: ["marketing.ads.manage", "settings.manage"], module: "marketing" },
  { path: "attribution-settings", viewId: "attribution-settings", label: "Attribution Settings", permission: ["marketing.ads.manage", "settings.manage"], module: "marketing" },
  // Wave 2 (P1)
  { path: "deliverability", viewId: "deliverability", label: "Deliverability Dashboard", permission: ["marketing.read", "settings.manage"], module: "marketing" },
  { path: "bounce-queue", viewId: "bounce-queue", label: "Bounce & Complaint Queue", permission: ["marketing.configure", "settings.manage"], module: "marketing" },
  { path: "campaign-approvals", viewId: "campaign-approvals", label: "Campaign Approvals", permission: ["marketing.configure", "settings.manage"], module: "marketing" },
  { path: "campaign-ab", viewId: "campaign-ab", label: "A/B Test Builder & Results", permission: ["marketing.configure", "settings.manage"], module: "marketing" },
  { path: "campaign-report", viewId: "campaign-report", label: "Campaign Report / Postmortem", permission: "marketing.read", module: "marketing" },
  { path: "consent-receipts", viewId: "consent-receipts", label: "Consent Receipts & DSR", permission: ["marketing.configure", "settings.manage"], module: "marketing" },
  { path: "compliance-workspace", viewId: "compliance-workspace", label: "Compliance Workspace", permission: "compliance.workspace.read", module: "marketing" },
  { path: "marketing-audit-log", viewId: "marketing-audit-log", label: "Marketing Audit Log", permission: "marketing.read", module: "marketing" },
  // N1-N3 — Channel Infrastructure (Wave 1, P0)
  { path: "whatsapp-templates", viewId: "whatsapp-templates", label: "WhatsApp Template Manager", permission: ["marketing.configure", "settings.manage"], module: "marketing" },
  { path: "sending-domains", viewId: "sending-domains", label: "Sending Domains & Auth", permission: ["marketing.configure", "settings.manage"], module: "marketing" },
  // R4-01 — Send Queue & Gateway Health (marketing.gateway.operate)
  { path: "send-queue", viewId: "send-queue", label: "Send Queue & Gateway Health", permission: "marketing.gateway.operate", module: "marketing" },
  // R4-02 — Lead Inbox & Assignment (marketing.leads.operate)
  { path: "lead-inbox", viewId: "lead-inbox", label: "Lead Inbox & Assignment", permission: "marketing.leads.operate", module: "marketing" },
  // M4 — Campaign Studio & Automation Flows (spec §8)
  { path: "campaign-new", viewId: "campaign-new", label: "Campaign Composer", permission: ["marketing.configure", "settings.manage"], module: "marketing" },
  { path: "automation-flows", viewId: "automation-flows", label: "Automation Flows", permission: ["marketing.automation.manage", "settings.manage"], module: "marketing" },
  { path: "automation-flow-detail", viewId: "automation-flow-detail", label: "Flow Detail", permission: ["marketing.automation.manage", "marketing.read", "settings.manage"], module: "marketing" },
  { path: "marketing-calendar", viewId: "marketing-calendar", label: "Campaign Calendar", permission: "marketing.read", module: "marketing" },
  { path: "marketing-templates", viewId: "marketing-templates", label: "Template Library", permission: "marketing.read", module: "marketing" },
  // Integrations (M1 — Connector Registry)
  { path: "marketing-integrations", viewId: "marketing-integrations", label: "External Integrations Hub", permission: ["marketing.connect", "settings.manage"], module: "marketing" },
  { path: "connector-new", viewId: "connector-new", label: "Add Connector", permission: ["marketing.connect", "settings.manage"], module: "marketing" },
  { path: "marketing-performance", viewId: "marketing-performance", label: "Marketing Performance", permission: "marketing.read", module: "marketing" },
  // Audiences & Creative (M3 + M11)
  { path: "segments", viewId: "segments", label: "Segments", permission: ["marketing.segments.manage", "settings.manage"], module: "marketing" },
  { path: "marketing-audience-builder", viewId: "marketing-audience-builder", label: "Segment Builder", permission: ["marketing.segments.manage", "settings.manage"], module: "marketing" },
  { path: "consent-center", viewId: "consent-center", label: "Consent & Suppression", permission: ["marketing.segments.manage", "settings.manage"], module: "marketing" },
  { path: "contact-sync", viewId: "contact-sync", label: "Contact Sync", permission: ["marketing.segments.manage", "settings.manage"], module: "marketing" },
  { path: "marketing-ad-accounts", viewId: "marketing-ad-accounts", label: "Ad Accounts", permission: ["marketing.ads.manage", "settings.manage"], module: "marketing" },
  // R2-03,04,08,09
  { path: "onsite-campaigns", viewId: "onsite-campaigns", label: "On-Site Studio", permission: ["marketing.onsite.manage", "marketing.configure", "settings.manage"], module: "marketing" },
  { path: "onsite-designer", viewId: "onsite-designer", label: "On-Site Designer", permission: ["marketing.onsite.manage", "marketing.configure", "settings.manage"], module: "marketing" },
  { path: "asset-library", viewId: "asset-library", label: "Asset Library", permission: ["marketing.assets.manage", "marketing.configure", "settings.manage"], module: "marketing" },
  { path: "message-archive", viewId: "message-archive", label: "Message Archive", permission: ["compliance.archive.read", "marketing.configure", "settings.manage"], module: "marketing" },
  { path: "deliverability-incidents", viewId: "deliverability-incidents", label: "Deliverability Incidents", permission: ["marketing.read", "marketing.configure", "settings.manage"], module: "marketing" },
  // R2-05, R2-06
  { path: "surveys", viewId: "surveys", label: "Surveys & NPS", permission: ["marketing.surveys.manage", "marketing.configure", "settings.manage"], module: "marketing" },
  { path: "survey-builder", viewId: "survey-builder", label: "Survey Builder & Responses", permission: ["marketing.surveys.manage", "marketing.configure", "settings.manage"], module: "marketing" },
  { path: "link-tracking", viewId: "link-tracking", label: "Link Tracking & UTM Manager", permission: ["marketing.links.manage", "marketing.configure", "settings.manage"], module: "marketing" },
  { path: "channel-providers", viewId: "channel-providers", label: "Channel Providers & Senders", permission: ["marketing.configure", "settings.manage"], module: "marketing" },
  { path: "landing-pages", viewId: "landing-pages", label: "Landing Pages", permission: ["marketing.pages.manage", "marketing.configure", "settings.manage"], module: "marketing" },
  { path: "landing-page-editor", viewId: "landing-page-editor", label: "Landing Page Editor", permission: ["marketing.pages.manage", "marketing.configure", "settings.manage"], module: "marketing" },
  { path: "forms", viewId: "forms", label: "Forms & Lead Capture", permission: ["marketing.forms.manage", "marketing.configure", "settings.manage"], module: "marketing" },
  { path: "form-editor", viewId: "form-editor", label: "Form Editor", permission: ["marketing.forms.manage", "marketing.configure", "settings.manage"], module: "marketing" },
  { path: "marketing-dashboard", viewId: "marketing-dashboard", label: "Marketing Dashboard", permission: "marketing.read", module: "marketing" },
  { path: "connector-custom-new", viewId: "connector-custom-new", label: "Custom Connector Builder", permission: ["marketing.connect", "settings.manage"], module: "marketing" },
  { path: "social-proof-publisher", viewId: "social-proof-publisher", label: "Verified Payout Proof & Social Publisher", permission: "marketing.read", module: "marketing" },
  { path: "widget-studio", viewId: "widget-studio", label: "Embeddable Widget Studio", permission: ["marketing.onsite.manage", "marketing.configure", "settings.manage"], module: "marketing" },
];

const widgets: WidgetDefinition[] = [
  { id: "marketing-overview", title: "Marketing Overview", module: "marketing", category: "metric", component: MarketingOverviewWidget, permission: "marketing.read", defaultSize: { w: 12, h: 1 } },
  { id: "campaign-performance", title: "Campaign Performance", module: "marketing", category: "chart", component: CampaignPerformanceWidget, permission: "marketing.read", defaultSize: { w: 6, h: 2 } },
  { id: "channel-breakdown", title: "Channel Breakdown", module: "marketing", category: "chart", component: ChannelBreakdownWidget, permission: "marketing.read", defaultSize: { w: 6, h: 2 } },
];

export const marketingModule: FrontendModule = {
  manifest: {
    id: "marketing",
    name: "Marketing",
    version: "1.0.0",
    description: "Campaigns, spend, channel performance and ROI tracking.",
    dependencies: ["trading"],
    capabilities: ["marketing.campaigns", "marketing.channels", "marketing.attribution"],
    category: "growth",
    optional: true,
    supportedApplications: ["prop-admin"],
    permissions: [
      { id: "marketing.read", label: "View marketing" },
      { id: "marketing.configure", label: "Configure campaigns" },
      { id: "marketing.connect", label: "Manage integrations", description: "Connect, configure and disconnect third-party platforms (falls back to settings.manage)." },
      { id: "marketing.segments.manage", label: "Manage segments & consent", description: "Build segments and manage consent and suppression (M3; falls back to marketing.configure)." },
      { id: "marketing.automation.manage", label: "Manage automation", description: "Author, publish and operate campaigns and flows (M4; falls back to marketing.configure)." },
      { id: "marketing.ads.manage", label: "Manage ad connections", description: "Connect ad accounts and manage conversion events (M5; falls back to marketing.configure)." },
      { id: "marketing.pages.manage", label: "Manage landing pages", description: "Build and publish landing pages (R2-01)." },
      { id: "marketing.forms.manage", label: "Manage forms & lead capture", description: "Build forms and capture leads (R2-02)." },
      { id: "marketing.onsite.manage", label: "Manage on-site campaigns", description: "Popups/banners/slabs (R2-03)." },
      { id: "marketing.assets.manage", label: "Manage brand assets", description: "Asset library and brand kit (R2-04)." },
      { id: "compliance.archive.read", label: "Read message archive", description: "Search sent marketing messages (R2-08)." },
      { id: "marketing.surveys.manage", label: "Manage surveys", description: "Survey lifecycle, builder and responses (R2-05)." },
      { id: "marketing.links.manage", label: "Manage tracking links", description: "Governed UTM/short links (R2-06)." },
      { id: "marketing.locales.manage", label: "Manage locale variants", description: "Locale variants and translation workflow (R3-03)." },
      { id: "marketing.budget.approve", label: "Approve ad budget changes", description: "Four-eyes approval of budget raises above the auto-approval threshold (R3-05)." },
      { id: "compliance.archive.export", label: "Export message archive", description: "Export messages for regulators (R2-08)." },
      { id: "compliance.archive.purge", label: "Purge message archive", description: "Run the retention purge job; legal hold is enforced by the job (R2-08)." },
      { id: "compliance.workspace.read", label: "Read compliance workspace", description: "Compliance workspace & calendar deadlines overview (R4-03)." },
      { id: "marketing.gateway.operate", label: "Gateway operations", description: "Send queue, gateway health, dead-letter replay, kill-switch (R4-01)." },
      { id: "marketing.leads.operate", label: "Manage leads", description: "Lead triage, assignment, conversion (R4-02)." },
    ],
    icon: Target,
    accentColor: "#b45309",
  },
  navigation,
  routes,
  widgets,
  settings: [
    { id: "marketing-settings", label: "Marketing", module: "marketing", viewId: "settings-marketing", icon: Megaphone, order: 80 },
  ],
};
