"use client";

/**
 * Shared Category-Specific Domain Governance Panels
 *
 * Rendered inside Step 4 of AddConnectorWizard and Tab 2 of ConnectorDrawer so
 * Prop Firm Admins configure domain-native operational rules (SMS alert triggers,
 * Payment geo-routing, KYC sanctions waterfall, AI guardrails & token caps,
 * Storefront order sync, Regulatory archival retention, Video payout interview
 * thresholds, Journaling/Copier sync, GDPR/Sanctions automation, and Live FX).
 * All values persist cleanly into the connector's `values` map.
 */

import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { IntegrationCategoryId } from "@pfaas/platform-core";

export const SMS_ALERT_TRIGGERS = [
  "80% Daily DD Warning",
  "Breach Alert",
  "Payout Settled",
  "2FA OTP",
] as const;

export const PAYMENT_GEO_ROUTES = [
  "BR → dLocal",
  "IN → Razorpay",
  "NG/ZA → Paystack",
  "SEA → Xendit / Midtrans",
  "LATAM → Mercado Pago",
  "EU → Mollie iDEAL / SEPA",
  "Global Cards → NMI → Stripe",
] as const;

export const KYC_SANCTIONED_COUNTRIES = ["KP", "IR", "SY", "CU", "RU", "BY"] as const;

export const AI_GUARDRAIL_RULES = [
  "Rule-Grounded Breach Explanations",
  "Draft Support Replies",
  "VIP Payout Voice Calls",
  "Auto-Escalate Low Confidence",
] as const;

export const AI_TOKEN_BUDGET_OPTIONS = [
  { value: "250", label: "$250 / mo (Starter Cap)" },
  { value: "1000", label: "$1,000 / mo (Growth Cap)" },
  { value: "5000", label: "$5,000 / mo (Scale Cap)" },
  { value: "unlimited", label: "Unlimited (Alert at $2,500)" },
] as const;

export const STOREFRONT_SYNC_RULES = [
  "Auto-Provision Evaluation on Order Paid",
  "Recurring Futures Rebill Sync",
  "Cancel Account on Chargeback",
  "Stackable Loyalty Coupons",
] as const;

export const ARCHIVAL_RETENTION_OPTIONS = [
  { value: "5_years_eu_uk", label: "5 Years (EU / UK MiFID)" },
  { value: "7_years_us_cftc", label: "7 Years (US / CFTC Standard)" },
  { value: "10_years_institutional", label: "10 Years (Institutional WORM)" },
] as const;

export const ARCHIVAL_ARTIFACTS = [
  "KYC Documents",
  "Signed Agreements",
  "Payout Certificates",
  "Video Interviews",
] as const;

export const INTERVIEW_THRESHOLD_OPTIONS = [
  { value: "10000", label: "$10,000+ Payouts" },
  { value: "20000", label: "$20,000+ Payouts" },
  { value: "50000", label: "$50,000+ Payouts" },
  { value: "all_first", label: "All First Funded Payouts" },
] as const;

export const INTERVIEW_CONTROLS = [
  "Auto-Record to Tenant Vault",
  "Require Strategy Walkthrough",
] as const;

export const JOURNALING_COPIER_CONTROLS = [
  "One-Click Trader Journal Sync",
  "Real-Time Execution Feed",
  "Internal A-Book Risk-Desk Mirroring",
] as const;

export const PRIVACY_SANCTIONS_CONTROLS = [
  "Auto-Fulfill GDPR/DSAR Erasure",
  "Continuous PEP & Adverse Media",
  "Consent Audit Logging",
  "SOC 2 Evidence Push",
] as const;

export const LOCALIZATION_FX_CONTROLS = [
  "Dynamic Local Checkout FX",
  "Auto-Translate Challenge Rules",
  "RTL Arabic/Hebrew Copy Sync",
] as const;

function splitCsv(raw: string | undefined, fallback: readonly string[]): string[] {
  const source = raw !== undefined ? raw : fallback.join(",");
  return source
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function getDefaultDomainValues(categoryId: IntegrationCategoryId): Record<string, string> {
  switch (categoryId) {
    case "sms_whatsapp_push":
      return { alert_triggers: SMS_ALERT_TRIGGERS.join(",") };
    case "payment_gateways_apms":
      return { geo_routing_tags: PAYMENT_GEO_ROUTES.slice(0, 4).join(",") };
    case "kyc_kyb_aml":
      return { sanctioned_countries: "KP,IR,SY,CU,RU" };
    case "ai_support_voice":
      return {
        ai_guardrails: AI_GUARDRAIL_RULES.join(","),
        monthly_token_cap_usd: "1000",
      };
    case "storefronts_subscriptions":
      return { storefront_sync_rules: STOREFRONT_SYNC_RULES.slice(0, 3).join(",") };
    case "cloud_storage_media":
      return {
        archival_retention_policy: "7_years_us_cftc",
        archival_artifacts: ARCHIVAL_ARTIFACTS.join(","),
      };
    case "telephony_video_interviews":
      return {
        payout_interview_threshold: "10000",
        interview_controls: INTERVIEW_CONTROLS.join(","),
      };
    case "journaling_copy_trading":
      return { journaling_controls: JOURNALING_COPIER_CONTROLS.slice(0, 2).join(",") };
    case "privacy_sanctions_compliance":
      return { privacy_controls: PRIVACY_SANCTIONS_CONTROLS.join(",") };
    case "localization_fx_rates":
      return { localization_controls: LOCALIZATION_FX_CONTROLS.join(",") };
    default:
      return {};
  }
}

export function DomainPolicyPanels({
  categoryId,
  providerName,
  values,
  setField,
}: {
  categoryId: IntegrationCategoryId;
  providerName: string;
  values: Record<string, string>;
  setField: (key: string, value: string) => void;
}) {
  const toggleCsvOption = (
    fieldKey: string,
    option: string,
    fallback: readonly string[],
  ) => {
    const current = splitCsv(values[fieldKey], fallback);
    const next = current.includes(option)
      ? current.filter((item) => item !== option)
      : [...current, option];
    setField(fieldKey, next.join(","));
  };

  if (categoryId === "sms_whatsapp_push") {
    const selected = splitCsv(values.alert_triggers, SMS_ALERT_TRIGGERS);
    return (
      <div className="rounded-lg border bg-card p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-foreground">
            Event-to-Channel Trigger Routing
          </p>
          <Badge variant="outline" className="text-[10px]">
            Real-Time Risk Alerts
          </Badge>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Select which high-urgency trader events automatically dispatch through {providerName}.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {SMS_ALERT_TRIGGERS.map((trigger) => (
            <label
              key={trigger}
              className="flex cursor-pointer items-center gap-2 rounded-md border bg-muted/20 px-2.5 py-1.5 text-xs"
            >
              <Checkbox
                checked={selected.includes(trigger)}
                onCheckedChange={() =>
                  toggleCsvOption("alert_triggers", trigger, SMS_ALERT_TRIGGERS)
                }
              />
              <span className="text-[11px] font-medium text-foreground">{trigger}</span>
            </label>
          ))}
        </div>
      </div>
    );
  }

  if (categoryId === "payment_gateways_apms") {
    const activeRoutes = splitCsv(values.geo_routing_tags, PAYMENT_GEO_ROUTES.slice(0, 4));
    return (
      <div className="rounded-lg border bg-card p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-foreground">Smart Geo-Routing Tags</p>
          <Badge variant="outline" className="text-[10px]">
            APM &amp; Card Cascade
          </Badge>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Activate regional checkout routing rules to maximize card approval rates and local APM conversion.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {PAYMENT_GEO_ROUTES.map((route) => {
            const active = activeRoutes.includes(route);
            return (
              <button
                key={route}
                type="button"
                onClick={() =>
                  toggleCsvOption("geo_routing_tags", route, PAYMENT_GEO_ROUTES.slice(0, 4))
                }
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-muted/20 text-muted-foreground hover:text-foreground"
                }`}
              >
                {route}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  if (categoryId === "kyc_kyb_aml") {
    const blocked = splitCsv(values.sanctioned_countries, ["KP", "IR", "SY", "CU", "RU"]);
    return (
      <div className="rounded-lg border bg-card p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-foreground">
            Geo-Waterfall &amp; Auto-Reject Sanctioned Countries
          </p>
          <Badge variant="outline" className="text-[10px]">
            OFAC / AML Policy
          </Badge>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Waterfall: <strong className="text-foreground">Primary: Sumsub → LatAm/Fallback: Veriff / Persona</strong>. Auto-reject verifications from selected ISO country codes:
        </p>
        <div className="flex flex-wrap gap-1.5">
          {KYC_SANCTIONED_COUNTRIES.map((code) => {
            const isBlocked = blocked.includes(code);
            return (
              <button
                key={code}
                type="button"
                onClick={() =>
                  toggleCsvOption("sanctioned_countries", code, ["KP", "IR", "SY", "CU", "RU"])
                }
                className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors ${
                  isBlocked
                    ? "border-rose-500/50 bg-rose-500/10 text-rose-700 dark:text-rose-400"
                    : "border-border bg-muted/20 text-muted-foreground hover:text-foreground"
                }`}
              >
                {code} {isBlocked ? "✕" : ""}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  if (categoryId === "ai_support_voice") {
    const selected = splitCsv(values.ai_guardrails, AI_GUARDRAIL_RULES);
    return (
      <div className="rounded-lg border bg-card p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-foreground">
            AI Guardrail &amp; Token Governance
          </p>
          <Badge variant="outline" className="text-[10px]">
            Zero-Hallucination Policy
          </Badge>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Control which automated trader-facing workflows can invoke {providerName} and enforce monthly token spending caps.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {AI_GUARDRAIL_RULES.map((rule) => (
            <label
              key={rule}
              className="flex cursor-pointer items-center gap-2 rounded-md border bg-muted/20 px-2.5 py-1.5 text-xs"
            >
              <Checkbox
                checked={selected.includes(rule)}
                onCheckedChange={() =>
                  toggleCsvOption("ai_guardrails", rule, AI_GUARDRAIL_RULES)
                }
              />
              <span className="text-[11px] font-medium text-foreground">{rule}</span>
            </label>
          ))}
        </div>
        <div className="space-y-1.5 border-t pt-2.5">
          <Label className="text-xs">Monthly Token Budget Cap</Label>
          <Select
            value={values.monthly_token_cap_usd ?? "1000"}
            onValueChange={(v) => setField("monthly_token_cap_usd", v)}
          >
            <SelectTrigger className="w-full sm:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {AI_TOKEN_BUDGET_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    );
  }

  if (categoryId === "storefronts_subscriptions") {
    const selected = splitCsv(values.storefront_sync_rules, STOREFRONT_SYNC_RULES.slice(0, 3));
    return (
      <div className="rounded-lg border bg-card p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-foreground">
            Storefront &amp; Futures Subscription Sync
          </p>
          <Badge variant="outline" className="text-[10px]">
            Order Provisioning
          </Badge>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Automate challenge provisioning, monthly CME futures rebills, and instant account revocation on disputes.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {STOREFRONT_SYNC_RULES.map((rule) => (
            <label
              key={rule}
              className="flex cursor-pointer items-center gap-2 rounded-md border bg-muted/20 px-2.5 py-1.5 text-xs"
            >
              <Checkbox
                checked={selected.includes(rule)}
                onCheckedChange={() =>
                  toggleCsvOption("storefront_sync_rules", rule, STOREFRONT_SYNC_RULES.slice(0, 3))
                }
              />
              <span className="text-[11px] font-medium text-foreground">{rule}</span>
            </label>
          ))}
        </div>
      </div>
    );
  }

  if (categoryId === "cloud_storage_media") {
    const selected = splitCsv(values.archival_artifacts, ARCHIVAL_ARTIFACTS);
    return (
      <div className="rounded-lg border bg-card p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-foreground">
            Regulatory Archival Retention &amp; Vault Sync
          </p>
          <Badge variant="outline" className="text-[10px]">
            WORM Compliance
          </Badge>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Immutable Retention Schedule</Label>
          <Select
            value={values.archival_retention_policy ?? "7_years_us_cftc"}
            onValueChange={(v) => setField("archival_retention_policy", v)}
          >
            <SelectTrigger className="w-full sm:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ARCHIVAL_RETENTION_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5 border-t pt-2.5">
          <Label className="text-xs">Synced Compliance Artifacts</Label>
          <div className="grid gap-2 sm:grid-cols-2">
            {ARCHIVAL_ARTIFACTS.map((artifact) => (
              <label
                key={artifact}
                className="flex cursor-pointer items-center gap-2 rounded-md border bg-muted/20 px-2.5 py-1.5 text-xs"
              >
                <Checkbox
                  checked={selected.includes(artifact)}
                  onCheckedChange={() =>
                    toggleCsvOption("archival_artifacts", artifact, ARCHIVAL_ARTIFACTS)
                  }
                />
                <span className="text-[11px] font-medium text-foreground">{artifact}</span>
              </label>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (categoryId === "telephony_video_interviews") {
    const selected = splitCsv(values.interview_controls, INTERVIEW_CONTROLS);
    return (
      <div className="rounded-lg border bg-card p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-foreground">
            Payout Interview Threshold &amp; Recording Policy
          </p>
          <Badge variant="outline" className="text-[10px]">
            Video KYC Gate
          </Badge>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Auto-Trigger Video Interview Threshold</Label>
          <Select
            value={values.payout_interview_threshold ?? "10000"}
            onValueChange={(v) => setField("payout_interview_threshold", v)}
          >
            <SelectTrigger className="w-full sm:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {INTERVIEW_THRESHOLD_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 border-t pt-2.5">
          {INTERVIEW_CONTROLS.map((ctrl) => (
            <label
              key={ctrl}
              className="flex cursor-pointer items-center gap-2 rounded-md border bg-muted/20 px-2.5 py-1.5 text-xs"
            >
              <Checkbox
                checked={selected.includes(ctrl)}
                onCheckedChange={() =>
                  toggleCsvOption("interview_controls", ctrl, INTERVIEW_CONTROLS)
                }
              />
              <span className="text-[11px] font-medium text-foreground">{ctrl}</span>
            </label>
          ))}
        </div>
      </div>
    );
  }

  if (categoryId === "journaling_copy_trading") {
    const selected = splitCsv(values.journaling_controls, JOURNALING_COPIER_CONTROLS.slice(0, 2));
    return (
      <div className="rounded-lg border bg-card p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-foreground">
            Trade Export &amp; Copy-Trading Controls
          </p>
          <Badge variant="outline" className="text-[10px]">
            Execution Sync
          </Badge>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Configure trader-portal one-click journal exports and internal A-Book risk-desk trade mirroring rules.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {JOURNALING_COPIER_CONTROLS.map((ctrl) => (
            <label
              key={ctrl}
              className="flex cursor-pointer items-center gap-2 rounded-md border bg-muted/20 px-2.5 py-1.5 text-xs"
            >
              <Checkbox
                checked={selected.includes(ctrl)}
                onCheckedChange={() =>
                  toggleCsvOption("journaling_controls", ctrl, JOURNALING_COPIER_CONTROLS.slice(0, 2))
                }
              />
              <span className="text-[11px] font-medium text-foreground">{ctrl}</span>
            </label>
          ))}
        </div>
      </div>
    );
  }

  if (categoryId === "privacy_sanctions_compliance") {
    const selected = splitCsv(values.privacy_controls, PRIVACY_SANCTIONS_CONTROLS);
    return (
      <div className="rounded-lg border bg-card p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-foreground">
            Privacy (GDPR/DSAR) &amp; Sanctions Automation
          </p>
          <Badge variant="outline" className="text-[10px]">
            Regulatory Guard
          </Badge>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Automate privacy erasure workflows, continuous PEP/OFAC watchlist screening, and SOC 2 evidence pushes.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {PRIVACY_SANCTIONS_CONTROLS.map((ctrl) => (
            <label
              key={ctrl}
              className="flex cursor-pointer items-center gap-2 rounded-md border bg-muted/20 px-2.5 py-1.5 text-xs"
            >
              <Checkbox
                checked={selected.includes(ctrl)}
                onCheckedChange={() =>
                  toggleCsvOption("privacy_controls", ctrl, PRIVACY_SANCTIONS_CONTROLS)
                }
              />
              <span className="text-[11px] font-medium text-foreground">{ctrl}</span>
            </label>
          ))}
        </div>
      </div>
    );
  }

  if (categoryId === "localization_fx_rates") {
    const selected = splitCsv(values.localization_controls, LOCALIZATION_FX_CONTROLS);
    return (
      <div className="rounded-lg border bg-card p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-foreground">
            Localization, RTL &amp; Dynamic FX Controls
          </p>
          <Badge variant="outline" className="text-[10px]">
            Global Checkout
          </Badge>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Keep localized challenge rules, Arabic/Hebrew RTL strings, and multi-currency checkout FX synchronized.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {LOCALIZATION_FX_CONTROLS.map((ctrl) => (
            <label
              key={ctrl}
              className="flex cursor-pointer items-center gap-2 rounded-md border bg-muted/20 px-2.5 py-1.5 text-xs"
            >
              <Checkbox
                checked={selected.includes(ctrl)}
                onCheckedChange={() =>
                  toggleCsvOption("localization_controls", ctrl, LOCALIZATION_FX_CONTROLS)
                }
              />
              <span className="text-[11px] font-medium text-foreground">{ctrl}</span>
            </label>
          ))}
        </div>
      </div>
    );
  }

  return null;
}
