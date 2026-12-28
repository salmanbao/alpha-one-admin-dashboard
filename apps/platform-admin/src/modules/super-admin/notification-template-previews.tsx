"use client";

/**
 * Channel-native live preview renderer for Notification Templates.
 *
 * Security:
 * - Email HTML previews are ALWAYS rendered inside a sandboxed `<iframe sandbox="" srcDoc={...} />`
 *   (no scripts, no same-origin access, zero `dangerouslySetInnerHTML`).
 * - Discord and Telegram formatting is parsed safely into React nodes.
 */

import { Fragment, useState, type ReactNode } from "react";
import {
  analyzeSmsMetrics,
  derivePlainTextFromHtml,
  interpolateHtmlTemplate,
  interpolateTemplate,
  SAMPLE_VARIABLES,
  type TemplateChannel,
  type TemplateChannelConfig,
} from "@/lib/platform/notification-templates-store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  ExternalLink,
  Info,
  Monitor,
  Smartphone,
  Volume2,
  X,
  XCircle,
} from "lucide-react";

function renderInlineFormatted(text: string): ReactNode[] {
  // Safely render **bold**, `code`, and <b>/<i>/<code> tags as React elements.
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|<b>[\s\S]*?<\/b>|<i>[\s\S]*?<\/i>|<code>[\s\S]*?<\/code>|<u>[\s\S]*?<\/u>|<s>[\s\S]*?<\/s>)/gi;
  const parts = text.split(tokenRegex);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-black/15 px-1 py-0.5 font-mono text-[11px] dark:bg-white/15"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    const lower = part.toLowerCase();
    if (lower.startsWith("<b>") && lower.endsWith("</b>")) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(3, -4)}
        </strong>
      );
    }
    if (lower.startsWith("<i>") && lower.endsWith("</i>")) {
      return <em key={idx}>{part.slice(3, -4)}</em>;
    }
    if (lower.startsWith("<u>") && lower.endsWith("</u>")) {
      return (
        <span key={idx} className="underline">
          {part.slice(3, -4)}
        </span>
      );
    }
    if (lower.startsWith("<s>") && lower.endsWith("</s>")) {
      return (
        <span key={idx} className="line-through">
          {part.slice(3, -4)}
        </span>
      );
    }
    if (lower.startsWith("<code>") && lower.endsWith("</code>")) {
      return (
        <code
          key={idx}
          className="rounded bg-black/15 px-1 py-0.5 font-mono text-[11px] dark:bg-white/15"
        >
          {part.slice(6, -7)}
        </code>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function renderMultilineFormatted(text: string): ReactNode {
  const lines = text.split("\n");
  return lines.map((line, i) => (
    <Fragment key={i}>
      {renderInlineFormatted(line)}
      {i < lines.length - 1 ? <br /> : null}
    </Fragment>
  ));
}

export function NotificationTemplatePreview({
  channel,
  subject,
  body,
  channelConfig,
  sampleVars = SAMPLE_VARIABLES,
  compact = false,
}: {
  channel: TemplateChannel;
  subject: string;
  body: string;
  channelConfig?: TemplateChannelConfig;
  sampleVars?: Record<string, string>;
  compact?: boolean;
}) {
  const [emailViewport, setEmailViewport] = useState<"desktop" | "mobile">("desktop");
  const [emailMode, setEmailMode] = useState<"html" | "text">("html");
  const cfg = channelConfig ?? {};

  if (channel === "email") {
    const renderedSubject = interpolateTemplate(subject || "(No subject)", sampleVars);
    const renderedFrom = interpolateTemplate(cfg.fromName || "{{tenant_name}}", sampleVars);
    const renderedReplyTo = interpolateTemplate(cfg.replyTo || "{{support_email}}", sampleVars);
    const renderedPreheader = interpolateTemplate(cfg.preheader || "", sampleVars);
    const renderedHtml = interpolateHtmlTemplate(body || "<p></p>", sampleVars);
    const fallbackRaw = cfg.plainTextFallback?.trim() || derivePlainTextFromHtml(body || "");
    const renderedText = interpolateTemplate(fallbackRaw, sampleVars);

    return (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/30 p-0.5">
            <Button
              type="button"
              size="sm"
              variant={emailMode === "html" ? "default" : "ghost"}
              className="h-6 px-2 text-[11px]"
              onClick={() => setEmailMode("html")}
            >
              HTML View
            </Button>
            <Button
              type="button"
              size="sm"
              variant={emailMode === "text" ? "default" : "ghost"}
              className="h-6 px-2 text-[11px]"
              onClick={() => setEmailMode("text")}
            >
              Plain-Text Fallback
            </Button>
          </div>
          {emailMode === "html" && (
            <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/30 p-0.5">
              <Button
                type="button"
                size="sm"
                variant={emailViewport === "desktop" ? "secondary" : "ghost"}
                className="h-6 gap-1 px-2 text-[11px]"
                onClick={() => setEmailViewport("desktop")}
              >
                <Monitor className="h-3 w-3" /> Desktop
              </Button>
              <Button
                type="button"
                size="sm"
                variant={emailViewport === "mobile" ? "secondary" : "ghost"}
                className="h-6 gap-1 px-2 text-[11px]"
                onClick={() => setEmailViewport("mobile")}
              >
                <Smartphone className="h-3 w-3" /> Mobile
              </Button>
            </div>
          )}
        </div>

        {/* Inbox header chrome */}
        <div className="rounded-lg border border-border bg-card px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold text-foreground">{renderedSubject}</div>
            <Badge variant="outline" className="font-mono text-[9px] uppercase">
              Sandboxed HTML
            </Badge>
          </div>
          <div className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
            <div>
              <span className="font-medium text-foreground/80">From:</span> {renderedFrom}{" "}
              <span className="font-mono text-[10px]">&lt;no-reply@platform.local&gt;</span>
              {renderedReplyTo && (
                <>
                  <span className="mx-1.5">·</span>
                  <span className="font-medium text-foreground/80">Reply-To:</span>{" "}
                  <span className="font-mono text-[10px]">{renderedReplyTo}</span>
                </>
              )}
            </div>
            {renderedPreheader && (
              <div className="truncate">
                <span className="font-medium text-foreground/80">Preheader:</span>{" "}
                {renderedPreheader}
              </div>
            )}
          </div>
        </div>

        {emailMode === "html" ? (
          <div className="flex justify-center rounded-lg border border-border bg-muted/40 p-3">
            <iframe
              sandbox=""
              srcDoc={renderedHtml}
              title="HTML email preview"
              className={cn(
                "w-full rounded-md border border-border bg-white shadow-sm transition-all",
                emailViewport === "mobile" ? "max-w-[375px]" : "max-w-[600px]",
                compact ? "h-[300px]" : "h-[460px]",
              )}
            />
          </div>
        ) : (
          <pre
            className={cn(
              "overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/25 p-4 font-mono text-xs leading-relaxed text-foreground",
              compact ? "max-h-[260px]" : "max-h-[420px]",
            )}
          >
            {renderedText || "(Empty plain-text fallback)"}
          </pre>
        )}
      </div>
    );
  }

  if (channel === "push") {
    const title = interpolateTemplate(subject || "(Push Title)", sampleVars);
    const msg = interpolateTemplate(body || "", sampleVars);
    const deepLink = interpolateTemplate(cfg.deepLink || "", sampleVars);

    return (
      <div className="rounded-xl border border-border bg-muted/35 p-5">
        <div className="mx-auto max-w-sm rounded-2xl border border-border/80 bg-card p-3.5 shadow-md">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Bell className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span className="font-semibold uppercase tracking-wide text-foreground/80">
                  PFaaS
                </span>
                <span>now</span>
              </div>
              <div className="mt-0.5 text-sm font-semibold leading-snug text-foreground">
                {title}
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{msg}</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-2.5 text-[10px] text-muted-foreground">
            <Badge
              variant={cfg.priority === "high" ? "destructive" : "secondary"}
              className="h-4 px-1.5 text-[9px] uppercase"
            >
              {cfg.priority ?? "default"} priority
            </Badge>
            <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono">
              <Volume2 className="h-2.5 w-2.5" /> {cfg.sound || "default"}
            </span>
            {deepLink && (
              <span className="inline-flex items-center gap-1 truncate rounded bg-muted px-1.5 py-0.5 font-mono">
                <ExternalLink className="h-2.5 w-2.5" /> {deepLink}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (channel === "sms") {
    const renderedBody = interpolateTemplate(body || "", sampleVars);
    const combined = cfg.optOutText?.trim()
      ? `${renderedBody}\n${cfg.optOutText.trim()}`
      : renderedBody;
    const metrics = analyzeSmsMetrics(combined);

    return (
      <div className="rounded-xl border border-border bg-muted/35 p-5">
        <div className="mx-auto max-w-sm overflow-hidden rounded-2xl border border-border bg-card shadow-md">
          <div className="flex items-center justify-between border-b border-border bg-muted/40 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-primary" />
              <span className="font-mono text-xs font-semibold text-foreground">
                {cfg.senderId || "PFAAS"}
              </span>
            </div>
            <Badge variant="outline" className="font-mono text-[9px]">
              SMS
            </Badge>
          </div>
          <div className="space-y-2 p-4">
            <div className="max-w-[92%] rounded-2xl rounded-tl-sm bg-muted px-3.5 py-2.5 text-xs leading-relaxed text-foreground">
              <div className="whitespace-pre-wrap">{renderedBody}</div>
              {cfg.optOutText?.trim() && (
                <div className="mt-1.5 border-t border-border/60 pt-1 text-[10px] text-muted-foreground">
                  {cfg.optOutText}
                </div>
              )}
            </div>
            <div className="text-[10px] text-muted-foreground">Today · 14:22 · Delivered</div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/25 px-4 py-2 font-mono text-[10px] text-muted-foreground">
            <span>{metrics.length} chars</span>
            <span>
              {metrics.segments} segment{metrics.segments === 1 ? "" : "s"}
            </span>
            <Badge
              variant={metrics.encoding === "UCS-2" ? "destructive" : "secondary"}
              className="h-4 px-1.5 text-[9px]"
            >
              {metrics.encoding}
            </Badge>
          </div>
        </div>
      </div>
    );
  }

  if (channel === "in-app") {
    const title = interpolateTemplate(subject || "(Notification Title)", sampleVars);
    const msg = interpolateTemplate(body || "", sampleVars);
    const ctaUrl = interpolateTemplate(cfg.ctaUrl || "", sampleVars);
    const sev = cfg.severity ?? "info";
    const SevIcon =
      sev === "success"
        ? CheckCircle2
        : sev === "warning"
          ? AlertTriangle
          : sev === "critical"
            ? XCircle
            : Info;
    const sevTone =
      sev === "success"
        ? "border-emerald-500/40 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400"
        : sev === "warning"
          ? "border-amber-500/40 bg-amber-500/5 text-amber-700 dark:text-amber-400"
          : sev === "critical"
            ? "border-rose-500/40 bg-rose-500/5 text-rose-700 dark:text-rose-400"
            : "border-primary/35 bg-primary/5 text-primary";

    return (
      <div className="rounded-xl border border-border bg-muted/35 p-5">
        <div className={cn("mx-auto max-w-md rounded-xl border bg-card p-4 shadow-sm", sevTone)}>
          <div className="flex items-start gap-3">
            <SevIcon className="mt-0.5 h-5 w-5 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div className="text-sm font-semibold text-foreground">{title}</div>
                {(cfg.dismissible ?? true) && (
                  <X className="h-4 w-4 shrink-0 text-muted-foreground" />
                )}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{msg}</p>
              {cfg.ctaLabel && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[11px] font-medium text-primary-foreground">
                    {cfg.ctaLabel} <ExternalLink className="h-3 w-3" />
                  </span>
                  {ctaUrl && (
                    <span className="truncate font-mono text-[10px] text-muted-foreground">
                      {ctaUrl}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (channel === "discord") {
    const title = interpolateTemplate(subject || "(Embed Title)", sampleVars);
    const msg = interpolateTemplate(body || "", sampleVars);
    const footer = interpolateTemplate(cfg.footerText || "", sampleVars);
    const accent = /^#[0-9a-fA-F]{6}$/.test(cfg.embedColor ?? "")
      ? cfg.embedColor!
      : "#10b981";

    return (
      <div className="rounded-xl border border-zinc-800 bg-[#313338] p-5 text-zinc-100">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white">
            PF
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="font-semibold text-white">
                {cfg.webhookUsername || "PFaaS Ops Bot"}
              </span>
              <span className="rounded bg-[#5865F2] px-1 py-0.5 text-[9px] font-bold uppercase text-white">
                APP
              </span>
              <span className="text-[10px] text-zinc-400">Today at 14:22</span>
            </div>
            <div
              className="rounded-r-md bg-[#2b2d31] px-3.5 py-3 text-xs"
              style={{ borderLeft: `4px solid ${accent}` }}
            >
              <div className="font-semibold text-white">{title}</div>
              <div className="mt-1.5 leading-relaxed text-zinc-300">
                {renderMultilineFormatted(msg)}
              </div>
              {footer && (
                <div className="mt-2.5 border-t border-zinc-700/70 pt-1.5 text-[10px] text-zinc-400">
                  {footer}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (channel === "telegram") {
    const msg = interpolateTemplate(body || "", sampleVars);
    const ctaUrl = interpolateTemplate(cfg.ctaUrl || "", sampleVars);

    return (
      <div className="rounded-xl border border-border bg-sky-950/15 p-5 dark:bg-sky-950/35">
        <div className="mx-auto max-w-sm space-y-1.5">
          <div className="rounded-2xl rounded-tl-sm border border-border/60 bg-card px-4 py-3 text-xs shadow-sm">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="font-semibold text-sky-700 dark:text-sky-400">
                PFaaS Alert Bot
              </span>
              <Badge variant="outline" className="h-4 px-1.5 font-mono text-[9px]">
                {cfg.parseMode ?? "HTML"}
              </Badge>
            </div>
            <div className="leading-relaxed text-foreground">
              {renderMultilineFormatted(msg)}
            </div>
            <div className="mt-1.5 flex items-center justify-end gap-1 text-[10px] text-muted-foreground">
              14:22 <CheckCheck className="h-3 w-3 text-sky-500" />
            </div>
          </div>
          {cfg.ctaLabel && (
            <div className="flex items-center justify-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/15 px-3 py-2 text-xs font-medium text-sky-800 dark:text-sky-200">
              {cfg.ctaLabel} <ExternalLink className="h-3 w-3" />
              {ctaUrl && (
                <span className="sr-only">{ctaUrl}</span>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // WhatsApp Business template
  const waHeader = interpolateTemplate(cfg.whatsappHeader || "", sampleVars);
  const waBody = interpolateTemplate(body || "", sampleVars);
  const waFooter = interpolateTemplate(cfg.footerText || "", sampleVars);

  return (
    <div className="rounded-xl border border-border bg-emerald-950/10 p-5 dark:bg-emerald-950/25">
      <div className="mx-auto max-w-sm overflow-hidden rounded-2xl rounded-tl-sm border border-emerald-500/25 bg-card shadow-sm">
        <div className="space-y-1.5 px-4 py-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
              WhatsApp Business
            </span>
            <Badge variant="secondary" className="h-4 px-1.5 font-mono text-[9px] uppercase">
              {cfg.whatsappCategory ?? "UTILITY"}
            </Badge>
          </div>
          {waHeader && <div className="text-sm font-bold text-foreground">{waHeader}</div>}
          <p className="whitespace-pre-wrap leading-relaxed text-foreground/90">{waBody}</p>
          {waFooter && <div className="text-[11px] text-muted-foreground">{waFooter}</div>}
          <div className="flex items-center justify-end gap-1 text-[10px] text-muted-foreground">
            14:22 <CheckCheck className="h-3 w-3 text-emerald-500" />
          </div>
        </div>
        {cfg.ctaLabel && (
          <div className="flex items-center justify-center gap-1.5 border-t border-border py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <ExternalLink className="h-3.5 w-3.5" /> {cfg.ctaLabel}
          </div>
        )}
      </div>
    </div>
  );
}
