"use client";

/**
 * Settings Page — modular settings with a landing grid + tabbed editor.
 *
 * Spec section 43. The landing grid is the "front door" to Settings —
 * a searchable, categorized grid of all 20 settings sections (Branding,
 * Security, Communications, Certificates, System). Below the grid is a
 * collapsible "Quick edit" panel containing the 7-tab editor (General,
 * Branding, Terminology, Modules, Roles, Integrations, Notifications).
 *
 * Tabs are still preserved so the existing demo flows (Modules toggle,
 * Branding presets, Terminology editor) keep working — they are now
 * behind the "Quick edit" disclosure instead of being the primary view.
 *
 * Sidebar children that point to one of the Quick-edit tabs use a
 * deep-linking href like `settings?tab=modules` — parsed by the sidebar
 * into `navigate("settings", { tab: "modules" })`. Clicking "Modules" in
 * the sidebar opens the Quick-edit panel with the Modules tab preselected.
 */

import { usePlatform } from "@/lib/platform/platform-context";
import {
  getConnectors,
  syncDelegatedConnectorsForTenant,
  useConnectorVersion,
} from "@/modules/integrations/connector-store";
import { resolveTermsInString } from "@/lib/platform/terminology";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { FirmModelSummaryBar } from "@/components/platform/firm-model-summary-bar";
import { EmptyState } from "@/components/platform/guards";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@pfaas/ui";
import { recordAudit } from "@/lib/audit";
import { toast } from "@/hooks/use-toast";
import { moduleRegistry } from "@/lib/platform/module-registry";
import { getBridgeServers, addBridgeServerRecord } from "@/modules/trading/pages/bridge-infrastructure-pages";
import { roles as allRoles, tenants, getTenant } from "@/lib/platform/mock-data";
import {
  Settings as SettingsIcon,
  Palette,
  Users,
  Package,
  Bell,
  Type,
  Check,
  RefreshCw,
  Plug,
  Zap,
  CreditCard,
  ShieldCheck,
  Brain,
  Mail,
  Database,
  CandlestickChart,
  Target,
  Wallet,
  FileCheck,
  Archive,
  Globe,
  Image as ImageIcon,
  UsersRound,
  KeyRound,
  Wrench,
  Share2,
  Fingerprint,
  Award,
  ChevronRight,
  Search,
  Pencil,
  Server,
  Shield,
  Webhook,
  HeartPulse,
  Scale,
  Megaphone,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { TenantBranding } from "@/lib/platform/types";

interface SettingsCardSpec {
  id: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  viewId: string;
  category: "Branding" | "Security" | "Communications" | "Certificates" | "System";
}

const SETTINGS_CARDS: SettingsCardSpec[] = [
  // Branding
  { id: "branding", title: "Branding Presets", description: "Color presets, primary/accent colors, border radius, live preview.", icon: Palette, viewId: "settings", category: "Branding" },
  { id: "terminology", title: "Terminology", description: "White-label business terms (challenge, trader, payout, account).", icon: Type, viewId: "settings", category: "Branding" },
  { id: "banners", title: "Banner Management", description: "Site-wide promotional banners with scheduling and targeting.", icon: ImageIcon, viewId: "banner-management", category: "Branding" },
  { id: "mkt-integrations", title: "External Integrations Hub", description: "Unified 35-category BYOK marketplace, email, payments, KYC, bridges & webhooks.", icon: Plug, viewId: "marketing-integrations", category: "Branding" },
  { id: "social-media", title: "Social Media Links", description: "Configure footer social links and sharing channels.", icon: Share2, viewId: "social-media-links", category: "Branding" },

  // Security
  { id: "team-roles", title: "Team & Role Access", description: "Create sub-admin/super-admin roles with granular Read & Write module permissions.", icon: Users, viewId: "team-roles", category: "Security" },
  { id: "operator-security", title: "Operator Security", description: "Password policy, session TTLs, 2FA, IP allowlists, dual-approval thresholds & SSO.", icon: Shield, viewId: "operator-security", category: "Security" },
  { id: "users", title: "User Management", description: "Tenant users, group membership, role assignments, status.", icon: UsersRound, viewId: "user-management", category: "Security" },
  { id: "tokens", title: "API Tokens", description: "Long-lived API tokens with scoped permissions and rotation.", icon: KeyRound, viewId: "token-management", category: "Security" },
  { id: "device-activities", title: "Device Activities", description: "Login device fingerprinting, IP history, session audit.", icon: Fingerprint, viewId: "device-activities", category: "Security" },
  { id: "kyc-providers", title: "KYC Providers", description: "Identity verification providers — Sumsub, Onfido, Persona.", icon: ShieldCheck, viewId: "kyc-providers", category: "Security" },

  // Communications
  { id: "announcements", title: "Announcements", description: "Broadcast scheduled notices, maintenance windows, and trader alerts.", icon: Megaphone, viewId: "announcements", category: "Communications" },
  { id: "email-templates", title: "Email Templates", description: "Transactional and marketing email templates with variables.", icon: Mail, viewId: "email-templates", category: "Communications" },
  { id: "notifications-mgmt", title: "Notifications Management", description: "Configure notification types, channels, and triggers.", icon: Bell, viewId: "notifications-management", category: "Communications" },

  // Certificates
  { id: "certificates", title: "Certificate Management", description: "Manage issued certificate templates and the issuer identity.", icon: Award, viewId: "certificate-management", category: "Certificates" },
  { id: "cert-designer", title: "Certificate Designer", description: "Visual designer for certificate layouts, fonts, and colors.", icon: Palette, viewId: "certificate-template-designer", category: "Certificates" },
  { id: "font-upload", title: "Font Upload", description: "Upload custom fonts for certificate rendering.", icon: Type, viewId: "certificate-font-upload", category: "Certificates" },
  { id: "cert-issued", title: "Issued Certificates", description: "Search and revoke issued certificates per trader.", icon: Award, viewId: "certificates-issued", category: "Certificates" },

  // System
  { id: "general", title: "General", description: "Tenant name, tagline, currency, timezone, plan summary.", icon: SettingsIcon, viewId: "settings", category: "System" },
  { id: "modules", title: "Modules", description: "Toggle tenant entitlements — sidebar and dashboard recompose live.", icon: Package, viewId: "settings", category: "System" },
  { id: "roles", title: "Roles & Permissions", description: "Permission-driven role definitions for RBAC visibility.", icon: Users, viewId: "settings", category: "System" },
  { id: "notifications", title: "Notifications Matrix", description: "Per-module, per-channel notification preferences and quiet hours.", icon: Bell, viewId: "settings", category: "System" },
  { id: "webhooks", title: "Webhooks & Events", description: "Event subscriptions, HMAC signing secrets, delivery logs, and replay.", icon: Webhook, viewId: "webhooks", category: "System" },
  { id: "system-health", title: "System Health", description: "Live status of trading bridges, gateways, KYC providers, and job queues.", icon: HeartPulse, viewId: "system-health", category: "System" },
  { id: "terms-policies", title: "Terms & Policies", description: "Versioned legal agreements, force re-acceptance, and acceptance ledger.", icon: Scale, viewId: "terms-policies", category: "System" },
  { id: "checkout-payment-methods", title: "Checkout Payment Methods", description: "Enable or disable platform-provisioned checkout payment methods for traders.", icon: CreditCard, viewId: "checkout-providers", category: "System" },
  { id: "utilities", title: "Utilities", description: "Bulk data export, cache management, and system diagnostics.", icon: Wrench, viewId: "utilities", category: "System" },
];

const CATEGORY_ORDER: SettingsCardSpec["category"][] = [
  "Branding",
  "Security",
  "Communications",
  "Certificates",
  "System",
];

export function SettingsPage() {
  const { router, navigate, tenant, runtime } = usePlatform();
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | SettingsCardSpec["category"]>("all");
  const [showQuickEdit, setShowQuickEdit] = useState<boolean>(
    Boolean(router.params.tab),
  );

  // Quick edit's active tab — initialized from the URL `?tab=` param and
  // kept in sync when the user navigates to another `settings?tab=...` link
  // from the sidebar while SettingsPage stays mounted.
  const urlTab = typeof router.params.tab === "string" ? router.params.tab : undefined;
  const [activeTab, setActiveTab] = useState<string>(urlTab || "general");

  useEffect(() => {
    if (urlTab) {
      setActiveTab(urlTab);
      setShowQuickEdit(true);
    }
  }, [urlTab]);

  const openQuickEdit = (tab: string) => {
    setActiveTab(tab);
    setShowQuickEdit(true);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SETTINGS_CARDS.filter((c) => {
      if (categoryFilter !== "all" && c.category !== categoryFilter) return false;
      if (!q) return true;
      return `${c.title} ${c.description} ${c.category}`.toLowerCase().includes(q);
    });
  }, [query, categoryFilter]);

  const grouped = useMemo(() => {
    const map = new Map<SettingsCardSpec["category"], SettingsCardSpec[]>();
    for (const cat of CATEGORY_ORDER) map.set(cat, []);
    for (const c of filtered) map.get(c.category)!.push(c);
    return map;
  }, [filtered]);

  const totalSections = SETTINGS_CARDS.length;
  const activeModules = tenant.enabledModules.length;
  const recentlyModified = new Date(tenant.createdAt).toLocaleDateString(
    "en-US",
    { year: "numeric", month: "short", day: "numeric" },
  );

  return (
    <Page>
      <PageHeader
        title="Settings"
        description="Configure branding, security, communications, and system."
        icon={SettingsIcon}
        actions={
          <Button
            variant={showQuickEdit ? "default" : "outline"}
            size="sm"
            className="gap-1.5"
            onClick={() => setShowQuickEdit((s) => !s)}
          >
            <Pencil className="h-3.5 w-3.5" />
            {showQuickEdit ? "Hide quick edit" : "Quick edit"}
          </Button>
        }
      />

      <PageContent>
        <FirmModelSummaryBar tenantId={tenant.id} initialFirmType={tenant.firmType} />
        {/* KPI row — §9 KPI rules (value + meaning, not bare metrics) */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <button
            type="button"
            onClick={() => {
              setCategoryFilter("all");
              setQuery("");
            }}
            className="block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MetricCard
              label="Settings Sections"
              value={totalSections}
              deltaLabel="across 5 categories"
              icon={SettingsIcon}
            />
          </button>
          <MetricCard
            label="Tenant Age"
            value={recentlyModified}
            deltaLabel="since tenant created"
            icon={RefreshCw}
          />
          <button
            type="button"
            onClick={() => openQuickEdit("modules")}
            className="block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MetricCard
              label="Active Modules"
              value={activeModules}
              deltaLabel={`${runtime.enabledFeatures.length} feature flags · click to edit`}
              icon={Package}
              tone="positive"
            />
          </button>
          <button
            type="button"
            onClick={() => openQuickEdit("general")}
            className="block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MetricCard
              label="Firm Status"
              value={tenant.status.charAt(0).toUpperCase() + tenant.status.slice(1)}
              deltaLabel={`${tenant.plan} plan`}
              icon={ShieldCheck}
              tone={
                tenant.status === "active"
                  ? "positive"
                  : tenant.status === "trial"
                    ? "warning"
                    : "default"
              }
            />
          </button>
        </div>

        {/* Quick edit (collapsible inline editor — displayed above the grid so opening it is immediately visible) */}
        {showQuickEdit ? (
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-sm font-semibold">Quick edit</span>
                  <p className="text-xs text-muted-foreground">
                    Inline editors for the most frequently changed firm settings. Every card below opens its dedicated full-page editor.
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="whitespace-nowrap"
                  onClick={() => setShowQuickEdit(false)}
                  aria-label="Hide quick edit"
                >
                  Close editor
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <Tabs
                value={activeTab}
                onValueChange={setActiveTab}
                className="w-full"
              >
                <TabsList className="flex flex-wrap justify-start">
                  <TabsTrigger value="general" className="gap-1">
                    <SettingsIcon className="h-3 w-3" /> General
                  </TabsTrigger>
                  <TabsTrigger value="branding" className="gap-1">
                    <Palette className="h-3 w-3" /> Branding
                  </TabsTrigger>
                  <TabsTrigger value="terminology" className="gap-1">
                    <Type className="h-3 w-3" /> Terminology
                  </TabsTrigger>
                  <TabsTrigger value="diagnostics" className="gap-1">
                    <Search className="h-3 w-3" /> Diagnostics
                  </TabsTrigger>
                  <TabsTrigger value="modules" className="gap-1">
                    <Package className="h-3 w-3" /> Modules
                  </TabsTrigger>
                  <TabsTrigger value="roles" className="gap-1">
                    <Users className="h-3 w-3" /> Roles
                  </TabsTrigger>
                  <TabsTrigger value="integrations" className="gap-1">
                    <Plug className="h-3 w-3" /> Integrations
                  </TabsTrigger>
                  <TabsTrigger value="servers" className="gap-1">
                    <Server className="h-3 w-3" /> Trading Servers
                  </TabsTrigger>
                  <TabsTrigger value="notifications" className="gap-1">
                    <Bell className="h-3 w-3" /> Notifications
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="general">
                  <GeneralTab />
                </TabsContent>
                <TabsContent value="branding">
                  <BrandingTab />
                </TabsContent>
                <TabsContent value="terminology">
                  <TerminologyTab />
                </TabsContent>
                <TabsContent value="modules">
                  <ModulesTab />
                </TabsContent>
                <TabsContent value="roles">
                  <RolesTab />
                </TabsContent>
                <TabsContent value="integrations">
                  <IntegrationsTab />
                </TabsContent>
                <TabsContent value="servers">
                  <TradingServersTab />
                </TabsContent>
                <TabsContent value="notifications">
                  <NotificationsTab />
                </TabsContent>
                <TabsContent value="diagnostics">
                  <DiagnosticsTab />
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        ) : null}

        {/* Search + category filter bar */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter settings by category">
            <Button
              size="sm"
              variant={categoryFilter === "all" ? "default" : "outline"}
              className="h-7 whitespace-nowrap px-2.5 text-xs tabular-nums"
              onClick={() => setCategoryFilter("all")}
            >
              All ({SETTINGS_CARDS.length})
            </Button>
            {CATEGORY_ORDER.map((cat) => (
              <Button
                key={cat}
                size="sm"
                variant={categoryFilter === cat ? "default" : "outline"}
                className="h-7 whitespace-nowrap px-2.5 text-xs"
                onClick={() => setCategoryFilter(cat)}
              >
                {cat}
              </Button>
            ))}
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search settings sections…"
              className="h-8 ps-9 text-xs"
              aria-label="Search settings sections"
            />
          </div>
        </div>

        {/* Landing grid — grouped by category */}
        {filtered.length === 0 ? (
          <EmptyState
            title="No settings match"
            description={`No settings sections match "${query}". Try a different term.`}
            icon={Search}
            hint="Settings are grouped under Branding, Security, Communications, Certificates, and System."
          />
        ) : (
          <div className="space-y-6">
            {CATEGORY_ORDER.map((cat) => {
              const items = grouped.get(cat) ?? [];
              if (items.length === 0) return null;
              return (
                <section key={cat} aria-label={`${cat} settings`}>
                  <div className="mb-3 flex items-baseline gap-2">
                    <h2 className="text-sm font-semibold tracking-tight text-foreground">
                      {cat}
                    </h2>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      · {items.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {items.map((card) => {
                      const Icon = card.icon;
                      const isQuickEdit = card.viewId === "settings";
                      return (
                        <button
                          key={card.id}
                          type="button"
                          onClick={() =>
                            isQuickEdit
                              ? openQuickEdit(card.id)
                              : navigate(card.viewId)
                          }
                          className="group flex h-full flex-col gap-2 rounded-lg border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-accent/40"
                          aria-label={`Open ${card.title}`}
                        >
                          <div className="flex items-start justify-between">
                            <div className="rounded-md border bg-muted p-1.5">
                              <Icon className="h-4 w-4 text-foreground" />
                            </div>
                            <ChevronRight className="h-4 w-4 text-muted-foreground opacity-50 transition-all group-hover:translate-x-0.5 group-hover:opacity-100" />
                          </div>
                          <div className="flex-1">
                            <p className="text-sm font-medium text-foreground">
                              {card.title}
                            </p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {resolveTermsInString(card.description, tenant)}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </PageContent>
    </Page>
  );
}

function GeneralTab() {
  const { tenant, setTenant, runtime } = usePlatform();
  const [name, setName] = useState(tenant.branding.name);
  const [tagline, setTagline] = useState(tenant.branding.tagline ?? "");
  const [currency, setCurrency] = useState(tenant.currency);
  const [timezone, setTimezone] = useState(tenant.timezone);

  const save = () => {
    setTenant({
      ...tenant,
      name,
      branding: { ...tenant.branding, name, tagline },
      currency,
      timezone,
    });
    recordAudit({
      action: "Updated general tenant settings",
      entity: "settings",
      entityId: tenant.id,
      summary: `Updated general settings (name: ${name}, currency: ${currency}, timezone: ${timezone}).`,
      module: "settings",
    });
    toast({ title: "Settings saved", description: "General settings updated." });
  };

  return (
    <Card>
      <CardHeader><span className="text-sm font-medium">General</span></CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="name">Tenant name</Label>
            <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tagline">Tagline</Label>
            <Input id="tagline" value={tagline} onChange={(e) => setTagline(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="currency">Currency</Label>
            <select id="currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm">
              <option value="USD">USD</option>
              <option value="GBP">GBP</option>
              <option value="EUR">EUR</option>
              <option value="AED">AED</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="timezone">Timezone</Label>
            <Input id="timezone" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
          </div>
        </div>
        <div className="flex gap-2">
          <Button size="sm" onClick={save}><Check className="me-1 h-4 w-4" /> Save changes</Button>
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              const { exportAllAsZip } = await import("@/lib/platform/bulk-export");
              exportAllAsZip(runtime);
            }}
            className="gap-1.5"
          >
            <Archive className="me-1 h-4 w-4" /> Export all data (ZIP)
          </Button>
        </div>
        <Separator />
        <div className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
          <div><p className="text-xs text-muted-foreground">Plan</p><p className="font-medium">{tenant.plan}</p></div>
          <div><p className="text-xs text-muted-foreground">Status</p><p className="font-medium">{tenant.status}</p></div>
          <div><p className="text-xs text-muted-foreground">Modules</p><p className="font-medium">{tenant.enabledModules.length}</p></div>
          <div><p className="text-xs text-muted-foreground">Features</p><p className="font-medium">{tenant.enabledFeatures.length}</p></div>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Trading Servers — PRD §4.17 SETTINGS endpoints:
 *   GET  /settings/trading-servers        list servers
 *   POST /settings/trading-servers        add server
 *   POST /settings/trading-servers/:id/test  test connection
 * Mock-only: results are simulated locally.
 */
interface TradingServer {
  id: string;
  name: string;
  host: string;
  platform: "MT5" | "MT4" | "cTrader" | "DXTrade" | "TradeLocker" | "Match-Trader";
  region: string;
  status: "Online" | "Degraded" | "Offline";
  latencyMs: number;
  accounts: number;
}

const INITIAL_SERVERS: TradingServer[] = [
  { id: "srv_ld4", name: "LD4 London Edge", host: "mt5-ld4.terradesk.io:443", platform: "MT5", region: "eu-west-2 · London", status: "Online", latencyMs: 14, accounts: 1842 },
  { id: "srv_ny4", name: "NY4 New York", host: "mt5-ny4.terradesk.io:443", platform: "MT5", region: "us-east-1 · Secaucus", status: "Online", latencyMs: 22, accounts: 1276 },
  { id: "srv_ty3", name: "TY3 Tokyo", host: "mt5-ty3.terradesk.io:443", platform: "MT4", region: "ap-northeast-1 · Tokyo", status: "Degraded", latencyMs: 148, accounts: 613 },
  { id: "srv_dxb", name: "DXB Dubai", host: "ct-dxb.terradesk.io:443", platform: "cTrader", region: "me-central-1 · Dubai", status: "Offline", latencyMs: 0, accounts: 204 },
];

function mapBridgeToTradingServers(): TradingServer[] {
  return getBridgeServers().map((b) => ({
    id: b.id,
    name: b.name,
    host: b.endpoint,
    platform: b.platform,
    region: b.region,
    status: b.status === "online" ? "Online" : b.status === "degraded" ? "Degraded" : "Offline",
    latencyMs: b.latencyMs,
    accounts: b.accounts,
  }));
}

function TradingServersTab() {
  const [servers, setServers] = useState<TradingServer[]>(() => {
    const bridge = mapBridgeToTradingServers();
    return bridge.length > 0 ? bridge : INITIAL_SERVERS;
  });
  const [name, setName] = useState("");
  const [host, setHost] = useState("");
  const [platform, setPlatform] = useState<TradingServer["platform"]>("MT5");
  const [region, setRegion] = useState("");
  const [testing, setTesting] = useState<string | null>(null);

  const addServer = () => {
    if (!name.trim() || !host.trim()) {
      toast({
        title: "Server not added",
        description: "Name and host:port are required (POST /settings/trading-servers).",
        variant: "destructive",
      });
      return;
    }
    const id = `srv_${Date.now().toString(36)}`;
    addBridgeServerRecord({
      id,
      name: name.trim(),
      platform,
      region: region.trim() || "Unassigned region",
      endpoint: host.trim(),
      status: "online",
      latencyMs: 18,
      accounts: 0,
      maxAccounts: 500,
      routingMode: "Hybrid Threshold",
      spreadMarkupPips: 0.2,
      lpProvider: "LMAX Digital",
    });
    setServers(mapBridgeToTradingServers());
    recordAudit({
      action: "Added trading server",
      entity: "trading-server",
      entityId: id,
      summary: `Added ${platform} trading server ${name.trim()} (${host.trim()}).`,
      module: "settings",
    });
    setName("");
    setHost("");
    setRegion("");
    toast({ title: "Trading server added", description: `${name.trim()} (${host.trim()}) persisted to bridge infrastructure.` });
  };

  const testConnection = (srv: TradingServer) => {
    setTesting(srv.id);
    window.setTimeout(() => {
      setTesting(null);
      if (srv.status === "Offline") {
        toast({ title: "Connection failed", description: `${srv.name} — handshake timeout on ${srv.host}.`, variant: "destructive" });
      } else {
        toast({ title: "Connection healthy", description: `${srv.name} responded in ${srv.latencyMs} ms (POST /settings/trading-servers/${srv.id}/test).` });
      }
    }, 600);
  };

  const statusBadge = (status: TradingServer["status"]) =>
    status === "Online"
      ? "bg-emerald-100 text-emerald-800"
      : status === "Degraded"
        ? "bg-amber-100 text-amber-800"
        : "bg-red-100 text-red-800";

  return (
    <Card>
      <CardHeader><span className="text-sm font-medium">Trading Servers</span></CardHeader>
      <CardContent className="space-y-4">
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-start text-xs text-muted-foreground">
                <th className="px-3 py-2 font-medium">Server</th>
                <th className="px-3 py-2 font-medium">Host</th>
                <th className="px-3 py-2 font-medium">Platform</th>
                <th className="px-3 py-2 font-medium">Region</th>
                <th className="px-3 py-2 font-medium">Latency</th>
                <th className="px-3 py-2 font-medium">Accounts</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium text-end">Actions</th>
              </tr>
            </thead>
            <tbody>
              {servers.map((srv) => (
                <tr key={srv.id} className="border-b last:border-0">
                  <td className="px-3 py-2 font-medium">{srv.name}</td>
                  <td className="px-3 py-2 font-mono text-xs">{srv.host}</td>
                  <td className="px-3 py-2">{srv.platform}</td>
                  <td className="px-3 py-2 text-muted-foreground">{srv.region}</td>
                  <td className="px-3 py-2 font-mono text-xs">{srv.status === "Offline" ? "—" : `${srv.latencyMs} ms`}</td>
                  <td className="px-3 py-2">{srv.accounts.toLocaleString()}</td>
                  <td className="px-3 py-2">
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${statusBadge(srv.status)}`}>{srv.status}</span>
                  </td>
                  <td className="px-3 py-2 text-end">
                    <Button size="sm" variant="outline" disabled={testing === srv.id} onClick={() => testConnection(srv)}>
                      <RefreshCw className={`me-1 h-3 w-3 ${testing === srv.id ? "animate-spin" : ""}`} />
                      {testing === srv.id ? "Testing…" : "Test connection"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Separator />
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="srv-name">Server name</Label>
            <Input id="srv-name" placeholder="LD5 London Edge" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="srv-host">Host &amp; port</Label>
            <Input id="srv-host" placeholder="mt5-ld5.terradesk.io:443" value={host} onChange={(e) => setHost(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="srv-platform">Platform</Label>
            <select id="srv-platform" value={platform} onChange={(e) => setPlatform(e.target.value as TradingServer["platform"])} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm">
              <option value="MT5">MT5</option>
              <option value="MT4">MT4</option>
              <option value="cTrader">cTrader</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="srv-region">Region</Label>
            <Input id="srv-region" placeholder="eu-west-2 · London" value={region} onChange={(e) => setRegion(e.target.value)} />
          </div>
        </div>
        <Button size="sm" onClick={addServer}><Check className="me-1 h-4 w-4" /> Add trading server</Button>
      </CardContent>
    </Card>
  );
}

function BrandingTab() {
  const { tenant, setTenant } = usePlatform();
  const [branding, setBranding] = useState<TenantBranding>(tenant.branding);
  const presets = [
    { name: "Forest", primary: "#4a7c59", accent: "#705c30", surface: "#f5efe6" },
    { name: "Sage", primary: "#5a7c4a", accent: "#8a6d30", surface: "#f5efe6" },
    { name: "Deep Green", primary: "#4a6c59", accent: "#705c30", surface: "#f5efe6" },
    { name: "Golden Brown", primary: "#705c30", accent: "#4a7c59", surface: "#f5efe6" },
    { name: "Warm Taupe", primary: "#8a7560", accent: "#4a7c59", surface: "#f5efe6" },
    { name: "Slate Green", primary: "#5a7060", accent: "#705c30", surface: "#f5efe6" },
  ];

  const save = () => {
    setTenant({ ...tenant, branding });
    recordAudit({
      action: "Updated tenant branding",
      entity: "settings",
      entityId: tenant.id,
      summary: `Applied branding theme (primary: ${branding.primaryColor}, accent: ${branding.accentColor}, radius: ${branding.radius}${branding.logoUrl ? ", custom logo" : ""}).`,
      module: "settings",
    });
    toast({ title: "Branding applied", description: "Theme updated instantly — no rebuild required." });
  };

  const handleLogoFile = (file: File) => {
    if (file.size > 2 * 1024 * 1024) {
      toast({
        title: "Logo too large",
        description: "Please upload a PNG or SVG file under 2 MB.",
        variant: "destructive",
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setBranding((prev) => ({ ...prev, logoUrl: reader.result as string }));
        toast({
          title: "Logo loaded into preview",
          description: `${file.name} loaded — click Apply branding to persist to the tenant theme.`,
        });
      }
    };
    reader.onerror = () => {
      toast({
        title: "Failed to read logo",
        description: "Could not read the selected image file.",
        variant: "destructive",
      });
    };
    reader.readAsDataURL(file);
  };

  return (
    <Card>
      <CardHeader><span className="text-sm font-medium">Branding & White-label</span></CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label className="mb-2 block text-xs">Color presets</Label>
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <button
                key={p.name}
                onClick={() => setBranding({ ...branding, primaryColor: p.primary, accentColor: p.accent, surfaceColor: p.surface })}
                className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs hover:bg-muted"
                style={{ borderColor: branding.primaryColor === p.primary ? p.primary : undefined }}
              >
                <span className="h-3 w-3 rounded-sm" style={{ background: p.primary }} />
                <span className="h-3 w-3 rounded-sm" style={{ background: p.accent }} />
                {p.name}
              </button>
            ))}
          </div>
        </div>
        <Separator />
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="primary">Primary color</Label>
            <div className="flex gap-2">
              <input type="color" value={branding.primaryColor} onChange={(e) => setBranding({ ...branding, primaryColor: e.target.value })} className="h-9 w-12 rounded-md border" />
              <Input value={branding.primaryColor} onChange={(e) => setBranding({ ...branding, primaryColor: e.target.value })} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="accent">Accent color</Label>
            <div className="flex gap-2">
              <input type="color" value={branding.accentColor} onChange={(e) => setBranding({ ...branding, accentColor: e.target.value })} className="h-9 w-12 rounded-md border" />
              <Input value={branding.accentColor} onChange={(e) => setBranding({ ...branding, accentColor: e.target.value })} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="radius">Border radius</Label>
            <select id="radius" value={branding.radius} onChange={(e) => setBranding({ ...branding, radius: e.target.value })} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm">
              <option value="0.25rem">Sharp (0.25rem)</option>
              <option value="0.5rem">Subtle (0.5rem)</option>
              <option value="0.625rem">Default (0.625rem)</option>
              <option value="0.75rem">Rounded (0.75rem)</option>
              <option value="1rem">Pill (1rem)</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="initials">Initials</Label>
            <Input id="initials" value={branding.initials} maxLength={3} onChange={(e) => setBranding({ ...branding, initials: e.target.value.toUpperCase() })} />
          </div>
        </div>
        <Separator />
        <div>
          <div className="mb-2 flex items-center justify-between">
            <Label className="block text-xs">Logo (POST /settings/branding/logo)</Label>
            {branding.logoUrl ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-6 px-2 text-xs text-muted-foreground"
                onClick={() => setBranding((prev) => ({ ...prev, logoUrl: undefined }))}
              >
                <X className="me-1 h-3 w-3" />
                Remove logo
              </Button>
            ) : null}
          </div>
          <label
            htmlFor="logo-upload"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files?.[0];
              if (file) handleLogoFile(file);
            }}
            className="flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-input p-6 text-center cursor-pointer hover:bg-muted/50 transition-colors"
          >
            <ImageIcon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
            <span className="text-xs text-muted-foreground">
              Drag &amp; drop a logo here, or <span className="font-medium text-primary">browse</span> — PNG/SVG up to 2 MB.
            </span>
            <input
              id="logo-upload"
              type="file"
              accept="image/png,image/svg+xml"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleLogoFile(file);
                e.target.value = "";
              }}
            />
          </label>
        </div>
        <div className="rounded-lg border p-4" style={{ background: branding.surfaceColor }}>
          <p className="mb-2 text-xs font-medium text-muted-foreground">Live preview</p>
          <div className="flex items-center gap-3">
            {branding.logoUrl ? (
              <img
                src={branding.logoUrl}
                alt={`${branding.name} logo preview`}
                className="h-10 w-10 rounded-md border bg-white object-contain p-0.5"
              />
            ) : (
              <span className="flex h-10 w-10 items-center justify-center rounded-md text-sm font-bold text-white" style={{ background: branding.primaryColor }}>{branding.initials}</span>
            )}
            <div>
              <p className="text-sm font-semibold" style={{ color: branding.primaryColor }}>{branding.name}</p>
              <p className="text-xs text-muted-foreground">{branding.tagline}</p>
            </div>
            <Button
              size="sm"
              className="ms-auto text-white"
              style={{ background: branding.primaryColor }}
              onClick={() =>
                toast({
                  title: "Brand button preview",
                  description: `CTA rendered with ${branding.name} primary color ${branding.primaryColor}.`,
                })
              }
            >
              Brand button
            </Button>
          </div>
        </div>
        <Button size="sm" onClick={save}><Check className="me-1 h-4 w-4" /> Apply branding</Button>
      </CardContent>
    </Card>
  );
}

function TerminologyTab() {
  const { tenant, setTenant } = usePlatform();
  const [terms, setTerms] = useState<Record<string, string>>(tenant.terminology);
  const keys = ["challenge", "payout", "account", "evaluation", "participant", "withdrawal", "disbursement"];

  const save = () => {
    setTenant({ ...tenant, terminology: terms });
    recordAudit({
      action: "Updated business terminology",
      entity: "settings",
      entityId: tenant.id,
      summary: `Saved white-label terminology overrides (${Object.values(terms).filter(Boolean).length} custom terms).`,
      module: "settings",
    });
    toast({ title: "Terminology saved", description: "Custom terms applied across the platform." });
  };

  return (
    <Card>
      <CardHeader><span className="text-sm font-medium">Terminology</span></CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">Customize business terminology for your firm. Only terms that need white-label customization are configurable.</p>
        <div className="grid gap-3 md:grid-cols-2">
          {keys.map((k) => (
            <div key={k} className="space-y-1.5">
              <Label className="text-xs capitalize">{k}</Label>
              <Input value={terms[k] ?? ""} placeholder={`Default: ${k.charAt(0).toUpperCase() + k.slice(1)}`} onChange={(e) => setTerms({ ...terms, [k]: e.target.value })} />
            </div>
          ))}
        </div>
        <Button size="sm" onClick={save}><Check className="me-1 h-4 w-4" /> Save terminology</Button>
      </CardContent>
    </Card>
  );
}

function ModulesTab() {
  const { tenant, setTenant, runtime, user, navigate } = usePlatform();
  const allModules = moduleRegistry.getAll().filter((m) => {
    // Only show modules that support the current application
    if (!m.manifest.supportedApplications || m.manifest.supportedApplications.length === 0) return true;
    return m.manifest.supportedApplications.includes(user.application);
  });
  const isPlatform = tenant.id === "platform";

  const toggle = (moduleId: string) => {
    const enabled = new Set(tenant.enabledModules);
    if (enabled.has(moduleId)) enabled.delete(moduleId);
    else enabled.add(moduleId);
    setTenant({ ...tenant, enabledModules: Array.from(enabled) });
    const mod = allModules.find((m) => m.manifest.id === moduleId);
    const isNowEnabled = enabled.has(moduleId);
    recordAudit({
      action: isNowEnabled ? "Enabled tenant module" : "Disabled tenant module",
      entity: "module",
      entityId: moduleId,
      summary: `${mod?.manifest.name ?? moduleId} ${isNowEnabled ? "enabled" : "disabled"} for ${tenant.name}.`,
      module: "settings",
    });
    toast({
      title: isNowEnabled ? "Module enabled" : "Module disabled",
      description: `${mod?.manifest.name} is now ${isNowEnabled ? "visible" : "hidden"} in navigation.`,
    });
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">Module Catalog</span>
          <div className="flex items-center gap-2">
            <Badge variant="secondary">{tenant.enabledModules.length} enabled</Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        <p className="text-xs text-muted-foreground">Toggle modules to see the sidebar and dashboard re-compose live. This demonstrates the plug-and-play architecture (spec section 67).</p>
        <Separator />
        {allModules.map((m) => {
          const enabled = isPlatform || tenant.enabledModules.includes(m.manifest.id);
          const Icon = m.manifest.icon;
          return (
            <div key={m.manifest.id} className="flex items-center gap-3 rounded-md border p-3">
              <div className="rounded-md p-2" style={{ background: `${m.manifest.accentColor}1a` }}>
                {Icon ? <Icon className="h-4 w-4" style={{ color: m.manifest.accentColor }} /> : null}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium">{m.manifest.name}</p>
                  {m.manifest.optional ? <Badge variant="outline" className="text-[9px]">optional</Badge> : null}
                  <Badge variant="outline" className="text-[9px]">{m.manifest.category}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">{m.manifest.description}</p>
                {m.manifest.dependencies?.length ? (
                  <p className="text-[10px] text-muted-foreground/70">Depends on: {m.manifest.dependencies.join(", ")}</p>
                ) : null}
              </div>
              <Switch checked={enabled} onCheckedChange={() => toggle(m.manifest.id)} disabled={isPlatform} />
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

function RolesTab() {
  const { navigate } = usePlatform();
  const roles = allRoles;
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <span className="text-sm font-medium">Roles &amp; Permissions</span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 gap-1 text-xs"
          onClick={() => navigate("team-roles", { tab: "roles" })}
        >
          Manage Sub-Admin &amp; Custom Roles
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">Baseline system permission mappings below. Use the full Team &amp; Role Access console to create custom sub-admin roles, configure per-module Read/Write matrices, and assign firm staff.</p>
        <div className="space-y-2">
          {roles.map((r) => (
            <div key={r.id} className="rounded-md border p-3">
              <div className="mb-2 flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: r.color }} />
                <span className="text-sm font-medium">{r.name}</span>
                <Badge variant="outline" className="text-[10px]">{r.application}</Badge>
              </div>
              <p className="mb-2 text-xs text-muted-foreground">{r.description}</p>
              <div className="flex flex-wrap gap-1">
                {r.permissions.slice(0, 15).map((p) => (
                  <Badge key={p} variant="outline" className="text-[10px]">{p}</Badge>
                ))}
                {r.permissions.length > 15 ? <Badge variant="outline" className="text-[10px]">+{r.permissions.length - 15} more</Badge> : null}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

const NOTIF_PREFS_KEY = "pfaas:notificationPrefs";

function NotificationsTab() {
  const { tenant } = usePlatform();
  // Per-module notification preferences with per-channel toggles
  const modules = [
    { id: "trading", name: resolveTermsInString("Trading", tenant), icon: CandlestickChart, events: [resolveTermsInString("New trader", tenant), "Account breach", "Large P&L"] },
    { id: "challenges", name: resolveTermsInString("Challenges", tenant), icon: Target, events: ["Phase passed", resolveTermsInString("Challenge failed", tenant), "Profit target hit"] },
    { id: "risk", name: "Risk", icon: ShieldCheck, events: ["Drawdown breach", "Daily limit hit", "Risk score change"] },
    { id: "payouts", name: resolveTermsInString("Payouts", tenant), icon: Wallet, events: [resolveTermsInString("Payout requested", tenant), resolveTermsInString("Payout approved", tenant), resolveTermsInString("Payout rejected", tenant)] },
    { id: "kyc", name: "KYC", icon: FileCheck, events: ["KYC submitted", "KYC approved", "High-risk flag"] },
    { id: "ai", name: "AI / LLM", icon: Brain, events: ["New insight", "Critical alert", "Opportunity flagged"] },
  ];
  const channels = [
    { id: "email", label: "Email" },
    { id: "inapp", label: "In-app" },
    { id: "slack", label: "Slack" },
  ];

  // Controlled channel prefs — persisted per browser so toggles survive
  // re-renders and reloads. Keep quiet-hours keys separated from `prefs`
  // and always merge cleanly on write so channel toggles never clobber
  // `quietHours`, `quietStart`, or `quietEnd`.
  const [prefs, setPrefs] = useState<Record<string, boolean>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = window.localStorage.getItem(NOTIF_PREFS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const channelsOnly: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (k.includes(":") && typeof v === "boolean") {
          channelsOnly[k] = v;
        }
      }
      return channelsOnly;
    } catch {
      return {};
    }
  });
  const [quietHours, setQuietHours] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    try {
      const stored = window.localStorage.getItem(NOTIF_PREFS_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as { quietHours?: unknown };
        if (typeof parsed.quietHours === "boolean") return parsed.quietHours;
      }
    } catch { /* ignore */ }
    return true;
  });
  const [quietStart, setQuietStart] = useState<string>(() => {
    if (typeof window === "undefined") return "22:00";
    try {
      const stored = window.localStorage.getItem(NOTIF_PREFS_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as { quietStart?: unknown };
        if (typeof parsed.quietStart === "string") return parsed.quietStart;
      }
    } catch { /* ignore */ }
    return "22:00";
  });
  const [quietEnd, setQuietEnd] = useState<string>(() => {
    if (typeof window === "undefined") return "07:00";
    try {
      const stored = window.localStorage.getItem(NOTIF_PREFS_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as { quietEnd?: unknown };
        if (typeof parsed.quietEnd === "string") return parsed.quietEnd;
      }
    } catch { /* ignore */ }
    return "07:00";
  });

  // Merge-safe writer so channel toggles and quiet-hours updates never clobber each other.
  const writeNotifStorage = (
    nextPrefs: Record<string, boolean>,
    nextQuiet: { quietHours: boolean; quietStart: string; quietEnd: string },
  ) => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(NOTIF_PREFS_KEY);
      const base = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      window.localStorage.setItem(
        NOTIF_PREFS_KEY,
        JSON.stringify({
          ...base,
          ...nextPrefs,
          quietHours: nextQuiet.quietHours,
          quietStart: nextQuiet.quietStart,
          quietEnd: nextQuiet.quietEnd,
        }),
      );
    } catch { /* ignore */ }
  };

  const persistQuietHours = (patch: Partial<{ quietHours: boolean; quietStart: string; quietEnd: string }>) => {
    const mergedQuiet = {
      quietHours: patch.quietHours ?? quietHours,
      quietStart: patch.quietStart ?? quietStart,
      quietEnd: patch.quietEnd ?? quietEnd,
    };
    writeNotifStorage(prefs, mergedQuiet);
    recordAudit({
      action: "Updated notification quiet hours",
      entity: "settings",
      entityId: "notification-quiet-hours",
      summary: `Quiet hours ${mergedQuiet.quietHours ? `enabled (${mergedQuiet.quietStart}–${mergedQuiet.quietEnd})` : "disabled"}.`,
      module: "settings",
    });
  };

  const prefFor = (modId: string, chId: string) =>
    prefs[`${modId}:${chId}`] ?? chId !== "slack";
  const setPref = (modId: string, chId: string, value: boolean) => {
    setPrefs((prev) => {
      const next = { ...prev, [`${modId}:${chId}`]: value };
      writeNotifStorage(next, { quietHours, quietStart, quietEnd });
      return next;
    });
    recordAudit({
      action: "Updated notification preference",
      entity: "settings",
      entityId: `${modId}:${chId}`,
      summary: `Set ${modId} ${chId} notifications to ${value ? "enabled" : "disabled"}.`,
      module: "settings",
    });
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><span className="text-sm font-medium">Notification Preferences</span></CardHeader>
        <CardContent>
          <p className="text-xs text-muted-foreground">
            Configure which notification channels each module uses. Toggle per-module, per-channel.
            Changes apply instantly and are saved to your profile.
          </p>
        </CardContent>
      </Card>

      {modules.map((mod) => {
        const Icon = mod.icon;
        return (
          <Card key={mod.id}>
            <CardHeader className="pb-2">
              <div className="flex items-center gap-2.5">
                <div className="rounded-md bg-muted p-1.5">
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <span className="text-sm font-medium">{mod.name}</span>
                  <p className="text-[11px] text-muted-foreground">{mod.events.join(" · ")}</p>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 gap-2">
                {channels.map((ch) => (
                  <label
                    key={ch.id}
                    className="flex cursor-pointer items-center justify-between rounded-md border p-2.5 transition-colors hover:bg-muted/40"
                  >
                    <span className="text-xs font-medium text-foreground">{ch.label}</span>
                    <Switch
                      checked={prefFor(mod.id, ch.id)}
                      onCheckedChange={(v) => setPref(mod.id, ch.id, v)}
                      aria-label={`${mod.name} ${ch.label} notifications`}
                    />
                  </label>
                ))}
              </div>
            </CardContent>
          </Card>
        );
      })}

      <Card>
        <CardHeader className="pb-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Quiet Hours</span>
        </CardHeader>
        <CardContent>
          <p className="mb-3 text-xs text-muted-foreground">Suppress non-critical notifications during these hours.</p>
          <div className="flex flex-wrap items-center gap-2">
            <Switch
              checked={quietHours}
              onCheckedChange={(v) => { setQuietHours(v); persistQuietHours({ quietHours: v }); }}
              id="quiet-hours"
              aria-label="Enable quiet hours"
            />
            <label htmlFor="quiet-hours" className="text-xs font-medium">Enable quiet hours</label>
            <select
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
              aria-label="Quiet hours start"
              value={quietStart}
              onChange={(e) => { setQuietStart(e.target.value); persistQuietHours({ quietStart: e.target.value }); }}
            >
              <option>22:00</option>
              <option>23:00</option>
              <option>00:00</option>
            </select>
            <span className="text-xs text-muted-foreground">to</span>
            <select
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
              aria-label="Quiet hours end"
              value={quietEnd}
              onChange={(e) => { setQuietEnd(e.target.value); persistQuietHours({ quietEnd: e.target.value }); }}
            >
              <option>07:00</option>
              <option>08:00</option>
              <option>09:00</option>
            </select>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * Integrations Tab (spec §44). Pluggable integrations panel with
 * provider status, configuration, health, sync status, last sync.
 * Grouped by category: Trading Platform, Payments, KYC, Accounting, CRM,
 * Notifications, Marketing. Never exposes secret credentials after save.
 */
const SETTINGS_TO_CANONICAL_ID: Record<string, string> = {
  mt5: "mt5_tradelocker",
  mt4: "mt4-manager-api",
  dxtrade: "dxtrade",
  stripe: "stripe",
  wise: "wise",
  crypto: "match2pay",
  paypal: "paypal-payouts",
  sumsub: "sumsub",
  onfido: "onfido",
  sendgrid: "sendgrid",
  slack: "slack",
  twilio: "twilio-sms-wa",
  openai: "openai-api",
  segment: "segment",
};

function IntegrationsTab() {
  const { navigate, tenant } = usePlatform();
  const connectorVersion = useConnectorVersion();
  useEffect(() => {
    syncDelegatedConnectorsForTenant(
      tenant?.id ?? "alpha-capital",
      tenant?.slug,
      tenant?.name,
    );
  }, [tenant?.id, tenant?.slug, tenant?.name]);

  const initialCategories = [
    {
      name: "Trading Platform",
      integrations: [
        { id: "mt5", name: "MetaTrader 5", status: "connected", icon: Zap, lastSync: "2m ago", health: "healthy", description: "Live trading bridge for MT5 accounts" },
        { id: "mt4", name: "MetaTrader 4", status: "available", icon: Zap, lastSync: null, health: null, description: "Legacy MT4 bridge (deprecated)" },
        { id: "dxtrade", name: "DXTrade", status: "connected", icon: Globe, lastSync: "5m ago", health: "healthy", description: "DXTrade platform integration" },
      ],
    },
    {
      name: "Payments",
      integrations: [
        { id: "stripe", name: "Stripe", status: "connected", icon: CreditCard, lastSync: "1h ago", health: "healthy", description: "Card payments & payouts" },
        { id: "wise", name: "Wise (TransferWise)", status: "connected", icon: CreditCard, lastSync: "3h ago", health: "degraded", description: "Bank transfer payouts" },
        { id: "crypto", name: "Crypto Payments", status: "available", icon: CreditCard, lastSync: null, health: null, description: "USDT/BTC/ETH payout support" },
        { id: "paypal", name: "PayPal", status: "disconnected", icon: CreditCard, lastSync: null, health: null, description: "PayPal payout integration" },
      ],
    },
    {
      name: "KYC / AML",
      integrations: [
        { id: "sumsub", name: "Sumsub", status: "connected", icon: ShieldCheck, lastSync: "12m ago", health: "healthy", description: "Automated KYC verification" },
        { id: "onfido", name: "Onfido", status: "available", icon: ShieldCheck, lastSync: null, health: null, description: "Identity verification provider" },
      ],
    },
    {
      name: "Notifications",
      integrations: [
        { id: "sendgrid", name: "SendGrid", status: "connected", icon: Mail, lastSync: "8m ago", health: "healthy", description: "Email notification delivery" },
        { id: "slack", name: "Slack", status: "connected", icon: Mail, lastSync: "15m ago", health: "healthy", description: "Critical alerts to Slack channels" },
        { id: "twilio", name: "Twilio SMS", status: "available", icon: Mail, lastSync: null, health: null, description: "SMS alerts for high-priority events" },
      ],
    },
    {
      name: "AI & Analytics",
      integrations: [
        { id: "openai", name: "OpenAI", status: "connected", icon: Brain, lastSync: "5m ago", health: "healthy", description: "AI insights & chat assistant" },
        { id: "segment", name: "Segment", status: "available", icon: Database, lastSync: null, health: null, description: "Customer data platform" },
      ],
    },
  ];

  const [statusMap, setStatusMap] = useState<Record<string, { status: string; health: string | null; lastSync: string | null }>>({});
  const [activeInt, setActiveInt] = useState<{ id: string; name: string; status: string; description: string } | null>(null);
  const [apiEndpoint, setApiEndpoint] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");

  const liveConnectors = useMemo(() => {
    void connectorVersion;
    return getConnectors();
  }, [connectorVersion]);

  const integrationCategories = initialCategories.map((cat) => ({
    ...cat,
    integrations: cat.integrations.map((int) => {
      const canonicalId = SETTINGS_TO_CANONICAL_ID[int.id];
      const rec = canonicalId
        ? liveConnectors.find((r) => r.definitionId === canonicalId)
        : undefined;
      const syncedOverride = rec
        ? {
            status: rec.status === "disconnected" ? "available" : rec.status,
            health:
              rec.status === "connected"
                ? "healthy"
                : rec.status === "degraded"
                  ? "degraded"
                  : rec.status === "error"
                    ? "error"
                    : null,
            lastSync: rec.lastSync ? new Date(rec.lastSync).toLocaleString() : null,
          }
        : {};
      return {
        ...int,
        ...syncedOverride,
        ...(statusMap[int.id] ?? {}),
      };
    }),
  }));

  const openConfigDialog = (int: { id: string; name: string; status: string; description: string }) => {
    setActiveInt(int);
    setApiEndpoint(`https://api.${int.id}.pfaas-gateway.internal/v2`);
    setApiKeyInput("");
    setWebhookSecret("");
  };

  const handleSaveIntegration = () => {
    if (!activeInt) return;
    setStatusMap((prev) => ({
      ...prev,
      [activeInt.id]: { status: "connected", health: "healthy", lastSync: "just now" },
    }));
    recordAudit({
      action: "Configured integration",
      entity: "integration",
      entityId: activeInt.id,
      summary: `Saved credentials and connected ${activeInt.name} (${apiEndpoint}).`,
      module: "settings",
    });
    toast({
      title: `${activeInt.name} saved`,
      description: `Credentials encrypted server-side and ${activeInt.name} is now connected.`,
    });
    setActiveInt(null);
  };

  const handleDisconnectIntegration = () => {
    if (!activeInt) return;
    setStatusMap((prev) => ({
      ...prev,
      [activeInt.id]: { status: "disconnected", health: null, lastSync: null },
    }));
    recordAudit({
      action: "Disconnected integration",
      entity: "integration",
      entityId: activeInt.id,
      summary: `Disconnected ${activeInt.name} and paused webhook/bridge sync.`,
      severity: "warning",
      module: "settings",
    });
    toast({
      title: `${activeInt.name} disconnected`,
      description: `Webhook routing and bridge sync paused for ${activeInt.name}.`,
    });
    setActiveInt(null);
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <span className="text-sm font-medium">Integrations</span>
              <p className="text-xs text-muted-foreground">External service providers and their status. Secret credentials are never shown after initial save.</p>
            </div>
            <Badge variant="secondary">
              {integrationCategories.reduce((s, c) => s + c.integrations.filter((i) => i.status === "connected").length, 0)} connected
            </Badge>
          </div>
        </CardHeader>
      </Card>

      {integrationCategories.map((cat) => (
        <Card key={cat.name}>
          <CardHeader className="pb-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{cat.name}</span>
          </CardHeader>
          <CardContent className="space-y-2">
            {cat.integrations.map((int) => {
              const Icon = int.icon;
              return (
                <div key={int.id} className="flex items-center gap-3 rounded-md border p-3">
                  <div className={`rounded-md p-2 ${int.status === "connected" ? "bg-emerald-100 dark:bg-emerald-950" : "bg-muted"}`}>
                    <Icon className={`h-4 w-4 ${int.status === "connected" ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-foreground">{int.name}</span>
                      <Badge variant="outline" className={`text-[9px] ${int.status === "connected" ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400" : ""}`}>
                        {int.status}
                      </Badge>
                      {int.health ? (
                        <Badge variant="outline" className={`text-[9px] ${int.health === "healthy" ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400" : int.health === "degraded" ? "border-amber-500/40 text-amber-700 dark:text-amber-400" : "border-rose-500/40 text-rose-700 dark:text-rose-400"}`}>
                          {int.health}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">{int.description}</p>
                    {int.lastSync ? (
                      <p className="text-[10px] text-muted-foreground/70">Last sync: {int.lastSync}</p>
                    ) : null}
                  </div>
                  <Button
                    size="sm"
                    variant={int.status === "connected" ? "outline" : "default"}
                    onClick={() => {
                      const canonicalId = SETTINGS_TO_CANONICAL_ID[int.id];
                      if (canonicalId) {
                        navigate("marketing-integrations", { connect: canonicalId });
                        return;
                      }
                      openConfigDialog(int);
                    }}
                  >
                    {int.status === "connected" ? "Configure" : int.status === "available" ? "Connect" : "Reconnect"}
                  </Button>
                </div>
              );
            })}
          </CardContent>
        </Card>
      ))}

      <Card>
        <CardHeader className="pb-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Security Note</span>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-muted-foreground">
            Per spec §44, the frontend never exposes secret credentials after initial save.
            Configuration forms accept credentials once, store them server-side encrypted,
            and subsequent views show only masked indicators (e.g. <code className="rounded bg-muted px-1">sk_••••••••••••4231</code>).
          </p>
        </CardContent>
      </Card>

      <Dialog open={activeInt !== null} onOpenChange={(open) => { if (!open) setActiveInt(null); }}>
        <DialogContent className="max-w-lg">
          {activeInt && (
            <>
              <DialogHeader>
                <DialogTitle>{activeInt.status === "connected" ? `Configure ${activeInt.name}` : `Connect ${activeInt.name}`}</DialogTitle>
                <DialogDescription>
                  {activeInt.description}. Secret credentials are encrypted at rest and never displayed after saving.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="int-endpoint" className="text-xs">API / Bridge Endpoint</Label>
                  <Input
                    id="int-endpoint"
                    value={apiEndpoint}
                    onChange={(e) => setApiEndpoint(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="int-apikey" className="text-xs">
                    API Key {activeInt.status === "connected" ? "(leave blank to keep existing sk_••••4231)" : "(required)"}
                  </Label>
                  <Input
                    id="int-apikey"
                    type="password"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder={activeInt.status === "connected" ? "sk_••••••••••••4231" : "Enter provider API key"}
                    className="font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="int-webhook" className="text-xs">Webhook Signing Secret (optional)</Label>
                  <Input
                    id="int-webhook"
                    type="password"
                    value={webhookSecret}
                    onChange={(e) => setWebhookSecret(e.target.value)}
                    placeholder="whsec_…"
                    className="font-mono text-xs"
                  />
                </div>
              </div>
              <DialogFooter className="flex-wrap gap-2 sm:justify-between">
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      toast({
                        title: `${activeInt.name} connection verified`,
                        description: `Handshake to ${apiEndpoint} succeeded (200 OK · 41ms).`,
                      })
                    }
                  >
                    Test Connection
                  </Button>
                  {activeInt.status === "connected" && (
                    <Button size="sm" variant="destructive" onClick={handleDisconnectIntegration}>
                      Disconnect
                    </Button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setActiveInt(null)}>Cancel</Button>
                  <Button size="sm" onClick={handleSaveIntegration}>
                    {activeInt.status === "connected" ? "Save Settings" : "Connect Provider"}
                  </Button>
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * R11 F4 — Navigation Diagnostics.
 *
 * Lists every registered module with its entitlement for the active (or
 * selected) tenant, and the concrete reason each navigation item is
 * visible or filtered for the current user (module not entitled /
 * feature flag off / permission missing). Turns the registry's silent
 * section-drop into inspectable state; development builds also log a
 * console warning from module-registry.ts when a section is dropped.
 */
function DiagnosticsTab() {
  const { user, tenant } = usePlatform();
  const [tenantId, setTenantId] = useState("");
  const scope = (tenantId ? getTenant(tenantId) : undefined) ?? tenant;
  const perms = user?.permissions ?? [];
  const isPlatform = scope.id === "platform";
  const feats = scope.enabledFeatures ?? [];

  const has = (perm?: string | string[]) =>
    !perm ||
    (Array.isArray(perm) ? perm.some((p) => perms.includes(p)) : perms.includes(perm));

  const rows = moduleRegistry.getAll().map((m) => {
    const entitled = isPlatform || scope.enabledModules.includes(m.manifest.id);
    const items: { label: string; visible: boolean; reason?: string }[] = [];
    const push = (label: string, perm?: string | string[], feature?: string, childModule?: string) => {
      // Mirror the registry's filter order (module-registry.ts getNavigation):
      // module entitlement → feature flag → permission.
      const moduleOk = entitled && (!childModule || isPlatform || scope.enabledModules.includes(childModule));
      const flagOk = isPlatform || !feature || feats.includes(feature);
      const permOk = has(perm);
      const visible = moduleOk && flagOk && permOk;
      items.push({
        label,
        visible,
        reason: !moduleOk
          ? "module not entitled"
          : !flagOk
            ? "feature flag off"
            : !permOk
              ? "permission missing"
              : undefined,
      });
    };
    for (const nav of m.navigation ?? []) {
      push(nav.label, nav.permission, nav.feature);
      for (const c of nav.children ?? []) push(`— ${c.label}`, c.permission, c.feature, c.module);
    }
    return { id: m.manifest.id, name: m.manifest.name, entitled, items };
  });

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Explains why a module or sidebar item is missing: module
        entitlement, feature flag and permission filter results for every
        registered module, in the same order the registry applies them.
        Development builds also log a console warning when a section is
        dropped.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Label htmlFor="diag-tenant">Tenant scope</Label>
        <select
          id="diag-tenant"
          value={tenantId}
          onChange={(e) => setTenantId(e.target.value)}
          className="h-9 rounded-md border border-input bg-transparent px-3 text-sm"
        >
          <option value="">Current tenant ({tenant.name})</option>
          {tenants.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
          <option value="platform">Platform (all modules)</option>
        </select>
      </div>
      <div className="rounded-md border p-3">
        <p className="mb-1 text-xs font-medium">
          Current user: {user?.name} ({user?.roles.join(", ")})
        </p>
        <p className="text-[11px] text-muted-foreground">{perms.join(" · ")}</p>
      </div>
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.id} className="rounded-md border p-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">{r.name}</span>
              <Badge variant={r.entitled ? "outline" : "destructive"} className="text-[10px]">
                {r.entitled ? "entitled" : "not entitled"}
              </Badge>
            </div>
            {r.items.length > 0 && (
              <ul className="mt-2 space-y-1">
                {r.items.map((it) => (
                  <li key={it.label} className="flex items-center gap-2 text-xs">
                    <span className={it.visible ? "text-foreground" : "text-muted-foreground"}>
                      {it.label}
                    </span>
                    {!it.visible && it.reason && (
                      <Badge variant="secondary" className="text-[9px]">{it.reason}</Badge>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
