"use client";

/**
 * Domain 6 — Contract E-Sign (DocuSign / PandaDoc / Dropbox Sign) & Tax Filing (Track1099).
 *
 * Syncs live with Trader Portal `/funded-agreement` via `@pfaas/platform-core`.
 */

import { useMemo, useState, useSyncExternalStore } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/platform/status";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  DEFAULT_ESIGN_TAX_STATE,
  readEsignTaxState,
  subscribeEsignTax,
  getEsignTaxVersion,
  updateEsignTaxConfig,
  mutateEsignEnvelope,
  type EsignEnvelopeRecord,
  type EsignProviderId,
  type OwnershipMode,
} from "@pfaas/platform-core";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Download,
  FileSignature,
  Plug,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

const PROVIDER_LABELS: Record<EsignProviderId, string> = {
  docusign: "DocuSign",
  pandadoc: "PandaDoc",
  dropbox_sign: "Dropbox Sign",
};

const envelopeTone = (s: EsignEnvelopeRecord["status"]) =>
  s === "completed" ? "success" : s === "viewed" ? "info" : s === "sent" ? "warning" : "danger";

const tinTone = (s: EsignEnvelopeRecord["tinMatchStatus"]) =>
  s === "verified" ? "success" : s === "expiring_soon" ? "warning" : "muted";

export function EsignTaxIntegrationsPage() {
  const { navigate } = usePlatform();
  const isHydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const esignVersion = useSyncExternalStore(
    subscribeEsignTax,
    getEsignTaxVersion,
    () => 0,
  );
  const state = useMemo(() => {
    void esignVersion;
    return isHydrated ? readEsignTaxState() : DEFAULT_ESIGN_TAX_STATE;
  }, [isHydrated, esignVersion]);

  const [templateDraft, setTemplateDraft] = useState(state.templateId);
  const [versionDraft, setVersionDraft] = useState(state.templateVersion);

  const completedCount = state.envelopes.filter((e) => e.status === "completed").length;
  const expiringW8Count = state.envelopes.filter((e) => e.tinMatchStatus === "expiring_soon").length;
  const reportable1099 = state.envelopes.filter(
    (e) => e.taxFormType === "W-9" && e.ytdPaidUsd >= 600,
  );

  const handleSaveProviderConfig = () => {
    updateEsignTaxConfig({
      templateId: templateDraft.trim() || state.templateId,
      templateVersion: versionDraft.trim() || state.templateVersion,
    });
    recordAudit({
      action: "esign.config.updated",
      entity: "esign-connector",
      entityId: state.provider,
      summary: `Updated ${PROVIDER_LABELS[state.provider]} template to ${templateDraft} (${versionDraft}).`,
      module: "settings",
    });
    toast({
      title: "E-Sign Template Saved",
      description: `Trader Portal /funded-agreement now binds to ${PROVIDER_LABELS[state.provider]} (${templateDraft}).`,
    });
  };

  const handleSwitchProvider = (provider: EsignProviderId) => {
    const defaultTpl =
      provider === "docusign"
        ? "TMPL-DOCUSIGN-FTA-2026"
        : provider === "pandadoc"
          ? "TMPL-PANDADOC-FTA-2026"
          : "TMPL-DROPBOX-FTA-2026";
    setTemplateDraft(defaultTpl);
    updateEsignTaxConfig({ provider, templateId: defaultTpl });
    recordAudit({
      action: "esign.provider.switched",
      entity: "esign-connector",
      entityId: provider,
      summary: `Switched active E-Sign connector to ${PROVIDER_LABELS[provider]} (${defaultTpl}).`,
      module: "settings",
    });
    toast({
      title: `Switched to ${PROVIDER_LABELS[provider]}`,
      description: `Active template updated to ${defaultTpl} and synced live to Trader Portal.`,
    });
  };

  const handleSwitchMode = (mode: OwnershipMode) => {
    updateEsignTaxConfig({ mode });
    toast({
      title: mode === "platform_pool" ? "Platform Shared Pool Active" : "Tenant BYOK Mode Active",
      description:
        mode === "platform_pool"
          ? "Envelopes billed via PFaaS wholesale pool ($1.75 / envelope)."
          : "Using your firm's direct OAuth2 E-Sign enterprise account.",
    });
  };

  const handleEnvelopeAction = (
    env: EsignEnvelopeRecord,
    action: "void_and_resend" | "mark_completed" | "verify_tin",
  ) => {
    mutateEsignEnvelope(env.id, action);
    recordAudit({
      action: `esign.envelope.${action}`,
      entity: "esign-envelope",
      entityId: env.id,
      summary: `Executed ${action.replace(/_/g, " ")} on ${env.id} for ${env.traderName} (${env.accountId}).`,
      module: "settings",
    });
    const desc: Record<typeof action, string> = {
      void_and_resend: `Voided stale envelope and dispatched fresh ${PROVIDER_LABELS[state.provider]} link to ${env.traderEmail}.`,
      mark_completed: `Marked ${env.id} completed and released funded trading credentials.`,
      verify_tin: `Track1099 IRS TIN-Match passed for ${env.traderName} (${env.taxFormType}).`,
    };
    toast({ title: "Envelope & Tax State Updated", description: desc[action] });
  };

  const handleExport1099Csv = () => {
    exportToCsv(
      state.envelopes,
      [
        { key: "id", label: "Envelope ID" },
        { key: "traderName", label: "Legal Name" },
        { key: "traderEmail", label: "Email" },
        { key: "accountId", label: "Account ID" },
        { key: "taxFormType", label: "Tax Form" },
        { key: "tinMatchStatus", label: "IRS TIN Match" },
        { key: "ytdPaidUsd", label: "YTD Disbursed USD" },
        { key: "status", label: "Contract Status" },
      ],
      "pfaas-track1099-nec-annual-filing.csv",
    );
    recordAudit({
      action: "tax.1099_nec.exported",
      entity: "track1099",
      entityId: "2026-batch",
      summary: `Exported ${state.envelopes.length} contractor tax rows for Track1099 1099-NEC filing.`,
      module: "settings",
    });
    toast({
      title: "1099-NEC Tax Filing CSV Exported",
      description: `Downloaded ${state.envelopes.length} contractor records (${reportable1099.length} US W-9 ≥ $600 reportable).`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Contract E-Sign & Tax Filing (DocuSign · Track1099)"
        description="Configure DocuSign, PandaDoc, or Dropbox Sign funded trader agreements, merge-field mapping, envelope lifecycle, and IRS W-9 / W-8BEN / 1099-NEC tax compliance."
        icon={FileSignature}
        actions={
          <Button size="sm" variant="outline" onClick={handleExport1099Csv} className="gap-1.5">
            <Download className="h-4 w-4" />
            Export 1099-NEC Filing CSV
          </Button>
        }
      />
      <PageContent className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/25 bg-primary/5 px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-foreground">
            <Plug className="h-4 w-4 text-primary shrink-0" />
            <span>
              <strong>Synced with BYOK Integrations Hub:</strong> Connect additional E-Sign &amp; Tax vendors (Adobe Sign, Avalara, TaxJar, Stripe Tax) and manage failover chains in one place.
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

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Active E-Sign Provider"
            value={PROVIDER_LABELS[state.provider]}
            deltaLabel={state.mode === "platform_pool" ? "Platform Shared Pool" : "Tenant BYOK"}
            icon={FileSignature}
            tone="positive"
          />
          <MetricCard
            label="Completed Envelopes"
            value={`${completedCount} / ${state.envelopes.length}`}
            deltaLabel="Unlocks funded credentials"
            icon={CheckCircle2}
            tone="positive"
          />
          <MetricCard
            label="W-8BEN Expiring (3-Yr)"
            value={expiringW8Count}
            deltaLabel="Auto-renewal notice"
            icon={AlertTriangle}
            tone={expiringW8Count > 0 ? "warning" : "positive"}
          />
          <MetricCard
            label="1099-NEC Reportable"
            value={reportable1099.length}
            deltaLabel="US W-9 ≥ $600 YTD"
            icon={ShieldCheck}
          />
        </div>

        {/* Provider Setup & Merge-Token Mapper */}
        <div className="grid gap-4 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4 text-primary" />
                <span>E-Sign Connector &amp; Template Binding</span>
              </CardTitle>
              <CardDescription>
                Changes sync immediately to the Trader Portal `/funded-agreement` embedded signing experience.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label className="text-xs">E-Sign Vendor</Label>
                  <Select
                    value={state.provider}
                    onValueChange={(v) => handleSwitchProvider(v as EsignProviderId)}
                  >
                    <SelectTrigger className="mt-1 h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="docusign">DocuSign (OAuth2 / Embedded)</SelectItem>
                      <SelectItem value="pandadoc">PandaDoc (Template API)</SelectItem>
                      <SelectItem value="dropbox_sign">Dropbox Sign (HelloSign)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">Ownership Model</Label>
                  <div className="mt-1 grid grid-cols-2 gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant={state.mode === "platform_pool" ? "default" : "outline"}
                      className="h-9 text-xs"
                      onClick={() => handleSwitchMode("platform_pool")}
                    >
                      Platform Pool
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={state.mode === "tenant_byok" ? "default" : "outline"}
                      className="h-9 text-xs"
                      onClick={() => handleSwitchMode("tenant_byok")}
                    >
                      Tenant BYOK
                    </Button>
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="esign-tpl-id" className="text-xs">
                    Master Contract Template ID
                  </Label>
                  <Input
                    id="esign-tpl-id"
                    value={templateDraft}
                    onChange={(e) => setTemplateDraft(e.target.value)}
                    className="mt-1 font-mono text-xs"
                  />
                </div>
                <div>
                  <Label htmlFor="esign-tpl-ver" className="text-xs">
                    Contract Version Tag
                  </Label>
                  <Input
                    id="esign-tpl-ver"
                    value={versionDraft}
                    onChange={(e) => setVersionDraft(e.target.value)}
                    className="mt-1 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-muted/20 p-3">
                <div className="flex items-center gap-3">
                  <Switch
                    checked={state.embeddedSigningEnabled}
                    onCheckedChange={(v) => updateEsignTaxConfig({ embeddedSigningEnabled: v })}
                    aria-label="Enable embedded signing inside Trader Portal"
                  />
                  <div>
                    <p className="font-medium">Embedded In-Portal Signing (`/funded-agreement`)</p>
                    <p className="text-[11px] text-muted-foreground">
                      Release funded MT5/TradeLocker credentials immediately upon `envelope.completed` webhook.
                    </p>
                  </div>
                </div>
                <Button size="sm" onClick={handleSaveProviderConfig}>
                  Save Template Binding
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Template Merge-Field Mapper</CardTitle>
              <CardDescription>
                Pre-filled from verified Sumsub KYC and Challenge rules before trader signature.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {Object.entries(state.mergeFields).map(([token, source]) => (
                <div
                  key={token}
                  className="flex items-center justify-between rounded-md border bg-muted/20 px-3 py-2"
                >
                  <code className="font-mono font-semibold text-primary">{token}</code>
                  <span className="font-mono text-[11px] text-muted-foreground">← {source}</span>
                </div>
              ))}
              <div className="flex items-center justify-between rounded-md border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 pt-2">
                <div>
                  <p className="font-semibold text-emerald-800 dark:text-emerald-300">
                    Track1099 / TaxBit Auto-Sync
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Real-time IRS TIN-Match + W-8BEN 3-year expiry monitor
                  </p>
                </div>
                <Switch
                  checked={state.track1099Connected}
                  onCheckedChange={(v) => {
                    updateEsignTaxConfig({ track1099Connected: v });
                    toast({ title: v ? "Track1099 Connected" : "Track1099 Paused" });
                  }}
                />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Envelope Lifecycle & IRS Tax Compliance Table */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Envelope Lifecycle &amp; IRS W-9 / W-8BEN Compliance Tracker
            </CardTitle>
            <CardDescription>
              Track `sent → viewed → completed → voided` funded agreements and verify IRS TIN-Match before releasing Riseworks payouts.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-y bg-muted/40 text-start text-[11px] uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-2.5">Envelope &amp; Account</th>
                    <th className="px-4 py-2.5">Trader</th>
                    <th className="px-4 py-2.5">Provider / Template</th>
                    <th className="px-4 py-2.5">Envelope Status</th>
                    <th className="px-4 py-2.5">Tax Form &amp; TIN-Match</th>
                    <th className="px-4 py-2.5">YTD Disbursed</th>
                    <th className="px-4 py-2.5 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {state.envelopes.map((env) => (
                    <tr key={env.id} className="hover:bg-muted/20 transition-colors">
                      <td className="px-4 py-2.5">
                        <p className="font-mono font-semibold">{env.id}</p>
                        <p className="font-mono text-[10px] text-muted-foreground">{env.accountId}</p>
                      </td>
                      <td className="px-4 py-2.5">
                        <p className="font-medium">{env.traderName}</p>
                        <p className="text-[11px] text-muted-foreground">{env.traderEmail}</p>
                      </td>
                      <td className="px-4 py-2.5">
                        <p className="font-medium">{PROVIDER_LABELS[env.provider]}</p>
                        <p className="font-mono text-[10px] text-muted-foreground">{env.templateId}</p>
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge tone={envelopeTone(env.status)}>{env.status}</StatusBadge>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {env.taxFormType}
                          </Badge>
                          <StatusBadge tone={tinTone(env.tinMatchStatus)}>
                            {env.tinMatchStatus.replace(/_/g, " ")}
                          </StatusBadge>
                        </div>
                        {env.w8ExpiryDate && (
                          <p className="mt-0.5 text-[10px] text-amber-700 dark:text-amber-400">
                            Expires {env.w8ExpiryDate}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-semibold">
                        ${env.ytdPaidUsd.toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 text-end">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 text-[11px]"
                            onClick={() => handleEnvelopeAction(env, "void_and_resend")}
                          >
                            <RefreshCw className="h-3 w-3" /> Void &amp; Re-send
                          </Button>
                          {env.status !== "completed" && (
                            <Button
                              size="sm"
                              variant="secondary"
                              className="h-7 text-[11px]"
                              onClick={() => handleEnvelopeAction(env, "mark_completed")}
                            >
                              Mark Signed
                            </Button>
                          )}
                          {env.tinMatchStatus !== "verified" && (
                            <Button
                              size="sm"
                              className="h-7 text-[11px]"
                              onClick={() => handleEnvelopeAction(env, "verify_tin")}
                            >
                              Run TIN-Match
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
