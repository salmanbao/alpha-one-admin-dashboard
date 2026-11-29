"use client";

import { useEffect, useState } from "react";
import { Page, PageContent, PageHeader } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePlatform } from "@/lib/platform/platform-context";
import { recordAudit } from "@/lib/audit";
import { toast } from "@/hooks/use-toast";
import { ArrowLeft, RotateCcw, Save, Settings2 } from "lucide-react";

interface FieldSchema {
  key: string;
  label: string;
  description: string;
  type: "toggle" | "number" | "text" | "select";
  defaultValue: string;
  options?: string[];
  unit?: string;
}

interface SectionSchema {
  id: string;
  title: string;
  description: string;
  fields: FieldSchema[];
}

const SECTION_SCHEMAS: Record<string, SectionSchema> = {
  "settings-trading": {
    id: "settings-trading",
    title: "Trading Module Settings",
    description: "Execution leverage ceilings, bridge failover behavior, and symbol session controls.",
    fields: [
      { key: "default_leverage", label: "Default Account Leverage", description: "Leverage assigned to newly provisioned trading accounts.", type: "select", defaultValue: "100", options: ["10", "30", "50", "100", "200"] },
      { key: "max_concurrent_positions", label: "Max Concurrent Open Positions", description: "Hard per-account cap enforced before submitting new market orders.", type: "number", defaultValue: "25", unit: "positions" },
      { key: "weekend_holding_allowed", label: "Allow Weekend Position Holding", description: "Permits positions to remain open across Friday market close.", type: "toggle", defaultValue: "true" },
      { key: "bridge_heartbeat_sec", label: "Bridge Heartbeat Interval", description: "Sync cadence for live margin and equity snapshots.", type: "number", defaultValue: "15", unit: "sec" },
    ],
  },
  "settings-challenges": {
    id: "settings-challenges",
    title: "Challenges Module Settings",
    description: "Evaluation grading rules, automatic phase advancement, and retry defaults.",
    fields: [
      { key: "auto_advance_phases", label: "Auto-Advance Passed Phases", description: "Promote traders to Phase 2 or Funded immediately when profit target and trading days pass.", type: "toggle", defaultValue: "true" },
      { key: "min_trading_days_default", label: "Default Minimum Trading Days", description: "Minimum closed-day count applied to new challenge templates.", type: "number", defaultValue: "5", unit: "days" },
      { key: "max_free_retries", label: "Free Retry Allowance", description: "Number of complimentary retries allowed on positive-balance non-breached finishes.", type: "number", defaultValue: "1", unit: "retries" },
      { key: "inactivity_expiry_days", label: "Inactivity Expiry Window", description: "Close idle evaluation accounts after consecutive days with zero executions.", type: "number", defaultValue: "30", unit: "days" },
    ],
  },
  "settings-risk": {
    id: "settings-risk",
    title: "Risk Module Settings",
    description: "Drawdown calculation mode, breach escalation SLAs, and behavioral surveillance triggers.",
    fields: [
      { key: "drawdown_basis", label: "Daily Drawdown Basis", description: "Reference valuation used to compute trailing/daily loss limits.", type: "select", defaultValue: "higher_of_equity_balance", options: ["balance", "equity", "higher_of_equity_balance"] },
      { key: "daily_loss_limit_pct", label: "Standard Daily Loss Limit (%)", description: "Percentage drop triggering daily soft/hard breach checks.", type: "number", defaultValue: "5", unit: "%" },
      { key: "auto_flatten_hard_breach", label: "Auto-Flatten on Hard Breach", description: "Immediately liquidate positions when max drawdown is violated.", type: "toggle", defaultValue: "true" },
      { key: "copy_trade_similarity_pct", label: "Copy-Trade Detection Threshold", description: "Timestamp + lot similarity floor to open a surveillance case.", type: "number", defaultValue: "85", unit: "%" },
    ],
  },
  "settings-accounting": {
    id: "settings-accounting",
    title: "Accounting Module Settings",
    description: "Ledger closing schedule, tax withholding defaults, and multi-currency reconciliation.",
    fields: [
      { key: "reporting_currency", label: "Primary Reporting Currency", description: "Base ledger currency for financial statements and exports.", type: "select", defaultValue: "USD", options: ["USD", "EUR", "GBP", "AED"] },
      { key: "auto_reconcile_gateways", label: "Auto-Reconcile Settlement Batches", description: "Match gateway settlement webhooks to ledger entries nightly.", type: "toggle", defaultValue: "true" },
      { key: "invoice_prefix", label: "Invoice Number Prefix", description: "Prefix stamped on all generated challenge & payout receipts.", type: "text", defaultValue: "ALPHA-INV" },
      { key: "tax_withholding_pct", label: "Default Backup Withholding (%)", description: "Applied when W-8BEN / tax residency documentation is missing.", type: "number", defaultValue: "0", unit: "%" },
    ],
  },
  "settings-affiliates": {
    id: "settings-affiliates",
    title: "Affiliates Module Settings",
    description: "Attribution cookies, recurring commission tiers, and self-referral protection.",
    fields: [
      { key: "attribution_window_days", label: "Referral Cookie Window", description: "Days from first click until checkout remains attributed to partner.", type: "number", defaultValue: "30", unit: "days" },
      { key: "base_commission_pct", label: "Base Commission Rate (%)", description: "Default partner share on qualified initial challenge fees.", type: "number", defaultValue: "15", unit: "%" },
      { key: "block_self_referrals", label: "Block Self-Referrals", description: "Automatically reject commissions where trader IP/device matches partner.", type: "toggle", defaultValue: "true" },
      { key: "min_partner_payout_usd", label: "Minimum Partner Payout ($)", description: "Minimum accrued balance required for affiliate withdrawal.", type: "number", defaultValue: "100", unit: "$" },
    ],
  },
  "settings-ai": {
    id: "settings-ai",
    title: "AI & Insights Settings",
    description: "Anomaly alert sensitivity, model digest cadence, and automated triage behavior.",
    fields: [
      { key: "ai_insights_enabled", label: "Automated Anomaly Digests", description: "Generate daily operational briefings for risk and payout anomalies.", type: "toggle", defaultValue: "true" },
      { key: "confidence_threshold", label: "Minimum Signal Confidence", description: "Hide AI risk insights scoring below the selected confidence tier.", type: "select", defaultValue: "0.80", options: ["0.70", "0.75", "0.80", "0.90"] },
      { key: "redact_trader_pii", label: "Strict PII Redaction", description: "Scrub personal identifiers from prompt payloads.", type: "toggle", defaultValue: "true" },
      { key: "digest_cadence_hours", label: "Insight Refresh Cadence", description: "Hours between scheduled anomaly sweeps.", type: "number", defaultValue: "6", unit: "hours" },
    ],
  },
  "settings-analytics": {
    id: "settings-analytics",
    title: "Analytics Module Settings",
    description: "Cohort attribution windows, retention buckets, and scheduled export formats.",
    fields: [
      { key: "default_lookback_days", label: "Default Lookback Window", description: "Default reporting range pre-selected on analytics views.", type: "select", defaultValue: "30", options: ["7", "30", "90", "365"] },
      { key: "include_refunded_cohorts", label: "Net Out Refunded Orders", description: "Subtract refunded challenge fees from gross cohort revenue charts.", type: "toggle", defaultValue: "true" },
      { key: "retention_bucket_size", label: "Retention Cohort Granularity", description: "Period bucket used across retention tables.", type: "select", defaultValue: "weekly", options: ["daily", "weekly", "monthly"] },
    ],
  },
  "settings-crm": {
    id: "settings-crm",
    title: "CRM Module Settings",
    description: "Lead assignment routing, SLA escalation timers, and lifecycle stage automation.",
    fields: [
      { key: "auto_assign_round_robin", label: "Round-Robin Lead Assignment", description: "Distribute newly captured leads evenly across online account reps.", type: "toggle", defaultValue: "true" },
      { key: "stale_deal_hours", label: "Stale Lead Alert Threshold", description: "Flag untouched qualified leads after elapsed hours.", type: "number", defaultValue: "24", unit: "hours" },
      { key: "default_pipeline_stage", label: "Initial Lead Stage", description: "Pipeline column assigned to newly synced contacts.", type: "select", defaultValue: "new", options: ["new", "qualified", "nurturing"] },
    ],
  },
  "settings-marketing": {
    id: "settings-marketing",
    title: "Marketing Module Settings",
    description: "Attribution windows, send caps, quiet hours, and campaign approval gates.",
    fields: [
      { key: "require_campaign_approval", label: "Require Dual Campaign Approval", description: "Route high-volume broadcasts through Marketing Approvals before dispatch.", type: "toggle", defaultValue: "true" },
      { key: "quiet_hours_enabled", label: "Enforce Recipient Quiet Hours", description: "Hold SMS/push delivery outside 08:00–21:00 recipient local time.", type: "toggle", defaultValue: "true" },
      { key: "utm_auto_tag", label: "Auto-Tag Outbound Links (UTM)", description: "Append campaign_id and channel UTM parameters automatically.", type: "toggle", defaultValue: "true" },
      { key: "daily_send_soft_limit", label: "Daily Broadcast Soft Cap", description: "Alert operators once daily outbound volume crosses this count.", type: "number", defaultValue: "25000", unit: "messages" },
    ],
  },
  "settings-support": {
    id: "settings-support",
    title: "Support Module Settings",
    description: "First-response SLA targets, priority routing, and canned macro defaults.",
    fields: [
      { key: "first_response_sla_min", label: "First Response SLA (High Priority)", description: "Target response deadline for high/urgent trader tickets.", type: "number", defaultValue: "15", unit: "min" },
      { key: "auto_close_resolved_days", label: "Auto-Close Resolved Tickets", description: "Days before resolved tickets with no trader reply lock automatically.", type: "number", defaultValue: "7", unit: "days" },
      { key: "csat_survey_enabled", label: "Send Post-Resolution CSAT", description: "Dispatch 1-click satisfaction survey when tickets close.", type: "toggle", defaultValue: "true" },
    ],
  },
  "economics-settings": {
    id: "economics-settings",
    title: "Economics & Exposure Settings",
    description: "Stress-test shock assumptions, firm VaR limits, and funded capital caps.",
    fields: [
      { key: "firm_exposure_cap_usd", label: "Aggregate Funded Exposure Cap ($)", description: "Firm-wide alert ceiling across all live funded trader allocations.", type: "number", defaultValue: "5000000", unit: "$" },
      { key: "var_confidence_level", label: "Stress VaR Confidence", description: "Quantile used on exposure stress-testing simulations.", type: "select", defaultValue: "99%", options: ["95%", "99%", "99.5%"] },
      { key: "include_pending_payouts_in_var", label: "Include Pending Payouts in Net Liability", description: "Deduct queued withdrawal requests from firm free liquidity metrics.", type: "toggle", defaultValue: "true" },
    ],
  },
};

function storageKey(tenantId: string, sectionId: string): string {
  return `pfaas:prop-admin:module-settings:${tenantId}:${sectionId}`;
}

function readValues(tenantId: string, schema: SectionSchema): Record<string, string> {
  const defaults = Object.fromEntries(schema.fields.map((f) => [f.key, f.defaultValue]));
  if (typeof window === "undefined") return defaults;
  try {
    const raw = window.localStorage.getItem(storageKey(tenantId, schema.id));
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Record<string, string>;
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
}

export function ModuleSettingsSectionPage({ sectionId }: { sectionId: string }) {
  const { runtime, navigate } = usePlatform();
  const tenantId = runtime.tenant?.id ?? "platform";
  const schema = SECTION_SCHEMAS[sectionId] ?? {
    id: sectionId,
    title: "Module Settings",
    description: "Configure operational defaults and safety thresholds for this module.",
    fields: [
      { key: "module_enabled", label: "Module Active", description: "Toggle active processing for this tenant.", type: "toggle", defaultValue: "true" },
      { key: "audit_verbose", label: "Verbose Audit Logging", description: "Record detailed metadata for every operator mutation.", type: "toggle", defaultValue: "true" },
    ],
  };

  const [values, setValues] = useState<Record<string, string>>(() => readValues(tenantId, schema));
  const [savedAt, setSavedAt] = useState<string | null>(null);

  useEffect(() => {
    setValues(readValues(tenantId, schema));
    setSavedAt(null);
  }, [tenantId, sectionId]);

  const modifiedCount = schema.fields.filter((f) => values[f.key] !== f.defaultValue).length;

  const handleSave = () => {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(storageKey(tenantId, schema.id), JSON.stringify(values));
      } catch {
        /* ignore quota */
      }
    }
    setSavedAt(new Date().toLocaleTimeString());
    recordAudit({
      action: "settings.module.updated",
      entity: "module-settings",
      entityId: schema.id,
      summary: `Saved ${schema.title} (${modifiedCount} customized value(s)).`,
      module: "settings",
    });
    toast({ title: "Settings saved", description: `${schema.title} updated.` });
  };

  const handleReset = () => {
    const defaults = Object.fromEntries(schema.fields.map((f) => [f.key, f.defaultValue]));
    setValues(defaults);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(storageKey(tenantId, schema.id));
      } catch {
        /* ignore */
      }
    }
    setSavedAt(null);
    recordAudit({
      action: "settings.module.reset",
      entity: "module-settings",
      entityId: schema.id,
      summary: `Reset ${schema.title} to factory defaults.`,
      severity: "warning",
      module: "settings",
    });
    toast({ title: "Defaults restored", description: `${schema.title} reset to defaults.` });
  };

  return (
    <Page>
      <PageHeader
        title={schema.title}
        description={schema.description}
        icon={Settings2}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => navigate("settings")}>
              <ArrowLeft className="mr-1 h-4 w-4" />
              All Settings
            </Button>
            <Button variant="outline" size="sm" onClick={handleReset}>
              <RotateCcw className="mr-1 h-4 w-4" />
              Reset Defaults
            </Button>
            <Button size="sm" onClick={handleSave}>
              <Save className="mr-1 h-4 w-4" />
              Save Changes
            </Button>
          </div>
        }
      />
      <PageContent>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="outline">{schema.fields.length} parameters</Badge>
          <Badge variant={modifiedCount > 0 ? "secondary" : "outline"}>
            {modifiedCount} customized
          </Badge>
          {savedAt && <span>Last saved at {savedAt}</span>}
        </div>

        <Card>
          <CardHeader className="pb-2">
            <span className="text-sm font-semibold">Module Parameters</span>
          </CardHeader>
          <CardContent className="space-y-3">
            {schema.fields.map((f) => {
              const current = values[f.key] ?? f.defaultValue;
              const isCustom = current !== f.defaultValue;
              return (
                <div
                  key={f.key}
                  className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Label htmlFor={`field-${f.key}`} className="text-sm font-medium">
                        {f.label}
                      </Label>
                      {isCustom && <Badge variant="secondary" className="text-[10px]">modified</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground">{f.description}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {f.type === "toggle" ? (
                      <Switch
                        id={`field-${f.key}`}
                        checked={current === "true"}
                        onCheckedChange={(v) => setValues((prev) => ({ ...prev, [f.key]: v ? "true" : "false" }))}
                      />
                    ) : f.type === "select" ? (
                      <Select
                        value={current}
                        onValueChange={(v) => setValues((prev) => ({ ...prev, [f.key]: v }))}
                      >
                        <SelectTrigger id={`field-${f.key}`} className="h-8 w-48 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {f.options?.map((opt) => (
                            <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <Input
                          id={`field-${f.key}`}
                          type={f.type === "number" ? "number" : "text"}
                          value={current}
                          onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                          className="h-8 w-36 text-xs font-mono"
                        />
                        {f.unit && <span className="text-xs text-muted-foreground">{f.unit}</span>}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}

export const ModuleSettingsTradingPage = () => <ModuleSettingsSectionPage sectionId="settings-trading" />;
export const ModuleSettingsChallengesPage = () => <ModuleSettingsSectionPage sectionId="settings-challenges" />;
export const ModuleSettingsRiskPage = () => <ModuleSettingsSectionPage sectionId="settings-risk" />;
export const ModuleSettingsAccountingPage = () => <ModuleSettingsSectionPage sectionId="settings-accounting" />;
export const ModuleSettingsAffiliatesPage = () => <ModuleSettingsSectionPage sectionId="settings-affiliates" />;
export const ModuleSettingsAiPage = () => <ModuleSettingsSectionPage sectionId="settings-ai" />;
export const ModuleSettingsAnalyticsPage = () => <ModuleSettingsSectionPage sectionId="settings-analytics" />;
export const ModuleSettingsCrmPage = () => <ModuleSettingsSectionPage sectionId="settings-crm" />;
export const ModuleSettingsMarketingPage = () => <ModuleSettingsSectionPage sectionId="settings-marketing" />;
export const ModuleSettingsSupportPage = () => <ModuleSettingsSectionPage sectionId="settings-support" />;
export const ModuleSettingsEconomicsPage = () => <ModuleSettingsSectionPage sectionId="economics-settings" />;
