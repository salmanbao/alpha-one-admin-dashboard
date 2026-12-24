"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { StatusBadge } from "@/components/platform/status";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import {
  DEFAULT_EXTERNAL_PROVIDERS,
  INTEGRATION_DOMAINS,
  readExternalProviders,
  subscribeExternalIntegrations,
  getExternalIntegrationsVersion,
  interpolateS2SPostbackUrl,
  type ExternalProviderRecord,
  type IntegrationDomainId,
} from "@pfaas/platform-core";
import { UnifiedConnectorWizard } from "./unified-connector-wizard";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Layers,
  MessageSquare,
  Send,
  Settings2,
  Share2,
  Sparkles,
} from "lucide-react";

interface DiscordRoleRule {
  id: string;
  event: string;
  discordRole: string;
  telegramChannel: string;
  enabled: boolean;
}

const INITIAL_ROLE_RULES: DiscordRoleRule[] = [
  {
    id: "r1",
    event: "account.funded",
    discordRole: "@Funded-Trader",
    telegramChannel: "VIP Funded Signals",
    enabled: true,
  },
  {
    id: "r2",
    event: "payout.paid",
    discordRole: "@Verified-Payout",
    telegramChannel: "Payout Proof Broadcast",
    enabled: true,
  },
  {
    id: "r3",
    event: "trader.suspended",
    discordRole: "Revoke All Roles + Kick",
    telegramChannel: "Remove from VIP Group",
    enabled: true,
  },
  {
    id: "r4",
    event: "competition.top10",
    discordRole: "@Arena-Elite",
    telegramChannel: "Monthly Arena Channel",
    enabled: false,
  },
];

const LEGACY_TO_CANONICAL_ID: Record<string, string> = {
  mt5_tradelocker: "mt5_tradelocker",
  ethoca_verifi: "ethoca_verifi",
  discord_intercom: "intercom",
  meta_capi_tracknow: "meta-pixel",
  okta_kms_siem: "okta-sso",
};

export function ExternalIntegrationsSuite({
  onConfigureProvider,
}: {
  onConfigureProvider?: (canonicalProviderId: string) => void;
} = {}) {
  const isHydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const version = useSyncExternalStore(
    subscribeExternalIntegrations,
    getExternalIntegrationsVersion,
    () => 0,
  );
  const providers = useMemo(() => {
    void version;
    return isHydrated ? readExternalProviders() : DEFAULT_EXTERNAL_PROVIDERS;
  }, [isHydrated, version]);

  const [domainFilter, setDomainFilter] = useState<IntegrationDomainId | "all">("all");
  const [wizardProvider, setWizardProvider] = useState<ExternalProviderRecord | null>(null);

  // Discord & Telegram Role-Sync state
  const [roleRules, setRoleRules] = useState<DiscordRoleRule[]>(INITIAL_ROLE_RULES);
  const [payoutProofEnabled, setPayoutProofEnabled] = useState(true);

  // Intercom / Zendesk Trader-Context Sidebar state
  const [helpdeskVendor, setHelpdeskVendor] = useState<"intercom" | "zendesk">("intercom");
  const [sidebarFields, setSidebarFields] = useState({
    liveEquity: true,
    kycStatus: true,
    payoutEligibility: true,
    breachReason: true,
  });

  // Meta CAPI & S2S Postback Macro Tester state
  const [postbackTemplate, setPostbackTemplate] = useState(
    "https://tracknow.apexmarkets.io/postback?click_id={click_id}&order_id={order_id}&amount={net_revenue}&coupon={coupon}&event={event_type}",
  );
  const [clawbackEnabled, setClawbackEnabled] = useState(true);
  const [testClawbackMode, setTestClawbackMode] = useState(false);

  const visibleProviders = useMemo(
    () =>
      domainFilter === "all"
        ? providers
        : providers.filter((p) => p.domain === domainFilter),
    [providers, domainFilter],
  );

  const resolvedPostbackUrl = useMemo(
    () =>
      interpolateS2SPostbackUrl(postbackTemplate, {
        click_id: "clk_99a41f02",
        order_id: "ORD-91882",
        net_revenue: testClawbackMode ? -549 : 549,
        coupon: "SPRING20",
        event_type: testClawbackMode ? "chargeback_clawback" : "purchase",
      }),
    [postbackTemplate, testClawbackMode],
  );

  const handleToggleRule = (id: string) => {
    setRoleRules((prev) =>
      prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)),
    );
    toast({ title: "Community role-sync rule updated" });
  };

  const handleTestPostback = () => {
    recordAudit({
      action: "attribution.s2s_postback_test",
      entity: "s2s-postback",
      entityId: testClawbackMode ? "clawback" : "purchase",
      summary: `Dispatched test S2S postback (${testClawbackMode ? "negative clawback -$549" : "purchase +$549"}).`,
      module: "integrations",
    });
    toast({
      title: "S2S Postback Dispatched (HTTP 200)",
      description: `Fired ${testClawbackMode ? "negative chargeback clawback (-$549)" : "purchase conversion (+$549)"} to affiliate tracker.`,
    });
  };

  return (
    <div className="space-y-4">
      {/* 10-Domain Two-Tier Pool vs. BYOK Control Plane Matrix */}
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Layers className="h-4 w-4 text-primary" />
                <span>10-Domain External Integrations — Platform Pool vs. BYOK</span>
              </CardTitle>
              <CardDescription>
                Launch instantly on PFaaS Shared Pool pricing or attach your own direct vendor keys using the canonical 5-step wizard. Reflects Platform Admin wholesale pricing &amp; circuit breakers live.
              </CardDescription>
            </div>
            <Badge variant="outline" className="w-fit font-mono text-[10px]">
              {providers.filter((p) => p.connected).length} / {providers.length} Active
            </Badge>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant={domainFilter === "all" ? "default" : "outline"}
              className="h-7 text-xs"
              onClick={() => setDomainFilter("all")}
            >
              All 10 Domains
            </Button>
            {INTEGRATION_DOMAINS.map((dom) => (
              <Button
                key={dom.id}
                size="sm"
                variant={domainFilter === dom.id ? "default" : "outline"}
                className="h-7 text-xs"
                onClick={() => setDomainFilter(dom.id)}
              >
                {dom.order}. {dom.shortLabel}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {visibleProviders.map((prov) => {
              const domainMeta = INTEGRATION_DOMAINS.find((d) => d.id === prov.domain);
              return (
                <div
                  key={prov.id}
                  className={`flex flex-col justify-between rounded-lg border p-3.5 text-xs transition-colors ${
                    prov.circuitBreakerTripped
                      ? "border-rose-500/50 bg-rose-500/5"
                      : "bg-card hover:border-primary/40"
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-foreground">{prov.name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {domainMeta?.shortLabel} · {prov.categoryLabel}
                        </p>
                      </div>
                      <StatusBadge
                        tone={
                          prov.circuitBreakerTripped
                            ? "danger"
                            : prov.status === "operational"
                              ? "success"
                              : "warning"
                        }
                      >
                        {prov.circuitBreakerTripped ? "Breaker Tripped" : prov.status}
                      </StatusBadge>
                    </div>

                    {prov.circuitBreakerTripped && (
                      <div className="flex items-center gap-1.5 rounded border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] text-rose-700 dark:text-rose-300">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>Failover active via {prov.fallbackProviderId ?? "manual fallback"}</span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant="outline"
                        className={`text-[10px] ${
                          prov.mode === "platform_pool"
                            ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                            : "border-sky-500/40 text-sky-700 dark:text-sky-400"
                        }`}
                      >
                        {prov.mode === "platform_pool" ? "Platform Shared Pool" : "Tenant BYOK"}
                      </Badge>
                      {prov.poolSupported && prov.poolEnabled && prov.tenantBilledPriceUsd > 0 && (
                        <Badge variant="secondary" className="font-mono text-[10px]">
                          Pool: ${prov.tenantBilledPriceUsd.toFixed(2)} {prov.unitLabel}
                        </Badge>
                      )}
                      {prov.webhookVerified && (
                        <Badge variant="outline" className="text-[10px]">
                          HMAC OK
                        </Badge>
                      )}
                    </div>

                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                      {prov.routingRuleSummary}
                    </p>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t pt-2.5">
                    <span className="font-mono text-[10px] text-muted-foreground">
                      KMS {prov.maskedSecret} · {prov.p95LatencyMs}ms
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 text-[11px]"
                      onClick={() => {
                        if (onConfigureProvider) {
                          const mappedId = LEGACY_TO_CANONICAL_ID[prov.id] ?? prov.id;
                          onConfigureProvider(mappedId);
                          return;
                        }
                        setWizardProvider(prov);
                      }}
                    >
                      <Settings2 className="h-3 w-3" />
                      {onConfigureProvider ? "Configure" : "5-Step Wizard"}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Domain 8 & 9 Operational Surfaces: Community Bots, Helpdesk Sidebar & CAPI/S2S Tester */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Discord & Telegram Automated Role-Sync Matrix */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Bot className="h-4 w-4 text-primary" />
              <span>Discord &amp; Telegram Automated Role-Sync Matrix</span>
            </CardTitle>
            <CardDescription>
              Event-driven community roles and automated anonymized #payout-proof channel posts.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="divide-y rounded-md border">
              {roleRules.map((rule) => (
                <div key={rule.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                  <div>
                    <code className="font-mono text-[11px] font-semibold text-foreground">
                      {rule.event}
                    </code>
                    <p className="text-[11px] text-muted-foreground">
                      Discord: <span className="font-medium text-foreground">{rule.discordRole}</span> · Telegram:{" "}
                      <span>{rule.telegramChannel}</span>
                    </p>
                  </div>
                  <Switch
                    checked={rule.enabled}
                    onCheckedChange={() => handleToggleRule(rule.id)}
                    aria-label={`Toggle ${rule.event} role sync`}
                  />
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2.5">
              <div>
                <p className="font-medium">Auto-Post Anonymized #payout-proof Receipts</p>
                <p className="text-[11px] text-muted-foreground">
                  Posts trader initials, funded account size, and verified payout certificate when Riseworks settles.
                </p>
              </div>
              <Switch
                checked={payoutProofEnabled}
                onCheckedChange={(v) => {
                  setPayoutProofEnabled(v);
                  toast({
                    title: v ? "#payout-proof Bot Enabled" : "#payout-proof Bot Paused",
                  });
                }}
              />
            </div>
          </CardContent>
        </Card>

        {/* Intercom / Zendesk Trader-Context Sidebar Configurator */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <MessageSquare className="h-4 w-4 text-primary" />
              <span>Intercom / Zendesk Trader-Context Sidebar</span>
            </CardTitle>
            <CardDescription>
              Inject live trader telemetry into support agent tickets via signed Canvas / Sidebar API.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant={helpdeskVendor === "intercom" ? "default" : "outline"}
                className="h-7 text-xs"
                onClick={() => setHelpdeskVendor("intercom")}
              >
                Intercom Canvas App
              </Button>
              <Button
                size="sm"
                variant={helpdeskVendor === "zendesk" ? "default" : "outline"}
                className="h-7 text-xs"
                onClick={() => setHelpdeskVendor("zendesk")}
              >
                Zendesk Sidebar Widget
              </Button>
              <Badge variant="outline" className="ms-auto border-emerald-500/40 text-emerald-700 dark:text-emerald-400 text-[10px]">
                HMAC Context Signed
              </Badge>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["liveEquity", "Live Equity & Drawdown"],
                  ["kycStatus", "Sumsub KYC / PoA Status"],
                  ["payoutEligibility", "Next Payout Window & Rail"],
                  ["breachReason", "Exact Rule Breach Snapshot"],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between rounded-md border px-3 py-2 cursor-pointer"
                >
                  <span>{label}</span>
                  <Switch
                    checked={sidebarFields[key]}
                    onCheckedChange={(v) =>
                      setSidebarFields((prev) => ({ ...prev, [key]: v }))
                    }
                  />
                </label>
              ))}
            </div>
            <div className="rounded-md border bg-muted/30 p-2.5 space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Live Agent Sidebar Preview ({helpdeskVendor === "intercom" ? "Intercom" : "Zendesk"})
              </p>
              <div className="flex flex-wrap gap-2 text-[11px]">
                <Badge variant="secondary">Alex Rivera · TR-1001</Badge>
                {sidebarFields.liveEquity && <Badge variant="outline">Equity $106,420 (+6.4%)</Badge>}
                {sidebarFields.kycStatus && <Badge variant="outline">KYC: Approved (Sumsub)</Badge>}
                {sidebarFields.payoutEligibility && <Badge variant="outline">Riseworks: Invite Pending</Badge>}
                {sidebarFields.breachReason && <Badge variant="outline">Breaches: 0 active</Badge>}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Meta CAPI EMQ Diagnostics & S2S Postback Macro Tester */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Share2 className="h-4 w-4 text-primary" />
                <span>Meta CAPI EMQ Diagnostics &amp; S2S Affiliate Postback Macro Tester</span>
              </CardTitle>
              <CardDescription>
                Server-side ad conversion deduplication (event_id matching) and Tracknow / Everflow S2S postback macro interpolation with chargeback clawbacks.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="border-emerald-500/40 text-emerald-700 dark:text-emerald-400 font-mono text-[10px]">
                <Sparkles className="me-1 h-3 w-3" />
                Meta CAPI EMQ: 8.7 / 10
              </Badge>
              <Badge variant="secondary" className="font-mono text-[10px]">
                <CheckCircle2 className="me-1 h-3 w-3 text-emerald-600" />
                Pixel ↔ CAPI Dedup: 99.4%
              </Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <div className="grid gap-3 lg:grid-cols-3">
            <div className="lg:col-span-2 space-y-1.5">
              <Label htmlFor="s2s-template" className="text-xs">
                S2S Postback URL Template (Supported macros: {"{click_id}"}, {"{order_id}"}, {"{net_revenue}"}, {"{coupon}"}, {"{event_type}"})
              </Label>
              <Input
                id="s2s-template"
                value={postbackTemplate}
                onChange={(e) => setPostbackTemplate(e.target.value)}
                className="font-mono text-xs"
              />
            </div>
            <div className="flex flex-col justify-end gap-2">
              <div className="flex items-center justify-between rounded-md border px-3 py-2">
                <span className="font-medium">Auto-Send Chargeback Clawbacks</span>
                <Switch checked={clawbackEnabled} onCheckedChange={setClawbackEnabled} />
              </div>
            </div>
          </div>

          <div className="rounded-md border bg-muted/30 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Live Interpolated Postback Preview
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant={testClawbackMode ? "outline" : "default"}
                  className="h-7 text-[11px]"
                  onClick={() => setTestClawbackMode(false)}
                >
                  Purchase (+$549)
                </Button>
                <Button
                  size="sm"
                  variant={testClawbackMode ? "destructive" : "outline"}
                  className="h-7 text-[11px]"
                  onClick={() => setTestClawbackMode(true)}
                >
                  Chargeback Clawback (-$549)
                </Button>
                <Button size="sm" variant="secondary" className="h-7 gap-1 text-[11px]" onClick={handleTestPostback}>
                  <Send className="h-3 w-3" />
                  Fire Test S2S
                </Button>
              </div>
            </div>
            <code className="block break-all rounded bg-background p-2 font-mono text-[11px] text-foreground">
              {resolvedPostbackUrl}
            </code>
          </div>
        </CardContent>
      </Card>

      {/* Canonical 5-Step Wizard Modal */}
      <UnifiedConnectorWizard
        provider={wizardProvider}
        allProviders={providers}
        onClose={() => setWizardProvider(null)}
      />
    </div>
  );
}
