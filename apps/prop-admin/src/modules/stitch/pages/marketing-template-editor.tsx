"use client";

/**
 * Template Editor (Marketing-local) — Stitch conversion (view-id: `marketing-template-editor`)
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { usePlatform } from "@/lib/platform/platform-context";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";

type TemplateFilter = "All" | "Welcome" | "Promotional" | "Re-engagement" | "Lifecycle";
type PreviewViewport = "inbox" | "desktop" | "mobile";
type TokenTarget = "subject" | "preheader" | "body";
type TokenCategory = "all" | "trader" | "challenge" | "financial" | "compliance";

interface MergeTokenDef {
  token: string;
  label: string;
  description: string;
  preview: string;
  fallback: string;
  category: Exclude<TokenCategory, "all">;
}

interface EmailTemplateRecord {
  id: string;
  name: string;
  badge: string;
  filterGroup: Exclude<TemplateFilter, "All">;
  category: string;
  status: "Published" | "Draft";
  updatedLabel: string;
  metricLabel: string;
  subject: string;
  preheader: string;
  bodyMarkup: string;
  tokens: string[];
  complianceFooter: boolean;
  senderName: string;
  fromEmail: string;
  replyTo: string;
  ctaLabel: string;
  tone: "primary" | "tertiary" | "secondary";
}

const MERGE_TOKENS: MergeTokenDef[] = [
  {
    token: "{{first_name}}",
    label: "Trader First Name",
    description: "Recipient's legal first name extracted from Sumsub KYC verification.",
    preview: "Elena",
    fallback: "Trader",
    category: "trader",
  },
  {
    token: "{{challenge_name}}",
    label: "Challenge / Evaluation Program",
    description: "Active evaluation type and tier title assigned to account.",
    preview: "Two-Phase 100k Challenge",
    fallback: "Evaluation Challenge",
    category: "challenge",
  },
  {
    token: "{{trader_tier}}",
    label: "Trader Allocation Tier",
    description: "Account tier status (Phase 1, Phase 2, Funded Scalper, or VIP Platinum).",
    preview: "Phase 2 Master",
    fallback: "Funded Trader",
    category: "trader",
  },
  {
    token: "{{payout_amount}}",
    label: "Approved Payout Amount",
    description: "Latest approved net profit share disbursement amount in USD.",
    preview: "$14,890.00 USD",
    fallback: "$0.00",
    category: "financial",
  },
  {
    token: "{{payout_date}}",
    label: "Payout Settlement Date",
    description: "Estimated or actual settlement date of the payout disbursement batch.",
    preview: "May 22, 2025",
    fallback: "the scheduled payout date",
    category: "financial",
  },
  {
    token: "{{support_email}}",
    label: "Desk Support Contact",
    description: "Assigned prop desk routing email for dedicated trader inquiry escalations.",
    preview: "ops@terradesk.com",
    fallback: "support@terradesk.com",
    category: "compliance",
  },
  {
    token: "{{unsubscribe_url}}",
    label: "One-Click Unsubscribe Link",
    description: "RFC-8058 compliant cryptographic direct unsubscribe webhook URL.",
    preview: "https://auth.terradesk.com/unsub",
    fallback: "Mandatory",
    category: "compliance",
  },
];

const INITIAL_TEMPLATES: EmailTemplateRecord[] = [
  {
    id: "TMP-2025-09",
    name: "Phase 1 Passed — Unlock Funded Tier",
    badge: "Phase-Passed",
    filterGroup: "Lifecycle",
    category: "Phase-Passed",
    status: "Published",
    updatedLabel: "Updated 2h ago · 34.2k Sent",
    metricLabel: "Open Rate: 59.2%",
    subject: "Congratulations {{first_name}}! You passed {{challenge_name}} Phase 1 🎉",
    preheader: "Your Phase 2 credentials are ready. Review your pass metrics and claim your funded scaling status.",
    bodyMarkup:
      "<p>Hello {{first_name}},</p>\n<p>Outstanding trading performance! Our automated risk blotter has verified that your account <strong>MT5-882049</strong> has successfully satisfied all profit target and maximum drawdown criteria for the {{challenge_name}}.</p>\n<p>Assigned Tier: <strong>{{trader_tier}}</strong> · Eligible Allocation Payout Cap: <strong>{{payout_amount}}</strong></p>\n<p>Click below to verify your legal documentation and activate your live Phase 2 trading server access immediately.</p>\n<p>Need assistance? Contact our round-the-clock desk at {{support_email}}.</p>",
    tokens: [
      "{{first_name}}",
      "{{challenge_name}}",
      "{{trader_tier}}",
      "{{payout_amount}}",
      "{{support_email}}",
      "{{unsubscribe_url}}",
    ],
    complianceFooter: true,
    senderName: "TerraDesk Treasury",
    fromEmail: "ops@terradesk.com",
    replyTo: "support@terradesk.com",
    ctaLabel: "Activate Phase 2 Account",
    tone: "primary",
  },
  {
    id: "TMP-2025-12",
    name: "Summer Scalper 50% Reset Promo",
    badge: "Promotional",
    filterGroup: "Promotional",
    category: "Promotions",
    status: "Published",
    updatedLabel: "Updated May 14 · 5 Merge Fields",
    metricLabel: "CTR: 18.4%",
    subject: "{{first_name}}, reset {{challenge_name}} today with 50% fee credit",
    preheader: "Use code SCALPSUMMER within 48 hours to preserve your historical leaderboard rank.",
    bodyMarkup:
      "<p>Hi {{first_name}},</p>\n<p>Ready for another disciplined run on {{challenge_name}}? Apply voucher <strong>SCALPSUMMER</strong> at checkout for an instant 50% account reset fee reduction.</p>\n<p>Questions? Reach out to {{support_email}} anytime.</p>",
    tokens: ["{{first_name}}", "{{challenge_name}}", "{{support_email}}", "{{unsubscribe_url}}"],
    complianceFooter: true,
    senderName: "TerraDesk Growth Desk",
    fromEmail: "campaigns@terradesk.com",
    replyTo: "support@terradesk.com",
    ctaLabel: "Claim 50% Reset Offer",
    tone: "tertiary",
  },
  {
    id: "TMP-2025-15",
    name: "VIP Trader Monthly Payout Disbursed",
    badge: "Payout-Approved",
    filterGroup: "Lifecycle",
    category: "Payout Notices",
    status: "Published",
    updatedLabel: "Updated May 10 · 6 Merge Fields",
    metricLabel: "Open Rate: 84.1%",
    subject: "Payout Disbursed: {{payout_amount}} settled on {{payout_date}}",
    preheader: "Dual-custody treasury sign-off complete. View your settlement hash and ledger receipt.",
    bodyMarkup:
      "<p>Hello {{first_name}},</p>\n<p>Your profit split disbursement of <strong>{{payout_amount}}</strong> under <strong>{{trader_tier}}</strong> was cleared by dual-custody treasury operations on {{payout_date}}.</p>\n<p>For wire tracing inquiries, quote ledger TXID #TR-9981-LND to {{support_email}}.</p>",
    tokens: ["{{first_name}}", "{{trader_tier}}", "{{payout_amount}}", "{{payout_date}}", "{{support_email}}", "{{unsubscribe_url}}"],
    complianceFooter: true,
    senderName: "TerraDesk Settlements",
    fromEmail: "treasury@terradesk.com",
    replyTo: "ops@terradesk.com",
    ctaLabel: "Download Settlement Receipt",
    tone: "primary",
  },
  {
    id: "TMP-2025-18",
    name: "Trader Welcome & MT5 Provisioning",
    badge: "Welcome",
    filterGroup: "Welcome",
    category: "Welcome / Onboarding",
    status: "Draft",
    updatedLabel: "Updated Yesterday · 7 Merge Fields",
    metricLabel: "Version 1.0b",
    subject: "Welcome {{first_name}} — Your {{challenge_name}} MT5 credentials",
    preheader: "Equinix LD4 bridge credentials and risk rule checklist inside.",
    bodyMarkup:
      "<p>Welcome aboard {{first_name}},</p>\n<p>Your {{challenge_name}} workspace ({{trader_tier}}) has been provisioned on server <strong>LD4-PRIME-04</strong>.</p>\n<p>Before placing your first lot, verify your daily loss limit rules or contact {{support_email}}.</p>",
    tokens: ["{{first_name}}", "{{challenge_name}}", "{{trader_tier}}", "{{support_email}}", "{{unsubscribe_url}}"],
    complianceFooter: true,
    senderName: "TerraDesk Onboarding",
    fromEmail: "onboarding@terradesk.com",
    replyTo: "support@terradesk.com",
    ctaLabel: "Launch Trader Portal",
    tone: "secondary",
  },
];

const BLUEPRINTS = [
  {
    id: "blank",
    title: "Blank Responsive Canvas",
    desc: "Start from scratch with clean semantic tables and default compliance footer.",
    meta: "0 KB Payload • Clean Slate",
    icon: "crop_free",
    iconBg: "bg-primary text-primary-foreground",
    starterBody: "<p>Hello {{first_name}},</p>\n<p>Start authoring your campaign copy for {{challenge_name}} here.</p>\n<p>Support: {{support_email}}</p>",
    ctaLabel: "Open Trader Dashboard",
  },
  {
    id: "cert",
    title: "Certificate & Achievement",
    desc: "Hero badge with evaluation metrics summary table and CTA button.",
    meta: "Hero Graphic • Audit Verified",
    icon: "military_tech",
    iconBg: "bg-tertiary-container text-on-tertiary-container",
    starterBody: "<p>Congratulations {{first_name}},</p>\n<p>Your {{challenge_name}} evaluation milestone has been certified for {{trader_tier}}.</p>",
    ctaLabel: "View Verified Certificate",
  },
  {
    id: "payout",
    title: "Financial Payout Receipt",
    desc: "Itemized split statement, transaction hash, bank details confirmation.",
    meta: "Ledger Hash • Split Rows",
    icon: "receipt",
    iconBg: "bg-secondary-container text-on-secondary-container",
    starterBody: "<p>Hello {{first_name}},</p>\n<p>Your payout of {{payout_amount}} has been scheduled for settlement on {{payout_date}}.</p>",
    ctaLabel: "Inspect Payout Receipt",
  },
  {
    id: "promo",
    title: "Marketing Promo & Offer",
    desc: "Hero banner, discount coupon callout, countdown badge, and CTA.",
    meta: "Countdown Unit • Voucher Block",
    icon: "local_offer",
    iconBg: "bg-tertiary-fixed text-on-tertiary-fixed-variant",
    starterBody: "<p>Hi {{first_name}},</p>\n<p>Unlock priority pricing on {{challenge_name}} for the next 72 hours.</p>",
    ctaLabel: "Redeem Campaign Offer",
  },
  {
    id: "risk",
    title: "Risk Warning & Soft Breach Alert",
    desc: "High-priority warning callout, current drawdown gauge, and instant rule review links.",
    meta: "Recommended for Selected Category",
    icon: "warning",
    iconBg: "bg-error-container text-destructive-foreground-container",
    starterBody: "<p>Attention {{first_name}},</p>\n<p>Your {{challenge_name}} account ({{trader_tier}}) reached 80% of daily drawdown threshold. Contact {{support_email}} if you require hedging clarification.</p>",
    ctaLabel: "Review Drawdown Metrics",
  },
];

function hydrateTokens(input: string): string {
  let out = input;
  for (const t of MERGE_TOKENS) {
    out = out.split(t.token).join(t.preview);
  }
  return out;
}

function extractTokens(text: string): string[] {
  const matches = text.match(/\{\{[a-zA-Z0-9_]+\}\}/g) ?? [];
  return Array.from(new Set(matches));
}

function stripMarkup(html: string): string {
  return html
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/li>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .trim();
}

export function MarketingTemplateEditorStitchPage() {
  const { navigate } = usePlatform();

  const [templates, setTemplates] = React.useState<EmailTemplateRecord[]>(INITIAL_TEMPLATES);
  const [activeId, setActiveId] = React.useState<string>(INITIAL_TEMPLATES[0].id);

  // Gallery filters
  const [templateSearch, setTemplateSearch] = React.useState("");
  const [filterTab, setFilterTab] = React.useState<TemplateFilter>("All");

  // Active editor fields
  const [templateName, setTemplateName] = React.useState(INITIAL_TEMPLATES[0].name);
  const [templateCategory, setTemplateCategory] = React.useState(INITIAL_TEMPLATES[0].category);
  const [subjectLine, setSubjectLine] = React.useState(INITIAL_TEMPLATES[0].subject);
  const [preheader, setPreheader] = React.useState(INITIAL_TEMPLATES[0].preheader);
  const [bodyMarkup, setBodyMarkup] = React.useState(INITIAL_TEMPLATES[0].bodyMarkup);
  const [activeTokens, setActiveTokens] = React.useState<string[]>(INITIAL_TEMPLATES[0].tokens);
  const [complianceFooter, setComplianceFooter] = React.useState(INITIAL_TEMPLATES[0].complianceFooter);
  const [htmlView, setHtmlView] = React.useState(false);
  const [previewViewport, setPreviewViewport] = React.useState<PreviewViewport>("mobile");
  const [previewZoom, setPreviewZoom] = React.useState<"100%" | "90%">("100%");

  // Merge modal (`so0`)
  const [so0, setSo0] = React.useState(false);
  const [tokenTarget, setTokenTarget] = React.useState<TokenTarget>("body");
  const [tokenQuery, setTokenQuery] = React.useState("");
  const [tokenCategory, setTokenCategory] = React.useState<TokenCategory>("all");
  const [selectedToken, setSelectedToken] = React.useState<string>("{{first_name}}");
  const [fallbackEnabled, setFallbackEnabled] = React.useState(false);
  const [fallbackValue, setFallbackValue] = React.useState("");

  // New blueprint drawer (`so1`)
  const [so1, setSo1] = React.useState(false);
  const [newName, setNewName] = React.useState("Drawdown Soft Breach Warning & Grace Notice");
  const [newCategory, setNewCategory] = React.useState("Risk Warning (High Priority)");
  const [newLocale, setNewLocale] = React.useState("English (UK / Global - en_GB)");
  const [newDescription, setNewDescription] = React.useState(
    "Automated alert triggered when a trader reaches 80% of daily max drawdown limit with tips to hedge or pause trading."
  );
  const [newBlueprint, setNewBlueprint] = React.useState("blank");
  const [newSenderName, setNewSenderName] = React.useState("TerraDesk Risk Desk");
  const [newFromEmail, setNewFromEmail] = React.useState("risk-alerts@terradesk.com");
  const [newReplyTo, setNewReplyTo] = React.useState("support@terradesk.com");
  const [newTrigger, setNewTrigger] = React.useState("Drawdown Breach Warning (Webhook: `event.risk.drawdown_soft`)");
  const [newInjectFooter, setNewInjectFooter] = React.useState(true);
  const [newUnsubHeaders, setNewUnsubHeaders] = React.useState(true);
  const [newDarkMode, setNewDarkMode] = React.useState(false);

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));

  const activeTemplate = React.useMemo(
    () => templates.find((t) => t.id === activeId) ?? templates[0],
    [templates, activeId]
  );

  const filteredTemplates = React.useMemo(() => {
    const q = templateSearch.trim().toLowerCase();
    return templates.filter((t) => {
      if (filterTab !== "All" && t.filterGroup !== filterTab) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.badge.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [templates, templateSearch, filterTab]);

  const filteredMergeTokens = React.useMemo(() => {
    const q = tokenQuery.trim().toLowerCase();
    return MERGE_TOKENS.filter((m) => {
      if (tokenCategory !== "all" && m.category !== tokenCategory) return false;
      if (!q) return true;
      return (
        m.token.toLowerCase().includes(q) ||
        m.label.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.fallback.toLowerCase().includes(q)
      );
    });
  }, [tokenQuery, tokenCategory]);

  const loadTemplateIntoEditor = (tpl: EmailTemplateRecord) => {
    setActiveId(tpl.id);
    setTemplateName(tpl.name);
    setTemplateCategory(tpl.category);
    setSubjectLine(tpl.subject);
    setPreheader(tpl.preheader);
    setBodyMarkup(tpl.bodyMarkup);
    setActiveTokens(tpl.tokens);
    setComplianceFooter(tpl.complianceFooter);
    toast({
      title: "Template loaded",
      description: `${tpl.name} (${tpl.id}) is now active in the editor.`,
    });
  };

  const openMergeModal = (target: TokenTarget) => {
    setTokenTarget(target);
    setSo0(true);
  };

  const insertTokenIntoTarget = (rawToken: string) => {
    const formatted =
      fallbackEnabled && fallbackValue.trim()
        ? `${rawToken.slice(0, -2)} | default: "${fallbackValue.trim()}"}}`
        : rawToken;

    if (tokenTarget === "subject") {
      setSubjectLine((prev) => `${prev}${prev.endsWith(" ") || prev === "" ? "" : " "}${formatted}`);
    } else if (tokenTarget === "preheader") {
      setPreheader((prev) => `${prev}${prev.endsWith(" ") || prev === "" ? "" : " "}${formatted}`);
    } else {
      setBodyMarkup((prev) => `${prev}\n<p>${formatted}</p>`);
    }

    setActiveTokens((prev) => (prev.includes(rawToken) ? prev : [...prev, rawToken]));
    setSo0(false);
    toast({
      title: "Merge token inserted",
      description: `Injected ${formatted} into ${tokenTarget}.`,
    });
  };

  const handleRescanTokens = () => {
    const combined = `${subjectLine} ${preheader} ${bodyMarkup} ${complianceFooter ? "{{unsubscribe_url}}" : ""}`;
    const detected = extractTokens(combined);
    setActiveTokens(detected);
    toast({
      title: "Tokens re-scanned",
      description: `Detected ${detected.length} active merge tag${detected.length === 1 ? "" : "s"}.`,
    });
  };

  const handleRemoveToken = (token: string) => {
    setActiveTokens((prev) => prev.filter((item) => item !== token));
    toast({
      title: "Token removed from active manifest",
      description: `${token} cleared from active bindings.`,
    });
  };

  const applyFormatSnippet = (snippet: string, label: string) => {
    setBodyMarkup((prev) => `${prev}\n${snippet}`);
    toast({
      title: `${label} block inserted`,
      description: "Appended formatted markup block to template body.",
    });
  };

  const handleSaveTemplate = (publish: boolean) => {
    const nextStatus = publish ? "Published" : "Draft";
    setTemplates((prev) =>
      prev.map((item) =>
        item.id === activeId
          ? {
              ...item,
              name: templateName.trim() || item.name,
              category: templateCategory,
              subject: subjectLine,
              preheader,
              bodyMarkup,
              tokens: activeTokens,
              complianceFooter,
              status: nextStatus,
              updatedLabel: `Updated just now · ${activeTokens.length} Merge Fields`,
            }
          : item
      )
    );
    recordAudit({
      action: publish ? "template.publish" : "template.save_draft",
      entity: "EmailTemplate",
      entityId: activeId,
      summary: `${publish ? "Published" : "Saved draft for"} template "${templateName}"`,
      module: "marketing",
      severity: "info",
    });
    toast({
      title: publish ? "Template published" : "Draft saved",
      description: publish
        ? `${templateName} is now live in ClickHouse template store.`
        : `Saved draft revision for ${templateName}.`,
    });
  };

  const handleSendTestEmail = () => {
    recordAudit({
      action: "template.test_send",
      entity: "EmailTemplate",
      entityId: activeId,
      summary: `Dispatched test email for ${templateName} to ops@terradesk.com`,
      module: "marketing",
      severity: "info",
    });
    toast({
      title: "Test email dispatched",
      description: `Rendered ${templateName} in 42ms and queued test delivery to elena.a@scalper.ch.`,
    });
  };

  const handleCreateBlueprint = (openImmediately: boolean) => {
    const trimmed = newName.trim();
    if (!trimmed) {
      toast({
        title: "Template name required",
        description: "Enter a concise naming schema before creating the template.",
        variant: "destructive",
      });
      return;
    }
    const bp = BLUEPRINTS.find((b) => b.id === newBlueprint) ?? BLUEPRINTS[0];
    const id = `TMP-2025-${Math.floor(20 + Math.random() * 79)}`;
    const filterGroup: Exclude<TemplateFilter, "All"> =
      newCategory.includes("Promotional")
        ? "Promotional"
        : newCategory.includes("Welcome")
          ? "Welcome"
          : newCategory.includes("Winback")
            ? "Re-engagement"
            : "Lifecycle";

    const created: EmailTemplateRecord = {
      id,
      name: trimmed,
      badge: newCategory.split(" ")[0] || "Lifecycle",
      filterGroup,
      category: newCategory,
      status: openImmediately ? "Published" : "Draft",
      updatedLabel: `Created just now · ${newLocale.split(" ")[0]}`,
      metricLabel: `Trigger: ${newTrigger.split(" ")[0]}`,
      subject: `[TerraDesk] {{first_name}} — ${trimmed}`,
      preheader: newDescription.trim() || "Lifecycle update for your funded evaluation account.",
      bodyMarkup: bp.starterBody,
      tokens: Array.from(new Set([...extractTokens(bp.starterBody), "{{unsubscribe_url}}"])),
      complianceFooter: newInjectFooter,
      senderName: newSenderName.trim() || "TerraDesk Desk",
      fromEmail: newFromEmail.trim() || "ops@terradesk.com",
      replyTo: newReplyTo.trim() || "support@terradesk.com",
      ctaLabel: bp.ctaLabel,
      tone: bp.id === "promo" ? "tertiary" : "primary",
    };

    setTemplates((prev) => [created, ...prev]);
    if (openImmediately) {
      loadTemplateIntoEditor(created);
    }
    recordAudit({
      action: "template.create",
      entity: "EmailTemplate",
      entityId: id,
      summary: `Created blueprint "${trimmed}" (${bp.title}, darkMode=${newDarkMode}, rfc8058=${newUnsubHeaders})`,
      module: "marketing",
      severity: "info",
    });
    toast({
      title: openImmediately ? "Blueprint created & loaded" : "Blueprint saved as draft",
      description: `${trimmed} (${id}) added to reusable layouts.`,
    });
    setSo1(false);
  };

  const renderedSubject = hydrateTokens(subjectLine);
  const renderedPreheader = hydrateTokens(preheader);
  const renderedPlainParagraphs = stripMarkup(hydrateTokens(bodyMarkup))
    .split(/\n{2,}/)
    .filter(Boolean);

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="px-8 pt-6 pb-6 bg-surface-container-low/70">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-on-surface-variant font-medium">
                <button
                  type="button"
                  onClick={() => navigate("marketing")}
                  className="hover:text-primary transition-colors"
                >
                  Marketing &amp; Growth
                </button>
                <span className="text-muted-foreground/60 text-[10px]">›</span>
                <button
                  type="button"
                  onClick={() => navigate("marketing-email-campaigns")}
                  className="hover:text-primary transition-colors"
                >
                  Email Templates
                </button>
                <span className="text-muted-foreground/60 text-[10px]">›</span>
                <span className="text-primary font-bold">Template Editor</span>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-surface-container-highest/60 text-[11px] font-label font-semibold text-on-surface-variant tracking-wider">
                  <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                  <span>
                    CLICKHOUSE TEMPLATE STORE: <span className="text-primary">SYNCED</span>
                  </span>
                </div>
                <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-surface-container-highest/60 text-[11px] font-label font-semibold text-on-surface-variant tracking-wider">
                  <span className="w-2 h-2 rounded-full bg-tertiary"></span>
                  <span>
                    MERGE ENGINE: ACTIVE{" "}
                    <span className="text-tertiary font-bold">({MERGE_TOKENS.length} TOKENS AVAILABLE)</span>
                  </span>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center text-primary mt-0.5">
                  <PortalIcon name="description" className="text-[28px]" />
                </div>
                <div>
                  <div className="flex items-center gap-3">
                    <h1 className="font-headline text-2xl font-bold tracking-tight text-on-surface">
                      Template Editor
                    </h1>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-primary-fixed text-primary-foreground-fixed">
                      v3.4 Hybrid Engine
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    Author, parameterize, and preview marketing &amp; lifecycle email templates with real-time trader merge tokens.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  className="px-3.5 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold flex items-center gap-2 transition-all"
                  id="btnInsertMergeModal"
                  type="button"
                  onClick={() => openMergeModal("body")}
                >
                  <PortalIcon name="data_object" className="text-[17px] text-primary" />
                  <span>Insert Merge Field</span>
                </button>
                <button
                  className="px-3.5 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold flex items-center gap-2 transition-all"
                  type="button"
                  onClick={() => handleSaveTemplate(false)}
                >
                  <PortalIcon name="save" className="text-[17px]" />
                  <span>Save Draft</span>
                </button>
                <button
                  className="px-4 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold flex items-center gap-2 shadow-sm transition-all"
                  type="button"
                  onClick={() => handleSaveTemplate(true)}
                >
                  <PortalIcon name="verified" className="text-[18px]" />
                  <span>Publish Template</span>
                </button>
                <button
                  className="px-3.5 py-2.5 rounded-xl bg-surface-container-highest hover:bg-surface-dim text-on-surface text-xs font-bold flex items-center gap-1.5 transition-all"
                  type="button"
                  onClick={() => setSo1(true)}
                >
                  <PortalIcon name="add" className="text-[18px] text-primary" />
                  <span>New Template</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="px-8 py-8 flex flex-col gap-8">
          <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                  <PortalIcon name="auto_stories" className="text-[18px]" />
                </div>
                <div>
                  <h2 className="font-headline text-base font-bold text-on-surface">
                    Templates ({templates.length} Reusable Layouts)
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Pre-validated responsive HTML blueprints for evaluations and payouts
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative w-64">
                  <PortalIcon
                    name="filter_list"
                    className="absolute start-3 top-1/2 -translate-y-1/2 text-outline text-[16px]"
                  />
                  <input
                    className="w-full h-8 ps-8 pe-3 text-xs bg-surface-container rounded-lg text-on-surface placeholder:text-outline focus:outline-none focus:bg-surface-container-high transition-all"
                    placeholder="Search templates..."
                    type="text"
                    value={templateSearch}
                    onChange={(e) => setTemplateSearch(e.target.value)}
                  />
                </div>
                <div className="flex items-center gap-1 bg-surface-container p-1 rounded-xl text-xs">
                  {(["All", "Welcome", "Promotional", "Re-engagement", "Lifecycle"] as const).map(
                    (tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setFilterTab(tab)}
                        className={`px-3 py-1 rounded-lg text-[11px] transition-colors ${
                          filterTab === tab
                            ? "bg-surface-container-lowest text-on-surface font-semibold shadow-sm"
                            : "text-on-surface-variant hover:text-on-surface font-medium"
                        }`}
                      >
                        {tab}
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>

            {filteredTemplates.length === 0 ? (
              <div className="rounded-xl bg-surface-container-low p-6 text-center text-xs text-muted-foreground">
                No templates match the current filter.{" "}
                <button
                  type="button"
                  onClick={() => {
                    setTemplateSearch("");
                    setFilterTab("All");
                  }}
                  className="text-primary font-bold underline"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                {filteredTemplates.map((tpl) => {
                  const isLoaded = tpl.id === activeId;
                  return (
                    <div
                      key={tpl.id}
                      className={`rounded-xl p-4 flex flex-col justify-between transition-all relative overflow-hidden ${
                        isLoaded
                          ? "bg-surface-container-low shadow-sm ring-1 ring-primary/30"
                          : "bg-surface-container hover:bg-surface-container-high"
                      }`}
                    >
                      {isLoaded && <div className="absolute top-0 start-0 end-0 h-1 bg-primary" />}
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                              tpl.tone === "tertiary"
                                ? "bg-tertiary-fixed text-on-tertiary-fixed-variant"
                                : tpl.tone === "secondary"
                                  ? "bg-secondary-fixed text-on-secondary-fixed"
                                  : "bg-primary-container/40 text-primary-foreground-fixed-variant"
                            }`}
                          >
                            {tpl.badge}
                          </span>
                          <div
                            className={`flex items-center gap-1.5 text-[11px] font-medium ${
                              tpl.status === "Published" ? "text-primary" : "text-outline"
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                tpl.status === "Published"
                                  ? "bg-primary animate-pulse"
                                  : "bg-outline"
                              }`}
                            />
                            <span>{tpl.status}</span>
                          </div>
                        </div>
                        <div className="w-full h-24 bg-surface-container-lowest rounded-lg p-3 mb-3 flex flex-col justify-between overflow-hidden shadow-inner">
                          <div
                            className={`h-2 w-12 rounded-full ${
                              tpl.tone === "tertiary"
                                ? "bg-tertiary"
                                : tpl.tone === "secondary"
                                  ? "bg-muted-foreground"
                                  : "bg-primary"
                            }`}
                          />
                          <div className="space-y-1 my-auto">
                            <div className="h-2 w-28 bg-surface-container-highest rounded" />
                            <div className="h-1.5 w-16 bg-surface-container rounded" />
                          </div>
                          <div className="h-4 w-full bg-surface-container rounded flex items-center justify-center px-2">
                            <span className="text-[9px] font-bold text-primary truncate">
                              {tpl.ctaLabel.toUpperCase()}
                            </span>
                          </div>
                        </div>
                        <h3 className="font-headline text-sm font-bold text-on-surface leading-snug">
                          {tpl.name}
                        </h3>
                        <p className="text-[11px] text-muted-foreground mt-1">{tpl.updatedLabel}</p>
                      </div>

                      {isLoaded ? (
                        <div className="mt-4 pt-3 flex items-center justify-between bg-surface-container/60 -mx-4 -mb-4 px-4 py-2.5 rounded-b-xl">
                          <span className="text-[11px] font-bold text-primary flex items-center gap-1">
                            <PortalIcon name="edit_note" className="text-[15px]" />
                            Loaded in Editor
                          </span>
                          <PortalIcon name="check_circle" className="text-primary text-[18px]" />
                        </div>
                      ) : (
                        <div className="mt-4 pt-3 flex items-center justify-between">
                          <span className="text-[11px] text-muted-foreground">{tpl.metricLabel}</span>
                          <button
                            className="px-3 py-1 rounded-lg text-xs font-bold text-on-surface bg-surface-container-lowest hover:bg-primary hover:text-primary-foreground transition-colors"
                            type="button"
                            onClick={() => loadTemplateIntoEditor(tpl)}
                          >
                            Open
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 flex flex-col gap-6">
              <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-5 mb-5 border-b border-surface-container">
                  <div className="flex items-center gap-2.5">
                    <PortalIcon name="edit_document" className="text-primary text-[20px]" />
                    <h2 className="font-headline text-base font-bold text-on-surface">
                      Template Configuration &amp; Body Markup
                    </h2>
                  </div>
                  <span className="px-3 py-1 rounded-full text-[11px] font-semibold bg-primary/10 text-primary flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                    Live Editing #{activeId}
                  </span>
                </div>

                <div className="flex flex-col gap-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2 flex flex-col gap-1.5">
                      <label className="text-[11px] font-label font-bold uppercase tracking-wider text-muted-foreground">
                        Template Name
                      </label>
                      <input
                        className="w-full h-10 px-3.5 rounded-xl bg-surface-container text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30 transition-all"
                        type="text"
                        value={templateName}
                        onChange={(e) => setTemplateName(e.target.value)}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[11px] font-label font-bold uppercase tracking-wider text-muted-foreground">
                        Category
                      </label>
                      <select
                        className="w-full h-10 px-3 rounded-xl bg-surface-container text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30 transition-all"
                        value={templateCategory}
                        onChange={(e) => setTemplateCategory(e.target.value)}
                      >
                        <option>Phase-Passed</option>
                        <option>Welcome / Onboarding</option>
                        <option>Risk Alerts</option>
                        <option>Payout Notices</option>
                        <option>Promotions</option>
                        <option>Risk Warning (High Priority)</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-label font-bold uppercase tracking-wider text-muted-foreground">
                        Subject Line
                      </label>
                      <span className="text-[10px] text-outline">
                        Open rate projection: <strong className="text-primary font-bold">59.2%</strong>
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        className="w-full h-10 ps-3.5 pe-28 rounded-xl bg-surface-container text-xs text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary/30 transition-all"
                        type="text"
                        value={subjectLine}
                        onChange={(e) => setSubjectLine(e.target.value)}
                      />
                      <button
                        className="absolute end-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg bg-surface-container-highest hover:bg-surface-dim text-[11px] font-bold text-primary flex items-center gap-1 transition-colors"
                        type="button"
                        onClick={() => openMergeModal("subject")}
                      >
                        <PortalIcon name="data_object" className="text-[13px]" />
                        <span>Insert Tag</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-label font-bold uppercase tracking-wider text-muted-foreground">
                        Preview Text / Preheader
                      </label>
                      <span className="text-[10px] text-outline">
                        {preheader.length} / 120 chars recommended
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        className="w-full h-10 ps-3.5 pe-28 rounded-xl bg-surface-container text-xs text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary/30 transition-all"
                        type="text"
                        value={preheader}
                        onChange={(e) => setPreheader(e.target.value)}
                      />
                      <button
                        className="absolute end-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg bg-surface-container-highest hover:bg-surface-dim text-[11px] font-bold text-primary flex items-center gap-1 transition-colors"
                        type="button"
                        onClick={() => openMergeModal("preheader")}
                      >
                        <PortalIcon name="data_object" className="text-[13px]" />
                        <span>Insert Tag</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 pt-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-label font-bold uppercase tracking-wider text-muted-foreground">
                        Merge Fields Active in Template ({activeTokens.length})
                      </span>
                      <button
                        type="button"
                        onClick={handleRescanTokens}
                        className="text-[10px] font-bold text-primary hover:underline"
                      >
                        Re-scan Tokens
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {activeTokens.map((tok) => (
                        <span
                          key={tok}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary-fixed text-primary-foreground-fixed-variant text-xs font-mono font-medium"
                        >
                          <code>{tok}</code>
                          <button
                            type="button"
                            aria-label={`Remove ${tok}`}
                            onClick={() => handleRemoveToken(tok)}
                            className="hover:text-error transition-colors"
                          >
                            <PortalIcon name="close" className="text-[12px]" />
                          </button>
                        </span>
                      ))}
                      <button
                        type="button"
                        onClick={() => openMergeModal("body")}
                        className="px-2.5 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-primary transition-all flex items-center gap-1"
                      >
                        <PortalIcon name="add" className="text-[14px]" />
                        <span>Add Token</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-0 mt-3 rounded-xl overflow-hidden bg-surface-container-low shadow-sm">
                    <div className="px-3 py-2 bg-surface-container flex flex-wrap items-center justify-between gap-2 border-b border-surface-container-high">
                      <div className="flex items-center gap-1 text-on-surface-variant">
                        <button
                          type="button"
                          onClick={() => applyFormatSnippet("<strong>Highlight</strong>", "Bold")}
                          className="w-7 h-7 rounded hover:bg-surface-container-highest flex items-center justify-center font-bold text-xs"
                          title="Bold"
                        >
                          B
                        </button>
                        <button
                          type="button"
                          onClick={() => applyFormatSnippet("<em>Note</em>", "Italic")}
                          className="w-7 h-7 rounded hover:bg-surface-container-highest flex items-center justify-center italic text-xs font-headline"
                          title="Italic"
                        >
                          I
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            applyFormatSnippet('<a href="{{unsubscribe_url}}">Trader Portal Link</a>', "Link")
                          }
                          className="w-7 h-7 rounded hover:bg-surface-container-highest flex items-center justify-center"
                          title="Link"
                        >
                          <PortalIcon name="link" className="text-[15px]" />
                        </button>
                        <div className="h-4 w-px bg-border/60 mx-1"></div>
                        <button
                          type="button"
                          onClick={() =>
                            applyFormatSnippet("<ul><li>Rule check verified</li></ul>", "Bullet list")
                          }
                          className="w-7 h-7 rounded hover:bg-surface-container-highest flex items-center justify-center"
                          title="Unordered List"
                        >
                          <PortalIcon name="format_list_bulleted" className="text-[15px]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => applyFormatSnippet("<h3>Milestone Summary</h3>", "Heading")}
                          className="w-7 h-7 rounded hover:bg-surface-container-highest flex items-center justify-center"
                          title="Heading"
                        >
                          <PortalIcon name="title" className="text-[15px]" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            applyFormatSnippet('<div data-block="badge-banner">[Certificate Badge]</div>', "Badge")
                          }
                          className="w-7 h-7 rounded hover:bg-surface-container-highest flex items-center justify-center"
                          title="Banner Block"
                        >
                          <PortalIcon name="image" className="text-[15px]" />
                        </button>
                        <div className="h-4 w-px bg-border/60 mx-1"></div>
                        <button
                          type="button"
                          onClick={() => setHtmlView((v) => !v)}
                          className={`px-2.5 py-1 rounded-md font-bold text-xs flex items-center gap-1 transition-all ${
                            htmlView
                              ? "bg-primary text-primary-foreground"
                              : "bg-primary-container text-primary-foreground-container hover:brightness-105"
                          }`}
                        >
                          <PortalIcon name="code" className="text-[14px]" />
                          <span>{htmlView ? "Visual View" : "HTML View"}</span>
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => openMergeModal("body")}
                        className="px-3 py-1 rounded-md bg-primary text-primary-foreground font-bold text-xs flex items-center gap-1.5 shadow-sm hover:bg-primary/90 transition-all"
                      >
                        <PortalIcon name="token" className="text-[14px]" />
                        <span>+ Insert Token</span>
                      </button>
                    </div>

                    {htmlView ? (
                      <textarea
                        aria-label="Template HTML source markup"
                        className="w-full min-h-[300px] p-4 font-mono text-xs text-on-surface bg-surface-container-lowest focus:outline-none leading-relaxed resize-y"
                        value={bodyMarkup}
                        onChange={(e) => setBodyMarkup(e.target.value)}
                      />
                    ) : (
                      <div className="p-4 font-body text-xs text-on-surface leading-relaxed flex flex-col gap-3 min-h-[300px] bg-surface-container-lowest">
                        {stripMarkup(bodyMarkup)
                          .split(/\n{2,}/)
                          .filter(Boolean)
                          .map((para, idx) => (
                            <p key={idx}>{para}</p>
                          ))}
                        <div className="p-3 my-1 rounded-xl bg-surface-container-low flex flex-col gap-1.5 max-w-sm">
                          <div className="flex justify-between items-center text-[11px]">
                            <span className="text-muted-foreground font-medium">Trader Tier:</span>
                            <span className="bg-primary-fixed text-primary-foreground-fixed-variant px-1.5 py-0.5 rounded font-mono font-bold">
                              {"{{trader_tier}}"}
                            </span>
                          </div>
                          <div className="flex justify-between items-center text-[11px]">
                            <span className="text-muted-foreground font-medium">Realized Net Profit:</span>
                            <span className="font-bold text-primary">$10,450.00 USD</span>
                          </div>
                          <div className="flex justify-between items-center text-[11px]">
                            <span className="text-muted-foreground font-medium">Recorded Max Drawdown:</span>
                            <span className="font-bold text-on-surface">2.14% (Allowed 5.0%)</span>
                          </div>
                        </div>
                        <div className="py-1">
                          <span className="inline-block px-4 py-2.5 rounded-lg bg-primary text-primary-foreground font-bold text-xs shadow-sm">
                            [ {activeTemplate.ctaLabel} ]
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="pt-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <div className="flex flex-col">
                        <span className="text-xs font-bold text-on-surface">
                          Institutional Compliance Footer
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          Appends global FCA/SEC regulatory disclaimers and physical addresses.
                        </span>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          checked={complianceFooter}
                          onChange={(e) => setComplianceFooter(e.target.checked)}
                          className="sr-only peer"
                          type="checkbox"
                        />
                        <div className="w-11 h-6 bg-surface-container-high peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                      </label>
                    </div>
                    {complianceFooter && (
                      <div className="p-3 rounded-xl bg-surface-container text-[11px] font-mono text-muted-foreground flex flex-col gap-1">
                        <span className="text-[10px] font-sans font-bold uppercase tracking-wider text-outline">
                          Included Disclaimer Preview:
                        </span>
                        <p>
                          TerraDesk Capital Operations Ltd. Authorized and regulated under proprietary risk evaluation guidelines. Challenge accounts are simulated environments. Unsubscribe instantly via{" "}
                          <span className="text-primary font-bold">{"{{unsubscribe_url}}"}</span>. London HQ: 100 Bishopsgate, London EC2N 4AG.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 flex flex-col gap-4 sticky top-20">
              <div className="bg-surface-container-lowest rounded-2xl p-5 shadow-sm">
                <div className="flex items-center justify-between pb-4 mb-4 border-b border-surface-container">
                  <div className="flex items-center gap-1 bg-surface-container p-1 rounded-xl text-xs">
                    {(
                      [
                        { id: "inbox", label: "Inbox", icon: "inbox" },
                        { id: "desktop", label: "Desktop", icon: "desktop_windows" },
                        { id: "mobile", label: "Mobile", icon: "smartphone" },
                      ] as const
                    ).map((vp) => (
                      <button
                        key={vp.id}
                        type="button"
                        onClick={() => setPreviewViewport(vp.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-1 transition-all ${
                          previewViewport === vp.id
                            ? "bg-surface-container-lowest font-bold text-on-surface shadow-sm"
                            : "text-muted-foreground font-medium hover:text-on-surface"
                        }`}
                      >
                        <PortalIcon
                          name={vp.icon}
                          className={`text-[13px] ${
                            previewViewport === vp.id ? "text-primary" : ""
                          }`}
                        />
                        <span>{vp.label}</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewZoom((z) => (z === "100%" ? "90%" : "100%"))}
                      className="px-2 py-0.5 rounded text-[10px] font-mono bg-surface-container hover:bg-surface-container-high text-muted-foreground"
                    >
                      {previewZoom}
                    </button>
                    <button
                      className="p-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold flex items-center justify-center transition-colors"
                      title="Send Test Email"
                      type="button"
                      onClick={handleSendTestEmail}
                    >
                      <PortalIcon name="send" className="text-[16px] text-primary" />
                    </button>
                  </div>
                </div>

                <div className="flex justify-center py-2">
                  <div
                    className={`transition-all ${
                      previewViewport === "mobile"
                        ? "w-[370px] bg-inverse-surface rounded-[40px] p-3 shadow-xl ring-1 ring-black/5"
                        : "w-full bg-[#faf7f2] rounded-2xl border border-[#e4e0d8] overflow-hidden shadow-md"
                    } ${previewZoom === "90%" ? "scale-[0.94] origin-top" : ""}`}
                  >
                    <div
                      className={`bg-[#faf7f2] flex flex-col relative ${
                        previewViewport === "mobile"
                          ? "rounded-[32px] overflow-hidden min-h-[580px]"
                          : "min-h-[540px]"
                      }`}
                    >
                      {previewViewport === "mobile" && (
                        <div className="w-full flex justify-center pt-2 pb-1 bg-[#f0ece4]">
                          <div className="w-20 h-4 bg-inverse-surface rounded-full flex items-center justify-end px-2">
                            <div className="w-2 h-2 rounded-full bg-[#1b3d27]"></div>
                          </div>
                        </div>
                      )}
                      <div className="px-4 py-2.5 bg-[#f0ece4] flex items-center justify-between text-on-surface">
                        <div className="flex items-center gap-1 text-primary">
                          <PortalIcon name="arrow_back_ios_new" className="text-[18px]" />
                          <span className="text-xs font-bold font-headline">Inbox</span>
                          <span className="px-1.5 py-0.2 rounded-full bg-primary/20 text-[10px] font-bold text-primary ms-1">
                            12
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-outline">
                          <PortalIcon name="star" className="text-[16px]" />
                          <PortalIcon name="archive" className="text-[16px]" />
                        </div>
                      </div>

                      {previewViewport === "inbox" ? (
                        <div className="p-4 space-y-2.5 bg-[#faf7f2] flex-1">
                          <div className="p-3 rounded-xl bg-white border border-primary/30 shadow-xs space-y-1">
                            <div className="flex justify-between text-[11px]">
                              <strong className="text-on-surface">{activeTemplate.senderName}</strong>
                              <span className="text-outline">10:42 AM</span>
                            </div>
                            <div className="text-xs font-bold text-on-surface">{renderedSubject}</div>
                            <div className="text-[11px] text-muted-foreground line-clamp-2">{renderedPreheader}</div>
                          </div>
                          <div className="p-3 rounded-xl bg-[#f5f1ea] opacity-75 space-y-1">
                            <div className="flex justify-between text-[11px]">
                              <span className="font-semibold text-on-surface">TerraDesk Risk Engine</span>
                              <span className="text-outline">Yesterday</span>
                            </div>
                            <div className="text-xs font-medium text-on-surface">Daily Equity Snapshot Ready</div>
                            <div className="text-[11px] text-muted-foreground line-clamp-1">Max intraday drawdown remained below 1.4%...</div>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="px-4 py-3 bg-[#f5f1ea] border-b border-[#e4e0d8] flex flex-col gap-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-muted-foreground font-medium">
                                From: <strong className="text-on-surface">{activeTemplate.senderName}</strong>{" "}
                                &lt;{activeTemplate.fromEmail}&gt;
                              </span>
                              <span className="text-[10px] text-outline">10:42 AM</span>
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              To: <span className="text-on-surface font-semibold">Elena Althaus</span> (elena.a@scalper.ch)
                            </div>
                            <div className="text-xs font-headline font-bold text-on-surface mt-1 leading-snug">
                              {renderedSubject}
                            </div>
                            <div className="text-[10px] text-muted-foreground line-clamp-1">{renderedPreheader}</div>
                          </div>
                          <div className="p-4 flex-1 flex flex-col justify-between overflow-y-auto">
                            <div className="flex flex-col gap-4">
                              <div className="flex items-center justify-between pt-1">
                                <div className="flex items-center gap-2">
                                  <div className="w-6 h-6 rounded-md bg-primary flex items-center justify-center text-primary-foreground font-headline font-bold text-xs">
                                    T
                                  </div>
                                  <span className="font-headline text-xs font-bold text-on-surface tracking-tight">
                                    TerraDesk
                                  </span>
                                </div>
                                <span className="text-[9px] font-mono text-outline uppercase tracking-wider">
                                  Evaluation Audit #{activeId}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-primary/10 text-primary w-fit">
                                <PortalIcon name="check_circle" className="text-[14px]" />
                                <span className="text-[10px] font-bold uppercase tracking-wider">
                                  {templateCategory}
                                </span>
                              </div>
                              <div className="space-y-2 text-[11px] text-on-surface leading-relaxed">
                                {renderedPlainParagraphs.map((p, idx) => (
                                  <p key={idx}>{p}</p>
                                ))}
                              </div>
                              <div className="flex flex-col items-center gap-2 pt-1">
                                <button
                                  className="w-full py-2.5 rounded-xl bg-primary text-primary-foreground font-bold text-xs shadow-md hover:bg-primary/95 flex items-center justify-center gap-1.5 transition-all"
                                  type="button"
                                  onClick={() =>
                                    toast({
                                      title: "CTA link validated",
                                      description: `"${activeTemplate.ctaLabel}" resolves with signed trader session token.`,
                                    })
                                  }
                                >
                                  <span>{activeTemplate.ctaLabel}</span>
                                  <PortalIcon name="arrow_forward" className="text-[14px]" />
                                </button>
                                <span className="text-[9px] text-outline text-center">
                                  Token expires in 72 hours · KYC document sync required
                                </span>
                              </div>
                            </div>

                            <div className="mt-6 pt-4 border-t border-[#e4e0d8] text-center flex flex-col gap-1 text-[9px] text-muted-foreground">
                              <p>Sent to elena.a@scalper.ch via TerraDesk Mail System.</p>
                              <div className="flex items-center justify-center gap-2 text-primary font-semibold">
                                <button
                                  type="button"
                                  onClick={() => navigate("marketing-email-campaigns")}
                                  className="hover:underline"
                                >
                                  Preferences
                                </button>
                                <span>·</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    toast({
                                      title: "RFC-8058 Unsubscribe Webhook Verified",
                                      description: "Test unsubscribe header returned HTTP 200 OK.",
                                    })
                                  }
                                  className="hover:underline"
                                >
                                  Unsubscribe
                                </button>
                                <span>·</span>
                                <button
                                  type="button"
                                  onClick={() => navigate("audit")}
                                  className="hover:underline"
                                >
                                  Audit Log
                                </button>
                              </div>
                              {complianceFooter && (
                                <p className="text-[8px] text-outline mt-1 leading-normal">
                                  TerraDesk Capital Operations Ltd. 100 Bishopsgate, London EC2N 4AG.
                                </p>
                              )}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-muted-foreground mt-3 px-2">
                  <span className="flex items-center gap-1 text-[11px]">
                    <PortalIcon name="speed" className="text-[14px] text-primary" /> Render Latency:{" "}
                    <strong>42ms</strong>
                  </span>
                  <span className="text-[11px] font-mono text-outline">
                    Profile: {previewViewport === "mobile" ? "iPhone 15 Pro / iOS Mail" : "Webmail Desktop"}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="px-6 py-4 rounded-xl bg-surface-container-low flex flex-wrap items-center justify-between gap-4 text-xs text-muted-foreground shadow-sm">
            <div className="flex items-center gap-2.5">
              <PortalIcon name="verified_user" className="text-primary text-[18px]" />
              <span>
                Institutional Email Engine: Merge tags dynamically hydrate from ClickHouse trader partitions at send-time. DKIM, SPF, and DMARC 100% compliant.
              </span>
            </div>
            <div className="flex items-center gap-4 text-[11px] font-mono">
              <span>TLS 1.3 Strict</span>
              <span>Dedicated IP: 194.26.112.44</span>
            </div>
          </div>
        </div>
      </div>

      {so0 && (
        <div
          className="fixed inset-0 top-16 start-72 bg-inverse-surface/45 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          id="modal-container"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSo0(false);
          }}
        >
          <div className="w-full max-w-[550px] bg-surface-container-lowest rounded-2xl shadow-[0_20px_60px_rgba(46,50,48,0.22)] flex flex-col overflow-hidden max-h-[901px]">
            <div className="px-6 pt-6 pb-4 bg-surface-container-lowest flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed text-[10px] font-label font-bold uppercase tracking-wider">
                    Variable Data Tokens · Target: {tokenTarget}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant text-[10px] font-mono font-semibold">
                    Live Schema v4.2
                  </span>
                </div>
                <button
                  className="w-8 h-8 rounded-full bg-surface-container-low hover:bg-surface-container text-on-surface-variant hover:text-on-surface flex items-center justify-center transition-all"
                  id="close-dialog-btn"
                  type="button"
                  onClick={() => setSo0(false)}
                >
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>
              <div className="flex items-start gap-3 mt-1">
                <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                  <PortalIcon name="code_blocks" className="text-[20px]" />
                </div>
                <div className="flex flex-col">
                  <h2 className="font-headline text-lg font-bold text-on-surface leading-tight">
                    Insert Merge Field Token
                  </h2>
                  <p className="text-xs text-on-surface-variant font-body mt-1 leading-relaxed">
                    Select dynamic trader, account, or compliance tokens to inject into your email template. Tokens resolve in real-time at send dispatch.
                  </p>
                </div>
              </div>
            </div>

            <div className="px-6 py-3 bg-surface-container-low flex flex-col gap-3">
              <div className="relative w-full">
                <PortalIcon
                  name="search"
                  className="absolute start-3.5 top-1/2 -translate-y-1/2 text-[18px] text-outline"
                />
                <input
                  className="w-full h-10 ps-10 pe-9 text-xs font-body rounded-xl bg-surface-container-lowest text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/40 shadow-sm"
                  id="token-search-input"
                  placeholder="Search merge fields, tokens or fallback keys..."
                  type="text"
                  value={tokenQuery}
                  onChange={(e) => setTokenQuery(e.target.value)}
                />
                {tokenQuery.length > 0 && (
                  <button
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface text-xs"
                    id="clear-search-btn"
                    type="button"
                    onClick={() => setTokenQuery("")}
                  >
                    <PortalIcon name="cancel" className="text-[16px]" />
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-[11px] font-label font-bold scrollbar-none">
                {(
                  [
                    { id: "all", label: "All (7)" },
                    { id: "trader", label: "Trader & Profile (2)" },
                    { id: "challenge", label: "Challenge & Rules (1)" },
                    { id: "financial", label: "Financial & Payouts (2)" },
                    { id: "compliance", label: "System & Legal (2)" },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setTokenCategory(cat.id)}
                    className={`px-3 py-1.5 rounded-full transition-all whitespace-nowrap ${
                      tokenCategory === cat.id
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "bg-surface-container-highest text-on-surface-variant hover:bg-secondary-fixed"
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-3 max-h-[340px] bg-surface-bright">
              {filteredMergeTokens.length === 0 ? (
                <div className="rounded-xl bg-surface-container-lowest p-5 text-center text-xs text-muted-foreground">
                  No merge tokens match your query.
                </div>
              ) : (
                filteredMergeTokens.map((m) => {
                  const active = selectedToken === m.token;
                  return (
                    <div
                      key={m.token}
                      onClick={() => setSelectedToken(m.token)}
                      className={`group rounded-xl p-3.5 shadow-sm transition-all cursor-pointer ${
                        active
                          ? "bg-surface-container ring-2 ring-primary/40"
                          : "bg-surface-container-lowest hover:bg-surface-container"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex flex-col gap-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-primary-fixed/60 font-mono text-[11px] font-bold text-primary-foreground-fixed-variant">
                              {m.token}
                            </span>
                            <span className="text-xs font-bold text-on-surface">{m.label}</span>
                          </div>
                          <p className="text-[11px] text-on-surface-variant leading-relaxed">
                            {m.description}
                          </p>
                          <div className="flex items-center gap-3 pt-1 text-[10px] font-mono text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <span className="text-outline">Preview:</span>
                              <span className="text-primary font-bold truncate max-w-[160px]">
                                {m.preview}
                              </span>
                            </span>
                            <span className="text-muted-foreground/60">•</span>
                            <span className="flex items-center gap-1">
                              <span className="text-outline">Fallback:</span>
                              <span>"{m.fallback}"</span>
                            </span>
                          </div>
                        </div>
                        <button
                          className="shrink-0 px-3 py-1.5 rounded-lg bg-surface-container-high hover:bg-primary hover:text-primary-foreground text-on-surface-variant text-[11px] font-bold transition-all flex items-center gap-1"
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            insertTokenIntoTarget(m.token);
                          }}
                        >
                          <PortalIcon name="add" className="text-[14px]" />
                          Insert
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="px-6 py-3.5 bg-surface-container-high/60 flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 cursor-pointer select-none" htmlFor="fallback-toggle">
                  <input
                    className="w-4 h-4 rounded text-primary focus:ring-primary/30 accent-primary"
                    id="fallback-toggle"
                    type="checkbox"
                    checked={fallbackEnabled}
                    onChange={(e) => setFallbackEnabled(e.target.checked)}
                  />
                  <span className="text-xs font-bold text-on-surface">
                    Enable custom fallback value for missing data
                  </span>
                </label>
                <span className="text-[10px] font-mono text-tertiary">Liquid syntax safe</span>
              </div>
              {fallbackEnabled && (
                <div className="flex items-center gap-2">
                  <input
                    className="flex-1 h-9 px-3 rounded-lg bg-surface-container-lowest text-xs text-on-surface placeholder:text-outline focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                    placeholder="e.g. Trader or Valued Member"
                    type="text"
                    value={fallbackValue}
                    onChange={(e) => setFallbackValue(e.target.value)}
                  />
                  <span className="text-[11px] font-mono text-muted-foreground">| default: "..."</span>
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-surface-container-lowest flex items-center justify-between gap-4">
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground font-body">
                <PortalIcon name="cloud_done" className="text-[16px] text-primary" />
                <span>ClickHouse schema v4.2.8</span>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  className="px-4 py-2 rounded-xl text-xs font-bold text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-all"
                  type="button"
                  onClick={() => setSo0(false)}
                >
                  Cancel
                </button>
                <button
                  className="px-5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/95 shadow-[0_2px_10px_rgba(74,124,89,0.25)] flex items-center gap-1.5 transition-all"
                  type="button"
                  onClick={() => insertTokenIntoTarget(selectedToken)}
                >
                  <PortalIcon name="add_circle" className="text-[16px]" />
                  <span>Insert {selectedToken}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {so1 && (
        <div
          className="fixed inset-0 bg-inverse-surface/45 backdrop-blur-[2px] z-50 flex justify-end transition-opacity duration-300"
          id="sheet-scrim"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSo1(false);
          }}
        >
          <div
            className="w-full max-w-[680px] h-screen bg-[#faf8f5] shadow-2xl flex flex-col justify-between overflow-hidden relative"
            id="creation-sheet"
          >
            <div className="px-8 pt-7 pb-6 bg-[#faf8f5] z-10 flex flex-col gap-2 shrink-0">
              <div className="flex items-center justify-between">
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-secondary-container text-on-secondary-container">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                  <span className="text-[10px] font-label font-bold uppercase tracking-wider">
                    Template Authoring &amp; Workflow
                  </span>
                </div>
                <button
                  aria-label="Close panel"
                  className="w-8 h-8 rounded-full bg-surface-container-high hover:bg-surface-container-highest text-on-surface-variant hover:text-on-surface flex items-center justify-center transition-all"
                  type="button"
                  onClick={() => setSo1(false)}
                >
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>
              <div className="mt-1">
                <h2 className="font-headline text-2xl font-bold tracking-tight text-on-surface">
                  Create New Email Blueprint
                </h2>
                <p className="text-xs font-body text-on-surface-variant leading-relaxed mt-1">
                  Initialize a responsive HTML email skeleton with automated merge tokens, compliance footers, and lifecycle hooks.
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-8 py-2 space-y-8 z-10 custom-scrollbar">
              <section className="space-y-4">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center">
                    1
                  </span>
                  <h3 className="font-headline text-sm font-bold uppercase tracking-wider text-on-surface">
                    Template Basics
                  </h3>
                </div>
                <div className="bg-surface-container-lowest p-5 rounded-xl shadow-[0_2px_12px_rgba(46,50,48,0.03)] space-y-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-label font-bold text-on-surface-variant">
                      Template Name
                    </label>
                    <input
                      className="w-full h-11 px-3.5 text-xs font-body text-on-surface rounded-lg bg-surface-container-low focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary/40 focus:outline-none transition-all placeholder:text-outline"
                      placeholder="Enter concise naming schema..."
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-label font-bold text-on-surface-variant">
                        Category
                      </label>
                      <select
                        className="w-full h-11 px-3.5 text-xs font-body text-on-surface rounded-lg bg-surface-container-low focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary/40 focus:outline-none transition-all"
                        value={newCategory}
                        onChange={(e) => setNewCategory(e.target.value)}
                      >
                        <option>Welcome Series</option>
                        <option>Promotional Announcement</option>
                        <option>Weekly Newsletter</option>
                        <option>Re-engagement Winback</option>
                        <option>Phase-Passed Congratulatory</option>
                        <option>Payout-Approved Settlement</option>
                        <option>Risk Warning (High Priority)</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-label font-bold text-on-surface-variant">
                        Localization / Fallback
                      </label>
                      <select
                        className="w-full h-11 px-3.5 text-xs font-body text-on-surface rounded-lg bg-surface-container-low focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary/40 focus:outline-none transition-all"
                        value={newLocale}
                        onChange={(e) => setNewLocale(e.target.value)}
                      >
                        <option>English (UK / Global - en_GB)</option>
                        <option>English (US - en_US)</option>
                        <option>German (DE - de_DE)</option>
                        <option>Japanese (JP - ja_JP)</option>
                      </select>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-label font-bold text-on-surface-variant">
                      Operational Description
                    </label>
                    <textarea
                      className="w-full p-3 text-xs font-body text-on-surface rounded-lg bg-surface-container-low focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary/40 focus:outline-none transition-all placeholder:text-outline resize-none"
                      rows={2}
                      value={newDescription}
                      onChange={(e) => setNewDescription(e.target.value)}
                    />
                  </div>
                </div>
              </section>

              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center">
                      2
                    </span>
                    <h3 className="font-headline text-sm font-bold uppercase tracking-wider text-on-surface">
                      Starting Layout Blueprint
                    </h3>
                  </div>
                  <span className="text-[11px] font-mono text-muted-foreground">5 Schemas Available</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {BLUEPRINTS.map((bp, idx) => {
                    const selected = newBlueprint === bp.id;
                    return (
                      <label
                        key={bp.id}
                        className={`relative flex flex-col p-4 rounded-xl cursor-pointer transition-all ${
                          idx === BLUEPRINTS.length - 1 ? "sm:col-span-2" : ""
                        } ${
                          selected
                            ? "bg-primary-container/20 shadow-sm ring-1 ring-primary/40"
                            : "bg-surface-container-lowest hover:bg-surface-container shadow-xs"
                        }`}
                      >
                        <input
                          checked={selected}
                          onChange={() => setNewBlueprint(bp.id)}
                          className="sr-only"
                          name="blueprint_card"
                          type="radio"
                          value={bp.id}
                        />
                        <div className="flex items-start justify-between mb-2">
                          <div
                            className={`w-9 h-9 rounded-lg flex items-center justify-center shadow-xs ${bp.iconBg}`}
                          >
                            <PortalIcon name={bp.icon} className="text-[20px]" />
                          </div>
                          <div
                            className={`w-5 h-5 rounded-full flex items-center justify-center text-[12px] ${
                              selected
                                ? "bg-primary text-primary-foreground"
                                : "bg-surface-container-high text-transparent"
                            }`}
                          >
                            <PortalIcon name="check" className="text-[14px]" />
                          </div>
                        </div>
                        <span className="font-headline text-xs font-bold text-on-surface">
                          {bp.title}
                        </span>
                        <p className="text-[11px] text-on-surface-variant font-body leading-relaxed mt-1">
                          {bp.desc}
                        </p>
                        <div className="mt-3 pt-2 flex items-center gap-2 text-[10px] font-mono text-primary font-semibold">
                          <span>{bp.meta}</span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </section>

              <section className="space-y-4">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center">
                    3
                  </span>
                  <h3 className="font-headline text-sm font-bold uppercase tracking-wider text-on-surface">
                    Sender Profile &amp; Triggers
                  </h3>
                </div>
                <div className="bg-surface-container-lowest p-5 rounded-xl shadow-[0_2px_12px_rgba(46,50,48,0.03)] space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-label font-bold text-on-surface-variant">
                        Sender Name
                      </label>
                      <input
                        className="w-full h-10 px-3 text-xs font-body text-on-surface rounded-lg bg-surface-container-low focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary/40 focus:outline-none transition-all"
                        type="text"
                        value={newSenderName}
                        onChange={(e) => setNewSenderName(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] font-label font-bold text-on-surface-variant">
                        From Email
                      </label>
                      <input
                        className="w-full h-10 px-3 text-xs font-body text-on-surface rounded-lg bg-surface-container-low focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary/40 focus:outline-none transition-all font-mono"
                        type="email"
                        value={newFromEmail}
                        onChange={(e) => setNewFromEmail(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] font-label font-bold text-on-surface-variant">
                        Reply-To Email
                      </label>
                      <input
                        className="w-full h-10 px-3 text-xs font-body text-on-surface rounded-lg bg-surface-container-low focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary/40 focus:outline-none transition-all font-mono"
                        type="email"
                        value={newReplyTo}
                        onChange={(e) => setNewReplyTo(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5 pt-1">
                    <label className="block text-xs font-label font-bold text-on-surface-variant">
                      Lifecycle Trigger Event
                    </label>
                    <select
                      className="w-full h-11 px-3.5 text-xs font-body text-on-surface rounded-lg bg-surface-container-low focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary/40 focus:outline-none transition-all"
                      value={newTrigger}
                      onChange={(e) => setNewTrigger(e.target.value)}
                    >
                      <option>Drawdown Breach Warning (Webhook: `event.risk.drawdown_soft`)</option>
                      <option>Phase Passed (Webhook: `event.eval.phase_passed`)</option>
                      <option>First Deposit / Wallet Funded (Webhook: `event.wallet.deposit`)</option>
                      <option>Manual Campaign Only (No programmatic webhook dispatcher)</option>
                    </select>
                  </div>
                </div>
              </section>

              <section className="space-y-4 pb-4">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center">
                    4
                  </span>
                  <h3 className="font-headline text-sm font-bold uppercase tracking-wider text-on-surface">
                    Compliance &amp; Global Settings
                  </h3>
                </div>
                <div className="bg-surface-container-lowest p-5 rounded-xl shadow-[0_2px_12px_rgba(46,50,48,0.03)] space-y-3.5">
                  <label className="flex items-start gap-3 cursor-pointer group">
                    <input
                      checked={newInjectFooter}
                      onChange={(e) => setNewInjectFooter(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded text-primary focus:ring-primary accent-[#4a7c59]"
                      type="checkbox"
                    />
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-on-surface group-hover:text-primary transition-colors">
                        Inject Institutional Compliance Footer
                      </span>
                      <span className="text-[11px] text-on-surface-variant leading-relaxed">
                        Appends FCA/SEC mandatory proprietary trading disclaimer &amp; registered London EC2Y headquarters address.
                      </span>
                    </div>
                  </label>
                  <label className="flex items-start gap-3 cursor-pointer group">
                    <input
                      checked={newUnsubHeaders}
                      onChange={(e) => setNewUnsubHeaders(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded text-primary focus:ring-primary accent-[#4a7c59]"
                      type="checkbox"
                    />
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-on-surface group-hover:text-primary transition-colors">
                        Auto-append RFC-8058 one-click List-Unsubscribe headers
                      </span>
                      <span className="text-[11px] text-on-surface-variant leading-relaxed">
                        Maintains deliverability reputation across Google Workspace and Yahoo Mail recipient inboxes.
                      </span>
                    </div>
                  </label>
                  <label className="flex items-start gap-3 cursor-pointer group">
                    <input
                      checked={newDarkMode}
                      onChange={(e) => setNewDarkMode(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded text-primary focus:ring-primary accent-[#4a7c59]"
                      type="checkbox"
                    />
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-on-surface group-hover:text-primary transition-colors">
                        Enable Dark Mode email client automatic CSS color inversion
                      </span>
                      <span className="text-[11px] text-on-surface-variant leading-relaxed">
                        Embeds `@media (prefers-color-scheme: dark)` root overrides for Apple Mail and Outlook mobile.
                      </span>
                    </div>
                  </label>
                </div>
              </section>
            </div>

            <div className="px-8 py-4 bg-surface-container-low z-20 flex items-center justify-between shrink-0 shadow-[0_-2px_10px_rgba(46,50,48,0.04)]">
              <button
                className="px-4 py-2.5 rounded-xl text-xs font-label font-bold text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-all"
                type="button"
                onClick={() => setSo1(false)}
              >
                Cancel
              </button>
              <div className="flex items-center gap-3">
                <button
                  className="px-4 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-label font-bold text-xs transition-all"
                  type="button"
                  onClick={() => handleCreateBlueprint(false)}
                >
                  Save as Draft
                </button>
                <button
                  className="px-6 py-2.5 rounded-xl bg-primary hover:bg-[#3d694b] text-primary-foreground font-label font-bold text-xs flex items-center gap-2 shadow-[0_4px_16px_rgba(74,124,89,0.28)] transition-all"
                  type="button"
                  onClick={() => handleCreateBlueprint(true)}
                >
                  <span>Create &amp; Open in Editor</span>
                  <PortalIcon name="arrow_forward" className="text-[16px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
