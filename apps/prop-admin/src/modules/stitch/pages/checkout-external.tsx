"use client";

/**
 * External Integration — Stitch conversion (view-id: `checkout-external`)
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

const TENANT_OPTIONS = [
  { id: "tnt_104", name: "Alpha Capital Media", tag: "#TNT-104" },
  { id: "tnt_108", name: "Zurich Apex Desk", tag: "#TNT-108" },
  { id: "tnt_112", name: "Meridian Prop Capital", tag: "#TNT-112" },
];

const EVENT_CARDS = [
  {
    id: "checkout.session.completed",
    badge: "CRITICAL",
    badgeCls: "bg-error-container text-error",
    desc: "Fires immediately when trader payment settles. Provisions MT5/DXTrade evaluation account credentials.",
    metaLeft: "Avg latency: 42ms",
  },
  {
    id: "checkout.session.expired",
    badge: "LIFECYCLE",
    badgeCls: "bg-surface-container-high text-on-surface-variant",
    desc: "Fires when trader abandons checkout session or 30-minute reservation TTL expires.",
    metaLeft: "TTL: 1,800 sec",
  },
  {
    id: "checkout.refund.issued",
    badge: "FINANCIAL",
    badgeCls: "bg-tertiary-fixed text-on-tertiary-container",
    desc: "Dispatches when full or partial fee refund is authorized by desk compliance.",
    metaLeft: "Requires Audit ID",
  },
  {
    id: "checkout.dispute.opened",
    badge: "CHARGEBACK RISK",
    badgeCls: "bg-error-container text-error",
    desc: "Immediate alert when acquiring bank registers inquiry or RDR chargeback defense notice.",
    metaLeft: "Disables MT5 credentials",
  },
];

const SIM_TRADERS = [
  { name: "Elena Althaus", email: "elena.althaus@alphacapital.com", sku: "Two-Phase $100k Pro (TERRA-2P-100K)", amount: "$540.00 USD ($54000 cents)", cents: 54000, tx: "tx_ext_sim_948102" },
  { name: "Julian Mercer", email: "j.mercer@zurichquant.ch", sku: "Instant Funded $200k (TERRA-IF-200K)", amount: "$980.00 USD ($98000 cents)", cents: 98000, tx: "tx_ext_sim_948291" },
  { name: "Nadia Vance", email: "n.vance@apexdesk.io", sku: "One-Phase $50k Scalper (TERRA-1P-50K)", amount: "$295.00 USD ($29500 cents)", cents: 29500, tx: "tx_ext_sim_948407" },
];

export function CheckoutExternalStitchPage() {
  const { navigate } = usePlatform();
  const [so0, setSo0] = React.useState(false);
  const [so1, setSo1] = React.useState(false);
  const [tenantIdx, setTenantIdx] = React.useState(0);
  const [tenantMenuOpen, setTenantMenuOpen] = React.useState(false);
  const [devToolsOpen, setDevToolsOpen] = React.useState(false);
  const [payloadExpanded, setPayloadExpanded] = React.useState(true);
  const [ingressDisabled, setIngressDisabled] = React.useState(false);
  const [testVerified, setTestVerified] = React.useState(false);

  const [ingressUrl, setIngressUrl] = React.useState("https://pay.alphacapitalmedia.com/checkout/session/v2");
  const [successUrl, setSuccessUrl] = React.useState("https://app.alphacapital.com/orders/success?session_id={CHECKOUT_SESSION_ID}");
  const [cancelUrl, setCancelUrl] = React.useState("https://alphacapital.com/challenges/cancel");
  const [processingUrl, setProcessingUrl] = React.useState("https://alphacapital.com/challenges/processing");
  const [showApiKey, setShowApiKey] = React.useState(false);
  const [showSecretKey, setShowSecretKey] = React.useState(false);
  const [secretKey, setSecretKey] = React.useState("whsec_live_8c41d0f9b2e74a1830c9d2b51a7f3e60");
  const [ipAllowlist, setIpAllowlist] = React.useState("198.51.100.24/29, 203.0.113.15, 192.0.2.88");
  const [timeoutSec, setTimeoutSec] = React.useState("8s");
  const [autoRetry, setAutoRetry] = React.useState(true);
  const [activeEvents, setActiveEvents] = React.useState<string[]>(EVENT_CARDS.map((e) => e.id));

  const [simEvent, setSimEvent] = React.useState("checkout.session.completed");
  const [simTraderIdx, setSimTraderIdx] = React.useState(0);
  const [dispatchMode, setDispatchMode] = React.useState<"live" | "dry">("live");
  const [protocolMode, setProtocolMode] = React.useState<"graceful" | "hard">("graceful");
  const [justification, setJustification] = React.useState(
    "Upstream External Store Maintenance & CMS Upgrade (WooCommerce / Shopify)",
  );
  const [operatorNotes, setOperatorNotes] = React.useState(
    "Temporarily pausing external webhook ingress during scheduled WooCommerce 9.0 database migration and edge gateway certificate rotation. Expected downtime: ~45m.",
  );
  const [attested, setAttested] = React.useState(true);

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));
  useEscapeKey(devToolsOpen, () => setDevToolsOpen(false));
  useEscapeKey(tenantMenuOpen, () => setTenantMenuOpen(false));

  const tenant = TENANT_OPTIONS[tenantIdx];
  const simTrader = SIM_TRADERS[simTraderIdx];
  const apiKeyValue = "td_live_apk_94a821e04c810d72f9104b892019ff2a";
  const webhookIngressUrl = `https://api.terradesk.com/v1/webhooks/checkout/${tenant.id}`;
  const checklistReadyCount = 3 + (testVerified ? 1 : 0);
  const checklistPct = testVerified ? 100 : 75;

  const copyText = async (label: string, val: string) => {
    try {
      await navigator.clipboard?.writeText(val);
    } catch {
      /* ignore */
    }
    toast({ title: `${label} copied`, description: val });
  };

  const handleDownloadPostman = () => {
    const collection = {
      info: {
        name: `TerraDesk External Checkout (${tenant.name})`,
        schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
      },
      item: [
        {
          name: "Dispatch Webhook Settlement",
          request: {
            method: "POST",
            url: webhookIngressUrl,
            header: [
              { key: "Content-Type", value: "application/json" },
              { key: "X-TerraDesk-Signature-256", value: "t=1716041289,v1=sample_hmac" },
            ],
          },
        },
      ],
    };
    const blob = new Blob([JSON.stringify(collection, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `terradesk-checkout-${tenant.id}.postman_collection.json`;
    a.click();
    URL.revokeObjectURL(url);
    setDevToolsOpen(false);
    toast({ title: "Postman Collection downloaded", description: `${tenant.name} ingress endpoints saved.` });
  };

  const handleRegenerateSecret = () => {
    const rand = Math.random().toString(16).slice(2, 14) + Math.random().toString(16).slice(2, 14);
    setSecretKey(`whsec_live_${rand}`);
    recordAudit({
      action: "Regenerated external checkout HMAC secret",
      entity: "checkout-external",
      entityId: tenant.id,
      severity: "warning",
      summary: `Rotated HMAC-SHA256 signing secret for ${tenant.name}`,
    });
    toast({ title: "Signing secret regenerated", description: "HSM vault rotated webhook HMAC key." });
  };

  const toggleEvent = (id: string) => {
    setActiveEvents((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const handleSaveConfig = () => {
    recordAudit({
      action: "Saved external checkout configuration",
      entity: "checkout-external",
      entityId: tenant.id,
      summary: `Updated ingress URL (${ingressUrl}), timeout ${timeoutSec}, ${activeEvents.length} events subscribed`,
    });
    toast({
      title: "External checkout configuration saved",
      description: `${tenant.name} synced with ${activeEvents.length} webhook event listeners.`,
    });
  };

  const handleToggleIngressConfirm = () => {
    if (!attested) return;
    setIngressDisabled(true);
    setSo0(false);
    recordAudit({
      action: "Disabled external checkout ingress",
      entity: "checkout-external",
      entityId: tenant.id,
      severity: "warning",
      summary: `${protocolMode.toUpperCase()} termination (${justification}): ${operatorNotes}`,
    });
    toast({ title: "External ingress disabled", description: `${tenant.name} webhook listeners paused safely.` });
  };

  const handleReEnableIngress = () => {
    setIngressDisabled(false);
    recordAudit({
      action: "Re-enabled external checkout ingress",
      entity: "checkout-external",
      entityId: tenant.id,
      summary: `Restored STANDBY routing posture for ${tenant.name}`,
    });
    toast({ title: "External ingress restored", description: `${tenant.name} listeners are ready.` });
  };

  const handleSendTestWebhook = () => {
    setTestVerified(true);
    setSo1(false);
    recordAudit({
      action: "Verified synthetic webhook dispatch",
      entity: "checkout-external",
      entityId: tenant.id,
      summary: `Dispatched ${simEvent} (${dispatchMode}) to ${ingressUrl} -> HTTP 200 OK`,
    });
    toast({
      title: "Test webhook verified (200 OK)",
      description: `${simEvent} acknowledged by ${tenant.name} in 48ms.`,
    });
  };

  const curlSpec = `curl -X POST "${webhookIngressUrl}" \\\n  -H "Content-Type: application/json" \\\n  -H "X-TerraDesk-Event: ${simEvent}" \\\n  -H "X-TerraDesk-Signature-256: t=1716041289,v1=e3b0c44298fc1c14" \\\n  -d '{"event":"${simEvent}","account_id":"MT5-TEST-9921","amount":${simTrader.cents},"currency":"USD"}'`;

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="px-8 py-6 space-y-6 max-w-[1600px] mx-auto w-full">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-2">
            <div className="flex items-center gap-2.5 text-xs text-outline font-medium tracking-wide">
              <button type="button" onClick={() => navigate("overview")} className="hover:text-on-surface transition-colors cursor-pointer uppercase">
                OPERATIONS
              </button>
              <span className="text-muted-foreground/60 font-bold text-[10px]">/</span>
              <button type="button" onClick={() => navigate("checkout")} className="hover:text-on-surface transition-colors cursor-pointer uppercase">
                CHECKOUT &amp; PAYMENTS
              </button>
              <span className="text-muted-foreground/60 font-bold text-[10px]">/</span>
              <span className="text-on-surface font-semibold">EXTERNAL CHECKOUT INTEGRATION</span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-secondary-container/70 text-on-secondary-container text-[11px] font-semibold tracking-wider">
                <span className="relative flex h-2 w-2">
                  {!ingressDisabled && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-tertiary opacity-75"></span>}
                  <span className={`relative inline-flex rounded-full h-2 w-2 ${ingressDisabled ? "bg-error" : "bg-tertiary"}`}></span>
                </span>
                <span>
                  ROUTE POSTURE: {ingressDisabled ? "DISABLED (QUARANTINED)" : "STANDBY (PRE-CONFIGURED)"} · ED25519 &amp; HMAC-SHA256
                </span>
              </div>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setTenantMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface-container-high text-on-surface text-xs font-medium cursor-pointer hover:bg-surface-container-highest transition-colors"
                >
                  <PortalIcon name="domain" className="text-[16px] text-primary" />
                  <span>
                    {tenant.name} (<span className="font-mono text-[11px] text-outline">{tenant.tag}</span>)
                  </span>
                  <PortalIcon name="expand_more" className="text-[14px] text-outline" />
                </button>
                {tenantMenuOpen && (
                  <div className="absolute end-0 mt-2 w-60 bg-surface-container-lowest rounded-xl shadow-xl py-1.5 z-30 border border-border/20">
                    {TENANT_OPTIONS.map((t, idx) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setTenantIdx(idx);
                          setTenantMenuOpen(false);
                          toast({ title: "Tenant context switched", description: `${t.name} (${t.tag})` });
                        }}
                        className={`w-full text-left px-3.5 py-2 text-xs hover:bg-surface-container flex items-center justify-between cursor-pointer ${
                          idx === tenantIdx ? "font-bold text-primary" : "text-on-surface"
                        }`}
                      >
                        <span>{t.name}</span>
                        <span className="font-mono text-[10px] text-outline">{t.tag}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-xl p-6 shadow-sm flex flex-col xl:flex-row xl:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-primary-fixed flex items-center justify-center text-primary shrink-0 shadow-sm">
                <PortalIcon name="open_in_new" className="text-[26px]" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-3">
                  <h1 className="text-2xl font-headline font-bold text-on-surface tracking-tight">External Checkout Integration</h1>
                  <span className="px-2 py-0.5 rounded-md bg-surface-container-high text-[11px] font-mono text-outline font-semibold tracking-wide">VIEW: checkout-external</span>
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed max-w-3xl">
                  Configure headless checkout funnels, cryptographic webhook secrets, trader return ingress endpoints, and real-time subscription signatures.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <div className="relative" id="dev-tools-wrapper">
                <button
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container text-xs font-semibold text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer"
                  id="dev-tools-btn"
                  type="button"
                  onClick={() => setDevToolsOpen((v) => !v)}
                >
                  <PortalIcon name="terminal" className="text-[17px] text-outline" />
                  <span>Developer Tools</span>
                  <PortalIcon name="arrow_drop_down" className="text-[15px] text-outline" />
                </button>
                {devToolsOpen && (
                  <div className="absolute end-0 mt-2 w-60 bg-surface-container-lowest rounded-xl shadow-xl py-2 z-30 border border-border/20" id="dev-tools-menu">
                    <button
                      className="w-full text-start px-4 py-2.5 text-xs text-on-surface hover:bg-surface-container flex items-center gap-2.5 transition-colors cursor-pointer"
                      type="button"
                      onClick={handleDownloadPostman}
                    >
                      <PortalIcon name="download" className="text-[16px] text-primary" />
                      <span>Download Postman Collection</span>
                    </button>
                    <button
                      className="w-full text-start px-4 py-2.5 text-xs text-on-surface hover:bg-surface-container flex items-center gap-2.5 transition-colors cursor-pointer"
                      type="button"
                      onClick={() => {
                        setDevToolsOpen(false);
                        void copyText("cURL ingress spec", curlSpec);
                      }}
                    >
                      <PortalIcon name="content_copy" className="text-[16px] text-primary" />
                      <span>Copy cURL Ingress Spec</span>
                    </button>
                    <div className="h-[1px] bg-surface-container my-1"></div>
                    <button
                      className="w-full text-start px-4 py-2 text-xs text-outline hover:text-on-surface hover:bg-surface-container flex items-center gap-2.5 transition-colors cursor-pointer"
                      type="button"
                      onClick={() => navigate("help-module-detail")}
                    >
                      <PortalIcon name="menu_book" className="text-[16px]" />
                      <span>API Reference Docs</span>
                    </button>
                  </div>
                )}
              </div>
              {ingressDisabled ? (
                <button
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary/15 hover:bg-primary/25 text-primary text-xs font-semibold transition-colors cursor-pointer"
                  type="button"
                  onClick={handleReEnableIngress}
                >
                  <PortalIcon name="power_settings_new" className="text-[17px]" />
                  <span>Re-enable External Ingress</span>
                </button>
              ) : (
                <button
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-error-container/60 hover:bg-error-container text-error text-xs font-semibold transition-colors cursor-pointer"
                  type="button"
                  onClick={() => setSo0(true)}
                >
                  <PortalIcon name="power_settings_new" className="text-[17px]" />
                  <span>Disable External Ingress...</span>
                </button>
              )}
              <button
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-[#3d694a] text-primary-foreground text-xs font-bold shadow-md shadow-primary/20 transition-all cursor-pointer"
                type="button"
                onClick={handleSaveConfig}
              >
                <PortalIcon name="check_circle" className="text-[18px]" />
                <span>Save Configuration</span>
              </button>
            </div>
          </div>

          <div className="rounded-xl p-4 bg-tertiary-fixed/30 text-on-surface flex items-start sm:items-center justify-between gap-4 shadow-sm">
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-tertiary text-on-tertiary flex items-center justify-center shrink-0">
                <PortalIcon name="info" className="text-[20px]" />
              </div>
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold tracking-wide uppercase text-on-tertiary-container">Built-In Platform Checkout Active</span>
                  <span className="inline-block w-1.5 h-1.5 rounded-full bg-tertiary"></span>
                  <span className="text-xs text-muted-foreground font-medium">Safe Mode Config</span>
                </div>
                <p className="text-xs text-on-secondary-container leading-normal">
                  Built-In Platform Checkout is currently <strong>ACTIVE</strong>. Pre-configuration of your external funnel is permitted and will not impact live trader checkouts until mode switch is confirmed in Checkout Overview.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate("checkout")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-lowest/80 hover:bg-surface-container-lowest text-xs font-bold text-on-surface shrink-0 transition-colors shadow-sm cursor-pointer"
            >
              <span>View Active Routing Cascades</span>
              <PortalIcon name="arrow_outward" className="text-[15px]" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 space-y-6">
              <div className="bg-surface-container-lowest rounded-xl p-6 shadow-sm space-y-5">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-surface-container-high flex items-center justify-center text-primary">
                      <PortalIcon name="call_made" className="text-[20px]" />
                    </div>
                    <div>
                      <h2 className="text-base font-headline font-bold text-on-surface">Outbound — Where Traders Pay</h2>
                      <p className="text-xs text-muted-foreground">The destination checkout URL hosted on your headless web store, mobile app, or WooCommerce/Shopify funnel.</p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-surface-container text-[11px] font-semibold text-outline">OUTBOUND HOOK</span>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-on-surface uppercase tracking-wider">
                    Checkout Ingress URL <span className="text-error">*</span>
                  </label>
                  <div className="relative flex items-center">
                    <PortalIcon name="lock" className="absolute start-3.5 text-[17px] text-outline" />
                    <input
                      className="w-full ps-10 pe-24 py-2.5 rounded-xl bg-surface-container-low text-xs font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                      spellCheck={false}
                      type="url"
                      value={ingressUrl}
                      onChange={(e) => setIngressUrl(e.target.value)}
                    />
                    <span className="absolute end-3 inline-flex items-center gap-1 text-[11px] font-bold text-primary px-2 py-0.5 bg-primary-fixed/50 rounded-md">
                      <PortalIcon name="verified" className="text-[13px]" />
                      HTTPS TLS 1.3
                    </span>
                  </div>
                  <p className="text-[11px] text-outline">
                    Client redirect payload will append <code className="bg-surface-container px-1 py-0.5 rounded text-on-surface">?intent_id=&#123;ID&#125;&amp;tenant={tenant.id}&amp;sig=&#123;ED25519&#125;</code> automatically.
                  </p>
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-outline block">Trader Callback Destinations</span>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-on-surface flex items-center gap-1">
                        <PortalIcon name="check_circle" className="text-[14px] text-primary" />
                        <span>Success URL</span>
                      </label>
                      <input
                        className="w-full px-3 py-2 rounded-xl bg-surface-container-low text-[11px] font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40"
                        type="text"
                        value={successUrl}
                        onChange={(e) => setSuccessUrl(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-on-surface flex items-center gap-1">
                        <PortalIcon name="cancel" className="text-[14px] text-muted-foreground" />
                        <span>Cancel URL</span>
                      </label>
                      <input
                        className="w-full px-3 py-2 rounded-xl bg-surface-container-low text-[11px] font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40"
                        type="text"
                        value={cancelUrl}
                        onChange={(e) => setCancelUrl(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-on-surface flex items-center gap-1">
                        <PortalIcon name="schedule" className="text-[14px] text-tertiary" />
                        <span>Processing / Pending URL</span>
                      </label>
                      <input
                        className="w-full px-3 py-2 rounded-xl bg-surface-container-low text-[11px] font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40"
                        type="text"
                        value={processingUrl}
                        onChange={(e) => setProcessingUrl(e.target.value)}
                      />
                    </div>
                  </div>
                </div>

                <div className="h-[1px] bg-surface-container"></div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <label className="text-xs font-bold text-on-surface uppercase tracking-wider block">Platform Client API Key (Outbound Authorization)</label>
                      <span className="text-[11px] text-outline">Used by your server to initiate signed trader checkout tokens.</span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-surface-container-high text-[10px] font-mono text-outline uppercase font-semibold">Live Production</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        className="w-full ps-3.5 pe-10 py-2.5 rounded-xl bg-surface-container-low text-xs font-mono text-on-surface select-all cursor-text focus:outline-none"
                        id="api-key-input"
                        readOnly
                        type={showApiKey ? "text" : "password"}
                        value={apiKeyValue}
                      />
                      <button
                        className="absolute end-3 top-2.5 text-outline hover:text-on-surface transition-colors cursor-pointer"
                        id="toggle-api-key"
                        title="Toggle visibility"
                        type="button"
                        onClick={() => setShowApiKey((v) => !v)}
                      >
                        <PortalIcon name={showApiKey ? "visibility_off" : "visibility"} className="text-[18px]" />
                      </button>
                    </div>
                    <button
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-surface-container text-xs font-semibold text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer"
                      type="button"
                      onClick={() => void copyText("Client API Key", apiKeyValue)}
                    >
                      <PortalIcon name="content_copy" className="text-[16px] text-primary" />
                      <span>Copy Key</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="bg-surface-container-lowest rounded-xl p-6 shadow-sm space-y-5">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-surface-container-high flex items-center justify-center text-primary">
                      <PortalIcon name="webhook" className="text-[20px]" />
                    </div>
                    <div>
                      <h2 className="text-base font-headline font-bold text-on-surface">Inbound — What Your System Tells TerraDesk</h2>
                      <p className="text-xs text-muted-foreground">Ingress webhook endpoint and cryptographic verification parameters for receiving asynchronous settlement events.</p>
                    </div>
                  </div>
                  <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${ingressDisabled ? "bg-error-container text-error" : "bg-primary-fixed/50 text-primary"}`}>
                    {ingressDisabled ? "INGRESS PAUSED" : "INGRESS ACTIVE"}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-on-surface uppercase tracking-wider">Platform Webhook Ingress URL (Send Callbacks Here)</label>
                    <div className="flex items-center gap-1.5 text-primary text-[11px] font-semibold">
                      <PortalIcon name="verified_user" className="text-[15px]" />
                      <span>SSL/TLS 1.3 Verified Gateway</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low text-xs font-mono font-semibold text-on-surface select-all cursor-text focus:outline-none"
                        readOnly
                        type="text"
                        value={webhookIngressUrl}
                      />
                    </div>
                    <button
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-surface-container text-xs font-semibold text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer"
                      type="button"
                      onClick={() => void copyText("Webhook Ingress URL", webhookIngressUrl)}
                    >
                      <PortalIcon name="content_copy" className="text-[16px] text-primary" />
                      <span>Copy Ingress URL</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-on-surface uppercase tracking-wider">HMAC-SHA256 Signing Secret (Payload Signature Check)</label>
                    <span className="text-[11px] font-mono text-outline">Stored in HSM Vault</span>
                  </div>
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <div className="relative flex-1 w-full">
                      <input
                        className="w-full ps-3.5 pe-10 py-2.5 rounded-xl bg-surface-container-low text-xs font-mono text-on-surface select-all cursor-text focus:outline-none"
                        id="secret-key-input"
                        readOnly
                        type={showSecretKey ? "text" : "password"}
                        value={secretKey}
                      />
                      <button
                        className="absolute end-3 top-2.5 text-outline hover:text-on-surface transition-colors cursor-pointer"
                        id="toggle-secret-key"
                        title="Toggle visibility"
                        type="button"
                        onClick={() => setShowSecretKey((v) => !v)}
                      >
                        <PortalIcon name={showSecretKey ? "visibility_off" : "visibility"} className="text-[18px]" />
                      </button>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-surface-container text-xs font-semibold text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer"
                        type="button"
                        onClick={() => void copyText("HMAC signing secret", secretKey)}
                      >
                        <PortalIcon name="content_copy" className="text-[16px] text-primary" />
                        <span>Copy Secret</span>
                      </button>
                      <button
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-xs font-semibold text-muted-foreground hover:text-on-surface transition-colors cursor-pointer"
                        title="Regenerating invalidates in-flight webhooks"
                        type="button"
                        onClick={handleRegenerateSecret}
                      >
                        <PortalIcon name="sync" className="text-[16px]" />
                        <span>Regenerate Secret</span>
                      </button>
                    </div>
                  </div>
                  <p className="text-[11px] text-outline flex items-center gap-1">
                    <PortalIcon name="info" className="text-[14px] text-muted-foreground" />
                    TerraDesk expects the header <code className="bg-surface-container px-1 py-0.5 rounded text-on-surface">X-TerraDesk-Signature-256: t=&#123;UNIX_TIMESTAMP&#125;,v1=&#123;HMAC_HASH&#125;</code> on every callback.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-on-surface uppercase tracking-wider">Permitted Origin IP Allowlist (CIDR notation)</label>
                    <span className="text-[11px] text-outline">Optional • Ingress Firewall Layer</span>
                  </div>
                  <textarea
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low text-xs font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 leading-relaxed resize-none"
                    rows={2}
                    value={ipAllowlist}
                    onChange={(e) => setIpAllowlist(e.target.value)}
                  />
                  <p className="text-[11px] text-outline">Restrict webhook reception to specific static IP ranges from payment processors or your cloud proxy gateway.</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-on-surface uppercase tracking-wider">Ingress Verification Timeout</label>
                    <div className="relative">
                      <select
                        className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low text-xs font-medium text-on-surface appearance-none focus:outline-none focus:ring-2 focus:ring-primary/40 cursor-pointer"
                        value={timeoutSec}
                        onChange={(e) => setTimeoutSec(e.target.value)}
                      >
                        <option value="3s">3s (High-Frequency Low Latency)</option>
                        <option value="8s">8s (Recommended — Institutional Balanced)</option>
                        <option value="15s">15s (Standard Enterprise)</option>
                        <option value="30s">30s (Extended Grace Period)</option>
                      </select>
                      <PortalIcon name="unfold_more" className="text-[18px] text-outline absolute end-3 top-2.5 pointer-events-none" />
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-surface-container-low flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-on-surface">Auto-Retry Exponential Backoff</span>
                        <span className="px-1.5 py-0.2 rounded bg-primary-fixed/70 text-primary text-[10px] font-bold">
                          {autoRetry ? "Enabled" : "Paused"}
                        </span>
                      </div>
                      <p className="text-[11px] text-outline leading-tight">Retries failed webhooks 5 times over 4 hours (5m, 15m, 1h, 2h, 4h).</p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer mt-0.5 shrink-0">
                      <input
                        checked={autoRetry}
                        onChange={(e) => setAutoRetry(e.target.checked)}
                        className="sr-only peer"
                        type="checkbox"
                      />
                      <div className="w-9 h-5 bg-surface-variant peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary"></div>
                    </label>
                  </div>
                </div>
              </div>

              <div className="bg-surface-container-lowest rounded-xl p-6 shadow-sm space-y-5">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-surface-container-high flex items-center justify-center text-primary">
                      <PortalIcon name="notifications_active" className="text-[20px]" />
                    </div>
                    <div>
                      <h2 className="text-base font-headline font-bold text-on-surface">Subscribed Webhook Events</h2>
                      <p className="text-xs text-muted-foreground">Select the transactional lifecycle events dispatched to your external webhook listeners.</p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-surface-container text-[11px] font-semibold text-outline">
                    {activeEvents.length} OF {EVENT_CARDS.length} ACTIVE
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {EVENT_CARDS.map((card) => {
                    const enabled = activeEvents.includes(card.id);
                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => toggleEvent(card.id)}
                        className={`p-4 rounded-xl text-left transition-all cursor-pointer flex flex-col justify-between space-y-3 ${
                          enabled
                            ? "bg-surface-container-low/70 hover:bg-surface-container-low ring-1 ring-primary/20"
                            : "bg-surface-container-low/30 opacity-65 hover:opacity-100"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 w-full">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-xs font-bold text-on-surface">{card.id}</span>
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide ${card.badgeCls}`}>
                                {card.badge}
                              </span>
                            </div>
                            <p className="text-xs text-muted-foreground leading-relaxed">{card.desc}</p>
                          </div>
                          <div
                            className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                              enabled ? "bg-primary text-primary-foreground" : "bg-surface-container-highest text-muted-foreground"
                            }`}
                          >
                            <PortalIcon name={enabled ? "check" : "add"} className="text-[16px]" />
                          </div>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-outline pt-2 w-full">
                          <span>{card.metaLeft}</span>
                          <span className={`font-semibold ${enabled ? "text-primary" : "text-muted-foreground"}`}>
                            {enabled ? "Subscribed" : "Paused"}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="lg:col-span-4 space-y-6">
              <div className="bg-surface-container-lowest rounded-xl p-6 shadow-sm space-y-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-headline font-bold text-on-surface">External Funnel Checklist</h3>
                  <span className="px-2.5 py-0.5 rounded-full bg-primary-fixed/60 text-primary text-[11px] font-bold tracking-wide">
                    {checklistReadyCount} OF 4 READY ({checklistPct}%)
                  </span>
                </div>
                <div className="w-full bg-surface-container-high rounded-full h-2 overflow-hidden">
                  <div className="bg-primary h-2 rounded-full transition-all duration-500" style={{ width: `${checklistPct}%` }}></div>
                </div>
                <div className="space-y-3 pt-1">
                  <div className="flex items-start gap-3 p-2.5 rounded-xl bg-surface-container-low/70">
                    <div className="w-5 h-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0 mt-0.5">
                      <PortalIcon name="check" className="text-[14px]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-on-surface truncate">Checkout Ingress URL Configured</span>
                        <span className="text-[10px] text-primary font-bold">Passed</span>
                      </div>
                      <span className="text-[11px] font-mono text-outline truncate block">{ingressUrl}</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 p-2.5 rounded-xl bg-surface-container-low/70">
                    <div className="w-5 h-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0 mt-0.5">
                      <PortalIcon name="check" className="text-[14px]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-on-surface truncate">Webhook Secret Exchanged</span>
                        <span className="text-[10px] text-primary font-bold">Passed</span>
                      </div>
                      <span className="text-[11px] font-mono text-outline truncate block">HMAC-SHA256 256-bit active</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 p-2.5 rounded-xl bg-surface-container-low/70">
                    <div className="w-5 h-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0 mt-0.5">
                      <PortalIcon name="check" className="text-[14px]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-on-surface truncate">Session Completion Subscribed</span>
                        <span className="text-[10px] text-primary font-bold">Passed</span>
                      </div>
                      <span className="text-[11px] font-mono text-outline truncate block">checkout.session.completed enabled</span>
                    </div>
                  </div>
                  <div className={`flex items-start gap-3 p-2.5 rounded-xl ${testVerified ? "bg-surface-container-low/70" : "bg-tertiary-fixed/20"}`}>
                    <div
                      className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                        testVerified ? "bg-primary text-primary-foreground" : "bg-tertiary text-on-tertiary"
                      }`}
                    >
                      <PortalIcon name={testVerified ? "check" : "hourglass_empty"} className="text-[14px]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-on-surface truncate">End-to-End Test Event Verified</span>
                        <span className={`text-[10px] font-bold ${testVerified ? "text-primary" : "text-tertiary"}`}>
                          {testVerified ? "Passed" : "Pending"}
                        </span>
                      </div>
                      <span className="text-[11px] text-muted-foreground truncate block">
                        {testVerified ? `Acknowledged ${simEvent} (HTTP 200)` : "Awaiting test webhook dispatch verification"}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-surface-container-high/60 space-y-3">
                  <button
                    className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-primary hover:bg-[#3d694a] text-primary-foreground font-bold text-xs shadow-md shadow-primary/20 transition-all cursor-pointer"
                    id="send-test-btn"
                    type="button"
                    onClick={() => setSo1(true)}
                  >
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-on-primary opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-on-primary"></span>
                    </span>
                    <span>Send Test Webhook Event ⚡</span>
                  </button>
                  <p className="text-[11px] text-muted-foreground leading-snug text-center">
                    Dispatches a synthetic <code className="text-on-surface font-mono text-[10px] bg-surface-container px-1 rounded">{simEvent}</code> event to your ingress server to verify Ed25519 signature.
                  </p>
                </div>
                <div className="space-y-2">
                  <button
                    className="w-full flex items-center justify-between text-xs font-bold text-muted-foreground hover:text-on-surface transition-colors py-1 cursor-pointer"
                    id="toggle-payload-btn"
                    type="button"
                    onClick={() => setPayloadExpanded((v) => !v)}
                  >
                    <span className="flex items-center gap-1.5">
                      <PortalIcon name="data_object" className="text-[16px]" />
                      <span>Payload Preview Schema</span>
                    </span>
                    <PortalIcon name={payloadExpanded ? "expand_less" : "expand_more"} className="text-[16px]" />
                  </button>
                  {payloadExpanded && (
                    <div className="rounded-xl bg-inverse-surface text-inverse-on-surface p-3.5 font-mono text-[11px] leading-relaxed overflow-x-auto shadow-inner" id="payload-preview">
                      <pre className="m-0 text-primary-fixed-dim">
{`{
  "event": "${simEvent}",
  "account_id": "MT5-TEST-9921",
  "amount": ${simTrader.cents},
  "currency": "USD",
  "timestamp": 1711928400
}`}
                      </pre>
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-surface-container-lowest rounded-xl p-6 shadow-sm space-y-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-surface-container-high flex items-center justify-center text-primary">
                    <PortalIcon name="shield" className="text-[20px]" />
                  </div>
                  <div>
                    <h3 className="text-sm font-headline font-bold text-on-surface">Cryptographic Vault Specs</h3>
                    <span className="text-[11px] text-outline">Hardware-Enforced Security</span>
                  </div>
                </div>
                <div className="space-y-2.5 text-xs">
                  <div className="p-2.5 rounded-lg bg-surface-container-low flex flex-col gap-0.5">
                    <span className="text-[10px] font-bold text-outline uppercase tracking-wider">Algorithm</span>
                    <span className="font-mono text-on-surface font-semibold text-[11px]">HMAC-SHA256 / Ed25519 Dual Verification</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-surface-container-low flex flex-col gap-0.5">
                    <span className="text-[10px] font-bold text-outline uppercase tracking-wider">Signature Header</span>
                    <span className="font-mono text-on-surface font-semibold text-[11px]">X-TerraDesk-Signature-256</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-surface-container-low flex flex-col gap-0.5">
                    <span className="text-[10px] font-bold text-outline uppercase tracking-wider">Timestamp Tolerance</span>
                    <span className="font-mono text-on-surface font-semibold text-[11px]">±300 seconds (Replay attack defense)</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-surface-container-low flex flex-col gap-0.5">
                    <span className="text-[10px] font-bold text-outline uppercase tracking-wider">HSM Node</span>
                    <span className="font-mono text-on-surface font-semibold text-[11px]">LDN-HSM-VAULT-04 (Zero-plain-text storage)</span>
                  </div>
                </div>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => navigate("help-module-detail")}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:text-primary-foreground-fixed-variant transition-colors cursor-pointer"
                  >
                    <span>Read Integration Guide &amp; SDK Docs</span>
                    <PortalIcon name="arrow_outward" className="text-[15px]" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-surface-container-low text-center">
            <p className="text-xs text-muted-foreground leading-relaxed max-w-4xl mx-auto">
              <strong>SEC Rule 17a-4, SOC 2 Type II &amp; PCI-DSS SAQ-A Certified:</strong> Headless external checkout ingress maintains strict non-PCI custody while recording every signed webhook payload to tamper-evident WORM audit ledgers.
            </p>
          </div>
        </div>
      </div>

      {so0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto bg-black/55 backdrop-blur-sm"
          id="modalOverlay"
          onClick={() => setSo0(false)}
        >
          <div
            className="relative w-full max-w-[620px] bg-[#faf8f5] rounded-2xl shadow-2xl p-6 sm:p-7 space-y-5 text-on-surface"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-4">
              <div className="shrink-0 w-12 h-12 rounded-full bg-error-container/60 text-error flex items-center justify-center">
                <PortalIcon name="fmd_bad" className="text-[26px]" />
              </div>
              <div className="space-y-1.5 flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded bg-surface-container-high text-[10px] font-mono font-bold tracking-wider text-muted-foreground uppercase">
                    INGRESS GOVERNANCE // ACCESS SUSPENSION
                  </span>
                  <span className="text-[10px] font-mono font-bold text-tertiary">TENANT: {tenant.name.toUpperCase()} ({tenant.tag})</span>
                </div>
                <h2 className="text-lg sm:text-xl font-headline font-bold text-on-surface leading-snug">
                  Disable External Checkout Ingress &amp; Webhook Listeners?
                </h2>
                <p className="text-xs leading-relaxed text-on-surface-variant font-normal">
                  <span className="font-semibold text-error">Warning:</span> Disabling external checkout ingress will immediately stop TerraDesk from receiving order webhooks, processing purchase dispatches, and auto-provisioning trading challenge accounts from remote stores.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Ingress Termination Protocol</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="relative flex items-start gap-3 p-3 rounded-xl bg-surface-container-low hover:bg-surface-container cursor-pointer transition-colors shadow-sm">
                  <input
                    checked={protocolMode === "graceful"}
                    onChange={() => setProtocolMode("graceful")}
                    className="mt-0.5 text-primary accent-primary w-4 h-4 cursor-pointer"
                    name="protocol_mode"
                    type="radio"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                      Graceful Ingress Pause
                      <span className="text-[9px] px-1.5 py-0.2 rounded bg-primary/20 text-primary font-bold uppercase">Rec</span>
                    </div>
                    <p className="text-[11px] text-on-surface-variant leading-snug mt-0.5">
                      Stop new inbound sessions; allow a 15-minute drain window for in-progress cart webhooks.
                    </p>
                  </div>
                </label>
                <label className="relative flex items-start gap-3 p-3 rounded-xl bg-surface-container-low hover:bg-surface-container cursor-pointer transition-colors shadow-sm">
                  <input
                    checked={protocolMode === "hard"}
                    onChange={() => setProtocolMode("hard")}
                    className="mt-0.5 text-error accent-error w-4 h-4 cursor-pointer"
                    name="protocol_mode"
                    type="radio"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-on-surface">Immediate Hard Sever</div>
                    <p className="text-[11px] text-on-surface-variant leading-snug mt-0.5">
                      Drop webhook gateway socket connections immediately and reject all network packets.
                    </p>
                  </div>
                </label>
              </div>
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider" htmlFor="justificationReason">
                  Mandatory Operational Justification (Audited)
                </label>
                <div className="relative">
                  <select
                    className="w-full bg-surface-container-lowest text-xs font-medium text-on-surface rounded-xl px-3.5 py-2.5 pe-8 appearance-none focus:outline-none focus:ring-2 focus:ring-primary shadow-sm cursor-pointer"
                    id="justificationReason"
                    value={justification}
                    onChange={(e) => setJustification(e.target.value)}
                  >
                    <option>Upstream External Store Maintenance &amp; CMS Upgrade (WooCommerce / Shopify)</option>
                    <option>Emergency Circuit Breaker Triggered (High Anomaly Ingress Rate)</option>
                    <option>Upstream Merchant Account Rotation &amp; Risk Re-alignment</option>
                    <option>Payment Gateway Configuration Auditing (Annual Compliance Review)</option>
                    <option>Permanent Migration to Native TerraDesk Embedded Checkout</option>
                  </select>
                  <PortalIcon name="expand_more" className="absolute end-3 top-2.5 text-[18px] text-muted-foreground pointer-events-none" />
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider" htmlFor="operatorNotes">
                    Operator Log Notes
                  </label>
                  <span className="text-[10px] text-muted-foreground font-mono">SEC Rule 17a-4 Enforced</span>
                </div>
                <textarea
                  className="w-full bg-surface-container-lowest text-xs text-on-surface rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-primary shadow-sm resize-none font-body leading-relaxed"
                  id="operatorNotes"
                  rows={2}
                  value={operatorNotes}
                  onChange={(e) => setOperatorNotes(e.target.value)}
                />
              </div>
            </div>

            <div className="bg-surface-container-low rounded-xl p-3">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  checked={attested}
                  onChange={(e) => setAttested(e.target.checked)}
                  className="mt-0.5 w-4 h-4 text-primary accent-primary rounded cursor-pointer"
                  id="complianceAttestation"
                  type="checkbox"
                />
                <span className="text-[11px] leading-relaxed text-on-surface font-medium select-none">
                  <strong className="font-bold text-on-surface">Operator Attestation:</strong> I confirm I hold Level-4 Checkout Governance authority and understand that disabling external ingress is cryptographically signed and logged in the immutable WORM audit registry per SEC Rule 17a-4.
                </span>
              </label>
            </div>

            <div className="pt-4 border-t border-surface-container-high flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
              <div className="flex items-center gap-2">
                <PortalIcon name="verified_user" className="text-[16px] text-primary" />
                <div className="text-[11px] text-muted-foreground">
                  Operator: <strong className="text-on-surface font-semibold">Marcus Vance</strong> · CRO / Ops Principal (LD4 Node)
                </div>
              </div>
              <div className="flex items-center gap-2.5 justify-end">
                <button
                  className="px-4 py-2 rounded-xl text-xs font-bold text-on-surface-variant bg-surface-container hover:bg-surface-container-high transition-colors cursor-pointer"
                  type="button"
                  onClick={() => setSo0(false)}
                >
                  Cancel &amp; Keep Ingress Active
                </button>
                <button
                  disabled={!attested}
                  className="bg-[#c25e38] text-white hover:bg-[#b0532f] disabled:opacity-40 font-semibold px-5 py-2.5 rounded-xl shadow-sm text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                  id="confirmDisableBtn"
                  type="button"
                  onClick={handleToggleIngressConfirm}
                >
                  <span>Confirm &amp; Disable Ingress</span>
                  <PortalIcon name="block" className="text-[16px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {so1 && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]"
          onClick={() => setSo1(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[680px] h-full bg-[#faf8f5] shadow-[0_4px_30px_rgba(46,50,48,0.18)] flex flex-col overflow-hidden"
          >
            <div className="p-6 bg-[#faf8f5] shadow-[0_1px_0_rgba(231,227,220,0.8)] shrink-0">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-2.5">
                    <span className="bg-[#eef4f0] text-primary text-[11px] font-bold px-2.5 py-1 rounded-full uppercase tracking-wider flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-primary animate-ping"></span>
                      Integration Test Harness // Webhook Simulator
                    </span>
                    <span className="bg-secondary-container text-on-secondary-container text-[11px] font-semibold px-2.5 py-1 rounded-full flex items-center gap-1">
                      <PortalIcon name="lock" className="text-[13px] text-tertiary" />
                      ED25519 &amp; HMAC-SHA256 SIGNED
                    </span>
                  </div>
                  <h2 className="font-headline text-2xl font-bold text-on-surface tracking-tight">Dispatch Synthetic Webhook Event</h2>
                  <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed max-w-lg">
                    Simulate end-to-end asynchronous order ingestion and instant broker credential provisioning against your external webhook receiver endpoint.
                  </p>
                </div>
                <button
                  type="button"
                  className="w-9 h-9 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-all shrink-0 cursor-pointer"
                  id="closeSheetBtn"
                  onClick={() => setSo1(false)}
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div className="bg-surface-container-lowest rounded-2xl p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span className="flex items-center gap-1.5 uppercase font-bold tracking-wider text-[10px]">
                    <PortalIcon name="wifi_tethering" className="text-[15px] text-primary" />
                    Target Ingress Endpoint
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] bg-[#eef4f0] text-primary px-2.5 py-0.5 rounded-full font-semibold">
                    <PortalIcon name="shield" className="text-[13px]" />
                    TLS 1.3 Production Latch
                  </span>
                </div>
                <div className="flex items-center justify-between bg-surface-container-low p-3 rounded-xl">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-primary shrink-0 animate-pulse"></span>
                    <div className="font-mono text-xs font-semibold text-on-surface truncate">{ingressUrl}</div>
                  </div>
                  <span className="text-[11px] font-semibold text-primary shrink-0 ms-2">● Reachable (200 OK · 48ms latency)</span>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
                    <PortalIcon name="category" className="text-[16px] text-tertiary" />
                    Event Type &amp; Trigger Preset
                  </label>
                  <span className="text-[11px] text-muted-foreground">Select schema model</span>
                </div>
                <div className="grid grid-cols-1 gap-2.5">
                  {EVENT_CARDS.map((card) => {
                    const selected = simEvent === card.id;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => setSimEvent(card.id)}
                        className={`text-left cursor-pointer rounded-2xl p-3.5 transition-all flex items-start gap-3 relative overflow-hidden ${
                          selected ? "bg-[#f1f7f3] shadow-sm" : "bg-surface-container-lowest hover:bg-surface-container-low"
                        }`}
                      >
                        {selected && <div className="w-2 absolute start-0 top-0 bottom-0 bg-primary"></div>}
                        <div className={`mt-0.5 ${selected ? "text-primary" : "text-muted-foreground"}`}>
                          <PortalIcon name={selected ? "check_circle" : "radio_button_unchecked"} className="text-[20px]" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span className={`font-mono text-xs ${selected ? "font-bold text-primary" : "font-semibold text-on-surface"}`}>
                              {card.id}
                            </span>
                            {selected && (
                              <span className="text-[10px] font-bold uppercase tracking-wider bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                                Selected
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{card.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="bg-surface-container-lowest rounded-2xl p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
                    <PortalIcon name="tune" className="text-[16px] text-primary" />
                    Synthetic Payload Attributes
                  </label>
                  <button
                    type="button"
                    onClick={() => setSimTraderIdx((i) => (i + 1) % SIM_TRADERS.length)}
                    className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <PortalIcon name="refresh" className="text-[14px]" />
                    Re-randomize
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3.5">
                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold text-muted-foreground">Mock Trader Entity</span>
                    <div className="bg-surface-container-low px-3 py-2 rounded-xl text-xs font-medium text-on-surface truncate">{simTrader.name}</div>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold text-muted-foreground">Email Identity</span>
                    <div className="bg-surface-container-low px-3 py-2 rounded-xl text-xs font-mono text-on-surface truncate">{simTrader.email}</div>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold text-muted-foreground">Challenge Program SKU</span>
                    <div className="bg-surface-container-low px-3 py-2 rounded-xl text-xs font-semibold text-on-surface truncate">{simTrader.sku}</div>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold text-muted-foreground">Amount &amp; Currency</span>
                    <div className="bg-surface-container-low px-3 py-2 rounded-xl text-xs font-mono font-bold text-primary truncate">{simTrader.amount}</div>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold text-muted-foreground">Synthetic Tx ID</span>
                    <div className="bg-surface-container-low px-3 py-2 rounded-xl text-xs font-mono text-on-surface truncate">{simTrader.tx}</div>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold text-muted-foreground">Target Platform / Cluster</span>
                    <div className="bg-surface-container-low px-3 py-2 rounded-xl text-xs font-medium text-on-surface truncate">MetaTrader 5 (EU-Central-LD4)</div>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-on-surface uppercase tracking-wider">
                    <PortalIcon name="data_object" className="text-[16px] text-tertiary" />
                    Cryptographic Ingress Payload Preview
                  </div>
                  <button
                    type="button"
                    className="text-[11px] text-muted-foreground hover:text-on-surface flex items-center gap-1 font-medium cursor-pointer"
                    onClick={() => void copyText("Raw cURL", curlSpec)}
                  >
                    <PortalIcon name="content_copy" className="text-[14px]" />
                    Copy Raw cURL
                  </button>
                </div>
                <div className="bg-[#1e2320] text-[#d4dec9] rounded-2xl p-4 font-mono text-xs space-y-3 shadow-inner overflow-x-auto">
                  <div className="pb-3 text-[11px] text-[#909c8d] space-y-1 bg-black/20 p-3 rounded-lg">
                    <div><span className="text-[#c4a66a]">X-TerraDesk-Signature-256:</span> t=1716041289, v1=e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855</div>
                    <div><span className="text-[#c4a66a]">X-TerraDesk-Event:</span> {simEvent}</div>
                    <div><span className="text-[#c4a66a]">Content-Type:</span> application/json</div>
                  </div>
                  <pre className="leading-relaxed text-[11px] text-[#e3ece0] overflow-x-auto">
                    <code>
{`{
  "event": "${simEvent}",
  "event_id": "evt_sim_948102a",
  "created_at": 1716041289,
  "data": {
    "account_id": "MT5-TEST-9921",
    "customer": {
      "name": "${simTrader.name}",
      "email": "${simTrader.email}"
    },
    "amount": ${simTrader.cents},
    "currency": "USD",
    "status": "paid"
  }
}`}
                    </code>
                  </pre>
                </div>
              </div>

              <div className="bg-surface-container-lowest rounded-2xl p-5 shadow-sm space-y-3">
                <label className="text-xs font-bold text-on-surface uppercase tracking-wider block">Dispatch Mode Execution Strategy</label>
                <div className="space-y-3">
                  <label className="flex items-start gap-3 p-3 bg-surface-container-low rounded-xl cursor-pointer hover:bg-surface-container transition-colors">
                    <input
                      checked={dispatchMode === "live"}
                      onChange={() => setDispatchMode("live")}
                      className="mt-1 accent-primary"
                      name="simulation_mode"
                      type="radio"
                    />
                    <div>
                      <div className="text-xs font-bold text-on-surface">Live Dispatch &amp; Validate Ingress Response (Default)</div>
                      <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                        Sends HTTP POST packet to your configured webhook endpoint and waits up to 5000ms for HTTP 200 response with verification signature token.
                      </p>
                    </div>
                  </label>
                  <label className="flex items-start gap-3 p-3 bg-surface-container-low rounded-xl cursor-pointer hover:bg-surface-container transition-colors">
                    <input
                      checked={dispatchMode === "dry"}
                      onChange={() => setDispatchMode("dry")}
                      className="mt-1 accent-primary"
                      name="simulation_mode"
                      type="radio"
                    />
                    <div>
                      <div className="text-xs font-bold text-on-surface">Dry-Run / Local Syntax &amp; Hash Verification Only</div>
                      <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                        Verifies cryptographic Ed25519 hash against vault secrets without dispatching external network packet. Ideal for signature schema testing.
                      </p>
                    </div>
                  </label>
                </div>
              </div>
            </div>

            <div className="p-5 bg-surface-container-lowest shadow-[0_-1px_0_rgba(231,227,220,0.8)] shrink-0 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 min-w-0">
                <PortalIcon name="key" className="text-[18px] text-tertiary shrink-0" />
                <div className="truncate">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">HSM Signing Key</div>
                  <div className="text-xs font-mono font-medium text-on-surface truncate">LDN-HSM-VAULT-04 · HMAC Ready</div>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  className="bg-surface-container px-4 py-2.5 rounded-xl text-xs font-semibold text-on-surface hover:bg-surface-container-high transition-all cursor-pointer"
                  id="cancelBtn"
                  onClick={() => setSo1(false)}
                >
                  Cancel &amp; Close
                </button>
                <button
                  type="button"
                  className="bg-primary text-primary-foreground hover:bg-[#3d6749] font-semibold px-5 py-2.5 rounded-xl shadow-sm flex items-center gap-2 text-xs transition-all cursor-pointer"
                  id="dispatchBtn"
                  onClick={handleSendTestWebhook}
                >
                  <PortalIcon name="bolt" className="text-[16px]" />
                  <span>Send Test Webhook Event</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
