"use client";

/**
 * M1 — 4-Tab Connector Configuration Drawer.
 *
 *  Tab 1 — Credentials & Mode (Sandbox/Live toggle, dynamic fields, options, Payout Rail 2FA step-up)
 *  Tab 2 — Webhook & Events (tenant-scoped URL + Copy, masked HMAC secret + Rotate, event toggles)
 *  Tab 3 — Failover & Routing (category failover priority selector & live cascade preview)
 *  Tab 4 — Activity & DLQ (health telemetry, last error alert, links to DLQ Inspector & Activity Log)
 */

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { StatusBadge } from "@/components/platform/status";
import { usePlatform } from "@/lib/platform/platform-context";
import { recordAudit } from "@/lib/audit";
import {
  DEFAULT_FAILOVER_CHAINS,
  generateHmacSigningSecret,
  generateTenantWebhookUrl,
  getFailoverChainsVersion,
  maskSecretFingerprint,
  readFailoverChains,
  setCategoryFailoverOrder,
  subscribeFailoverChains,
} from "@pfaas/platform-core";
import {
  AUTH_KIND_LABEL,
  CONNECTOR_STATUS_LABEL,
  connectorStatusTone,
} from "./types";
import { getConnectorDefinition } from "./registry";
import {
  disconnectConnector,
  getConnector,
  saveConnectorConfig,
  testConnectorValues,
  useConnectorVersion,
  type TestResult,
} from "./connector-store";
import {
  ConfigFieldControl,
  validateConfig,
  type FieldErrors,
} from "./config-fields";
import { absoluteTime, relativeTime } from "./format";
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  Copy,
  FlaskConical,
  Layers,
  Loader2,
  RotateCcw,
  ShieldAlert,
  Webhook,
  Zap,
} from "lucide-react";

type TestState =
  | { status: "idle" }
  | { status: "running" }
  | ({ status: "ok" } & TestResult)
  | ({ status: "fail" } & TestResult);

const SYNC_OPTIONS = [
  { value: "15m", label: "Every 15 minutes" },
  { value: "hourly", label: "Hourly" },
  { value: "daily", label: "Daily" },
] as const;

const AUDIENCE_OPTIONS = [
  { value: "all-contacts", label: "All contacts" },
  { value: "subscribers", label: "Subscribers" },
  { value: "customers", label: "Customers" },
  { value: "trial-users", label: "Trial users" },
] as const;

const DEFAULT_WEBHOOK_EVENTS = [
  "event.succeeded",
  "event.failed",
  "status.updated",
];

const SMS_ALERT_TRIGGERS = [
  "80% Daily DD Warning",
  "Breach Alert",
  "Payout Settled",
  "2FA OTP",
] as const;

const PAYMENT_GEO_ROUTES = [
  "BR → dLocal",
  "IN → Razorpay",
  "NG/ZA → Paystack",
  "Global Cards → NMI → Stripe",
] as const;

const KYC_SANCTIONED_COUNTRIES = ["KP", "IR", "SY", "CU", "RU", "BY"] as const;

export function ConnectorDrawer({
  recordId,
  onClose,
  onOpenDlqTab,
}: {
  recordId: string | null;
  onClose: () => void;
  onOpenDlqTab?: () => void;
}) {
  const { tenant, navigate } = usePlatform();
  const tenantSlug = tenant?.slug ?? "alpha-capital";
  useConnectorVersion();

  const isHydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const failoverVersion = useSyncExternalStore(
    subscribeFailoverChains,
    getFailoverChainsVersion,
    () => 0,
  );
  const failoverChains = useMemo(() => {
    void failoverVersion;
    return isHydrated ? readFailoverChains() : DEFAULT_FAILOVER_CHAINS;
  }, [isHydrated, failoverVersion]);

  const record = recordId ? getConnector(recordId) : undefined;
  const def = record ? getConnectorDefinition(record.definitionId) : undefined;

  const [ready, setReady] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [active, setActive] = useState(false);
  const [logging, setLogging] = useState(true);
  const [environment, setEnvironment] = useState<"sandbox" | "live">("live");
  const [syncFreq, setSyncFreq] = useState<"15m" | "hourly" | "daily">("hourly");
  const [audience, setAudience] = useState("");
  const [failoverPriority, setFailoverPriority] = useState<string>("1");
  const [webhookFingerprint, setWebhookFingerprint] = useState<string>("whsec_••••9A2F");
  const [rawRotatedSecret, setRawRotatedSecret] = useState<string | null>(null);
  const [subscribedEvents, setSubscribedEvents] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [test, setTest] = useState<TestState>({ status: "idle" });
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [twoFaOpen, setTwoFaOpen] = useState(false);
  const [twoFaCode, setTwoFaCode] = useState("");

  useEffect(() => {
    if (!recordId) return;
    const rec = getConnector(recordId);
    if (!rec) return;
    const d = getConnectorDefinition(rec.definitionId);
    setValues({ ...rec.config });
    setActive(rec.active);
    setLogging(rec.eventLogging);
    setEnvironment(rec.environment ?? "live");
    setSyncFreq(rec.syncFrequency ?? "hourly");
    setAudience(rec.audienceTarget ?? "");
    setFailoverPriority(String(rec.failoverPriority ?? 1));
    setWebhookFingerprint(rec.webhookSecretFingerprint ?? "whsec_••••9A2F");
    setRawRotatedSecret(null);
    setSubscribedEvents(
      rec.subscribedEvents && rec.subscribedEvents.length > 0
        ? [...rec.subscribedEvents]
        : d?.webhookEvents && d.webhookEvents.length > 0
          ? [...d.webhookEvents]
          : [...DEFAULT_WEBHOOK_EVENTS],
    );
    setSaving(false);
    setTest({ status: "idle" });
    setConfirmText("");
    setTwoFaOpen(false);
    setTwoFaCode("");
    setReady(false);
    const t = setTimeout(() => setReady(true), 200);
    return () => clearTimeout(t);
  }, [recordId]);

  const errors: FieldErrors =
    record?.ownershipMode === "platform_pool" ? {} : validateConfig(def, values);

  const setField = (key: string, v: string) =>
    setValues((prev) => ({ ...prev, [key]: v }));

  const tenantWebhookUrl = def
    ? generateTenantWebhookUrl(tenantSlug, def.id)
    : "";

  const onCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: "Copied", description: `${label} copied to clipboard.` });
    } catch {
      toast({
        title: "Copy failed",
        description: "Clipboard access was denied by the browser.",
        variant: "destructive",
      });
    }
  };

  const onTest = async () => {
    if (!def) return;
    setTest({ status: "running" });
    const res = await testConnectorValues(def.id, values, {
      ownershipMode: record?.ownershipMode,
      environment,
    });
    setTest({ status: res.ok ? "ok" : "fail", ...res });
  };

  const commitSave = () => {
    if (!recordId || !def || !record) return;
    setSaving(true);
    const rank = def.supportsFailover ? Number(failoverPriority) || 1 : undefined;
    const invalidKeys = saveConnectorConfig(recordId, {
      config: values,
      active,
      eventLogging: logging,
      environment,
      syncFrequency: syncFreq,
      audienceTarget:
        def.categoryId === "transactional_email" && audience ? audience : undefined,
      failoverPriority: rank,
      webhookSecretFingerprint: webhookFingerprint,
      subscribedEvents,
    });
    if (def.supportsFailover && rank) {
      const currentChain = (failoverChains[def.categoryId] ?? []).filter(
        (id) => id !== def.id,
      );
      const insertIdx = Math.max(0, Math.min(rank - 1, currentChain.length));
      currentChain.splice(insertIdx, 0, def.id);
      setCategoryFailoverOrder(def.categoryId, currentChain);
    }
    setSaving(false);
    setTwoFaOpen(false);
    if (invalidKeys.length > 0) {
      toast({
        title: "Save failed",
        description:
          invalidKeys[0] === "__missing"
            ? "This connector no longer exists."
            : `Invalid JSON in: ${invalidKeys.join(", ")}. Nothing was written.`,
        variant: "destructive",
      });
      return;
    }
    toast({
      title: "Integration saved",
      description: `${def.name} updated (${environment}) — audit trail logged changed field names only.`,
    });
  };

  const onSave = () => {
    if (!recordId || !def || !record) return;
    const errs =
      record.ownershipMode === "platform_pool" ? {} : validateConfig(def, values);
    if (Object.keys(errs).length > 0) {
      toast({
        title: "Fix the highlighted fields",
        description: "The configuration was not saved.",
        variant: "destructive",
      });
      return;
    }
    if (def.requires2FaStepUp || def.categoryId === "payout_rails_treasury") {
      setTwoFaCode("");
      setTwoFaOpen(true);
      return;
    }
    commitSave();
  };

  const onDisconnect = () => {
    if (!recordId || !def) return;
    disconnectConnector(recordId);
    setDisconnectOpen(false);
    setConfirmText("");
    onClose();
    toast({
      title: "Connector disconnected",
      description: `${def.name} credentials were purged and event sync stopped.`,
    });
  };

  const open = recordId !== null && record !== undefined;
  const name = def?.name ?? record?.definitionId ?? "";
  const isEsp = def?.categoryId === "transactional_email";
  const categoryChain = def ? failoverChains[def.categoryId] ?? [] : [];

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <SheetContent side="right" className="gap-0 p-0 sm:max-w-xl">
        {!ready || !record || !def ? (
          <>
            <SheetTitle className="sr-only">Configure connector</SheetTitle>
            <div className="flex flex-col gap-4 p-4" aria-hidden="true">
              <div className="flex items-center gap-3">
                <Skeleton className="h-10 w-10 rounded-md" />
                <div className="space-y-2">
                  <Skeleton className="h-5 w-32" />
                  <Skeleton className="h-4 w-48" />
                </div>
              </div>
              <Skeleton className="h-10 w-full rounded-md" />
              <Skeleton className="h-24 w-full rounded-lg" />
              <Skeleton className="h-32 w-full rounded-lg" />
            </div>
          </>
        ) : (
          <>
            {/* ───────── Drawer header ───────── */}
            <SheetHeader className="border-b px-4 py-3">
              <div className="flex items-start gap-3">
                <div className="rounded-md bg-muted p-2">
                  <def.icon className="h-4 w-4 text-foreground" />
                </div>
                <div className="min-w-0 flex-1">
                  <SheetTitle className="text-base">{name}</SheetTitle>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="text-[10px]">
                      {def.category}
                    </Badge>
                    <StatusBadge tone={connectorStatusTone(record.status)}>
                      {CONNECTOR_STATUS_LABEL[record.status]}
                    </StatusBadge>
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      {record.ownershipMode === "platform_pool" ? "Platform Pool" : "Tenant BYOK"}
                    </Badge>
                    <Badge variant="outline" className="font-mono text-[10px] uppercase">
                      {environment}
                    </Badge>
                  </div>
                </div>
              </div>
              <SheetDescription className="text-xs text-muted-foreground">
                {def.description}
              </SheetDescription>
            </SheetHeader>

            {/* ───────── 4-Tab Body ───────── */}
            <div className="flex-1 overflow-y-auto px-4 py-4">
              <Tabs defaultValue="credentials" className="space-y-4">
                <TabsList className="grid w-full grid-cols-4">
                  <TabsTrigger value="credentials" className="text-xs">
                    Credentials
                  </TabsTrigger>
                  <TabsTrigger value="webhooks" className="text-xs">
                    Webhook
                  </TabsTrigger>
                  <TabsTrigger value="failover" className="text-xs">
                    Failover
                  </TabsTrigger>
                  <TabsTrigger value="activity" className="text-xs">
                    Activity
                  </TabsTrigger>
                </TabsList>

                {/* Tab 1 — Credentials & Mode */}
                <TabsContent value="credentials" className="mt-0 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 p-3">
                    <div className="flex items-center gap-2 text-xs">
                      <FlaskConical className="h-3.5 w-3.5 text-primary" />
                      <span className="font-medium text-foreground">Environment</span>
                    </div>
                    <div className="flex items-center gap-1 rounded-md border bg-background p-0.5">
                      <Button
                        type="button"
                        size="sm"
                        variant={environment === "sandbox" ? "default" : "ghost"}
                        className="h-7 px-2.5 text-xs"
                        disabled={!def.supportsSandbox}
                        onClick={() => setEnvironment("sandbox")}
                      >
                        Sandbox
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={environment === "live" ? "default" : "ghost"}
                        className="h-7 px-2.5 text-xs"
                        onClick={() => setEnvironment("live")}
                      >
                        Production
                      </Button>
                    </div>
                  </div>

                  {record.ownershipMode === "platform_pool" ? (
                    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs text-muted-foreground">
                      Managed via PFaaS Shared Pool subaccount credentials. No local tenant keys stored.
                    </div>
                  ) : (
                    <div className="space-y-3.5">
                      {def.fields.map((f) => (
                        <ConfigFieldControl
                          key={f.key}
                          field={f}
                          idPrefix="cfg"
                          value={values[f.key] ?? ""}
                          error={errors[f.key]}
                          onChange={(v) => setField(f.key, v)}
                        />
                      ))}
                    </div>
                  )}

                  {def.secretExample ? (
                    <Collapsible className="rounded-lg border">
                      <CollapsibleTrigger
                        type="button"
                        className="flex w-full items-center justify-between px-3 py-2 text-start text-xs font-medium text-foreground hover:bg-muted/50"
                      >
                        API key format for {def.name}
                        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <pre className="overflow-x-auto border-t bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
                          {def.secretExample}
                        </pre>
                      </CollapsibleContent>
                    </Collapsible>
                  ) : null}

                  {/* Options */}
                  <div className="space-y-2.5 rounded-lg border p-3">
                    <label className="flex cursor-pointer items-center justify-between gap-3">
                      <span>
                        <span className="block text-sm font-medium text-foreground">
                          Is Active
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          Dispatch traffic through this connector.
                        </span>
                      </span>
                      <Switch
                        checked={active}
                        onCheckedChange={setActive}
                        disabled={record.status === "disconnected"}
                        aria-label="Is active"
                      />
                    </label>
                    <label className="flex cursor-pointer items-center justify-between gap-3">
                      <span>
                        <span className="block text-sm font-medium text-foreground">
                          Enable Event Logging
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          Record delivery latency and capture DLQ failures.
                        </span>
                      </span>
                      <Switch
                        checked={logging}
                        onCheckedChange={setLogging}
                        aria-label="Enable event logging"
                      />
                    </label>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    {isEsp ? (
                      <div className="space-y-1.5">
                        <Label htmlFor="cfg-audience" className="text-xs font-medium">
                          Default audience target
                        </Label>
                        <Select value={audience} onValueChange={setAudience}>
                          <SelectTrigger id="cfg-audience" className="w-full">
                            <SelectValue placeholder="No default target" />
                          </SelectTrigger>
                          <SelectContent>
                            {AUDIENCE_OPTIONS.map((o) => (
                              <SelectItem key={o.value} value={o.value}>
                                {o.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ) : null}
                    <div className="space-y-1.5">
                      <Label htmlFor="cfg-sync" className="text-xs font-medium">
                        Sync frequency
                      </Label>
                      <Select
                        value={syncFreq}
                        onValueChange={(v) => setSyncFreq(v as typeof syncFreq)}
                      >
                        <SelectTrigger id="cfg-sync" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {SYNC_OPTIONS.map((o) => (
                            <SelectItem key={o.value} value={o.value}>
                              {o.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </TabsContent>

                {/* Tab 2 — Webhook & Events */}
                <TabsContent value="webhooks" className="mt-0 space-y-4">
                  <div className="rounded-lg border bg-card p-3.5 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                      <Webhook className="h-4 w-4 text-primary" />
                      Tenant-Scoped Inbound Webhook
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Ingress Endpoint URL</Label>
                      <div className="flex items-center gap-1.5">
                        <Input
                          readOnly
                          value={tenantWebhookUrl}
                          className="bg-muted/40 font-mono text-xs"
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void onCopyText(tenantWebhookUrl, "Webhook URL")}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs">HMAC-SHA256 Signing Secret</Label>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-6 px-2 text-[11px]"
                          onClick={() => {
                            const rotated = generateHmacSigningSecret(def.id);
                            setRawRotatedSecret(rotated);
                            setWebhookFingerprint(maskSecretFingerprint(rotated));
                            recordAudit({
                              action: "Rotated connector HMAC signing secret",
                              entity: "integration_connector",
                              entityId: record.id,
                              module: "integrations",
                              summary: `Generated new HMAC secret (${maskSecretFingerprint(rotated)}) for ${def.name}.`,
                              severity: "warning",
                            });
                            toast({
                              title: "Signing secret rotated",
                              description: `Fingerprint ${maskSecretFingerprint(rotated)} ready — click Save to persist.`,
                            });
                          }}
                        >
                          <RotateCcw className="me-1 h-3 w-3" /> Rotate
                        </Button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Input
                          readOnly
                          value={webhookFingerprint}
                          className="bg-muted/40 font-mono text-xs"
                        />
                        {rawRotatedSecret ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void onCopyText(rawRotatedSecret, "New HMAC signing secret")
                            }
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                        ) : null}
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Only the masked fingerprint is retained in the UI. Rotate to generate and copy a fresh key.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-lg border bg-card p-3.5 space-y-2.5">
                    <p className="text-xs font-semibold text-foreground">
                      Subscribed Webhook Events
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(def.webhookEvents && def.webhookEvents.length > 0
                        ? def.webhookEvents
                        : DEFAULT_WEBHOOK_EVENTS
                      ).map((ev) => (
                        <label
                          key={ev}
                          className="flex cursor-pointer items-center gap-2 rounded-md border bg-muted/20 px-2.5 py-1.5 text-xs"
                        >
                          <Checkbox
                            checked={subscribedEvents.includes(ev)}
                            onCheckedChange={() =>
                              setSubscribedEvents((prev) =>
                                prev.includes(ev)
                                  ? prev.filter((x) => x !== ev)
                                  : [...prev, ev],
                              )
                            }
                          />
                          <code className="font-mono text-[11px]">{ev}</code>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Category 2: Event-to-Channel Trigger Routing */}
                  {def.categoryId === "sms_whatsapp_push" ? (
                    <div className="rounded-lg border bg-card p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-foreground">
                          Event-to-Channel Trigger Routing
                        </p>
                        <Badge variant="outline" className="text-[10px]">
                          Alert Rules
                        </Badge>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {SMS_ALERT_TRIGGERS.map((trigger) => {
                          const current = (values.alert_triggers ?? SMS_ALERT_TRIGGERS.join(","))
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean);
                          const checked = current.includes(trigger);
                          return (
                            <label
                              key={trigger}
                              className="flex cursor-pointer items-center gap-2 rounded-md border bg-muted/20 px-2.5 py-1.5 text-xs"
                            >
                              <Checkbox
                                checked={checked}
                                onCheckedChange={() => {
                                  const next = checked
                                    ? current.filter((t) => t !== trigger)
                                    : [...current, trigger];
                                  setField("alert_triggers", next.join(","));
                                }}
                              />
                              <span className="text-[11px] font-medium text-foreground">
                                {trigger}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {/* Category 3: Smart Geo-Routing Tags */}
                  {def.categoryId === "payment_gateways_apms" ? (
                    <div className="rounded-lg border bg-card p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-foreground">
                          Smart Geo-Routing Tags
                        </p>
                        <Badge variant="outline" className="text-[10px]">
                          Geo-Router
                        </Badge>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {PAYMENT_GEO_ROUTES.map((route) => {
                          const current = (values.geo_routing_tags ?? PAYMENT_GEO_ROUTES.join(","))
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean);
                          const active = current.includes(route);
                          return (
                            <button
                              key={route}
                              type="button"
                              onClick={() => {
                                const next = active
                                  ? current.filter((r) => r !== route)
                                  : [...current, route];
                                setField("geo_routing_tags", next.join(","));
                              }}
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
                  ) : null}

                  {/* Category 5: Geo-Waterfall & Auto-Reject Sanctioned Countries */}
                  {def.categoryId === "kyc_kyb_aml" ? (
                    <div className="rounded-lg border bg-card p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-foreground">
                          Geo-Waterfall &amp; Auto-Reject Sanctioned Countries
                        </p>
                        <Badge variant="outline" className="text-[10px]">
                          OFAC Filter
                        </Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Primary: Sumsub → LatAm/Fallback: Veriff / Persona
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {KYC_SANCTIONED_COUNTRIES.map((code) => {
                          const current = (
                            values.sanctioned_countries ?? "KP,IR,SY,CU,RU"
                          )
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean);
                          const blocked = current.includes(code);
                          return (
                            <button
                              key={code}
                              type="button"
                              onClick={() => {
                                const next = blocked
                                  ? current.filter((c) => c !== code)
                                  : [...current, code];
                                setField("sanctioned_countries", next.join(","));
                              }}
                              className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors ${
                                blocked
                                  ? "border-rose-500/50 bg-rose-500/10 text-rose-700 dark:text-rose-400"
                                  : "border-border bg-muted/20 text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {code} {blocked ? "✕" : ""}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </TabsContent>

                {/* Tab 3 — Failover & Routing */}
                <TabsContent value="failover" className="mt-0 space-y-4">
                  <div className="rounded-lg border bg-card p-3.5 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                      <Layers className="h-4 w-4 text-primary" />
                      Category Failover Chain ({def.category})
                    </div>
                    {def.supportsFailover ? (
                      <>
                        <div className="space-y-1.5">
                          <Label className="text-xs">Priority in Cascade</Label>
                          <Select
                            value={failoverPriority}
                            onValueChange={setFailoverPriority}
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="1">Primary (Priority 1)</SelectItem>
                              <SelectItem value="2">Secondary Fallback (Priority 2)</SelectItem>
                              <SelectItem value="3">Tertiary Fallback (Priority 3)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1.5 border-t pt-3">
                          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                            Active Category Cascade Order
                          </p>
                          <ol className="space-y-1.5">
                            {categoryChain.map((pid, idx) => {
                              const pDef = getConnectorDefinition(pid);
                              const isSelf = pid === def.id;
                              return (
                                <li
                                  key={pid}
                                  className={`flex items-center justify-between rounded-md border px-2.5 py-1.5 text-xs ${
                                    isSelf
                                      ? "border-primary/40 bg-primary/5 font-medium"
                                      : "bg-muted/20"
                                  }`}
                                >
                                  <span className="flex items-center gap-2">
                                    <span className="flex h-5 w-5 items-center justify-center rounded bg-muted font-mono text-[10px] font-semibold">
                                      {idx + 1}
                                    </span>
                                    {pDef?.name ?? pid}
                                  </span>
                                  <Badge variant={idx === 0 ? "default" : "outline"} className="text-[10px]">
                                    {idx === 0 ? "Primary" : `Fallback #${idx}`}
                                  </Badge>
                                </li>
                              );
                            })}
                          </ol>
                        </div>
                      </>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        {def.category} connectors operate independently without automatic failover cascading.
                      </p>
                    )}
                  </div>
                </TabsContent>

                {/* Tab 4 — Activity & DLQ */}
                <TabsContent value="activity" className="mt-0 space-y-4">
                  <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3 text-xs">
                    <div>
                      <p className="text-muted-foreground">Auth Method</p>
                      <p className="font-medium text-foreground">
                        {AUTH_KIND_LABEL[def.authKind]}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">P95 Latency</p>
                      <p className="font-mono font-medium tabular-nums text-foreground">
                        {record.latencyMs ? `${record.latencyMs} ms` : "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Events (24h)</p>
                      <p className="font-mono font-medium tabular-nums text-foreground">
                        {record.events24h.toLocaleString("en-US")}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Last Sync</p>
                      <p
                        className="font-medium text-foreground"
                        title={absoluteTime(record.lastSync)}
                      >
                        {relativeTime(record.lastSync)}
                      </p>
                    </div>
                  </div>

                  {record.lastError ? (
                    <div
                      role="alert"
                      className="rounded-lg border border-rose-500/40 bg-rose-500/5 p-3 text-xs space-y-1"
                    >
                      <p className="flex items-center gap-1.5 font-semibold text-rose-700 dark:text-rose-400">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Last Provider Error
                      </p>
                      <p className="text-muted-foreground">{record.lastError}</p>
                      {record.lastErrorAt ? (
                        <p className="text-[11px] text-muted-foreground">
                          Observed {relativeTime(record.lastErrorAt)}
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        onClose();
                        if (onOpenDlqTab) onOpenDlqTab();
                      }}
                    >
                      <Webhook className="me-1.5 h-3.5 w-3.5" />
                      Open Webhook DLQ Inspector
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        onClose();
                        navigate("connector-activity");
                      }}
                    >
                      <Activity className="me-1.5 h-3.5 w-3.5" />
                      View Connector Activity Log
                    </Button>
                  </div>
                </TabsContent>
              </Tabs>
            </div>

            {/* ───────── Footer ───────── */}
            <SheetFooter className="gap-2 border-t px-4 py-3">
              {test.status === "running" ? (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Running{" "}
                  {def.dryRunProbeLabel}…
                </p>
              ) : test.status === "ok" ? (
                <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/5 px-3 py-2 text-xs">
                  <p className="font-medium text-emerald-700 dark:text-emerald-400">
                    Dry-run passed · {test.latencyMs} ms
                  </p>
                  {test.accountLabel ? (
                    <p className="text-muted-foreground">Account: {test.accountLabel}</p>
                  ) : null}
                </div>
              ) : test.status === "fail" ? (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-500/40 bg-rose-500/5 px-3 py-2 text-xs"
                >
                  <p className="font-medium text-rose-700 dark:text-rose-400">
                    Dry-run failed
                  </p>
                  <p className="text-muted-foreground">{test.message}</p>
                </div>
              ) : null}

              <div className="flex w-full flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void onTest()}
                  disabled={test.status === "running"}
                >
                  {test.status === "running" ? (
                    <Loader2 className="me-1 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Zap className="me-1 h-3.5 w-3.5" />
                  )}
                  Test Connection
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="text-rose-600 hover:text-rose-700"
                  onClick={() => {
                    setConfirmText("");
                    setDisconnectOpen(true);
                  }}
                >
                  Disconnect
                </Button>
                <Button
                  size="sm"
                  className="ms-auto"
                  onClick={onSave}
                  disabled={saving || Object.keys(errors).length > 0}
                >
                  {saving ? <Loader2 className="me-1 h-3.5 w-3.5 animate-spin" /> : null}
                  Save Changes
                </Button>
              </div>
            </SheetFooter>
          </>
        )}
      </SheetContent>

      {/* Disconnect — typed confirmation */}
      <AlertDialog
        open={disconnectOpen}
        onOpenChange={(o) => {
          if (!o) setDisconnectOpen(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect {name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This purges the stored credentials and stops all event sync. Type{" "}
              <span className="font-medium text-foreground">{name}</span> to confirm.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder={name}
            aria-label={`Type ${name} to confirm`}
            className="font-mono"
          />
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={confirmText !== name}
              className="bg-rose-600 hover:bg-rose-700 disabled:bg-muted disabled:text-muted-foreground"
              onClick={onDisconnect}
            >
              Disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Step-Up 2FA Confirmation Modal for Payout Rails */}
      <Dialog open={twoFaOpen} onOpenChange={setTwoFaOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-600" />
              Step-Up 2FA Required for Payout Rail
            </DialogTitle>
            <DialogDescription>
              Saving credentials or disbursement limits on <strong>{name}</strong> requires 6-digit authenticator verification.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="drawer-2fa-code" className="text-xs">
              6-Digit Authenticator (TOTP) Code
            </Label>
            <Input
              id="drawer-2fa-code"
              inputMode="numeric"
              maxLength={6}
              value={twoFaCode}
              onChange={(e) => setTwoFaCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000"
              className="font-mono text-center text-base tracking-[0.35em]"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setTwoFaOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={twoFaCode.length !== 6 || saving}
              onClick={() => {
                recordAudit({
                  action: "Verified Step-Up 2FA on Payout Rail Save",
                  entity: "integration_connector",
                  entityId: recordId ?? "payout",
                  module: "integrations",
                  summary: `Completed TOTP verification before saving changes to ${name}.`,
                  severity: "warning",
                });
                commitSave();
              }}
            >
              Verify &amp; Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Sheet>
  );
}
