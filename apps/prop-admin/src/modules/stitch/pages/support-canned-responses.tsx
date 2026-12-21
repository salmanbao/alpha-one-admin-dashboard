"use client";

/**
 * Canned Responses Library — Stitch conversion (view-id: `support-canned-responses`)
 *
 * Source: stitch_screens/support_canned_responses
 * Spec: [NEW] · overlay states: 2/2 wired
 * States: support_canned_responses_archive_response_confirmation_alertdialog_state✓, support_canned_responses_create_edit_response_slide_over_sheet_state✓
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { usePlatform } from "@/lib/platform/platform-context";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { useEscapeKey } from "@/hooks/use-escape-key";

type MacroStatus = "Published" | "Draft Review" | "Archived";

interface CannedMacro {
  id: string;
  title: string;
  category: string;
  body: string;
  tags: string[];
  usage30d: number;
  lastEdited: string;
  author: string;
  status: MacroStatus;
  roles: string[];
}

const INITIAL_MACROS: CannedMacro[] = [
  {
    id: "macro-dd-402",
    title: "Market Gap Drawdown Verification",
    category: "Trading & Rules",
    body: "Hello {{trader_first_name}},\n\nOur risk desk thoroughly reviewed your account #{{account_login}} during the high-volatility event on {{event_time}} regarding the {{instrument_symbol}} position.\n\nAccording to Prop Rule 4.2 (Slippage and Gap Thresholds), the trade triggered the maximum permitted intraday drawdown threshold of {{drawdown_limit}} prior to tick stabilization. Consequently, synthetic liquidation occurred in accordance with standard risk protocol.\n\nA detailed tick ledger and bridge timestamp log have been attached to ticket {{ticket_id}} for your technical review.\n\nWarm regards,\n{{operator_name}} · TerraDesk Prop Operations Desk",
    tags: ["drawdown", "trailing", "risk", "rule-4.2"],
    usage30d: 1420,
    lastEdited: "2d ago",
    author: "M. Vance",
    status: "Published",
    roles: ["Tier-1 Support", "Risk Desk", "Exec Escalations"],
  },
  {
    id: "macro-kyc-014",
    title: "Tier-2 KYC Re-submission Guidance",
    category: "KYC & Compliance",
    body: "Dear {{trader_first_name}},\n\nThe compliance team requires an updated Proof of Address issued within the past 90 days for account #{{account_login}}. Acceptable documents include utility invoices or certified bank statements matching your onboarding jurisdiction.\n\nPlease upload a full-frame uncropped document directly in your verification portal under ticket {{ticket_id}}.\n\nRegards,\n{{operator_name}} · Compliance Operations",
    tags: ["kyc", "tier-2", "jumio"],
    usage30d: 890,
    lastEdited: "5d ago",
    author: "S. Jenkins",
    status: "Published",
    roles: ["Tier-1 Support", "Exec Escalations"],
  },
  {
    id: "macro-tech-882",
    title: "Bridge Disconnection Failover Protocol",
    category: "Technical & Bridge",
    body: "System Notice for {{trader_first_name}} (#{{account_login}}):\n\nA temporary connection drop occurred during bridge maintenance at our Equinix LD4 cluster at {{event_time}}. Pending limit orders on {{instrument_symbol}} were safely held without synthetic fill slippage.\n\nIf you observed an adverse fill discrepancy, reply to ticket {{ticket_id}} with your terminal journal extract for immediate desk reconciliation.\n\nRegards,\n{{operator_name}} · Bridge Engineering",
    tags: ["equinix", "ld4", "mt5"],
    usage30d: 640,
    lastEdited: "1w ago",
    author: "D. Kim",
    status: "Published",
    roles: ["Tier-1 Support", "Risk Desk"],
  },
  {
    id: "macro-pay-319",
    title: "USDT TRC-20 Disbursement Confirmation",
    category: "Payout & Crypto",
    body: "Hello {{trader_first_name}},\n\nYour payout request for account #{{account_login}} has cleared treasury audit approval at {{event_time}}. Settlement has been broadcast to the Tron TRC-20 network under ticket reference {{ticket_id}}.\n\nNetwork confirmations typically finalize within 5–10 minutes.\n\nBest regards,\n{{operator_name}} · Treasury Ops",
    tags: ["payout", "usdt", "trc20"],
    usage30d: 512,
    lastEdited: "2w ago",
    author: "M. Vance",
    status: "Published",
    roles: ["Tier-1 Support", "Exec Escalations"],
  },
  {
    id: "macro-sca-105",
    title: "First Payout 80/90 Scaling Eligibility",
    category: "Trading & Rules",
    body: "Congratulations {{trader_first_name}}!\n\nFollowing 3 consecutive profitable cycles with strict adherence to maximum daily drawdown ({{drawdown_limit}}), your account #{{account_login}} is now eligible for our 90% profit-split scaling tier.\n\nYour updated allocation is effective immediately on {{ticket_id}}.\n\nWarm regards,\n{{operator_name}} · Scaling Desk",
    tags: ["scaling", "90-split", "tier1"],
    usage30d: 380,
    lastEdited: "3w ago",
    author: "A. Mercer",
    status: "Published",
    roles: ["Tier-1 Support", "Risk Desk", "Exec Escalations"],
  },
  {
    id: "macro-gret-001",
    title: "Standard Support Salutation & Welcome",
    category: "Greetings & Closings",
    body: "Thank you for contacting TerraDesk Prop Support, {{trader_first_name}}.\n\nMy name is {{operator_name}}, and I will be assisting you with ticket {{ticket_id}} regarding account #{{account_login}} today.\n\nPlease allow a few moments while I review your execution logs.",
    tags: ["greeting", "welcome", "onboarding"],
    usage30d: 295,
    lastEdited: "1mo ago",
    author: "S. Jenkins",
    status: "Published",
    roles: ["Tier-1 Support", "Risk Desk", "Exec Escalations"],
  },
  {
    id: "macro-swg-212",
    title: "Weekend Holding Swing Exemption Notice",
    category: "Trading & Rules",
    body: "Hello {{trader_first_name}},\n\nPlease be advised that your Swing Account Tier (#{{account_login}}) permits overnight and weekend positions across {{instrument_symbol}} without automatic Friday 20:55 UTC liquidation.\n\nStandard gap and margin rules ({{drawdown_limit}} max daily loss) continue to apply upon Sunday market open.\n\nRegards,\n{{operator_name}} · Risk Governance",
    tags: ["swing", "rollover", "exemption", "rule-4.2"],
    usage30d: 184,
    lastEdited: "4d ago",
    author: "M. Vance",
    status: "Draft Review",
    roles: ["Risk Desk", "Exec Escalations"],
  },
  {
    id: "macro-cls-099",
    title: "Friendly Inactivity Close-out",
    category: "Greetings & Closings",
    body: "Hello {{trader_first_name}},\n\nAs we have not received a reply regarding ticket {{ticket_id}} (#{{account_login}}) within the past 7 business days, this thread is being archived automatically. You may reopen a follow-up at any time.\n\nWarm regards,\n{{operator_name}} · Support Operations",
    tags: ["dormancy", "cleanup"],
    usage30d: 92,
    lastEdited: "2mo ago",
    author: "D. Kim",
    status: "Archived",
    roles: ["Tier-1 Support"],
  },
];

const SAMPLE_CONTEXT: Record<string, string> = {
  "{{trader_first_name}}": "Elena",
  "{{account_login}}": "MT5-882049",
  "{{instrument_symbol}}": "EURUSD",
  "{{event_time}}": "14:30 UTC",
  "{{drawdown_limit}}": "$5,000.00 (4.00%)",
  "{{breach_amount}}": "$1,420.00",
  "{{ticket_id}}": "#TK-9941",
  "{{operator_name}}": "Marcus Vance",
};

function interpolateMacro(body: string): string {
  let out = body;
  for (const [token, val] of Object.entries(SAMPLE_CONTEXT)) {
    out = out.split(token).join(val);
  }
  return out;
}

const TOKEN_LIST = [
  { token: "{{trader_first_name}}", icon: "person" },
  { token: "{{account_login}}", icon: "key" },
  { token: "{{instrument_symbol}}", icon: "candlestick_chart" },
  { token: "{{event_time}}", icon: "schedule" },
  { token: "{{drawdown_limit}}", icon: "trending_down" },
  { token: "{{breach_amount}}", icon: "price_change" },
  { token: "{{ticket_id}}", icon: "confirmation_number" },
  { token: "{{operator_name}}", icon: "badge" },
];

const CATEGORY_FILTER_MAP: Record<string, string> = {
  all: "all",
  trading: "Trading & Rules",
  kyc: "KYC & Compliance",
  technical: "Technical & Bridge",
  payouts: "Payout & Crypto",
  billing: "Refund & Billing",
  greeting: "Greetings & Closings",
};

const QUICK_TAGS = [
  { label: "Drawdown", value: "drawdown" },
  { label: "Equinix LD4", value: "ld4" },
  { label: "USDT Payout", value: "usdt" },
  { label: "Rule 4.2", value: "rule-4.2" },
];

export function SupportCannedResponsesStitchPage() {
  const { navigate } = usePlatform();

  const [macros, setMacros] = React.useState<CannedMacro[]>(INITIAL_MACROS);
  const [selectedMacroId, setSelectedMacroId] = React.useState<string>("macro-dd-402");
  const [checkedIds, setCheckedIds] = React.useState<string[]>(["macro-dd-402"]);

  // Filters & pagination
  const [searchQuery, setSearchQuery] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [activeTagFilter, setActiveTagFilter] = React.useState<string | null>(null);
  const [customFilterTags, setCustomFilterTags] = React.useState<{ label: string; value: string }[]>(QUICK_TAGS);
  const [addingFilterTag, setAddingFilterTag] = React.useState(false);
  const [newFilterTagInput, setNewFilterTagInput] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [bulkMenuOpen, setBulkMenuOpen] = React.useState(false);

  // Overlays:
  // so0 = Archive Confirmation AlertDialog
  // so1 = Create / Edit Canned Response Slide-over Drawer
  const [so0, setSo0] = React.useState(false);
  const [so1, setSo1] = React.useState(false);

  // Archive modal state (so0)
  const [archiveTargetId, setArchiveTargetId] = React.useState<string>("macro-dd-402");
  const [deprecationMode, setDeprecationMode] = React.useState<"soft" | "hard">("soft");
  const [archiveReason, setArchiveReason] = React.useState(
    "Superseded by updated 2025 Market Gap & Liquidity Policy #macro-gap-slip-02. Replaced by Risk Lead sign-off."
  );

  // Create / Edit drawer state (so1)
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [draftTitle, setDraftTitle] = React.useState("Market Gap & Slippage Compensation Explanation");
  const [draftSlug, setDraftSlug] = React.useState("macro-gap-slip-02");
  const [draftCategory, setDraftCategory] = React.useState("Trading & Rules");
  const [draftStatus, setDraftStatus] = React.useState<MacroStatus>("Published");
  const [draftBody, setDraftBody] = React.useState(
    "Hello {{trader_first_name}}, Our risk desk thoroughly reviewed your account {{account_login}} during the high-volatility event on {{event_time}} regarding the {{instrument_symbol}} position. According to Prop Rule 4.2 (Slippage and Gap Thresholds), the trade triggered the maximum permitted intraday drawdown threshold of {{drawdown_limit}} prior to tick stabilization. Consequently, synthetic liquidation occurred in accordance with standard risk protocol. A detailed tick ledger and bridge timestamp log have been attached to this ticket for your technical review. Warm regards, TerraDesk Prop Operations Desk"
  );
  const [draftTags, setDraftTags] = React.useState<string[]>([
    "drawdown",
    "slippage",
    "rule-4.2",
    "trailing",
    "high-volatility",
  ]);
  const [addingDraftTag, setAddingDraftTag] = React.useState(false);
  const [draftTagInput, setDraftTagInput] = React.useState("");
  const [draftRoles, setDraftRoles] = React.useState<string[]>([
    "Tier-1 Support",
    "Risk Desk",
    "Exec Escalations",
  ]);

  const editorRef = React.useRef<HTMLTextAreaElement | null>(null);

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));

  const filteredMacros = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const mappedCat = CATEGORY_FILTER_MAP[categoryFilter] ?? "all";
    return macros.filter((m) => {
      if (mappedCat !== "all" && m.category !== mappedCat) return false;
      if (statusFilter === "published" && m.status !== "Published") return false;
      if (statusFilter === "draft" && m.status !== "Draft Review") return false;
      if (statusFilter === "archived" && m.status !== "Archived") return false;
      if (activeTagFilter && !m.tags.some((t) => t.toLowerCase().includes(activeTagFilter.toLowerCase()))) {
        return false;
      }
      if (q) {
        const match =
          m.title.toLowerCase().includes(q) ||
          m.id.toLowerCase().includes(q) ||
          m.body.toLowerCase().includes(q) ||
          m.tags.some((t) => t.toLowerCase().includes(q));
        if (!match) return false;
      }
      return true;
    });
  }, [macros, searchQuery, categoryFilter, statusFilter, activeTagFilter]);

  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(filteredMacros.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedMacros = filteredMacros.slice((safePage - 1) * pageSize, safePage * pageSize);

  const selectedMacro = React.useMemo(
    () => macros.find((m) => m.id === selectedMacroId) ?? filteredMacros[0] ?? macros[0],
    [macros, selectedMacroId, filteredMacros]
  );

  const archiveTarget = React.useMemo(
    () => macros.find((m) => m.id === archiveTargetId) ?? macros[0],
    [macros, archiveTargetId]
  );

  const activeCount = macros.filter((m) => m.status === "Published").length;
  const totalUses = macros.reduce((acc, m) => acc + m.usage30d, 0);
  const mostUsedMacro = React.useMemo(
    () => [...macros].sort((a, b) => b.usage30d - a.usage30d)[0] ?? macros[0],
    [macros]
  );

  const allVisibleChecked =
    paginatedMacros.length > 0 && paginatedMacros.every((m) => checkedIds.includes(m.id));

  const toggleSelectAll = () => {
    if (allVisibleChecked) {
      const visibleSet = new Set(paginatedMacros.map((m) => m.id));
      setCheckedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      const next = new Set(checkedIds);
      paginatedMacros.forEach((m) => next.add(m.id));
      setCheckedIds(Array.from(next));
    }
  };

  const toggleRowCheck = (id: string) => {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const openCreateDrawer = () => {
    setEditingId(null);
    setDraftTitle("Market Gap & Slippage Compensation Explanation");
    setDraftSlug(`macro-custom-${Math.floor(100 + Math.random() * 899)}`);
    setDraftCategory("Trading & Rules");
    setDraftStatus("Published");
    setDraftBody(
      "Hello {{trader_first_name}},\n\nOur risk desk thoroughly reviewed your account #{{account_login}} during the high-volatility event on {{event_time}} regarding the {{instrument_symbol}} position.\n\nAccording to Prop Rule 4.2 (Slippage and Gap Thresholds), the trade triggered the maximum permitted intraday drawdown threshold of {{drawdown_limit}} prior to tick stabilization.\n\nWarm regards,\n{{operator_name}} · TerraDesk Prop Operations Desk"
    );
    setDraftTags(["drawdown", "slippage", "rule-4.2"]);
    setDraftRoles(["Tier-1 Support", "Risk Desk", "Exec Escalations"]);
    setSo1(true);
  };

  const openEditDrawer = (macro: CannedMacro) => {
    setEditingId(macro.id);
    setDraftTitle(macro.title);
    setDraftSlug(macro.id);
    setDraftCategory(macro.category);
    setDraftStatus(macro.status);
    setDraftBody(macro.body);
    setDraftTags([...macro.tags]);
    setDraftRoles([...macro.roles]);
    setSo1(true);
  };

  const handleDuplicate = (macro: CannedMacro) => {
    const newId = `${macro.id}-copy-${Math.floor(10 + Math.random() * 89)}`;
    const copy: CannedMacro = {
      ...macro,
      id: newId,
      title: `${macro.title} (Copy)`,
      usage30d: 0,
      lastEdited: "Just now",
      author: "M. Vance",
      status: "Draft Review",
    };
    setMacros((prev) => [copy, ...prev]);
    setSelectedMacroId(newId);
    recordAudit({
      action: "macro.duplicate",
      entity: "CannedMacro",
      entityId: newId,
      summary: `Duplicated canned response macro #${macro.id} to #${newId}.`,
      module: "support-canned-responses",
    });
    toast({
      title: "Macro duplicated as Draft",
      description: `Created #${newId} ready for review and editing.`,
      variant: "success",
    });
  };

  const handleOpenArchiveModal = (macro: CannedMacro) => {
    setArchiveTargetId(macro.id);
    setDeprecationMode("soft");
    setArchiveReason(
      `Superseded or deprecated template #${macro.id} per Support Ops governance review.`
    );
    setSo0(true);
  };

  const handleConfirmArchive = () => {
    if (!archiveReason.trim()) {
      toast({
        title: "Deprecation reason required",
        description: "Please provide an audit reason before archiving this macro.",
        variant: "destructive",
      });
      return;
    }
    setMacros((prev) =>
      prev.map((m) => (m.id === archiveTarget.id ? { ...m, status: "Archived", lastEdited: "Just now" } : m))
    );
    recordAudit({
      action: deprecationMode === "hard" ? "macro.hard_revoke" : "macro.archive",
      entity: "CannedMacro",
      entityId: archiveTarget.id,
      summary: `${deprecationMode === "hard" ? "Hard-revoked" : "Archived"} #${archiveTarget.id}: ${archiveReason.trim()}`,
      severity: deprecationMode === "hard" ? "critical" : "warning",
      module: "support-canned-responses",
    });
    toast({
      title: deprecationMode === "hard" ? "Macro hard-revoked" : "Macro archived",
      description: `#${archiveTarget.id} moved to Archived and logged to SEC Rule 17a-4 audit vault.`,
      variant: "info",
    });
    setSo0(false);
  };

  const handleUnarchive = (macro: CannedMacro) => {
    setMacros((prev) =>
      prev.map((m) => (m.id === macro.id ? { ...m, status: "Published", lastEdited: "Just now" } : m))
    );
    recordAudit({
      action: "macro.restore",
      entity: "CannedMacro",
      entityId: macro.id,
      summary: `Restored archived macro #${macro.id} back to Published active status.`,
      module: "support-canned-responses",
    });
    toast({
      title: "Macro restored",
      description: `#${macro.id} is now Published and active for slash commands.`,
      variant: "success",
    });
  };

  const insertIntoEditor = (snippet: string, wrapSuffix = "") => {
    const el = editorRef.current;
    if (!el) {
      setDraftBody((prev) => prev + snippet + wrapSuffix);
      return;
    }
    const start = el.selectionStart ?? draftBody.length;
    const end = el.selectionEnd ?? draftBody.length;
    const selected = draftBody.slice(start, end);
    const replacement = wrapSuffix ? `${snippet}${selected || "text"}${wrapSuffix}` : snippet;
    const next = draftBody.slice(0, start) + replacement + draftBody.slice(end);
    setDraftBody(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursorPos = start + replacement.length;
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const handleSaveMacro = () => {
    const cleanTitle = draftTitle.trim();
    const cleanSlug = draftSlug.trim().replace(/^#/, "");
    if (!cleanTitle || !cleanSlug || !draftBody.trim()) {
      toast({
        title: "Missing required fields",
        description: "Response title, macro identifier, and template body are required.",
        variant: "destructive",
      });
      return;
    }

    if (editingId) {
      setMacros((prev) =>
        prev.map((m) =>
          m.id === editingId
            ? {
                ...m,
                id: cleanSlug,
                title: cleanTitle,
                category: draftCategory,
                status: draftStatus,
                body: draftBody,
                tags: draftTags,
                roles: draftRoles,
                lastEdited: "Just now",
                author: "M. Vance",
              }
            : m
        )
      );
      setSelectedMacroId(cleanSlug);
      recordAudit({
        action: "macro.update",
        entity: "CannedMacro",
        entityId: cleanSlug,
        summary: `Updated macro "${cleanTitle}" (#${cleanSlug}) with status ${draftStatus}.`,
        module: "support-canned-responses",
      });
      toast({
        title: "Macro updated",
        description: `#${cleanSlug} saved as ${draftStatus}.`,
        variant: "success",
      });
    } else {
      const created: CannedMacro = {
        id: cleanSlug,
        title: cleanTitle,
        category: draftCategory,
        status: draftStatus,
        body: draftBody,
        tags: draftTags,
        roles: draftRoles,
        usage30d: 0,
        lastEdited: "Just now",
        author: "M. Vance",
      };
      setMacros((prev) => [created, ...prev]);
      setSelectedMacroId(cleanSlug);
      recordAudit({
        action: "macro.create",
        entity: "CannedMacro",
        entityId: cleanSlug,
        summary: `Created macro "${cleanTitle}" (#${cleanSlug}) in ${draftCategory}.`,
        module: "support-canned-responses",
      });
      toast({
        title: "New macro saved",
        description: `#${cleanSlug} added to Canned Responses (${draftStatus}).`,
        variant: "success",
      });
    }
    setSo1(false);
  };

  const handleCopyRendered = async () => {
    const text = interpolateMacro(selectedMacro.body);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback ignored if clipboard blocked in headless context
    }
    recordAudit({
      action: "macro.copy_rendered",
      entity: "CannedMacro",
      entityId: selectedMacro.id,
      summary: `Copied interpolated text for #${selectedMacro.id}.`,
      module: "support-canned-responses",
    });
    toast({
      title: "Copied to clipboard",
      description: `Rendered macro #${selectedMacro.id} ready to paste.`,
      variant: "success",
    });
  };

  const handleInsertToTicket = () => {
    setMacros((prev) =>
      prev.map((m) => (m.id === selectedMacro.id ? { ...m, usage30d: m.usage30d + 1 } : m))
    );
    recordAudit({
      action: "macro.insert_ticket",
      entity: "CannedMacro",
      entityId: selectedMacro.id,
      summary: `Inserted macro #${selectedMacro.id} into Active Ticket #TK-9941.`,
      module: "support-canned-responses",
    });
    toast({
      title: "Inserted into Ticket #TK-9941",
      description: `Macro #${selectedMacro.id} dispatched and 30d counter incremented.`,
      variant: "success",
    });
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredMacros.map((m) => ({
        id: `#${m.id}`,
        title: m.title,
        category: m.category,
        tags: m.tags.join("; "),
        usage30d: m.usage30d,
        lastEdited: m.lastEdited,
        author: m.author,
        status: m.status,
      })),
      [
        { key: "id", header: "Macro ID" },
        { key: "title", header: "Title" },
        { key: "category", header: "Category" },
        { key: "tags", header: "Tags" },
        { key: "usage30d", header: "30d Uses" },
        { key: "lastEdited", header: "Last Edited" },
        { key: "author", header: "Author" },
        { key: "status", header: "Status" },
      ],
      "canned-responses-macros.csv"
    );
    recordAudit({
      action: "macro.export_csv",
      entity: "CannedMacro",
      summary: `Exported ${filteredMacros.length} canned responses to CSV.`,
      module: "support-canned-responses",
    });
    toast({
      title: "Macro CSV exported",
      description: `Downloaded ${filteredMacros.length} response definitions.`,
      variant: "success",
    });
  };

  const handleBulkAction = (targetStatus: MacroStatus) => {
    if (checkedIds.length === 0) {
      toast({
        title: "No macros selected",
        description: "Select one or more rows to apply a bulk action.",
        variant: "destructive",
      });
      setBulkMenuOpen(false);
      return;
    }
    setMacros((prev) =>
      prev.map((m) => (checkedIds.includes(m.id) ? { ...m, status: targetStatus, lastEdited: "Just now" } : m))
    );
    recordAudit({
      action: "macro.bulk_status",
      entity: "CannedMacro",
      summary: `Updated ${checkedIds.length} selected macros to status ${targetStatus}.`,
      module: "support-canned-responses",
    });
    toast({
      title: `Bulk updated ${checkedIds.length} macro(s)`,
      description: `Status set to ${targetStatus}.`,
      variant: "success",
    });
    setBulkMenuOpen(false);
  };

  const resetFilters = () => {
    setSearchQuery("");
    setCategoryFilter("all");
    setStatusFilter("all");
    setActiveTagFilter(null);
    setPage(1);
    toast({ title: "Filters reset", description: "Showing full canned response library.", variant: "info" });
  };

  const activeTokensCount = TOKEN_LIST.filter((t) => draftBody.includes(t.token)).length;

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="w-full bg-surface-container-low px-8 py-3 flex items-center justify-between flex-wrap gap-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <button
              className="hover:text-on-surface transition-colors cursor-pointer uppercase"
              type="button"
              onClick={() => navigate("overview")}
            >
              Operations
            </button>
            <span className="text-muted-foreground/60">/</span>
            <button
              className="hover:text-on-surface transition-colors cursor-pointer uppercase"
              type="button"
              onClick={() => navigate("support")}
            >
              Support &amp; Helpdesk
            </button>
            <span className="text-muted-foreground/60">/</span>
            <span className="text-primary font-bold">Canned Responses</span>
          </div>
          <div className="flex items-center gap-3 text-xs bg-surface-container px-3.5 py-1.5 rounded-full">
            <span className="flex items-center gap-1.5 font-medium text-on-surface">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
              MACRO ENGINE: Synchronized
            </span>
            <span className="text-muted-foreground/60">•</span>
            <span className="text-muted-foreground font-mono text-[11px]">{activeCount} Active Macros</span>
            <span className="text-muted-foreground/60">•</span>
            <span className="text-muted-foreground">
              Latency: <span className="font-mono font-semibold text-primary">&lt;1ms</span>
            </span>
            <span className="text-muted-foreground/60">•</span>
            <span className="font-mono text-[11px] text-tertiary">LND-PROD-01 (14ms)</span>
          </div>
        </div>

        <div className="px-8 pt-8 pb-6 flex items-start justify-between flex-wrap gap-6">
          <div className="flex items-start gap-4 max-w-2xl">
            <div className="w-12 h-12 rounded-xl bg-primary-fixed/60 flex items-center justify-center text-primary shadow-sm shrink-0 mt-1">
              <PortalIcon name="description" className="text-[26px]" />
            </div>
            <div>
              <div className="flex items-center gap-3">
                <h1 className="font-headline font-bold text-2xl lg:text-3xl text-on-surface tracking-tight leading-tight">
                  Canned Responses
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary-fixed text-primary-foreground-fixed-variant">
                  v3.4 Governance
                </span>
              </div>
              <p className="text-muted-foreground text-sm mt-1.5 leading-relaxed">
                Operational macros and reusable response templates — author, govern, and streamline tier-1 &amp; tier-2
                trader resolution workflows with automated merge telemetry.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface text-sm font-semibold transition-all"
              type="button"
              onClick={() => navigate("audit")}
            >
              <PortalIcon name="history" className="text-[18px]" />
              Audit Log
            </button>
            <button
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-on-primary-fixed-variant text-primary-foreground text-sm font-semibold shadow-sm transition-all"
              id="btn-new-macro"
              type="button"
              onClick={openCreateDrawer}
            >
              <PortalIcon name="add" className="text-[20px]" />
              New Response
            </button>
          </div>
        </div>

        <div className="px-8 pb-12 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface-container p-5 rounded-xl shadow-sm hover:shadow-md transition-all flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Responses</span>
                <div className="w-8 h-8 rounded-lg bg-surface-container-high flex items-center justify-center text-primary">
                  <PortalIcon name="collections_bookmark" className="text-[18px]" />
                </div>
              </div>
              <div className="mt-4">
                <div className="flex items-baseline gap-2">
                  <span className="font-headline text-3xl font-bold text-on-surface">{macros.length}</span>
                  <span className="text-xs font-semibold text-primary">+{macros.length - 4} curated</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">Full library across 6 desks</p>
              </div>
              <div className="mt-3 w-full bg-surface-container-highest rounded-full h-1">
                <div className="bg-primary h-full rounded-full" style={{ width: "82%" }}></div>
              </div>
            </div>

            <div className="bg-surface-container p-5 rounded-xl shadow-sm hover:shadow-md transition-all flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Active Responses</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-primary-fixed text-primary-foreground-fixed-variant">
                  Enforced
                </span>
              </div>
              <div className="mt-4">
                <div className="flex items-baseline gap-2">
                  <span className="font-headline text-3xl font-bold text-on-surface">{activeCount}</span>
                  <span className="text-xs font-semibold text-primary">
                    {macros.length > 0 ? Math.round((activeCount / macros.length) * 100) : 0}% Live
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">{macros.length - activeCount} Drafts &amp; Archived</p>
              </div>
              <div className="mt-3 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                <span>Zero outdated syntax tokens</span>
              </div>
            </div>

            <div className="bg-surface-container p-5 rounded-xl shadow-sm hover:shadow-md transition-all flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Most Used Macro</span>
                <div className="w-8 h-8 rounded-lg bg-tertiary-fixed/60 flex items-center justify-center text-tertiary">
                  <PortalIcon name="local_fire_department" className="text-[18px]" />
                </div>
              </div>
              <div className="mt-2">
                <div className="text-sm font-bold text-on-surface font-headline truncate" title={mostUsedMacro.title}>
                  {mostUsedMacro.title}
                </div>
                <div className="flex items-center gap-1.5 mt-1">
                  <span className="font-mono text-base font-bold text-tertiary">
                    {mostUsedMacro.usage30d.toLocaleString()}
                  </span>
                  <span className="text-xs text-muted-foreground">dispatches</span>
                </div>
                <div className="mt-1.5 inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-secondary-container text-on-secondary-container">
                  {totalUses > 0 ? Math.round((mostUsedMacro.usage30d / totalUses) * 100) : 0}% of all ticket
                  resolutions
                </div>
              </div>
              <div className="mt-3 w-full bg-surface-container-highest rounded-full h-1">
                <div className="bg-tertiary h-full rounded-full" style={{ width: "64%" }}></div>
              </div>
            </div>

            <div className="bg-surface-container p-5 rounded-xl shadow-sm hover:shadow-md transition-all flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Total 30d Dispatches</span>
                <div className="w-8 h-8 rounded-lg bg-surface-container-high flex items-center justify-center text-primary">
                  <PortalIcon name="check_circle" className="text-[18px]" />
                </div>
              </div>
              <div className="mt-4">
                <div className="flex items-baseline gap-2">
                  <span className="font-headline text-3xl font-bold text-on-surface">
                    {totalUses.toLocaleString()}
                  </span>
                  <span className="text-xs font-mono text-muted-foreground">/ 30d</span>
                </div>
                <p className="text-xs font-semibold text-primary mt-1 flex items-center gap-1">
                  <PortalIcon name="trending_up" className="text-[14px]" />
                  +18% deflection efficiency
                </p>
              </div>
              <div className="mt-3 flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Target: 3,500 / mo</span>
                <span className="font-semibold text-primary">{Math.round((totalUses / 3500) * 100)}% achieved</span>
              </div>
            </div>
          </div>

          <div className="bg-surface-container p-3 rounded-xl flex items-center justify-between flex-wrap gap-3 shadow-sm">
            <div className="flex items-center gap-3 flex-1 min-w-[320px] flex-wrap">
              <div className="relative flex-1 min-w-[240px]">
                <PortalIcon name="search" className="absolute start-3 top-2.5 text-[18px] text-outline" />
                <input
                  className="w-full ps-9 pe-4 py-2 rounded-xl bg-surface-container-lowest text-xs text-on-surface placeholder:text-outline outline-none focus:ring-2 focus:ring-primary/40 font-body transition-all"
                  id="macro-search-input"
                  placeholder="Search title, token, body preview (#macro-id)..."
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
              <div className="relative">
                <select
                  className="appearance-none bg-surface-container-lowest text-xs font-medium text-on-surface px-3 py-2 pe-8 rounded-xl outline-none focus:ring-2 focus:ring-primary/40 cursor-pointer"
                  id="category-select"
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">All Categories ({macros.length})</option>
                  <option value="trading">Trading &amp; Rules</option>
                  <option value="kyc">KYC &amp; Compliance</option>
                  <option value="technical">Technical &amp; Bridge</option>
                  <option value="payouts">Payout &amp; Crypto</option>
                  <option value="billing">Refund &amp; Billing</option>
                  <option value="greeting">Greetings &amp; Closings</option>
                </select>
                <PortalIcon
                  name="expand_more"
                  className="absolute end-2 top-2 text-[16px] text-muted-foreground pointer-events-none"
                />
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {customFilterTags.map((tag) => {
                  const isActive = activeTagFilter === tag.value;
                  return (
                    <button
                      key={tag.value}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                        isActive
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "bg-surface-container-high hover:bg-surface-container-highest text-on-surface-variant"
                      }`}
                      type="button"
                      onClick={() => {
                        setActiveTagFilter(isActive ? null : tag.value);
                        setPage(1);
                      }}
                    >
                      {tag.label}
                    </button>
                  );
                })}
                {addingFilterTag ? (
                  <div className="flex items-center gap-1">
                    <input
                      className="w-24 px-2 py-1 rounded-lg bg-surface-container-lowest text-xs text-on-surface outline-none focus:ring-1 focus:ring-primary"
                      placeholder="tag name..."
                      type="text"
                      value={newFilterTagInput}
                      onChange={(e) => setNewFilterTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && newFilterTagInput.trim()) {
                          const val = newFilterTagInput.trim().toLowerCase();
                          if (!customFilterTags.some((t) => t.value === val)) {
                            setCustomFilterTags((prev) => [...prev, { label: newFilterTagInput.trim(), value: val }]);
                          }
                          setActiveTagFilter(val);
                          setNewFilterTagInput("");
                          setAddingFilterTag(false);
                        }
                      }}
                    />
                    <button
                      className="px-2 py-1 rounded-lg bg-primary text-primary-foreground text-[11px] font-bold"
                      type="button"
                      onClick={() => {
                        if (newFilterTagInput.trim()) {
                          const val = newFilterTagInput.trim().toLowerCase();
                          if (!customFilterTags.some((t) => t.value === val)) {
                            setCustomFilterTags((prev) => [...prev, { label: newFilterTagInput.trim(), value: val }]);
                          }
                          setActiveTagFilter(val);
                        }
                        setNewFilterTagInput("");
                        setAddingFilterTag(false);
                      }}
                    >
                      Add
                    </button>
                  </div>
                ) : (
                  <button
                    className="px-2 py-1 rounded-lg text-xs font-bold text-primary hover:bg-primary/10 transition-all flex items-center gap-0.5"
                    type="button"
                    onClick={() => setAddingFilterTag(true)}
                  >
                    <PortalIcon name="add" className="text-[14px]" />
                    Tag
                  </button>
                )}
              </div>

              <div className="relative">
                <select
                  className="appearance-none bg-surface-container-lowest text-xs font-medium text-on-surface px-3 py-2 pe-8 rounded-xl outline-none focus:ring-2 focus:ring-primary/40 cursor-pointer"
                  id="status-select"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">All Statuses</option>
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                  <option value="archived">Archived</option>
                </select>
                <PortalIcon
                  name="expand_more"
                  className="absolute end-2 top-2 text-[16px] text-muted-foreground pointer-events-none"
                />
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs text-muted-foreground">
                Showing <strong className="text-on-surface font-semibold">{filteredMacros.length}</strong> of{" "}
                {macros.length} macros
              </span>
              <button
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-xs font-semibold text-muted-foreground hover:text-on-surface transition-all"
                id="btn-reset-filter"
                type="button"
                onClick={resetFilters}
              >
                <PortalIcon name="restart_alt" className="text-[15px]" />
                Reset
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 bg-surface-container rounded-xl shadow-sm overflow-hidden flex flex-col">
              <div className="p-4 px-6 bg-surface-container-high flex items-center justify-between flex-wrap gap-4">
                <div className="flex items-center gap-3">
                  <h2 className="font-headline font-bold text-base text-on-surface">
                    Responses ({activeCount} Active)
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary text-primary-foreground">
                    Live Desks
                  </span>
                </div>
                <div className="flex items-center gap-2 relative">
                  <button
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container text-xs font-medium text-on-surface hover:bg-surface-container-lowest transition-all"
                    type="button"
                    onClick={() => setBulkMenuOpen((v) => !v)}
                  >
                    <PortalIcon name="select_all" className="text-[16px]" />
                    Bulk Actions ({checkedIds.length})
                  </button>
                  {bulkMenuOpen && (
                    <div className="absolute end-36 top-9 z-30 w-44 bg-surface-container-lowest rounded-xl shadow-xl p-1.5 space-y-1 text-xs">
                      <button
                        className="w-full text-start px-3 py-1.5 rounded-lg hover:bg-surface-container font-semibold text-primary"
                        type="button"
                        onClick={() => handleBulkAction("Published")}
                      >
                        Publish Selected
                      </button>
                      <button
                        className="w-full text-start px-3 py-1.5 rounded-lg hover:bg-surface-container font-semibold text-tertiary"
                        type="button"
                        onClick={() => handleBulkAction("Draft Review")}
                      >
                        Move to Draft Review
                      </button>
                      <button
                        className="w-full text-start px-3 py-1.5 rounded-lg hover:bg-error-container/30 font-semibold text-error"
                        type="button"
                        onClick={() => handleBulkAction("Archived")}
                      >
                        Archive Selected
                      </button>
                    </div>
                  )}
                  <button
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container text-xs font-medium text-on-surface hover:bg-surface-container-lowest transition-all"
                    type="button"
                    onClick={handleExportCsv}
                  >
                    <PortalIcon name="download" className="text-[16px]" />
                    Export Macro CSV
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="bg-surface-container-highest/60 text-muted-foreground uppercase tracking-wider font-bold text-[10px]">
                    <tr>
                      <th className="py-3 px-4 w-8">
                        <input
                          checked={allVisibleChecked}
                          className="rounded accent-primary cursor-pointer"
                          type="checkbox"
                          onChange={toggleSelectAll}
                        />
                      </th>
                      <th className="py-3 px-4">Title &amp; ID</th>
                      <th className="py-3 px-3">Category</th>
                      <th className="py-3 px-3">Body Preview</th>
                      <th className="py-3 px-3">Tags</th>
                      <th className="py-3 px-3 text-end">30d Uses</th>
                      <th className="py-3 px-3">Last Edited</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-4 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y-0 text-on-surface font-body" id="macro-table-body">
                    {paginatedMacros.length === 0 ? (
                      <tr>
                        <td className="py-10 px-4 text-center text-muted-foreground" colSpan={9}>
                          No canned responses match your current filters.{" "}
                          <button className="text-primary font-bold underline" type="button" onClick={resetFilters}>
                            Reset filters
                          </button>
                        </td>
                      </tr>
                    ) : (
                      paginatedMacros.map((macro) => {
                        const isSelected = selectedMacro?.id === macro.id;
                        const isChecked = checkedIds.includes(macro.id);
                        const usagePct = mostUsedMacro.usage30d
                          ? Math.min(100, Math.max(8, Math.round((macro.usage30d / mostUsedMacro.usage30d) * 100)))
                          : 10;
                        return (
                          <tr
                            key={macro.id}
                            className={`macro-row group cursor-pointer transition-colors ${
                              isSelected
                                ? "bg-primary-fixed/20 hover:bg-primary-fixed/30"
                                : "hover:bg-surface-container-high"
                            } ${macro.status === "Archived" ? "opacity-75" : ""}`}
                            onClick={() => setSelectedMacroId(macro.id)}
                          >
                            <td
                              className="py-3.5 px-4"
                              onClick={(e) => {
                                e.stopPropagation();
                              }}
                            >
                              <input
                                checked={isChecked}
                                className="rounded accent-primary cursor-pointer"
                                type="checkbox"
                                onChange={() => toggleRowCheck(macro.id)}
                              />
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${
                                    macro.status === "Published"
                                      ? "bg-primary"
                                      : macro.status === "Draft Review"
                                        ? "bg-tertiary"
                                        : "bg-border"
                                  }`}
                                ></span>
                                <div className="font-semibold text-on-surface text-xs leading-snug group-hover:text-primary transition-colors">
                                  {macro.title}
                                </div>
                              </div>
                              <div className="font-mono text-[10px] text-muted-foreground ps-4">#{macro.id}</div>
                            </td>
                            <td className="py-3.5 px-3 whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-surface-container-high text-on-surface">
                                {macro.category}
                              </span>
                            </td>
                            <td className="py-3.5 px-3 max-w-[160px]">
                              <p className="truncate text-muted-foreground text-[11px] font-mono leading-tight">
                                {macro.body.replace(/\n+/g, " ")}
                              </p>
                            </td>
                            <td className="py-3.5 px-3 whitespace-nowrap">
                              <div className="flex items-center gap-1">
                                {macro.tags.slice(0, 2).map((t) => (
                                  <span
                                    key={t}
                                    className="px-1.5 py-0.5 rounded text-[10px] bg-surface-container-highest text-muted-foreground"
                                  >
                                    {t}
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="py-3.5 px-3 text-end whitespace-nowrap">
                              <span className="font-mono font-bold text-on-surface text-xs">
                                {macro.usage30d.toLocaleString()}
                              </span>
                              <div className="w-12 h-1 bg-surface-container-highest rounded-full ms-auto mt-1 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    macro.status === "Draft Review"
                                      ? "bg-tertiary"
                                      : macro.status === "Archived"
                                        ? "bg-outline"
                                        : "bg-primary"
                                  }`}
                                  style={{ width: `${usagePct}%` }}
                                ></div>
                              </div>
                            </td>
                            <td className="py-3.5 px-3 whitespace-nowrap text-muted-foreground text-[11px]">
                              <span>{macro.lastEdited}</span>
                              <span className="block text-[10px] text-outline">{macro.author}</span>
                            </td>
                            <td className="py-3.5 px-3 whitespace-nowrap">
                              {macro.status === "Published" && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary-fixed text-primary-foreground-fixed-variant">
                                  Published
                                </span>
                              )}
                              {macro.status === "Draft Review" && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-tertiary-fixed text-on-tertiary-fixed-variant">
                                  Draft Review
                                </span>
                              )}
                              {macro.status === "Archived" && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-surface-variant text-muted-foreground">
                                  Archived
                                </span>
                              )}
                            </td>
                            <td
                              className="py-3.5 px-4 text-center whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="flex items-center justify-center gap-1 opacity-90 group-hover:opacity-100">
                                <button
                                  className="p-1 rounded-lg hover:bg-surface-container-highest text-primary"
                                  title="Preview / Inspector"
                                  type="button"
                                  onClick={() => setSelectedMacroId(macro.id)}
                                >
                                  <PortalIcon name="visibility" className="text-[16px]" />
                                </button>
                                <button
                                  className="p-1 rounded-lg hover:bg-surface-container-highest text-muted-foreground"
                                  title="Edit Macro"
                                  type="button"
                                  onClick={() => openEditDrawer(macro)}
                                >
                                  <PortalIcon name="edit" className="text-[16px]" />
                                </button>
                                <button
                                  className="p-1 rounded-lg hover:bg-surface-container-highest text-muted-foreground"
                                  title="Duplicate"
                                  type="button"
                                  onClick={() => handleDuplicate(macro)}
                                >
                                  <PortalIcon name="content_copy" className="text-[16px]" />
                                </button>
                                {macro.status === "Archived" ? (
                                  <button
                                    className="p-1 rounded-lg hover:bg-surface-container-highest text-primary"
                                    title="Restore Macro"
                                    type="button"
                                    onClick={() => handleUnarchive(macro)}
                                  >
                                    <PortalIcon name="unarchive" className="text-[16px]" />
                                  </button>
                                ) : (
                                  <button
                                    className="p-1 rounded-lg hover:bg-error-container/40 text-muted-foreground hover:text-error"
                                    title="Archive Macro"
                                    type="button"
                                    onClick={() => handleOpenArchiveModal(macro)}
                                  >
                                    <PortalIcon name="archive" className="text-[16px]" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="p-4 bg-surface-container-high flex items-center justify-between text-xs text-muted-foreground flex-wrap gap-3">
                <div className="flex items-center gap-2">
                  <span>
                    Showing{" "}
                    <span className="font-bold text-on-surface">
                      {filteredMacros.length === 0 ? 0 : (safePage - 1) * pageSize + 1}-
                      {Math.min(safePage * pageSize, filteredMacros.length)}
                    </span>{" "}
                    of {filteredMacros.length} entries
                  </span>
                  <span className="text-muted-foreground/60">•</span>
                  <span>
                    Batch sync: <span className="font-mono text-primary font-semibold">Active</span>
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    className="px-2.5 py-1 rounded-lg bg-surface-container text-on-surface disabled:opacity-50 disabled:cursor-not-allowed"
                    disabled={safePage <= 1}
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                    <button
                      key={n}
                      className={`px-2.5 py-1 rounded-lg font-semibold ${
                        n === safePage
                          ? "bg-primary text-primary-foreground"
                          : "bg-surface-container hover:bg-surface-container-lowest text-on-surface"
                      }`}
                      type="button"
                      onClick={() => setPage(n)}
                    >
                      {n}
                    </button>
                  ))}
                  <button
                    className="px-2.5 py-1 rounded-lg bg-surface-container hover:bg-surface-container-lowest text-on-surface disabled:opacity-50 disabled:cursor-not-allowed"
                    disabled={safePage >= totalPages}
                    type="button"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-4 bg-surface-container p-6 rounded-xl shadow-sm flex flex-col space-y-5" id="inspector-panel">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-primary animate-ping"></span>
                  <h3 className="font-headline font-bold text-base text-on-surface">Macro Inspector</h3>
                </div>
                <span
                  className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-primary-fixed text-primary-foreground-fixed-variant"
                  id="preview-macro-badge"
                >
                  #{selectedMacro.id}
                </span>
              </div>
              <div>
                <h4 className="font-headline font-bold text-sm text-on-surface leading-snug" id="preview-macro-title">
                  {selectedMacro.title}
                </h4>
                <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground">
                  <span className="text-primary font-semibold" id="preview-macro-cat">
                    {selectedMacro.category}
                  </span>
                  <span>•</span>
                  <span id="preview-macro-uses">{selectedMacro.usage30d.toLocaleString()} dispatches</span>
                </div>
              </div>
              <div className="bg-surface-container-high p-3 rounded-xl space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  <span>Dynamic Sample Context</span>
                  <span className="text-primary text-[10px]">Live Preview</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                  <div className="bg-surface-container px-2.5 py-1.5 rounded-lg">
                    <span className="text-[10px] text-muted-foreground block font-sans">trader_first_name</span>
                    <span className="text-on-surface font-semibold">Elena</span>
                  </div>
                  <div className="bg-surface-container px-2.5 py-1.5 rounded-lg">
                    <span className="text-[10px] text-muted-foreground block font-sans">account_login</span>
                    <span className="text-on-surface font-semibold">MT5-882049</span>
                  </div>
                  <div className="bg-surface-container px-2.5 py-1.5 rounded-lg">
                    <span className="text-[10px] text-muted-foreground block font-sans">instrument_symbol</span>
                    <span className="text-on-surface font-semibold">EURUSD</span>
                  </div>
                  <div className="bg-surface-container px-2.5 py-1.5 rounded-lg">
                    <span className="text-[10px] text-muted-foreground block font-sans">event_time</span>
                    <span className="text-on-surface font-semibold">14:30 UTC</span>
                  </div>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                  <span>Rendered Output</span>
                  <span className="text-[10px] text-primary font-mono lowercase">live-interpolated</span>
                </label>
                <div
                  className="p-4 rounded-xl bg-surface-container-lowest font-body text-xs text-on-surface leading-relaxed shadow-inner min-h-[170px] whitespace-pre-wrap select-all"
                  id="preview-rendered-body"
                >
                  {interpolateMacro(selectedMacro.body)}
                </div>
              </div>
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Assigned Tags</span>
                <div className="flex flex-wrap gap-1.5" id="preview-tags-container">
                  {selectedMacro.tags.map((tag) => (
                    <span key={tag} className="px-2 py-0.5 rounded-md text-xs bg-surface-container-high text-on-surface">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
              <div className="pt-2 flex flex-col gap-2">
                <button
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-primary hover:bg-on-primary-fixed-variant text-primary-foreground text-xs font-bold transition-all shadow-sm"
                  id="btn-copy-macro"
                  type="button"
                  onClick={handleCopyRendered}
                >
                  <PortalIcon name="content_copy" className="text-[18px]" />
                  Copy Rendered Text
                </button>
                <button
                  className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface text-xs font-semibold transition-all"
                  type="button"
                  onClick={handleInsertToTicket}
                >
                  <PortalIcon name="input" className="text-[18px]" />
                  Insert to Active Ticket #TK-9941
                </button>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    className="py-2 px-3 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface text-xs font-semibold transition-all flex items-center justify-center gap-1.5"
                    type="button"
                    onClick={() => openEditDrawer(selectedMacro)}
                  >
                    <PortalIcon name="edit" className="text-[15px]" />
                    Edit Macro
                  </button>
                  <button
                    className="py-2 px-3 rounded-xl bg-error-container/50 hover:bg-error-container text-error text-xs font-semibold transition-all flex items-center justify-center gap-1.5"
                    type="button"
                    onClick={() =>
                      selectedMacro.status === "Archived"
                        ? handleUnarchive(selectedMacro)
                        : handleOpenArchiveModal(selectedMacro)
                    }
                  >
                    <PortalIcon name={selectedMacro.status === "Archived" ? "unarchive" : "archive"} className="text-[15px]" />
                    {selectedMacro.status === "Archived" ? "Restore" : "Archive"}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="p-4 bg-surface-container-high/60 rounded-xl flex items-center justify-between flex-wrap gap-4 text-xs text-muted-foreground">
            <div className="flex items-center gap-2.5">
              <PortalIcon name="verified_user" className="text-[18px] text-primary" />
              <span>
                <strong className="text-on-surface font-semibold">
                  SEC Rule 17a-4 &amp; FINRA Rule 4511 Compliant Macro Vault
                </strong>{" "}
                — All canned response modifications, author signatures, and trader dispatches are cryptographically
                hashed in immutable WORM storage.
              </span>
            </div>
            <div className="flex items-center gap-2 font-mono text-[11px] text-tertiary">
              <span>Merkle Root:</span>
              <span className="bg-surface-container px-2 py-0.5 rounded">0x9f18a2...419c</span>
            </div>
          </div>
        </div>
      </div>

      {so0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/40 backdrop-blur-[3px] transition-opacity duration-300"
          id="modal-container"
          onClick={() => setSo0(false)}
        >
          <div
            className="w-full max-w-[560px] bg-surface-container-lowest rounded-2xl p-6 sm:p-7 shadow-[0_20px_60px_rgba(46,50,48,0.18)] flex flex-col gap-5 max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="w-12 h-12 rounded-2xl bg-error-container text-error flex items-center justify-center mb-4 shadow-sm">
                <PortalIcon name="archive" className="text-[26px]" />
              </div>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-headline text-2xl font-bold text-on-surface tracking-tight">
                    Archive Canned Response Template?
                  </h2>
                  <p className="text-sm text-on-surface-variant mt-1 leading-relaxed">
                    This action will deprecate this response template from active slash-command suggestions across all
                    trading support desks.
                  </p>
                </div>
              </div>
            </div>
            <div className="bg-surface-container-low rounded-xl p-4.5 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-headline font-bold text-base text-on-surface">{archiveTarget.title}</span>
                    <span className="font-mono text-xs px-2 py-0.5 bg-surface-container rounded-md font-semibold text-tertiary">
                      #{archiveTarget.id}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-1.5 text-xs text-muted-foreground">
                    <span className="font-medium text-on-surface-variant">Category: {archiveTarget.category}</span>
                    <span className="text-muted-foreground/60">•</span>
                    <span className="font-medium text-primary">
                      {archiveTarget.usage30d.toLocaleString()} dispatches
                    </span>
                  </div>
                </div>
                <PortalIcon name="verified" className="text-[20px] text-tertiary" />
              </div>
              <div className="bg-surface-container-high rounded-xl p-3 flex items-start gap-3">
                <PortalIcon name="warning" className="text-tertiary text-[20px] shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed text-on-surface">
                  <span className="font-bold text-tertiary uppercase tracking-wider block mb-0.5 text-[10px]">
                    High-Volume Template Alert
                  </span>
                  This macro is currently referenced in{" "}
                  <span className="font-bold text-on-surface">14 queued draft replies</span> and actively assigned to{" "}
                  <span className="font-bold text-on-surface">3 automated bot triage workflows</span>.
                </div>
              </div>
            </div>
            <div className="flex flex-col gap-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground font-label">
                Operational &amp; Regulatory Impact
              </h3>
              <ul className="text-xs text-on-surface-variant space-y-2 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-error shrink-0 mt-1.5"></span>
                  <span>
                    The macro identifier{" "}
                    <code className="font-mono text-on-surface bg-surface-container px-1 py-0.5 rounded text-[11px]">
                      #{archiveTarget.id}
                    </code>{" "}
                    will no longer trigger in slash-command completions (
                    <kbd className="text-[10px] font-mono bg-surface-container px-1 py-0.5 rounded">/macro</kbd>).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-tertiary shrink-0 mt-1.5"></span>
                  <span>
                    Active draft responses using this template will retain text, but dynamic parameter token updates
                    will freeze.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0 mt-1.5"></span>
                  <span>
                    Historic tickets with this response remain untouched in immutable WORM audit storage (
                    <span className="font-semibold text-on-surface">SEC Rule 17a-4</span>).
                  </span>
                </li>
              </ul>
              <div className="mt-2 flex flex-col gap-2">
                <label className="text-xs font-bold text-on-surface font-label">Deprecation Handling Protocol</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="relative flex items-start gap-3 p-3 rounded-xl bg-surface-container cursor-pointer transition-all hover:bg-surface-container-high has-[:checked]:bg-primary-container/20 has-[:checked]:text-on-surface">
                    <input
                      checked={deprecationMode === "soft"}
                      className="mt-0.5 accent-primary w-4 h-4"
                      name="deprecation_mode"
                      type="radio"
                      onChange={() => setDeprecationMode("soft")}
                    />
                    <div className="text-xs">
                      <span className="font-bold block text-on-surface">Soft Deprecate</span>
                      <span className="text-[11px] text-on-surface-variant leading-snug block mt-0.5">
                        Hide from new searches; permit active drafts to dispatch.
                      </span>
                    </div>
                  </label>
                  <label className="relative flex items-start gap-3 p-3 rounded-xl bg-surface-container cursor-pointer transition-all hover:bg-surface-container-high has-[:checked]:bg-error-container/30 has-[:checked]:text-on-surface">
                    <input
                      checked={deprecationMode === "hard"}
                      className="mt-0.5 accent-error w-4 h-4"
                      name="deprecation_mode"
                      type="radio"
                      onChange={() => setDeprecationMode("hard")}
                    />
                    <div className="text-xs">
                      <span className="font-bold block text-on-surface">Hard Revoke</span>
                      <span className="text-[11px] text-on-surface-variant leading-snug block mt-0.5">
                        Immediately purge from bot triage and block dispatch.
                      </span>
                    </div>
                  </label>
                </div>
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label
                  className="text-xs font-bold uppercase tracking-wider text-on-surface font-label flex items-center gap-1"
                  htmlFor="archive-reason"
                >
                  Operational Deprecation Reason
                  <span className="text-error font-bold">*</span>
                </label>
                <span className="text-[11px] font-mono text-muted-foreground">Logged to SEC WORM</span>
              </div>
              <div className="relative">
                <textarea
                  className="w-full bg-surface-container rounded-xl p-3 text-xs text-on-surface font-body placeholder:text-outline focus:outline-none focus:bg-surface-container-lowest focus:shadow-[0_0_0_2px_rgba(74,124,89,0.3)] transition-all resize-none leading-relaxed"
                  id="archive-reason"
                  rows={3}
                  value={archiveReason}
                  onChange={(e) => setArchiveReason(e.target.value)}
                />
              </div>
            </div>
            <div className="bg-surface-container-low p-3 rounded-xl flex items-start gap-2.5">
              <PortalIcon name="shield" className="text-muted-foreground text-[18px] shrink-0 mt-0.5" />
              <p className="text-[11px] text-on-surface-variant leading-relaxed">
                <span className="font-semibold text-on-surface">FINRA Rule 4511 &amp; SEC Rule 17a-4</span> require
                permanent audit trail records for all macro template revisions, replacements, and revocations. Signed by{" "}
                <span className="font-bold text-on-surface">Marcus Vance (CRO / Ops Principal)</span>.
              </p>
            </div>
            <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3 pt-2">
              <button
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-sm font-semibold text-on-surface-variant bg-surface-container hover:bg-surface-container-high transition-colors text-center"
                id="btn-cancel"
                type="button"
                onClick={() => setSo0(false)}
              >
                Cancel &amp; Retain Template
              </button>
              <button
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl text-sm font-bold text-destructive-foreground bg-error hover:opacity-95 shadow-md flex items-center justify-center gap-2 transition-all"
                id="btn-confirm"
                type="button"
                onClick={handleConfirmArchive}
              >
                <PortalIcon name="archive" className="text-[19px]" />
                <span>Confirm &amp; Archive Template</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {so1 && (
        <>
          <div
            className="fixed inset-0 bg-[#2e3230]/45 backdrop-blur-[2px] z-50 transition-opacity duration-300"
            id="slideover-backdrop"
            onClick={() => setSo1(false)}
          ></div>
          <aside
            aria-label="Create or Edit Canned Response Drawer"
            className="fixed end-0 top-0 h-screen w-full sm:w-[640px] max-w-[95vw] bg-surface-container-lowest z-50 flex flex-col shadow-2xl transition-transform duration-300 ease-in-out"
            id="response-slideover"
          >
            <div className="px-8 pt-7 pb-5 bg-surface-container-low shrink-0 relative flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="inline-flex items-center gap-2 font-mono text-[11px] text-primary bg-primary/10 px-3 py-1 rounded-full font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                  <span>{"MACRO TEMPLATE SPECIFICATION // v3.4 GOVERNANCE"}</span>
                </div>
                <button
                  aria-label="Close drawer"
                  className="w-8 h-8 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface-variant flex items-center justify-center transition-all cursor-pointer"
                  id="close-drawer-btn"
                  type="button"
                  onClick={() => setSo1(false)}
                >
                  <PortalIcon name="close" className="text-[19px]" />
                </button>
              </div>
              <div>
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-primary/15 text-primary flex items-center justify-center">
                    <PortalIcon name="auto_awesome" className="text-[18px]" />
                  </div>
                  <h2 className="font-headline text-xl font-bold text-on-surface tracking-tight">
                    {editingId ? `Edit Canned Response (#${editingId})` : "Create Canned Response"}
                  </h2>
                </div>
                <p className="text-xs text-on-surface-variant leading-relaxed mt-1 font-body">
                  Author standardized macro responses with dynamic syntax merge tokens, multi-tier escalation triggers,
                  and regulatory audit compliance.
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-8 py-6 space-y-7 bg-surface-container-lowest divide-y divide-surface-container/60">
              <section className="space-y-4 pt-1 first:pt-0">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <PortalIcon name="inventory_2" className="text-primary text-[16px]" />
                    Core Template Metadata
                  </h3>
                  <span className="text-[11px] font-mono text-outline">SEC Rule 17a-4 ID: #{draftSlug}</span>
                </div>
                <div className="space-y-3.5">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-on-surface" htmlFor="response-title">
                      Response Title
                    </label>
                    <input
                      className="w-full px-3.5 py-2.5 bg-surface-container rounded-xl text-sm text-on-surface font-semibold placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/30 transition-all"
                      id="response-title"
                      type="text"
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-on-surface" htmlFor="macro-slug">
                          Macro Identifier
                        </label>
                        <span className="text-[10px] text-primary font-semibold">Slash-Command Ready</span>
                      </div>
                      <div className="relative">
                        <span className="absolute start-3.5 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-muted-foreground">
                          #
                        </span>
                        <input
                          className="w-full ps-7 pe-3 py-2.5 bg-surface-container rounded-xl text-xs font-mono text-on-surface font-semibold focus:outline-none focus:ring-2 focus:ring-primary/30 transition-all"
                          id="macro-slug"
                          type="text"
                          value={draftSlug}
                          onChange={(e) => setDraftSlug(e.target.value)}
                        />
                      </div>
                      <p className="text-[11px] text-on-surface-variant flex items-center gap-1">
                        <PortalIcon name="info" className="text-[13px] text-tertiary" />
                        Auto-indexed for{" "}
                        <code className="font-mono bg-surface-container px-1 py-0.5 rounded text-[10px]">/macro</code>{" "}
                        prompt in chat
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-on-surface" htmlFor="macro-category">
                        Functional Category
                      </label>
                      <div className="relative">
                        <select
                          className="w-full appearance-none px-3.5 py-2.5 bg-surface-container rounded-xl text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30 transition-all pe-8"
                          id="macro-category"
                          value={draftCategory}
                          onChange={(e) => setDraftCategory(e.target.value)}
                        >
                          <option>Trading &amp; Rules</option>
                          <option>KYC &amp; Compliance</option>
                          <option>Technical &amp; Bridge</option>
                          <option>Payout &amp; Crypto</option>
                          <option>Refund &amp; Billing</option>
                          <option>Greetings &amp; Closings</option>
                          <option>Account Security</option>
                        </select>
                        <PortalIcon
                          name="expand_more"
                          className="text-[18px] text-muted-foreground absolute end-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        />
                      </div>
                      <p className="text-[11px] text-on-surface-variant">Determines routing policy &amp; desk clearance</p>
                    </div>
                  </div>
                  <div className="space-y-2 pt-1">
                    <span className="text-xs font-bold text-on-surface">Lifecycle &amp; Deployment State</span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {(
                        [
                          { val: "Published" as MacroStatus, label: "Enforced Active", sub: "Production" },
                          { val: "Draft Review" as MacroStatus, label: "Draft / Staging", sub: "Review mode" },
                          { val: "Archived" as MacroStatus, label: "Archived", sub: "Deprecated" },
                        ] as const
                      ).map((opt) => (
                        <label
                          key={opt.val}
                          className={`flex items-center gap-2.5 p-2.5 rounded-xl cursor-pointer transition-all ${
                            draftStatus === opt.val
                              ? "bg-primary/10 ring-1 ring-primary/30"
                              : "bg-surface-container hover:bg-surface-container-high"
                          }`}
                        >
                          <input
                            checked={draftStatus === opt.val}
                            className="accent-[#4a7c59] w-4 h-4 cursor-pointer"
                            name="macro-lifecycle"
                            type="radio"
                            onChange={() => setDraftStatus(opt.val)}
                          />
                          <div className="flex flex-col">
                            <span className="text-xs font-bold text-on-surface">{opt.label}</span>
                            <span
                              className={`text-[10px] ${
                                draftStatus === opt.val ? "text-primary font-semibold" : "text-muted-foreground"
                              }`}
                            >
                              {opt.sub}
                            </span>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </section>

              <section className="space-y-3 pt-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <PortalIcon name="data_object" className="text-tertiary text-[16px]" />
                    Dynamic Merge Syntax Tokens
                  </h3>
                  <span className="text-[11px] text-primary font-semibold bg-primary/10 px-2 py-0.5 rounded-full">
                    Interpolated at runtime
                  </span>
                </div>
                <p className="text-xs text-on-surface-variant">
                  Click token chips to immediately append them into the editor at your cursor position.
                </p>
                <div className="flex flex-wrap gap-1.5" id="token-chip-container">
                  {TOKEN_LIST.map((item) => (
                    <button
                      key={item.token}
                      className="token-btn px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-primary hover:text-primary-foreground text-xs font-mono text-on-surface font-medium transition-all flex items-center gap-1 shadow-sm"
                      type="button"
                      onClick={() => insertIntoEditor(item.token)}
                    >
                      <PortalIcon name={item.icon} className="text-[14px]" />
                      {item.token}
                    </button>
                  ))}
                </div>
              </section>

              <section className="space-y-2 pt-5">
                <div className="flex items-center justify-between">
                  <label
                    className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5"
                    htmlFor="template-editor"
                  >
                    <PortalIcon name="edit_note" className="text-primary text-[16px]" />
                    Response Template Content Editor
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded">
                      {activeTokensCount} Active Tokens
                    </span>
                    <span className="text-[11px] font-mono text-muted-foreground" id="char-counter">
                      {draftBody.length} / 2000 chars
                    </span>
                  </div>
                </div>
                <div className="bg-surface-container-low rounded-xl overflow-hidden shadow-sm">
                  <div className="flex items-center justify-between bg-surface-container px-3 py-1.5">
                    <div className="flex items-center gap-1">
                      <button
                        className="w-7 h-7 rounded hover:bg-surface-container-high text-on-surface flex items-center justify-center font-bold text-xs"
                        title="Bold"
                        type="button"
                        onClick={() => insertIntoEditor("**", "**")}
                      >
                        B
                      </button>
                      <button
                        className="w-7 h-7 rounded hover:bg-surface-container-high text-on-surface flex items-center justify-center italic font-serif text-xs"
                        title="Italic"
                        type="button"
                        onClick={() => insertIntoEditor("_", "_")}
                      >
                        I
                      </button>
                      <button
                        className="w-7 h-7 rounded hover:bg-surface-container-high text-on-surface flex items-center justify-center"
                        title="Inline Code"
                        type="button"
                        onClick={() => insertIntoEditor("`", "`")}
                      >
                        <PortalIcon name="code" className="text-[15px]" />
                      </button>
                      <div className="w-px h-4 bg-border/40 mx-1"></div>
                      <button
                        className="w-7 h-7 rounded hover:bg-surface-container-high text-on-surface flex items-center justify-center"
                        title="Insert Link"
                        type="button"
                        onClick={() => insertIntoEditor("[Compliance Portal](https://portal.terradesk.io)")}
                      >
                        <PortalIcon name="link" className="text-[15px]" />
                      </button>
                      <button
                        className="w-7 h-7 rounded hover:bg-surface-container-high text-on-surface flex items-center justify-center"
                        title="Bullet List"
                        type="button"
                        onClick={() => insertIntoEditor("\n- ")}
                      >
                        <PortalIcon name="format_list_bulleted" className="text-[15px]" />
                      </button>
                      <div className="w-px h-4 bg-border/40 mx-1"></div>
                      <button
                        className="flex items-center gap-1 px-2 py-1 rounded hover:bg-surface-container-high text-xs font-semibold text-primary"
                        type="button"
                        onClick={() => insertIntoEditor("Prop Rule 4.2 (Slippage & Gap Thresholds)")}
                      >
                        <PortalIcon name="tune" className="text-[14px]" />
                        <span>Rule Ref</span>
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground px-2 py-0.5 bg-surface-container-high rounded">
                        Markdown V2
                      </span>
                    </div>
                  </div>
                  <div className="p-3">
                    <textarea
                      ref={editorRef}
                      className="w-full bg-surface-container-lowest text-on-surface text-xs leading-relaxed p-3.5 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary/40 resize-none font-mono"
                      id="template-editor"
                      maxLength={2000}
                      rows={9}
                      value={draftBody}
                      onChange={(e) => setDraftBody(e.target.value)}
                    />
                  </div>
                </div>
              </section>

              <section className="space-y-2.5 pt-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <PortalIcon name="visibility" className="text-tertiary text-[16px]" />
                    Live Interpolation Preview Sandbox
                  </h3>
                  <span className="text-[11px] font-mono text-tertiary font-bold bg-tertiary-fixed px-2 py-0.5 rounded">
                    Live Simulation
                  </span>
                </div>
                <div className="bg-secondary-fixed/40 p-4 rounded-xl flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-muted-foreground bg-surface-container-lowest/80 p-2 rounded-lg">
                    <div className="flex items-center gap-1">
                      <span className="font-bold text-on-surface">Trader:</span>
                      <span className="text-primary font-semibold">Elena Althaus</span>
                    </div>
                    <span>•</span>
                    <div className="flex items-center gap-1">
                      <span className="font-bold text-on-surface">Login:</span>
                      <span className="text-on-surface">MT5-882049</span>
                    </div>
                    <span>•</span>
                    <div className="flex items-center gap-1">
                      <span className="font-bold text-on-surface">Time:</span>
                      <span className="text-on-surface">14:30 UTC</span>
                    </div>
                    <span>•</span>
                    <div className="flex items-center gap-1">
                      <span className="font-bold text-on-surface">Symbol:</span>
                      <span className="font-bold text-tertiary">EURUSD</span>
                    </div>
                  </div>
                  <div
                    className="text-xs leading-relaxed text-on-surface bg-surface-container-lowest p-3.5 rounded-lg whitespace-pre-wrap font-body"
                    id="interpolated-preview"
                  >
                    {interpolateMacro(draftBody)}
                  </div>
                </div>
              </section>

              <section className="space-y-4 pt-5 pb-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <PortalIcon name="security" className="text-primary text-[16px]" />
                  Classification Tags &amp; Desk Scope
                </h3>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-on-surface">Audit Taxonomies</label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {draftTags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container text-xs font-semibold text-on-surface"
                      >
                        #{tag}
                        <button
                          className="hover:text-error ms-0.5"
                          type="button"
                          onClick={() => setDraftTags((prev) => prev.filter((t) => t !== tag))}
                        >
                          <PortalIcon name="close" className="text-[13px]" />
                        </button>
                      </span>
                    ))}
                    {addingDraftTag ? (
                      <div className="flex items-center gap-1">
                        <input
                          className="w-28 px-2.5 py-1 rounded-full bg-surface-container text-xs text-on-surface outline-none focus:ring-1 focus:ring-primary"
                          placeholder="new-tag..."
                          type="text"
                          value={draftTagInput}
                          onChange={(e) => setDraftTagInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && draftTagInput.trim()) {
                              const clean = draftTagInput.trim().replace(/^#/, "").toLowerCase();
                              if (!draftTags.includes(clean)) setDraftTags((prev) => [...prev, clean]);
                              setDraftTagInput("");
                              setAddingDraftTag(false);
                            }
                          }}
                        />
                        <button
                          className="px-2.5 py-1 rounded-full bg-primary text-primary-foreground text-xs font-bold"
                          type="button"
                          onClick={() => {
                            if (draftTagInput.trim()) {
                              const clean = draftTagInput.trim().replace(/^#/, "").toLowerCase();
                              if (!draftTags.includes(clean)) setDraftTags((prev) => [...prev, clean]);
                            }
                            setDraftTagInput("");
                            setAddingDraftTag(false);
                          }}
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <button
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary/10 hover:bg-primary/20 text-xs font-semibold text-primary transition-all"
                        type="button"
                        onClick={() => setAddingDraftTag(true)}
                      >
                        <PortalIcon name="add" className="text-[14px]" />
                        Add tag
                      </button>
                    )}
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-on-surface">Authorized Operator Roles</label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {[
                      { role: "Tier-1 Support", desc: "Frontline staff" },
                      { role: "Risk Desk", desc: "Surveillance team" },
                      { role: "Exec Escalations", desc: "Officer approval" },
                    ].map((r) => {
                      const enabled = draftRoles.includes(r.role);
                      return (
                        <label
                          key={r.role}
                          className="flex items-center gap-2 p-2.5 bg-surface-container rounded-xl cursor-pointer hover:bg-surface-container-high transition-all"
                        >
                          <input
                            checked={enabled}
                            className="accent-[#4a7c59] w-4 h-4 rounded cursor-pointer"
                            type="checkbox"
                            onChange={() =>
                              setDraftRoles((prev) =>
                                enabled ? prev.filter((x) => x !== r.role) : [...prev, r.role]
                              )
                            }
                          />
                          <div className="flex flex-col">
                            <span className="text-xs font-bold text-on-surface">{r.role}</span>
                            <span className="text-[10px] text-muted-foreground">{r.desc}</span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </section>
            </div>

            <div className="px-8 py-4 bg-surface-container-low shrink-0 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-md">
              <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                <PortalIcon name="verified_user" className="text-primary text-[18px]" />
                <span className="text-[11px] leading-tight">SEC Rule 17a-4 WORM auto-hash enabled</span>
              </div>
              <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                <button
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-on-surface-variant hover:bg-surface-container transition-all cursor-pointer"
                  id="cancel-btn"
                  type="button"
                  onClick={() => setSo1(false)}
                >
                  Cancel
                </button>
                <button
                  className="bg-primary hover:bg-[#3d6649] text-primary-foreground px-5 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 shadow-sm transition-all cursor-pointer"
                  id="save-macro-btn"
                  type="button"
                  onClick={handleSaveMacro}
                >
                  <PortalIcon name="done_all" className="text-[17px]" />
                  <span>{editingId ? "Update & Publish Macro" : "Save & Publish Macro"}</span>
                </button>
              </div>
            </div>
          </aside>
        </>
      )}
    </>
  );
}
