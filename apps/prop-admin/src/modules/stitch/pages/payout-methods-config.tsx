"use client";

/**
 * Payout Methods Configuration — Stitch conversion (view-id: `payout-methods-config`)
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

type RailStatus = "Active" | "Requires Review" | "Test Mode" | "Disabled" | "Setup Required";
type RailCategory = "sepa" | "crypto" | "ewallet" | "cardpush";
type RailFilterTab = "all" | "active" | "review" | "disabled";

interface PayoutRail {
  id: string;
  name: string;
  subtitle: string;
  category: RailCategory;
  icon: string;
  status: RailStatus;
  enabled: boolean;
  currencies: string[];
  networkTag?: string;
  minTicket: string;
  maxTicket: string;
  sla: string;
  metaLabel: string;
  metaValue: string;
  metaTone: "primary" | "tertiary" | "error";
  connectionLabel: string;
  adapter: string;
  environment: "production" | "sandbox";
  apiUrl: string;
  clientId: string;
  dualCustodyCap: string;
  mt940Enabled: boolean;
  instantDisburse: boolean;
  antiHedgingScreen: boolean;
}

const INITIAL_RAILS: PayoutRail[] = [
  {
    id: "rail-usdt-trc20",
    name: "USDT TRC-20",
    subtitle: "Tron Hot Vault",
    category: "crypto",
    icon: "currency_bitcoin",
    status: "Active",
    enabled: true,
    currencies: ["USDT", "USDC"],
    networkTag: "TRC20 Rail",
    minTicket: "$50.00",
    maxTicket: "$50,000.00 USD",
    sla: "~3 - 15 mins (Multi-Sig)",
    metaLabel: "Vault Health:",
    metaValue: "3-of-4 HSM Signers",
    metaTone: "primary",
    connectionLabel: "Connected · Terra Hot Vault-01",
    adapter: "Fireblocks MPC Vault Custody Adapter v3.2",
    environment: "production",
    apiUrl: "https://vault.terradesk.internal/trc20/v3",
    clientId: "fb_trc20_hot_vault_01",
    dualCustodyCap: "15,000.00",
    mt940Enabled: true,
    instantDisburse: true,
    antiHedgingScreen: true,
  },
  {
    id: "rail-sepa-inst",
    name: "SEPA Direct & Instant",
    subtitle: "Instant Clearing (SCT Inst)",
    category: "sepa",
    icon: "euro",
    status: "Active",
    enabled: true,
    currencies: ["EUR"],
    networkTag: "Eurozone Clearing",
    minTicket: "€100.00",
    maxTicket: "€75,000.00 EUR",
    sla: "Instant / Same-Day Business",
    metaLabel: "Auth Validity:",
    metaValue: "Token Valid 182d",
    metaTone: "primary",
    connectionLabel: "Connected · Deutsche Bank Gateway",
    adapter: "SEPA ISO 20022 SCT-Inst Gateway v2.4 (RT1 / TIPS)",
    environment: "production",
    apiUrl: "https://api.ebics.deutsche-bank.com/v3/instant",
    clientId: "db_inst_live_89420bf992e847c210",
    dualCustodyCap: "15,000.00",
    mt940Enabled: true,
    instantDisburse: true,
    antiHedgingScreen: true,
  },
  {
    id: "rail-wise-b2b",
    name: "Wise Commercial",
    subtitle: "Global Multi-Currency",
    category: "ewallet",
    icon: "swap_horiz",
    status: "Requires Review",
    enabled: true,
    currencies: ["GBP", "EUR", "USD", "AUD", "CAD"],
    minTicket: "$100.00",
    maxTicket: "$25,000.00 USD",
    sla: "1 - 4 hours (Batch Rails)",
    metaLabel: "Token Expiry:",
    metaValue: "Renewal Due in 4 Days",
    metaTone: "tertiary",
    connectionLabel: "Expiring Soon · Wise Treasury B2B",
    adapter: "Wise Platform Batch Transfers API v3",
    environment: "production",
    apiUrl: "https://api.wise.com/v3/profiles/batch-groups",
    clientId: "wise_b2b_prod_44091a",
    dualCustodyCap: "10,000.00",
    mt940Enabled: true,
    instantDisburse: false,
    antiHedgingScreen: true,
  },
  {
    id: "rail-swift-wire",
    name: "SWIFT Wire",
    subtitle: "Institutional Correspondent",
    category: "sepa",
    icon: "language",
    status: "Active",
    enabled: true,
    currencies: ["USD", "EUR", "GBP", "CHF", "JPY"],
    minTicket: "$1,000.00",
    maxTicket: "$100,000.00",
    sla: "1 - 2 Business Days",
    metaLabel: "Routing Protocol:",
    metaValue: "FIX / ISO 20022",
    metaTone: "primary",
    connectionLabel: "Connected · Barclays Corporate Wire",
    adapter: "Swift Alliance Gateway via ISO pacs.008",
    environment: "production",
    apiUrl: "https://swift-gw.barclays-corp.com/pacs008",
    clientId: "bcl_swift_inst_0092",
    dualCustodyCap: "15,000.00",
    mt940Enabled: true,
    instantDisburse: false,
    antiHedgingScreen: true,
  },
  {
    id: "rail-usdc-erc20",
    name: "USDC ERC-20",
    subtitle: "Ethereum Mainnet MPC",
    category: "crypto",
    icon: "token",
    status: "Active",
    enabled: true,
    currencies: ["USDC"],
    networkTag: "ERC-20 Safe",
    minTicket: "$250.00",
    maxTicket: "$50,000.00 USD",
    sla: "~10 - 30 mins (Gas Subsidized)",
    metaLabel: "Custody Architecture:",
    metaValue: "MPC Sharded Keys",
    metaTone: "primary",
    connectionLabel: "Connected · Fireblocks Vault #02",
    adapter: "Fireblocks MPC Vault Custody Adapter v3.2",
    environment: "production",
    apiUrl: "https://vault.terradesk.internal/erc20/v3",
    clientId: "fb_erc20_vault_02",
    dualCustodyCap: "15,000.00",
    mt940Enabled: true,
    instantDisburse: true,
    antiHedgingScreen: true,
  },
  {
    id: "rail-paypal-mass",
    name: "PayPal Commercial",
    subtitle: "Mass Payout API",
    category: "ewallet",
    icon: "account_balance_wallet",
    status: "Active",
    enabled: true,
    currencies: ["USD", "EUR", "CAD", "AUD"],
    minTicket: "$50.00",
    maxTicket: "$10,000.00 USD",
    sla: "Immediate / Instant Disbursal",
    metaLabel: "Webhook Sync:",
    metaValue: "OAuth 2.0 Healthy",
    metaTone: "primary",
    connectionLabel: "Connected · PayPal B2B Batch Core",
    adapter: "PayPal Payouts REST API v1",
    environment: "production",
    apiUrl: "https://api-m.paypal.com/v1/payments/payouts",
    clientId: "pp_b2b_client_77219f",
    dualCustodyCap: "5,000.00",
    mt940Enabled: true,
    instantDisburse: true,
    antiHedgingScreen: true,
  },
  {
    id: "rail-skrill-wallet",
    name: "Skrill Merchant",
    subtitle: "Digital Wallet API",
    category: "ewallet",
    icon: "wallet",
    status: "Test Mode",
    enabled: false,
    currencies: ["EUR", "USD", "GBP"],
    minTicket: "€50.00",
    maxTicket: "€5,000.00 EUR",
    sla: "Sandbox Mock (Immediate)",
    metaLabel: "Environment:",
    metaValue: "#sk_test_9041",
    metaTone: "tertiary",
    connectionLabel: "Sandbox Keys Active",
    adapter: "Paysafe Skrill Automated Payouts v2",
    environment: "sandbox",
    apiUrl: "https://www.skrill.com/app/pay.pl",
    clientId: "sk_test_9041",
    dualCustodyCap: "2,500.00",
    mt940Enabled: false,
    instantDisburse: false,
    antiHedgingScreen: true,
  },
  {
    id: "rail-matchtrader",
    name: "MatchTrader Transfer",
    subtitle: "Internal Server Route",
    category: "ewallet",
    icon: "sync_alt",
    status: "Disabled",
    enabled: false,
    currencies: ["USD"],
    networkTag: "Legacy Peer",
    minTicket: "$20.00",
    maxTicket: "$15,000.00 USD",
    sla: "Bridge Deprecated",
    metaLabel: "Socket Check:",
    metaValue: "Unreachable (404)",
    metaTone: "error",
    connectionLabel: "Disconnected · Host Expired",
    adapter: "MatchTrader Legacy Bridge Socket v1",
    environment: "sandbox",
    apiUrl: "https://bridge-legacy.matchtrader.local/payout",
    clientId: "mt_peer_0019",
    dualCustodyCap: "5,000.00",
    mt940Enabled: false,
    instantDisburse: false,
    antiHedgingScreen: true,
  },
  {
    id: "rail-card-push",
    name: "Card Direct-to-Debit",
    subtitle: "Visa Direct / Mastercard Send",
    category: "cardpush",
    icon: "credit_card",
    status: "Setup Required",
    enabled: false,
    currencies: ["USD", "EUR"],
    minTicket: "$50.00",
    maxTicket: "$2,500.00 USD",
    sla: "Instant Push to Card",
    metaLabel: "Merchant Onboarding:",
    metaValue: "Stripe / Checkout API",
    metaTone: "error",
    connectionLabel: "Missing Credentials · Setup Pending",
    adapter: "Checkout.com Visa Direct Push v4",
    environment: "sandbox",
    apiUrl: "https://api.checkout.com/payments/oct",
    clientId: "cko_pending_setup",
    dualCustodyCap: "2,500.00",
    mt940Enabled: true,
    instantDisburse: true,
    antiHedgingScreen: true,
  },
];

interface GlobalPolicyState {
  defaultCurrency: string;
  dualCustodyThreshold: string;
  velocityCap24h: string;
  dailyFirmLimit: string;
  cryptoWhitelisting: boolean;
  mt940Reconcile: boolean;
  weekendLock: boolean;
  antiHedging: boolean;
  lastUpdated: string;
}

const DEFAULT_POLICY: GlobalPolicyState = {
  defaultCurrency: "USD — United States Dollar",
  dualCustodyThreshold: "$15,000.00 USD",
  velocityCap24h: "$25,000.00 USD",
  dailyFirmLimit: "$500,000.00 USD",
  cryptoWhitelisting: true,
  mt940Reconcile: true,
  weekendLock: false,
  antiHedging: true,
  lastUpdated: "May 26, 2025",
};

const AVAILABLE_CURRENCIES = ["EUR", "GBP", "USD", "CHF", "PLN", "CZK", "USDT", "USDC"];

export function PayoutMethodsConfigStitchPage() {
  const { navigate } = usePlatform();
  const [rails, setRails] = React.useState<PayoutRail[]>(INITIAL_RAILS);
  const [filterTab, setFilterTab] = React.useState<RailFilterTab>("all");

  // Add / Edit Rail Sheet
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const [editingRailId, setEditingRailId] = React.useState<string | null>(null);
  const [formCategory, setFormCategory] = React.useState<RailCategory>("sepa");
  const [formName, setFormName] = React.useState("Deutsche Bank SEPA Instant Primary");
  const [formAdapter, setFormAdapter] = React.useState("SEPA ISO 20022 SCT-Inst Gateway v2.4 (RT1 / TIPS)");
  const [formCurrencies, setFormCurrencies] = React.useState<string[]>(["EUR", "GBP"]);
  const [formMinTicket, setFormMinTicket] = React.useState("100.00");
  const [formMaxTicket, setFormMaxTicket] = React.useState("50,000.00");
  const [formSla, setFormSla] = React.useState("Instant (< 15 seconds) - SCT Inst Execution");
  const [formDualCap, setFormDualCap] = React.useState("15,000.00");
  const [formEnv, setFormEnv] = React.useState<"sandbox" | "production">("production");
  const [formApiUrl, setFormApiUrl] = React.useState("https://api.ebics.deutsche-bank.com/v3/instant");
  const [formClientId, setFormClientId] = React.useState("db_inst_live_89420bf992e847c210");
  const [formSigningKey, setFormSigningKey] = React.useState("secret_passphrase_value_in_hsm_token_993");
  const [showSigningKey, setShowSigningKey] = React.useState(false);
  const [formWebhookSecret, setFormWebhookSecret] = React.useState("whsec_live_9041_sec_vault");
  const [formMt940, setFormMt940] = React.useState(true);
  const [formInstant, setFormInstant] = React.useState(true);
  const [formAntiHedge, setFormAntiHedge] = React.useState(true);

  // Disable Rail AlertDialog
  const [disableRailId, setDisableRailId] = React.useState<string | null>(null);
  const [fallbackRail, setFallbackRail] = React.useState("USDC ERC-20 (Ethereum Mainnet MPC Safe)");
  const [pendingBatchAction, setPendingBatchAction] = React.useState<"hold" | "reroute">("reroute");
  const [deactivateReason, setDeactivateReason] = React.useState("Scheduled Vault Maintenance");
  const [operatorRationale, setOperatorRationale] = React.useState(
    "Routine scheduled hardware security module (HSM) firmware upgrade and signer key re-balancing."
  );
  const [confirmedNotify, setConfirmedNotify] = React.useState(true);

  // Global policy state
  const [savedPolicy, setSavedPolicy] = React.useState<GlobalPolicyState>(DEFAULT_POLICY);
  const [policyDraft, setPolicyDraft] = React.useState<GlobalPolicyState>(DEFAULT_POLICY);

  useEscapeKey(sheetOpen || Boolean(disableRailId), () => {
    if (disableRailId) {
      setDisableRailId(null);
    } else {
      setSheetOpen(false);
    }
  });

  const activeCount = rails.filter((r) => r.enabled).length;
  const reviewCount = rails.filter(
    (r) => r.status === "Requires Review" || r.status === "Test Mode" || r.status === "Setup Required"
  ).length;
  const disabledCount = rails.filter((r) => r.status === "Disabled").length;
  const activePct = ((activeCount / Math.max(1, rails.length)) * 100).toFixed(1);

  const visibleRails = React.useMemo(() => {
    if (filterTab === "active") return rails.filter((r) => r.enabled);
    if (filterTab === "review") {
      return rails.filter(
        (r) => r.status === "Requires Review" || r.status === "Test Mode" || r.status === "Setup Required"
      );
    }
    if (filterTab === "disabled") return rails.filter((r) => r.status === "Disabled");
    return rails;
  }, [rails, filterTab]);

  const disableTargetRail = disableRailId ? rails.find((r) => r.id === disableRailId) ?? null : null;

  const openCreateSheet = () => {
    setEditingRailId(null);
    setFormCategory("sepa");
    setFormName("Deutsche Bank SEPA Instant Primary");
    setFormAdapter("SEPA ISO 20022 SCT-Inst Gateway v2.4 (RT1 / TIPS)");
    setFormCurrencies(["EUR", "GBP"]);
    setFormMinTicket("100.00");
    setFormMaxTicket("50,000.00");
    setFormSla("Instant (< 15 seconds) - SCT Inst Execution");
    setFormDualCap("15,000.00");
    setFormEnv("production");
    setFormApiUrl("https://api.ebics.deutsche-bank.com/v3/instant");
    setFormClientId("db_inst_live_89420bf992e847c210");
    setFormSigningKey("secret_passphrase_value_in_hsm_token_993");
    setFormMt940(true);
    setFormInstant(true);
    setFormAntiHedge(true);
    setSheetOpen(true);
  };

  const openEditSheet = (rail: PayoutRail) => {
    setEditingRailId(rail.id);
    setFormCategory(rail.category);
    setFormName(rail.name);
    setFormAdapter(rail.adapter);
    setFormCurrencies(rail.currencies);
    setFormMinTicket(rail.minTicket.replace(/^[$€]/, ""));
    setFormMaxTicket(rail.maxTicket.replace(/^[$€]/, "").replace(/\s+(USD|EUR)$/, ""));
    setFormSla(rail.sla);
    setFormDualCap(rail.dualCustodyCap);
    setFormEnv(rail.environment);
    setFormApiUrl(rail.apiUrl);
    setFormClientId(rail.clientId);
    setFormMt940(rail.mt940Enabled);
    setFormInstant(rail.instantDisburse);
    setFormAntiHedge(rail.antiHedgingScreen);
    setSheetOpen(true);
  };

  const handleToggleRail = (rail: PayoutRail) => {
    if (rail.enabled) {
      setDisableRailId(rail.id);
      return;
    }
    setRails((prev) =>
      prev.map((item) =>
        item.id === rail.id
          ? {
              ...item,
              enabled: true,
              status: item.environment === "sandbox" ? "Test Mode" : "Active",
              metaTone: "primary",
              metaValue: item.status === "Disabled" ? "Reconnected · Healthy" : item.metaValue,
              connectionLabel: `Connected · ${item.name}`,
            }
          : item
      )
    );
    recordAudit({
      action: "payout_rail.enable",
      entityType: "payout_rail",
      entityId: rail.id,
      reason: `Activated disbursement rail ${rail.name}`,
    });
    toast({
      title: `${rail.name} enabled`,
      description: "Rail is now active in the disbursement routing engine.",
    });
  };

  const handleConfirmDisableRail = () => {
    if (!disableTargetRail) return;
    if (!confirmedNotify || !operatorRationale.trim()) {
      toast({
        title: "Governance confirmation required",
        description: "Provide an operator rationale and confirm risk lead notification.",
        variant: "destructive",
      });
      return;
    }
    setRails((prev) =>
      prev.map((item) =>
        item.id === disableTargetRail.id
          ? {
              ...item,
              enabled: false,
              status: "Disabled",
              metaTone: "error",
              metaValue: "Deactivated by Ops",
              connectionLabel: `Disabled · Rerouting to ${fallbackRail.split(" ")[0]}`,
            }
          : item
      )
    );
    recordAudit({
      action: "payout_rail.disable",
      entityType: "payout_rail",
      entityId: disableTargetRail.id,
      reason: `${deactivateReason}: ${operatorRationale.trim()} (${pendingBatchAction} -> ${fallbackRail})`,
    });
    toast({
      title: `${disableTargetRail.name} deactivated`,
      description:
        pendingBatchAction === "reroute"
          ? `Pending requests rerouted to ${fallbackRail}.`
          : "Pending requests held in queue until reactivation.",
    });
    setDisableRailId(null);
  };

  const handleTestAllConnections = () => {
    const healthy = rails.filter((r) => r.enabled).length;
    recordAudit({
      action: "payout_rail.test_all",
      entityType: "payout_rail",
      entityId: "all-rails",
      reason: `Ran gateway heartbeat check across ${rails.length} configured disbursement rails`,
    });
    toast({
      title: `Gateway probe complete (${healthy}/${rails.length} live)`,
      description: "TRON Hot Vault, SEPA SCT-Inst, SWIFT, and Fireblocks MPC responded < 42ms.",
    });
  };

  const handleTestSingleRail = (rail: PayoutRail) => {
    recordAudit({
      action: "payout_rail.test_payout",
      entityType: "payout_rail",
      entityId: rail.id,
      reason: `Executed $1.00 dry-run test disbursement probe on ${rail.name}`,
    });
    toast({
      title: `${rail.name} probe passed`,
      description: `HSM signing verified in 28ms (${rail.connectionLabel}).`,
    });
  };

  const handleRelinkRail = (rail: PayoutRail) => {
    setRails((prev) =>
      prev.map((item) =>
        item.id === rail.id
          ? {
              ...item,
              status: "Test Mode",
              enabled: true,
              metaTone: "primary",
              metaValue: "Bridge Socket Restored (18ms)",
              connectionLabel: "Connected · Bridge Relay Healthy",
            }
          : item
      )
    );
    recordAudit({
      action: "payout_rail.relink",
      entityType: "payout_rail",
      entityId: rail.id,
      reason: `Re-linked gateway socket for ${rail.name}`,
    });
    toast({
      title: `${rail.name} re-linked`,
      description: "Bridge socket heartbeat restored and staged in Test Mode.",
    });
  };

  const handleToggleCurrency = (code: string) => {
    setFormCurrencies((prev) => {
      if (prev.includes(code)) {
        return prev.length > 1 ? prev.filter((c) => c !== code) : prev;
      }
      return [...prev, code];
    });
  };

  const handlePingKey = () => {
    if (!formApiUrl.trim() || !formClientId.trim()) {
      toast({
        title: "Missing gateway parameters",
        description: "Enter an API Gateway Base URL and Client ID before pinging.",
        variant: "destructive",
      });
      return;
    }
    toast({
      title: "mTLS Gateway Handshake Succeeded",
      description: `${formClientId} authenticated against ${formApiUrl} in 21ms.`,
    });
  };

  const handleSaveRailSheet = () => {
    if (!formName.trim()) {
      toast({
        title: "Display name required",
        description: "Provide a clear corridor display name.",
        variant: "destructive",
      });
      return;
    }

    const categoryIcon: Record<RailCategory, string> = {
      sepa: "account_balance",
      crypto: "token",
      ewallet: "account_balance_wallet",
      cardpush: "credit_card",
    };

    const currencySymbol = formCurrencies[0] === "EUR" ? "€" : "$";
    const statusValue: RailStatus = formEnv === "production" ? "Active" : "Test Mode";

    if (editingRailId) {
      setRails((prev) =>
        prev.map((item) =>
          item.id === editingRailId
            ? {
                ...item,
                name: formName.trim(),
                category: formCategory,
                icon: categoryIcon[formCategory],
                adapter: formAdapter,
                currencies: formCurrencies,
                minTicket: `${currencySymbol}${formMinTicket}`,
                maxTicket: `${currencySymbol}${formMaxTicket} ${formCurrencies[0] ?? "USD"}`,
                sla: formSla,
                dualCustodyCap: formDualCap,
                environment: formEnv,
                status: statusValue,
                enabled: true,
                metaTone: "primary",
                metaValue: formEnv === "production" ? "HSM Live Keys Verified" : "Sandbox Mode Active",
                connectionLabel: `Connected · ${formName.trim()}`,
                apiUrl: formApiUrl,
                clientId: formClientId,
                mt940Enabled: formMt940,
                instantDisburse: formInstant,
                antiHedgingScreen: formAntiHedge,
              }
            : item
        )
      );
      recordAudit({
        action: "payout_rail.update",
        entityType: "payout_rail",
        entityId: editingRailId,
        reason: `Updated payout rail ${formName.trim()} (${formEnv})`,
      });
      toast({
        title: `Updated ${formName.trim()}`,
        description: "Rail caps, currencies, and gateway credentials saved.",
      });
    } else {
      const newRail: PayoutRail = {
        id: `rail-custom-${Date.now()}`,
        name: formName.trim(),
        subtitle: formCategory === "crypto" ? "Multi-Sig Vault" : "Configured Treasury Rail",
        category: formCategory,
        icon: categoryIcon[formCategory],
        status: statusValue,
        enabled: true,
        currencies: formCurrencies,
        networkTag: formEnv === "production" ? "Live Corridor" : "Sandbox Corridor",
        minTicket: `${currencySymbol}${formMinTicket}`,
        maxTicket: `${currencySymbol}${formMaxTicket} ${formCurrencies[0] ?? "USD"}`,
        sla: formSla,
        metaLabel: "Gateway Health:",
        metaValue: formEnv === "production" ? "mTLS Verified" : "Sandbox Provisioned",
        metaTone: "primary",
        connectionLabel: `Connected · ${formName.trim()}`,
        adapter: formAdapter,
        environment: formEnv,
        apiUrl: formApiUrl,
        clientId: formClientId,
        dualCustodyCap: formDualCap,
        mt940Enabled: formMt940,
        instantDisburse: formInstant,
        antiHedgingScreen: formAntiHedge,
      };
      setRails((prev) => [newRail, ...prev]);
      recordAudit({
        action: "payout_rail.create",
        entityType: "payout_rail",
        entityId: newRail.id,
        reason: `Provisioned payout rail ${newRail.name} (${formCurrencies.join(", ")})`,
      });
      toast({
        title: `Provisioned ${newRail.name}`,
        description: `Enabled for ${formCurrencies.join(", ")} in ${formEnv} mode.`,
      });
    }
    setSheetOpen(false);
  };

  const handleDownloadApiSpecs = () => {
    const spec = {
      schema: "terra.treasury.rail.adapter.v2.4",
      generatedAt: new Date().toISOString(),
      adapter: formAdapter,
      endpoint: formApiUrl,
      supportedCurrencies: formCurrencies,
      mtlsRequired: true,
    };
    const blob = new Blob([JSON.stringify(spec, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "payout-rail-adapter-spec.json";
    a.click();
    URL.revokeObjectURL(url);
    toast({
      title: "API specification downloaded",
      description: "Saved payout-rail-adapter-spec.json for treasury gateway engineering.",
    });
  };

  const handleSaveGlobalPolicy = () => {
    const updated: GlobalPolicyState = {
      ...policyDraft,
      lastUpdated: "Just now",
    };
    setSavedPolicy(updated);
    setPolicyDraft(updated);
    recordAudit({
      action: "payout_policy.save",
      entityType: "payout_policy",
      entityId: "global-clearing-rules",
      reason: `Updated global payout caps (${updated.dualCustodyThreshold} dual-custody, ${updated.dailyFirmLimit} daily limit)`,
    });
    toast({
      title: "Global disbursement policy saved",
      description: "Clearing thresholds and surveillance rules updated across all active rails.",
    });
  };

  const handleDiscardPolicy = () => {
    setPolicyDraft(savedPolicy);
    toast({
      title: "Policy edits discarded",
      description: "Reverted to last signed SOX 404 clearing configuration.",
    });
  };

  const renderStatusPill = (status: RailStatus) => {
    if (status === "Active") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-fixed text-primary-foreground-fixed text-[11px] font-bold">
          <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
          Active
        </span>
      );
    }
    if (status === "Requires Review") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-tertiary-container/30 text-on-tertiary-container text-[11px] font-bold">
          <span className="w-1.5 h-1.5 rounded-full bg-tertiary"></span>
          Requires Review
        </span>
      );
    }
    if (status === "Test Mode") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-secondary-fixed text-on-secondary-fixed text-[11px] font-bold">
          <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground"></span>
          Test Mode
        </span>
      );
    }
    if (status === "Setup Required") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-error-container text-destructive-foreground-container text-[11px] font-bold">
          <span className="w-1.5 h-1.5 rounded-full bg-error"></span>
          Setup Required
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container-highest text-on-surface-variant text-[11px] font-bold">
        <span className="w-1.5 h-1.5 rounded-full bg-outline"></span>
        Disabled
      </span>
    );
  };

  return (
    <>
      <div className="flex flex-col w-full space-y-8">
        <section className="flex flex-wrap items-center justify-between gap-4 py-1">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate("overview")}
              className="font-label text-[11px] font-bold tracking-widest text-muted-foreground uppercase hover:text-on-surface transition-colors"
            >
              Operations Core
            </button>
            <span className="text-muted-foreground/60 text-xs">/</span>
            <button
              type="button"
              onClick={() => navigate("payouts")}
              className="font-label text-[11px] font-bold tracking-widest text-muted-foreground uppercase hover:text-on-surface transition-colors"
            >
              Payouts
            </button>
            <span className="text-muted-foreground/60 text-xs">/</span>
            <span className="font-label text-[11px] font-extrabold tracking-widest text-primary uppercase">
              Methods Configuration
            </span>
          </div>
          <div className="flex items-center gap-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface-container-low text-on-surface text-xs font-semibold shadow-sm">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
              </span>
              <span className="font-mono text-[11px] tracking-tight text-on-surface">
                {"GATEWAY ROUTING ENGINE // MULTI-RAIL ACTIVE"}
              </span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container text-[11px] font-semibold">
              <PortalIcon name="lock" className="text-[14px] text-tertiary" />
              <span>PCI-DSS / ISO 27001 VAULT ENCRYPTED</span>
            </div>
          </div>
        </section>

        <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-primary-fixed flex items-center justify-center text-primary-foreground-fixed shadow-sm shrink-0">
              <PortalIcon name="account_balance" className="text-[26px]" />
            </div>
            <div>
              <div className="flex items-center gap-3">
                <h1 className="font-headline text-2xl lg:text-3xl font-bold tracking-tight text-on-surface">
                  Payout Methods Configuration
                </h1>
                <span className="px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-mono text-[11px] font-semibold">
                  v4.8-PROD
                </span>
              </div>
              <p className="font-body text-sm text-on-surface-variant mt-1 max-w-2xl leading-relaxed">
                Manage enabled disbursement rails, transaction caps, API gateway credentials, and dual-custody settlement thresholds.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleTestAllConnections}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container text-on-surface text-xs font-bold hover:bg-surface-container-high transition-all shadow-sm active:scale-[0.98]"
            >
              <PortalIcon name="sensors" className="text-[18px] text-primary" />
              <span>Test All Connections</span>
            </button>
            <button
              type="button"
              onClick={openCreateSheet}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:opacity-95 transition-all shadow-sm active:scale-[0.98]"
            >
              <PortalIcon name="add" className="text-[18px]" />
              <span>Add Payout Method</span>
            </button>
          </div>
        </header>

        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between relative overflow-hidden">
            <div className="flex items-center justify-between mb-3">
              <span className="font-label text-xs font-bold uppercase tracking-wider text-muted-foreground">Active Methods</span>
              <span className="w-8 h-8 rounded-lg bg-primary-fixed/60 flex items-center justify-center text-primary">
                <PortalIcon name="check_circle" className="text-[18px]" />
              </span>
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-3xl font-bold text-on-surface">{activeCount} Active</span>
                <span className="text-xs font-bold text-primary font-mono">{activePct}%</span>
              </div>
              <p className="font-body text-xs text-on-surface-variant mt-1.5 flex items-center gap-1">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary"></span>
                Disbursing via 4 Rails · 99.98% Gateway Uptime
              </p>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between relative overflow-hidden">
            <div className="flex items-center justify-between mb-3">
              <span className="font-label text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Configured</span>
              <span className="w-8 h-8 rounded-lg bg-surface-container-high flex items-center justify-center text-muted-foreground">
                <PortalIcon name="hub" className="text-[18px]" />
              </span>
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-3xl font-bold text-on-surface">{rails.length} Methods</span>
                <span className="px-2 py-0.5 rounded-full bg-surface-container-highest text-on-surface-variant text-[11px] font-semibold">
                  {rails.length - activeCount} Staged / Off
                </span>
              </div>
              <p className="font-body text-xs text-on-surface-variant mt-1.5">
                Dual-custody enforced on automated routes
              </p>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between relative overflow-hidden">
            <div className="flex items-center justify-between mb-3">
              <span className="font-label text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Largest Single Ticket Cap
              </span>
              <span className="w-8 h-8 rounded-lg bg-secondary-container flex items-center justify-center text-on-secondary-container">
                <PortalIcon name="payments" className="text-[18px]" />
              </span>
            </div>
            <div>
              <div className="font-headline text-2xl font-bold text-on-surface font-mono tracking-tight">
                $100,000.00 USD
              </div>
              <p className="font-body text-xs text-on-surface-variant mt-1.5">
                SWIFT &amp; SEPA Institutional Direct
              </p>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between relative overflow-hidden">
            <div className="flex items-center justify-between mb-3">
              <span className="font-label text-xs font-bold uppercase tracking-wider text-tertiary">
                Pending Gateway Review
              </span>
              <span className="w-8 h-8 rounded-lg bg-tertiary-fixed/60 flex items-center justify-center text-on-tertiary-container">
                <PortalIcon name="emergency_home" className="text-[18px]" />
              </span>
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-3xl font-bold text-on-surface">{reviewCount} Rails</span>
                <span className="px-2 py-0.5 rounded-full bg-tertiary-container/30 text-on-tertiary-container text-[11px] font-bold">
                  Action Needed
                </span>
              </div>
              <p className="font-body text-xs text-tertiary mt-1.5 font-medium">
                Wise API Key Expiring in 4d · Sandbox / Pending Setup
              </p>
            </div>
          </div>
        </section>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
          <div>
            <h2 className="font-headline text-lg font-bold text-on-surface">Disbursement Rails &amp; Adapters</h2>
            <p className="font-body text-xs text-on-surface-variant">
              Live gateway telemetry, balance caps, and signer health
            </p>
          </div>
          <div className="inline-flex p-1 rounded-xl bg-surface-container-low text-xs font-semibold">
            <button
              type="button"
              onClick={() => setFilterTab("all")}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                filterTab === "all"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              All ({rails.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab("active")}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                filterTab === "active"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              Active ({activeCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab("review")}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                filterTab === "review"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              Needs Review ({reviewCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab("disabled")}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                filterTab === "disabled"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              Disabled ({disabledCount})
            </button>
          </div>
        </div>

        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {visibleRails.map((rail) => (
            <article
              key={rail.id}
              className={`p-6 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between space-y-5 transition-all hover:shadow-md ${
                rail.status === "Disabled" ? "opacity-80 hover:opacity-100" : ""
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shadow-sm ${
                        rail.status === "Requires Review"
                          ? "bg-tertiary-fixed/60 text-on-tertiary-container"
                          : rail.status === "Test Mode"
                          ? "bg-secondary-container text-on-secondary-container"
                          : rail.status === "Disabled"
                          ? "bg-surface-container-high text-on-surface-variant"
                          : "bg-surface-container-high text-primary"
                      }`}
                    >
                      <PortalIcon name={rail.icon} className="text-[24px]" />
                    </div>
                    <div>
                      <h3 className="font-headline text-base font-bold text-on-surface">{rail.name}</h3>
                      <p className="font-label text-[11px] text-on-surface-variant">{rail.subtitle}</p>
                    </div>
                  </div>
                  {renderStatusPill(rail.status)}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {rail.currencies.map((code) => (
                    <span
                      key={code}
                      className="px-2 py-0.5 rounded-md bg-surface-container-high text-on-surface font-mono text-[11px] font-semibold"
                    >
                      {code}
                    </span>
                  ))}
                  {rail.networkTag && (
                    <span className="text-[11px] text-on-surface-variant ms-1 font-mono">{rail.networkTag}</span>
                  )}
                </div>

                <div className="space-y-2 pt-2 bg-surface-container/60 p-3.5 rounded-lg text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-on-surface-variant font-medium">Min / Max Ticket:</span>
                    <span className="font-mono font-bold text-on-surface">
                      {rail.minTicket} – {rail.maxTicket}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-on-surface-variant font-medium">Processing SLA:</span>
                    <span
                      className={`font-semibold ${
                        rail.status === "Disabled" ? "text-error" : "text-on-surface"
                      }`}
                    >
                      {rail.sla}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-on-surface-variant font-medium">{rail.metaLabel}</span>
                    <span
                      className={`font-mono text-[11px] font-semibold ${
                        rail.metaTone === "error"
                          ? "text-error"
                          : rail.metaTone === "tertiary"
                          ? "text-tertiary font-bold"
                          : "text-primary"
                      }`}
                    >
                      {rail.metaValue}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      rail.status === "Requires Review"
                        ? "bg-tertiary animate-pulse"
                        : rail.status === "Test Mode"
                        ? "bg-muted-foreground"
                        : rail.status === "Disabled" || rail.status === "Setup Required"
                        ? "bg-error"
                        : "bg-primary"
                    }`}
                  ></span>
                  <span className="text-on-surface-variant truncate">{rail.connectionLabel}</span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 bg-surface-container-lowest/40 -mx-6 -mb-6 px-6 py-4 rounded-b-xl">
                <label className="inline-flex items-center cursor-pointer gap-2">
                  <input
                    checked={rail.enabled}
                    onChange={() => handleToggleRail(rail)}
                    className="sr-only peer"
                    type="checkbox"
                  />
                  <div className="w-9 h-5 bg-surface-container-highest peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary relative"></div>
                  <span className="text-xs font-semibold text-on-surface">
                    {rail.enabled ? "Enabled" : rail.status === "Disabled" ? "Disabled" : "Staged"}
                  </span>
                </label>
                <div className="flex items-center gap-3">
                  {rail.status === "Disabled" ? (
                    <button
                      type="button"
                      onClick={() => handleRelinkRail(rail)}
                      className="text-xs font-bold text-tertiary hover:underline"
                    >
                      Re-link
                    </button>
                  ) : rail.status === "Setup Required" ? (
                    <button
                      type="button"
                      onClick={() => openEditSheet(rail)}
                      className="text-xs font-bold text-primary hover:underline"
                    >
                      Configure
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleTestSingleRail(rail)}
                      className="text-xs font-bold text-primary hover:underline"
                    >
                      Test Payout
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEditSheet(rail)}
                    className="px-3 py-1.5 rounded-lg bg-surface-container text-on-surface text-xs font-bold hover:bg-surface-container-high transition-colors"
                  >
                    Edit
                  </button>
                </div>
              </div>
            </article>
          ))}
        </section>

        <section className="p-8 rounded-2xl bg-surface-container-low shadow-sm space-y-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-tertiary-container/30 flex items-center justify-center text-on-tertiary-container shadow-sm shrink-0">
                <PortalIcon name="shield_lock" className="text-[26px]" />
              </div>
              <div>
                <h2 className="font-headline text-xl font-bold tracking-tight text-on-surface">
                  Global Disbursement Policy &amp; Automated Clearing Rules
                </h2>
                <p className="font-body text-xs text-on-surface-variant mt-0.5 leading-relaxed">
                  Control cross-rail risk parameters, multi-sig dual authorizations, and default treasury routing.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-start md:self-auto">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-fixed text-primary-foreground-fixed font-mono text-[11px] font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                POLICY ENFORCED
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
            <div className="space-y-1.5">
              <label className="font-label text-xs font-bold text-on-surface uppercase tracking-wider block">
                Default Settlement Currency
              </label>
              <div className="relative">
                <select
                  value={policyDraft.defaultCurrency}
                  onChange={(e) =>
                    setPolicyDraft((prev) => ({ ...prev, defaultCurrency: e.target.value }))
                  }
                  className="w-full px-4 py-2.5 rounded-xl bg-surface-container text-xs font-bold text-on-surface focus:outline-none focus:ring-1 focus:ring-primary appearance-none cursor-pointer"
                >
                  <option>USD — United States Dollar</option>
                  <option>EUR — European Euro</option>
                  <option>GBP — British Pound Sterling</option>
                </select>
                <PortalIcon
                  name="expand_more"
                  className="absolute end-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px] pointer-events-none"
                />
              </div>
              <p className="font-body text-[11px] text-on-surface-variant">
                Firm benchmark currency for conversion quotes and accounting reconciliations.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="font-label text-xs font-bold text-on-surface uppercase tracking-wider block">
                Dual-Custody Approval Threshold
              </label>
              <div className="relative">
                <PortalIcon
                  name="verified"
                  className="absolute start-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]"
                />
                <input
                  value={policyDraft.dualCustodyThreshold}
                  onChange={(e) =>
                    setPolicyDraft((prev) => ({ ...prev, dualCustodyThreshold: e.target.value }))
                  }
                  className="w-full ps-10 pe-4 py-2.5 rounded-xl bg-surface-container text-xs font-mono font-bold text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                  type="text"
                />
              </div>
              <p className="font-body text-[11px] text-on-surface-variant">
                Single requests above this amount require secondary supervisor sign-off before dispatch.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="font-label text-xs font-bold text-on-surface uppercase tracking-wider block">
                24h Cumulative Trader Velocity Cap
              </label>
              <div className="relative">
                <PortalIcon
                  name="speed"
                  className="absolute start-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]"
                />
                <input
                  value={policyDraft.velocityCap24h}
                  onChange={(e) =>
                    setPolicyDraft((prev) => ({ ...prev, velocityCap24h: e.target.value }))
                  }
                  className="w-full ps-10 pe-4 py-2.5 rounded-xl bg-surface-container text-xs font-mono font-bold text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                  type="text"
                />
              </div>
              <p className="font-body text-[11px] text-on-surface-variant">
                Total payout allowance per trader within a rolling 24-hour surveillance window.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="font-label text-xs font-bold text-on-surface uppercase tracking-wider block">
                Daily Aggregate Firm Disbursement Limit
              </label>
              <div className="relative">
                <PortalIcon
                  name="account_balance"
                  className="absolute start-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]"
                />
                <input
                  value={policyDraft.dailyFirmLimit}
                  onChange={(e) =>
                    setPolicyDraft((prev) => ({ ...prev, dailyFirmLimit: e.target.value }))
                  }
                  className="w-full ps-10 pe-4 py-2.5 rounded-xl bg-surface-container text-xs font-mono font-bold text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                  type="text"
                />
              </div>
              <p className="font-body text-[11px] text-on-surface-variant">
                Hard stop on automated hot vault and bank batch dispatches per calendar day.
              </p>
            </div>
          </div>

          <div className="pt-4">
            <h3 className="font-headline text-sm font-bold text-on-surface uppercase tracking-wider mb-4">
              Surveillance Checks &amp; Automation Flags
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="flex items-start gap-4 p-4 rounded-xl bg-surface-container/60 cursor-pointer hover:bg-surface-container transition-colors">
                <input
                  checked={policyDraft.cryptoWhitelisting}
                  onChange={(e) =>
                    setPolicyDraft((prev) => ({ ...prev, cryptoWhitelisting: e.target.checked }))
                  }
                  className="sr-only peer"
                  type="checkbox"
                />
                <div className="w-10 h-5 bg-surface-container-highest peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary relative shrink-0 mt-0.5"></div>
                <div className="space-y-1">
                  <span className="font-headline text-xs font-bold text-on-surface block">
                    Mandatory Crypto Address Whitelisting
                  </span>
                  <p className="font-body text-[11px] text-on-surface-variant leading-relaxed">
                    Traders must hold address for 48 hours before requesting crypto withdrawals.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-4 p-4 rounded-xl bg-surface-container/60 cursor-pointer hover:bg-surface-container transition-colors">
                <input
                  checked={policyDraft.mt940Reconcile}
                  onChange={(e) =>
                    setPolicyDraft((prev) => ({ ...prev, mt940Reconcile: e.target.checked }))
                  }
                  className="sr-only peer"
                  type="checkbox"
                />
                <div className="w-10 h-5 bg-surface-container-highest peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary relative shrink-0 mt-0.5"></div>
                <div className="space-y-1">
                  <span className="font-headline text-xs font-bold text-on-surface block">
                    Automated Bank Reconcile &amp; MT940 Matching
                  </span>
                  <p className="font-body text-[11px] text-on-surface-variant leading-relaxed">
                    Synchronize bank ledger end-of-day balances automatically with GL Account #2100.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-4 p-4 rounded-xl bg-surface-container/60 cursor-pointer hover:bg-surface-container transition-colors">
                <input
                  checked={policyDraft.weekendLock}
                  onChange={(e) =>
                    setPolicyDraft((prev) => ({ ...prev, weekendLock: e.target.checked }))
                  }
                  className="sr-only peer"
                  type="checkbox"
                />
                <div className="w-10 h-5 bg-surface-container-highest peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary relative shrink-0 mt-0.5"></div>
                <div className="space-y-1">
                  <span className="font-headline text-xs font-bold text-on-surface block">
                    Weekend Disbursement Lock
                  </span>
                  <p className="font-body text-[11px] text-on-surface-variant leading-relaxed">
                    Hold bank wires during non-clearing bank holidays and weekends.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-4 p-4 rounded-xl bg-surface-container/60 cursor-pointer hover:bg-surface-container transition-colors">
                <input
                  checked={policyDraft.antiHedging}
                  onChange={(e) =>
                    setPolicyDraft((prev) => ({ ...prev, antiHedging: e.target.checked }))
                  }
                  className="sr-only peer"
                  type="checkbox"
                />
                <div className="w-10 h-5 bg-surface-container-highest peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary relative shrink-0 mt-0.5"></div>
                <div className="space-y-1">
                  <span className="font-headline text-xs font-bold text-on-surface block">
                    Pre-Flight Algorithmic Anti-Hedging Enforcement
                  </span>
                  <p className="font-body text-[11px] text-on-surface-variant leading-relaxed">
                    Block payout creation if trader has open hedged positions or proxy IP collisions.
                  </p>
                </div>
              </label>
            </div>
          </div>

          <div className="pt-6 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-surface-container/40 -mx-8 -mb-8 px-8 py-5 rounded-b-2xl">
            <div className="flex items-center gap-2 text-xs text-on-surface-variant font-medium">
              <PortalIcon name="history_edu" className="text-[16px] text-primary" />
              <span>
                Last policy update by <strong>Morgan Vance (Senior Desk Operator)</strong> · {savedPolicy.lastUpdated} · SOX 404 Signed
              </span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleDiscardPolicy}
                className="px-5 py-2.5 rounded-xl bg-surface-container text-on-surface text-xs font-bold hover:bg-surface-container-high transition-colors active:scale-[0.98]"
              >
                Discard Changes
              </button>
              <button
                type="button"
                onClick={handleSaveGlobalPolicy}
                className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:opacity-95 shadow-sm transition-all active:scale-[0.98] inline-flex items-center gap-2"
              >
                <span>Save Policy &amp; Thresholds</span>
                <PortalIcon name="check" className="text-[16px]" />
              </button>
            </div>
          </div>
        </section>
      </div>

      {sheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex justify-end bg-[#1e1a13]/35 backdrop-blur-[3px] transition-opacity duration-300"
          id="slideover-backdrop"
        >
          <div className="w-full max-w-[590px] h-full bg-surface-container-lowest shadow-2xl flex flex-col z-50 animate-in slide-in-from-right duration-300">
            <div className="p-6 bg-surface-container-low flex flex-col gap-2 relative shrink-0 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="inline-flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                  <span className="font-mono text-[11px] tracking-widest uppercase font-semibold text-muted-foreground">
                    {"Treasury Rails // Gateway Onboarding"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSheetOpen(false)}
                  className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface flex items-center justify-center transition-colors"
                  id="close-drawer-btn"
                  title="Close Panel"
                >
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>
              <div>
                <h2 className="font-headline text-2xl font-bold text-on-surface tracking-tight leading-snug">
                  {editingRailId ? `Edit Rail: ${formName}` : "Add Payout Method"}
                </h2>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Configure disbursement rail, API credentials, and currency corridors.
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-7 text-xs bg-surface-container-lowest">
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-label text-[11px] font-bold tracking-wider text-muted-foreground uppercase flex items-center gap-1.5">
                    <PortalIcon name="account_balance" className="text-[15px] text-primary" />
                    1. Method Type Corridor
                  </span>
                  <span className="text-[10px] text-on-surface-variant font-medium">
                    Select primary clearing standard
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3" id="method-type-group">
                  {[
                    {
                      value: "sepa" as const,
                      icon: "account_balance",
                      title: "Bank Wire / SEPA",
                      desc: "ISO 20022 SCT & SCT-Inst Gateway",
                    },
                    {
                      value: "crypto" as const,
                      icon: "token",
                      title: "Crypto On-Chain",
                      desc: "MPC Multi-Sig / Vault Custody",
                    },
                    {
                      value: "ewallet" as const,
                      icon: "account_balance_wallet",
                      title: "Commercial E-Wallet",
                      desc: "Wise Business, PayPal, Skrill API",
                    },
                    {
                      value: "cardpush" as const,
                      icon: "credit_card",
                      title: "Direct Card Push",
                      desc: "Visa Direct / Mastercard Send",
                    },
                  ].map((opt) => {
                    const active = formCategory === opt.value;
                    return (
                      <label
                        key={opt.value}
                        className={`group relative flex flex-col p-3.5 rounded-xl cursor-pointer transition-all ${
                          active
                            ? "bg-primary-fixed/20 ring-2 ring-primary"
                            : "bg-surface-container-low hover:bg-surface-container"
                        }`}
                      >
                        <input
                          checked={active}
                          onChange={() => setFormCategory(opt.value)}
                          className="sr-only"
                          name="rail_type"
                          type="radio"
                          value={opt.value}
                        />
                        <div className="flex items-center justify-between mb-1.5">
                          <PortalIcon
                            name={opt.icon}
                            className={`text-[20px] ${active ? "text-primary" : "text-muted-foreground"}`}
                          />
                          {active ? (
                            <PortalIcon name="check_circle" className="text-primary text-[18px]" />
                          ) : (
                            <span className="w-4 h-4 rounded-full bg-surface-container-highest"></span>
                          )}
                        </div>
                        <p className="font-bold text-on-surface text-xs leading-snug">{opt.title}</p>
                        <p className="text-[11px] text-on-surface-variant leading-tight mt-0.5">{opt.desc}</p>
                      </label>
                    );
                  })}
                </div>
              </section>

              <section className="space-y-4 pt-2">
                <div className="flex items-center justify-between">
                  <span className="font-label text-[11px] font-bold tracking-wider text-muted-foreground uppercase flex items-center gap-1.5">
                    <PortalIcon name="tune" className="text-[15px] text-tertiary" />
                    2. Basic Configuration
                  </span>
                  <span className="text-[10px] text-on-surface-variant">Core Parameters</span>
                </div>
                <div className="space-y-3.5">
                  <div>
                    <label className="block text-[11px] font-bold text-on-surface uppercase tracking-wider mb-1.5">
                      Display Name
                    </label>
                    <input
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-surface-container-low text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary shadow-sm"
                      placeholder="e.g. Deutsche Bank SEPA Instant Primary"
                      type="text"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-on-surface uppercase tracking-wider mb-1.5">
                      Rail Adapter Driver
                    </label>
                    <div className="relative">
                      <select
                        value={formAdapter}
                        onChange={(e) => setFormAdapter(e.target.value)}
                        className="w-full appearance-none px-3.5 py-2.5 pe-10 rounded-lg bg-surface-container-low text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary shadow-sm cursor-pointer"
                      >
                        <option>SEPA ISO 20022 SCT-Inst Gateway v2.4 (RT1 / TIPS)</option>
                        <option>EBICS Corporate Direct Transfer Service v3.0</option>
                        <option>Swift Alliance Gateway via ISO pacs.008</option>
                        <option>Fireblocks MPC Vault Custody Adapter v3.2</option>
                        <option>Wise Platform Batch Transfers API v3</option>
                        <option>PayPal Payouts REST API v1</option>
                      </select>
                      <PortalIcon
                        name="expand_more"
                        className="absolute end-3 top-1/2 -translate-y-1/2 text-on-surface-variant pointer-events-none text-[18px]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-on-surface uppercase tracking-wider mb-1.5">
                      Supported Settlement Currencies
                    </label>
                    <div className="flex items-center flex-wrap gap-2" id="currency-pills">
                      {AVAILABLE_CURRENCIES.map((code) => {
                        const selected = formCurrencies.includes(code);
                        return (
                          <button
                            key={code}
                            onClick={() => handleToggleCurrency(code)}
                            className={`curr-pill px-3 py-1.5 rounded-full text-xs transition-all flex items-center gap-1.5 ${
                              selected
                                ? "font-bold bg-primary text-primary-foreground shadow-sm"
                                : "font-semibold bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest"
                            }`}
                            type="button"
                          >
                            {selected && <PortalIcon name="check" className="text-[14px]" />}
                            {code}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </section>

              <section className="space-y-4 pt-2">
                <div className="flex items-center justify-between">
                  <span className="font-label text-[11px] font-bold tracking-wider text-muted-foreground uppercase flex items-center gap-1.5">
                    <PortalIcon name="speed" className="text-[15px] text-tertiary" />
                    3. Transaction &amp; Clearing Limits
                  </span>
                  <span className="text-[10px] text-on-surface-variant">Tier-1 Safeguards</span>
                </div>
                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[11px] font-bold text-on-surface uppercase tracking-wider mb-1.5">
                      Min Ticket Size
                    </label>
                    <input
                      value={formMinTicket}
                      onChange={(e) => setFormMinTicket(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-surface-container-low text-xs font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-primary shadow-sm"
                      type="text"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-on-surface uppercase tracking-wider mb-1.5">
                      Max Single Ticket Cap
                    </label>
                    <input
                      value={formMaxTicket}
                      onChange={(e) => setFormMaxTicket(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-surface-container-low text-xs font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-primary shadow-sm"
                      type="text"
                    />
                  </div>
                </div>
                <div className="space-y-3.5">
                  <div>
                    <label className="block text-[11px] font-bold text-on-surface uppercase tracking-wider mb-1.5">
                      Processing SLA Target
                    </label>
                    <input
                      value={formSla}
                      onChange={(e) => setFormSla(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-surface-container-low text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary shadow-sm"
                      type="text"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-bold text-on-surface uppercase tracking-wider">
                        Dual-Custody Override Threshold
                      </label>
                      <span className="text-[10px] text-tertiary font-semibold flex items-center gap-1">
                        <PortalIcon name="gavel" className="text-[13px]" />
                        Supervisor Sign-off
                      </span>
                    </div>
                    <input
                      value={formDualCap}
                      onChange={(e) => setFormDualCap(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-surface-container-low text-xs font-mono font-bold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary shadow-sm"
                      type="text"
                    />
                  </div>
                </div>
              </section>

              <section className="space-y-4 pt-2">
                <div className="flex items-center justify-between">
                  <span className="font-label text-[11px] font-bold tracking-wider text-muted-foreground uppercase flex items-center gap-1.5">
                    <PortalIcon name="key" className="text-[15px] text-tertiary" />
                    4. Gateway Integration &amp; Authentication
                  </span>
                  <span className="text-[10px] text-on-surface-variant font-mono">TLS 1.3 / mTLS</span>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-on-surface uppercase tracking-wider mb-2">
                    Environment Mode
                  </label>
                  <div className="inline-flex p-1 rounded-xl bg-surface-container-high w-full">
                    <button
                      type="button"
                      onClick={() => setFormEnv("sandbox")}
                      className={`flex-1 py-1.5 rounded-lg text-xs transition-colors ${
                        formEnv === "sandbox"
                          ? "font-bold bg-surface-container-lowest text-primary shadow-sm"
                          : "font-semibold text-on-surface-variant hover:text-on-surface"
                      }`}
                    >
                      Sandbox / Test Mode
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormEnv("production")}
                      className={`flex-1 py-1.5 rounded-lg text-xs flex items-center justify-center gap-1.5 transition-colors ${
                        formEnv === "production"
                          ? "font-bold bg-surface-container-lowest text-primary shadow-sm"
                          : "font-semibold text-on-surface-variant hover:text-on-surface"
                      }`}
                    >
                      {formEnv === "production" && (
                        <span className="w-1.5 h-1.5 rounded-full bg-primary animate-ping"></span>
                      )}
                      Production Active
                    </button>
                  </div>
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold text-on-surface uppercase tracking-wider mb-1.5">
                      API Gateway Base URL
                    </label>
                    <input
                      value={formApiUrl}
                      onChange={(e) => setFormApiUrl(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-surface-container-low font-mono text-[11px] text-on-surface focus:outline-none focus:ring-2 focus:ring-primary shadow-sm"
                      type="text"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-on-surface uppercase tracking-wider mb-1.5">
                      Client ID / Merchant Key
                    </label>
                    <input
                      value={formClientId}
                      onChange={(e) => setFormClientId(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-surface-container-low font-mono text-[11px] text-on-surface focus:outline-none focus:ring-2 focus:ring-primary shadow-sm"
                      type="text"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-on-surface uppercase tracking-wider mb-1.5">
                      Private Signing Key / HSM Vault Token
                    </label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <input
                          value={formSigningKey}
                          onChange={(e) => setFormSigningKey(e.target.value)}
                          className="w-full px-3.5 py-2.5 pe-9 rounded-lg bg-surface-container-low font-mono text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary shadow-sm"
                          type={showSigningKey ? "text" : "password"}
                        />
                        <button
                          type="button"
                          aria-label={showSigningKey ? "Hide signing key" : "Show signing key"}
                          onClick={() => setShowSigningKey((v) => !v)}
                          className="absolute end-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface"
                        >
                          <PortalIcon name={showSigningKey ? "visibility" : "visibility_off"} className="text-[16px]" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={handlePingKey}
                        className="px-3.5 py-2 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-semibold text-xs whitespace-nowrap shadow-sm transition-colors flex items-center gap-1.5"
                        id="ping-key-btn"
                      >
                        <PortalIcon name="network_ping" className="text-[15px] text-primary" />
                        <span>Test Key Ping</span>
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-on-surface uppercase tracking-wider mb-1.5">
                      Webhook Listener Secret
                    </label>
                    <input
                      value={formWebhookSecret}
                      onChange={(e) => setFormWebhookSecret(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-surface-container-low font-mono text-[11px] text-on-surface focus:outline-none focus:ring-2 focus:ring-primary shadow-sm"
                      type="text"
                    />
                  </div>
                </div>
              </section>

              <section className="space-y-3.5 pt-2">
                <div className="flex items-center justify-between">
                  <span className="font-label text-[11px] font-bold tracking-wider text-muted-foreground uppercase flex items-center gap-1.5">
                    <PortalIcon name="shield" className="text-[15px] text-tertiary" />
                    5. Operational Surveillance &amp; Safety Switches
                  </span>
                  <span className="text-[10px] text-primary font-bold">STRICT POLICIES</span>
                </div>
                <div className="space-y-3 rounded-xl bg-surface-container-low p-4 shadow-sm">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="font-bold text-on-surface text-xs">
                        Require MT940 End-of-Day Ledger Reconcile
                      </p>
                      <p className="text-[11px] text-on-surface-variant">
                        Automated daily balance verification vs. banking telemetry feed.
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        checked={formMt940}
                        onChange={(e) => setFormMt940(e.target.checked)}
                        className="sr-only peer"
                        type="checkbox"
                      />
                      <div className="w-10 h-6 bg-surface-container-highest peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                    </label>
                  </div>
                  <div className="flex items-center justify-between gap-4 pt-2">
                    <div>
                      <p className="font-bold text-on-surface text-xs">Enable Immediate Live Disbursements</p>
                      <p className="text-[11px] text-on-surface-variant">
                        Queue cleared requests to bank gateway without manual batch dispatch.
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        checked={formInstant}
                        onChange={(e) => setFormInstant(e.target.checked)}
                        className="sr-only peer"
                        type="checkbox"
                      />
                      <div className="w-10 h-6 bg-surface-container-highest peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                    </label>
                  </div>
                  <div className="flex items-center justify-between gap-4 pt-2">
                    <div>
                      <p className="font-bold text-on-surface text-xs">Pre-flight IP &amp; Anti-Hedging Screening</p>
                      <p className="text-[11px] text-on-surface-variant">
                        Halt settlement on any account with concurrent breach or flagged proxy footprint.
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        checked={formAntiHedge}
                        onChange={(e) => setFormAntiHedge(e.target.checked)}
                        className="sr-only peer"
                        type="checkbox"
                      />
                      <div className="w-10 h-6 bg-surface-container-highest peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                    </label>
                  </div>
                </div>
              </section>
            </div>

            <div className="p-4 px-6 bg-surface-container-low shadow-[0_-2px_12px_rgba(46,50,48,0.06)] flex items-center justify-between shrink-0">
              <button
                type="button"
                onClick={handleDownloadApiSpecs}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-on-surface transition-colors"
              >
                <span>Download Adapter Spec JSON</span>
                <PortalIcon name="north_east" className="text-[14px]" />
              </button>
              <div className="flex items-center gap-3">
                <button
                  className="px-4 py-2.5 rounded-lg text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
                  id="cancel-btn"
                  type="button"
                  onClick={() => setSheetOpen(false)}
                >
                  Cancel
                </button>
                <button
                  className="px-5 py-2.5 rounded-lg bg-primary hover:bg-[#3d6649] text-primary-foreground text-xs font-semibold shadow-sm transition-all flex items-center gap-2"
                  id="submit-rail-btn"
                  type="button"
                  onClick={handleSaveRailSheet}
                >
                  <span>{editingRailId ? "Save Rail Configuration" : "+ Provision & Enable Rail"}</span>
                  <PortalIcon name="arrow_forward" className="text-[16px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {disableTargetRail && (
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-inverse-surface/65 backdrop-blur-[4px] transition-opacity"
        >
          <div className="relative w-full max-w-[620px] max-h-[942px] flex flex-col bg-surface-container-lowest rounded-2xl shadow-[0_20px_60px_-15px_rgba(46,50,48,0.35)] overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="h-1.5 w-full bg-gradient-to-r from-error via-tertiary-container to-error"></div>
            <div className="flex-1 overflow-y-auto px-7 pt-6 pb-5 space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-error-container text-error flex items-center justify-center shrink-0 shadow-sm mt-0.5">
                    <PortalIcon name="block" className="text-[26px]" />
                  </div>
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-error-container text-destructive-foreground-container text-[11px] font-mono font-bold tracking-wider uppercase">
                      <span className="w-1.5 h-1.5 rounded-full bg-error animate-ping"></span>
                      <span>{"Treasury Governance // Disbursement Interruption"}</span>
                    </div>
                    <h2 className="font-headline text-xl font-bold text-on-surface tracking-tight leading-snug">
                      Disable {disableTargetRail.name} Disbursement Rail?
                    </h2>
                    <p className="text-xs text-on-surface-variant font-body leading-relaxed">
                      You are about to deactivate {disableTargetRail.name} ({disableTargetRail.subtitle}).
                    </p>
                  </div>
                </div>
                <button
                  aria-label="Dismiss modal"
                  className="p-1.5 text-on-surface-variant hover:text-on-surface hover:bg-surface-container rounded-lg transition-colors shrink-0"
                  type="button"
                  onClick={() => setDisableRailId(null)}
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>

              <div className="bg-error-container/40 rounded-xl p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-error">
                  <PortalIcon name="warning" className="text-[18px]" />
                  <span className="font-label text-xs font-bold uppercase tracking-wider text-destructive-foreground-container">
                    Immediate Operational Impact:
                  </span>
                </div>
                <ul className="space-y-1.5 ps-6 text-xs text-destructive-foreground-container font-body leading-relaxed list-disc marker:text-error">
                  <li>
                    <span className="font-semibold text-error">Queued Payouts</span> pending dispatch will follow your fallback routing choice below.
                  </li>
                  <li>Trader Portal will immediately hide {disableTargetRail.name} from withdrawal methods.</li>
                  <li>Action is logged in the immutable SOX 404 audit registry.</li>
                </ul>
              </div>

              <div className="bg-surface-container-low rounded-xl p-4 space-y-3.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold font-label text-on-surface tracking-wide uppercase block">
                    Fallback / Alternative Rail Recommendation
                  </label>
                  <div className="relative">
                    <select
                      value={fallbackRail}
                      onChange={(e) => setFallbackRail(e.target.value)}
                      className="w-full bg-surface-container text-xs font-semibold text-on-surface rounded-lg px-3 py-2 pe-9 appearance-none focus:outline-none focus:ring-2 focus:ring-primary shadow-sm"
                    >
                      <option>USDC ERC-20 (Ethereum Mainnet MPC Safe)</option>
                      <option>SWIFT Wire (Barclays Commercial Gateway)</option>
                      <option>SEPA Direct &amp; Instant (Eurozone Clearing)</option>
                      <option>None (Suspend Corridor Inflow Entirely)</option>
                    </select>
                    <PortalIcon
                      name="expand_more"
                      className="absolute end-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant pointer-events-none text-[18px]"
                    />
                  </div>
                </div>
                <div className="space-y-2 pt-1">
                  <span className="text-[11px] font-bold font-label text-on-surface tracking-wide uppercase block">
                    Pending Batch Action
                  </span>
                  <div className="space-y-1.5">
                    <label className="flex items-start gap-2.5 p-2 rounded-lg hover:bg-surface-container cursor-pointer transition-colors">
                      <input
                        checked={pendingBatchAction === "hold"}
                        onChange={() => setPendingBatchAction("hold")}
                        className="mt-0.5 text-primary focus:ring-primary h-3.5 w-3.5"
                        name="batch_action"
                        type="radio"
                      />
                      <div className="text-xs">
                        <span className="font-semibold text-on-surface block">
                          Hold pending requests until rail reactivated
                        </span>
                        <span className="text-[11px] text-on-surface-variant">
                          Freezes current queued batch in awaiting state
                        </span>
                      </div>
                    </label>
                    <label className="flex items-start gap-2.5 p-2 rounded-lg bg-surface-container cursor-pointer transition-colors">
                      <input
                        checked={pendingBatchAction === "reroute"}
                        onChange={() => setPendingBatchAction("reroute")}
                        className="mt-0.5 text-primary focus:ring-primary h-3.5 w-3.5"
                        name="batch_action"
                        type="radio"
                      />
                      <div className="text-xs">
                        <span className="font-semibold text-on-surface block">
                          Automatically reroute eligible pending requests to fallback rail
                        </span>
                        <span className="text-[11px] text-on-surface-variant">
                          Queued payouts migrate to {fallbackRail.split(" ")[0]} corridor instantly
                        </span>
                      </div>
                    </label>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold font-label text-on-surface tracking-wide uppercase block">
                    Deactivation Reason
                  </label>
                  <div className="relative">
                    <select
                      value={deactivateReason}
                      onChange={(e) => setDeactivateReason(e.target.value)}
                      className="w-full bg-surface-container text-xs font-semibold text-on-surface rounded-lg px-3 py-2 pe-9 appearance-none focus:outline-none focus:ring-2 focus:ring-primary shadow-sm"
                    >
                      <option>Scheduled Vault Maintenance</option>
                      <option>Gateway API Key Rotation</option>
                      <option>Regulatory / Compliance Review</option>
                      <option>Emergency Risk Halt</option>
                    </select>
                    <PortalIcon
                      name="expand_more"
                      className="absolute end-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant pointer-events-none text-[18px]"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold font-label text-on-surface tracking-wide uppercase block">
                    Operator Rationale
                  </label>
                  <textarea
                    value={operatorRationale}
                    onChange={(e) => setOperatorRationale(e.target.value)}
                    className="w-full bg-surface-container text-xs text-on-surface font-body rounded-lg p-2.5 focus:outline-none focus:ring-2 focus:ring-primary leading-relaxed shadow-sm resize-none"
                    rows={2}
                  />
                </div>
                <label className="flex items-start gap-2.5 p-2.5 bg-secondary-container/40 rounded-lg cursor-pointer">
                  <input
                    checked={confirmedNotify}
                    onChange={(e) => setConfirmedNotify(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded text-primary focus:ring-primary"
                    type="checkbox"
                  />
                  <span className="text-xs text-on-secondary-container font-semibold leading-snug">
                    I confirm that the Treasury Lead and Head of Risk have been notified of this rail deactivation.
                  </span>
                </label>
              </div>
            </div>

            <div className="px-7 py-4 bg-surface-container-low flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-1.5 text-on-surface-variant text-[11px] font-mono">
                <PortalIcon name="lock" className="text-[14px]" />
                <span>HSM-AUDIT-ID: #DIS-{disableTargetRail.id.toUpperCase()}</span>
              </div>
              <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
                <button
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-colors"
                  type="button"
                  onClick={() => setDisableRailId(null)}
                >
                  Cancel &amp; Keep Rail Active
                </button>
                <button
                  className="px-5 py-2.5 rounded-xl text-xs font-bold text-destructive-foreground bg-error hover:bg-error/90 active:scale-[0.98] transition-all shadow-sm flex items-center gap-1.5"
                  type="button"
                  onClick={handleConfirmDisableRail}
                >
                  <PortalIcon name="power_settings_new" className="text-[16px]" />
                  <span>Confirm &amp; Deactivate Rail</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
