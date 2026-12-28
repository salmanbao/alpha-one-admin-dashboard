"use client";

/**
 * Standardized drawers for Scheduled Reports:
 *   1. ScheduleEditorDrawer (`size="lg"`) — Create/Edit drawer supporting all
 *      25 PFaaS report blueprints, tenant scoping, lookback windows, UTC/TZ
 *      cadence (+ 5-field custom cron), 5 delivery channels, PII masking,
 *      encryption, and retention policy with live inline validation.
 *   2. ScheduleInspectorDrawer (`size="lg"`) — Inspect schedule governance,
 *      delivery endpoints, schema + sample output preview, failure diagnostics
 *      with Retry, and run/delivery history.
 */

import { useEffect, useMemo, useState } from "react";
import {
  ALL_DELIVERY_CHANNELS,
  ALL_SCHEDULE_CATEGORIES,
  createSchedule,
  DELIVERY_CHANNEL_LABELS,
  FORMAT_OPTIONS,
  FREQUENCY_OPTIONS,
  getBlueprintById,
  LOOKBACK_LABELS,
  REPORT_BLUEPRINTS,
  RETENTION_OPTIONS,
  SCHEDULE_CATEGORY_META,
  TIMEZONE_OPTIONS,
  updateSchedule,
  validateScheduleInput,
  type DeliveryChannel,
  type LookbackWindow,
  type ReportFormat,
  type ReportSchedule,
  type ReportSourceViewId,
  type ScheduleCategory,
  type TenantScope,
} from "@/lib/platform/report-schedules-store";
import {
  DrawerCopyButton,
  DrawerReadOnlyNotice,
  DrawerSection,
} from "@/components/platform/drawer-parts";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  CalendarClock,
  Download,
  ExternalLink,
  Lock,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";

function formatTimestamp(iso: string): string {
  if (!iso || iso === "Never") return "Never";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function MetricTile({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-lg border border-border bg-muted/20 px-3 py-2">
      <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div className={cn("mt-0.5 text-xs font-semibold text-foreground", mono && "font-mono")}>
        {value}
      </div>
    </div>
  );
}

export function ScheduleEditorDrawer({
  open,
  onOpenChange,
  editingSchedule,
  defaultBlueprintId,
  propFirms,
  actor,
  isReadOnly,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingSchedule: ReportSchedule | null;
  defaultBlueprintId?: string;
  propFirms: Array<{ id: string; name: string }>;
  actor: string;
  isReadOnly: boolean;
  onSaved: (sch: ReportSchedule) => void;
}) {
  const [blueprintId, setBlueprintId] = useState("custom");
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ScheduleCategory>("treasury");
  const [frequency, setFrequency] = useState<string>(FREQUENCY_OPTIONS[3]);
  const [cronExpression, setCronExpression] = useState("0 7 * * 1");
  const [timezone, setTimezone] = useState<string>("UTC");
  const [lookback, setLookback] = useState<LookbackWindow>("last_7d");
  const [format, setFormat] = useState<ReportFormat>("PDF + CSV");

  const [scopeMode, setScopeMode] = useState<TenantScope["mode"]>("all");
  const [scopeTier, setScopeTier] = useState<"Enterprise" | "Growth" | "Starter">("Enterprise");
  const [scopeTenantIds, setScopeTenantIds] = useState<string[]>([]);

  const [channels, setChannels] = useState<DeliveryChannel[]>(["email"]);
  const [recipientsRaw, setRecipientsRaw] = useState("finance@pfaas.com");
  const [s3Uri, setS3Uri] = useState("");
  const [sftpTarget, setSftpTarget] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [slackChannel, setSlackChannel] = useState("");

  const [maskPii, setMaskPii] = useState(false);
  const [encrypted, setEncrypted] = useState(true);
  const [retentionDays, setRetentionDays] = useState(365);
  const [emptyBehavior, setEmptyBehavior] = useState<"send_empty" | "skip_empty">("send_empty");

  const applyBlueprintDefaults = (bpId: string) => {
    setBlueprintId(bpId);
    const bp = getBlueprintById(bpId);
    if (!bp) return;
    setName(bp.name);
    setCategory(bp.category);
    setFrequency(bp.defaultFrequency);
    setLookback(bp.defaultLookback);
    setFormat(bp.defaultFormat);
    setChannels([...bp.recommendedChannels]);
    setMaskPii(bp.piiSensitive);
    setRetentionDays(bp.regulatoryRetentionDays);
    if (bp.recommendedChannels.includes("s3") && !s3Uri) {
      setS3Uri(`s3://pfaas-reports/${bp.category}/${bp.id.replace(/\./g, "-")}/`);
    }
    if (bp.recommendedChannels.includes("sftp") && !sftpTarget) {
      setSftpTarget("sftp.settlement.example:/reports");
    }
    if (bp.recommendedChannels.includes("webhook") && !webhookUrl) {
      setWebhookUrl("https://hooks.pfaas.internal/reports");
    }
    if (bp.recommendedChannels.includes("slack") && !slackChannel) {
      setSlackChannel("#ops-reports");
    }
  };

  useEffect(() => {
    if (!open) return;
    if (editingSchedule) {
      setBlueprintId(editingSchedule.blueprintId || "custom");
      setName(editingSchedule.name);
      setCategory(editingSchedule.category);
      setFrequency(editingSchedule.frequency);
      setCronExpression(editingSchedule.cronExpression ?? "0 7 * * 1");
      setTimezone(editingSchedule.timezone);
      setLookback(editingSchedule.lookback);
      setFormat(editingSchedule.format);
      setScopeMode(editingSchedule.scope.mode);
      setScopeTier(editingSchedule.scope.tier ?? "Enterprise");
      setScopeTenantIds(editingSchedule.scope.tenantIds ?? []);
      setChannels([...editingSchedule.delivery.channels]);
      setRecipientsRaw(editingSchedule.recipients.join(", "));
      setS3Uri(editingSchedule.delivery.s3Uri ?? "");
      setSftpTarget(editingSchedule.delivery.sftpTarget ?? "");
      setWebhookUrl(editingSchedule.delivery.webhookUrl ?? "");
      setSlackChannel(editingSchedule.delivery.slackChannel ?? "");
      setMaskPii(editingSchedule.maskPii);
      setEncrypted(editingSchedule.encrypted);
      setRetentionDays(editingSchedule.retentionDays);
      setEmptyBehavior(editingSchedule.emptyBehavior);
    } else {
      setScopeMode("all");
      setScopeTier("Enterprise");
      setScopeTenantIds([]);
      setTimezone("UTC");
      setRecipientsRaw("ops@pfaas.com");
      setS3Uri("");
      setSftpTarget("");
      setWebhookUrl("");
      setSlackChannel("");
      setEncrypted(true);
      setEmptyBehavior("send_empty");
      setCronExpression("0 7 * * 1");
      if (defaultBlueprintId && getBlueprintById(defaultBlueprintId)) {
        applyBlueprintDefaults(defaultBlueprintId);
      } else {
        setBlueprintId("custom");
        setName("");
        setCategory("treasury");
        setFrequency(FREQUENCY_OPTIONS[3]);
        setLookback("last_7d");
        setFormat("PDF + CSV");
        setChannels(["email"]);
        setMaskPii(false);
        setRetentionDays(365);
      }
    }
  }, [open, editingSchedule?.id, defaultBlueprintId]);

  const parsedRecipients = useMemo(
    () =>
      recipientsRaw
        .split(/[,;\s]+/)
        .map((r) => r.trim())
        .filter(Boolean),
    [recipientsRaw],
  );

  const scopePayload: TenantScope = useMemo(
    () =>
      scopeMode === "tier"
        ? { mode: "tier", tier: scopeTier }
        : scopeMode === "specific"
          ? { mode: "specific", tenantIds: scopeTenantIds }
          : { mode: "all" },
    [scopeMode, scopeTier, scopeTenantIds],
  );

  const errors = useMemo(
    () =>
      validateScheduleInput({
        name,
        frequency,
        cronExpression,
        recipients: parsedRecipients,
        delivery: { channels, s3Uri, sftpTarget, webhookUrl, slackChannel },
        scope: scopePayload,
      }),
    [name, frequency, cronExpression, parsedRecipients, channels, s3Uri, sftpTarget, webhookUrl, slackChannel, scopePayload],
  );

  const hasErrors = Object.keys(errors).length > 0;

  const toggleChannel = (ch: DeliveryChannel) => {
    if (isReadOnly) return;
    setChannels((prev) =>
      prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch],
    );
  };

  const toggleTenantId = (id: string) => {
    if (isReadOnly) return;
    setScopeTenantIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleSave = () => {
    if (isReadOnly || hasErrors) return;
    const payload = {
      blueprintId,
      name: name.trim(),
      category,
      frequency,
      cronExpression: frequency === "Custom Cron" ? cronExpression.trim() : undefined,
      timezone,
      lookback,
      scope: scopePayload,
      recipients: parsedRecipients.filter((r) => r.includes("@")),
      delivery: {
        channels,
        s3Uri: channels.includes("s3") ? s3Uri.trim() : undefined,
        sftpTarget: channels.includes("sftp") ? sftpTarget.trim() : undefined,
        webhookUrl: channels.includes("webhook") ? webhookUrl.trim() : undefined,
        slackChannel: channels.includes("slack") ? slackChannel.trim() : undefined,
      },
      format,
      maskPii,
      encrypted,
      retentionDays,
      emptyBehavior,
    };

    const saved = editingSchedule
      ? updateSchedule(editingSchedule.id, payload, actor)
      : createSchedule(payload, actor);

    if (saved) {
      toast({
        title: editingSchedule ? "Schedule updated" : "Schedule created",
        description: `"${saved.name}" (${saved.frequency}, ${saved.format}) via ${saved.delivery.channels.join(", ")}.`,
      });
      onSaved(saved);
      onOpenChange(false);
    }
  };

  const frequencyOptions = useMemo(
    () =>
      FREQUENCY_OPTIONS.includes(frequency)
        ? FREQUENCY_OPTIONS
        : [frequency, ...FREQUENCY_OPTIONS],
    [frequency],
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent size="lg" className="flex flex-col p-0">
        <SheetHeader className="border-b border-border px-6 py-4">
          <SheetTitle className="flex items-center gap-2 text-base">
            <CalendarClock className="h-4 w-4 text-primary" />
            {editingSchedule ? "Edit Report Schedule" : "Create Report Schedule"}
          </SheetTitle>
          <SheetDescription className="text-xs">
            Choose from 25 built-in PFaaS report blueprints or configure a custom multi-channel schedule with scoping, PII masking, and retention policies.
          </SheetDescription>
        </SheetHeader>

        <SheetBody className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {isReadOnly && <DrawerReadOnlyNotice />}

          <DrawerSection title="1. Report Blueprint & Domain">
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="drawer-blueprint" className="text-xs">
                  Report Blueprint
                </Label>
                <Select
                  value={blueprintId}
                  onValueChange={(v) => (v === "custom" ? setBlueprintId("custom") : applyBlueprintDefaults(v))}
                  disabled={isReadOnly || Boolean(editingSchedule)}
                >
                  <SelectTrigger id="drawer-blueprint">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="custom">Custom Ad-Hoc Report</SelectItem>
                    {REPORT_BLUEPRINTS.map((bp) => (
                      <SelectItem key={bp.id} value={bp.id}>
                        [{SCHEDULE_CATEGORY_META[bp.category].shortLabel}] {bp.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="drawer-sch-name" className="text-xs">
                    Schedule Name
                  </Label>
                  <Input
                    id="drawer-sch-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Daily Payout Reconciliation"
                    disabled={isReadOnly}
                  />
                  {errors.name && <p className="text-[11px] text-destructive">{errors.name}</p>}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="drawer-sch-category" className="text-xs">
                    Domain Category
                  </Label>
                  <Select
                    value={category}
                    onValueChange={(v) => setCategory(v as ScheduleCategory)}
                    disabled={isReadOnly}
                  >
                    <SelectTrigger id="drawer-sch-category">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ALL_SCHEDULE_CATEGORIES.map((cat) => (
                        <SelectItem key={cat} value={cat}>
                          {SCHEDULE_CATEGORY_META[cat].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          </DrawerSection>

          <DrawerSection title="2. Scope, Lookback & Cadence">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">Tenant Scope:</span>
                {(
                  [
                    { id: "all", label: "Fleet-Wide (All Firms)" },
                    { id: "tier", label: "By Plan Tier" },
                    { id: "specific", label: "Selected Prop Firms" },
                  ] as const
                ).map((opt) => (
                  <Button
                    key={opt.id}
                    type="button"
                    size="sm"
                    variant={scopeMode === opt.id ? "default" : "outline"}
                    className="h-7 text-xs"
                    disabled={isReadOnly}
                    onClick={() => setScopeMode(opt.id)}
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>

              {scopeMode === "tier" && (
                <div className="w-56 space-y-1.5">
                  <Label htmlFor="drawer-scope-tier" className="text-xs">
                    Plan Tier
                  </Label>
                  <Select
                    value={scopeTier}
                    onValueChange={(v) => setScopeTier(v as "Enterprise" | "Growth" | "Starter")}
                    disabled={isReadOnly}
                  >
                    <SelectTrigger id="drawer-scope-tier">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Enterprise">Enterprise</SelectItem>
                      <SelectItem value="Growth">Growth</SelectItem>
                      <SelectItem value="Starter">Starter</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {scopeMode === "specific" && (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap gap-1.5">
                    {propFirms.map((f) => {
                      const active = scopeTenantIds.includes(f.id);
                      return (
                        <Button
                          key={f.id}
                          type="button"
                          size="sm"
                          variant={active ? "default" : "outline"}
                          className="h-7 text-xs"
                          disabled={isReadOnly}
                          onClick={() => toggleTenantId(f.id)}
                        >
                          {f.name}
                        </Button>
                      );
                    })}
                  </div>
                  {errors.scope && <p className="text-[11px] text-destructive">{errors.scope}</p>}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5">
                  <Label htmlFor="drawer-lookback" className="text-xs">
                    Lookback Window
                  </Label>
                  <Select
                    value={lookback}
                    onValueChange={(v) => setLookback(v as LookbackWindow)}
                    disabled={isReadOnly}
                  >
                    <SelectTrigger id="drawer-lookback">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(LOOKBACK_LABELS) as LookbackWindow[]).map((k) => (
                        <SelectItem key={k} value={k}>
                          {LOOKBACK_LABELS[k]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="drawer-frequency" className="text-xs">
                    Cadence
                  </Label>
                  <Select value={frequency} onValueChange={setFrequency} disabled={isReadOnly}>
                    <SelectTrigger id="drawer-frequency">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {frequencyOptions.map((freq) => (
                        <SelectItem key={freq} value={freq}>
                          {freq}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="drawer-timezone" className="text-xs">
                    Timezone
                  </Label>
                  <Select value={timezone} onValueChange={setTimezone} disabled={isReadOnly}>
                    <SelectTrigger id="drawer-timezone">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TIMEZONE_OPTIONS.map((tz) => (
                        <SelectItem key={tz} value={tz}>
                          {tz}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="drawer-format" className="text-xs">
                    Output Format
                  </Label>
                  <Select
                    value={format}
                    onValueChange={(v) => setFormat(v as ReportFormat)}
                    disabled={isReadOnly}
                  >
                    <SelectTrigger id="drawer-format">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {FORMAT_OPTIONS.map((fmt) => (
                        <SelectItem key={fmt} value={fmt}>
                          {fmt}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {frequency === "Custom Cron" && (
                <div className="space-y-1.5">
                  <Label htmlFor="drawer-cron" className="text-xs">
                    Cron Expression (5-field: min hour dom mon dow)
                  </Label>
                  <Input
                    id="drawer-cron"
                    value={cronExpression}
                    onChange={(e) => setCronExpression(e.target.value)}
                    placeholder="0 */6 * * *"
                    disabled={isReadOnly}
                    className="font-mono text-xs"
                  />
                  {errors.cronExpression && (
                    <p className="text-[11px] text-destructive">{errors.cronExpression}</p>
                  )}
                </div>
              )}
            </div>
          </DrawerSection>

          <DrawerSection title="3. Delivery Destinations">
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {ALL_DELIVERY_CHANNELS.map((ch) => {
                  const active = channels.includes(ch);
                  return (
                    <Button
                      key={ch}
                      type="button"
                      size="sm"
                      variant={active ? "default" : "outline"}
                      className="h-7 text-xs"
                      disabled={isReadOnly}
                      onClick={() => toggleChannel(ch)}
                    >
                      {DELIVERY_CHANNEL_LABELS[ch]}
                    </Button>
                  );
                })}
              </div>
              {errors.channels && <p className="text-[11px] text-destructive">{errors.channels}</p>}

              {channels.includes("email") && (
                <div className="space-y-1.5">
                  <Label htmlFor="drawer-recipients" className="text-xs">
                    Email Recipients (comma-separated)
                  </Label>
                  <Input
                    id="drawer-recipients"
                    value={recipientsRaw}
                    onChange={(e) => setRecipientsRaw(e.target.value)}
                    placeholder="finance@pfaas.com, treasury@pfaas.com"
                    disabled={isReadOnly}
                  />
                  {errors.recipients && <p className="text-[11px] text-destructive">{errors.recipients}</p>}
                </div>
              )}

              {channels.includes("s3") && (
                <div className="space-y-1.5">
                  <Label htmlFor="drawer-s3" className="text-xs">
                    S3 / GCS Bucket URI
                  </Label>
                  <Input
                    id="drawer-s3"
                    value={s3Uri}
                    onChange={(e) => setS3Uri(e.target.value)}
                    placeholder="s3://pfaas-reports/exports/"
                    disabled={isReadOnly}
                    className="font-mono text-xs"
                  />
                  {errors.s3Uri && <p className="text-[11px] text-destructive">{errors.s3Uri}</p>}
                </div>
              )}

              {channels.includes("sftp") && (
                <div className="space-y-1.5">
                  <Label htmlFor="drawer-sftp" className="text-xs">
                    SFTP Host &amp; Path
                  </Label>
                  <Input
                    id="drawer-sftp"
                    value={sftpTarget}
                    onChange={(e) => setSftpTarget(e.target.value)}
                    placeholder="sftp.bank.example:/recon"
                    disabled={isReadOnly}
                    className="font-mono text-xs"
                  />
                  {errors.sftpTarget && <p className="text-[11px] text-destructive">{errors.sftpTarget}</p>}
                </div>
              )}

              {channels.includes("webhook") && (
                <div className="space-y-1.5">
                  <Label htmlFor="drawer-webhook" className="text-xs">
                    Webhook HTTPS URL
                  </Label>
                  <Input
                    id="drawer-webhook"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder="https://hooks.pfaas.internal/reports"
                    disabled={isReadOnly}
                    className="font-mono text-xs"
                  />
                  {errors.webhookUrl && <p className="text-[11px] text-destructive">{errors.webhookUrl}</p>}
                </div>
              )}

              {channels.includes("slack") && (
                <div className="space-y-1.5">
                  <Label htmlFor="drawer-slack" className="text-xs">
                    Slack / Discord Channel
                  </Label>
                  <Input
                    id="drawer-slack"
                    value={slackChannel}
                    onChange={(e) => setSlackChannel(e.target.value)}
                    placeholder="#finance-alerts"
                    disabled={isReadOnly}
                    className="font-mono text-xs"
                  />
                  {errors.slackChannel && <p className="text-[11px] text-destructive">{errors.slackChannel}</p>}
                </div>
              )}
            </div>
          </DrawerSection>

          <DrawerSection title="4. Security, Privacy & Retention">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-lg border border-border bg-muted/20 px-3 py-2.5">
                <div>
                  <div className="text-xs font-medium text-foreground">Mask PII Columns</div>
                  <div className="text-[10px] text-muted-foreground">Redact emails, IBANs, and wallet IDs</div>
                </div>
                <Switch
                  checked={maskPii}
                  onCheckedChange={setMaskPii}
                  disabled={isReadOnly}
                  aria-label="Mask PII columns"
                />
              </div>

              <div className="flex items-center justify-between rounded-lg border border-border bg-muted/20 px-3 py-2.5">
                <div>
                  <div className="text-xs font-medium text-foreground">PGP / KMS Encryption</div>
                  <div className="text-[10px] text-muted-foreground">Encrypt output at rest &amp; in transit</div>
                </div>
                <Switch
                  checked={encrypted}
                  onCheckedChange={setEncrypted}
                  disabled={isReadOnly}
                  aria-label="Enable PGP KMS encryption"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="drawer-retention" className="text-xs">
                  Retention Policy
                </Label>
                <Select
                  value={String(retentionDays)}
                  onValueChange={(v) => setRetentionDays(Number(v))}
                  disabled={isReadOnly}
                >
                  <SelectTrigger id="drawer-retention">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RETENTION_OPTIONS.map((r) => (
                      <SelectItem key={r.value} value={String(r.value)}>
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="drawer-empty" className="text-xs">
                  Empty Report Behavior
                </Label>
                <Select
                  value={emptyBehavior}
                  onValueChange={(v) => setEmptyBehavior(v as "send_empty" | "skip_empty")}
                  disabled={isReadOnly}
                >
                  <SelectTrigger id="drawer-empty">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="send_empty">Deliver empty header file</SelectItem>
                    <SelectItem value="skip_empty">Skip delivery if 0 rows</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </DrawerSection>
        </SheetBody>

        <SheetFooter className="border-t border-border px-6 py-3">
          <div className="flex w-full items-center justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={isReadOnly || hasErrors} onClick={handleSave}>
              {editingSchedule ? "Save Changes" : "Create Schedule"}
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

export function ScheduleInspectorDrawer({
  schedule,
  onClose,
  tenantNameById,
  isReadOnly,
  onRunNow,
  onEdit,
  onToggleStatus,
  onDownload,
  onNavigateSource,
}: {
  schedule: ReportSchedule | null;
  onClose: () => void;
  tenantNameById: Record<string, string>;
  isReadOnly: boolean;
  onRunNow: (sch: ReportSchedule, trigger: "manual" | "retry") => void;
  onEdit: (sch: ReportSchedule) => void;
  onToggleStatus: (sch: ReportSchedule) => void;
  onDownload: (sch: ReportSchedule) => void;
  onNavigateSource: (viewId: ReportSourceViewId) => void;
}) {
  const blueprint = useMemo(
    () => (schedule ? getBlueprintById(schedule.blueprintId) : undefined),
    [schedule],
  );

  const scopeSummary = useMemo(() => {
    if (!schedule) return "";
    if (schedule.scope.mode === "all") return "Fleet-Wide (All Firms)";
    if (schedule.scope.mode === "tier") return `Tier: ${schedule.scope.tier ?? "Enterprise"}`;
    const names = (schedule.scope.tenantIds ?? []).map((id) => tenantNameById[id] ?? id);
    return names.length > 0 ? names.join(", ") : "Selected Firms";
  }, [schedule, tenantNameById]);

  return (
    <Sheet open={schedule !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent size="lg" className="flex flex-col p-0">
        <SheetHeader className="border-b border-border px-6 py-4">
          <SheetTitle className="flex items-center gap-2 text-base">
            <CalendarClock className="h-4 w-4 text-primary" />
            {schedule?.name ?? "Schedule Inspector"}
          </SheetTitle>
          <SheetDescription className="text-xs">
            {blueprint?.description ?? "Custom scheduled platform report delivery."}
          </SheetDescription>
          {schedule && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Badge variant="outline" className="text-[10px]">
                {SCHEDULE_CATEGORY_META[schedule.category].label}
              </Badge>
              <Badge variant="secondary" className="font-mono text-[10px]">
                {schedule.format}
              </Badge>
              <StatusBadge tone={schedule.status === "active" ? "success" : "warning"}>
                {schedule.status}
              </StatusBadge>
              <StatusBadge
                tone={
                  schedule.lastDelivery === "delivered"
                    ? "success"
                    : schedule.lastDelivery === "failed"
                      ? "danger"
                      : "warning"
                }
              >
                {schedule.lastDelivery}
              </StatusBadge>
              {schedule.maskPii && (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <ShieldCheck className="h-3 w-3 text-emerald-600" /> PII Masked
                </Badge>
              )}
              {schedule.encrypted && (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3 text-primary" /> Encrypted
                </Badge>
              )}
              <DrawerCopyButton value={schedule.id} label="Copy ID" />
            </div>
          )}
        </SheetHeader>

        <SheetBody className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {isReadOnly && <DrawerReadOnlyNotice />}

          {schedule && (
            <>
              {schedule.lastDelivery === "failed" && (
                <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3.5 text-xs">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                    <div>
                      <div className="font-semibold text-destructive">Last Delivery Failed</div>
                      <p className="mt-0.5 text-muted-foreground">
                        {schedule.lastError ?? "Unknown delivery transport error."}
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={isReadOnly}
                    onClick={() => onRunNow(schedule, "retry")}
                  >
                    <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Retry Delivery
                  </Button>
                </div>
              )}

              <DrawerSection
                title="Configuration & Governance"
                action={
                  blueprint && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 gap-1 px-2 text-xs"
                      onClick={() => onNavigateSource(blueprint.sourceViewId)}
                    >
                      <ExternalLink className="h-3 w-3" /> Open Source Module
                    </Button>
                  )
                }
              >
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  <MetricTile label="Tenant Scope" value={scopeSummary} />
                  <MetricTile label="Lookback" value={LOOKBACK_LABELS[schedule.lookback]} />
                  <MetricTile
                    label="Cadence & TZ"
                    value={`${schedule.cronExpression ? `${schedule.cronExpression} ` : `${schedule.frequency} `}(${schedule.timezone})`}
                  />
                  <MetricTile label="Retention" value={`${schedule.retentionDays} days`} mono />
                  <MetricTile label="Last Run" value={formatTimestamp(schedule.lastRun)} mono />
                  <MetricTile label="Next Run" value={formatTimestamp(schedule.nextRun)} mono />
                </div>
              </DrawerSection>

              <DrawerSection title="Delivery Destinations">
                <div className="space-y-2 rounded-lg border border-border bg-muted/15 p-3 text-xs">
                  {schedule.delivery.channels.includes("email") && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-foreground">Email:</span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {schedule.recipients.join(", ") || "—"}
                      </span>
                    </div>
                  )}
                  {schedule.delivery.channels.includes("s3") && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-foreground">S3 / GCS:</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {schedule.delivery.s3Uri}
                        </span>
                        {schedule.delivery.s3Uri && (
                          <DrawerCopyButton value={schedule.delivery.s3Uri} iconOnly label="Copy S3 URI" />
                        )}
                      </div>
                    </div>
                  )}
                  {schedule.delivery.channels.includes("sftp") && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-foreground">SFTP:</span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {schedule.delivery.sftpTarget}
                      </span>
                    </div>
                  )}
                  {schedule.delivery.channels.includes("webhook") && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-foreground">Webhook:</span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {schedule.delivery.webhookUrl}
                      </span>
                    </div>
                  )}
                  {schedule.delivery.channels.includes("slack") && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-foreground">Slack / Discord:</span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {schedule.delivery.slackChannel}
                      </span>
                    </div>
                  )}
                </div>
              </DrawerSection>

              {blueprint && (
                <DrawerSection
                  title="Schema & Sample Output Preview"
                  badge={
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {blueprint.columns.length} columns
                    </Badge>
                  }
                >
                  <div className="flex flex-wrap gap-1.5">
                    {blueprint.columns.map((col) => (
                      <Badge key={col} variant="secondary" className="font-mono text-[10px]">
                        {col}
                      </Badge>
                    ))}
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          {blueprint.columns.map((col) => (
                            <TableHead key={col} className="whitespace-nowrap text-[11px]">
                              {col}
                            </TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {blueprint.sampleRows.map((row, idx) => (
                          <TableRow key={idx}>
                            {blueprint.columns.map((col) => (
                              <TableCell key={col} className="whitespace-nowrap font-mono text-[11px]">
                                {String(row[col] ?? "")}
                              </TableCell>
                            ))}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </DrawerSection>
              )}

              <DrawerSection
                title="Run & Delivery History"
                badge={
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {schedule.runHistory.length}
                  </Badge>
                }
              >
                {schedule.runHistory.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                    No runs executed yet for this schedule.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-[11px]">Timestamp</TableHead>
                          <TableHead className="text-[11px]">Trigger</TableHead>
                          <TableHead className="text-[11px]">Status</TableHead>
                          <TableHead className="text-right text-[11px]">Rows / Size</TableHead>
                          <TableHead className="text-right text-[11px]">Duration</TableHead>
                          <TableHead className="text-[11px]">Checksum</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {schedule.runHistory.map((run) => (
                          <TableRow key={run.id}>
                            <TableCell className="whitespace-nowrap font-mono text-[11px]">
                              {formatTimestamp(run.triggeredAt)}
                            </TableCell>
                            <TableCell className="text-[11px] capitalize">{run.trigger}</TableCell>
                            <TableCell>
                              <StatusBadge
                                tone={
                                  run.status === "delivered"
                                    ? "success"
                                    : run.status === "failed"
                                      ? "danger"
                                      : "warning"
                                }
                              >
                                {run.status}
                              </StatusBadge>
                            </TableCell>
                            <TableCell className="text-right font-mono text-[11px] tabular-nums">
                              {run.rowCount} / {run.fileSizeKb} KB
                            </TableCell>
                            <TableCell className="text-right font-mono text-[11px] tabular-nums">
                              {(run.durationMs / 1000).toFixed(2)}s
                            </TableCell>
                            <TableCell className="font-mono text-[10px] text-muted-foreground">
                              {run.checksum}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </DrawerSection>
            </>
          )}
        </SheetBody>

        <SheetFooter className="border-t border-border px-6 py-3">
          {schedule && (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <Button variant="outline" size="sm" onClick={onClose}>
                Close
              </Button>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => onDownload(schedule)}>
                  <Download className="mr-1.5 h-3.5 w-3.5" /> Download Last
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isReadOnly}
                  onClick={() => onToggleStatus(schedule)}
                >
                  {schedule.status === "active" ? (
                    <>
                      <Pause className="mr-1.5 h-3.5 w-3.5" /> Pause
                    </>
                  ) : (
                    <>
                      <Play className="mr-1.5 h-3.5 w-3.5" /> Resume
                    </>
                  )}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isReadOnly}
                  onClick={() => onEdit(schedule)}
                >
                  <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit
                </Button>
                <Button
                  size="sm"
                  disabled={isReadOnly}
                  onClick={() => onRunNow(schedule, "manual")}
                >
                  <Play className="mr-1.5 h-3.5 w-3.5" /> Run Now
                </Button>
              </div>
            </div>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
