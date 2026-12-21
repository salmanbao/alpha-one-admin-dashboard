"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

interface SupportTicket {
  id: string;
  subject: string;
  sublabel: string;
  status: "In Progress" | "Awaiting Operator" | "Escalated to Tier-3" | "Resolved";
  statusGroup: "open" | "pending" | "resolved";
  priority: "Low" | "Medium" | "High" | "Critical P1";
  updatedRelative: string;
  updatedUtc: string;
  engineerInitials: string;
  engineerName: string;
  engineerRole: string;
}

interface ChatMessage {
  id: string;
  sender: "sentinel" | "agent" | "operator";
  author: string;
  initials?: string;
  text: string;
  codeBlock?: string;
  time: string;
}

const INITIAL_TICKETS: SupportTicket[] = [
  {
    id: "#TCK-94182",
    subject: "FIX 4.4 Secondary Cross-connect Disconnect",
    sublabel: "Integrations & FIX Bridge · LD4",
    status: "In Progress",
    statusGroup: "open",
    priority: "High",
    updatedRelative: "12m ago",
    updatedUtc: "14:32 UTC",
    engineerInitials: "MV",
    engineerName: "Marcus Vance",
    engineerRole: "Principal Bridge Eng",
  },
  {
    id: "#TCK-94104",
    subject: "Sub-tenant White-Label DNS SSL Handshake Failure",
    sublabel: "Modules & White-label · Cloudflare Edge",
    status: "Awaiting Operator",
    statusGroup: "pending",
    priority: "Medium",
    updatedRelative: "1h 45m ago",
    updatedUtc: "13:00 UTC",
    engineerInitials: "SJ",
    engineerName: "Sarah Jenkins",
    engineerRole: "L3 Edge Architect",
  },
  {
    id: "#TCK-93981",
    subject: "Latency Spike on Binance Futures Bridge Gateway",
    sublabel: "Risk & Surveillance Rules · Tokyo TY3",
    status: "Escalated to Tier-3",
    statusGroup: "open",
    priority: "Critical P1",
    updatedRelative: "3h 10m ago",
    updatedUtc: "11:35 UTC",
    engineerInitials: "AT",
    engineerName: "Alex Thorne",
    engineerRole: "HFT Risk Lead",
  },
  {
    id: "#TCK-93820",
    subject: "WORM Storage Replication Lag on End-of-Day Snapshot",
    sublabel: "Audit & WORM Ledger · AWS us-east-1",
    status: "Resolved",
    statusGroup: "resolved",
    priority: "Low",
    updatedRelative: "Yesterday",
    updatedUtc: "19:22 UTC",
    engineerInitials: "DL",
    engineerName: "David Lin",
    engineerRole: "Storage Admin",
  },
  {
    id: "#TCK-93714",
    subject: "Request for Additional FIX Drop Copy Session",
    sublabel: "Account & Provisioning · CME Gateway",
    status: "Resolved",
    statusGroup: "resolved",
    priority: "Low",
    updatedRelative: "May 11, 2025",
    updatedUtc: "08:14 UTC",
    engineerInitials: "MV",
    engineerName: "Marcus Vance",
    engineerRole: "Principal Bridge Eng",
  },
];

const INITIAL_CHAT: ChatMessage[] = [
  {
    id: "m1",
    sender: "sentinel",
    author: "TerraDesk Sentinel",
    text: "Session opened for #TCK-94182. Marcus Vance from Infrastructure Operations assigned.",
    time: "14:32 UTC",
  },
  {
    id: "m2",
    sender: "agent",
    author: "Marcus Vance",
    initials: "MV",
    text: "Hello team, I see the packet drops on the secondary Equinix LD4 cross-connect. Let me pull the FIX 4.4 bridge telemetry logs.",
    time: "14:33 UTC",
  },
  {
    id: "m3",
    sender: "operator",
    author: "You",
    text: "Thanks Marcus, logs attached in the ticket. Latency spiked to 42ms before the heartbeat dropped.",
    time: "14:34 UTC · Delivered",
  },
  {
    id: "m4",
    sender: "agent",
    author: "Marcus Vance",
    initials: "MV",
    codeBlock: "LD4-ETH-2 link flapping at 00:02:18 UTC.\nFailover to secondary NY4 circuit engaged.",
    text: "I am actively verifying the BGP routing tables to stabilize LD4. Stand by for secondary loop reset.",
    time: "14:35 UTC",
  },
];

export function SupportContactStitchPage() {
  const { navigate } = usePlatform();

  const [tickets, setTickets] = React.useState<SupportTicket[]>(INITIAL_TICKETS);
  const [ticketSearch, setTicketSearch] = React.useState("");
  const [statusTab, setStatusTab] = React.useState<"all" | "open" | "pending" | "resolved">("all");

  // Ticket submission form
  const [subject, setSubject] = React.useState(
    "FIX 4.4 Bridge Drop on LD4 Secondary Cross-connect during Tokyo Market Open",
  );
  const [category, setCategory] = React.useState("Integrations & FIX Bridge");
  const [priority, setPriority] = React.useState("High (Major Operational Impact)");
  const [description, setDescription] = React.useState(
    "### Environment:\n- Cluster: Equinix LD4 (London)\n- Session ID: FIX.4.4:TERRA-ALPHA-01 -> LMAX-BRIDG-09\n- Timestamp of first incident: 2025-05-14 00:02:18 UTC\n\n### Observed Symptom:\nSecondary heartbeats ceased responding during liquidity inject phase. Order submission packets failed over to NY4 cross-connect resulting in ~48ms latency spike.\n\n### Reproduction / Log Excerpt:\n2025-05-14T00:02:18.491Z [ERR] HB_TIMEOUT: Expected SeqNum 104928, received 0. Forcing reset.",
  );
  const [attachments, setAttachments] = React.useState<{ name: string; size: string }[]>([
    { name: "ld4_bridge_heartbeat_err.log", size: "1.4 MB" },
  ]);
  const [lastCreatedTicket, setLastCreatedTicket] = React.useState<{
    id: string;
    priority: string;
    category: string;
    fileLabel: string;
  }>({
    id: "#TCK-94183",
    priority: "High (Major Operational Impact)",
    category: "Integrations & FIX Bridge",
    fileLabel: "ld4_bridge_heartbeat_err.log (1.4 MB)",
  });

  // Overlays
  const [so0, setSo0] = React.useState(false);
  const [so1, setSo1] = React.useState(false);

  // Live Chat state
  const [chatMessages, setChatMessages] = React.useState<ChatMessage[]>(INITIAL_CHAT);
  const [chatInput, setChatInput] = React.useState(
    "Marcus, could we run a diagnostic ping trace on NY4?",
  );

  const descRef = React.useRef<HTMLTextAreaElement>(null);

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));

  const filteredTickets = React.useMemo(() => {
    const q = ticketSearch.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusTab !== "all" && t.statusGroup !== statusTab) return false;
      if (!q) return true;
      return (
        t.id.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.sublabel.toLowerCase().includes(q) ||
        t.engineerName.toLowerCase().includes(q)
      );
    });
  }, [tickets, ticketSearch, statusTab]);

  const counts = React.useMemo(
    () => ({
      all: tickets.length,
      open: tickets.filter((t) => t.statusGroup === "open").length,
      pending: tickets.filter((t) => t.statusGroup === "pending").length,
      resolved: tickets.filter((t) => t.statusGroup === "resolved").length,
    }),
    [tickets],
  );

  const insertFormat = (before: string, after = "", placeholder = "text") => {
    const el = descRef.current;
    if (!el) {
      setDescription((prev) => `${prev}\n${before}${placeholder}${after}`);
      return;
    }
    const start = el.selectionStart ?? description.length;
    const end = el.selectionEnd ?? description.length;
    const selected = description.slice(start, end) || placeholder;
    setDescription(
      description.slice(0, start) + before + selected + after + description.slice(end),
    );
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + before.length + selected.length + after.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const mb = Math.max(0.1, file.size / (1024 * 1024)).toFixed(1);
    setAttachments((prev) => [...prev, { name: file.name, size: `${mb} MB` }]);
    toast({ title: "Artifact attached", description: `${file.name} (${mb} MB) queued for SHA-256 verification.` });
    e.target.value = "";
  };

  const handleCancelDraft = () => {
    setSubject("");
    setDescription("");
    setAttachments([]);
    toast({ title: "Draft cleared", description: "Ticket composer reset." });
  };

  const handleSubmitTicket = () => {
    if (!subject.trim() || !description.trim()) {
      toast({
        title: "Subject & diagnostics required",
        description: "Please provide a ticket subject and diagnostic description before dispatching.",
        variant: "destructive",
      });
      return;
    }
    const nextNum = 94183 + (tickets.length - INITIAL_TICKETS.length);
    const id = `#TCK-${nextNum}`;
    const mappedPriority: SupportTicket["priority"] = priority.includes("Critical")
      ? "Critical P1"
      : priority.includes("High")
        ? "High"
        : priority.includes("Medium")
          ? "Medium"
          : "Low";
    const newTicket: SupportTicket = {
      id,
      subject: subject.trim(),
      sublabel: `${category} · Equinix LD4`,
      status: "In Progress",
      statusGroup: "open",
      priority: mappedPriority,
      updatedRelative: "Just now",
      updatedUtc: new Date().toISOString().slice(11, 16) + " UTC",
      engineerInitials: "MV",
      engineerName: "Marcus Vance",
      engineerRole: "Principal Bridge Eng",
    };
    setTickets((prev) => [newTicket, ...prev]);
    setLastCreatedTicket({
      id,
      priority,
      category,
      fileLabel: attachments[0]
        ? `${attachments[0].name} (${attachments[0].size})`
        : "No external attachment",
    });
    recordAudit({
      action: "Create Support Ticket",
      entity: "SupportTicket",
      entityId: id,
      summary: `Submitted ${mappedPriority} ticket "${subject.trim()}" under ${category}`,
      module: "support",
    });
    setSo1(true);
  };

  const handleSendChat = () => {
    const text = chatInput.trim();
    if (!text) return;
    const nowUtc = new Date().toISOString().slice(11, 16) + " UTC";
    setChatMessages((prev) => [
      ...prev,
      {
        id: `op-${Date.now()}`,
        sender: "operator",
        author: "You",
        text,
        time: `${nowUtc} · Delivered`,
      },
      {
        id: `ag-${Date.now() + 1}`,
        sender: "agent",
        author: "Marcus Vance",
        initials: "MV",
        text: `Acknowledged: executing check for "${text.slice(0, 64)}" on LD4/NY4 telemetry nodes now.`,
        time: nowUtc,
      },
    ]);
    setChatInput("");
  };

  const handleQuickChatAction = (label: string, detail: string) => {
    const nowUtc = new Date().toISOString().slice(11, 16) + " UTC";
    setChatMessages((prev) => [
      ...prev,
      {
        id: `sys-${Date.now()}`,
        sender: "sentinel",
        author: "TerraDesk Sentinel",
        text: `${label}: ${detail}`,
        time: nowUtc,
      },
    ]);
    recordAudit({
      action: `Live Chat: ${label}`,
      entity: "LiveSupportSession",
      entityId: "#TCK-94182",
      summary: detail,
      module: "support",
    });
    toast({ title: label, description: detail });
  };

  const handleExportTickets = () => {
    exportToCsv(
      filteredTickets.map((t) => ({
        id: t.id,
        subject: t.subject,
        category: t.sublabel,
        status: t.status,
        priority: t.priority,
        updated: t.updatedUtc,
        engineer: t.engineerName,
      })),
      [
        { key: "id", label: "Ticket ID" },
        { key: "subject", label: "Subject" },
        { key: "category", label: "Scope" },
        { key: "status", label: "Status" },
        { key: "priority", label: "Priority" },
        { key: "updated", label: "Last Updated" },
        { key: "engineer", label: "Assigned Engineer" },
      ],
      "my-support-tickets",
    );
    toast({ title: "Tickets exported", description: `Exported ${filteredTickets.length} tickets to CSV.` });
  };

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="p-6 lg:p-8 space-y-8 max-w-[1600px] mx-auto w-full">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <nav className="flex items-center gap-2 text-on-surface-variant">
                <button
                  className="hover:text-primary transition-colors cursor-pointer"
                  type="button"
                  onClick={() => navigate("overview")}
                >
                  Platform Governance
                </button>
                <PortalIcon name="chevron_right" className="text-[14px]" />
                <button
                  className="hover:text-primary transition-colors cursor-pointer"
                  type="button"
                  onClick={() => navigate("support")}
                >
                  Support &amp; Helpdesk
                </button>
                <PortalIcon name="chevron_right" className="text-[14px]" />
                <span className="text-primary font-semibold">Support &amp; Contact</span>
              </nav>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary font-semibold tracking-wide text-[11px]">
                <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                <span>DEDICATED PROP-ADMIN DESK · VIP Priority SLA Active · 24/7 Global Infrastructure Desk</span>
              </div>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mt-1">
              <div className="space-y-1">
                <h1 className="font-headline text-3xl lg:text-4xl font-bold tracking-tight text-on-surface">
                  Support &amp; Contact
                </h1>
                <p className="text-sm text-on-surface-variant max-w-2xl leading-relaxed">
                  Direct engineering and operations escalation channel for prop-admin operators,
                  tenant administrators, and high-frequency risk desks.
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container-high text-on-surface text-xs font-semibold hover:bg-surface-container-highest transition-all shadow-sm"
                  type="button"
                  onClick={() => navigate("support-tickets")}
                >
                  <span>View All My Tickets ({tickets.length})</span>
                  <PortalIcon name="arrow_forward" className="text-[16px]" />
                </button>
                <button
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-error text-destructive-foreground text-xs font-bold hover:opacity-90 transition-all shadow-sm"
                  type="button"
                  onClick={() => {
                    recordAudit({
                      action: "Initiate Emergency Voice Hotline",
                      entity: "SupportEscalation",
                      summary: "Requested P1 Voice Bridge +1 (800) 555-PROP Ext 401",
                      severity: "warning",
                      module: "support",
                    });
                    toast({
                      title: "P1 Voice Bridge Ready",
                      description: "Dial +1 (800) 555-PROP (Ext 401) · Priority PIN #8841 dispatched.",
                    });
                  }}
                >
                  <PortalIcon name="call" className="text-[18px]" />
                  <span>Emergency Hotline (Voice)</span>
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                  My Open Tickets
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary/10 text-primary">
                  Normal Queue
                </span>
              </div>
              <div className="my-3">
                <div className="text-3xl font-headline font-bold text-on-surface">
                  {counts.open + counts.pending} Active
                </div>
                <div className="text-xs text-on-surface-variant mt-1">
                  {counts.open} In Progress · {counts.pending} Awaiting Operator
                </div>
              </div>
              <div className="h-1.5 w-full bg-surface-container rounded-full overflow-hidden">
                <div className="h-full bg-primary rounded-full" style={{ width: "42%" }}></div>
              </div>
            </div>
            <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                  Avg First Response Time
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary text-primary-foreground">
                  <PortalIcon name="trending_down" className="text-[12px]" />
                  <span>-2.1m vs target</span>
                </span>
              </div>
              <div className="my-3">
                <div className="text-3xl font-headline font-bold text-on-surface">8.4 min</div>
                <div className="text-xs text-on-surface-variant mt-1">SLA Target: &lt;15 min</div>
              </div>
              <div className="h-6 w-full flex items-end">
                <svg className="w-full h-5 text-primary" preserveAspectRatio="none" viewBox="0 0 100 24">
                  <path
                    d="M0,20 L15,18 L30,12 L45,15 L60,9 L75,11 L90,6 L100,5"
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeWidth={2.5}
                  ></path>
                </svg>
              </div>
            </div>
            <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                  SLA Adherence
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-tertiary-fixed text-on-tertiary-fixed">
                  Tier-1 Compliance
                </span>
              </div>
              <div className="my-3">
                <div className="text-3xl font-headline font-bold text-on-surface">99.4%</div>
                <div className="text-xs text-on-surface-variant mt-1">Last 90 days rolling audit</div>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-primary font-semibold">
                <PortalIcon name="verified" className="text-[14px]" />
                <span>Zero P1 Violations Recorded</span>
              </div>
            </div>
            <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                  Operator CSAT Rating
                </span>
                <div className="flex items-center text-tertiary">
                  <PortalIcon name="star" className="text-[14px]" fill />
                  <PortalIcon name="star" className="text-[14px]" fill />
                  <PortalIcon name="star" className="text-[14px]" fill />
                  <PortalIcon name="star" className="text-[14px]" fill />
                  <PortalIcon name="star" className="text-[14px]" fill />
                </div>
              </div>
              <div className="my-3">
                <div className="text-3xl font-headline font-bold text-on-surface">
                  4.92 <span className="text-sm font-normal text-on-surface-variant">/ 5.0</span>
                </div>
                <div className="text-xs text-on-surface-variant mt-1">
                  Based on 38 rated resolutions
                </div>
              </div>
              <div className="text-[11px] text-on-surface-variant font-medium">
                97.4% Positive Sentiment
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.4fr] gap-6">
            <div className="flex flex-col gap-6">
              <div className="p-6 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col justify-between h-full">
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="font-headline text-xl font-bold text-on-surface">
                        Escalation Channels
                      </h2>
                      <p className="text-xs text-on-surface-variant mt-0.5">
                        Direct access protocols categorized by urgency &amp; telemetry
                      </p>
                    </div>
                    <PortalIcon name="support_agent" className="text-primary text-[24px]" />
                  </div>
                  <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-surface-container-low transition-all hover:bg-surface-container flex flex-col gap-3">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-[#4a154b]/10 text-[#4a154b] flex items-center justify-center font-bold text-lg">
                            #
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-on-surface leading-none">
                                Slack Connect (#prop-admin-support)
                              </span>
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary/10 text-primary">
                                Live
                              </span>
                            </div>
                            <span className="text-xs text-on-surface-variant block mt-1">
                              Dedicated Tier-3 platform engineers &amp; desk ops
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs text-muted-foreground flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-primary"></span>4 engineers
                          actively on duty
                        </span>
                        <button
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-all"
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText("#prop-admin-support");
                            toast({
                              title: "Slack Connect channel ready",
                              description: "Copied #prop-admin-support and signaled on-duty bridge engineers.",
                            });
                          }}
                        >
                          <span>Join Slack</span>
                          <PortalIcon name="open_in_new" className="text-[14px]" />
                        </button>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-surface-container-low transition-all hover:bg-surface-container flex flex-col gap-3">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                            <PortalIcon name="mail" className="text-[20px]" />
                          </div>
                          <div>
                            <span className="text-sm font-bold text-on-surface leading-none">
                              Priority Desk Email
                            </span>
                            <span className="text-xs text-on-surface-variant block mt-1">
                              Audit-logged dispatch with PGP &amp; auto-ticket hook
                            </span>
                          </div>
                        </div>
                        <span className="text-[11px] font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded-full">
                          &lt;15m SLA
                        </span>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <code className="text-xs text-on-surface font-semibold bg-surface-container-high px-2 py-1 rounded-lg">
                          support-desk@terradesk.internal
                        </code>
                        <button
                          className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-highest transition-all"
                          title="Copy Address"
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText("support-desk@terradesk.internal");
                            toast({
                              title: "Copied to clipboard",
                              description: "support-desk@terradesk.internal copied.",
                            });
                          }}
                        >
                          <PortalIcon name="content_copy" className="text-[16px]" />
                        </button>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-surface-container-low transition-all hover:bg-surface-container flex flex-col gap-3">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-tertiary-container/30 text-tertiary flex items-center justify-center">
                            <PortalIcon name="call" className="text-[20px]" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-on-surface leading-none">
                                Voice Emergency Hotline
                              </span>
                              <span className="text-[10px] font-bold uppercase tracking-wider bg-tertiary/10 text-tertiary px-1.5 py-0.5 rounded">
                                Enterprise L1
                              </span>
                            </div>
                            <span className="text-xs text-on-surface-variant block mt-1">
                              Strictly for P1 liquidity disconnection &amp; trade blockages
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs font-mono font-bold text-on-surface">
                          +1 (800) 555-PROP (Ext 401)
                        </span>
                        <span className="text-xs text-primary font-semibold">24/7/365 On-Call</span>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-surface-container-low transition-all hover:bg-surface-container flex flex-col gap-3">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-3">
                          <div className="relative w-10 h-10 rounded-xl bg-primary-container text-primary-foreground flex items-center justify-center">
                            <PortalIcon name="chat" className="text-[20px]" />
                            <span className="absolute -top-1 -end-1 w-3 h-3 rounded-full bg-primary border-2 border-surface-container-lowest"></span>
                          </div>
                          <div>
                            <span className="text-sm font-bold text-on-surface leading-none">
                              Live Desk Chat
                            </span>
                            <span className="text-xs text-on-surface-variant block mt-1">
                              Direct screen-share &amp; packet inspection session
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs text-on-surface-variant">
                          Est. wait: <strong className="text-on-surface font-semibold">45 sec</strong>
                        </span>
                        <button
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-all"
                          id="liveChatTrigger"
                          type="button"
                          onClick={() => setSo0(true)}
                        >
                          <span>Start Live Chat</span>
                          <PortalIcon name="bolt" className="text-[14px]" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="mt-6 p-4 rounded-xl bg-surface-container-high flex items-start gap-3 text-xs leading-relaxed text-on-surface-variant">
                  <PortalIcon name="warning" className="text-tertiary text-[20px] shrink-0" />
                  <div>
                    <strong className="text-on-surface font-bold">
                      Fix Protocol Disconnection Warning:
                    </strong>{" "}
                    Encountering a FIX 4.4 bridge outage or liquidity disconnect? Call the 24/7
                    Emergency Line directly or ensure severity is tagged as{" "}
                    <span className="font-bold text-error">Critical (P1)</span> for automated
                    paging.
                  </div>
                </div>
              </div>
            </div>

            <div className="p-6 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col justify-between">
              <div>
                <div className="pb-5 mb-5 border-b border-surface-container-high">
                  <div className="flex items-center justify-between">
                    <h2 className="font-headline text-xl font-bold text-on-surface">
                      Submit Support Ticket
                    </h2>
                    <span className="text-xs font-mono text-on-surface-variant bg-surface-container px-2.5 py-1 rounded-lg">
                      TENANT: ten_alpha_01
                    </span>
                  </div>
                  <p className="text-xs text-on-surface-variant mt-1">
                    Tickets are cryptographically logged to the audit chain, assigned SLA countdown
                    timers, and dispatched to specialized engineers.
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1" htmlFor="ticket-subject">
                      Ticket Subject <span className="text-error">*</span>
                    </label>
                    <input
                      className="w-full bg-surface-container-low px-3.5 py-2.5 rounded-xl text-xs text-on-surface font-medium placeholder:text-on-surface-variant focus:outline-none focus:bg-surface-container-lowest transition-all"
                      id="ticket-subject"
                      placeholder="Summarize incident or request..."
                      type="text"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-on-surface mb-1" htmlFor="ticket-category">
                        Functional Category
                      </label>
                      <select
                        className="w-full bg-surface-container-low px-3.5 py-2.5 rounded-xl text-xs text-on-surface font-medium focus:outline-none transition-all"
                        id="ticket-category"
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                      >
                        <option>Integrations &amp; FIX Bridge</option>
                        <option>Account &amp; Provisioning</option>
                        <option>Risk &amp; Surveillance Rules</option>
                        <option>Tenants &amp; Billing</option>
                        <option>Audit &amp; WORM Ledger</option>
                        <option>Modules &amp; White-label</option>
                        <option>Other / Infrastructure</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-on-surface mb-1" htmlFor="ticket-priority">
                        Priority / Urgency Level
                      </label>
                      <select
                        className="w-full bg-surface-container-low px-3.5 py-2.5 rounded-xl text-xs font-bold text-tertiary focus:outline-none transition-all"
                        id="ticket-priority"
                        value={priority}
                        onChange={(e) => setPriority(e.target.value)}
                      >
                        <option>Low (Routine Inquiry)</option>
                        <option>Medium (Degraded Performance)</option>
                        <option>High (Major Operational Impact)</option>
                        <option>Critical (P1 Production Outage)</option>
                      </select>
                    </div>
                  </div>
                  <div className="px-3.5 py-2 rounded-xl bg-surface-container-low flex items-center justify-between text-xs">
                    <span className="text-on-surface-variant font-medium">Target Context:</span>
                    <span className="font-semibold text-on-surface">
                      Alpha Capital Media · Cluster LD4 Equinix (VLAN 402)
                    </span>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-on-surface" htmlFor="ticket-desc">
                        Detailed Diagnostics &amp; Impact Description{" "}
                        <span className="text-error">*</span>
                      </label>
                      <div className="flex items-center gap-1 bg-surface-container px-2 py-0.5 rounded-lg text-on-surface-variant text-[11px]">
                        <button
                          className="hover:text-on-surface px-1 font-bold"
                          type="button"
                          onClick={() => insertFormat("**", "**", "bold")}
                        >
                          B
                        </button>
                        <button
                          className="hover:text-on-surface px-1 italic"
                          type="button"
                          onClick={() => insertFormat("_", "_", "italic")}
                        >
                          I
                        </button>
                        <button
                          className="hover:text-on-surface px-1 font-mono"
                          type="button"
                          onClick={() => insertFormat("`", "`", "FIX_LOG")}
                        >
                          &lt;/&gt;
                        </button>
                        <button
                          className="hover:text-on-surface px-1"
                          type="button"
                          onClick={() => insertFormat("[", "](https://status.terradesk.internal)", "telemetry")}
                        >
                          link
                        </button>
                        <button
                          className="hover:text-on-surface px-1"
                          type="button"
                          onClick={() => insertFormat("\n- ", "", "Symptom detail")}
                        >
                          • list
                        </button>
                      </div>
                    </div>
                    <textarea
                      ref={descRef}
                      className="w-full bg-surface-container-low p-3 rounded-xl text-xs font-mono text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:bg-surface-container-lowest transition-all leading-relaxed"
                      id="ticket-desc"
                      placeholder="Provide timestamps, session IDs, and log excerpts..."
                      rows={6}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      Diagnostic Artifacts &amp; Telemetry Logs
                    </label>
                    <label className="p-4 rounded-xl bg-surface-container-low text-center flex flex-col items-center justify-center gap-1 cursor-pointer hover:bg-surface-container transition-all">
                      <input className="sr-only" type="file" onChange={handleFileUpload} />
                      <PortalIcon name="cloud_upload" className="text-[24px] text-primary" />
                      <span className="text-xs font-semibold text-on-surface">
                        Click to upload diagnostic files here
                      </span>
                      <span className="text-[11px] text-on-surface-variant">
                        PCAP captures, engine logs, core dumps, or PNG traces (Max 50MB)
                      </span>
                    </label>
                    {attachments.map((att) => (
                      <div
                        key={att.name}
                        className="mt-2 flex items-center justify-between px-3 py-1.5 rounded-xl bg-surface-container text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <PortalIcon name="description" className="text-[16px] text-primary" />
                          <span className="font-medium text-on-surface">{att.name}</span>
                          <span className="text-on-surface-variant font-mono text-[11px]">
                            ({att.size})
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-primary font-bold text-[11px]">✓ Ready</span>
                          <button
                            aria-label={`Remove ${att.name}`}
                            className="text-on-surface-variant hover:text-error transition-all"
                            type="button"
                            onClick={() =>
                              setAttachments((prev) => prev.filter((a) => a.name !== att.name))
                            }
                          >
                            <PortalIcon name="close" className="text-[16px]" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="mt-6 pt-4 flex items-center justify-end gap-3">
                <button
                  className="px-4 py-2.5 rounded-xl bg-surface-container text-on-surface text-xs font-semibold hover:bg-surface-container-high transition-all"
                  type="button"
                  onClick={handleCancelDraft}
                >
                  Cancel Draft
                </button>
                <button
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:opacity-90 shadow-md transition-all"
                  type="button"
                  onClick={handleSubmitTicket}
                >
                  <span>Submit Ticket &amp; Start SLA Clock</span>
                  <PortalIcon name="rocket_launch" className="text-[16px]" />
                </button>
              </div>
            </div>
          </div>

          <div className="p-6 rounded-xl bg-surface-container-lowest shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="font-headline text-xl font-bold text-on-surface">
                  My Recent Tickets
                </h2>
                <p className="text-xs text-on-surface-variant">
                  Live audit ledger of submitted incident reports and technical inquiries
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <PortalIcon
                    name="search"
                    className="absolute start-3 top-2.5 text-[16px] text-on-surface-variant"
                  />
                  <input
                    className="bg-surface-container-low ps-9 pe-3 py-1.5 rounded-xl text-xs text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:bg-surface-container-lowest transition-all w-52"
                    placeholder="Search ticket #, subject..."
                    type="text"
                    value={ticketSearch}
                    onChange={(e) => setTicketSearch(e.target.value)}
                  />
                </div>
                <div className="flex items-center gap-1 bg-surface-container-low p-1 rounded-xl text-xs font-semibold">
                  {(
                    [
                      ["all", `All (${counts.all})`],
                      ["open", `Open (${counts.open})`],
                      ["pending", `Pending (${counts.pending})`],
                      ["resolved", `Resolved (${counts.resolved})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      className={`px-2.5 py-1 rounded-lg transition-colors ${
                        statusTab === key
                          ? "bg-surface-container-lowest text-on-surface shadow-xs"
                          : "text-on-surface-variant hover:text-on-surface"
                      }`}
                      type="button"
                      onClick={() => setStatusTab(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container text-on-surface text-xs font-semibold hover:bg-surface-container-high transition-all"
                  type="button"
                  onClick={handleExportTickets}
                >
                  <PortalIcon name="download" className="text-[16px]" />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead>
                  <tr className="bg-surface-container-low text-on-surface-variant uppercase text-[10px] tracking-wider font-bold">
                    <th className="py-3 px-4 rounded-s-xl">Ticket #</th>
                    <th className="py-3 px-4">Subject &amp; Category</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Priority</th>
                    <th className="py-3 px-4">Last Updated</th>
                    <th className="py-3 px-4">Assigned Engineer</th>
                    <th className="py-3 px-4 text-end rounded-e-xl">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-container-high/40">
                  {filteredTickets.map((t) => (
                    <tr key={t.id} className="hover:bg-surface-container-low/50 transition-all">
                      <td className="py-3.5 px-4 font-mono font-bold text-primary">{t.id}</td>
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-on-surface">{t.subject}</div>
                        <div className="text-[11px] text-on-surface-variant">{t.sublabel}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold ${
                            t.status === "In Progress"
                              ? "bg-primary text-primary-foreground"
                              : t.status === "Escalated to Tier-3"
                                ? "bg-error-container text-destructive-foreground-container"
                                : t.status === "Awaiting Operator"
                                  ? "bg-surface-container-highest text-on-surface"
                                  : "bg-surface-container text-on-surface-variant"
                          }`}
                        >
                          <span>{t.status}</span>
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            t.priority === "Critical P1"
                              ? "bg-error text-destructive-foreground"
                              : t.priority === "High"
                                ? "bg-tertiary-fixed text-on-tertiary-fixed"
                                : "bg-surface-container text-on-surface"
                          }`}
                        >
                          {t.priority}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-on-surface-variant font-medium">
                        <div>{t.updatedRelative}</div>
                        <div className="text-[10px] font-mono text-muted-foreground">{t.updatedUtc}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full bg-primary/20 text-primary flex items-center justify-center font-bold text-[10px]">
                            {t.engineerInitials}
                          </div>
                          <div>
                            <span className="font-semibold text-on-surface block leading-tight">
                              {t.engineerName}
                            </span>
                            <span className="text-[10px] text-on-surface-variant">
                              {t.engineerRole}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-end">
                        <button
                          className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-all"
                          title="Open Ticket Detail Workspace"
                          type="button"
                          onClick={() => navigate("support-tickets")}
                        >
                          <PortalIcon name="open_in_new" className="text-[18px]" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-surface-container-low flex flex-col md:flex-row items-center justify-between gap-3 text-[11px] text-on-surface-variant">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-primary"></span>
              <span className="font-semibold text-on-surface">
                Platform Desk Service Hours: 24/7/365
              </span>
              <span className="text-surface-container-highest">|</span>
              <span>LD4 &amp; NY4 Dedicated Network Operations Centers</span>
            </div>
            <div className="flex items-center gap-3 font-mono text-[10px]">
              <span>SEC 17a-4 / FINRA WORM AUDITED</span>
              <span className="text-surface-container-highest">|</span>
              <span>SESSION #SUP-882049</span>
            </div>
          </div>
        </div>
      </div>

      {so0 && (
        <div
          className="fixed bottom-6 end-8 z-50 w-[420px] max-w-[92vw] h-[580px] bg-surface-container-lowest rounded-2xl shadow-2xl border border-surface-container-high flex flex-col overflow-hidden"
          id="live-desk-chat-widget"
        >
          <div className="bg-primary text-primary-foreground p-4 shrink-0 shadow-sm">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/15">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-white/20 flex items-center justify-center">
                  <PortalIcon name="support_agent" className="text-[18px] text-primary-foreground" />
                </div>
                <div>
                  <h3 className="text-xs font-bold leading-tight tracking-wide">
                    Platform Operations Desk
                  </h3>
                  <span className="text-[10px] text-primary-foreground-container leading-none block mt-0.5">
                    Institutional Live Support
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  className="w-7 h-7 rounded-lg hover:bg-white/15 flex items-center justify-center text-primary-foreground transition-all"
                  title="Minimize"
                  type="button"
                  onClick={() => setSo0(false)}
                >
                  <PortalIcon name="remove" className="text-[16px]" />
                </button>
                <button
                  className="px-2 py-1 rounded-lg bg-error/20 hover:bg-error text-primary-foreground text-[10px] font-bold border border-white/20 transition-all"
                  title="End Chat Session"
                  type="button"
                  onClick={() => {
                    recordAudit({
                      action: "End Live Support Chat",
                      entity: "LiveSupportSession",
                      entityId: "#TCK-94182",
                      summary: `Ended live desk chat (${chatMessages.length} messages archived)`,
                      module: "support",
                    });
                    setSo0(false);
                    toast({ title: "Live chat session ended", description: "Transcript archived to #TCK-94182." });
                  }}
                >
                  End Chat
                </button>
              </div>
            </div>
            <div className="flex items-center justify-between pt-2.5 text-xs">
              <div className="flex items-center gap-2.5">
                <div className="relative">
                  <div className="w-8 h-8 rounded-full bg-surface-container-lowest text-primary font-bold flex items-center justify-center text-xs shadow-xs">
                    MV
                  </div>
                  <span className="absolute bottom-0 end-0 w-2.5 h-2.5 bg-primary-fixed border-2 border-primary rounded-full animate-pulse"></span>
                </div>
                <div className="flex flex-col">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-[11px] leading-tight">Marcus Vance</span>
                    <span className="px-1.5 py-0.2 bg-white/20 text-[9px] rounded font-semibold tracking-wider uppercase">
                      L3 Edge
                    </span>
                  </div>
                  <span className="text-[10px] text-primary-foreground-container leading-none mt-0.5">
                    Principal Bridge Eng · Online
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 bg-black/15 px-2 py-1 rounded-lg text-[10px] font-mono">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
                <span>SLA: 00:42</span>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-high/60 px-4 py-1.5 border-b border-surface-container-high flex items-center justify-between text-[11px]">
            <div className="flex items-center gap-1.5 text-on-surface-variant font-medium">
              <PortalIcon name="confirmation_number" className="text-[14px] text-primary" />
              <span>Linked:</span>
              <span className="font-mono font-bold text-primary">#TCK-94182</span>
              <span className="text-[10px] text-on-surface-variant truncate max-w-[150px]">
                (LD4 Cross-connect Drop)
              </span>
            </div>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-tertiary-fixed text-on-tertiary-fixed">
              P2 High
            </span>
          </div>

          <div className="flex-1 p-4 overflow-y-auto space-y-3.5 bg-surface-container-lowest text-xs">
            {chatMessages.map((m) => {
              if (m.sender === "sentinel") {
                return (
                  <div key={m.id} className="flex items-start gap-2 max-w-[90%]">
                    <div className="w-6 h-6 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                      <PortalIcon name="smart_toy" className="text-[14px]" />
                    </div>
                    <div className="bg-surface-container-low p-2.5 rounded-xl rounded-tl-none border border-surface-container-high text-on-surface">
                      <p className="text-[11px] leading-relaxed">
                        <strong className="text-primary font-semibold">{m.author}:</strong> {m.text}
                      </p>
                      <span className="text-[9px] text-on-surface-variant block mt-1">{m.time}</span>
                    </div>
                  </div>
                );
              }
              if (m.sender === "operator") {
                return (
                  <div key={m.id} className="flex items-start justify-end gap-2">
                    <div className="bg-primary text-primary-foreground p-2.5 rounded-xl rounded-tr-none max-w-[85%] shadow-xs">
                      <p className="text-[11px] leading-relaxed">{m.text}</p>
                      <span className="text-[9px] text-primary-foreground-container text-end block mt-1">
                        {m.time}
                      </span>
                    </div>
                  </div>
                );
              }
              return (
                <div key={m.id} className="flex items-start gap-2 max-w-[95%]">
                  <div className="w-6 h-6 rounded-full bg-primary/20 text-primary font-bold flex items-center justify-center shrink-0 text-[10px] mt-0.5">
                    {m.initials ?? "MV"}
                  </div>
                  <div className="bg-surface-container p-3 rounded-xl rounded-tl-none text-on-surface space-y-2">
                    {m.codeBlock && (
                      <pre className="bg-surface-container-highest p-2 rounded-lg text-[10px] font-mono leading-tight overflow-x-auto text-on-surface border border-surface-container-high">
                        {m.codeBlock}
                      </pre>
                    )}
                    <p className="text-[11px] text-on-surface leading-tight font-medium">{m.text}</p>
                    <span className="text-[9px] text-on-surface-variant block mt-0.5">{m.time}</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="px-3 py-1.5 bg-surface-container-low border-t border-surface-container-high flex items-center gap-1.5 overflow-x-auto shrink-0">
            <button
              className="px-2 py-1 rounded-full bg-surface-container hover:bg-surface-container-highest text-on-surface text-[10px] font-semibold whitespace-nowrap transition-all border border-surface-container-high inline-flex items-center gap-1"
              type="button"
              onClick={() =>
                handleQuickChatAction(
                  "Request Screen Share",
                  "Encrypted diagnostic viewer session invite dispatched.",
                )
              }
            >
              <PortalIcon name="screen_share" className="text-[12px] text-primary" />
              Request Screen Share
            </button>
            <button
              className="px-2 py-1 rounded-full bg-surface-container hover:bg-surface-container-highest text-on-surface text-[10px] font-semibold whitespace-nowrap transition-all border border-surface-container-high inline-flex items-center gap-1"
              type="button"
              onClick={() =>
                handleQuickChatAction(
                  "Generate Diag Bundle",
                  "Collected LD4 heartbeat logs + BGP route snapshot (2.1 MB).",
                )
              }
            >
              <PortalIcon name="receipt_long" className="text-[12px] text-primary" />
              Generate Diag Bundle
            </button>
            <button
              className="px-2 py-1 rounded-full bg-error-container hover:bg-error hover:text-destructive-foreground text-destructive-foreground-container text-[10px] font-bold whitespace-nowrap transition-all inline-flex items-center gap-1"
              type="button"
              onClick={() =>
                handleQuickChatAction(
                  "Escalate to P1",
                  "Ticket escalated to P1 Emergency Bridge Desk with PagerDuty override.",
                )
              }
            >
              <PortalIcon name="priority_high" className="text-[12px]" />
              Escalate to P1
            </button>
          </div>

          <div className="p-3 bg-surface-container-lowest border-t border-surface-container-high shrink-0">
            <div className="flex items-center gap-2 bg-surface-container-low px-3 py-2 rounded-xl border border-surface-container-high focus-within:border-primary focus-within:bg-surface-container-lowest transition-all">
              <label
                className="text-on-surface-variant hover:text-on-surface p-0.5 rounded transition-all shrink-0 cursor-pointer"
                title="Attach PCAP / Log Artifact"
              >
                <input
                  className="sr-only"
                  type="file"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      handleQuickChatAction("Artifact Shared", `Uploaded ${file.name} into session.`);
                    }
                    e.target.value = "";
                  }}
                />
                <PortalIcon name="attach_file" className="text-[18px]" />
              </label>
              <input
                className="flex-1 bg-transparent text-xs text-on-surface placeholder:text-on-surface-variant focus:outline-none"
                placeholder="Type your message or paste log snippet..."
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleSendChat();
                  }
                }}
              />
              <button
                className="w-8 h-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center hover:opacity-90 shadow-sm shrink-0 transition-all"
                title="Send Message"
                type="button"
                onClick={handleSendChat}
              >
                <PortalIcon name="send" className="text-[16px]" />
              </button>
            </div>
            <div className="flex items-center justify-between px-1 pt-1.5 text-[9px] text-on-surface-variant">
              <span className="flex items-center gap-1">
                <PortalIcon name="verified_user" className="text-[11px] text-primary" />
                End-to-end encrypted ledger hook
              </span>
              <span>Press Return ↵ to send</span>
            </div>
          </div>
        </div>
      )}

      {so1 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/50 backdrop-blur-sm"
          id="ticketConfirmationModal"
        >
          <div className="max-w-lg w-full bg-surface-container-lowest rounded-2xl shadow-2xl border border-surface-container-high overflow-hidden transition-all">
            <div className="p-6 pb-4 flex flex-col items-center text-center relative">
              <button
                className="absolute top-4 end-4 p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-all"
                title="Close modal"
                type="button"
                onClick={() => setSo1(false)}
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
              <div className="relative flex items-center justify-center mb-3">
                <span className="absolute w-14 h-14 rounded-full bg-primary/20 animate-ping"></span>
                <div className="w-12 h-12 rounded-full bg-primary flex items-center justify-center shadow-md relative z-10">
                  <PortalIcon name="check" className="text-primary-foreground text-[28px]" />
                </div>
              </div>
              <h3 className="font-headline text-xl font-bold text-on-surface leading-snug">
                Ticket {lastCreatedTicket.id} Created &amp; SLA Clock Initiated
              </h3>
              <p className="text-xs text-on-surface-variant mt-1 max-w-sm">
                Dispatched to Tier-3 Infrastructure &amp; FIX Protocol Engineering Desk
              </p>
            </div>
            <div className="px-6 py-2">
              <div className="rounded-xl bg-surface-container-low border border-surface-container-high p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <span className="text-on-surface-variant font-medium">Priority:</span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-tertiary-fixed text-on-tertiary-fixed">
                      {lastCreatedTicket.priority}
                    </span>
                  </div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-[11px] font-bold font-mono">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                    <span>14:58 remaining SLA</span>
                  </div>
                </div>
                <div className="text-xs flex items-center justify-between text-on-surface-variant pt-1 border-t border-surface-container-high/60">
                  <div>
                    <span className="font-medium">Category:</span>
                    <span className="text-on-surface font-semibold ms-1">
                      {lastCreatedTicket.category}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono font-medium text-muted-foreground">LD4 (VLAN 402)</div>
                </div>
                <div className="pt-1 border-t border-surface-container-high/60">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5 text-on-surface font-medium truncate">
                      <PortalIcon name="description" className="text-[16px] text-primary shrink-0" />
                      <span className="truncate">{lastCreatedTicket.fileLabel}</span>
                    </div>
                    <span className="text-primary text-[10px] font-bold shrink-0 ms-2">
                      ✓ Verified
                    </span>
                  </div>
                </div>
              </div>
            </div>
            <div className="p-6 pt-5 bg-surface-container-low/50 border-t border-surface-container-high mt-4 flex flex-col sm:flex-row items-center justify-between gap-3">
              <button
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container text-on-surface text-xs font-semibold hover:bg-surface-container-high transition-all text-center"
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(`#inc-${lastCreatedTicket.id.replace("#", "").toLowerCase()}`);
                  toast({
                    title: "Incident Slack war-room joined",
                    description: `Channel for ${lastCreatedTicket.id} opened.`,
                  });
                }}
              >
                <span>Join Incident Slack</span>
                <PortalIcon name="open_in_new" className="text-[14px]" />
              </button>
              <div className="w-full sm:w-auto flex items-center gap-2 justify-end">
                <button
                  className="px-3.5 py-2 rounded-xl text-on-surface-variant text-xs font-semibold hover:bg-surface-container transition-all"
                  type="button"
                  onClick={() => setSo1(false)}
                >
                  Close
                </button>
                <button
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:opacity-90 shadow-sm transition-all"
                  type="button"
                  onClick={() => {
                    setSo1(false);
                    navigate("support-tickets");
                  }}
                >
                  <span>View Ticket in Queue</span>
                  <PortalIcon name="arrow_forward" className="text-[14px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
