"use client";

/**
 * Standardized drawers for Notification Templates:
 *   1. CreateNotificationTemplateDrawer (`size="lg"`) — channel-first creator that
 *      previews the exact starter format (responsive HTML email vs push/SMS/in-app/
 *      Discord/Telegram/WhatsApp native schema).
 *   2. TestSendTemplateDrawer (`size="md"`) — live sample-variable editor, preview,
 *      compiled payload JSON with copy button, and audited test dispatch.
 */

import { useEffect, useMemo, useState } from "react";
import {
  ALL_TEMPLATE_CHANNELS,
  buildChannelPayloadPreview,
  buildStarterTemplate,
  CHANNEL_FORMAT_LABELS,
  CHANNEL_FORMAT_MAP,
  createTemplate,
  sendTestTemplate,
  SUPPORTED_LANGUAGES,
  TEMPLATE_CATEGORIES,
  type NotificationTemplate,
  type TemplateCategory,
  type TemplateChannel,
  type TemplateStatus,
} from "@/lib/platform/notification-templates-store";
import {
  DrawerCopyButton,
  DrawerReadOnlyNotice,
  DrawerSection,
} from "@/components/platform/drawer-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  Bell,
  FileCode,
  Mail,
  MessageCircle,
  MessageSquare,
  Send,
  Smartphone,
} from "lucide-react";
import { NotificationTemplatePreview } from "./notification-template-previews";

const CHANNEL_PICKER_META: Record<
  TemplateChannel,
  { label: string; icon: typeof Mail; hint: string }
> = {
  email: { label: "Email (HTML)", icon: Mail, hint: "Responsive HTML + text fallback" },
  push: { label: "Push", icon: Bell, hint: "Mobile title, body & deep link" },
  sms: { label: "SMS", icon: Smartphone, hint: "Plain GSM-7 / UCS-2 segments" },
  "in-app": { label: "In-App", icon: Bell, hint: "Banner card with severity & CTA" },
  discord: { label: "Discord", icon: MessageSquare, hint: "Rich webhook embed JSON" },
  telegram: { label: "Telegram", icon: Send, hint: "HTML / MarkdownV2 bot message" },
  whatsapp: { label: "WhatsApp", icon: MessageCircle, hint: "Meta structured template" },
};

const DEFAULT_RECIPIENTS: Record<TemplateChannel, { label: string; placeholder: string; defaultValue: string }> = {
  email: {
    label: "Recipient Email",
    placeholder: "qa-team@platform.local",
    defaultValue: "qa-team@platform.local",
  },
  push: {
    label: "Device Push Token",
    placeholder: "apns_demo_device_token",
    defaultValue: "apns_demo_device_token_9421",
  },
  sms: {
    label: "Phone Number (E.164)",
    placeholder: "+14155550199",
    defaultValue: "+14155550199",
  },
  "in-app": {
    label: "Target User ID",
    placeholder: "usr_demo_01",
    defaultValue: "usr_alex_rivera",
  },
  discord: {
    label: "Discord Channel / Webhook Alias",
    placeholder: "#ops-alerts",
    defaultValue: "#ops-alerts",
  },
  telegram: {
    label: "Telegram Chat ID",
    placeholder: "-100192837465",
    defaultValue: "-100192837465",
  },
  whatsapp: {
    label: "WhatsApp Number (E.164)",
    placeholder: "+14155550199",
    defaultValue: "+14155550199",
  },
};

export function CreateNotificationTemplateDrawer({
  open,
  onOpenChange,
  defaultChannel = "email",
  defaultEventKey = "",
  actor,
  isReadOnly,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultChannel?: TemplateChannel;
  defaultEventKey?: string;
  actor: string;
  isReadOnly: boolean;
  onCreated: (tpl: NotificationTemplate) => void;
}) {
  const [channel, setChannel] = useState<TemplateChannel>(defaultChannel);
  const [name, setName] = useState("");
  const [eventKey, setEventKey] = useState(defaultEventKey);
  const [category, setCategory] = useState<TemplateCategory>("Operations");
  const [language, setLanguage] = useState("en");
  const [status, setStatus] = useState<TemplateStatus>("draft");

  useEffect(() => {
    if (!open) return;
    setChannel(defaultChannel);
    setEventKey(defaultEventKey);
    setName(
      defaultEventKey
        ? `${CHANNEL_PICKER_META[defaultChannel].label.replace(" (HTML)", "")} — ${defaultEventKey}`
        : "",
    );
    setStatus("draft");
  }, [open, defaultChannel, defaultEventKey]);

  const starterPreview = useMemo(
    () => buildStarterTemplate(channel, name.trim() || `${CHANNEL_PICKER_META[channel].label} Template`),
    [channel, name],
  );

  const handleCreate = () => {
    if (isReadOnly || !name.trim()) return;
    const created = createTemplate(
      {
        name: name.trim(),
        channel,
        eventKey: eventKey.trim() || undefined,
        category,
        language,
        status,
        subject: starterPreview.subject,
        body: starterPreview.body,
        channelConfig: starterPreview.channelConfig,
      },
      actor,
    );
    toast({
      title: "Template created",
      description: `"${created.name}" created as ${CHANNEL_FORMAT_LABELS[created.format]} (${created.status}).`,
    });
    onCreated(created);
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent size="lg" className="flex flex-col p-0">
        <SheetHeader className="border-b border-border px-6 py-4">
          <SheetTitle className="flex items-center gap-2 text-base">
            <FileCode className="h-4 w-4 text-primary" /> Create Notification Template
          </SheetTitle>
          <SheetDescription className="text-xs">
            Choose a delivery channel first. Email templates initialize with responsive inline-CSS HTML; all other channels initialize in their native format.
          </SheetDescription>
        </SheetHeader>

        <SheetBody className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {isReadOnly && <DrawerReadOnlyNotice />}

          <DrawerSection title="1. Channel & Format">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {ALL_TEMPLATE_CHANNELS.map((ch) => {
                const meta = CHANNEL_PICKER_META[ch];
                const Icon = meta.icon;
                const active = channel === ch;
                return (
                  <button
                    key={ch}
                    type="button"
                    disabled={isReadOnly}
                    onClick={() => setChannel(ch)}
                    className={cn(
                      "flex flex-col items-start rounded-lg border p-2.5 text-left transition-colors disabled:opacity-50",
                      active
                        ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                        : "border-border bg-card hover:bg-muted/30",
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <Icon className={cn("h-3.5 w-3.5", active ? "text-primary" : "text-muted-foreground")} />
                      {meta.label}
                    </div>
                    <div className="mt-0.5 text-[10px] leading-snug text-muted-foreground">
                      {meta.hint}
                    </div>
                  </button>
                );
              })}
            </div>
          </DrawerSection>

          <DrawerSection title="2. Template Metadata">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="create-tpl-name" className="text-xs">
                  Template Name
                </Label>
                <Input
                  id="create-tpl-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Margin Call Warning"
                  disabled={isReadOnly}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="create-tpl-event" className="text-xs">
                  Event Trigger Key
                </Label>
                <Input
                  id="create-tpl-event"
                  value={eventKey}
                  onChange={(e) => setEventKey(e.target.value)}
                  placeholder="e.g. risk.margin_call"
                  disabled={isReadOnly}
                  className="font-mono text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="create-tpl-category" className="text-xs">
                  Category
                </Label>
                <Select
                  value={category}
                  onValueChange={(v) => setCategory(v as TemplateCategory)}
                  disabled={isReadOnly}
                >
                  <SelectTrigger id="create-tpl-category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TEMPLATE_CATEGORIES.map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1.5">
                  <Label htmlFor="create-tpl-lang" className="text-xs">
                    Language
                  </Label>
                  <Select value={language} onValueChange={setLanguage} disabled={isReadOnly}>
                    <SelectTrigger id="create-tpl-lang">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SUPPORTED_LANGUAGES.map((l) => (
                        <SelectItem key={l.code} value={l.code}>
                          {l.code.toUpperCase()}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="create-tpl-status" className="text-xs">
                    Status
                  </Label>
                  <Select
                    value={status}
                    onValueChange={(v) => setStatus(v as TemplateStatus)}
                    disabled={isReadOnly}
                  >
                    <SelectTrigger id="create-tpl-status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="draft">Draft</SelectItem>
                      <SelectItem value="active">Active</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          </DrawerSection>

          <DrawerSection
            title="3. Starter Format Preview"
            badge={
              <Badge variant="outline" className="font-mono text-[10px] uppercase">
                {CHANNEL_FORMAT_LABELS[CHANNEL_FORMAT_MAP[channel]]}
              </Badge>
            }
          >
            <NotificationTemplatePreview
              channel={channel}
              subject={starterPreview.subject}
              body={starterPreview.body}
              channelConfig={starterPreview.channelConfig}
              compact
            />
          </DrawerSection>
        </SheetBody>

        <SheetFooter className="border-t border-border px-6 py-3">
          <div className="flex w-full items-center justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={isReadOnly || !name.trim()}
              onClick={handleCreate}
            >
              Create {CHANNEL_FORMAT_LABELS[CHANNEL_FORMAT_MAP[channel]]}
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

export function TestSendTemplateDrawer({
  template,
  onClose,
  sampleVars,
  onChangeSampleVar,
  actor,
  isReadOnly,
}: {
  template: NotificationTemplate | null;
  onClose: () => void;
  sampleVars: Record<string, string>;
  onChangeSampleVar: (key: string, value: string) => void;
  actor: string;
  isReadOnly: boolean;
}) {
  const [recipient, setRecipient] = useState("");

  useEffect(() => {
    if (!template) return;
    setRecipient(DEFAULT_RECIPIENTS[template.channel].defaultValue);
  }, [template?.id, template?.channel]);

  const payloadJson = useMemo(() => {
    if (!template) return "";
    return buildChannelPayloadPreview(template, sampleVars);
  }, [template, sampleVars]);

  const recipientMeta = template ? DEFAULT_RECIPIENTS[template.channel] : null;

  const handleDispatch = () => {
    if (!template || isReadOnly || !recipient.trim()) return;
    sendTestTemplate(template.id, actor, recipient.trim());
    toast({
      title: "Test message dispatched",
      description: `${CHANNEL_FORMAT_LABELS[template.format]} "${template.name}" sent to ${recipient.trim()} (audited).`,
    });
    onClose();
  };

  return (
    <Sheet open={template !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent size="md" className="flex flex-col p-0">
        <SheetHeader className="border-b border-border px-6 py-4">
          <SheetTitle className="flex items-center gap-2 text-base">
            <Send className="h-4 w-4 text-primary" /> Test Send — {template?.name ?? ""}
          </SheetTitle>
          <SheetDescription className="text-xs">
            Override sample variables, inspect the live rendered message and compiled delivery payload, then dispatch an audited test send.
          </SheetDescription>
        </SheetHeader>

        <SheetBody className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {isReadOnly && <DrawerReadOnlyNotice />}

          {template && recipientMeta && (
            <>
              <DrawerSection title="Recipient">
                <div className="space-y-1.5">
                  <Label htmlFor="test-send-recipient" className="text-xs">
                    {recipientMeta.label}
                  </Label>
                  <Input
                    id="test-send-recipient"
                    value={recipient}
                    onChange={(e) => setRecipient(e.target.value)}
                    placeholder={recipientMeta.placeholder}
                    disabled={isReadOnly}
                    className="font-mono text-xs"
                  />
                </div>
              </DrawerSection>

              {template.variables.length > 0 && (
                <DrawerSection
                  title="Sample Variables"
                  badge={
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {template.variables.length}
                    </Badge>
                  }
                >
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {template.variables.map((v) => (
                      <div key={v} className="space-y-1">
                        <Label htmlFor={`test-var-${v}`} className="font-mono text-[10px] text-muted-foreground">
                          {`{{${v}}}`}
                        </Label>
                        <Input
                          id={`test-var-${v}`}
                          value={sampleVars[v] ?? ""}
                          onChange={(e) => onChangeSampleVar(v, e.target.value)}
                          className="h-8 text-xs"
                        />
                      </div>
                    ))}
                  </div>
                </DrawerSection>
              )}

              <DrawerSection
                title="Live Rendered Preview"
                badge={
                  <Badge variant="secondary" className="font-mono text-[10px] uppercase">
                    {CHANNEL_FORMAT_LABELS[template.format]}
                  </Badge>
                }
              >
                <NotificationTemplatePreview
                  channel={template.channel}
                  subject={template.subject}
                  body={template.body}
                  channelConfig={template.channelConfig}
                  sampleVars={sampleVars}
                  compact
                />
              </DrawerSection>

              <DrawerSection
                title="Compiled Payload"
                action={<DrawerCopyButton value={payloadJson} label="Copy Payload" />}
              >
                <pre className="max-h-48 overflow-auto rounded-lg border border-border bg-muted/30 p-3 font-mono text-[11px] leading-relaxed text-foreground">
                  {payloadJson}
                </pre>
              </DrawerSection>
            </>
          )}
        </SheetBody>

        <SheetFooter className="border-t border-border px-6 py-3">
          <div className="flex w-full items-center justify-end gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={isReadOnly || !recipient.trim()}
              onClick={handleDispatch}
            >
              <Send className="mr-1.5 h-3.5 w-3.5" /> Dispatch Test Send
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
