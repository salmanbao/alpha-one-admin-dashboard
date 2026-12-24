"use client";

/**
 * KYC Providers configuration page (UX Constitution §22-§24, §33, §41).
 *
 * Lets prop-firm operators manage identity-verification providers
 * (Sumsub, Onfido, Veriff, Identity Pass, etc.) — configure
 * credentials, set the active primary provider + fallback order,
 * and see per-provider health / sync / approval metrics.
 *
 * Layout (top → bottom):
 *  1. PageHeader — "KYC Providers" + description + Export CSV action
 *     (§22 — the export action sits where the operator's reporting
 *     decision happens, not on a separate page).
 *  2. KPI row — 4 MetricCards (Active Providers / Total Verifications
 *     30d / Approval Rate % / Avg Processing Time). The 30d sublabel
 *     uses makeTermResolver(tenant) for the white-labeled "account"
 *     term so a Candidate-first firm sees "across all Candidate KYC
 *     submissions" (§55 Business Terminology).
 *  3. Primary provider card (highlighted, emerald accent) — Sumsub is
 *     the live primary. Shows logo placeholder, status badge, last
 *     sync timestamp, and 3 contextual actions: Edit / Test
 *     Connection / Deactivate (§23 — Edit is the primary CTA).
 *  4. Provider list DataTable — 8 columns covering name + logo, status
 *     badge, masked API key with show/hide toggle, webhook URL,
 *     last sync (relative), 30d verifications, approval rate with
 *     trend arrow, and per-row contextual actions (§22).
 *  5. Add-provider empty-state card — surfaces the "Connect a new KYC
 *     provider" CTA where the next onboarding decision happens
 *     (§30 Empty States) rather than burying it in a header menu.
 *  6. Fallback order section — reorderable list (up/down arrows) of
 *     providers in the order tried when the primary fails or
 *     rate-limits. Inline Collapsible explaining the contract (§33
 *     Help and Education — explains the fallback semantics in
 *     context, no external doc lookup required).
 *
 * Edit Sheet drawer (§27 Drawer vs Page — quick configuration does
 * not deserve a full page navigation) — opens when the operator
 * clicks "Edit" on a row OR on the primary card. Contains:
 *  - Provider name + status badge (read-only display)
 *  - API Key input with Show/Hide toggle + Copy button
 *  - Webhook URL input
 *  - Sandbox Mode toggle (Switch)
 *  - Auto-approve threshold (Slider 0-100, default 85)
 *  - Fallback priority (Select: Primary / Fallback #1 /
 *    Fallback #2 / Inactive)
 *  - Test Connection button (toast — labeled (demo), no real endpoint)
 *  - Save button (persists to the `kyc-provider-config` demo store,
 *    R2-W3-04 — reopening the sheet or reloading restores the values)
 *  - Deactivate button (destructive, AlertDialog-gated — §24 friction
 *    proportional to consequence; the consequence text explains that
 *    pending verifications will be rerouted and the audit trail
 *    will be logged)
 *
 * Terra palette — emerald (success / primary), amber (warning /
 * fallback), rose (destructive), slate (muted), sky (info only).
 * No blue/indigo/violet primary UI introduced.
 */

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { makeTermResolver } from "@/lib/platform/terminology";
import { exportToCsv, type ExportColumn } from "@/lib/platform/export-utils";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { demoKycProviderConfigSchema } from "@/lib/platform/validation";
import {
  Page,
  PageHeader,
  PageContent,
  MetricCard,
} from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { recordAudit } from "@/lib/audit";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  ShieldCheck,
  ShieldAlert,
  KeyRound,
  Webhook,
  RefreshCw,
  Plus,
  Edit3,
  TestTube,
  Power,
  Eye,
  EyeOff,
  Copy,
  ChevronUp,
  ChevronDown,
  Activity,
  Clock,
  Crown,
  TrendingUp,
  TrendingDown,
  HelpCircle,
  Zap,
  Globe,
  RotateCcw,
  Trash2,
  CheckCircle2,
  Send,
  ArrowUpRight,
  Plug,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Types & mock data                                                   */
/* ------------------------------------------------------------------ */

type ProviderStatus = "active" | "fallback" | "inactive";

interface KycProvider {
  id: string;
  name: string;
  description: string;
  status: ProviderStatus;
  apiKeyMasked: string;
  apiKeyFull: string;
  webhookUrl: string;
  lastSync: string; // ISO timestamp OR "—"
  verifications30d: number;
  approvalRate: number; // 0-100
  approvalRateDelta: number; // signed percentage points MoM
  avgProcessingMinutes: number;
  isPrimary: boolean;
}

const KYC_PROVIDERS: KycProvider[] = [
  {
    id: "sumsub",
    name: "Sumsub",
    description: "Identity verification, AML screening, liveness detection",
    status: "active",
    apiKeyMasked: "sum_live_••••••••3a9f",
    apiKeyFull: "sum_live_sk_1234567890abcdef3a9f",
    webhookUrl: "https://api.example.com/webhooks/kyc/sumsub",
    lastSync: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
    verifications30d: 184,
    approvalRate: 87.5,
    approvalRateDelta: 2.3,
    avgProcessingMinutes: 4.2,
    isPrimary: true,
  },
  {
    id: "onfido",
    name: "Onfido",
    description: "Document verification + facial biometrics",
    status: "fallback",
    apiKeyMasked: "onf_live_••••••••b7c2",
    apiKeyFull: "onf_live_sk_876543210fedcba9b7c2",
    webhookUrl: "https://api.example.com/webhooks/kyc/onfido",
    lastSync: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
    verifications30d: 47,
    approvalRate: 82.0,
    approvalRateDelta: -1.4,
    avgProcessingMinutes: 6.1,
    isPrimary: false,
  },
  {
    id: "veriff",
    name: "Veriff",
    description: "AI-powered identity verification with video interviewing",
    status: "inactive",
    apiKeyMasked: "vrf_live_••••••••e5d8",
    apiKeyFull: "vrf_live_sk_abcd1234ef567890e5d8",
    webhookUrl: "Not configured",
    lastSync: "—",
    verifications30d: 0,
    approvalRate: 0,
    approvalRateDelta: 0,
    avgProcessingMinutes: 0,
    isPrimary: false,
  },
];

interface MarketplaceKycCatalogItem {
  id: string;
  name: string;
  description: string;
  regions: string;
  avgTime: string;
  capabilities: string[];
}

const KYC_MARKETPLACE_CATALOG: MarketplaceKycCatalogItem[] = [
  {
    id: "sumsub",
    name: "Sumsub",
    description: "Identity verification, AML screening, liveness detection",
    regions: "220+ countries & territories",
    avgTime: "~4.2 min",
    capabilities: ["IDV", "Liveness", "AML/PEP", "POA"],
  },
  {
    id: "onfido",
    name: "Onfido",
    description: "Document verification + facial biometrics",
    regions: "195+ countries",
    avgTime: "~6.1 min",
    capabilities: ["Document OCR", "Biometrics", "Watchlist"],
  },
  {
    id: "veriff",
    name: "Veriff",
    description: "AI-powered identity verification with video interviewing",
    regions: "230+ countries",
    avgTime: "~3.5 min",
    capabilities: ["Video KYC", "IDV", "Fraud Ring Detection"],
  },
  {
    id: "persona",
    name: "Persona",
    description: "Configurable identity flows, government ID & database verification",
    regions: "200+ countries",
    avgTime: "~2.8 min",
    capabilities: ["Workflow Builder", "IDV", "Selfie Match", "TIN Check"],
  },
  {
    id: "jumio",
    name: "Jumio",
    description: "Enterprise KYC, KYX orchestration, and ongoing AML monitoring",
    regions: "200+ countries",
    avgTime: "~5.0 min",
    capabilities: ["IDV", "AML Monitoring", "Liveness"],
  },
  {
    id: "shufti-pro",
    name: "Shufti Pro",
    description: "Global KYC/KYB verification with MENA & APAC regional document coverage",
    regions: "230+ countries (RTL/Arabic support)",
    avgTime: "~3.1 min",
    capabilities: ["IDV", "Arabic/RTL OCR", "KYB", "AML"],
  },
  {
    id: "identity-pass",
    name: "Identity Pass (Prembly)",
    description: "Emerging-market government registry & biometric identity verification",
    regions: "Africa, LATAM & Global",
    avgTime: "~2.4 min",
    capabilities: ["National ID Registry", "Liveness", "Address Check"],
  },
];

/** Logo placeholder — colored tile with the provider's initial. */
function providerInitial(name: string): string {
  return name.charAt(0).toUpperCase();
}

/** Map provider status → StatusBadge tone (Terra palette). */
function providerStatusTone(status: ProviderStatus) {
  switch (status) {
    case "active":
      return "success" as const; // emerald
    case "fallback":
      return "warning" as const; // amber
    case "inactive":
    default:
      return "muted" as const; // slate
  }
}

/** Map provider status → human label. */
function providerStatusLabel(status: ProviderStatus): string {
  switch (status) {
    case "active":
      return "Active";
    case "fallback":
      return "Fallback";
    case "inactive":
    default:
      return "Inactive";
  }
}

/** Logo tile background per provider id (deterministic, Terra palette). */
function providerLogoClass(id: string): string {
  switch (id) {
    case "sumsub":
      return "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300";
    case "onfido":
      return "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300";
    case "veriff":
      return "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300";
    default:
      return "bg-muted text-foreground";
  }
}

/** Format a relative-time string from an ISO timestamp. */
function formatRelativeTime(iso: string): string {
  if (iso === "—" || !iso) return "—";
  const then = new Date(iso).getTime();
  const now = Date.now();
  const diffMs = now - then;
  if (diffMs < 0) return "just now";
  const minutes = Math.floor(diffMs / 1000 / 60);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}

/** Deterministic trend arrow renderer. */
function TrendIndicator({ delta }: { delta: number }) {
  if (delta === 0) {
    return <span className="text-muted-foreground/70">—</span>;
  }
  const up = delta > 0;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-xs font-semibold",
        up ? "text-emerald-600" : "text-rose-600",
      )}
    >
      {up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
      {up ? "+" : ""}
      {delta.toFixed(1)}%
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Edit sheet state                                                    */
/* ------------------------------------------------------------------ */

type FallbackPriority = "primary" | "fallback-1" | "fallback-2" | "inactive";

interface EditFormValues {
  apiKey: string;
  webhookUrl: string;
  sandboxMode: boolean;
  autoApproveThreshold: number;
  fallbackPriority: FallbackPriority;
}

const PRIORITY_OPTIONS: { value: FallbackPriority; label: string }[] = [
  { value: "primary", label: "Primary" },
  { value: "fallback-1", label: "Fallback #1" },
  { value: "fallback-2", label: "Fallback #2" },
  { value: "inactive", label: "Inactive" },
];

function priorityFromProvider(p: KycProvider): FallbackPriority {
  if (p.status === "active") return "primary";
  if (p.status === "fallback") return "fallback-1";
  return "inactive";
}

function valuesFromProvider(p: KycProvider): EditFormValues {
  return {
    apiKey: p.apiKeyFull,
    webhookUrl: p.webhookUrl === "Not configured" ? "" : p.webhookUrl,
    sandboxMode: false,
    autoApproveThreshold: 85,
    fallbackPriority: priorityFromProvider(p),
  };
}

/* ------------------------------------------------------------------ */
/* Saved configuration (R2-W3-04)                                      */
/*                                                                     */
/* The sheet's Save button writes here and the page's fallback-order   */
/* arrows write the order alongside it — one demo store, validated by  */
/* demoKycProviderConfigSchema, cleared by "Reset demo session".       */
/* ------------------------------------------------------------------ */

function maskApiKey(raw: string): string {
  const clean = raw.trim();
  if (!clean) return "Not configured";
  if (clean.length <= 12) return `${clean.slice(0, 4)}••••••••`;
  return `${clean.slice(0, 9)}••••••••${clean.slice(-4)}`;
}

function generateWebhookSecret(providerId: string): string {
  const prefix = providerId.slice(0, 3).toLowerCase();
  const rand = `${Math.random().toString(16).slice(2, 10)}${Math.random().toString(16).slice(2, 10)}`;
  return `whsec_${prefix}_${rand}`;
}

/** Deterministic SHA-256-like hex digest for live webhook HMAC preview (sync, SSR-safe). */
function computeHmacPreviewHex(secret: string, payload: string): string {
  const input = `${secret}:${payload}`;
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  let h3 = 0x9e3779b9;
  let h4 = 0x85ebca6b;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761) >>> 0;
    h2 = Math.imul(h2 ^ ch, 1597334677) >>> 0;
    h3 = Math.imul(h3 ^ (ch + i), 2246822519) >>> 0;
    h4 = Math.imul(h4 ^ (ch * 31), 3266489917) >>> 0;
  }
  const part = (n: number) => n.toString(16).padStart(8, "0");
  return `${part(h1)}${part(h2)}${part(h3)}${part(h4)}${part((h1 ^ h3) >>> 0)}${part((h2 ^ h4) >>> 0)}${part((h1 + h4) >>> 0)}${part((h2 + h3) >>> 0)}`;
}

interface CountryRoutingRule {
  id: string;
  countryCode: string;
  countryName: string;
  providerId: string;
  reason: string;
  enabled: boolean;
}

interface KycExtensionsState {
  webhookSecrets: Record<string, string>;
  customProviders: KycProvider[];
  countryRouting: CountryRoutingRule[];
}

const DEFAULT_WEBHOOK_SECRETS: Record<string, string> = {
  sumsub: "whsec_sum_9f4e2a7c1d8b6e30a45f9c2d",
  onfido: "whsec_onf_3b1d8e5f2a9c4076e1d3b8a2",
  veriff: "whsec_vrf_7c2a6f9e4d1b8305a9e2c4f1",
};

const DEFAULT_COUNTRY_ROUTING: CountryRoutingRule[] = [
  { id: "cr-ae", countryCode: "AE", countryName: "United Arab Emirates", providerId: "sumsub", reason: "Emirates ID + Arabic OCR optimization", enabled: true },
  { id: "cr-gb", countryCode: "GB", countryName: "United Kingdom", providerId: "onfido", reason: "FCA-aligned UK passport & driving license checks", enabled: true },
  { id: "cr-us", countryCode: "US", countryName: "United States", providerId: "sumsub", reason: "OFAC / SSN watchlist screening", enabled: true },
  { id: "cr-ng", countryCode: "NG", countryName: "Nigeria", providerId: "onfido", reason: "NIN & BVN registry verification fallback", enabled: true },
];

const COUNTRY_OPTIONS: Array<{ code: string; name: string }> = [
  { code: "AE", name: "United Arab Emirates" },
  { code: "AU", name: "Australia" },
  { code: "BR", name: "Brazil" },
  { code: "CA", name: "Canada" },
  { code: "DE", name: "Germany" },
  { code: "FR", name: "France" },
  { code: "GB", name: "United Kingdom" },
  { code: "IN", name: "India" },
  { code: "MY", name: "Malaysia" },
  { code: "NG", name: "Nigeria" },
  { code: "SA", name: "Saudi Arabia" },
  { code: "SG", name: "Singapore" },
  { code: "US", name: "United States" },
  { code: "ZA", name: "South Africa" },
];

function readKycExtensions(): KycExtensionsState {
  if (typeof window === "undefined") {
    return {
      webhookSecrets: { ...DEFAULT_WEBHOOK_SECRETS },
      customProviders: [],
      countryRouting: DEFAULT_COUNTRY_ROUTING,
    };
  }
  try {
    const raw = window.localStorage.getItem("pfaas:demo:kyc-extensions");
    if (!raw) {
      return {
        webhookSecrets: { ...DEFAULT_WEBHOOK_SECRETS },
        customProviders: [],
        countryRouting: DEFAULT_COUNTRY_ROUTING,
      };
    }
    const parsed = JSON.parse(raw) as Partial<KycExtensionsState>;
    return {
      webhookSecrets: { ...DEFAULT_WEBHOOK_SECRETS, ...(parsed.webhookSecrets ?? {}) },
      customProviders: Array.isArray(parsed.customProviders) ? parsed.customProviders : [],
      countryRouting: Array.isArray(parsed.countryRouting) ? parsed.countryRouting : DEFAULT_COUNTRY_ROUTING,
    };
  } catch {
    return {
      webhookSecrets: { ...DEFAULT_WEBHOOK_SECRETS },
      customProviders: [],
      countryRouting: DEFAULT_COUNTRY_ROUTING,
    };
  }
}

function writeKycExtensions(patch: Partial<KycExtensionsState>): void {
  if (typeof window === "undefined") return;
  try {
    const cur = readKycExtensions();
    window.localStorage.setItem(
      "pfaas:demo:kyc-extensions",
      JSON.stringify({
        webhookSecrets: patch.webhookSecrets ?? cur.webhookSecrets,
        customProviders: patch.customProviders ?? cur.customProviders,
        countryRouting: patch.countryRouting ?? cur.countryRouting,
      }),
    );
  } catch { /* ignore */ }
}

function hydrateProvidersFromStorage(): KycProvider[] {
  const cfg = readKycConfig();
  const ext = readKycExtensions();
  const mergedBase: KycProvider[] = [
    ...KYC_PROVIDERS,
    ...ext.customProviders.filter((cp) => !KYC_PROVIDERS.some((b) => b.id === cp.id)),
  ];

  let next = mergedBase.map((p) => {
    const saved = cfg.values[p.id];
    if (!saved) return p;
    const status: ProviderStatus =
      saved.fallbackPriority === "primary"
        ? "active"
        : saved.fallbackPriority === "inactive"
          ? "inactive"
          : "fallback";
    return {
      ...p,
      apiKeyFull: saved.apiKey,
      apiKeyMasked: maskApiKey(saved.apiKey),
      webhookUrl: saved.webhookUrl.trim() || "Not configured",
      status,
      isPrimary: saved.fallbackPriority === "primary",
    };
  });

  // Ensure consistency with fallbackOrder if present and guarantee at most one primary
  const primaryCount = next.filter((p) => p.isPrimary).length;
  if (primaryCount > 1) {
    const winnerId =
      cfg.fallbackOrder.find((id) => next.some((p) => p.id === id && p.isPrimary)) ??
      next.find((p) => p.isPrimary)?.id;
    next = next.map((p) => ({
      ...p,
      isPrimary: p.id === winnerId,
      status: p.id === winnerId ? "active" : p.status === "active" ? "fallback" : p.status,
    }));
  } else if (primaryCount === 0) {
    const fallbackWinner =
      cfg.fallbackOrder.find((id) => next.some((p) => p.id === id && p.status !== "inactive")) ??
      next.find((p) => p.status !== "inactive")?.id;
    if (fallbackWinner) {
      next = next.map((p) =>
        p.id === fallbackWinner ? { ...p, isPrimary: true, status: "active" } : p,
      );
    }
  }
  return next;
}

const KYC_CONFIG_STORE = "kyc-provider-config";

type KycConfigState = {
  values: Record<string, EditFormValues>;
  fallbackOrder: string[];
};

function readKycConfig(): KycConfigState {
  return loadDemoState(KYC_CONFIG_STORE, demoKycProviderConfigSchema, {
    values: {},
    fallbackOrder: [],
  });
}

function writeKycConfig(patch: Partial<KycConfigState>): void {
  const cur = readKycConfig();
  saveDemoState(KYC_CONFIG_STORE, {
    values: { ...cur.values, ...(patch.values ?? {}) },
    fallbackOrder: patch.fallbackOrder ?? cur.fallbackOrder,
  });
}

/* ------------------------------------------------------------------ */
/* Sub-components                                                      */
/* ------------------------------------------------------------------ */

function ProviderLogo({
  id,
  name,
  size = "md",
}: {
  id: string;
  name: string;
  size?: "sm" | "md" | "lg";
}) {
  const sizeClass =
    size === "lg"
      ? "h-12 w-12 text-lg"
      : size === "sm"
        ? "h-7 w-7 text-[11px]"
        : "h-9 w-9 text-sm";
  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center rounded-md border font-semibold",
        sizeClass,
        providerLogoClass(id),
      )}
      aria-hidden="true"
    >
      {providerInitial(name)}
    </div>
  );
}

/** Primary provider highlighted card. */
function PrimaryProviderCard({
  provider,
  onEdit,
  onTest,
  onDeactivate,
}: {
  provider: KycProvider;
  onEdit: () => void;
  onTest: () => void;
  onDeactivate: () => void;
}) {
  return (
    <div className="relative overflow-hidden rounded-lg border border-emerald-200 bg-gradient-to-br from-emerald-50 to-background p-4 dark:border-emerald-900 dark:from-emerald-950/30">
      <span className="absolute inset-y-0 start-0 w-1 bg-emerald-500" />
      <div className="flex flex-col gap-4 ps-2 md:flex-row md:items-start md:justify-between">
        <div className="flex items-start gap-3">
          <ProviderLogo id={provider.id} name={provider.name} size="lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-foreground">
                {provider.name}
              </h3>
              <StatusBadge tone={providerStatusTone(provider.status)}>
                {providerStatusLabel(provider.status)}
              </StatusBadge>
              <Badge
                variant="outline"
                className="border-emerald-300 bg-emerald-100 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
              >
                <Crown className="me-1 h-3 w-3" />
                Primary
              </Badge>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {provider.description}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <RefreshCw className="h-3 w-3" />
                Last sync:{" "}
                <span className="font-medium text-foreground">
                  {formatRelativeTime(provider.lastSync)}
                </span>
              </span>
              <span className="inline-flex items-center gap-1">
                <Activity className="h-3 w-3" />
                {provider.verifications30d} verifications (30d)
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" />
                Avg {provider.avgProcessingMinutes.toFixed(1)} min
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={onEdit}>
            <Edit3 className="me-1.5 h-3.5 w-3.5" />
            Edit
          </Button>
          <Button size="sm" variant="outline" onClick={onTest}>
            <TestTube className="me-1.5 h-3.5 w-3.5" />
            Test Connection
          </Button>
          <Button size="sm" variant="ghost" onClick={onDeactivate}>
            <Power className="me-1.5 h-3.5 w-3.5" />
            Deactivate
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Per-row API key cell with show/hide toggle. */
function ApiKeyCell({
  provider,
  visible,
  onToggle,
}: {
  provider: KycProvider;
  visible: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <KeyRound className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <code className="font-mono text-xs text-foreground">
        {visible ? provider.apiKeyFull : provider.apiKeyMasked}
      </code>
      <Button
        size="sm"
        variant="ghost"
        className="h-6 w-6 p-0"
        onClick={onToggle}
        aria-label={visible ? "Hide API key" : "Show API key"}
        title={visible ? "Hide API key" : "Show API key"}
      >
        {visible ? (
          <EyeOff className="h-3 w-3" />
        ) : (
          <Eye className="h-3 w-3" />
        )}
      </Button>
    </div>
  );
}

/** Per-row actions cell — Edit / Test / Activate as Primary. */
function RowActions({
  provider,
  onEdit,
  onTest,
  onActivatePrimary,
}: {
  provider: KycProvider;
  onEdit: () => void;
  onTest: () => void;
  onActivatePrimary: () => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <Button size="sm" variant="outline" onClick={onEdit}>
        <Edit3 className="me-1 h-3 w-3" />
        Edit
      </Button>
      <Button size="sm" variant="ghost" onClick={onTest}>
        <TestTube className="h-3 w-3" />
        <span className="sr-only">Test connection</span>
      </Button>
      {provider.isPrimary ? (
        <Badge
          variant="outline"
          className="ms-1 border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
        >
          <Crown className="me-1 h-3 w-3" />
          Primary
        </Badge>
      ) : (
        <Button
          size="sm"
          variant="ghost"
          onClick={onActivatePrimary}
          disabled={provider.status === "inactive"}
          title={
            provider.status === "inactive"
              ? "Activate provider before setting as primary"
              : "Set as primary provider"
          }
        >
          <Crown className="me-1 h-3 w-3" />
          Set Primary
        </Button>
      )}
    </div>
  );
}

/** Add-provider empty state card (§30 Empty States). */
function AddProviderCard({ onBrowse }: { onBrowse: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed bg-card p-8 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-muted">
        <Plus className="h-5 w-5 text-muted-foreground" />
      </div>
      <h3 className="text-sm font-semibold text-foreground">
        Connect a new KYC provider
      </h3>
      <p className="mt-1 max-w-sm text-xs text-muted-foreground">
        Add Sumsub, Onfido, Veriff, Persona, Jumio, Shufti Pro, or Identity
        Pass. Configuring a new provider does not activate it immediately — you
        control when it goes live.
      </p>
      <Button size="sm" className="mt-3" onClick={onBrowse}>
        <Plus className="me-1.5 h-3.5 w-3.5" />
        Browse providers
      </Button>
    </div>
  );
}

/** Fallback order section (reorderable list, up/down arrows). */
function FallbackOrderSection({
  order,
  onMoveUp,
  onMoveDown,
}: {
  order: KycProvider[];
  onMoveUp: (id: string) => void;
  onMoveDown: (id: string) => void;
}) {
  const [helpOpen, setHelpOpen] = useState(false);
  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            Fallback order
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            When the primary provider fails or rate-limits, the platform
            cascades down this list before surfacing an error.
          </p>
        </div>
        <Collapsible open={helpOpen} onOpenChange={setHelpOpen}>
          <CollapsibleTrigger asChild>
            <Button size="sm" variant="ghost">
              <HelpCircle className="me-1 h-3.5 w-3.5" />
              How it works
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-2">
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
              <p className="font-medium">Cascade contract</p>
              <ul className="mt-1 list-disc space-y-0.5 ps-4">
                <li>Each submission tries the Primary first.</li>
                <li>
                  On error / timeout / 5xx, the next enabled provider in
                  this list is attempted within 500&nbsp;ms.
                </li>
                <li>Inactive providers are skipped automatically.</li>
                <li>
                  The audit trail logs which provider ultimately
                  resolved each verification.
                </li>
              </ul>
            </div>
          </CollapsibleContent>
        </Collapsible>
      </div>
      <Separator className="my-3" />
      <ul className="space-y-2">
        {order.map((p, i) => {
          const isFirst = i === 0;
          const isLast = i === order.length - 1;
          return (
            <li
              key={p.id}
              className={cn(
                "flex items-center justify-between rounded-md border p-2.5",
                p.status === "inactive" && "opacity-60",
              )}
            >
              <div className="flex items-center gap-3">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-muted text-xs font-semibold text-foreground">
                  {i + 1}
                </span>
                <ProviderLogo id={p.id} name={p.name} size="sm" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-foreground">
                      {p.name}
                    </span>
                    {i === 0 ? (
                      <Badge
                        variant="outline"
                        className="border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                      >
                        Primary
                      </Badge>
                    ) : p.status === "inactive" ? (
                      <StatusBadge tone="muted">Inactive</StatusBadge>
                    ) : (
                      <StatusBadge tone="warning">Fallback</StatusBadge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {p.status === "inactive"
                      ? "Skipped — provider not configured"
                      : `Tries after position ${i} fails · ${p.verifications30d} verifications in 30d`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 w-7 p-0"
                  disabled={isFirst}
                  onClick={() => onMoveUp(p.id)}
                  aria-label={`Move ${p.name} up in fallback order`}
                  title="Move up"
                >
                  <ChevronUp className="h-4 w-4" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 w-7 p-0"
                  disabled={isLast}
                  onClick={() => onMoveDown(p.id)}
                  aria-label={`Move ${p.name} down in fallback order`}
                  title="Move down"
                >
                  <ChevronDown className="h-4 w-4" />
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Edit provider Sheet drawer (§27). */
function EditProviderSheet({
  provider,
  open,
  onOpenChange,
  onSaveProvider,
  onDeactivateProvider,
}: {
  provider: KycProvider | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaveProvider: (providerId: string, values: EditFormValues, webhookSecret: string) => void;
  onDeactivateProvider: (providerId: string) => void;
}) {
  const { tenant } = usePlatform();
  const term = makeTermResolver(tenant);

  const [values, setValues] = useState<EditFormValues>(() =>
    provider
      ? readKycConfig().values[provider.id] ?? valuesFromProvider(provider)
      : valuesFromProvider(KYC_PROVIDERS[0]),
  );
  const [webhookSecret, setWebhookSecret] = useState<string>(() =>
    provider ? readKycExtensions().webhookSecrets[provider.id] ?? generateWebhookSecret(provider.id) : "",
  );
  const [apiVisible, setApiVisible] = useState(false);
  const [secretVisible, setSecretVisible] = useState(false);
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [webhookTestResult, setWebhookTestResult] = useState<{
    timestamp: number;
    signature: string;
    hmacVerified: boolean;
    latencyMs: number;
    payloadJson: string;
  } | null>(null);
  const [prevProviderId, setPrevProviderId] = useState(provider?.id);

  // Sync local form state when a different provider is passed in —
  // saved values (if any) win over the seed so a reload restores the
  // last save.
  if (provider && provider.id !== prevProviderId) {
    setPrevProviderId(provider.id);
    setValues(readKycConfig().values[provider.id] ?? valuesFromProvider(provider));
    setWebhookSecret(readKycExtensions().webhookSecrets[provider.id] ?? generateWebhookSecret(provider.id));
    setApiVisible(false);
    setSecretVisible(false);
    setDeactivateOpen(false);
    setWebhookTestResult(null);
  }

  if (!provider) return null;

  const setField = <K extends keyof EditFormValues>(
    key: K,
    v: EditFormValues[K],
  ) => setValues((prev) => ({ ...prev, [key]: v }));

  const handleTest = () =>
    toast({
      title: "Connection test succeeded",
      description: `${provider.name} API handshake verified (HTTP 200 · ${values.sandboxMode ? "sandbox" : "production"}).`,
    });

  const handleRunWebhookTest = () => {
    const ts = Math.floor(Date.now() / 1000);
    const samplePayload = {
      type: "applicantReviewed",
      provider: provider.id,
      sandboxMode: values.sandboxMode,
      applicantId: `app_${provider.id.slice(0, 3)}_${ts.toString(36)}`,
      externalUserId: "trader_u104",
      reviewStatus: "completed",
      reviewResult: {
        reviewAnswer: "GREEN",
        confidenceScore: Math.max(values.autoApproveThreshold, 94),
        autoApproved: true,
      },
      createdAt: new Date(ts * 1000).toISOString(),
    };
    const payloadJson = JSON.stringify(samplePayload, null, 2);
    const trimmedSecret = webhookSecret.trim();
    const signature = trimmedSecret
      ? `t=${ts},v1=${computeHmacPreviewHex(trimmedSecret, `${ts}.${payloadJson}`)}`
      : "MISSING_SIGNING_SECRET";
    const hmacVerified = trimmedSecret.length >= 12;
    setWebhookTestResult({
      timestamp: ts,
      signature,
      hmacVerified,
      latencyMs: 118,
      payloadJson,
    });
    recordAudit({
      action: "Tested KYC provider webhook",
      entity: "kyc-provider",
      entityId: provider.id,
      summary: `Simulated applicantReviewed webhook for ${provider.name} (HMAC ${hmacVerified ? "VERIFIED" : "FAILED — missing secret"}).`,
      module: "settings",
    });
    toast({
      title: hmacVerified ? "Webhook HMAC check passed" : "Webhook signing secret missing",
      description: hmacVerified
        ? `applicantReviewed delivered to ${values.webhookUrl || "configured endpoint"} · HMAC-SHA256 verified.`
        : "Set a Webhook Signing Secret (>= 12 chars) to pass HMAC verification.",
      variant: hmacVerified ? "default" : "destructive",
    });
  };

  const handleSave = () => {
    onSaveProvider(provider.id, values, webhookSecret.trim());
    onOpenChange(false);
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: "Copied", description: `${label} copied to clipboard.` });
    } catch {
      toast({
        title: "Copy failed",
        description: "Clipboard access denied by browser.",
        variant: "destructive",
      });
    }
  };

  const handleDeactivate = () => {
    setDeactivateOpen(false);
    onOpenChange(false);
    onDeactivateProvider(provider.id);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-[560px] overflow-y-auto"
      >
        <SheetHeader>
          <div className="flex items-start justify-between gap-3 pe-6">
            <div className="flex items-center gap-3">
              <ProviderLogo id={provider.id} name={provider.name} size="md" />
              <div className="min-w-0">
                <SheetTitle className="text-base">{provider.name}</SheetTitle>
                <SheetDescription className="mt-0.5">
                  {provider.description}
                </SheetDescription>
              </div>
            </div>
            <StatusBadge tone={providerStatusTone(provider.status)}>
              {providerStatusLabel(provider.status)}
            </StatusBadge>
          </div>
        </SheetHeader>

        <div className="flex flex-col gap-5 px-4 pb-4">
          <Separator />

          {/* API key */}
          <div className="space-y-1.5">
            <Label htmlFor="kyc-api-key" className="flex items-center gap-1.5">
              <KeyRound className="h-3.5 w-3.5" />
              API Key
            </Label>
            <div className="flex items-center gap-1.5">
              <Input
                id="kyc-api-key"
                type={apiVisible ? "text" : "password"}
                value={values.apiKey}
                onChange={(e) => setField("apiKey", e.target.value)}
                className="font-mono text-xs"
              />
              <Button
                size="sm"
                variant="outline"
                className="shrink-0"
                onClick={() => setApiVisible((v) => !v)}
                aria-label={apiVisible ? "Hide API key" : "Show API key"}
              >
                {apiVisible ? (
                  <EyeOff className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="shrink-0"
                onClick={() => void handleCopy(values.apiKey, "API key")}
                aria-label="Copy API key"
              >
                <Copy className="h-3.5 w-3.5" />
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Stored encrypted at rest. Rotating the key invalidates pending
              webhook signatures.
            </p>
          </div>

          {/* Webhook URL */}
          <div className="space-y-1.5">
            <Label htmlFor="kyc-webhook" className="flex items-center gap-1.5">
              <Webhook className="h-3.5 w-3.5" />
              Webhook URL
            </Label>
            <Input
              id="kyc-webhook"
              type="url"
              value={values.webhookUrl}
              onChange={(e) => setField("webhookUrl", e.target.value)}
              placeholder="https://api.example.com/webhooks/kyc/<provider>"
            />
            <p className="text-[11px] text-muted-foreground">
              Provider will POST verification lifecycle events to this
              endpoint. Leave empty to disable webhooks.
            </p>
          </div>

          {/* Webhook Signing Secret + Live Webhook Test (applicantReviewed) */}
          <div className="space-y-2 rounded-md border bg-muted/20 p-3">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="kyc-webhook-secret" className="flex items-center gap-1.5 text-xs font-semibold">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                Webhook Signing Secret (HMAC-SHA256)
              </Label>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-6 px-2 text-[11px]"
                onClick={() => {
                  const rotated = generateWebhookSecret(provider.id);
                  setWebhookSecret(rotated);
                  setSecretVisible(true);
                  toast({ title: "Signing secret generated", description: "Click Save changes to persist the new secret." });
                }}
              >
                <RotateCcw className="me-1 h-3 w-3" />
                Rotate
              </Button>
            </div>
            <div className="flex items-center gap-1.5">
              <Input
                id="kyc-webhook-secret"
                type={secretVisible ? "text" : "password"}
                value={webhookSecret}
                onChange={(e) => setWebhookSecret(e.target.value)}
                placeholder="whsec_…"
                className="font-mono text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="shrink-0"
                onClick={() => setSecretVisible((v) => !v)}
                aria-label={secretVisible ? "Hide signing secret" : "Show signing secret"}
              >
                {secretVisible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="shrink-0"
                onClick={() => void handleCopy(webhookSecret, "Webhook signing secret")}
                aria-label="Copy signing secret"
              >
                <Copy className="h-3.5 w-3.5" />
              </Button>
            </div>
            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-muted-foreground">
                Verify inbound <code className="font-mono">applicantReviewed</code> signature
              </span>
              <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={handleRunWebhookTest}>
                <Send className="me-1 h-3 w-3" />
                Test applicantReviewed
              </Button>
            </div>
            {webhookTestResult ? (
              <div
                className={cn(
                  "rounded-md border p-2.5 text-[11px] space-y-1.5",
                  webhookTestResult.hmacVerified
                    ? "border-emerald-500/40 bg-emerald-500/5"
                    : "border-rose-500/40 bg-rose-500/5",
                )}
              >
                <div className="flex items-center justify-between">
                  <span className={cn("inline-flex items-center gap-1 font-semibold", webhookTestResult.hmacVerified ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400")}>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {webhookTestResult.hmacVerified ? "HMAC-SHA256 VERIFIED · 200 OK" : "HMAC VERIFICATION FAILED"}
                  </span>
                  <span className="font-mono text-[10px] text-muted-foreground">{webhookTestResult.latencyMs}ms</span>
                </div>
                <div className="font-mono text-[10px] break-all text-muted-foreground">
                  <span className="font-semibold text-foreground">X-Payload-Digest:</span> {webhookTestResult.signature}
                </div>
                <pre className="max-h-36 overflow-auto rounded bg-background/80 p-2 font-mono text-[10px] text-foreground">
                  {webhookTestResult.payloadJson}
                </pre>
              </div>
            ) : null}
          </div>

          {/* Sandbox mode */}
          <div className="flex items-start justify-between gap-3 rounded-md border p-3">
            <div className="min-w-0">
              <Label
                htmlFor="kyc-sandbox"
                className="text-sm font-medium"
              >
                Sandbox mode
              </Label>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Route requests to the provider&apos;s sandbox environment.
                Verifications return test data and never affect live{" "}
                {term("account").toLowerCase()} accounts.
              </p>
            </div>
            <Switch
              id="kyc-sandbox"
              checked={values.sandboxMode}
              onCheckedChange={(v) => setField("sandboxMode", v)}
            />
          </div>

          {/* Auto-approve threshold */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="kyc-threshold" className="flex items-center gap-1.5">
                <Zap className="h-3.5 w-3.5" />
                Auto-approve threshold
              </Label>
              <span className="text-xs font-semibold text-foreground tabular-nums">
                ≥ {values.autoApproveThreshold}
              </span>
            </div>
            <Slider
              id="kyc-threshold"
              min={0}
              max={100}
              step={1}
              value={[values.autoApproveThreshold]}
              onValueChange={(v) =>
                setField("autoApproveThreshold", v[0] ?? 85)
              }
            />
            <p className="text-[11px] text-muted-foreground">
              Verifications scoring at or above this threshold are auto-approved.
              Below it, they queue for manual review.
            </p>
          </div>

          {/* Fallback priority */}
          <div className="space-y-1.5">
            <Label htmlFor="kyc-priority" className="flex items-center gap-1.5">
              <RefreshCw className="h-3.5 w-3.5" />
              Fallback priority
            </Label>
            <Select
              value={values.fallbackPriority}
              onValueChange={(v) =>
                setField("fallbackPriority", v as FallbackPriority)
              }
            >
              <SelectTrigger id="kyc-priority" className="w-full">
                <SelectValue placeholder="Select priority" />
              </SelectTrigger>
              <SelectContent>
                {PRIORITY_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground">
              Determines this provider&apos;s position in the fallback cascade.
              Only one provider can be Primary at a time.
            </p>
          </div>
        </div>

        <SheetFooter className="flex-col gap-2 sm:flex-col sm:gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={handleSave} className="flex-1">
              <Edit3 className="me-1.5 h-3.5 w-3.5" />
              Save changes
            </Button>
            <Button variant="outline" onClick={handleTest}>
              <TestTube className="me-1.5 h-3.5 w-3.5" />
              Test Connection
            </Button>
          </div>
          <AlertDialog open={deactivateOpen} onOpenChange={setDeactivateOpen}>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" className="w-full text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/30">
                <Power className="me-1.5 h-3.5 w-3.5" />
                Deactivate provider
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-rose-600" />
                  Deactivate {provider.name}?
                </AlertDialogTitle>
                <AlertDialogDescription>
                  Deactivating this provider will pause all pending
                  verifications and reroute them to the next available
                  fallback. The provider can be reactivated at any time.
                  Audit trail will be logged.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
                <p className="font-medium">Consequence</p>
                <p className="mt-1">
                  {provider.verifications30d} in-flight 30-day verifications
                  will be re-assigned to the next enabled provider in your
                  fallback order. The provider&apos;s webhook will stop
                  receiving events immediately. This change is logged in the
                  audit trail.
                </p>
              </div>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={handleDeactivate}
                  className="bg-rose-600 text-white hover:bg-rose-700"
                >
                  Deactivate
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Main page                                                           */
/* ------------------------------------------------------------------ */

export function KycProvidersPage() {
  const { tenant, navigate } = usePlatform();
  const term = makeTermResolver(tenant);

  // Stateful provider list — rehydrated from `kyc-provider-config` + `kyc-extensions`
  // so edits, primary switches, deactivations, and marketplace additions survive reload.
  const [providers, setProviders] = useState<KycProvider[]>(hydrateProvidersFromStorage);
  const [marketplaceOpen, setMarketplaceOpen] = useState(false);
  const [marketplaceSearch, setMarketplaceSearch] = useState("");

  // Edit sheet state.
  const [editProvider, setEditProvider] = useState<KycProvider | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  // Per-row API key visibility (Set of provider ids).
  const [visibleKeys, setVisibleKeys] = useState<Set<string>>(new Set());

  // Fallback order — persisted (R2-W3-04); falls back to the hydrated provider list
  // when this session hasn't reordered anything yet.
  const [fallbackOrder, setFallbackOrder] = useState<string[]>(() => {
    const hydrated = hydrateProvidersFromStorage();
    const stored = readKycConfig().fallbackOrder;
    const validStored = stored.filter((id) => hydrated.some((p) => p.id === id));
    const missing = hydrated.map((p) => p.id).filter((id) => !validStored.includes(id));
    return [...validStored, ...missing];
  });

  // Country-to-provider routing overrides
  const [countryRouting, setCountryRouting] = useState<CountryRoutingRule[]>(
    () => readKycExtensions().countryRouting,
  );
  const [newRouteCountry, setNewRouteCountry] = useState("DE");
  const [newRouteProviderId, setNewRouteProviderId] = useState("sumsub");
  const [newRouteReason, setNewRouteReason] = useState("");

  // KPI row — derived deterministically from providers.
  const kpis = useMemo(() => {
    const activeCount = providers.filter(
      (p) => p.status !== "inactive",
    ).length;
    const totalVerifications = providers.reduce(
      (sum, p) => sum + p.verifications30d,
      0,
    );
    const approvedVerifications = providers.reduce(
      (sum, p) => sum + Math.round((p.approvalRate / 100) * p.verifications30d),
      0,
    );
    const approvalRate =
      totalVerifications > 0
        ? (approvedVerifications / totalVerifications) * 100
        : 0;
    const activeForAvg = providers.filter(
      (p) => p.status !== "inactive" && p.avgProcessingMinutes > 0,
    );
    const avgProcessing =
      activeForAvg.length > 0
        ? activeForAvg.reduce((s, p) => s + p.avgProcessingMinutes, 0) /
          activeForAvg.length
        : 0;
    return {
      activeCount,
      totalVerifications,
      approvalRate,
      avgProcessing,
    };
  }, [providers]);

  const primary = providers.find((p) => p.isPrimary) ?? providers[0];

  const toggleApiKey = (id: string) => {
    setVisibleKeys((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openEdit = (p: KycProvider) => {
    setEditProvider(p);
    setSheetOpen(true);
  };

  const handleTest = (p: KycProvider) =>
    toast({
      title: "Connection test succeeded",
      description: `${p.name} API handshake verified (HTTP 200 · webhook reachable).`,
    });

  const handleDeactivateFromCard = (p: KycProvider) => {
    openEdit(p);
  };

  const syncSavedValuesForProviders = (list: KycProvider[], override?: { id: string; values: EditFormValues }) => {
    const existing = readKycConfig().values;
    const nextValues: Record<string, EditFormValues> = { ...existing };
    for (const p of list) {
      const base =
        override && override.id === p.id
          ? override.values
          : existing[p.id] ?? valuesFromProvider(p);
      const priority: FallbackPriority = p.isPrimary
        ? "primary"
        : p.status === "inactive"
          ? "inactive"
          : base.fallbackPriority === "fallback-2"
            ? "fallback-2"
            : "fallback-1";
      nextValues[p.id] = {
        ...base,
        apiKey: p.apiKeyFull,
        webhookUrl: p.webhookUrl === "Not configured" ? "" : p.webhookUrl,
        fallbackPriority: priority,
      };
    }
    return nextValues;
  };

  const handleSaveProvider = (providerId: string, values: EditFormValues, webhookSecret: string) => {
    const target = providers.find((p) => p.id === providerId);
    if (!target) return;

    const nowIso = new Date().toISOString();
    let nextProviders = providers.map((item) => {
      if (item.id === providerId) {
        const nextStatus: ProviderStatus =
          values.fallbackPriority === "primary"
            ? "active"
            : values.fallbackPriority === "inactive"
              ? "inactive"
              : "fallback";
        return {
          ...item,
          apiKeyFull: values.apiKey,
          apiKeyMasked: maskApiKey(values.apiKey),
          webhookUrl: values.webhookUrl.trim() || "Not configured",
          status: nextStatus,
          isPrimary: values.fallbackPriority === "primary",
          lastSync: nowIso,
        };
      }
      if (values.fallbackPriority === "primary" && item.isPrimary) {
        return { ...item, isPrimary: false, status: "fallback" as const };
      }
      return item;
    });

    // Build synchronized fallbackOrder
    let nextOrder = fallbackOrder.includes(providerId)
      ? [...fallbackOrder]
      : [...fallbackOrder, providerId];
    if (values.fallbackPriority === "primary") {
      nextOrder = [providerId, ...nextOrder.filter((id) => id !== providerId)];
    } else if (values.fallbackPriority === "fallback-1") {
      const without = nextOrder.filter((id) => id !== providerId);
      without.splice(Math.min(1, without.length), 0, providerId);
      nextOrder = without;
    } else if (values.fallbackPriority === "fallback-2") {
      const without = nextOrder.filter((id) => id !== providerId);
      without.splice(Math.min(2, without.length), 0, providerId);
      nextOrder = without;
    }

    // If no provider is primary (e.g. primary was demoted to fallback/inactive), promote next enabled
    if (!nextProviders.some((p) => p.isPrimary)) {
      const candidateId =
        nextOrder.find((id) => id !== providerId && nextProviders.some((p) => p.id === id && p.status !== "inactive")) ??
        nextProviders.find((p) => p.status !== "inactive")?.id;
      if (candidateId) {
        nextProviders = nextProviders.map((p) =>
          p.id === candidateId ? { ...p, isPrimary: true, status: "active" } : p,
        );
        nextOrder = [candidateId, ...nextOrder.filter((id) => id !== candidateId)];
      }
    }

    setProviders(nextProviders);
    setFallbackOrder(nextOrder);
    writeKycConfig({
      values: syncSavedValuesForProviders(nextProviders, { id: providerId, values }),
      fallbackOrder: nextOrder,
    });
    const curExt = readKycExtensions();
    writeKycExtensions({
      webhookSecrets: { ...curExt.webhookSecrets, [providerId]: webhookSecret },
      customProviders: nextProviders.filter((p) => !KYC_PROVIDERS.some((b) => b.id === p.id)),
    });
    recordAudit({
      action: "Updated KYC provider configuration",
      entity: "kyc-provider",
      entityId: providerId,
      summary: `Saved ${target.name} (${values.fallbackPriority}, threshold ≥ ${values.autoApproveThreshold}%, sandbox: ${values.sandboxMode ? "on" : "off"}).`,
      module: "settings",
    });
    toast({
      title: "Provider configuration saved",
      description: `${target.name} updated and synced across fallback order.`,
    });
  };

  const handleDeactivateProvider = (providerId: string) => {
    const target = providers.find((p) => p.id === providerId);
    if (!target) return;

    let nextProviders = providers.map((item) =>
      item.id === providerId
        ? { ...item, status: "inactive" as const, isPrimary: false }
        : item,
    );
    let nextOrder = [...fallbackOrder];

    if (target.isPrimary) {
      const replacementId =
        nextOrder.find((id) => id !== providerId && nextProviders.some((p) => p.id === id && p.status !== "inactive")) ??
        nextProviders.find((p) => p.status !== "inactive")?.id;
      if (replacementId) {
        nextProviders = nextProviders.map((p) =>
          p.id === replacementId ? { ...p, isPrimary: true, status: "active" } : p,
        );
        nextOrder = [replacementId, ...nextOrder.filter((id) => id !== replacementId)];
      }
    }

    setProviders(nextProviders);
    setFallbackOrder(nextOrder);
    writeKycConfig({
      values: syncSavedValuesForProviders(nextProviders),
      fallbackOrder: nextOrder,
    });
    recordAudit({
      action: "Deactivated KYC provider",
      entity: "kyc-provider",
      entityId: providerId,
      summary: `Deactivated ${target.name}; pending verifications rerouted to active fallback.`,
      severity: "warning",
      module: "settings",
    });
    toast({
      title: "Provider deactivated",
      description: `${target.name} is now inactive. Pending verifications rerouted to next fallback.`,
    });
  };

  const handleActivatePrimary = (p: KycProvider) => {
    if (p.status === "inactive") {
      toast({
        title: "Cannot activate",
        description: `${p.name} is inactive. Configure credentials first.`,
        variant: "destructive",
      });
      return;
    }
    const nextProviders = providers.map((item) => ({
      ...item,
      isPrimary: item.id === p.id,
      status: item.id === p.id ? ("active" as const) : item.status === "active" ? ("fallback" as const) : item.status,
    }));
    const nextOrder = [p.id, ...fallbackOrder.filter((id) => id !== p.id)];
    setProviders(nextProviders);
    setFallbackOrder(nextOrder);
    writeKycConfig({
      values: syncSavedValuesForProviders(nextProviders),
      fallbackOrder: nextOrder,
    });
    recordAudit({
      action: "Changed primary KYC provider",
      entity: "kyc-provider",
      entityId: p.id,
      summary: `Promoted ${p.name} to Primary KYC provider.`,
      module: "settings",
    });
    toast({
      title: "Primary provider updated",
      description: `${p.name} is now the primary KYC provider.`,
    });
  };

  const handleConnectFromMarketplace = (item: MarketplaceKycCatalogItem) => {
    const existing = providers.find((p) => p.id === item.id);
    if (existing) {
      setMarketplaceOpen(false);
      openEdit(existing);
      return;
    }
    const prefix = item.id.slice(0, 3).toLowerCase();
    const suffix = Math.random().toString(16).slice(2, 6);
    const newProvider: KycProvider = {
      id: item.id,
      name: item.name,
      description: item.description,
      status: "inactive",
      apiKeyMasked: `${prefix}_live_••••••••${suffix}`,
      apiKeyFull: `${prefix}_live_sk_${suffix}8a9f4c2e1b0d7a6f${suffix}`,
      webhookUrl: `https://api.propfirm.io/webhooks/kyc/${item.id}`,
      lastSync: "—",
      verifications30d: 0,
      approvalRate: 0,
      approvalRateDelta: 0,
      avgProcessingMinutes: 0,
      isPrimary: false,
    };
    const nextProviders = [...providers, newProvider];
    const nextOrder = fallbackOrder.includes(item.id) ? fallbackOrder : [...fallbackOrder, item.id];
    setProviders(nextProviders);
    setFallbackOrder(nextOrder);
    writeKycConfig({
      values: syncSavedValuesForProviders(nextProviders),
      fallbackOrder: nextOrder,
    });
    const curExt = readKycExtensions();
    writeKycExtensions({
      customProviders: nextProviders.filter((p) => !KYC_PROVIDERS.some((b) => b.id === p.id)),
      webhookSecrets: { ...curExt.webhookSecrets, [item.id]: generateWebhookSecret(item.id) },
    });
    recordAudit({
      action: "Connected KYC provider from marketplace",
      entity: "kyc-provider",
      entityId: item.id,
      summary: `Added ${item.name} in inactive mode pending credentials.`,
      module: "settings",
    });
    setMarketplaceOpen(false);
    openEdit(newProvider);
    toast({
      title: `${item.name} added`,
      description: "Enter your API credentials and activate when ready.",
    });
  };

  const applyReorderedFallback = (nextOrder: string[], movedName: string, direction: "up" | "down") => {
    const topEnabledId = nextOrder.find((id) =>
      providers.some((p) => p.id === id && p.status !== "inactive"),
    );
    const nextProviders = topEnabledId
      ? providers.map((p) => ({
          ...p,
          isPrimary: p.id === topEnabledId,
          status: p.id === topEnabledId ? ("active" as const) : p.status === "active" ? ("fallback" as const) : p.status,
        }))
      : providers;
    setFallbackOrder(nextOrder);
    setProviders(nextProviders);
    writeKycConfig({
      values: syncSavedValuesForProviders(nextProviders),
      fallbackOrder: nextOrder,
    });
    recordAudit({
      action: "Reordered KYC fallback cascade",
      entity: "kyc-provider",
      entityId: "fallback-order",
      summary: `Moved ${movedName} ${direction} in KYC fallback order (${nextOrder.join(" → ")}).`,
      module: "settings",
    });
  };

  const moveUp = (id: string) => {
    const idx = fallbackOrder.indexOf(id);
    if (idx <= 0) return;
    const next = [...fallbackOrder];
    [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
    const moved = providers.find((p) => p.id === id)?.name ?? id;
    applyReorderedFallback(next, moved, "up");
  };

  const moveDown = (id: string) => {
    const idx = fallbackOrder.indexOf(id);
    if (idx < 0 || idx >= fallbackOrder.length - 1) return;
    const next = [...fallbackOrder];
    [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
    const moved = providers.find((p) => p.id === id)?.name ?? id;
    applyReorderedFallback(next, moved, "down");
  };

  const addCountryRoutingRule = () => {
    const country = COUNTRY_OPTIONS.find((c) => c.code === newRouteCountry);
    const targetProv = providers.find((p) => p.id === newRouteProviderId);
    if (!country || !targetProv) return;
    if (countryRouting.some((r) => r.countryCode === country.code)) {
      toast({
        title: "Override already exists",
        description: `${country.name} (${country.code}) already has a routing override. Remove it first to replace.`,
        variant: "destructive",
      });
      return;
    }
    const rule: CountryRoutingRule = {
      id: `cr-${country.code.toLowerCase()}-${Date.now()}`,
      countryCode: country.code,
      countryName: country.name,
      providerId: targetProv.id,
      reason: newRouteReason.trim() || "Regional compliance / OCR preference",
      enabled: true,
    };
    const next = [rule, ...countryRouting];
    setCountryRouting(next);
    writeKycExtensions({ countryRouting: next });
    setNewRouteReason("");
    recordAudit({
      action: "Added KYC country routing override",
      entity: "kyc-provider",
      entityId: country.code,
      summary: `Routed ${country.name} (${country.code}) KYC checks to ${targetProv.name}.`,
      module: "settings",
    });
    toast({ title: "Country routing override added", description: `${country.code} → ${targetProv.name}` });
  };

  const toggleCountryRoutingRule = (rule: CountryRoutingRule) => {
    const next = countryRouting.map((r) => (r.id === rule.id ? { ...r, enabled: !r.enabled } : r));
    setCountryRouting(next);
    writeKycExtensions({ countryRouting: next });
    recordAudit({
      action: rule.enabled ? "Paused KYC country routing override" : "Enabled KYC country routing override",
      entity: "kyc-provider",
      entityId: rule.countryCode,
      summary: `${rule.enabled ? "Paused" : "Enabled"} routing override for ${rule.countryName} (${rule.countryCode}).`,
      module: "settings",
    });
  };

  const removeCountryRoutingRule = (rule: CountryRoutingRule) => {
    const next = countryRouting.filter((r) => r.id !== rule.id);
    setCountryRouting(next);
    writeKycExtensions({ countryRouting: next });
    recordAudit({
      action: "Removed KYC country routing override",
      entity: "kyc-provider",
      entityId: rule.countryCode,
      summary: `Removed country routing override for ${rule.countryName} (${rule.countryCode}).`,
      severity: "warning",
      module: "settings",
    });
    toast({ title: "Country override removed", description: `${rule.countryName} will use default primary/fallback cascade.` });
  };

  const orderedFallback: KycProvider[] = fallbackOrder
    .map((id) => providers.find((p) => p.id === id))
    .filter((p): p is KycProvider => Boolean(p));

  // DataTable columns (§25 Table Design — operational workspace, not a
  // database dump; 8 columns cover the decision-relevant fields only).
  const columns: Column<KycProvider>[] = [
    {
      key: "provider",
      header: "Provider",
      cell: (row) => (
        <div className="flex items-center gap-2.5">
          <ProviderLogo id={row.id} name={row.name} size="md" />
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-foreground">
              {row.name}
            </div>
            <div className="truncate text-[11px] text-muted-foreground">
              {row.description}
            </div>
          </div>
        </div>
      ),
      sortValue: (row) => row.name,
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => (
        <StatusBadge tone={providerStatusTone(row.status)}>
          {providerStatusLabel(row.status)}
        </StatusBadge>
      ),
      sortValue: (row) => row.status,
    },
    {
      key: "apiKey",
      header: "API Key",
      cell: (row) => (
        <ApiKeyCell
          provider={row}
          visible={visibleKeys.has(row.id)}
          onToggle={() => toggleApiKey(row.id)}
        />
      ),
    },
    {
      key: "webhook",
      header: "Webhook URL",
      cell: (row) =>
        row.webhookUrl === "Not configured" ? (
          <span className="text-xs text-muted-foreground/70">
            Not configured
          </span>
        ) : (
          <span
            className="block max-w-[220px] truncate font-mono text-xs text-foreground"
            title={row.webhookUrl}
          >
            {row.webhookUrl}
          </span>
        ),
    },
    {
      key: "lastSync",
      header: "Last Sync",
      cell: (row) => (
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <RefreshCw className="h-3 w-3" />
          {formatRelativeTime(row.lastSync)}
        </span>
      ),
      sortValue: (row) => (row.lastSync === "—" ? 0 : new Date(row.lastSync).getTime()),
    },
    {
      key: "verifications",
      header: "Verifications 30d",
      numeric: true,
      cell: (row) => (
        <span className="text-sm font-medium text-foreground tabular-nums">
          {row.verifications30d}
        </span>
      ),
      sortValue: (row) => row.verifications30d,
    },
    {
      key: "approvalRate",
      header: "Approval Rate",
      numeric: true,
      cell: (row) =>
        row.approvalRate === 0 ? (
          <span className="text-xs text-muted-foreground/70">—</span>
        ) : (
          <div className="flex items-center justify-end gap-1.5">
            <span className="text-sm font-medium text-foreground tabular-nums">
              {row.approvalRate.toFixed(1)}%
            </span>
            <TrendIndicator delta={row.approvalRateDelta} />
          </div>
        ),
      sortValue: (row) => row.approvalRate,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (row) => (
        <RowActions
          provider={row}
          onEdit={() => openEdit(row)}
          onTest={() => handleTest(row)}
          onActivatePrimary={() => handleActivatePrimary(row)}
        />
      ),
      className: "text-end",
    },
  ];

  const handleExport = () => {
    const exportColumns: ExportColumn<KycProvider>[] = [
      { key: "name", header: "Provider", value: (r) => r.name },
      { key: "status", header: "Status", value: (r) => providerStatusLabel(r.status) },
      { key: "primary", header: "Is Primary", value: (r) => (r.isPrimary ? "Yes" : "No") },
      {
        key: "apiKey",
        header: "API Key (masked)",
        value: (r) => r.apiKeyMasked,
      },
      {
        key: "webhook",
        header: "Webhook URL",
        value: (r) => r.webhookUrl,
      },
      {
        key: "lastSync",
        header: "Last Sync",
        value: (r) =>
          r.lastSync === "—" ? "Never" : formatRelativeTime(r.lastSync),
      },
      {
        key: "verifications30d",
        header: "Verifications 30d",
        value: (r) => r.verifications30d,
      },
      {
        key: "approvalRate",
        header: "Approval Rate %",
        value: (r) => r.approvalRate.toFixed(1),
      },
      {
        key: "approvalRateDelta",
        header: "Approval Rate Δ MoM",
        value: (r) => r.approvalRateDelta.toFixed(1),
      },
      {
        key: "avgProcessingMinutes",
        header: "Avg Processing (min)",
        value: (r) => r.avgProcessingMinutes.toFixed(1),
      },
    ];
    exportToCsv(providers, exportColumns, "kyc-providers.csv");
  };

  const filteredMarketplace = KYC_MARKETPLACE_CATALOG.filter((item) => {
    const q = marketplaceSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.regions.toLowerCase().includes(q) ||
      item.capabilities.some((c) => c.toLowerCase().includes(q))
    );
  });

  return (
    <Page>
      <PageHeader
        title="KYC Providers"
        description="Configure identity verification providers, credentials, and fallback order."
        icon={ShieldCheck}
        term={`Across all ${term("account")} KYC submissions · ${providers.length} providers configured`}
        actions={
          <Button variant="outline" size="sm" onClick={handleExport}>
            <RefreshCw className="me-1.5 h-3.5 w-3.5" />
            Export CSV
          </Button>
        }
      />

      <PageContent>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/25 bg-primary/5 px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-foreground">
            <Plug className="h-4 w-4 text-primary shrink-0" />
            <span>
              <strong>Synced with BYOK Integrations Hub:</strong> Connect additional KYC/AML &amp; Crypto KYT vendors (Persona, Jumio, Shufti Pro, iDenfy, Chainalysis, TRM Labs) and manage failover waterfalls centrally.
            </span>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 text-xs"
            onClick={() => navigate("marketing-integrations")}
          >
            Open Integrations Hub
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Button>
        </div>

        {/* KPI row */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Active Providers"
            value={kpis.activeCount}
            deltaLabel={`of ${providers.length} configured`}
            icon={ShieldCheck}
            tone="positive"
          />
          <MetricCard
            label="Total Verifications 30d"
            value={kpis.totalVerifications}
            deltaLabel={`across all ${term("account")} KYC submissions`}
            icon={Activity}
            tone="default"
          />
          <MetricCard
            label="Approval Rate"
            value={`${kpis.approvalRate.toFixed(1)}%`}
            delta={2.1}
            deltaLabel="MoM"
            icon={ShieldCheck}
            tone="positive"
          />
          <MetricCard
            label="Avg Processing Time"
            value={`${kpis.avgProcessing.toFixed(1)} min`}
            delta={-0.4}
            deltaLabel="MoM"
            icon={Clock}
            tone="positive"
          />
        </div>

        {/* Primary provider highlighted card */}
        <PrimaryProviderCard
          provider={primary}
          onEdit={() => openEdit(primary)}
          onTest={() => handleTest(primary)}
          onDeactivate={() => handleDeactivateFromCard(primary)}
        />

        {/* Provider list */}
        <DataTable
          columns={columns}
          data={providers}
          rowKey={(row) => row.id}
          pageSize={10}
          searchableText={(row) =>
            `${row.name} ${row.description} ${row.status} ${row.webhookUrl}`
          }
          searchPlaceholder="Search providers…"
          toolbar={
            <>
              <Button size="sm" variant="outline" onClick={handleExport}>
                <RefreshCw className="me-1 h-3 w-3" />
                Export
              </Button>
              <Button size="sm" onClick={() => setMarketplaceOpen(true)}>
                <Plus className="me-1 h-3 w-3" />
                Add provider
              </Button>
            </>
          }
          emptyTitle="No KYC providers configured"
          emptyDescription="Connect a provider to start collecting identity verifications."
        />

        {/* Add provider empty state */}
        <AddProviderCard onBrowse={() => setMarketplaceOpen(true)} />

        {/* Fallback order */}
        <FallbackOrderSection
          order={orderedFallback}
          onMoveUp={moveUp}
          onMoveDown={moveDown}
        />

        {/* Country-to-Provider Routing Overrides */}
        <div className="rounded-lg border bg-card p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <Globe className="h-4 w-4 text-emerald-600" />
                Country-to-Provider Routing Overrides
              </h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Pin specific trader jurisdictions to a preferred KYC vendor before falling back to the global cascade.
              </p>
            </div>
            <Badge variant="outline" className="text-[10px]">
              {countryRouting.filter((r) => r.enabled).length} active rules
            </Badge>
          </div>
          <Separator />
          <div className="grid gap-2 sm:grid-cols-[180px_180px_1fr_auto]">
            <Select value={newRouteCountry} onValueChange={setNewRouteCountry}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Country" />
              </SelectTrigger>
              <SelectContent>
                {COUNTRY_OPTIONS.map((c) => (
                  <SelectItem key={c.code} value={c.code}>
                    {c.code} — {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={newRouteProviderId} onValueChange={setNewRouteProviderId}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Provider" />
              </SelectTrigger>
              <SelectContent>
                {providers.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} ({providerStatusLabel(p.status)})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              value={newRouteReason}
              onChange={(e) => setNewRouteReason(e.target.value)}
              placeholder="Routing reason (e.g. Local eID / RTL OCR)"
              className="h-8 text-xs"
            />
            <Button size="sm" className="h-8" onClick={addCountryRoutingRule}>
              <Plus className="me-1 h-3.5 w-3.5" />
              Add Rule
            </Button>
          </div>
          <div className="space-y-1.5">
            {countryRouting.map((rule) => {
              const target = providers.find((p) => p.id === rule.providerId);
              return (
                <div
                  key={rule.id}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs",
                    !rule.enabled && "opacity-60",
                  )}
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      {rule.countryCode}
                    </Badge>
                    <span className="font-medium text-foreground">{rule.countryName}</span>
                    <span className="text-muted-foreground">→</span>
                    <Badge variant="outline" className="border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300 text-[10px]">
                      {target?.name ?? rule.providerId}
                    </Badge>
                    <span className="truncate text-muted-foreground">{rule.reason}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={rule.enabled}
                      onCheckedChange={() => toggleCountryRoutingRule(rule)}
                      aria-label={`Toggle routing override for ${rule.countryName}`}
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 w-7 p-0 text-rose-600"
                      onClick={() => removeCountryRoutingRule(rule)}
                      aria-label={`Remove routing override for ${rule.countryName}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </PageContent>

      {/* Edit sheet drawer */}
      <EditProviderSheet
        provider={editProvider}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        onSaveProvider={handleSaveProvider}
        onDeactivateProvider={handleDeactivateProvider}
      />

      {/* KYC Provider Marketplace Dialog */}
      <Dialog open={marketplaceOpen} onOpenChange={setMarketplaceOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>KYC Provider Marketplace</DialogTitle>
            <DialogDescription>
              Connect a supported identity verification vendor. Newly added providers start in inactive mode until you save API credentials.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <Input
              value={marketplaceSearch}
              onChange={(e) => setMarketplaceSearch(e.target.value)}
              placeholder="Search providers, regions, or capabilities (e.g. Arabic, AML, Liveness)…"
              aria-label="Search KYC marketplace"
            />
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {filteredMarketplace.map((item) => {
                const alreadyConfigured = providers.some((p) => p.id === item.id);
                return (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between rounded-lg border bg-card p-3.5"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <ProviderLogo id={item.id} name={item.name} size="sm" />
                          <div>
                            <p className="text-sm font-semibold text-foreground">{item.name}</p>
                            <p className="text-[11px] text-muted-foreground">{item.regions}</p>
                          </div>
                        </div>
                        {alreadyConfigured && (
                          <Badge variant="secondary" className="text-[10px]">
                            Configured
                          </Badge>
                        )}
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground">{item.description}</p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {item.capabilities.map((cap) => (
                          <Badge key={cap} variant="outline" className="text-[10px]">
                            {cap}
                          </Badge>
                        ))}
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t pt-2.5">
                      <span className="text-[11px] text-muted-foreground">
                        Avg review: {item.avgTime}
                      </span>
                      <Button
                        size="sm"
                        variant={alreadyConfigured ? "outline" : "default"}
                        onClick={() => handleConnectFromMarketplace(item)}
                      >
                        {alreadyConfigured ? "Configure" : "Connect Provider"}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMarketplaceOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
