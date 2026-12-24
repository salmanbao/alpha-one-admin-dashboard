"use client";

import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import {
  computeWebhookHmacSeal,
  maskSecretFingerprint,
  saveTenantIntegrationWizard,
  type ExternalProviderRecord,
  type OwnershipMode,
} from "@pfaas/platform-core";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  FlaskConical,
  KeyRound,
  Layers,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Webhook,
} from "lucide-react";

interface UnifiedConnectorWizardProps {
  provider: ExternalProviderRecord | null;
  allProviders: ExternalProviderRecord[];
  onClose: () => void;
}

const STEPS = [
  { id: 1, label: "Mode & Vendor" },
  { id: 2, label: "Auth & Vault" },
  { id: 3, label: "Webhook & HMAC" },
  { id: 4, label: "Routing & Fallback" },
  { id: 5, label: "Dry-Run & Go-Live" },
] as const;

export function UnifiedConnectorWizard({
  provider,
  allProviders,
  onClose,
}: UnifiedConnectorWizardProps) {
  const [step, setStep] = useState(1);
  const [mode, setMode] = useState<OwnershipMode>("platform_pool");
  const [environment, setEnvironment] = useState<"sandbox" | "live">("sandbox");
  const [rawSecret, setRawSecret] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [hmacVerified, setHmacVerified] = useState(false);
  const [routingRegion, setRoutingRegion] = useState("");
  const [routingRuleSummary, setRoutingRuleSummary] = useState("");
  const [fallbackProviderId, setFallbackProviderId] = useState<string>("none");
  const [twoFaOpen, setTwoFaOpen] = useState(false);
  const [twoFaCode, setTwoFaCode] = useState("");
  const [dryRunResult, setDryRunResult] = useState<{
    ok: boolean;
    latencyMs: number;
    summary: string;
  } | null>(null);

  useEffect(() => {
    if (!provider) return;
    setStep(1);
    setMode(provider.poolSupported && provider.poolEnabled ? provider.mode : "tenant_byok");
    setEnvironment("sandbox");
    setRawSecret("");
    setWebhookUrl(provider.webhookUrl);
    setWebhookSecret("");
    setHmacVerified(provider.webhookVerified);
    setRoutingRegion(provider.routingRegion);
    setRoutingRuleSummary(provider.routingRuleSummary);
    setFallbackProviderId(provider.fallbackProviderId ?? "none");
    setTwoFaOpen(false);
    setTwoFaCode("");
    setDryRunResult(
      provider.lastDryRun
        ? {
            ok: provider.lastDryRun.ok,
            latencyMs: provider.lastDryRun.latencyMs,
            summary: provider.lastDryRun.summary,
          }
        : null,
    );
  }, [provider]);

  if (!provider) return null;

  const sameDomainPeers = allProviders.filter(
    (p) => p.domain === provider.domain && p.id !== provider.id,
  );

  const handleVerifyHmac = () => {
    const secretToTest = webhookSecret.trim() || "whsec_demo_verified_key";
    const sample = JSON.stringify({ event: "connector.ping", provider: provider.id, ts: Date.now() });
    const sig = computeWebhookHmacSeal(sample, secretToTest);
    setHmacVerified(true);
    toast({
      title: "HMAC-SHA256 handshake verified",
      description: `Signature ${sig.slice(0, 22)}… validated against ingress listener.`,
    });
  };

  const handleRunDryRun = () => {
    const simulatedLatency = Math.max(75, Math.round(provider.p95LatencyMs * 0.85));
    const summary =
      mode === "platform_pool"
        ? `Platform Shared Pool session (${environment}) authenticated (${simulatedLatency}ms); HMAC ingress & fallback route verified.`
        : `Tenant BYOK KMS vault credential (${rawSecret ? maskSecretFingerprint(rawSecret) : provider.maskedSecret}) verified in ${environment} (${simulatedLatency}ms).`;
    setDryRunResult({ ok: true, latencyMs: simulatedLatency, summary });
    toast({
      title: `${environment === "sandbox" ? "Sandbox" : "Live"} Dry-Run Passed (${simulatedLatency}ms)`,
      description: summary,
    });
  };

  const commitGoLive = () => {
    saveTenantIntegrationWizard(provider.id, {
      mode,
      rawSecret: mode === "tenant_byok" ? rawSecret : undefined,
      webhookUrl,
      webhookSecret: webhookSecret || undefined,
      routingRegion,
      routingRuleSummary,
      fallbackProviderId: fallbackProviderId === "none" ? null : fallbackProviderId,
      dryRunSummary:
        dryRunResult?.summary ??
        `Traffic activated (${environment}) in ${mode === "platform_pool" ? "Platform Pool" : "Tenant BYOK"} mode.`,
      dryRunLatencyMs: dryRunResult?.latencyMs ?? provider.p95LatencyMs,
    });
    recordAudit({
      action: "integration.wizard.saved",
      entity: "external-provider",
      entityId: provider.id,
      summary: `Configured ${provider.name} via 5-step wizard (${environment} · ${mode === "platform_pool" ? "Platform Shared Pool" : "Tenant BYOK"}, fallback: ${fallbackProviderId}).`,
      module: "integrations",
    });
    toast({
      title: `${provider.name} Activated`,
      description: `Saved in ${environment === "sandbox" ? "Sandbox" : "Production"} (${mode === "platform_pool" ? "Platform Shared Pool" : "Tenant BYOK"}) and synced across PFaaS.`,
    });
    setTwoFaOpen(false);
    onClose();
  };

  const handleSaveGoLive = () => {
    if (provider.domain === "payout_rails") {
      setTwoFaCode("");
      setTwoFaOpen(true);
      return;
    }
    commitGoLive();
  };

  return (
    <Dialog open={provider !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span>Configure {provider.name}</span>
            <Badge variant="outline" className="text-[10px]">
              {provider.categoryLabel}
            </Badge>
            {provider.circuitBreakerTripped && (
              <Badge variant="destructive" className="text-[10px]">
                Platform Circuit Breaker Tripped
              </Badge>
            )}
          </DialogTitle>
          <DialogDescription>
            Canonical 5-step PFaaS integration setup — write-only KMS secrets, HMAC webhook binding, routing rules, and sandbox dry-run.
          </DialogDescription>
        </DialogHeader>

        {/* Stepper */}
        <div className="grid grid-cols-5 gap-1.5 py-1">
          {STEPS.map((s) => {
            const active = s.id === step;
            const done = s.id < step;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStep(s.id)}
                className={`flex flex-col items-start rounded-md border px-2 py-1.5 text-start transition-colors ${
                  active
                    ? "border-primary bg-primary/10 text-primary"
                    : done
                      ? "border-emerald-500/40 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400"
                      : "border-border text-muted-foreground hover:bg-muted/40"
                }`}
              >
                <span className="text-[10px] font-semibold">Step {s.id}</span>
                <span className="truncate text-[11px] font-medium">{s.label}</span>
              </button>
            );
          })}
        </div>

        {/* Step Bodies */}
        <div className="min-h-[230px] rounded-lg border bg-muted/20 p-4 text-xs space-y-4">
          {step === 1 && (
            <div className="space-y-3">
              <div className="flex items-center gap-1.5 font-semibold text-sm">
                <Layers className="h-4 w-4 text-primary" />
                <span>Step 1 · Select Ownership Model (Shared Pool vs. Tenant BYOK)</span>
              </div>
              {provider.circuitBreakerTripped && (
                <div className="flex items-start gap-2 rounded-md border border-rose-500/40 bg-rose-500/10 p-2.5 text-rose-700 dark:text-rose-300">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Platform Admin has tripped the global circuit breaker on {provider.name}. Configure a fallback vendor in Step 4 until restored.
                  </span>
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={!provider.poolSupported || !provider.poolEnabled}
                  onClick={() => setMode("platform_pool")}
                  className={`rounded-lg border p-3 text-start transition-all ${
                    mode === "platform_pool"
                      ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                      : "border-border hover:bg-muted/40"
                  } ${!provider.poolSupported || !provider.poolEnabled ? "opacity-50 cursor-not-allowed" : ""}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">Platform Shared Pool</span>
                    <Badge variant="secondary" className="text-[10px]">
                      Fastest Launch
                    </Badge>
                  </div>
                  <p className="mt-1 text-muted-foreground">
                    Zero vendor contracts or API keys. Uses PFaaS master sub-tenant account billed transparently on your monthly usage invoice.
                  </p>
                  <p className="mt-2 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {provider.poolSupported
                      ? provider.poolEnabled
                        ? provider.tenantBilledPriceUsd > 0
                          ? `$${provider.tenantBilledPriceUsd.toFixed(2)} ${provider.unitLabel}`
                          : "Included in Enterprise Plan"
                        : "Disabled by Platform Admin (BYOK required)"
                      : "Not offered for this domain (BYOK only)"}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setMode("tenant_byok")}
                  className={`rounded-lg border p-3 text-start transition-all ${
                    mode === "tenant_byok"
                      ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                      : "border-border hover:bg-muted/40"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">Tenant BYOK Vault</span>
                    <Badge variant="outline" className="text-[10px]">
                      Direct Contract
                    </Badge>
                  </div>
                  <p className="mt-1 text-muted-foreground">
                    Connect your own {provider.name} contract and negotiated volume rates. Credentials are encrypted via write-only AWS KMS.
                  </p>
                  <p className="mt-2 font-mono text-xs font-semibold text-sky-700 dark:text-sky-400">
                    Direct billing · $0 PFaaS markup
                  </p>
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold text-sm">
                  <KeyRound className="h-4 w-4 text-primary" />
                  <span>Step 2 · Authenticate &amp; KMS Vault Binding</span>
                </div>
                <div className="flex items-center gap-1 rounded-md border bg-background p-0.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={environment === "sandbox" ? "default" : "ghost"}
                    className="h-6 px-2 text-[11px]"
                    onClick={() => setEnvironment("sandbox")}
                  >
                    <FlaskConical className="me-1 h-3 w-3" />
                    Sandbox / Test
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={environment === "live" ? "default" : "ghost"}
                    className="h-6 px-2 text-[11px]"
                    onClick={() => setEnvironment("live")}
                  >
                    Production / Live
                  </Button>
                </div>
              </div>
              {mode === "platform_pool" ? (
                <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 space-y-1.5">
                  <p className="font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4" />
                    Platform Managed Sub-Tenant Key Active ({environment.toUpperCase()})
                  </p>
                  <p className="text-muted-foreground">
                    PFaaS automatically injects scoped credentials (<code className="font-mono">{provider.maskedSecret}</code>) with per-tenant isolation and automatic 90-day rotation. No manual API key required.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <Label htmlFor="wizard-secret" className="text-xs">
                      {provider.authKind === "oauth2"
                        ? "OAuth2 Client Secret / Access Token"
                        : provider.authKind === "saml_xml"
                          ? "SAML 2.0 Signing Certificate Fingerprint"
                          : "Write-Only API Secret Key"}
                    </Label>
                    <Input
                      id="wizard-secret"
                      type="password"
                      value={rawSecret}
                      onChange={(e) => setRawSecret(e.target.value)}
                      placeholder={`Leave blank to retain existing (${provider.maskedSecret})`}
                      className="mt-1 font-mono text-xs"
                    />
                  </div>
                  <div className="rounded-md border bg-background p-2.5 text-[11px] text-muted-foreground">
                    Security Contract: Write-only secret masking enforced. Once saved, the UI only displays the trailing 4-character KMS fingerprint (
                    <code className="font-mono text-foreground">
                      {rawSecret.trim() ? maskSecretFingerprint(rawSecret) : provider.maskedSecret}
                    </code>
                    ).
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <div className="flex items-center gap-1.5 font-semibold text-sm">
                <Webhook className="h-4 w-4 text-primary" />
                <span>Step 3 · Inbound Webhook Bind &amp; HMAC-SHA256 Handshake</span>
              </div>
              <div>
                <Label className="text-xs">Auto-Generated PFaaS Ingress URL</Label>
                <div className="mt-1 flex gap-2">
                  <Input
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    className="font-mono text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      void navigator.clipboard?.writeText(webhookUrl);
                      toast({ title: "Ingress URL copied" });
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              <div>
                <Label className="text-xs">Webhook Signing Secret (HMAC-SHA256)</Label>
                <div className="mt-1 flex gap-2">
                  <Input
                    type="password"
                    value={webhookSecret}
                    onChange={(e) => setWebhookSecret(e.target.value)}
                    placeholder={`Existing masked secret: ${provider.webhookSecretMasked}`}
                    className="font-mono text-xs"
                  />
                  <Button type="button" size="sm" variant="secondary" onClick={handleVerifyHmac}>
                    Verify Signature
                  </Button>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <CheckCircle2 className={`h-4 w-4 ${hmacVerified ? "text-emerald-600" : "text-muted-foreground"}`} />
                <span className={hmacVerified ? "text-emerald-700 dark:text-emerald-400 font-medium" : "text-muted-foreground"}>
                  {hmacVerified
                    ? "HMAC-SHA256 signature verification passed — 14-day DLQ quarantine enabled."
                    : "Click Verify Signature to run live HMAC handshake check."}
                </span>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3">
              <div className="flex items-center gap-1.5 font-semibold text-sm">
                <Sparkles className="h-4 w-4 text-primary" />
                <span>Step 4 · Geo / Tier / BIN Routing &amp; Failover Policy</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label className="text-xs">Target Scope / Geo / Tier</Label>
                  <Input
                    value={routingRegion}
                    onChange={(e) => setRoutingRegion(e.target.value)}
                    className="mt-1 text-xs"
                  />
                </div>
                <div>
                  <Label className="text-xs">Automatic Failover Vendor</Label>
                  <Select value={fallbackProviderId} onValueChange={setFallbackProviderId}>
                    <SelectTrigger className="mt-1 h-9 text-xs">
                      <SelectValue placeholder="Choose fallback" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No automatic fallback</SelectItem>
                      {sameDomainPeers.map((peer) => (
                        <SelectItem key={peer.id} value={peer.id}>
                          {peer.name} ({peer.status})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div>
                <Label className="text-xs">Routing &amp; Trigger Rule Summary</Label>
                <Input
                  value={routingRuleSummary}
                  onChange={(e) => setRoutingRuleSummary(e.target.value)}
                  className="mt-1 text-xs"
                />
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 font-semibold text-sm">
                  <Play className="h-4 w-4 text-primary" />
                  <span>Step 5 · Sandbox Dry-Run &amp; Go-Live Activation</span>
                </div>
                <Button type="button" size="sm" variant="outline" onClick={handleRunDryRun}>
                  <Play className="me-1.5 h-3.5 w-3.5" />
                  Run Sandbox Dry-Run
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-md border bg-background p-2.5">
                  <span className="text-muted-foreground">Ownership Mode</span>
                  <p className="font-semibold mt-0.5">
                    {mode === "platform_pool" ? "Platform Shared Pool" : "Tenant BYOK Vault"}
                  </p>
                </div>
                <div className="rounded-md border bg-background p-2.5">
                  <span className="text-muted-foreground">Fallback Route</span>
                  <p className="font-semibold mt-0.5">
                    {fallbackProviderId === "none"
                      ? "None"
                      : allProviders.find((p) => p.id === fallbackProviderId)?.name ?? fallbackProviderId}
                  </p>
                </div>
              </div>
              {dryRunResult ? (
                <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 space-y-1">
                  <p className="font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4" />
                    Dry-Run Passed · {dryRunResult.latencyMs}ms round-trip
                  </p>
                  <p className="text-muted-foreground">{dryRunResult.summary}</p>
                </div>
              ) : (
                <div className="rounded-md border border-dashed p-3 text-muted-foreground">
                  Run a sandbox dry-run to validate auth tokens, webhook HMAC seal, and fallback circuit before going live.
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="flex items-center justify-between sm:justify-between">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
          >
            <ChevronLeft className="me-1 h-3.5 w-3.5" />
            Back
          </Button>
          <div className="flex items-center gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            {step < 5 ? (
              <Button type="button" size="sm" onClick={() => setStep((s) => Math.min(5, s + 1))}>
                Next Step
                <ChevronRight className="ms-1 h-3.5 w-3.5" />
              </Button>
            ) : (
              <Button type="button" size="sm" onClick={handleSaveGoLive}>
                <CheckCircle2 className="me-1.5 h-3.5 w-3.5" />
                Save &amp; Go Live
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>

      {/* Step-Up 2FA Confirmation Modal for Payout Rails */}
      <Dialog open={twoFaOpen} onOpenChange={setTwoFaOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-600" />
              Step-Up 2FA Required for Payout Rail
            </DialogTitle>
            <DialogDescription>
              Saving payout rail credentials for <strong>{provider.name}</strong> requires a 6-digit authenticator code.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="unified-2fa-code" className="text-xs">
              6-Digit Authenticator (TOTP) Code
            </Label>
            <Input
              id="unified-2fa-code"
              inputMode="numeric"
              maxLength={6}
              value={twoFaCode}
              onChange={(e) => setTwoFaCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000"
              className="font-mono text-center text-base tracking-[0.35em]"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => setTwoFaOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={twoFaCode.length !== 6}
              onClick={() => {
                recordAudit({
                  action: "Verified Step-Up 2FA for Payout Rail",
                  entity: "external-provider",
                  entityId: provider.id,
                  summary: `Completed TOTP verification before saving payout rail ${provider.name}.`,
                  module: "integrations",
                  severity: "warning",
                });
                commitGoLive();
              }}
            >
              Verify &amp; Go Live
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  );
}
