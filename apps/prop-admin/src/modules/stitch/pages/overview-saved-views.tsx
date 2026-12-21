"use client";

/**
 * Saved Views / Multi-dashboard Switcher — Stitch conversion (view-id: `overview-saved-views`)
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { usePlatform, type ViewId } from "@/lib/platform/platform-context";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";

type SortMode = "last_used" | "recent" | "alpha" | "starred";
type LayoutMode = "grid" | "list";

interface SavedViewRecord {
  id: string;
  title: string;
  description: string;
  category: string;
  targetView: ViewId;
  createdLabel: string;
  usedLabel: string;
  recencyRank: number;
  isDefault: boolean;
  visibility: "Private" | "Shared";
  starred: boolean;
  tags: string[];
  owner: string;
  previewVariant: "risk" | "executive" | "telemetry" | "payouts" | "funnel" | "cluster";
  sharedRoles: string[];
  rolePermissions: {
    riskOfficers: boolean;
    deskSupervisors: boolean;
    juniorQuants: boolean;
    externalAuditors: boolean;
  };
  tenantWideBroadcast: boolean;
  defaultMemberPerm: string;
  lockLayout: boolean;
  notifyTeam: boolean;
}

const INITIAL_VIEWS: SavedViewRecord[] = [
  {
    id: "VW-LDN-094",
    title: "London Morning Risk War-Room",
    description:
      "High-density desk view monitoring live drawdown spikes, soft-close breaches, and FIX 4.4 bridge latency during London open.",
    category: "Risk & Surveillance (High Priority Alerts)",
    targetView: "risk",
    createdLabel: "Created: May 2, 2025",
    usedLabel: "Used: 12 min ago",
    recencyRank: 1,
    isDefault: true,
    visibility: "Private",
    starred: true,
    tags: ["#RiskWarRoom", "#FIX44", "#Drawdown", "#LondonDesk"],
    owner: "Marcus Vance",
    previewVariant: "risk",
    sharedRoles: ["Risk Officers (3)", "Desk Supervisors (2)", "Head of Trading"],
    rolePermissions: {
      riskOfficers: true,
      deskSupervisors: true,
      juniorQuants: false,
      externalAuditors: false,
    },
    tenantWideBroadcast: false,
    defaultMemberPerm: "View Only (Recommended)",
    lockLayout: true,
    notifyTeam: true,
  },
  {
    id: "VW-EXEC-102",
    title: "Executive C-Suite Overview",
    description:
      "Consolidated high-level KPI scorecard displaying firm-wide ARR, pass decay velocities, and payout distributions for weekly board reviews.",
    category: "Executive Scorecards & Board KPI",
    targetView: "overview",
    createdLabel: "By Marcus Vance",
    usedLabel: "Used: Today 08:30 UTC",
    recencyRank: 2,
    isDefault: false,
    visibility: "Shared",
    starred: true,
    tags: ["#Executive", "#Revenue", "#KPIs", "#WeeklyReport"],
    owner: "Marcus Vance",
    previewVariant: "executive",
    sharedRoles: ["Executive Board", "Finance Controllers"],
    rolePermissions: {
      riskOfficers: true,
      deskSupervisors: true,
      juniorQuants: true,
      externalAuditors: false,
    },
    tenantWideBroadcast: true,
    defaultMemberPerm: "View Only (Recommended)",
    lockLayout: true,
    notifyTeam: true,
  },
  {
    id: "VW-INF-211",
    title: "STP Latency & Bridge Telemetry",
    description:
      "Infrastructure war-room tracking sub-millisecond execution tick latency, MT5 gateway bridge health, and liquidity routing queues.",
    category: "Order Routing & STP Gateway Telemetry",
    targetView: "reports",
    createdLabel: "By Tech Ops",
    usedLabel: "Used: Yesterday 16:45 UTC",
    recencyRank: 3,
    isDefault: false,
    visibility: "Shared",
    starred: true,
    tags: ["#STP", "#Infrastructure", "#Bridges", "#Latency"],
    owner: "Tech Ops",
    previewVariant: "telemetry",
    sharedRoles: ["L3 Edge Architects", "Desk Supervisors (2)"],
    rolePermissions: {
      riskOfficers: false,
      deskSupervisors: true,
      juniorQuants: true,
      externalAuditors: false,
    },
    tenantWideBroadcast: false,
    defaultMemberPerm: "Can Duplicate as Custom",
    lockLayout: false,
    notifyTeam: false,
  },
  {
    id: "VW-SET-304",
    title: "Daily Settlement & Payout Approvals",
    description:
      "Focused operations triage workspace for finance officers verifying compliance KYC clearings and executing two-person payout batches.",
    category: "Financial Settlement & AML Clearing",
    targetView: "payouts-pending",
    createdLabel: "Created: May 4, 2025",
    usedLabel: "Used: May 17, 2025",
    recencyRank: 4,
    isDefault: false,
    visibility: "Shared",
    starred: false,
    tags: ["#Payouts", "#Compliance", "#Wise", "#AML"],
    owner: "Elena Althaus",
    previewVariant: "payouts",
    sharedRoles: ["Treasury Signers", "AML Compliance Officers"],
    rolePermissions: {
      riskOfficers: true,
      deskSupervisors: false,
      juniorQuants: false,
      externalAuditors: true,
    },
    tenantWideBroadcast: false,
    defaultMemberPerm: "View Only (Recommended)",
    lockLayout: true,
    notifyTeam: true,
  },
  {
    id: "VW-EVL-408",
    title: "Challenge Funnel & Passing Velocity",
    description:
      "Evaluations desk layout analyzing stage throughput, failure points, and coupon-assisted conversion rates across all challenges.",
    category: "Executive Scorecards & Board KPI",
    targetView: "challenges",
    createdLabel: "Created: Apr 29, 2025",
    usedLabel: "Used: 3 days ago",
    recencyRank: 5,
    isDefault: false,
    visibility: "Private",
    starred: false,
    tags: ["#Challenges", "#Evaluations", "#Funnel", "#Decay"],
    owner: "Marcus Vance",
    previewVariant: "funnel",
    sharedRoles: [],
    rolePermissions: {
      riskOfficers: true,
      deskSupervisors: false,
      juniorQuants: false,
      externalAuditors: false,
    },
    tenantWideBroadcast: false,
    defaultMemberPerm: "View Only (Recommended)",
    lockLayout: true,
    notifyTeam: false,
  },
  {
    id: "VW-SUR-519",
    title: "Copy Trading & Cluster Surveillance",
    description:
      "Surveillance view identifying cross-account latency arbitrage, synchronized EA trading clusters, and multi-login VPN collisions.",
    category: "Risk & Surveillance (High Priority Alerts)",
    targetView: "risk-cases",
    createdLabel: "Created: May 12, 2025",
    usedLabel: "Used: 4 days ago",
    recencyRank: 6,
    isDefault: false,
    visibility: "Shared",
    starred: false,
    tags: ["#Surveillance", "#CopyTrading", "#EADetection", "#IPCluster"],
    owner: "Elena Rostova",
    previewVariant: "cluster",
    sharedRoles: ["Quant Surveillance", "Risk Officers (3)"],
    rolePermissions: {
      riskOfficers: true,
      deskSupervisors: true,
      juniorQuants: true,
      externalAuditors: false,
    },
    tenantWideBroadcast: false,
    defaultMemberPerm: "View Only (Recommended)",
    lockLayout: true,
    notifyTeam: true,
  },
];

const EXTRA_ROLES = ["Treasury Desk", "Quant Surveillance", "Compliance Officers", "On-Call L3 Ops"];

function ViewMiniPreview({ variant }: { variant: SavedViewRecord["previewVariant"] }) {
  if (variant === "risk") {
    return (
      <div className="bg-surface-container rounded-lg p-3.5 mb-4 h-32 flex flex-col justify-between overflow-hidden relative">
        <div className="flex items-center justify-between text-[10px] font-mono text-muted-foreground mb-1">
          <span>LIVE DRAWDOWN &amp; VAR</span>
          <span className="text-primary font-bold">BRIDGED · 0.42ms</span>
        </div>
        <div className="flex items-end gap-2 flex-1 pt-1">
          <div className="w-1/2 h-full flex flex-col justify-end">
            <svg className="w-full h-12 text-primary" fill="none" viewBox="0 0 100 30">
              <path d="M0 25 Q20 28, 40 15 T70 8 T100 18" fill="none" stroke="currentColor" strokeWidth={2} />
              <path d="M0 25 Q20 28, 40 15 T70 8 T100 18 L100 30 L0 30 Z" fill="currentColor" fillOpacity="0.15" />
            </svg>
            <div className="text-[9px] font-mono text-muted-foreground text-center mt-1">VaR Peak -1.4%</div>
          </div>
          <div className="w-1/2 h-full grid grid-cols-2 gap-1 p-1 bg-surface-container-high rounded">
            <div className="bg-primary/20 rounded flex items-center justify-center text-[9px] font-mono font-bold text-on-surface">LD4</div>
            <div className="bg-primary-container/40 rounded flex items-center justify-center text-[9px] font-mono font-bold text-on-surface">NY4</div>
            <div className="bg-tertiary/20 rounded flex items-center justify-center text-[9px] font-mono font-bold text-on-surface">TY3</div>
            <div className="bg-primary/30 rounded flex items-center justify-center text-[9px] font-mono font-bold text-on-surface">FR2</div>
          </div>
        </div>
      </div>
    );
  }
  if (variant === "executive") {
    return (
      <div className="bg-surface-container rounded-lg p-3.5 mb-4 h-32 flex flex-col justify-between overflow-hidden relative">
        <div className="flex items-center justify-between text-[10px] font-mono text-muted-foreground mb-1">
          <span>REVENUE &amp; PASS MARGIN</span>
          <span className="text-on-surface font-bold">$1.42M ARR</span>
        </div>
        <div className="flex items-end justify-between gap-3 h-14 pt-1">
          <div className="flex items-end gap-1.5 h-full w-24">
            <div className="w-3 bg-primary-container h-8 rounded-t"></div>
            <div className="w-3 bg-primary-container h-10 rounded-t"></div>
            <div className="w-3 bg-primary h-12 rounded-t"></div>
            <div className="w-3 bg-primary h-14 rounded-t"></div>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative w-12 h-12">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                <path className="text-surface-container-high" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="currentColor" strokeWidth={4}></path>
                <path className="text-primary" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="currentColor" strokeDasharray="84, 100" strokeLinecap="round" strokeWidth={4}></path>
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-[10px] font-mono font-bold text-on-surface">84%</span>
            </div>
            <div className="text-[9px] font-mono text-muted-foreground leading-tight">
              <div>PASS</div>
              <div className="font-bold text-primary">MARGIN</div>
            </div>
          </div>
        </div>
      </div>
    );
  }
  if (variant === "telemetry") {
    return (
      <div className="bg-surface-container rounded-lg p-3.5 mb-4 h-32 flex flex-col justify-between overflow-hidden relative">
        <div className="flex items-center justify-between text-[10px] font-mono text-muted-foreground mb-1">
          <span>BRIDGE TELEMETRY</span>
          <span className="text-tertiary font-bold">MT5 GATEWAY</span>
        </div>
        <div className="flex items-center justify-between gap-3 h-14">
          <div className="space-y-1.5 flex-1">
            <div className="flex justify-between text-[9px] font-mono">
              <span className="text-muted-foreground">LD4-EQ</span>
              <span className="font-bold text-on-surface">0.18ms</span>
            </div>
            <div className="w-full bg-surface-container-high rounded-full h-1.5 overflow-hidden">
              <div className="bg-primary h-full rounded-full" style={{ width: "25%" }}></div>
            </div>
            <div className="flex justify-between text-[9px] font-mono">
              <span className="text-muted-foreground">NY4-AUR</span>
              <span className="font-bold text-on-surface">0.84ms</span>
            </div>
            <div className="w-full bg-surface-container-high rounded-full h-1.5 overflow-hidden">
              <div className="bg-primary h-full rounded-full" style={{ width: "60%" }}></div>
            </div>
          </div>
          <div className="h-10 flex items-end gap-1 px-2 border-s border-surface-container-high">
            <div className="w-1.5 bg-primary/40 h-3 rounded-t"></div>
            <div className="w-1.5 bg-primary/70 h-6 rounded-t"></div>
            <div className="w-1.5 bg-primary h-10 rounded-t"></div>
            <div className="w-1.5 bg-primary/80 h-8 rounded-t"></div>
          </div>
        </div>
      </div>
    );
  }
  if (variant === "payouts") {
    return (
      <div className="bg-surface-container rounded-lg p-3.5 mb-4 h-32 flex flex-col justify-between overflow-hidden relative">
        <div className="flex items-center justify-between text-[10px] font-mono text-muted-foreground mb-1">
          <span>PAYOUT DISBURSEMENTS</span>
          <span className="text-primary font-bold">18 PENDING</span>
        </div>
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between bg-surface-container-high/60 px-2 py-1 rounded text-[10px] font-mono">
            <span className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>Wise Batch #410
            </span>
            <span className="font-bold text-on-surface">$128.4k</span>
          </div>
          <div className="flex items-center justify-between bg-surface-container-high/60 px-2 py-1 rounded text-[10px] font-mono">
            <span className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-tertiary"></span>USDT-ERC20 Batch #12
            </span>
            <span className="font-bold text-on-surface">$84.9k</span>
          </div>
        </div>
      </div>
    );
  }
  if (variant === "funnel") {
    return (
      <div className="bg-surface-container rounded-lg p-3.5 mb-4 h-32 flex flex-col justify-between overflow-hidden relative">
        <div className="flex items-center justify-between text-[10px] font-mono text-muted-foreground mb-1">
          <span>STAGE THROUGHPUT</span>
          <span className="text-on-surface font-bold">12.4% PASS-THRU</span>
        </div>
        <div className="flex flex-col justify-center gap-1.5 h-14 pt-1">
          <div className="w-full bg-primary/20 h-3 rounded flex items-center justify-between px-2 text-[8px] font-mono">
            <span>PHASE 1 (10,420)</span>
            <span>100%</span>
          </div>
          <div className="w-3/4 bg-primary/40 h-3 rounded flex items-center justify-between px-2 text-[8px] font-mono">
            <span>PHASE 2 (3,126)</span>
            <span>30%</span>
          </div>
          <div className="w-1/3 bg-primary h-3 rounded flex items-center justify-between px-2 text-[8px] font-mono text-primary-foreground">
            <span>FUNDED (1,290)</span>
            <span>12.4%</span>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="bg-surface-container rounded-lg p-3.5 mb-4 h-32 flex flex-col justify-between overflow-hidden relative">
      <div className="flex items-center justify-between text-[10px] font-mono text-muted-foreground mb-1">
        <span>CLUSTER SURVEILLANCE</span>
        <span className="text-error font-bold">2 FLAGS</span>
      </div>
      <div className="relative w-full h-14 flex items-center justify-center">
        <svg className="w-full h-full text-muted-foreground/60" viewBox="0 0 160 50">
          <line stroke="currentColor" strokeDasharray="2 2" strokeWidth={1.5} x1={30} x2={80} y1={25} y2={15}></line>
          <line stroke="currentColor" strokeWidth={1.5} x1={80} x2={130} y1={15} y2={25}></line>
          <line stroke="currentColor" strokeWidth={1.5} x1={80} x2={80} y1={15} y2={40}></line>
          <circle className="fill-primary" cx={30} cy={25} r={5}></circle>
          <circle className="fill-error" cx={80} cy={15} r={7}></circle>
          <circle className="fill-primary" cx={130} cy={25} r={5}></circle>
          <circle className="fill-tertiary" cx={80} cy={40} r={4}></circle>
        </svg>
        <span className="absolute bottom-0 end-1 text-[9px] font-mono text-muted-foreground">EA_ARB_CL_09</span>
      </div>
    </div>
  );
}

export function OverviewSavedViewsStitchPage() {
  const { navigate } = usePlatform();

  const [views, setViews] = React.useState<SavedViewRecord[]>(INITIAL_VIEWS);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [tagFilter, setTagFilter] = React.useState("All Tags");
  const [sortMode, setSortMode] = React.useState<SortMode>("last_used");
  const [layoutMode, setLayoutMode] = React.useState<LayoutMode>("grid");
  const [openMenuId, setOpenMenuId] = React.useState<string | null>(null);

  const importInputRef = React.useRef<HTMLInputElement | null>(null);

  // Save / Edit drawer (`so0`)
  const [so0, setSo0] = React.useState(false);
  const [editingViewId, setEditingViewId] = React.useState<string | null>(null);
  const [draftName, setDraftName] = React.useState("London Morning Risk War-Room");
  const [draftDesc, setDraftDesc] = React.useState(
    "High-density desk view monitoring live drawdown velocity, soft-close breaches, and FIX 4.4 bridge latency during London open."
  );
  const [draftCategory, setDraftCategory] = React.useState(
    "Risk & Surveillance (High Priority Alerts)"
  );
  const [draftTags, setDraftTags] = React.useState<string[]>([
    "#RiskWarRoom",
    "#LondonDesk",
    "#Drawdown",
    "#FIX44",
  ]);
  const [draftTagInput, setDraftTagInput] = React.useState("");
  const [draftIsDefault, setDraftIsDefault] = React.useState(true);
  const [draftStarred, setDraftStarred] = React.useState(true);
  const [draftScope, setDraftScope] = React.useState<"Private" | "Shared">("Private");

  // Share modal (`so1`)
  const [so1, setSo1] = React.useState(false);
  const [shareViewId, setShareViewId] = React.useState<string>(INITIAL_VIEWS[0].id);
  const [shareRoles, setShareRoles] = React.useState<string[]>(INITIAL_VIEWS[0].sharedRoles);
  const [sharePerms, setSharePerms] = React.useState(INITIAL_VIEWS[0].rolePermissions);
  const [shareBroadcast, setShareBroadcast] = React.useState(false);
  const [shareDefaultMemberPerm, setShareDefaultMemberPerm] = React.useState(
    "View Only (Recommended)"
  );
  const [shareLockLayout, setShareLockLayout] = React.useState(true);
  const [shareNotifyTeam, setShareNotifyTeam] = React.useState(true);

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));

  const availableTags = React.useMemo(() => {
    const set = new Set<string>();
    views.forEach((v) => v.tags.forEach((t) => set.add(t)));
    return Array.from(set).sort();
  }, [views]);

  const filteredViews = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = views.filter((v) => {
      if (tagFilter !== "All Tags" && !v.tags.includes(tagFilter)) return false;
      if (!q) return true;
      return (
        v.title.toLowerCase().includes(q) ||
        v.description.toLowerCase().includes(q) ||
        v.owner.toLowerCase().includes(q) ||
        v.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
    return [...list].sort((a, b) => {
      if (sortMode === "alpha") return a.title.localeCompare(b.title);
      if (sortMode === "starred") return Number(b.starred) - Number(a.starred);
      if (sortMode === "recent") return b.id.localeCompare(a.id);
      return a.recencyRank - b.recencyRank;
    });
  }, [views, searchQuery, tagFilter, sortMode]);

  const sharedCount = views.filter((v) => v.visibility === "Shared").length;
  const starredCount = views.filter((v) => v.starred).length;
  const defaultView = views.find((v) => v.isDefault) ?? views[0];

  const openSaveDrawer = (existing?: SavedViewRecord) => {
    if (existing) {
      setEditingViewId(existing.id);
      setDraftName(existing.title);
      setDraftDesc(existing.description);
      setDraftCategory(existing.category);
      setDraftTags(existing.tags);
      setDraftIsDefault(existing.isDefault);
      setDraftStarred(existing.starred);
      setDraftScope(existing.visibility);
    } else {
      setEditingViewId(null);
      setDraftName("APAC Risk & Exposure Snapshot");
      setDraftDesc("Custom operations snapshot capturing drawdown telemetry and desk rules.");
      setDraftCategory("Risk & Surveillance (High Priority Alerts)");
      setDraftTags(["#RiskWarRoom", "#LondonDesk"]);
      setDraftIsDefault(false);
      setDraftStarred(true);
      setDraftScope("Private");
    }
    setDraftTagInput("");
    setOpenMenuId(null);
    setSo0(true);
  };

  const openShareModal = (v: SavedViewRecord) => {
    setShareViewId(v.id);
    setShareRoles(v.sharedRoles);
    setSharePerms(v.rolePermissions);
    setShareBroadcast(v.tenantWideBroadcast);
    setShareDefaultMemberPerm(v.defaultMemberPerm);
    setShareLockLayout(v.lockLayout);
    setShareNotifyTeam(v.notifyTeam);
    setOpenMenuId(null);
    setSo1(true);
  };

  const handleAddDraftTag = () => {
    const raw = draftTagInput.trim();
    if (!raw) return;
    const normalized = raw.startsWith("#") ? raw : `#${raw.replace(/\s+/g, "")}`;
    if (!draftTags.includes(normalized)) {
      setDraftTags((prev) => [...prev, normalized]);
    }
    setDraftTagInput("");
  };

  const handleSaveView = () => {
    const title = draftName.trim();
    if (!title) {
      toast({
        title: "View name is required",
        description: "Provide a workspace title before registering this view.",
        variant: "destructive",
      });
      return;
    }

    const targetView: ViewId = draftCategory.includes("Executive")
      ? "overview"
      : draftCategory.includes("Order Routing")
        ? "reports"
        : draftCategory.includes("Settlement")
          ? "payouts-pending"
          : "risk";

    if (editingViewId) {
      setViews((prev) =>
        prev.map((v) => {
          if (v.id === editingViewId) {
            return {
              ...v,
              title,
              description: draftDesc.trim(),
              category: draftCategory,
              targetView,
              tags: draftTags,
              isDefault: draftIsDefault,
              starred: draftStarred,
              visibility: draftScope,
              usedLabel: "Updated just now",
              recencyRank: 0,
            };
          }
          return draftIsDefault ? { ...v, isDefault: false } : v;
        })
      );
      recordAudit({
        action: "saved_view.update",
        entity: "SavedView",
        entityId: editingViewId,
        summary: `Updated saved workspace "${title}" (${draftScope})`,
        module: "overview",
        severity: "info",
      });
      toast({ title: "Saved view updated", description: `${title} configuration saved.` });
    } else {
      const id = `VW-CUS-${Math.floor(600 + Math.random() * 399)}`;
      const created: SavedViewRecord = {
        id,
        title,
        description: draftDesc.trim() || "Custom desk workspace view.",
        category: draftCategory,
        targetView,
        createdLabel: "Created: Today",
        usedLabel: "Used: Just now",
        recencyRank: 0,
        isDefault: draftIsDefault,
        visibility: draftScope,
        starred: draftStarred,
        tags: draftTags.length ? draftTags : ["#Custom"],
        owner: "Marcus Vance",
        previewVariant: "risk",
        sharedRoles: draftScope === "Shared" ? ["Risk Officers (3)"] : [],
        rolePermissions: {
          riskOfficers: true,
          deskSupervisors: false,
          juniorQuants: false,
          externalAuditors: false,
        },
        tenantWideBroadcast: false,
        defaultMemberPerm: "View Only (Recommended)",
        lockLayout: true,
        notifyTeam: false,
      };
      setViews((prev) => [
        created,
        ...(draftIsDefault ? prev.map((v) => ({ ...v, isDefault: false })) : prev),
      ]);
      recordAudit({
        action: "saved_view.create",
        entity: "SavedView",
        entityId: id,
        summary: `Registered new saved view "${title}" (${draftScope})`,
        module: "overview",
        severity: "info",
      });
      toast({ title: "Workspace view registered", description: `${title} (${id}) saved.` });
    }
    setSo0(false);
  };

  const handleToggleStar = (id: string) => {
    setViews((prev) =>
      prev.map((v) => (v.id === id ? { ...v, starred: !v.starred } : v))
    );
  };

  const handleOpenView = (v: SavedViewRecord) => {
    setViews((prev) =>
      prev.map((item) =>
        item.id === v.id ? { ...item, usedLabel: "Used: Just now", recencyRank: 0 } : item
      )
    );
    recordAudit({
      action: "saved_view.open",
      entity: "SavedView",
      entityId: v.id,
      summary: `Switched workspace to "${v.title}"`,
      module: "overview",
      severity: "info",
    });
    toast({ title: `Loaded workspace: ${v.title}` });
    navigate(v.targetView);
  };

  const handleDuplicateView = (v: SavedViewRecord) => {
    const id = `VW-DUP-${Math.floor(700 + Math.random() * 299)}`;
    const copy: SavedViewRecord = {
      ...v,
      id,
      title: `${v.title} (Copy)`,
      isDefault: false,
      createdLabel: "Created: Today",
      usedLabel: "Used: Just now",
      recencyRank: 0,
    };
    setViews((prev) => [copy, ...prev]);
    setOpenMenuId(null);
    recordAudit({
      action: "saved_view.duplicate",
      entity: "SavedView",
      entityId: id,
      summary: `Duplicated workspace "${v.title}" as "${copy.title}"`,
      module: "overview",
      severity: "info",
    });
    toast({ title: "Workspace duplicated", description: `Created ${copy.title}.` });
  };

  const handleDeleteView = (v: SavedViewRecord) => {
    setViews((prev) => prev.filter((item) => item.id !== v.id));
    setOpenMenuId(null);
    recordAudit({
      action: "saved_view.delete",
      entity: "SavedView",
      entityId: v.id,
      summary: `Deleted saved workspace "${v.title}"`,
      module: "overview",
      severity: "warning",
    });
    toast({ title: "Saved view removed", description: `${v.title} removed from workspace registry.` });
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const baseName = file.name.replace(/\.json$/i, "") || "Imported Ops View";
    const id = `VW-IMP-${Math.floor(800 + Math.random() * 199)}`;
    const imported: SavedViewRecord = {
      ...INITIAL_VIEWS[0],
      id,
      title: baseName,
      description: `Imported workspace layout schema from ${file.name}.`,
      isDefault: false,
      visibility: "Private",
      createdLabel: "Imported: Just now",
      usedLabel: "Used: Just now",
      recencyRank: 0,
      tags: ["#Imported", "#RiskWarRoom"],
    };
    setViews((prev) => [imported, ...prev]);
    e.target.value = "";
    recordAudit({
      action: "saved_view.import",
      entity: "SavedView",
      entityId: id,
      summary: `Imported saved view from ${file.name}`,
      module: "overview",
      severity: "info",
    });
    toast({ title: "View imported", description: `Added "${baseName}" to Saved Views.` });
  };

  const handleAddRoleShare = () => {
    const next = EXTRA_ROLES.find((r) => !shareRoles.includes(r));
    if (!next) {
      toast({ title: "All predefined operator roles already added" });
      return;
    }
    setShareRoles((prev) => [...prev, next]);
  };

  const handleSaveSharing = () => {
    setViews((prev) =>
      prev.map((v) =>
        v.id === shareViewId
          ? {
              ...v,
              visibility: shareRoles.length > 0 || shareBroadcast ? "Shared" : "Private",
              sharedRoles: shareRoles,
              rolePermissions: sharePerms,
              tenantWideBroadcast: shareBroadcast,
              defaultMemberPerm: shareDefaultMemberPerm,
              lockLayout: shareLockLayout,
              notifyTeam: shareNotifyTeam,
            }
          : v
      )
    );
    recordAudit({
      action: "saved_view.share_update",
      entity: "SavedView",
      entityId: shareViewId,
      summary: `Updated sharing roles (${shareRoles.length} roles, broadcast=${shareBroadcast})`,
      module: "overview",
      severity: "info",
    });
    toast({
      title: "Sharing permissions saved",
      description: "Access policy recorded in WORM audit ledger per FINRA 4511.",
    });
    setSo1(false);
  };

  const handleRevokeSharing = () => {
    setViews((prev) =>
      prev.map((v) =>
        v.id === shareViewId
          ? {
              ...v,
              visibility: "Private",
              sharedRoles: [],
              tenantWideBroadcast: false,
            }
          : v
      )
    );
    recordAudit({
      action: "saved_view.share_revoke",
      entity: "SavedView",
      entityId: shareViewId,
      summary: `Revoked all shared access on ${shareViewId}`,
      module: "overview",
      severity: "warning",
    });
    toast({
      title: "Shared access revoked",
      description: "Workspace visibility reverted to Private.",
    });
    setSo1(false);
  };

  const shareTargetView = views.find((v) => v.id === shareViewId) ?? views[0];

  return (
    <>
      <div className="flex flex-col w-full pb-16">
        <div className="flex flex-col gap-3 mb-6">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <button
              type="button"
              onClick={() => navigate("overview")}
              className="hover:text-primary transition-colors"
            >
              Platform Governance
            </button>
            <PortalIcon name="chevron_right" className="text-[13px] text-muted-foreground/60" />
            <button
              type="button"
              onClick={() => navigate("overview")}
              className="hover:text-primary transition-colors"
            >
              Dashboard Manager
            </button>
            <PortalIcon name="chevron_right" className="text-[13px] text-muted-foreground/60" />
            <span className="font-semibold text-on-surface">Saved Views</span>
          </div>

          <div className="bg-surface-container-low px-4 py-2.5 rounded-xl flex flex-wrap items-center justify-between gap-2 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="flex h-2 w-2 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
              </span>
              <span className="text-xs text-on-surface-variant font-medium">
                Multi-Dashboard Registry Active:{" "}
                <span className="font-semibold text-on-surface">
                  {views.length} configured operator views
                </span>{" "}
                synchronized across Alpha Capital Media clusters
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-mono text-muted-foreground bg-surface-container px-2.5 py-1 rounded-md">
              <PortalIcon name="lock" className="text-[13px] text-tertiary" />
              <span>WORM Audit Ledger #0x8e2b419c</span>
            </div>
          </div>
        </div>

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div className="space-y-1 max-w-3xl">
            <div className="flex items-center gap-3">
              <h1 className="font-headline font-bold text-3xl text-on-surface tracking-tight">
                Saved Views
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary-fixed/60 text-primary-foreground-fixed-variant">
                {views.length} Stored Locally
              </span>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Switch seamlessly between custom operations workspaces, save dedicated risk and trading layouts, and collaborate across trading desk roles.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <input
              ref={importInputRef}
              type="file"
              accept=".json"
              className="sr-only"
              onChange={handleImportFile}
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container text-on-surface hover:bg-surface-container-high transition-all text-xs font-semibold shadow-sm"
            >
              <PortalIcon name="upload_file" className="text-[18px] text-muted-foreground" />
              Import View
            </button>
            <button
              type="button"
              onClick={() => openSaveDrawer()}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground hover:bg-[#3d6749] transition-all text-xs font-bold shadow-[0_4px_16px_rgba(74,124,89,0.25)]"
            >
              <PortalIcon name="add" className="text-[18px]" />
              Save Current View
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-8">
          <div className="bg-surface-container-low rounded-xl p-5 shadow-sm flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">My Views</span>
                <div className="text-3xl font-headline font-bold text-on-surface mt-1">
                  {views.length}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center text-primary">
                <PortalIcon name="person_outline" className="text-[20px]" />
              </div>
            </div>
            <div className="pt-4 mt-2 flex items-center justify-between text-xs">
              <span className="text-muted-foreground font-medium">
                {views.length - sharedCount} Private · {sharedCount} Shared
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-primary bg-primary-fixed/40 px-2 py-0.5 rounded-md text-[11px]">
                <PortalIcon name="trending_up" className="text-[13px]" />
                Active Registry
              </span>
            </div>
          </div>

          <div className="bg-surface-container-low rounded-xl p-5 shadow-sm flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Shared with Team
                </span>
                <div className="text-3xl font-headline font-bold text-on-surface mt-1">
                  {sharedCount}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center text-tertiary">
                <PortalIcon name="groups" className="text-[20px]" />
              </div>
            </div>
            <div className="pt-4 mt-2 flex items-center justify-between text-xs">
              <span className="text-muted-foreground font-medium">Across 3 Operator Roles</span>
              <span className="text-[11px] font-semibold text-muted-foreground bg-surface-container px-2 py-0.5 rounded-md">
                London &amp; NY desks
              </span>
            </div>
          </div>

          <div className="bg-surface-container-low rounded-xl p-5 shadow-sm flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Starred Workspaces
                </span>
                <div className="text-3xl font-headline font-bold text-on-surface mt-1">
                  {starredCount}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-tertiary-fixed/60 flex items-center justify-center text-tertiary">
                <PortalIcon name="star" className="text-[20px]" fill />
              </div>
            </div>
            <div className="pt-4 mt-2 flex items-center justify-between text-xs">
              <span className="text-muted-foreground font-medium">Quick-launch favorites</span>
              <span
                className="text-[11px] font-semibold text-primary truncate max-w-[170px]"
                title={defaultView?.title}
              >
                Default: {defaultView?.title ?? "None"}
              </span>
            </div>
          </div>
        </div>

        <div className="bg-surface-container-low rounded-xl p-3 mb-6 shadow-sm flex flex-col lg:flex-row items-center justify-between gap-3">
          <div className="relative w-full lg:max-w-md">
            <PortalIcon
              name="search"
              className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground text-[18px]"
            />
            <input
              className="w-full ps-9 pe-14 py-2 bg-surface-container rounded-lg text-xs text-on-surface placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              id="viewSearchInput"
              placeholder="Search saved views by name, tag, or creator..."
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <span className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono font-bold bg-surface-container-high px-1.5 py-0.5 rounded text-muted-foreground">
              ⌘K
            </span>
          </div>

          <div className="flex items-center gap-2.5 w-full lg:w-auto justify-between lg:justify-end overflow-x-auto pb-1 lg:pb-0">
            <div className="relative flex items-center bg-surface-container rounded-lg px-3 py-1.5">
              <PortalIcon name="label" className="text-[16px] text-muted-foreground me-1.5" />
              <select
                className="bg-transparent text-xs font-semibold text-on-surface focus:outline-none cursor-pointer pe-2"
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
              >
                <option value="All Tags">All Tags</option>
                {availableTags.map((tag) => (
                  <option key={tag} value={tag}>
                    {tag}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative flex items-center bg-surface-container rounded-lg px-3 py-1.5">
              <PortalIcon name="swap_vert" className="text-[16px] text-muted-foreground me-1.5" />
              <select
                className="bg-transparent text-xs font-semibold text-on-surface focus:outline-none cursor-pointer pe-2"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
              >
                <option value="last_used">Last Used ⇅</option>
                <option value="recent">Recently Created</option>
                <option value="alpha">Alphabetical A-Z</option>
                <option value="starred">Most Starred</option>
              </select>
            </div>

            <div className="flex items-center bg-surface-container rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setLayoutMode("grid")}
                className={`p-1.5 rounded-md transition-colors ${
                  layoutMode === "grid"
                    ? "bg-surface text-primary shadow-sm"
                    : "text-muted-foreground hover:text-on-surface"
                }`}
                title="Grid View"
              >
                <PortalIcon name="grid_view" className="text-[18px]" />
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode("list")}
                className={`p-1.5 rounded-md transition-colors ${
                  layoutMode === "list"
                    ? "bg-surface text-primary shadow-sm"
                    : "text-muted-foreground hover:text-on-surface"
                }`}
                title="List View"
              >
                <PortalIcon name="view_list" className="text-[18px]" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setTagFilter("All Tags");
                setSortMode("last_used");
              }}
              className="text-xs font-semibold text-muted-foreground hover:text-on-surface px-2 py-1.5 rounded-lg transition-colors whitespace-nowrap"
            >
              Clear Filters
            </button>
          </div>
        </div>

        {filteredViews.length === 0 ? (
          <div className="bg-surface-container-low rounded-xl p-10 text-center space-y-2">
            <p className="text-sm font-bold text-on-surface">No saved views match your filters.</p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setTagFilter("All Tags");
              }}
              className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold"
            >
              Reset Search &amp; Tag Filters
            </button>
          </div>
        ) : (
          <div
            className={
              layoutMode === "grid"
                ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
                : "flex flex-col gap-3"
            }
            id="viewsGrid"
          >
            {filteredViews.map((v) => (
              <div
                key={v.id}
                className={`bg-surface-container-low rounded-xl p-5 shadow-sm hover:shadow-md transition-all flex ${
                  layoutMode === "grid"
                    ? "flex-col justify-between"
                    : "flex-col md:flex-row md:items-center justify-between gap-4"
                } group relative`}
              >
                <div className="flex-1">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {v.isDefault && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-primary-fixed/80 text-primary-foreground-fixed-variant flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                          Default View
                        </span>
                      )}
                      {v.visibility === "Shared" ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-secondary-container text-on-secondary-container flex items-center gap-1">
                          <PortalIcon name="share" className="text-[12px]" />
                          Shared with Team
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-surface-container text-muted-foreground">
                          Private
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleStar(v.id)}
                      className={`transition-colors ${
                        v.starred ? "text-tertiary" : "text-muted-foreground/40 hover:text-tertiary"
                      }`}
                      title={v.starred ? "Unstar workspace" : "Star workspace"}
                    >
                      <PortalIcon name="star" className="text-[20px]" fill={v.starred} />
                    </button>
                  </div>

                  {layoutMode === "grid" && <ViewMiniPreview variant={v.previewVariant} />}

                  <h3 className="font-headline font-bold text-base text-on-surface group-hover:text-primary transition-colors">
                    {v.title}
                  </h3>
                  <p className="text-xs text-muted-foreground leading-relaxed mt-1 line-clamp-2">
                    {v.description}
                  </p>
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground/80 mt-3 font-medium">
                    <span>{v.createdLabel}</span>
                    <span>·</span>
                    <span className="text-primary font-semibold">{v.usedLabel}</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap mt-3">
                    {v.tags.map((tag) => (
                      <span
                        key={tag}
                        className="text-[10px] font-mono bg-surface-container text-on-surface-variant px-2 py-0.5 rounded"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                <div
                  className={`${
                    layoutMode === "grid" ? "pt-4 mt-4" : "shrink-0 w-full md:w-auto"
                  } flex items-center justify-between gap-2 relative`}
                >
                  <button
                    type="button"
                    onClick={() => handleOpenView(v)}
                    className="flex-1 flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-[#3d6749] text-xs font-bold transition-all shadow-sm"
                  >
                    Open View
                    <PortalIcon name="arrow_forward" className="text-[16px]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openSaveDrawer(v)}
                    className="px-3 py-2 rounded-lg bg-surface-container text-on-surface hover:bg-surface-container-high text-xs font-semibold transition-all"
                  >
                    Edit
                  </button>
                  <div className="relative">
                    <button
                      type="button"
                      aria-label={`More options for ${v.title}`}
                      onClick={() => setOpenMenuId((cur) => (cur === v.id ? null : v.id))}
                      className="p-2 rounded-lg text-muted-foreground hover:bg-surface-container hover:text-on-surface transition-all"
                    >
                      <PortalIcon name="more_vert" className="text-[18px]" />
                    </button>
                    {openMenuId === v.id && (
                      <div className="absolute end-0 bottom-11 w-44 rounded-xl bg-surface-container-lowest border border-border/40 shadow-xl py-1.5 z-30 text-xs">
                        <button
                          type="button"
                          onClick={() => openShareModal(v)}
                          className="w-full px-3 py-2 text-start hover:bg-surface-container flex items-center gap-2 text-on-surface font-medium"
                        >
                          <PortalIcon name="share" className="text-[15px] text-primary" />
                          Share with Team
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setViews((prev) =>
                              prev.map((item) => ({ ...item, isDefault: item.id === v.id }))
                            );
                            setOpenMenuId(null);
                            toast({ title: `${v.title} set as default view` });
                          }}
                          className="w-full px-3 py-2 text-start hover:bg-surface-container flex items-center gap-2 text-on-surface font-medium"
                        >
                          <PortalIcon name="check_circle" className="text-[15px] text-primary" />
                          Set as Default
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicateView(v)}
                          className="w-full px-3 py-2 text-start hover:bg-surface-container flex items-center gap-2 text-on-surface font-medium"
                        >
                          <PortalIcon name="content_copy" className="text-[15px]" />
                          Duplicate View
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteView(v)}
                          className="w-full px-3 py-2 text-start hover:bg-error-container/40 flex items-center gap-2 text-error font-semibold"
                        >
                          <PortalIcon name="delete" className="text-[15px]" />
                          Delete View
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-12 pt-6 border-t border-surface-variant/40 flex flex-col sm:flex-row items-center justify-between gap-3 text-muted-foreground text-[11px] font-mono">
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
            <span>TerraDesk PFaaS Core v4.2.8 · Multi-Dashboard Switcher Engine</span>
          </div>
          <div className="text-end">
            <span>Checksum: 0x9f4a7c88b432... · SEC Rule 17a-4 / FINRA 4511 WORM Audited</span>
          </div>
        </div>
      </div>

      {so0 && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-stone-900/60 backdrop-blur-sm"
          id="saveViewDrawerBackdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSo0(false);
          }}
        >
          <div className="relative w-full max-w-[540px] bg-white h-screen shadow-2xl border-s border-stone-200 flex flex-col justify-between overflow-hidden">
            <div className="px-6 py-5 border-b border-stone-200 bg-stone-50/80 flex items-start justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#4a7c59] animate-pulse"></span>
                  <span className="text-[11px] font-bold font-mono tracking-wider text-[#4a7c59] uppercase">
                    Saved Views · Workspace Engine
                  </span>
                </div>
                <h2 className="text-xl font-bold font-headline text-stone-900">
                  {editingViewId ? "Edit Saved View" : "Save Current View"}
                </h2>
                <p className="text-xs text-stone-600 leading-relaxed max-w-sm">
                  Capture your current dashboard configuration, widget placements, active filters, and metric bindings as a custom operational workspace.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSo0(false)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-200/60 transition-colors"
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6 text-stone-800 text-xs">
              <section className="space-y-4">
                <div className="flex items-center gap-2 pb-1 border-b border-stone-100">
                  <PortalIcon name="badge" className="text-stone-500 text-[16px]" />
                  <h3 className="font-bold uppercase tracking-wider text-[11px] text-stone-700">
                    1. View Identity &amp; Details
                  </h3>
                </div>
                <div className="space-y-1.5">
                  <label className="block font-semibold text-stone-700">
                    View Name <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      className="w-full px-3 py-2 bg-stone-50 border border-[#4a7c59] rounded-lg text-xs font-medium text-stone-900 pe-9 focus:outline-none focus:ring-1 focus:ring-[#4a7c59]"
                      type="text"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                    />
                    <PortalIcon
                      name="check_circle"
                      className="text-[#4a7c59] text-[18px] absolute end-2.5 top-1/2 -translate-y-1/2"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="block font-semibold text-stone-700">
                    Description <span className="text-stone-400 font-normal">(Optional)</span>
                  </label>
                  <textarea
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg text-xs text-stone-800 focus:outline-none focus:ring-1 focus:ring-[#4a7c59] resize-none"
                    rows={2}
                    value={draftDesc}
                    onChange={(e) => setDraftDesc(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block font-semibold text-stone-700">Primary Category</label>
                  <select
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg text-xs font-medium text-stone-800 focus:outline-none focus:ring-1 focus:ring-[#4a7c59] cursor-pointer"
                    value={draftCategory}
                    onChange={(e) => setDraftCategory(e.target.value)}
                  >
                    <option>Risk &amp; Surveillance (High Priority Alerts)</option>
                    <option>Executive Scorecards &amp; Board KPI</option>
                    <option>Order Routing &amp; STP Gateway Telemetry</option>
                    <option>Financial Settlement &amp; AML Clearing</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block font-semibold text-stone-700">Tags &amp; Taxonomy</label>
                  <div className="flex items-center gap-1.5 flex-wrap p-2 bg-stone-50 border border-stone-200 rounded-lg">
                    {draftTags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-mono text-[10px] font-semibold border border-emerald-200"
                      >
                        {tag}
                        <button
                          type="button"
                          aria-label={`Remove ${tag}`}
                          onClick={() =>
                            setDraftTags((prev) => prev.filter((item) => item !== tag))
                          }
                          className="hover:text-emerald-950"
                        >
                          <PortalIcon name="close" className="text-[12px]" />
                        </button>
                      </span>
                    ))}
                    <div className="flex items-center gap-1 text-[11px] text-stone-500 px-1">
                      <button
                        type="button"
                        onClick={handleAddDraftTag}
                        className="hover:text-stone-900"
                        aria-label="Add tag"
                      >
                        <PortalIcon name="add" className="text-[14px]" />
                      </button>
                      <input
                        className="bg-transparent w-24 focus:outline-none text-[11px] placeholder:text-stone-400"
                        placeholder="Add Tag..."
                        type="text"
                        value={draftTagInput}
                        onChange={(e) => setDraftTagInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddDraftTag();
                          }
                        }}
                      />
                    </div>
                  </div>
                </div>
              </section>

              <section className="space-y-3">
                <div className="flex items-center gap-2 pb-1 border-b border-stone-100">
                  <PortalIcon name="tune" className="text-stone-500 text-[16px]" />
                  <h3 className="font-bold uppercase tracking-wider text-[11px] text-stone-700">
                    2. Configuration &amp; Active State Capture
                  </h3>
                </div>
                <div className="bg-stone-50 rounded-xl p-3.5 border border-stone-200/80 space-y-2.5">
                  <div className="flex items-center justify-between pb-2 border-b border-stone-200 text-stone-600 font-mono text-[10px]">
                    <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-stone-700">
                      <PortalIcon name="camera" className="text-[#4a7c59] text-[15px]" /> Captured Context Snapshot
                    </span>
                    <span className="px-2 py-0.5 rounded bg-emerald-100/70 text-[#2a6038] font-bold">
                      Synced Just Now
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-stone-500">
                        Active Lookback Window
                      </span>
                      <div className="font-semibold text-stone-800">24 Hours (London Session)</div>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-stone-500">
                        Auto-Refresh Cadence
                      </span>
                      <div className="font-semibold text-stone-800">Streaming (1s interval)</div>
                    </div>
                  </div>
                </div>
              </section>

              <section className="space-y-4">
                <div className="flex items-center gap-2 pb-1 border-b border-stone-100">
                  <PortalIcon name="visibility" className="text-stone-500 text-[16px]" />
                  <h3 className="font-bold uppercase tracking-wider text-[11px] text-stone-700">
                    3. Visibility &amp; Preferences
                  </h3>
                </div>
                <div className="space-y-3">
                  <div className="flex items-center justify-between p-3 bg-stone-50 rounded-xl border border-stone-200">
                    <div className="space-y-0.5">
                      <div className="font-bold text-stone-800">Set as Default View</div>
                      <p className="text-[11px] text-stone-500">
                        Automatically loads when accessing Platform Overview
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        checked={draftIsDefault}
                        onChange={(e) => setDraftIsDefault(e.target.checked)}
                        className="sr-only peer"
                        type="checkbox"
                      />
                      <div className="w-9 h-5 bg-stone-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#4a7c59]"></div>
                    </label>
                  </div>

                  <div className="flex items-center justify-between p-3 bg-stone-50 rounded-xl border border-stone-200">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
                        <PortalIcon name="star" className="text-[18px]" fill />
                      </div>
                      <div className="space-y-0.5">
                        <div className="font-bold text-stone-800">Add to Starred Favorites</div>
                        <p className="text-[11px] text-stone-500">
                          Quick-launch from top-level workspace switcher
                        </p>
                      </div>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        checked={draftStarred}
                        onChange={(e) => setDraftStarred(e.target.checked)}
                        className="sr-only peer"
                        type="checkbox"
                      />
                      <div className="w-9 h-5 bg-stone-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#4a7c59]"></div>
                    </label>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block font-semibold text-stone-700">Visibility Scope</label>
                    <div className="grid grid-cols-2 gap-2.5">
                      {(["Private", "Shared"] as const).map((scope) => (
                        <label
                          key={scope}
                          className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${
                            draftScope === scope
                              ? "border-[#4a7c59] bg-emerald-50/50"
                              : "border-stone-200 bg-stone-50 hover:bg-stone-100"
                          }`}
                        >
                          <input
                            checked={draftScope === scope}
                            onChange={() => setDraftScope(scope)}
                            className="mt-0.5 text-[#4a7c59] focus:ring-[#4a7c59]"
                            name="visibility_scope"
                            type="radio"
                          />
                          <div className="space-y-0.5">
                            <div className="font-bold text-stone-900 flex items-center gap-1">
                              <PortalIcon
                                name={scope === "Private" ? "lock" : "groups"}
                                className="text-[14px] text-[#4a7c59]"
                              />
                              {scope}
                            </div>
                            <p className="text-[10px] text-stone-500">
                              {scope === "Private"
                                ? "Only accessible by your operator profile"
                                : "Alpha Capital Media desk & tenant roles"}
                            </p>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            </div>

            <div className="p-5 border-t border-stone-200 bg-stone-50/80 space-y-3">
              <div className="flex items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => openSaveDrawer()}
                  className="px-3.5 py-2 rounded-lg border border-stone-200 text-stone-600 hover:text-stone-900 hover:bg-stone-200/50 text-xs font-semibold transition-all"
                >
                  Discard &amp; Reset
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSo0(false)}
                    className="px-3.5 py-2 rounded-lg text-stone-600 hover:text-stone-900 text-xs font-semibold transition-all"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveView}
                    className="px-5 py-2.5 rounded-lg bg-[#4a7c59] text-white hover:bg-[#3d6849] text-xs font-bold shadow-sm transition-all flex items-center gap-1.5"
                  >
                    Save &amp; Register View <PortalIcon name="check" className="text-[16px]" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {so1 && (
        <div
          className="fixed inset-0 bg-[#2e3230]/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          id="shareModalOverlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSo1(false);
          }}
        >
          <div className="max-w-2xl w-full bg-surface-container-lowest rounded-2xl shadow-2xl border border-surface-variant overflow-hidden flex flex-col my-auto relative">
            <div className="px-6 py-5 border-b border-surface-variant/40 flex items-start justify-between bg-surface-container-low">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono font-bold tracking-wider uppercase text-muted-foreground bg-surface-container px-2 py-0.5 rounded">
                    ACCESS GOVERNANCE · COLLABORATION
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary-fixed/60 text-primary-foreground-fixed-variant">
                    {shareTargetView?.visibility} → Governance
                  </span>
                </div>
                <h2 className="font-headline font-bold text-xl text-on-surface tracking-tight mt-1">
                  Share View: {shareTargetView?.title}
                </h2>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Grant access to specific desk operators, team roles, or synchronize this workspace layout across the entire Alpha Capital Media tenant.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSo1(false)}
                className="p-1.5 rounded-lg text-muted-foreground hover:bg-surface-container hover:text-on-surface transition-all"
                title="Close Dialog"
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>

            <div className="p-6 space-y-6 overflow-y-auto max-h-[72vh] text-on-surface text-xs font-body">
              <div className="bg-surface-container-low p-3.5 rounded-xl border border-surface-variant/40 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                    <PortalIcon name="verified_user" className="text-[15px] text-primary" />
                    Created by {shareTargetView?.owner} · High-Water Mark Enabled
                  </span>
                  <span className="text-[10px] font-mono text-muted-foreground">ID: #{shareViewId}</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <PortalIcon
                      name="link"
                      className="absolute start-3 top-1/2 -translate-y-1/2 text-[16px] text-muted-foreground"
                    />
                    <input
                      className="w-full ps-8 pe-3 py-1.5 bg-surface-container-lowest rounded-lg border border-surface-variant/60 text-[11px] font-mono text-on-surface focus:outline-none"
                      readOnly
                      value={`https://mesh.terradesk.internal/app/views/share?id=${shareViewId}`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const url = `https://mesh.terradesk.internal/app/views/share?id=${shareViewId}`;
                      navigator.clipboard?.writeText(url).catch(() => {});
                      toast({ title: "Share link copied", description: url });
                    }}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface transition-all shrink-0"
                  >
                    <PortalIcon name="content_copy" className="text-[15px]" />
                    Copy URL
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <div className="font-bold text-sm text-on-surface">
                    Share with Specific Operator Roles / Teams
                  </div>
                  <p className="text-muted-foreground text-xs mt-0.5">
                    Delegate workspace read/modify policies to designated trading pods and oversight officers.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {shareRoles.map((role) => (
                    <span
                      key={role}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container text-xs font-medium text-on-surface"
                    >
                      {role}
                      <button
                        type="button"
                        onClick={() =>
                          setShareRoles((prev) => prev.filter((item) => item !== role))
                        }
                        className="hover:text-error flex items-center"
                      >
                        <PortalIcon name="close" className="text-[13px]" />
                      </button>
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={handleAddRoleShare}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-full border border-dashed border-border text-xs text-muted-foreground hover:text-primary hover:border-primary transition-colors"
                  >
                    <PortalIcon name="add" className="text-[14px]" />
                    Add Role
                  </button>
                </div>

                <div className="space-y-2 pt-1">
                  {(
                    [
                      {
                        key: "riskOfficers",
                        title: "Risk Officers & Compliance Triage",
                        desc: "Full View & Inspection rights · Live drawdown alerting threshold override",
                      },
                      {
                        key: "deskSupervisors",
                        title: "Desk Supervisors (London & NY)",
                        desc: "Full View rights · Order queue and STP latency diagnostics",
                      },
                      {
                        key: "juniorQuants",
                        title: "Junior Quantitative Analysts",
                        desc: "Read-only · Historical tick & VaR data telemetry",
                      },
                      {
                        key: "externalAuditors",
                        title: "External Fund Auditors",
                        desc: "Restricted Read-only · Masked trader identities & synthetic account IDs",
                      },
                    ] as const
                  ).map((row) => {
                    const checked = sharePerms[row.key];
                    return (
                      <label
                        key={row.key}
                        className="flex items-start gap-3 p-2.5 rounded-xl border border-surface-variant/60 bg-surface-container-low/40 hover:bg-surface-container-low cursor-pointer transition-colors"
                      >
                        <input
                          checked={checked}
                          onChange={(e) =>
                            setSharePerms((prev) => ({
                              ...prev,
                              [row.key]: e.target.checked,
                            }))
                          }
                          className="mt-0.5 rounded text-primary focus:ring-primary w-4 h-4 accent-[#4a7c59]"
                          type="checkbox"
                        />
                        <div className="flex-1">
                          <div className="font-semibold text-on-surface">{row.title}</div>
                          <div className="text-muted-foreground text-[11px]">{row.desc}</div>
                        </div>
                        <span
                          className={`text-[11px] font-mono shrink-0 ${
                            checked ? "text-primary font-semibold" : "text-muted-foreground"
                          }`}
                        >
                          {checked ? "Active" : "Inactive"}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3 pt-3 border-t border-surface-variant/40">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <div className="font-bold text-sm text-on-surface">Tenant-Wide Broadcast</div>
                    <p className="text-muted-foreground text-xs">
                      Makes this workspace view available in the Shared with Team tab for all authorized operators.
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      checked={shareBroadcast}
                      onChange={(e) => setShareBroadcast(e.target.checked)}
                      className="sr-only peer"
                      type="checkbox"
                    />
                    <div className="w-11 h-6 bg-surface-container-highest rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                  </label>
                </div>
                <div className="flex items-center justify-between gap-3 bg-surface-container-low p-2.5 rounded-xl">
                  <span className="text-xs text-muted-foreground font-medium">Default Member Permissions:</span>
                  <select
                    className="bg-surface-container-lowest text-xs font-semibold text-on-surface border border-surface-variant px-2.5 py-1 rounded-lg focus:outline-none"
                    value={shareDefaultMemberPerm}
                    onChange={(e) => setShareDefaultMemberPerm(e.target.value)}
                  >
                    <option>View Only (Recommended)</option>
                    <option>Can Duplicate as Custom</option>
                  </select>
                </div>
              </div>

              <div className="space-y-3 pt-3 border-t border-surface-variant/40">
                <div className="font-bold text-sm text-on-surface">Locking &amp; Governance</div>
                <div className="space-y-2.5">
                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-surface-container-low cursor-pointer">
                    <div className="space-y-0.5">
                      <div className="font-semibold text-on-surface">
                        Lock Layout for Collaborators
                      </div>
                      <p className="text-muted-foreground text-[11px]">
                        Prevents team members from overwriting widget bindings in this shared view.
                      </p>
                    </div>
                    <input
                      checked={shareLockLayout}
                      onChange={(e) => setShareLockLayout(e.target.checked)}
                      className="w-4 h-4 accent-[#4a7c59] rounded"
                      type="checkbox"
                    />
                  </label>
                  <label className="flex items-center gap-2.5 px-1 cursor-pointer">
                    <input
                      checked={shareNotifyTeam}
                      onChange={(e) => setShareNotifyTeam(e.target.checked)}
                      className="w-4 h-4 accent-[#4a7c59] rounded"
                      type="checkbox"
                    />
                    <span className="text-xs text-on-surface">
                      Notify Team Members via Internal Message &amp; Ops Hub Banner
                    </span>
                  </label>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-surface-variant/40 bg-surface-container-low flex flex-col sm:flex-row items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleRevokeSharing}
                className="text-error hover:bg-error-container/40 px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 border border-error/30"
              >
                <PortalIcon name="person_remove" className="text-[16px]" />
                Revoke All Shared Access
              </button>
              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={() => setSo1(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-all"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveSharing}
                  className="px-5 py-2.5 rounded-lg bg-primary hover:bg-[#3d6749] text-primary-foreground text-xs font-bold transition-all shadow-[0_4px_16px_rgba(74,124,89,0.25)] flex items-center gap-1.5"
                >
                  Save Sharing Permissions ✓
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
