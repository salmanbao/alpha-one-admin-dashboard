"use client";

/**
 * PSP Onboarding Wizard — Stitch conversion (view-id: `checkout-psp-onboarding`)
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

type ConnectorId = "stripe" | "adyen" | "checkout" | "bitpay" | "nuvei" | "rapyd";

interface ConnectorOption {
  id: ConnectorId;
  badge: string;
  name: string;
  subtitle: string;
  treasury: string;
  status: string;
  defaultInstance: string;
}

const CONNECTORS: ConnectorOption[] = [
  {
    id: "stripe",
    badge: "S",
    name: "Stripe Direct",
    subtitle: "Card Acquiring & Apple/Google Pay Integration",
    treasury: "Direct settlement to Barclays Treasury Pool Alpha",
    status: "Active",
    defaultInstance: "Stripe Direct — EU Primary",
  },
  {
    id: "adyen",
    badge: "A",
    name: "Adyen Global",
    subtitle: "Global Omnichannel Acquiring & SEPA Rails",
    treasury: "Direct settlement to JPMC Amsterdam Pool",
    status: "Ready",
    defaultInstance: "Adyen Global — Institutional EU",
  },
  {
    id: "checkout",
    badge: "C",
    name: "Checkout.com",
    subtitle: "High-Authorization Card Processing & 3DS2",
    treasury: "Direct settlement to ClearBank London Pool",
    status: "Ready",
    defaultInstance: "Checkout.com — UK Prime",
  },
  {
    id: "bitpay",
    badge: "B",
    name: "BitPay Vault",
    subtitle: "USDC / USDT / BTC Instant Settlement Rail",
    treasury: "Direct settlement to Fireblocks MPC Vault",
    status: "Crypto",
    defaultInstance: "BitPay Vault — Stablecoin Desk",
  },
  {
    id: "nuvei",
    badge: "N",
    name: "Nuvei Native",
    subtitle: "Multi-Region APMs & LatAm/MENA Acquiring",
    treasury: "Direct settlement to Citibank Global Treasury",
    status: "Ready",
    defaultInstance: "Nuvei Native — Emerging Markets",
  },
  {
    id: "rapyd",
    badge: "R",
    name: "Rapyd Disb",
    subtitle: "Cross-Border Collect & Local FX Wallets",
    treasury: "Direct settlement to DBS Singapore Pool",
    status: "Beta",
    defaultInstance: "Rapyd Disb — APAC Corridor",
  },
];

interface PaymentMethodRule {
  id: string;
  icon: string;
  label: string;
  priority: string;
  enabled: boolean;
}

const INITIAL_METHODS: PaymentMethodRule[] = [
  { id: "cards", icon: "credit_card", label: "Visa & Mastercard", priority: "Priority 1", enabled: true },
  { id: "wallets", icon: "contactless", label: "Apple Pay & Google Pay", priority: "Priority 1", enabled: true },
  { id: "sepa", icon: "account_balance", label: "SEPA Direct Instant", priority: "Standby", enabled: false },
  { id: "amex", icon: "credit_score", label: "American Express Global", priority: "Priority 2", enabled: true },
];

export function CheckoutPspOnboardingStitchPage() {
  const { navigate } = usePlatform();
  const [so0, setSo0] = React.useState(false);
  const [step, setStep] = React.useState<1 | 2 | 3 | 4>(2);
  const [selectedConnectorId, setSelectedConnectorId] = React.useState<ConnectorId>("stripe");
  const [templatePickerOpen, setTemplatePickerOpen] = React.useState(false);

  const [instanceName, setInstanceName] = React.useState("Stripe Direct — EU Primary");
  const [protocol, setProtocol] = React.useState("Credit / Debit Card Acquiring (Direct API & Elements SDK)");
  const [pubKey, setPubKey] = React.useState("pk_live_51N9xTerradeskPrimaryKey");
  const [secretKey, setSecretKey] = React.useState("EXAMPLE_KEY_NOT_REAL");
  const [showSecret, setShowSecret] = React.useState(false);
  const [webhookSecret, setWebhookSecret] = React.useState("whsec_9410a8c2e7f4b1d90382e4a1");
  const [sandboxMode, setSandboxMode] = React.useState(false);
  const [zeroAuthPing, setZeroAuthPing] = React.useState(true);
  const [currencies, setCurrencies] = React.useState<string[]>(["USD", "EUR", "GBP", "CHF", "CAD", "AUD"]);
  const [addingCurrency, setAddingCurrency] = React.useState(false);
  const [newCurrency, setNewCurrency] = React.useState("");
  const [methods, setMethods] = React.useState<PaymentMethodRule[]>(INITIAL_METHODS);
  const [pingStatus, setPingStatus] = React.useState<"pending" | "failed" | "passed">("pending");

  const secretInputRef = React.useRef<HTMLInputElement | null>(null);

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(templatePickerOpen, () => setTemplatePickerOpen(false));

  const selectedConnector = CONNECTORS.find((c) => c.id === selectedConnectorId) ?? CONNECTORS[0];
  const webhookEndpoint = `https://edge.terradesk.trade/api/v1/webhooks/checkout/${selectedConnector.id}/tnt_alpha_eu`;

  const copyValue = async (label: string, val: string) => {
    try {
      await navigator.clipboard?.writeText(val);
    } catch {
      /* clipboard fallback */
    }
    toast({ title: `${label} copied`, description: val });
  };

  const selectConnector = (c: ConnectorOption) => {
    setSelectedConnectorId(c.id);
    setInstanceName(c.defaultInstance);
    setTemplatePickerOpen(false);
    setPingStatus("pending");
    toast({ title: "Gateway template switched", description: `${c.name} loaded into onboarding wizard.` });
  };

  const handleRemoveCurrency = (code: string) => {
    setCurrencies((prev) => prev.filter((item) => item !== code));
  };

  const handleAddCurrencySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newCurrency.trim().toUpperCase().slice(0, 5);
    if (!cleaned) return;
    if (!currencies.includes(cleaned)) {
      setCurrencies((prev) => [...prev, cleaned]);
      toast({ title: "Currency added", description: `${cleaned} enabled for ${selectedConnector.name}.` });
    }
    setNewCurrency("");
    setAddingCurrency(false);
  };

  const toggleMethod = (id: string) => {
    setMethods((prev) =>
      prev.map((m) =>
        m.id === id
          ? {
              ...m,
              enabled: !m.enabled,
              priority: !m.enabled ? "Priority 2" : "Standby",
            }
          : m,
      ),
    );
  };

  const handleTestPing = () => {
    const isInvalid = !secretKey.trim() || secretKey.trim() === "EXAMPLE_KEY_NOT_REAL" || secretKey.trim().length < 12;
    if (isInvalid) {
      setPingStatus("failed");
      setSo0(true);
      recordAudit({
        action: "PSP pre-flight ping rejected",
        entity: "psp-connector",
        entityId: selectedConnector.id,
        severity: "warning",
        summary: `${instanceName} failed key validation during pre-flight ping`,
      });
      return;
    }
    setPingStatus("passed");
    setSo0(false);
    recordAudit({
      action: "PSP pre-flight ping passed",
      entity: "psp-connector",
      entityId: selectedConnector.id,
      summary: `${instanceName} verified HMAC key syntax and LD4 webhook echo (14.2ms)`,
    });
    toast({
      title: "Pre-flight ping passed (200 OK)",
      description: `${instanceName} is HSM anchored and reachable across LD4.`,
    });
  };

  const handleRetryWithSandboxCredential = () => {
    setSecretKey("sk_test_51N9xTerradeskRotatedVault8842");
    setSo0(false);
    setPingStatus("passed");
    recordAudit({
      action: "Rotated PSP credential and re-verified ping",
      entity: "psp-connector",
      entityId: selectedConnector.id,
      summary: `Updated restricted secret key for ${instanceName} and passed pre-flight handshake`,
    });
    toast({
      title: "Credentials updated & ping passed",
      description: `${instanceName} passed HSM validation on retry.`,
    });
  };

  const handleDownloadDebugLogs = () => {
    const payload = {
      incidentId: "#INC-PSP-94102-AUTH",
      connector: selectedConnector.name,
      instanceName,
      protocol,
      webhookEndpoint,
      sandboxMode,
      zeroAuthPing,
      pingStatus,
      probes: [
        { check: "DNS & Route Resolution", status: "200 OK", latencyMs: 1.8 },
        { check: "Publishable Client Key Format", status: "Validated", pubKey },
        {
          check: "Restricted Secret Key Auth",
          status: pingStatus === "passed" ? "200 OK" : "FAILED (HTTP 401)",
          secretPrefix: secretKey.slice(0, 8),
        },
        { check: "Webhook Challenge Echo", status: pingStatus === "passed" ? "200 OK" : "TIMED OUT" },
      ],
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `psp-diagnostics-${selectedConnector.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Debug log downloaded", description: `psp-diagnostics-${selectedConnector.id}.json` });
  };

  const handleSaveDraft = () => {
    try {
      window.localStorage.setItem(
        "pfaas:pspOnboardingDraft",
        JSON.stringify({
          step,
          selectedConnectorId,
          instanceName,
          protocol,
          sandboxMode,
          zeroAuthPing,
          currencies,
          savedAt: new Date().toISOString(),
        }),
      );
    } catch {
      /* ignore quota errors */
    }
    recordAudit({
      action: "Saved PSP onboarding draft",
      entity: "psp-connector",
      entityId: selectedConnector.id,
      summary: `Saved Step ${step} configuration draft for ${instanceName}`,
    });
    toast({ title: "Onboarding draft saved", description: `${instanceName} saved at Step ${step}.` });
    navigate("checkout");
  };

  const handleNextOrActivate = () => {
    if (step < 4) {
      setStep((prev) => (prev < 4 ? ((prev + 1) as 1 | 2 | 3 | 4) : prev));
      return;
    }
    recordAudit({
      action: "Activated PSP gateway partition",
      entity: "psp-connector",
      entityId: selectedConnector.id,
      summary: `Deployed ${instanceName} (${currencies.join(", ")}) to tenant checkout cascade`,
    });
    toast({
      title: "PSP Gateway Activated",
      description: `${instanceName} is now live in tenant checkout routing.`,
    });
    navigate("checkout");
  };

  const stepMeta: Record<1 | 2 | 3 | 4, { title: string; subtitle: string; nextLabel: string }> = {
    1: { title: "Step 1 of 4 Ready", subtitle: "Confirm PSP template and treasury pool", nextLabel: "Next: Credentials & Auth" },
    2: { title: "Step 2 of 4 Ready", subtitle: "Proceed to payment methods allocation", nextLabel: "Next: Methods & Routing" },
    3: { title: "Step 3 of 4 Ready", subtitle: "Review priority routing and surcharge policy", nextLabel: "Next: Test & Activate" },
    4: { title: "Step 4 of 4 Ready", subtitle: "Deploy HSM-anchored gateway to production", nextLabel: "Activate Gateway" },
  };

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="w-full bg-surface-container-high px-8 py-2.5 flex flex-wrap items-center justify-between text-xs text-on-surface-variant font-medium">
          <div className="flex items-center gap-2">
            <span className="text-[10px] tracking-widest uppercase font-bold text-tertiary">SUPER-ADMIN</span>
            <span className="text-outline">/</span>
            <button
              type="button"
              onClick={() => navigate("checkout")}
              className="text-[10px] tracking-widest uppercase font-bold text-outline hover:text-primary transition-colors cursor-pointer"
            >
              CHECKOUT &amp; REVENUE
            </button>
            <span className="text-outline">/</span>
            <span className="text-[10px] tracking-widest uppercase font-bold text-primary">PSP ONBOARDING</span>
          </div>
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
              <span className="font-mono text-[11px] text-on-surface tracking-tight">GUIDED ONBOARDING ENGINE · WORM: #PSP-ONBOARD-9410 · TLS 1.3 SECURE ENCLAVE</span>
            </div>
            <div className="flex items-center gap-2 ps-4 border-s border-border/50">
              <span className="text-[11px] text-outline">Cluster LD4:</span>
              <span className="text-[11px] font-bold text-primary">Optimal (1.2ms)</span>
            </div>
          </div>
        </div>
        <div className="p-8 max-w-7xl mx-auto w-full space-y-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center flex-shrink-0 shadow-sm"><PortalIcon name="cable" className="text-2xl" /></div>
              <div>
                <div className="flex items-center gap-3">
                  <h1 className="font-headline text-2xl font-bold text-on-surface tracking-tight">PSP Onboarding Wizard</h1>
                  <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-xs font-semibold">
                    {sandboxMode ? "Sandbox Node" : "Production Node"}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground mt-1 font-body">Step-by-step guided provisioning wizard to connect, authenticate, assign payment methods, and deploy acquiring gateways to tenant checkout.</p>
              </div>
            </div>
            <div className="flex items-center gap-3 self-end md:self-auto">
              <button
                type="button"
                onClick={() => navigate("checkout")}
                className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <PortalIcon name="arrow_back" className="text-base" />
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveDraft}
                className="px-4 py-2 rounded-xl bg-secondary-container hover:bg-secondary-fixed text-on-secondary-container text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <PortalIcon name="save" className="text-base" />
                Save Draft &amp; Exit
              </button>
            </div>
          </div>

          <div className="bg-surface-container-low rounded-xl p-5 shadow-sm">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 relative">
              {[
                { num: 1 as const, label: "Choose PSP", sub: selectedConnector.name },
                { num: 2 as const, label: "Credentials & Auth", sub: "API & HSM Vault" },
                { num: 3 as const, label: "Payment Methods", sub: `${methods.filter((m) => m.enabled).length} Rails Active` },
                { num: 4 as const, label: "Test & Activate", sub: pingStatus === "passed" ? "Pre-Flight Passed" : "Pre-Flight Ping" },
              ].map((s) => {
                const isCurrent = step === s.num;
                const isCompleted = step > s.num;
                return (
                  <button
                    key={s.num}
                    type="button"
                    onClick={() => setStep(s.num)}
                    className={`flex items-center gap-3 p-2 rounded-lg text-left transition-all cursor-pointer ${
                      isCurrent
                        ? "bg-surface-container-lowest shadow-sm ring-1 ring-primary/30"
                        : isCompleted
                          ? "bg-surface-container-lowest/60 hover:bg-surface-container-lowest"
                          : "bg-surface-container/40 opacity-75 hover:opacity-100"
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs ${
                        isCurrent || isCompleted ? "bg-primary text-primary-foreground shadow-sm" : "bg-surface-container-highest text-muted-foreground"
                      }`}
                    >
                      {isCompleted ? <PortalIcon name="check" className="text-sm" /> : s.num}
                    </div>
                    <div>
                      <span className={`text-[10px] font-bold uppercase tracking-wider block ${isCurrent ? "text-primary" : "text-outline"}`}>
                        Step {s.num}{isCurrent ? " · Current" : ""}
                      </span>
                      <span className="text-xs font-bold text-on-surface">{s.label}</span>
                      <span className={`block text-[11px] ${isCompleted ? "text-primary font-medium" : "text-muted-foreground"}`}>{s.sub}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-secondary-container/50 rounded-xl px-5 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-7 h-7 rounded-lg bg-surface-container-lowest flex items-center justify-center font-bold text-xs text-primary shadow-xs">
                {selectedConnector.badge}
              </div>
              <div>
                <span className="text-xs text-on-surface font-semibold">
                  Selected Template: <span className="font-bold">{selectedConnector.name}</span> ({selectedConnector.subtitle})
                </span>
                <span className="text-[11px] text-muted-foreground block">{selectedConnector.treasury}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setTemplatePickerOpen((v) => !v)}
              className="text-xs font-bold text-primary hover:text-primary-foreground-fixed-variant transition-colors flex items-center gap-1 cursor-pointer"
            >
              {templatePickerOpen ? "Close Picker" : "Change Template"}
              <PortalIcon name="swap_horiz" className="text-sm" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 space-y-6">
              <div className="bg-surface-container-low rounded-xl p-6 shadow-sm space-y-6">
                <div className="flex items-center justify-between pb-3 border-b border-border/30">
                  <div>
                    <h2 className="font-headline font-semibold text-lg text-on-surface">Gateway Credentials &amp; Cryptographic Keys</h2>
                    <p className="text-xs text-muted-foreground mt-0.5">Secrets are anchored into AWS CloudHSM via envelope encryption.</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-md bg-primary/10 text-primary font-mono text-[10px] uppercase font-bold tracking-wider">Enclave Safe</span>
                </div>
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-outline mb-1.5">Provider Instance Name</label>
                    <input
                      className="w-full bg-surface-container-lowest rounded-xl px-4 py-2.5 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 font-medium"
                      type="text"
                      value={instanceName}
                      onChange={(e) => setInstanceName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-outline mb-1.5">Acquiring Protocol &amp; SDK Binding</label>
                    <div className="relative">
                      <select
                        className="w-full bg-surface-container-lowest rounded-xl px-4 py-2.5 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 appearance-none font-medium"
                        value={protocol}
                        onChange={(e) => setProtocol(e.target.value)}
                      >
                        <option>Credit / Debit Card Acquiring (Direct API &amp; Elements SDK)</option>
                        <option>Payment Intents API with 3D Secure v2.2 Mandate</option>
                        <option>Card Present Terminal Mode (Alpha Physical)</option>
                      </select>
                      <PortalIcon name="expand_more" className="absolute end-3 top-2.5 text-outline pointer-events-none text-base" />
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold uppercase tracking-wider text-outline">Publishable Client Key</label>
                      <span className="text-[11px] text-primary flex items-center gap-1 font-medium">
                        <PortalIcon name="verified" className="text-[13px]" />
                        {pubKey.trim().length > 8 ? "Valid Format" : "Requires Key"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        className="w-full bg-surface-container-lowest rounded-xl px-4 py-2.5 text-xs text-on-surface font-mono focus:outline-none focus:ring-2 focus:ring-primary/40"
                        type="text"
                        value={pubKey}
                        onChange={(e) => setPubKey(e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => void copyValue("Publishable key", pubKey)}
                        className="p-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-outline hover:text-on-surface transition-colors cursor-pointer"
                        title="Copy Key"
                      >
                        <PortalIcon name="content_copy" className="text-base" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold uppercase tracking-wider text-outline">Restricted Secret Key</label>
                      <span className="text-[11px] text-tertiary font-mono">HMAC SHA-256 Vaulted</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative w-full">
                        <input
                          ref={secretInputRef}
                          className="w-full bg-surface-container-lowest rounded-xl ps-4 pe-10 py-2.5 text-xs text-on-surface font-mono focus:outline-none focus:ring-2 focus:ring-primary/40"
                          id="secret-key-input"
                          type={showSecret ? "text" : "password"}
                          value={secretKey}
                          onChange={(e) => {
                            setSecretKey(e.target.value);
                            setPingStatus("pending");
                          }}
                        />
                        <button
                          className="absolute end-3 top-2.5 text-outline hover:text-on-surface cursor-pointer"
                          type="button"
                          onClick={() => setShowSecret((prev) => !prev)}
                          title={showSecret ? "Hide Secret" : "Reveal Secret"}
                        >
                          <PortalIcon name={showSecret ? "visibility_off" : "visibility"} className="text-base" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyValue("Restricted secret key", secretKey)}
                        className="p-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-outline hover:text-on-surface transition-colors cursor-pointer"
                        title="Copy Key"
                      >
                        <PortalIcon name="content_copy" className="text-base" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-outline mb-1.5">Webhook Signing Secret</label>
                    <div className="flex items-center gap-2">
                      <input
                        className="w-full bg-surface-container-lowest rounded-xl px-4 py-2.5 text-xs text-on-surface font-mono focus:outline-none focus:ring-2 focus:ring-primary/40"
                        type="text"
                        value={webhookSecret}
                        onChange={(e) => setWebhookSecret(e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => void copyValue("Webhook signing secret", webhookSecret)}
                        className="p-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-outline hover:text-on-surface transition-colors cursor-pointer"
                        title="Copy Secret"
                      >
                        <PortalIcon name="content_copy" className="text-base" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-outline mb-1.5">TerraDesk Inbound Ingestion Endpoint</label>
                    <div className="flex items-center gap-2">
                      <div className="w-full bg-surface-container rounded-xl px-4 py-2.5 text-xs font-mono text-muted-foreground select-all truncate">
                        {webhookEndpoint}
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyValue("Webhook endpoint", webhookEndpoint)}
                        className="p-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-outline hover:text-on-surface transition-colors cursor-pointer"
                        title="Copy Webhook Endpoint"
                      >
                        <PortalIcon name="copy_all" className="text-base" />
                      </button>
                    </div>
                    <span className="text-[11px] text-outline mt-1 block">Paste this URL into your {selectedConnector.name} Dashboard under Developers &gt; Webhooks.</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                    <div className="bg-surface-container-lowest p-3.5 rounded-xl flex items-center justify-between">
                      <div>
                        <span className="text-xs font-bold text-on-surface block">Sandbox / Test Mode</span>
                        <span className="text-[11px] text-outline">Simulate dummy cards</span>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          className="sr-only peer"
                          type="checkbox"
                          checked={sandboxMode}
                          onChange={(e) => setSandboxMode(e.target.checked)}
                        />
                        <div className="w-9 h-5 bg-surface-variant peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary"></div>
                      </label>
                    </div>
                    <div className="bg-surface-container-lowest p-3.5 rounded-xl flex items-center justify-between">
                      <div>
                        <span className="text-xs font-bold text-on-surface block">Zero-Authorization Ping</span>
                        <span className="text-[11px] text-outline">$0.00 pre-auth validity check</span>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          className="sr-only peer"
                          type="checkbox"
                          checked={zeroAuthPing}
                          onChange={(e) => setZeroAuthPing(e.target.checked)}
                        />
                        <div className="w-9 h-5 bg-surface-variant peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary"></div>
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-outline mb-2">Supported Settlement Currencies</label>
                    <div className="flex flex-wrap gap-2 items-center">
                      {currencies.map((code) => (
                        <span key={code} className="px-3 py-1 rounded-lg bg-surface-container-highest text-on-surface text-xs font-mono font-medium flex items-center gap-1.5">
                          {code}
                          <button
                            type="button"
                            onClick={() => handleRemoveCurrency(code)}
                            aria-label={`Remove ${code}`}
                            className="text-outline hover:text-error transition-colors cursor-pointer"
                          >
                            <PortalIcon name="close" className="text-[12px]" />
                          </button>
                        </span>
                      ))}
                      {addingCurrency ? (
                        <form onSubmit={handleAddCurrencySubmit} className="inline-flex items-center gap-1">
                          <input
                            type="text"
                            maxLength={5}
                            value={newCurrency}
                            onChange={(e) => setNewCurrency(e.target.value)}
                            placeholder="JPY"
                            autoFocus
                            className="w-16 px-2 py-1 rounded-lg bg-surface-container-lowest border border-border text-xs font-mono uppercase text-on-surface focus:outline-none"
                          />
                          <button type="submit" className="px-2 py-1 rounded-lg bg-primary text-primary-foreground text-xs font-bold cursor-pointer">
                            Add
                          </button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setAddingCurrency(true)}
                          className="px-2.5 py-1 rounded-lg bg-surface-container text-outline hover:text-on-surface hover:bg-surface-variant text-xs flex items-center gap-1 font-medium transition-colors cursor-pointer"
                        >
                          <PortalIcon name="add" className="text-sm" />
                          Add Currency
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-surface-container-low rounded-xl p-5 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <PortalIcon name="apps" className="text-muted-foreground text-base" />
                    <span className="font-headline text-xs font-bold text-on-surface">Available PSP Connectors in Cluster 04</span>
                  </div>
                  <span className="text-[11px] text-primary font-semibold">6 Ready</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {CONNECTORS.map((connector) => {
                    const isSelected = connector.id === selectedConnectorId;
                    return (
                      <button
                        key={connector.id}
                        type="button"
                        onClick={() => selectConnector(connector)}
                        className={`p-2.5 rounded-lg flex items-center justify-between text-left transition-all cursor-pointer ${
                          isSelected
                            ? "bg-surface-container-lowest ring-1 ring-primary/40 shadow-xs"
                            : "bg-surface-container opacity-85 hover:opacity-100 hover:bg-surface-container-high"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-6 h-6 rounded-md flex items-center justify-center font-bold text-[10px] ${
                              isSelected ? "bg-primary text-primary-foreground" : "bg-surface-container-highest text-on-surface"
                            }`}
                          >
                            {connector.badge}
                          </span>
                          <span className="text-xs font-medium text-on-surface">{connector.name}</span>
                        </div>
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${
                            isSelected
                              ? "bg-primary/10 text-primary"
                              : connector.status === "Crypto"
                                ? "bg-tertiary/10 text-tertiary"
                                : "bg-secondary-container text-on-secondary-container"
                          }`}
                        >
                          {isSelected ? "Selected" : connector.status}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-6">
              <div className="bg-surface-container-low rounded-xl p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-border/30">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-outline block">Step 3 Preview</span>
                    <h3 className="font-headline font-semibold text-base text-on-surface">Assigned Payment Methods</h3>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-primary-fixed text-primary-foreground-fixed text-xs font-bold">
                    {methods.filter((m) => m.enabled).length} of {methods.length} Active
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">Click any payment rail below to enable or place on standby for this {selectedConnector.name} gateway partition.</p>
                <div className="space-y-2">
                  {methods.map((method) => (
                    <button
                      key={method.id}
                      type="button"
                      onClick={() => toggleMethod(method.id)}
                      className="w-full flex items-center justify-between p-2.5 rounded-xl bg-surface-container-lowest hover:bg-surface-container transition-colors cursor-pointer text-start"
                    >
                      <div className="flex items-center gap-2.5">
                        <PortalIcon name={method.icon} className={`${method.enabled ? "text-primary" : "text-muted-foreground"} text-base`} />
                        <span className="text-xs font-semibold text-on-surface">{method.label}</span>
                      </div>
                      <span className={`text-[11px] font-mono ${method.enabled ? "text-primary font-semibold" : "text-outline"}`}>
                        {method.priority}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="bg-surface-container p-3 rounded-xl flex items-center justify-between text-xs">
                  <span className="text-muted-foreground font-medium">Tenant Dynamic Fee Surcharge:</span>
                  <span className="font-bold text-on-surface">0.00% (Absorbed)</span>
                </div>
              </div>

              <div className="bg-surface-container-low rounded-xl p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-border/30">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-outline block">Step 4 Preview</span>
                    <h3 className="font-headline font-semibold text-base text-on-surface">Pre-Flight Diagnostics</h3>
                  </div>
                  <span className={`w-2.5 h-2.5 rounded-full ${pingStatus === "failed" ? "bg-error" : "bg-primary animate-ping"}`}></span>
                </div>
                <ul className="space-y-3">
                  <li className="flex items-start justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <PortalIcon name="check_circle" className="text-primary text-base" />
                      <span className="text-on-surface font-medium">Cryptographic Key Syntax</span>
                    </div>
                    <span className="text-[11px] font-mono text-primary font-semibold">Valid HMAC-SHA256</span>
                  </li>
                  <li className="flex items-start justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <PortalIcon name={pingStatus === "failed" ? "error" : "check_circle"} className={`${pingStatus === "failed" ? "text-error" : "text-primary"} text-base`} />
                      <span className="text-on-surface font-medium">Webhook Endpoint Handshake</span>
                    </div>
                    <span className={`text-[11px] font-mono font-semibold ${pingStatus === "failed" ? "text-error" : "text-primary"}`}>
                      {pingStatus === "failed" ? "401 / Timeout" : "Reachable · 14.2ms"}
                    </span>
                  </li>
                  <li className="flex items-start justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <PortalIcon name="check_circle" className="text-primary text-base" />
                      <span className="text-on-surface font-medium">Payment Method Assignment</span>
                    </div>
                    <span className="text-[11px] font-mono text-primary font-semibold">{methods.filter((m) => m.enabled).length} Methods Mapped</span>
                  </li>
                  <li className="flex items-start justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <PortalIcon name={pingStatus === "passed" ? "check_circle" : "schedule"} className={`${pingStatus === "passed" ? "text-primary" : "text-tertiary"} text-base`} />
                      <span className="text-on-surface font-medium">HSM Ledger Anchoring</span>
                    </div>
                    <span className={`text-[11px] font-mono font-semibold ${pingStatus === "passed" ? "text-primary" : "text-tertiary"}`}>
                      {pingStatus === "passed" ? "Anchored (HSM-04)" : "Awaiting Step 4"}
                    </span>
                  </li>
                </ul>
                <div className="p-3 rounded-xl bg-surface-container text-xs text-muted-foreground leading-relaxed">
                  <span className="font-bold text-on-surface">Security Policy:</span> Zero keys are stored in plaintext. Credentials are systematically routed to tenant HSM partitions before gateway deployment.
                </div>
              </div>

              <div className="bg-surface-container-low rounded-xl p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-on-surface">Direct LD4 Edge Latency Test</span>
                  <span className="text-primary font-mono text-xs font-bold">avg 1.28ms</span>
                </div>
                <svg className="w-full h-12 text-primary" fill="none" preserveAspectRatio="none" viewBox="0 0 200 40">
                  <path d="M0 30 Q 20 20, 40 25 T 80 18 T 120 28 T 160 15 T 200 20" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth={2}></path>
                  <path d="M0 30 Q 20 20, 40 25 T 80 18 T 120 28 T 160 15 T 200 20 L 200 40 L 0 40 Z" fill="currentColor" fillOpacity="0.08"></path>
                </svg>
                <div className="flex justify-between text-[10px] text-outline font-mono">
                  <span>T-60s</span>
                  <span>T-30s</span>
                  <span>Real-time</span>
                </div>
              </div>
            </div>
          </div>

          <div className="sticky bottom-4 z-20 bg-surface/90 backdrop-blur-md rounded-2xl p-4 shadow-xl flex flex-wrap items-center justify-between gap-4 border border-border/30">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => (step > 1 ? setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : s)) : setTemplatePickerOpen(true))}
                className="px-5 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <PortalIcon name="west" className="text-sm" />
                Back to Template
              </button>
              <button
                type="button"
                className="px-5 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-variant text-on-surface text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
                onClick={handleTestPing}
              >
                <PortalIcon name="bolt" className="text-sm" />
                Test Connection &amp; Ping
              </button>
            </div>
            <div className="flex items-center gap-3">
              <div className="hidden md:flex flex-col text-end me-2">
                <span className="text-[11px] font-bold text-on-surface">{stepMeta[step].title}</span>
                <span className="text-[10px] text-outline">{stepMeta[step].subtitle}</span>
              </div>
              <button
                type="button"
                onClick={handleNextOrActivate}
                className="px-6 py-2.5 rounded-xl bg-primary hover:bg-on-primary-fixed-variant text-primary-foreground text-xs font-bold shadow-md transition-all flex items-center gap-2 cursor-pointer"
              >
                <span>{stepMeta[step].nextLabel}</span>
                <PortalIcon name="east" className="text-sm" />
              </button>
            </div>
          </div>
          <div className="text-center py-4 border-t border-border/30">
            <p className="text-[11px] text-outline font-mono">
              SEC Rule 17a-4 &amp; PCI-DSS Level 1 Provider Tokenization. All gateway API secrets are encrypted via AWS KMS / CloudHSM envelope encryption. Cluster #04 Alpha Partition.
            </p>
          </div>
        </div>
      </div>

      {templatePickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-[#1a1c1b]/50 backdrop-blur-sm"
          onClick={() => setTemplatePickerOpen(false)}
        >
          <div
            className="w-full max-w-xl bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-headline text-lg font-bold text-on-surface">Select PSP Gateway Template</h2>
                <p className="text-xs text-muted-foreground">Switch acquiring connector without leaving the wizard</p>
              </div>
              <button
                type="button"
                onClick={() => setTemplatePickerOpen(false)}
                className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-muted-foreground cursor-pointer"
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {CONNECTORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => selectConnector(c)}
                  className={`p-3.5 rounded-xl text-left border transition-all cursor-pointer ${
                    c.id === selectedConnectorId
                      ? "bg-primary/5 border-primary"
                      : "bg-surface-container-low border-border/40 hover:bg-surface-container"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-on-surface">{c.name}</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-surface-container-highest text-muted-foreground">{c.status}</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">{c.subtitle}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {so0 && (
        <div
          className="fixed inset-0 top-16 start-0 md:start-72 z-50 flex items-center justify-center p-6 bg-[#1a1c1b]/60 backdrop-blur-sm overflow-y-auto"
          onClick={() => setSo0(false)}
        >
          <div
            className="relative w-full max-w-[660px] bg-surface-container-lowest rounded-2xl shadow-[0_20px_60px_-15px_rgba(20,24,22,0.35)] overflow-hidden my-auto transform transition-all"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-1.5 w-full bg-error"></div>
            <div className="px-7 pt-6 pb-5 bg-surface-container-low">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-error-container text-error">
                      <span className="w-1.5 h-1.5 rounded-full bg-error animate-pulse"></span>
                      Pre-Flight Diagnostics Failure
                    </span>
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-surface-container-highest text-on-surface-variant">Security Gate Rejection</span>
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-secondary-container text-on-secondary-container">Audit Flagged</span>
                  </div>
                  <div>
                    <h2 className="text-xl font-headline font-bold text-on-surface tracking-tight">Gateway Authentication &amp; Ping Failed</h2>
                    <p className="text-xs text-muted-foreground mt-1 font-body leading-relaxed">
                      {instanceName} failed pre-flight handshake at cryptographic key validation and edge webhook response.
                    </p>
                  </div>
                </div>
                <button
                  className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-muted-foreground hover:text-on-surface transition-colors cursor-pointer shrink-0"
                  type="button"
                  onClick={() => setSo0(false)}
                >
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>
            </div>
            <div className="p-7 space-y-6 max-h-[calc(85vh-140px)] overflow-y-auto">
              <div className="p-4 rounded-xl bg-error-container/40 flex items-start gap-3.5">
                <div className="w-8 h-8 rounded-lg bg-error text-destructive-foreground flex items-center justify-center shrink-0 mt-0.5 shadow-sm"><PortalIcon name="key_off" className="text-[20px]" /></div>
                <div className="space-y-1">
                  <h3 className="text-xs font-bold font-label uppercase tracking-wide text-error">HTTP 401 Unauthorized: Invalid Secret Key Signature</h3>
                  <p className="text-xs text-on-surface-variant font-body leading-relaxed">
                    The restricted secret key <code className="px-1.5 py-0.5 rounded bg-surface-container-highest text-on-surface font-mono text-[11px] font-semibold">{secretKey || "(empty)"}</code> presented to {selectedConnector.name} API was rejected with <code className="text-error font-mono text-[11px] font-semibold">err_code: secret_key_revoked_or_invalid</code>. Additionally, the inbound ingestion endpoint returned a 504 Gateway Timeout on challenge echo.
                  </p>
                </div>
              </div>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-label font-bold uppercase tracking-wider text-muted-foreground">Diagnostic Probe Results (4 of 4 Completed)</span>
                  <span className="text-[11px] font-mono text-muted-foreground">TLS 1.3 / ECHD-RSA</span>
                </div>
                <div className="bg-surface-container-low rounded-xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-surface-container-lowest">
                    <div className="flex items-center gap-3">
                      <div className="w-6 h-6 rounded-full bg-primary-fixed flex items-center justify-center text-primary shrink-0"><PortalIcon name="check" className="text-[15px] font-bold" /></div>
                      <div>
                        <span className="text-xs font-bold text-on-surface block">DNS &amp; Route Resolution</span>
                        <span className="text-[11px] text-muted-foreground font-mono">api.stripe.com → 54.187.12.80</span>
                      </div>
                    </div>
                    <div className="text-end">
                      <span className="text-[11px] font-bold text-primary px-2 py-0.5 rounded bg-primary-fixed/60 font-mono">200 OK</span>
                      <span className="block text-[10px] text-muted-foreground font-mono mt-0.5">1.8ms</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-surface-container-lowest">
                    <div className="flex items-center gap-3">
                      <div className="w-6 h-6 rounded-full bg-primary-fixed flex items-center justify-center text-primary shrink-0"><PortalIcon name="check" className="text-[15px] font-bold" /></div>
                      <div>
                        <span className="text-xs font-bold text-on-surface block">Publishable Client Key Format</span>
                        <span className="text-[11px] text-muted-foreground font-mono">{pubKey}</span>
                      </div>
                    </div>
                    <div className="text-end">
                      <span className="text-[11px] font-bold text-primary px-2 py-0.5 rounded bg-primary-fixed/60 font-mono">Validated</span>
                      <span className="block text-[10px] text-muted-foreground font-mono mt-0.5">Static Regex</span>
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-error-container/30 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-6 h-6 rounded-full bg-error text-destructive-foreground flex items-center justify-center shrink-0"><PortalIcon name="close" className="text-[15px] font-bold" /></div>
                        <div>
                          <span className="text-xs font-bold text-on-surface block">Restricted Secret Key Auth (HSM Enclave)</span>
                          <span className="text-[11px] text-error font-mono font-semibold">Authentication Rejection</span>
                        </div>
                      </div>
                      <div className="text-end">
                        <span className="text-[11px] font-bold text-destructive-foreground bg-error px-2 py-0.5 rounded font-mono">FAILED (HTTP 401)</span>
                        <span className="block text-[10px] text-error font-mono mt-0.5">38ms</span>
                      </div>
                    </div>
                    <p className="text-[11px] text-on-surface-variant ps-9 leading-relaxed">HMAC signature verification failed against {selectedConnector.name} API endpoint. Secret may be expired, IP-restricted, or a placeholder value.</p>
                  </div>
                  <div className="p-3 rounded-lg bg-secondary-container/50 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-6 h-6 rounded-full bg-tertiary-container text-on-tertiary-container flex items-center justify-center shrink-0"><PortalIcon name="warning" className="text-[15px] font-bold" /></div>
                        <div>
                          <span className="text-xs font-bold text-on-surface block">Webhook Challenge Echo</span>
                          <span className="text-[11px] text-muted-foreground font-mono">POST /v1/webhooks/ingest</span>
                        </div>
                      </div>
                      <div className="text-end">
                        <span className="text-[11px] font-bold text-on-tertiary-container bg-tertiary-container/40 px-2 py-0.5 rounded font-mono">TIMED OUT</span>
                        <span className="block text-[10px] text-muted-foreground font-mono mt-0.5">5004ms</span>
                      </div>
                    </div>
                    <p className="text-[11px] text-on-surface-variant ps-9 leading-relaxed">Ingress edge did not receive ack within 5000ms. Check TLS cert or firewall rules.</p>
                  </div>
                </div>
              </div>
              <div className="p-4 rounded-xl bg-surface-container space-y-3">
                <div className="flex items-center gap-2">
                  <PortalIcon name="build_circle" className="text-muted-foreground text-[18px]" />
                  <span className="text-xs font-bold uppercase tracking-wider text-on-surface font-label">Recommended Remediation Runbook</span>
                </div>
                <ul className="text-xs text-on-surface-variant space-y-2.5 font-body leading-relaxed ps-1">
                  <li className="flex items-start gap-2.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground mt-1.5 shrink-0"></span>
                    <span>Verify Restricted Secret Key in your {selectedConnector.name} Dashboard under <strong className="text-on-surface font-semibold">Developers &gt; API Keys</strong>.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground mt-1.5 shrink-0"></span>
                    <span>Whitelist TerraDesk outbound NAT IPs: <code className="px-1 py-0.5 rounded bg-surface-container-highest font-mono text-[11px] text-on-surface font-semibold">194.168.10.42</code> and <code className="px-1 py-0.5 rounded bg-surface-container-highest font-mono text-[11px] text-on-surface font-semibold">194.168.10.43</code>.</span>
                  </li>
                </ul>
              </div>
              <div className="px-3.5 py-3 rounded-lg bg-surface-container-high/60 flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <PortalIcon name="verified_user" className="text-[16px] text-muted-foreground" />
                  <span>Failed authentication attempts are logged to immutable WORM audit logs.</span>
                </div>
                <span className="font-mono text-[10px] font-bold text-on-surface px-2 py-0.5 bg-surface-container-lowest rounded">#INC-PSP-94102-AUTH</span>
              </div>
            </div>
            <div className="px-7 py-4 bg-surface-container-low flex items-center justify-between gap-4">
              <button
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-on-surface transition-colors cursor-pointer"
                type="button"
                onClick={handleDownloadDebugLogs}
              >
                <PortalIcon name="data_object" className="text-[16px]" />
                <span>View Raw Debug Logs (.json)</span>
              </button>
              <div className="flex items-center gap-3">
                <button
                  className="px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-bold text-on-surface transition-colors shadow-sm cursor-pointer"
                  type="button"
                  onClick={() => {
                    setSo0(false);
                    setStep(2);
                    setTimeout(() => secretInputRef.current?.focus(), 40);
                  }}
                >
                  Cancel &amp; Return to Step 2
                </button>
                <button
                  className="px-5 py-2.5 rounded-xl bg-error hover:opacity-90 text-destructive-foreground text-xs font-bold transition-all shadow-sm flex items-center gap-2 cursor-pointer"
                  type="button"
                  onClick={handleRetryWithSandboxCredential}
                >
                  <span>Re-Enter Credentials &amp; Retry Ping</span>
                  <PortalIcon name="refresh" className="text-[15px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
