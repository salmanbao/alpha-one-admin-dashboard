"use client";

/**
 * Notification Templates Store (v2) — Channel-Typed Templates with HTML Email,
 * Native Schemas, Validation, Payload Compiler, and Revision History.
 *
 * Email templates are stored as full inline-CSS responsive HTML documents with
 * preheader, sender metadata, and plain-text fallback. Every other channel uses
 * its own native format and constraints (push payload, plain GSM-7/UCS-2 SMS,
 * in-app card, Discord embed, Telegram bot message, WhatsApp Business template).
 */

import { useEffect, useState } from "react";
import { recordAudit } from "@/lib/platform/console-store";

export type TemplateChannel =
  | "email"
  | "push"
  | "sms"
  | "in-app"
  | "discord"
  | "telegram"
  | "whatsapp";

export type TemplateFormat =
  | "html"
  | "push-payload"
  | "plain-sms"
  | "in-app-card"
  | "discord-embed"
  | "telegram-bot"
  | "whatsapp-template";

export type TemplateStatus = "active" | "draft" | "disabled";

export type TemplateCategory =
  | "Auth & Security"
  | "Billing & Payouts"
  | "Risk & Compliance"
  | "Trading & Challenges"
  | "Operations";

export const ALL_TEMPLATE_CHANNELS: ReadonlyArray<TemplateChannel> = [
  "email",
  "push",
  "sms",
  "in-app",
  "discord",
  "telegram",
  "whatsapp",
] as const;

export const CHANNEL_FORMAT_MAP: Record<TemplateChannel, TemplateFormat> = {
  email: "html",
  push: "push-payload",
  sms: "plain-sms",
  "in-app": "in-app-card",
  discord: "discord-embed",
  telegram: "telegram-bot",
  whatsapp: "whatsapp-template",
};

export const CHANNEL_FORMAT_LABELS: Record<TemplateFormat, string> = {
  html: "HTML Email",
  "push-payload": "Push Payload",
  "plain-sms": "Plain SMS",
  "in-app-card": "In-App Card",
  "discord-embed": "Discord Embed",
  "telegram-bot": "Telegram Bot",
  "whatsapp-template": "WhatsApp Template",
};

export const CHANNEL_SHORT_BADGE: Record<TemplateFormat, string> = {
  html: "HTML",
  "push-payload": "PUSH",
  "plain-sms": "SMS",
  "in-app-card": "CARD",
  "discord-embed": "EMBED",
  "telegram-bot": "BOT",
  "whatsapp-template": "WA",
};

export const SUPPORTED_LANGUAGES: ReadonlyArray<{ code: string; label: string }> = [
  { code: "en", label: "English (EN)" },
  { code: "es", label: "Spanish (ES)" },
  { code: "de", label: "German (DE)" },
  { code: "fr", label: "French (FR)" },
  { code: "pt", label: "Portuguese (PT)" },
  { code: "ar", label: "Arabic (AR)" },
  { code: "ja", label: "Japanese (JA)" },
] as const;

export const TEMPLATE_CATEGORIES: ReadonlyArray<TemplateCategory> = [
  "Auth & Security",
  "Billing & Payouts",
  "Risk & Compliance",
  "Trading & Challenges",
  "Operations",
] as const;

export interface TemplateChannelConfig {
  // Email (HTML)
  preheader?: string;
  fromName?: string;
  replyTo?: string;
  plainTextFallback?: string;
  // Push
  deepLink?: string;
  priority?: "default" | "high";
  sound?: string;
  // SMS
  senderId?: string;
  optOutText?: string;
  // In-App
  severity?: "info" | "success" | "warning" | "critical";
  ctaLabel?: string;
  ctaUrl?: string;
  dismissible?: boolean;
  // Discord
  embedColor?: string;
  webhookUsername?: string;
  footerText?: string;
  // Telegram
  parseMode?: "HTML" | "MarkdownV2";
  // WhatsApp
  whatsappCategory?: "UTILITY" | "AUTHENTICATION" | "MARKETING";
  whatsappHeader?: string;
}

export interface TemplateRevision {
  version: number;
  savedAt: string;
  savedBy: string;
  note: string;
  subject: string;
  body: string;
  channelConfig: TemplateChannelConfig;
}

export interface NotificationTemplate {
  id: string;
  name: string;
  eventKey: string;
  category: TemplateCategory;
  channel: TemplateChannel;
  format: TemplateFormat;
  language: string;
  status: TemplateStatus;
  subject: string;
  body: string;
  variables: string[];
  channelConfig: TemplateChannelConfig;
  version: number;
  revisions: TemplateRevision[];
  updatedAt: string;
  sentCount: number;
}

export interface TemplateValidationIssue {
  level: "error" | "warning";
  message: string;
}

export interface SmsMetrics {
  length: number;
  encoding: "GSM-7" | "UCS-2";
  segmentLimit: number;
  multiPartLimit: number;
  segments: number;
  remaining: number;
}

export const SAMPLE_VARIABLES: Record<string, string> = {
  tenant_name: "Alpha Capital",
  user_name: "Alex Rivera",
  login_url: "https://portal.alphacapital.example/login",
  reset_url: "https://portal.alphacapital.example/reset?tok=demo9x",
  amount: "$4,250.00",
  currency: "USD",
  method: "USDT (TRC-20)",
  account_id: "AC-90421",
  account_url: "https://portal.alphacapital.example/accounts/AC-90421",
  payout_id: "PO-77219",
  risk_level: "HIGH (Daily DD 4.6%)",
  kyc_level: "Tier 2 Verified",
  error_reason: "Insufficient funds (card declined)",
  retry_url: "https://portal.alphacapital.example/billing/retry",
  severity: "CRITICAL",
  service: "execution-bridge-eu",
  message: "Latency spike detected at 420ms p95 across LP-2.",
  challenge_name: "$100K 2-Step Evaluation",
  account_size: "$100,000",
  profit_pct: "8.4",
  certificate_url: "https://portal.alphacapital.example/certificates/CERT-441",
  review_url: "https://admin.alphacapital.example/payouts/PO-77219",
  receipt_url: "https://portal.alphacapital.example/payouts/PO-77219/receipt",
  otp_code: "482910",
  support_email: "support@alphacapital.example",
};

const STORAGE_KEY = "pfaas:platform-admin:notification-templates:v2";
const MAX_REVISIONS = 15;

/* ------------------------------------------------------------------ */
/* Responsive Inline-CSS HTML Email Boilerplate Builder                */
/* ------------------------------------------------------------------ */

function wrapHtmlEmail(opts: {
  preheader: string;
  accentHex: string;
  badgeText: string;
  heading: string;
  contentHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}): string {
  const ctaBlock =
    opts.ctaLabel && opts.ctaUrl
      ? `<tr>
                <td style="padding:24px 0 8px;">
                  <a href="${opts.ctaUrl}" style="display:inline-block;background-color:${opts.accentHex};color:#ffffff;font-family:Inter,Arial,sans-serif;font-size:14px;font-weight:600;line-height:1;text-decoration:none;padding:13px 24px;border-radius:8px;">
                    ${opts.ctaLabel}
                  </a>
                </td>
              </tr>`
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>${opts.heading}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f5f2;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#181f1b;">
  <span style="display:none;max-height:0;overflow:hidden;opacity:0;">${opts.preheader}</span>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f5f2;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#ffffff;border:1px solid #e2e6df;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background-color:#15251d;padding:20px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="font-size:15px;font-weight:700;color:#ffffff;letter-spacing:-0.01em;">{{tenant_name}}</td>
                  <td align="right">
                    <span style="display:inline-block;background-color:${opts.accentHex};color:#ffffff;font-size:10px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;padding:4px 8px;border-radius:999px;">${opts.badgeText}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td>
                    <h1 style="margin:0 0 12px;font-size:21px;line-height:1.3;font-weight:700;color:#15251d;">${opts.heading}</h1>
                  </td>
                </tr>
                ${opts.contentHtml}
                ${ctaBlock}
              </table>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8f9f7;border-top:1px solid #e8ece5;padding:18px 28px;font-size:12px;line-height:1.5;color:#5d6b63;">
              ${opts.footerNote ?? "You are receiving this operational email from {{tenant_name}}. Need help? Contact {{support_email}}."}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/* ------------------------------------------------------------------ */
/* Pure Helper Functions                                               */
/* ------------------------------------------------------------------ */

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeHrefAttr(raw: string): string {
  return raw.replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function collectVariables(subject: string, body: string, config?: TemplateChannelConfig): string[] {
  const found = new Set<string>();
  const re = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
  const sources: string[] = [subject, body];
  if (config) {
    for (const val of Object.values(config)) {
      if (typeof val === "string") sources.push(val);
    }
  }
  for (const src of sources) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src)) !== null) {
      found.add(m[1]);
    }
  }
  return Array.from(found);
}

export function interpolateTemplate(
  text: string,
  vars: Record<string, string> = SAMPLE_VARIABLES,
): string {
  return text.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (match, key: string) =>
    key in vars ? vars[key] : match,
  );
}

export function interpolateHtmlTemplate(
  html: string,
  vars: Record<string, string> = SAMPLE_VARIABLES,
): string {
  // Replace inside href/src attribute values with attribute-safe escaping first
  const withAttrs = html.replace(
    /(href|src)\s*=\s*"([^"]*)"/gi,
    (_full, attr: string, val: string) => {
      const replaced = val.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (m, key: string) =>
        key in vars ? escapeHrefAttr(vars[key]) : m,
      );
      return `${attr}="${replaced}"`;
    },
  );
  // Replace remaining placeholders with HTML-escaped values
  return withAttrs.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (match, key: string) =>
    key in vars ? escapeHtml(vars[key]) : match,
  );
}

export function derivePlainTextFromHtml(html: string): string {
  return html
    .replace(/<head[\s\S]*?<\/head>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<span[^>]*opacity\s*:\s*0[^>]*>[\s\S]*?<\/span>/gi, "")
    .replace(/<\/(p|div|h1|h2|h3|h4|li|tr)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, "$2 ($1)")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const GSM7_REGEX =
  /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;

export function analyzeSmsMetrics(text: string): SmsMetrics {
  const isGsm7 = GSM7_REGEX.test(text);
  const encoding: "GSM-7" | "UCS-2" = isGsm7 ? "GSM-7" : "UCS-2";
  const segmentLimit = isGsm7 ? 160 : 70;
  const multiPartLimit = isGsm7 ? 153 : 67;
  const length = text.length;
  if (length === 0) {
    return {
      length: 0,
      encoding,
      segmentLimit,
      multiPartLimit,
      segments: 1,
      remaining: segmentLimit,
    };
  }
  if (length <= segmentLimit) {
    return {
      length,
      encoding,
      segmentLimit,
      multiPartLimit,
      segments: 1,
      remaining: segmentLimit - length,
    };
  }
  const segments = Math.ceil(length / multiPartLimit);
  return {
    length,
    encoding,
    segmentLimit,
    multiPartLimit,
    segments,
    remaining: segments * multiPartLimit - length,
  };
}

export function validateTemplateContent(
  tpl: Pick<NotificationTemplate, "channel" | "subject" | "body" | "channelConfig">,
): TemplateValidationIssue[] {
  const issues: TemplateValidationIssue[] = [];
  const cfg = tpl.channelConfig ?? {};

  if (tpl.channel === "email") {
    if (!tpl.subject.trim()) {
      issues.push({ level: "error", message: "Email subject line is required." });
    }
    if (!tpl.body.trim()) {
      issues.push({ level: "error", message: "HTML email body is required." });
    }
    if (/<script[\s>]/i.test(tpl.body)) {
      issues.push({
        level: "error",
        message: "Executable <script> tags are forbidden inside HTML email templates.",
      });
    }
    if (tpl.body.trim() && !/<[a-z][\s\S]*>/i.test(tpl.body)) {
      issues.push({
        level: "warning",
        message: "Email template should contain HTML markup (currently plain text).",
      });
    }
    if (!cfg.preheader?.trim()) {
      issues.push({
        level: "warning",
        message: "Add preheader text for stronger inbox preview open rates.",
      });
    }
  } else if (tpl.channel === "push") {
    if (!tpl.subject.trim()) {
      issues.push({ level: "error", message: "Push notification title is required." });
    }
    if (!tpl.body.trim()) {
      issues.push({ level: "error", message: "Push notification body is required." });
    }
    if (tpl.subject.length > 65) {
      issues.push({
        level: "warning",
        message: `Push title exceeds recommended 65 chars (${tpl.subject.length}/65).`,
      });
    }
    if (tpl.body.length > 240) {
      issues.push({
        level: "warning",
        message: `Push body exceeds recommended 240 chars (${tpl.body.length}/240).`,
      });
    }
  } else if (tpl.channel === "sms") {
    if (!tpl.body.trim()) {
      issues.push({ level: "error", message: "SMS message body is required." });
    }
    if (/<[a-z][^>]*>/i.test(tpl.body)) {
      issues.push({
        level: "error",
        message: "SMS templates must be plain text without HTML tags.",
      });
    }
    const smsText = cfg.optOutText?.trim()
      ? `${tpl.body}\n${cfg.optOutText.trim()}`
      : tpl.body;
    const metrics = analyzeSmsMetrics(smsText);
    if (metrics.segments > 1) {
      issues.push({
        level: "warning",
        message: `SMS spans ${metrics.segments} segments (${metrics.length} chars, ${metrics.encoding}).`,
      });
    }
    if (metrics.encoding === "UCS-2") {
      issues.push({
        level: "warning",
        message: "Non-GSM characters detected — switches SMS encoding to UCS-2 (70-char limit).",
      });
    }
  } else if (tpl.channel === "in-app") {
    if (!tpl.subject.trim()) {
      issues.push({ level: "error", message: "In-app card title is required." });
    }
    if (!tpl.body.trim()) {
      issues.push({ level: "error", message: "In-app card body is required." });
    }
    const hasLabel = Boolean(cfg.ctaLabel?.trim());
    const hasUrl = Boolean(cfg.ctaUrl?.trim());
    if (hasLabel !== hasUrl) {
      issues.push({
        level: "warning",
        message: "Provide both CTA label and CTA URL for in-app action buttons.",
      });
    }
  } else if (tpl.channel === "discord") {
    if (!tpl.subject.trim()) {
      issues.push({ level: "error", message: "Discord embed title is required." });
    }
    if (!tpl.body.trim()) {
      issues.push({ level: "error", message: "Discord embed description is required." });
    }
    if (tpl.body.length > 4096) {
      issues.push({
        level: "warning",
        message: `Discord embed description exceeds 4096 char limit (${tpl.body.length}).`,
      });
    }
    if (cfg.embedColor?.trim() && !/^#[0-9a-fA-F]{6}$/.test(cfg.embedColor.trim())) {
      issues.push({
        level: "warning",
        message: "Discord embed color must be a 6-digit hex value (e.g. #10b981).",
      });
    }
  } else if (tpl.channel === "telegram") {
    if (!tpl.body.trim()) {
      issues.push({ level: "error", message: "Telegram message text is required." });
    }
    if (
      (cfg.parseMode ?? "HTML") === "HTML" &&
      /<\/?(div|table|tr|td|p|html|body|head|style|script)\b/i.test(tpl.body)
    ) {
      issues.push({
        level: "warning",
        message:
          "Telegram HTML mode only supports inline tags (<b>, <i>, <u>, <s>, <code>, <pre>, <a>).",
      });
    }
  } else if (tpl.channel === "whatsapp") {
    if (!tpl.body.trim()) {
      issues.push({ level: "error", message: "WhatsApp template body is required." });
    }
    if ((cfg.whatsappHeader?.length ?? 0) > 60) {
      issues.push({
        level: "warning",
        message: `WhatsApp header exceeds 60 chars (${cfg.whatsappHeader?.length}/60).`,
      });
    }
    if ((cfg.footerText?.length ?? 0) > 60) {
      issues.push({
        level: "warning",
        message: `WhatsApp footer exceeds 60 chars (${cfg.footerText?.length}/60).`,
      });
    }
    if (tpl.body.length > 1024) {
      issues.push({
        level: "warning",
        message: `WhatsApp body exceeds 1024 chars (${tpl.body.length}/1024).`,
      });
    }
  }

  return issues;
}

export function buildStarterTemplate(
  channel: TemplateChannel,
  name = "Untitled Template",
): { subject: string; body: string; channelConfig: TemplateChannelConfig } {
  const safeHeading = name.trim() || "Notification Update";
  switch (channel) {
    case "email": {
      const body = wrapHtmlEmail({
        preheader: `${safeHeading} from {{tenant_name}}`,
        accentHex: "#1b6b4a",
        badgeText: "Notice",
        heading: safeHeading,
        contentHtml: `<tr>
                  <td style="font-size:14px;line-height:1.6;color:#2f3b35;">
                    <p style="margin:0 0 12px;">Hi {{user_name}},</p>
                    <p style="margin:0 0 12px;">This is an automated update from <strong>{{tenant_name}}</strong> regarding account <code style="background:#f1f4ef;padding:2px 6px;border-radius:4px;font-size:12px;">{{account_id}}</code>.</p>
                    <p style="margin:0;">Click below to view full details in your portal.</p>
                  </td>
                </tr>`,
        ctaLabel: "Open Portal",
        ctaUrl: "{{login_url}}",
      });
      return {
        subject: `${safeHeading} — {{tenant_name}}`,
        body,
        channelConfig: {
          preheader: `Update from {{tenant_name}} for {{user_name}}`,
          fromName: "{{tenant_name}}",
          replyTo: "{{support_email}}",
          plainTextFallback: derivePlainTextFromHtml(body),
        },
      };
    }
    case "push":
      return {
        subject: safeHeading,
        body: "{{tenant_name}}: Action available for account {{account_id}}.",
        channelConfig: {
          deepLink: "/accounts/{{account_id}}",
          priority: "default",
          sound: "default",
        },
      };
    case "sms":
      return {
        subject: "",
        body: "{{tenant_name}}: {{message}}",
        channelConfig: {
          senderId: "PFAAS",
          optOutText: "Reply STOP to opt out",
        },
      };
    case "in-app":
      return {
        subject: safeHeading,
        body: "Review the latest update for your {{tenant_name}} account ({{account_id}}).",
        channelConfig: {
          severity: "info",
          ctaLabel: "View Details",
          ctaUrl: "/accounts/{{account_id}}",
          dismissible: true,
        },
      };
    case "discord":
      return {
        subject: safeHeading,
        body: "**Service:** `{{service}}`\n**Detail:** {{message}}",
        channelConfig: {
          embedColor: "#1b6b4a",
          webhookUsername: "PFaaS Ops Bot",
          footerText: "PFaaS Control Plane · {{tenant_name}}",
        },
      };
    case "telegram":
      return {
        subject: "",
        body: `<b>${safeHeading}</b>\n\nTenant: <code>{{tenant_name}}</code>\nDetail: {{message}}`,
        channelConfig: {
          parseMode: "HTML",
          ctaLabel: "Open Console",
          ctaUrl: "{{review_url}}",
        },
      };
    case "whatsapp":
      return {
        subject: "",
        body: "Hi {{user_name}}, {{tenant_name}} has an update for account {{account_id}}: {{message}}",
        channelConfig: {
          whatsappCategory: "UTILITY",
          whatsappHeader: safeHeading.slice(0, 60),
          footerText: "Automated alert · {{tenant_name}}",
          ctaLabel: "View Update",
          ctaUrl: "{{login_url}}",
        },
      };
  }
}

export function buildChannelPayloadPreview(
  tpl: Pick<
    NotificationTemplate,
    "id" | "name" | "eventKey" | "channel" | "format" | "language" | "subject" | "body" | "channelConfig"
  >,
  vars: Record<string, string> = SAMPLE_VARIABLES,
): string {
  const cfg = tpl.channelConfig ?? {};
  const subj = interpolateTemplate(tpl.subject, vars);
  const body =
    tpl.channel === "email"
      ? interpolateHtmlTemplate(tpl.body, vars)
      : interpolateTemplate(tpl.body, vars);

  if (tpl.channel === "email") {
    const textFallback = interpolateTemplate(
      cfg.plainTextFallback?.trim() || derivePlainTextFromHtml(tpl.body),
      vars,
    );
    return JSON.stringify(
      {
        channel: "email",
        format: "html",
        event: tpl.eventKey,
        locale: tpl.language,
        from: `${interpolateTemplate(cfg.fromName || "{{tenant_name}}", vars)} <no-reply@platform.local>`,
        replyTo: interpolateTemplate(cfg.replyTo || "{{support_email}}", vars),
        subject: subj,
        headers: {
          "X-Preheader": interpolateTemplate(cfg.preheader || "", vars),
          "X-Template-Id": tpl.id,
        },
        htmlBytes: body.length,
        htmlPreview: `${body.slice(0, 240)}${body.length > 240 ? "…" : ""}`,
        text: textFallback,
      },
      null,
      2,
    );
  }
  if (tpl.channel === "push") {
    return JSON.stringify(
      {
        channel: "push",
        format: "push-payload",
        event: tpl.eventKey,
        notification: { title: subj, body },
        data: { deepLink: interpolateTemplate(cfg.deepLink || "/", vars), templateId: tpl.id },
        apns: { payload: { aps: { sound: cfg.sound || "default" } } },
        android: { priority: cfg.priority === "high" ? "HIGH" : "NORMAL" },
      },
      null,
      2,
    );
  }
  if (tpl.channel === "sms") {
    const combined = cfg.optOutText?.trim() ? `${body}\n${cfg.optOutText.trim()}` : body;
    return JSON.stringify(
      {
        channel: "sms",
        format: "plain-sms",
        event: tpl.eventKey,
        senderId: cfg.senderId || "PFAAS",
        body: combined,
        metrics: analyzeSmsMetrics(combined),
      },
      null,
      2,
    );
  }
  if (tpl.channel === "in-app") {
    return JSON.stringify(
      {
        channel: "in-app",
        format: "in-app-card",
        event: tpl.eventKey,
        severity: cfg.severity || "info",
        title: subj,
        body,
        dismissible: cfg.dismissible ?? true,
        action: cfg.ctaLabel
          ? { label: cfg.ctaLabel, url: interpolateTemplate(cfg.ctaUrl || "/", vars) }
          : null,
      },
      null,
      2,
    );
  }
  if (tpl.channel === "discord") {
    const hex = (cfg.embedColor || "#1b6b4a").replace("#", "");
    const colorInt = Number.parseInt(hex, 16);
    return JSON.stringify(
      {
        username: cfg.webhookUsername || "PFaaS Ops Bot",
        embeds: [
          {
            title: subj,
            description: body,
            color: Number.isFinite(colorInt) ? colorInt : 1796938,
            footer: { text: interpolateTemplate(cfg.footerText || "", vars) },
          },
        ],
      },
      null,
      2,
    );
  }
  if (tpl.channel === "telegram") {
    return JSON.stringify(
      {
        method: "sendMessage",
        parse_mode: cfg.parseMode || "HTML",
        text: body,
        reply_markup: cfg.ctaLabel
          ? {
              inline_keyboard: [
                [{ text: cfg.ctaLabel, url: interpolateTemplate(cfg.ctaUrl || "/", vars) }],
              ],
            }
          : undefined,
      },
      null,
      2,
    );
  }
  return JSON.stringify(
    {
      messaging_product: "whatsapp",
      type: "template",
      category: cfg.whatsappCategory || "UTILITY",
      template: {
        name: tpl.eventKey.replace(/\./g, "_"),
        language: { code: tpl.language },
        components: [
          cfg.whatsappHeader
            ? { type: "HEADER", format: "TEXT", text: interpolateTemplate(cfg.whatsappHeader, vars) }
            : null,
          { type: "BODY", text: body },
          cfg.footerText
            ? { type: "FOOTER", text: interpolateTemplate(cfg.footerText, vars) }
            : null,
          cfg.ctaLabel
            ? {
                type: "BUTTONS",
                buttons: [
                  {
                    type: "URL",
                    text: cfg.ctaLabel,
                    url: interpolateTemplate(cfg.ctaUrl || "/", vars),
                  },
                ],
              }
            : null,
        ].filter(Boolean),
      },
    },
    null,
    2,
  );
}

/* ------------------------------------------------------------------ */
/* Seed Catalog — 12 Channel-Typed Templates Across All 7 Channels     */
/* ------------------------------------------------------------------ */

function seedTemplate(
  raw: Omit<NotificationTemplate, "format" | "variables" | "revisions" | "version">,
): NotificationTemplate {
  const format = CHANNEL_FORMAT_MAP[raw.channel];
  const variables = collectVariables(raw.subject, raw.body, raw.channelConfig);
  return {
    ...raw,
    format,
    variables,
    version: 1,
    revisions: [
      {
        version: 1,
        savedAt: raw.updatedAt,
        savedBy: "Platform Ops",
        note: "Initial baseline template",
        subject: raw.subject,
        body: raw.body,
        channelConfig: { ...raw.channelConfig },
      },
    ],
  };
}

function buildSeed(): NotificationTemplate[] {
  const welcomeEnHtml = wrapHtmlEmail({
    preheader: "Your {{tenant_name}} portal account is live and ready.",
    accentHex: "#1b6b4a",
    badgeText: "Welcome",
    heading: "Welcome to {{tenant_name}}, {{user_name}}!",
    contentHtml: `<tr>
                  <td style="font-size:14px;line-height:1.6;color:#2f3b35;">
                    <p style="margin:0 0 12px;">Your trading portal account on <strong>{{tenant_name}}</strong> has been provisioned and is ready to use.</p>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f6f8f5;border:1px solid #e3e8df;border-radius:8px;margin:16px 0;">
                      <tr>
                        <td style="padding:12px 16px;font-size:13px;color:#4a5850;">Account Reference</td>
                        <td align="right" style="padding:12px 16px;font-family:monospace;font-size:13px;font-weight:700;color:#15251d;">{{account_id}}</td>
                      </tr>
                    </table>
                    <p style="margin:0;">Sign in below to complete onboarding, review challenge rules, and launch your workspace.</p>
                  </td>
                </tr>`,
    ctaLabel: "Open Trader Portal",
    ctaUrl: "{{login_url}}",
  });

  const welcomeEsHtml = wrapHtmlEmail({
    preheader: "Tu cuenta en {{tenant_name}} ya está activa.",
    accentHex: "#1b6b4a",
    badgeText: "Bienvenido",
    heading: "¡Bienvenido a {{tenant_name}}, {{user_name}}!",
    contentHtml: `<tr>
                  <td style="font-size:14px;line-height:1.6;color:#2f3b35;">
                    <p style="margin:0 0 12px;">Tu cuenta en <strong>{{tenant_name}}</strong> ha sido activada y está lista para operar.</p>
                    <p style="margin:0;">Usa el botón inferior para iniciar sesión en tu panel y revisar tu progreso.</p>
                  </td>
                </tr>`,
    ctaLabel: "Acceder al Portal",
    ctaUrl: "{{login_url}}",
    footerNote: "Recibes este correo de {{tenant_name}}. Soporte: {{support_email}}.",
  });

  const resetHtml = wrapHtmlEmail({
    preheader: "Use this secure link within 30 minutes to reset your password.",
    accentHex: "#b45309",
    badgeText: "Security",
    heading: "Reset your password",
    contentHtml: `<tr>
                  <td style="font-size:14px;line-height:1.6;color:#2f3b35;">
                    <p style="margin:0 0 12px;">Hi {{user_name}},</p>
                    <p style="margin:0 0 14px;">We received a request to reset your password for <strong>{{tenant_name}}</strong>.</p>
                    <div style="background-color:#fffbeb;border:1px solid #fcd34d;border-radius:8px;padding:12px 14px;font-size:13px;color:#78350f;">
                      <strong>Security notice:</strong> This link expires in <strong>30 minutes</strong>. If you did not request this reset, you can safely ignore this email.
                    </div>
                  </td>
                </tr>`,
    ctaLabel: "Reset Password",
    ctaUrl: "{{reset_url}}",
  });

  const dunningHtml = wrapHtmlEmail({
    preheader: "Action required: retry your payment of {{amount}}.",
    accentHex: "#be123c",
    badgeText: "Billing Alert",
    heading: "Payment failed — action needed",
    contentHtml: `<tr>
                  <td style="font-size:14px;line-height:1.6;color:#2f3b35;">
                    <p style="margin:0 0 12px;">Hi {{user_name}},</p>
                    <p style="margin:0 0 14px;">We could not process your recent payment on <strong>{{tenant_name}}</strong>.</p>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#fff1f2;border:1px solid #fecdd3;border-radius:8px;margin:14px 0;">
                      <tr>
                        <td style="padding:10px 14px;font-size:13px;color:#881337;">Amount due</td>
                        <td align="right" style="padding:10px 14px;font-family:monospace;font-size:13px;font-weight:700;color:#881337;">{{amount}} {{currency}}</td>
                      </tr>
                      <tr>
                        <td style="padding:10px 14px;border-top:1px solid #fecdd3;font-size:13px;color:#881337;">Reason</td>
                        <td align="right" style="padding:10px 14px;border-top:1px solid #fecdd3;font-size:13px;color:#881337;">{{error_reason}}</td>
                      </tr>
                    </table>
                    <p style="margin:0;">Please retry using an updated payment method to avoid service interruption.</p>
                  </td>
                </tr>`,
    ctaLabel: "Retry Payment",
    ctaUrl: "{{retry_url}}",
  });

  const challengePassedHtml = wrapHtmlEmail({
    preheader: "Congratulations! You passed {{challenge_name}} with +{{profit_pct}}% return.",
    accentHex: "#047857",
    badgeText: "Passed",
    heading: "You passed {{challenge_name}}!",
    contentHtml: `<tr>
                  <td style="font-size:14px;line-height:1.6;color:#2f3b35;">
                    <p style="margin:0 0 14px;">Outstanding discipline, {{user_name}}. You have met all evaluation objectives on <strong>{{tenant_name}}</strong>.</p>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#ecfdf5;border:1px solid #a7f3d0;border-radius:8px;margin:14px 0;">
                      <tr>
                        <td align="center" width="50%" style="padding:14px;border-right:1px solid #a7f3d0;">
                          <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#065f46;">Account Size</div>
                          <div style="font-family:monospace;font-size:18px;font-weight:700;color:#064e3b;margin-top:4px;">{{account_size}}</div>
                        </td>
                        <td align="center" width="50%" style="padding:14px;">
                          <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#065f46;">Verified Profit</div>
                          <div style="font-family:monospace;font-size:18px;font-weight:700;color:#064e3b;margin-top:4px;">+{{profit_pct}}%</div>
                        </td>
                      </tr>
                    </table>
                    <p style="margin:0;">Your official certificate is ready for download and funded activation is underway.</p>
                  </td>
                </tr>`,
    ctaLabel: "Download Certificate",
    ctaUrl: "{{certificate_url}}",
  });

  return [
    seedTemplate({
      id: "tpl-001",
      name: "Welcome Email",
      eventKey: "user.welcome",
      category: "Auth & Security",
      channel: "email",
      language: "en",
      status: "active",
      subject: "Welcome to {{tenant_name}}, {{user_name}}!",
      body: welcomeEnHtml,
      channelConfig: {
        preheader: "Your {{tenant_name}} portal account is live and ready.",
        fromName: "{{tenant_name}}",
        replyTo: "{{support_email}}",
        plainTextFallback: derivePlainTextFromHtml(welcomeEnHtml),
      },
      updatedAt: "2026-10-05T10:00:00Z",
      sentCount: 12480,
    }),
    seedTemplate({
      id: "tpl-002",
      name: "Welcome Email (ES)",
      eventKey: "user.welcome",
      category: "Auth & Security",
      channel: "email",
      language: "es",
      status: "active",
      subject: "Bienvenido a {{tenant_name}}, {{user_name}}",
      body: welcomeEsHtml,
      channelConfig: {
        preheader: "Tu cuenta en {{tenant_name}} ya está activa.",
        fromName: "{{tenant_name}}",
        replyTo: "{{support_email}}",
        plainTextFallback: derivePlainTextFromHtml(welcomeEsHtml),
      },
      updatedAt: "2026-10-05T10:05:00Z",
      sentCount: 3420,
    }),
    seedTemplate({
      id: "tpl-003",
      name: "Password Reset",
      eventKey: "auth.password_reset",
      category: "Auth & Security",
      channel: "email",
      language: "en",
      status: "active",
      subject: "Reset your password",
      body: resetHtml,
      channelConfig: {
        preheader: "Use this secure link within 30 minutes to reset your password.",
        fromName: "{{tenant_name}} Security",
        replyTo: "{{support_email}}",
        plainTextFallback: derivePlainTextFromHtml(resetHtml),
      },
      updatedAt: "2026-09-28T14:00:00Z",
      sentCount: 8750,
    }),
    seedTemplate({
      id: "tpl-004",
      name: "Payout Processed",
      eventKey: "payout.processed",
      category: "Billing & Payouts",
      channel: "push",
      language: "en",
      status: "active",
      subject: "Payout Sent — {{amount}}",
      body: "Your payout of {{amount}} {{currency}} has been processed via {{method}}.",
      channelConfig: {
        deepLink: "/payouts/{{payout_id}}",
        priority: "high",
        sound: "payout_chime",
      },
      updatedAt: "2026-10-02T09:30:00Z",
      sentCount: 2140,
    }),
    seedTemplate({
      id: "tpl-005",
      name: "Risk Breach Alert",
      eventKey: "risk.breach_alert",
      category: "Risk & Compliance",
      channel: "sms",
      language: "en",
      status: "active",
      subject: "",
      body: "{{tenant_name}}: risk breach on {{account_id}}. Level {{risk_level}}. Action required.",
      channelConfig: {
        senderId: "PFAAS",
        optOutText: "Reply STOP to opt out",
      },
      updatedAt: "2026-09-20T16:45:00Z",
      sentCount: 890,
    }),
    seedTemplate({
      id: "tpl-006",
      name: "KYC Approved",
      eventKey: "kyc.approved",
      category: "Risk & Compliance",
      channel: "in-app",
      language: "en",
      status: "active",
      subject: "Identity Verification Approved",
      body: "Your verification ({{kyc_level}}) is approved. You can now access live payouts and full account limits.",
      channelConfig: {
        severity: "success",
        ctaLabel: "Open Trading Desk",
        ctaUrl: "/accounts/{{account_id}}",
        dismissible: true,
      },
      updatedAt: "2026-10-01T11:00:00Z",
      sentCount: 5610,
    }),
    seedTemplate({
      id: "tpl-007",
      name: "Billing Failed (Dunning)",
      eventKey: "billing.dunning_failed",
      category: "Billing & Payouts",
      channel: "email",
      language: "en",
      status: "draft",
      subject: "Payment failed — action needed",
      body: dunningHtml,
      channelConfig: {
        preheader: "Action required: retry your payment of {{amount}}.",
        fromName: "{{tenant_name}} Billing",
        replyTo: "{{support_email}}",
        plainTextFallback: derivePlainTextFromHtml(dunningHtml),
      },
      updatedAt: "2026-10-07T18:20:00Z",
      sentCount: 0,
    }),
    seedTemplate({
      id: "tpl-008",
      name: "Discord Ops Alert",
      eventKey: "ops.incident_alert",
      category: "Operations",
      channel: "discord",
      language: "en",
      status: "disabled",
      subject: "[{{severity}}] {{service}}",
      body: "**Incident Detail:** {{message}}\n**Tenant Scope:** `{{tenant_name}}`\n**Action:** Open incident bridge and verify LP health.",
      channelConfig: {
        embedColor: "#ef4444",
        webhookUsername: "PFaaS Ops Bot",
        footerText: "PFaaS Control Plane · {{tenant_name}}",
      },
      updatedAt: "2026-08-15T08:00:00Z",
      sentCount: 430,
    }),
    seedTemplate({
      id: "tpl-009",
      name: "Challenge Passed Certificate",
      eventKey: "challenge.passed",
      category: "Trading & Challenges",
      channel: "email",
      language: "en",
      status: "active",
      subject: "Congratulations! You passed {{challenge_name}}",
      body: challengePassedHtml,
      channelConfig: {
        preheader: "You passed {{challenge_name}} with +{{profit_pct}}% verified profit.",
        fromName: "{{tenant_name}}",
        replyTo: "{{support_email}}",
        plainTextFallback: derivePlainTextFromHtml(challengePassedHtml),
      },
      updatedAt: "2026-11-12T12:10:00Z",
      sentCount: 4120,
    }),
    seedTemplate({
      id: "tpl-010",
      name: "Telegram Risk & Payout Bot",
      eventKey: "payout.requested",
      category: "Operations",
      channel: "telegram",
      language: "en",
      status: "active",
      subject: "",
      body: "<b>Payout Review Requested</b>\n\nFirm: <code>{{tenant_name}}</code>\nTrader: {{user_name}}\nAmount: <b>{{amount}} {{currency}}</b> ({{method}})\nRef: <code>{{payout_id}}</code>",
      channelConfig: {
        parseMode: "HTML",
        ctaLabel: "Review Payout",
        ctaUrl: "{{review_url}}",
      },
      updatedAt: "2026-11-18T09:15:00Z",
      sentCount: 1680,
    }),
    seedTemplate({
      id: "tpl-011",
      name: "WhatsApp Payout Confirmation",
      eventKey: "payout.settled",
      category: "Billing & Payouts",
      channel: "whatsapp",
      language: "en",
      status: "active",
      subject: "",
      body: "Hi {{user_name}}, your {{tenant_name}} payout of {{amount}} {{currency}} via {{method}} has settled. Ref: {{payout_id}}.",
      channelConfig: {
        whatsappCategory: "UTILITY",
        whatsappHeader: "Payout Dispatched",
        footerText: "Automated receipt · {{tenant_name}}",
        ctaLabel: "View Receipt",
        ctaUrl: "{{receipt_url}}",
      },
      updatedAt: "2026-11-22T15:40:00Z",
      sentCount: 2940,
    }),
    seedTemplate({
      id: "tpl-012",
      name: "2FA Verification Code",
      eventKey: "auth.otp_code",
      category: "Auth & Security",
      channel: "sms",
      language: "en",
      status: "active",
      subject: "",
      body: "{{tenant_name}} code: {{otp_code}}. Valid for 10 min. Never share this code.",
      channelConfig: {
        senderId: "PFAAS-AUTH",
        optOutText: "",
      },
      updatedAt: "2026-12-01T08:00:00Z",
      sentCount: 15890,
    }),
  ];
}

const SEED: NotificationTemplate[] = buildSeed();

function load(): NotificationTemplate[] {
  if (typeof window === "undefined") return SEED;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return SEED;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return SEED;
    return parsed.map((item) => {
      const tpl = item as NotificationTemplate;
      return {
        ...tpl,
        format: tpl.format ?? CHANNEL_FORMAT_MAP[tpl.channel] ?? "html",
        eventKey: tpl.eventKey ?? "general.notification",
        category: tpl.category ?? "Operations",
        channelConfig: tpl.channelConfig ?? {},
        version: typeof tpl.version === "number" ? tpl.version : 1,
        revisions: Array.isArray(tpl.revisions) ? tpl.revisions : [],
      };
    });
  } catch {
    return SEED;
  }
}

function persist(next: NotificationTemplate[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* quota — state stays in memory for this session */
  }
}

let templates: NotificationTemplate[] = load();

export function listTemplates(): NotificationTemplate[] {
  return templates;
}

function commit(next: NotificationTemplate[]) {
  templates = next;
  persist(templates);
  emit();
}

export function resetNotificationTemplatesForTests(): void {
  templates = buildSeed();
  persist(templates);
  emit();
}

/** Save an edited template (increments version, records revision + audit). */
export function saveTemplate(
  id: string,
  patch: {
    body?: string;
    subject?: string;
    name?: string;
    eventKey?: string;
    category?: TemplateCategory;
    status?: TemplateStatus;
    language?: string;
    channelConfig?: TemplateChannelConfig;
  },
  actor = "operator",
  note?: string,
): NotificationTemplate | undefined {
  const target = templates.find((t) => t.id === id);
  if (!target) return undefined;
  const nextSubject = patch.subject !== undefined ? patch.subject : target.subject;
  const nextBody = patch.body !== undefined ? patch.body : target.body;
  const nextConfig: TemplateChannelConfig =
    patch.channelConfig !== undefined
      ? { ...target.channelConfig, ...patch.channelConfig }
      : target.channelConfig;
  const nextVersion = target.version + 1;
  const savedAt = new Date().toISOString();
  const revision: TemplateRevision = {
    version: nextVersion,
    savedAt,
    savedBy: actor,
    note: note?.trim() || `Updated ${CHANNEL_FORMAT_LABELS[target.format]}`,
    subject: nextSubject,
    body: nextBody,
    channelConfig: { ...nextConfig },
  };
  const next: NotificationTemplate = {
    ...target,
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.eventKey !== undefined ? { eventKey: patch.eventKey } : {}),
    ...(patch.category !== undefined ? { category: patch.category } : {}),
    ...(patch.status !== undefined ? { status: patch.status } : {}),
    ...(patch.language !== undefined ? { language: patch.language } : {}),
    subject: nextSubject,
    body: nextBody,
    channelConfig: nextConfig,
    variables: collectVariables(nextSubject, nextBody, nextConfig),
    version: nextVersion,
    revisions: [revision, ...target.revisions].slice(0, MAX_REVISIONS),
    updatedAt: savedAt,
  };
  commit(templates.map((t) => (t.id === id ? next : t)));
  recordAudit({
    actor,
    action: "template.save",
    target: id,
    detail: `Saved "${next.name}" (${next.channel}/${next.format}/${next.language}) v${next.version} — status ${next.status}`,
    severity: "info",
  });
  return next;
}

/** Restore a previous revision snapshot as a new version (persists + audits). */
export function restoreTemplateRevision(
  id: string,
  revisionVersion: number,
  actor = "operator",
): NotificationTemplate | undefined {
  const target = templates.find((t) => t.id === id);
  if (!target) return undefined;
  const rev = target.revisions.find((r) => r.version === revisionVersion);
  if (!rev) return undefined;
  const nextVersion = target.version + 1;
  const savedAt = new Date().toISOString();
  const restoredRev: TemplateRevision = {
    version: nextVersion,
    savedAt,
    savedBy: actor,
    note: `Restored from v${revisionVersion}`,
    subject: rev.subject,
    body: rev.body,
    channelConfig: { ...rev.channelConfig },
  };
  const next: NotificationTemplate = {
    ...target,
    subject: rev.subject,
    body: rev.body,
    channelConfig: { ...rev.channelConfig },
    variables: collectVariables(rev.subject, rev.body, rev.channelConfig),
    version: nextVersion,
    revisions: [restoredRev, ...target.revisions].slice(0, MAX_REVISIONS),
    updatedAt: savedAt,
  };
  commit(templates.map((t) => (t.id === id ? next : t)));
  recordAudit({
    actor,
    action: "template.restore",
    target: id,
    detail: `Restored "${next.name}" to v${revisionVersion} (saved as v${nextVersion})`,
    severity: "warning",
  });
  return next;
}

/** Transition template status (active | draft | disabled). */
export function setTemplateStatus(
  id: string,
  status: TemplateStatus,
  actor = "operator",
  reason?: string,
): NotificationTemplate | undefined {
  const target = templates.find((t) => t.id === id);
  if (!target) return undefined;
  const next: NotificationTemplate = { ...target, status, updatedAt: new Date().toISOString() };
  commit(templates.map((t) => (t.id === id ? next : t)));
  recordAudit({
    actor,
    action: `template.${status}`,
    target: id,
    detail: `Set "${target.name}" status from ${target.status} to ${status}${reason ? ` · Reason: ${reason}` : ""}`,
    severity: status === "disabled" ? "warning" : "info",
  });
  return next;
}

/** Delete a template (persists + audits). */
export function deleteTemplate(id: string, actor = "operator", reason?: string): boolean {
  const target = templates.find((t) => t.id === id);
  if (!target) return false;
  commit(templates.filter((t) => t.id !== id));
  recordAudit({
    actor,
    action: "template.delete",
    target: id,
    detail: `Deleted template "${target.name}" (${target.channel}/${target.language})${reason ? ` · Reason: ${reason}` : ""}`,
    severity: "warning",
  });
  return true;
}

/** Dispatch a test message (persists an audit row). */
export function sendTestTemplate(
  id: string,
  actor = "operator",
  recipient?: string,
): NotificationTemplate | undefined {
  const target = templates.find((t) => t.id === id);
  if (!target) return undefined;
  recordAudit({
    actor,
    action: "template.test_send",
    target: id,
    detail: `Test ${target.channel} (${target.format}) dispatched for "${target.name}"${recipient ? ` to ${recipient}` : ""}`,
    severity: "info",
  });
  return target;
}

/** Duplicate a template as a draft (persists + audits). */
export function duplicateTemplate(id: string, actor = "operator"): NotificationTemplate | undefined {
  const source = templates.find((t) => t.id === id);
  if (!source) return undefined;
  const now = new Date().toISOString();
  const copy: NotificationTemplate = {
    ...source,
    id: `tpl-${Date.now().toString(36)}`,
    name: `${source.name} (copy)`,
    status: "draft",
    channelConfig: { ...source.channelConfig },
    version: 1,
    revisions: [
      {
        version: 1,
        savedAt: now,
        savedBy: actor,
        note: `Duplicated from "${source.name}"`,
        subject: source.subject,
        body: source.body,
        channelConfig: { ...source.channelConfig },
      },
    ],
    sentCount: 0,
    updatedAt: now,
  };
  commit([copy, ...templates]);
  recordAudit({
    actor,
    action: "template.duplicate",
    target: copy.id,
    detail: `Duplicated "${source.name}" to "${copy.name}" as draft`,
    severity: "info",
  });
  return copy;
}

/** Create a new channel-typed template (persists + audits). */
export function createTemplate(
  input: {
    name: string;
    channel: TemplateChannel;
    eventKey?: string;
    category?: TemplateCategory;
    language?: string;
    subject?: string;
    body?: string;
    channelConfig?: TemplateChannelConfig;
    status?: TemplateStatus;
  },
  actor = "operator",
): NotificationTemplate {
  const starter = buildStarterTemplate(input.channel, input.name);
  const subject = input.subject !== undefined ? input.subject : starter.subject;
  const body = input.body !== undefined ? input.body : starter.body;
  const channelConfig =
    input.channelConfig !== undefined
      ? { ...starter.channelConfig, ...input.channelConfig }
      : starter.channelConfig;
  const now = new Date().toISOString();
  const format = CHANNEL_FORMAT_MAP[input.channel];
  const eventKey =
    input.eventKey?.trim() ||
    input.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ".")
      .replace(/^\.+|\.+$/g, "") ||
    "custom.event";

  const tpl: NotificationTemplate = {
    id: `tpl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    name: input.name.trim(),
    eventKey,
    category: input.category ?? "Operations",
    channel: input.channel,
    format,
    language: input.language ?? "en",
    status: input.status ?? "draft",
    subject,
    body,
    variables: collectVariables(subject, body, channelConfig),
    channelConfig,
    version: 1,
    revisions: [
      {
        version: 1,
        savedAt: now,
        savedBy: actor,
        note: `Created as ${CHANNEL_FORMAT_LABELS[format]}`,
        subject,
        body,
        channelConfig: { ...channelConfig },
      },
    ],
    updatedAt: now,
    sentCount: 0,
  };
  commit([tpl, ...templates]);
  recordAudit({
    actor,
    action: "template.create",
    target: tpl.id,
    detail: `Created ${tpl.channel} (${tpl.format}) template "${tpl.name}" [${tpl.eventKey}/${tpl.language}] as ${tpl.status}`,
    severity: "info",
  });
  return tpl;
}

/* ------------------------------------------------------------------ */

const listeners = new Set<() => void>();
let version = 0;
function emit() {
  version += 1;
  listeners.forEach((l) => l());
}

/** Subscribe the calling component to template mutations. */
export function useTemplatesVersion(): number {
  const [v, setV] = useState(version);
  useEffect(() => {
    const l = () => setV(version);
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        templates = load();
        emit();
      }
    };
    listeners.add(l);
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(l);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return v;
}
