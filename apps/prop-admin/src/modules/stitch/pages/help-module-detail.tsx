"use client";

/**
 * Module Detail — Help Context — Stitch conversion (view-id: `help-module-detail`)
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform, type ViewId } from "@/lib/platform/platform-context";

interface ModuleScreenRow {
  viewId: ViewId;
  title: string;
  viewType: string;
  status: string;
}

const MODULE_SCREENS: ModuleScreenRow[] = [
  { viewId: "trading", title: "Trading Overview", viewType: "Page", status: "Existing" },
  { viewId: "trading-traders", title: "Traders Directory", viewType: "Page", status: "Existing" },
  { viewId: "trading-accounts", title: "Accounts Directory", viewType: "Page", status: "Existing" },
  { viewId: "trading-positions", title: "Open Positions", viewType: "Page", status: "Existing" },
  { viewId: "closed-positions", title: "Closed Positions", viewType: "Page", status: "Existing" },
  { viewId: "trading-add-account", title: "Add Account Provisioning Wizard", viewType: "Page", status: "Existing" },
  { viewId: "position-detail-live", title: "Position Detail (Live Stream)", viewType: "Page", status: "New" },
  { viewId: "bridge-sync-log", title: "Bridge Sync Log", viewType: "Page", status: "New" },
];

interface ArtifactItem {
  id: string;
  icon: string;
  title: string;
  badge: string;
  uri: string;
  summary: string;
}

const ARTIFACTS: ArtifactItem[] = [
  {
    id: "rfc-084",
    icon: "picture_as_pdf",
    title: "Architecture RFC-084: Zero-Drop FIX Conduits",
    badge: ".pdf ↗",
    uri: "docs://terradesk/rfcs/RFC-084-fix-conduits",
    summary: "Specifies dual-homed Equinix LD4/NY4 FIX 4.4 binary framing, IEEE 1588 PTP timestamps, and drop-copy replay.",
  },
  {
    id: "openapi",
    icon: "api",
    title: "OpenAPI 3.1 & FIX 4.4 Tag Catalog",
    badge: "Spec ↗",
    uri: "https://spec.terradesk.trade/v4.2.8/trading-core-openapi.json",
    summary: "Complete OpenAPI 3.1 schema and custom FIX execution report tags (ExecID 17, ClOrdID 11, Account 1, AvgPx 6).",
  },
  {
    id: "github",
    icon: "code",
    title: "GitHub: terradesk/trading-core",
    badge: "Repo ↗",
    uri: "https://github.com/terradesk/trading-core/tree/v4.2.8",
    summary: "DPDK order router, tenant CPU enclave pin definitions, and deterministic risk-gate RingBuffer crate.",
  },
  {
    id: "postman",
    icon: "terminal",
    title: "Postman Diagnostic Collection v4.2",
    badge: "API ↗",
    uri: "https://spec.terradesk.trade/collections/trading-diag-v4.2.postman_collection.json",
    summary: "Pre-configured health checks, FIX bridge echo endpoints, and MT5/DXTrade margin verification requests.",
  },
];

export function HelpModuleDetailStitchPage() {
  const { navigate } = usePlatform();
  const [screenQuery, setScreenQuery] = React.useState("");
  const [schemaVersion, setSchemaVersion] = React.useState("v4.2.8");
  const [overviewCopy, setOverviewCopy] = React.useState(
    "The Trading & Execution Engine functions as TerraDesk’s hyper-deterministic low-latency transaction pipeline. Engineered specifically for multi-tenant institutional prop firms, it governs order state transitions, real-time STP bridge interconnects (Equinix LD4, NY4, TY3), sub-millisecond margin pre-checks, and continuous bidirectional position synchronization across MetaTrader 5 (MT5), DXTrade, and proprietary institutional FIX 4.4 endpoints.",
  );
  const [editModalOpen, setEditModalOpen] = React.useState(false);
  const [draftVersion, setDraftVersion] = React.useState(schemaVersion);
  const [draftOverview, setDraftOverview] = React.useState(overviewCopy);
  const [activeArtifact, setActiveArtifact] = React.useState<ArtifactItem | null>(null);

  useEscapeKey(editModalOpen, () => setEditModalOpen(false));
  useEscapeKey(activeArtifact !== null, () => setActiveArtifact(null));

  const filteredScreens = MODULE_SCREENS.filter((s) => {
    const q = screenQuery.trim().toLowerCase();
    return !q || s.viewId.toLowerCase().includes(q) || s.title.toLowerCase().includes(q);
  });

  const handleExportSpec = () => {
    const spec = {
      module: "Trading & Execution Engine",
      viewId: "trading-engine",
      schemaVersion,
      overview: overviewCopy,
      screens: MODULE_SCREENS,
      artifacts: ARTIFACTS,
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(spec, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `terradesk-trading-engine-spec-${schemaVersion}.json`;
    a.click();
    URL.revokeObjectURL(url);
    recordAudit({
      action: "Exported module specification",
      entity: "help-module",
      entityId: "trading-engine",
      summary: `Exported Trading & Execution spec (${schemaVersion})`,
    });
    toast({ title: "Module specification exported", description: `terradesk-trading-engine-spec-${schemaVersion}.json` });
  };

  const handleSaveDocumentation = (e: React.FormEvent) => {
    e.preventDefault();
    setSchemaVersion(draftVersion.trim() || schemaVersion);
    setOverviewCopy(draftOverview.trim() || overviewCopy);
    setEditModalOpen(false);
    recordAudit({
      action: "Updated module documentation",
      entity: "help-module",
      entityId: "trading-engine",
      summary: `Updated Trading & Execution spec to ${draftVersion.trim()}`,
    });
    toast({ title: "Documentation saved", description: `Protocol schema updated to ${draftVersion.trim()}.` });
  };

  const downloadArtifact = (artifact: ArtifactItem) => {
    const blob = new Blob([JSON.stringify(artifact, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${artifact.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Artifact downloaded", description: `${artifact.id}.json` });
  };

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="p-6 md:p-8 space-y-8 max-w-[1600px] mx-auto w-full">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-on-surface-variant">
              <button
                type="button"
                onClick={() => navigate("help")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface transition-all cursor-pointer"
              >
                <PortalIcon name="arrow_back" className="text-[16px] text-primary" />
                <span>Back to Modules</span>
              </button>
              <span className="text-outline/40">/</span>
              <button type="button" onClick={() => navigate("overview")} className="hover:text-on-surface cursor-pointer transition-colors">
                Platform Governance
              </button>
              <span className="text-outline/40">/</span>
              <button type="button" onClick={() => navigate("help")} className="hover:text-on-surface cursor-pointer transition-colors">
                Help &amp; Architecture
              </button>
              <span className="text-outline/40">/</span>
              <button type="button" onClick={() => navigate("help")} className="hover:text-on-surface cursor-pointer transition-colors">
                Modules
              </button>
              <span className="text-outline/40">/</span>
              <span className="text-primary font-bold">Trading &amp; Execution</span>
            </div>
            <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-secondary-container/60 text-on-secondary-container text-xs font-medium self-start lg:self-auto shadow-sm">
              <PortalIcon name="verified" className="text-[15px] text-primary" fill />
              <span className="tracking-wide font-semibold text-[11px] uppercase">Core Engine Protocol</span>
              <span className="w-1 h-1 rounded-full bg-muted-foreground"></span>
              <span className="text-[11px]">Schema {schemaVersion}</span>
              <span className="w-1 h-1 rounded-full bg-muted-foreground"></span>
              <span className="text-[11px] text-primary font-bold">Cryptographic Spec Verified</span>
            </div>
          </div>

          <div className="bg-surface-container-low rounded-xl p-6 md:p-8 shadow-sm flex flex-col xl:flex-row xl:items-center justify-between gap-6">
            <div className="flex items-start md:items-center gap-5">
              <div className="w-16 h-16 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shrink-0 shadow-md">
                <PortalIcon name="candlestick_chart" className="text-[34px]" />
              </div>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="font-headline text-2xl md:text-3xl font-bold text-on-surface tracking-tight">Trading &amp; Execution Engine</h1>
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-surface-container text-on-surface-variant">view-id: trading-engine</span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-primary/10 text-primary">{schemaVersion}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container font-medium text-on-surface-variant">
                    <PortalIcon name="dns" className="text-[15px] text-primary" />
                    Core Infrastructure
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container font-medium text-tertiary">
                    <PortalIcon name="verified_user" className="text-[15px]" />
                    SEC Rule 17a-4 / MiFID II RTS 25
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-primary">
                    <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                    Live Conduits Active (LD4 / NY4)
                  </span>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setDraftVersion(schemaVersion);
                  setDraftOverview(overviewCopy);
                  setEditModalOpen(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface transition-all shadow-sm cursor-pointer"
              >
                <PortalIcon name="edit_note" className="text-[18px] text-on-surface-variant" />
                <span>Edit Documentation</span>
              </button>
              <button
                type="button"
                onClick={handleExportSpec}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface-variant hover:text-on-surface transition-all cursor-pointer"
              >
                <PortalIcon name="download" className="text-[18px]" />
                <span>Export Spec (.json/.pdf)</span>
              </button>
              <button
                type="button"
                onClick={() => navigate("trading")}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-on-primary-fixed-variant text-primary-foreground text-xs font-bold shadow-md transition-all cursor-pointer"
              >
                <span>Open Module Primary View</span>
                <PortalIcon name="arrow_forward" className="text-[16px]" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 md:gap-5">
            <div className="bg-surface-container-low rounded-xl p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between text-on-surface-variant">
                <span className="text-xs font-bold uppercase tracking-wider">Permissions Declared</span>
                <PortalIcon name="shield_person" className="text-primary text-[20px]" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-2xl font-bold text-on-surface">28</span>
                <span className="text-xs text-on-surface-variant font-medium">Granular Scopes</span>
              </div>
              <div className="flex items-center gap-2 pt-1 text-[11px] font-semibold">
                <span className="px-2 py-0.5 rounded-md bg-surface-container text-on-surface-variant">14 Read</span>
                <span className="px-2 py-0.5 rounded-md bg-surface-container text-on-surface-variant">8 Exec</span>
                <span className="px-2 py-0.5 rounded-md bg-tertiary-fixed-dim/40 text-on-tertiary-container">6 Admin</span>
              </div>
            </div>
            <div className="bg-surface-container-low rounded-xl p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between text-on-surface-variant">
                <span className="text-xs font-bold uppercase tracking-wider">Adopting Tenants</span>
                <PortalIcon name="apartment" className="text-primary text-[20px]" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-2xl font-bold text-on-surface">8 / 8</span>
                <span className="text-xs font-bold text-primary">100% Core Adoption</span>
              </div>
              <div className="w-full bg-surface-container rounded-full h-1.5 overflow-hidden">
                <div className="bg-primary h-full rounded-full" style={{ width: "100%" }}></div>
              </div>
            </div>
            <div className="bg-surface-container-low rounded-xl p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between text-on-surface-variant">
                <span className="text-xs font-bold uppercase tracking-wider">Dependencies &amp; Mesh</span>
                <PortalIcon name="hub" className="text-primary text-[20px]" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-2xl font-bold text-on-surface">4 Up / 6 Down</span>
              </div>
              <div className="text-[11px] text-on-surface-variant truncate font-medium">FIX 4.4 · LD4 Bridge · Risk Daemon · Ledger</div>
            </div>
            <div className="bg-surface-container-low rounded-xl p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between text-on-surface-variant">
                <span className="text-xs font-bold uppercase tracking-wider">Last Protocol Update</span>
                <PortalIcon name="history_edu" className="text-tertiary text-[20px]" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-xl font-bold text-on-surface">May 18, 2025</span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-on-surface-variant font-mono">
                <span className="text-primary font-semibold">#8f2a91b</span>
                <span>·</span>
                <span className="truncate">Verified by Morgan Vance</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-8 items-start">
            <div className="space-y-8">
              <div className="bg-surface-container-low rounded-xl p-6 md:p-8 shadow-sm space-y-6">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline text-xl font-bold text-on-surface flex items-center gap-2.5">
                    <PortalIcon name="architecture" className="text-primary text-[22px]" />
                    Module Architecture &amp; Conduit Overview
                  </h2>
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-surface-container text-on-surface-variant font-mono">ENCLAVE-ENGINE-01</span>
                </div>
                <p className="text-sm leading-relaxed text-on-surface-variant">{overviewCopy}</p>
                <div className="space-y-3 pt-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-on-surface">Core Architectural Principles</span>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
                    <div className="bg-surface-container p-4 rounded-xl space-y-2 flex flex-col justify-between">
                      <div className="space-y-2">
                        <div className="w-8 h-8 rounded-lg bg-surface-container-highest flex items-center justify-center text-primary">
                          <PortalIcon name="sync_saved_locally" className="text-[20px]" />
                        </div>
                        <h3 className="font-headline text-sm font-bold text-on-surface">Zero-Drop State Machine</h3>
                        <p className="text-xs text-on-surface-variant leading-relaxed">
                          Hot-standby replicated memory sockets across Equinix LD4 &amp; NY4 with instant sub-millisecond lease transfers.
                        </p>
                      </div>
                      <span className="text-[10px] font-bold text-primary uppercase tracking-wide">Fault Tolerance · Tier 4</span>
                    </div>
                    <div className="bg-surface-container p-4 rounded-xl space-y-2 flex flex-col justify-between">
                      <div className="space-y-2">
                        <div className="w-8 h-8 rounded-lg bg-surface-container-highest flex items-center justify-center text-primary">
                          <PortalIcon name="receipt_long" className="text-[20px]" />
                        </div>
                        <h3 className="font-headline text-sm font-bold text-on-surface">Immutable Tick &amp; Order Ledger</h3>
                        <p className="text-xs text-on-surface-variant leading-relaxed">
                          Append-only SHA-256 Merkle chain recording fills, cancellations, and state events for regulatory replay.
                        </p>
                      </div>
                      <span className="text-[10px] font-bold text-primary uppercase tracking-wide">SEC 17a-4 Compliant</span>
                    </div>
                    <div className="bg-surface-container p-4 rounded-xl space-y-2 flex flex-col justify-between">
                      <div className="space-y-2">
                        <div className="w-8 h-8 rounded-lg bg-surface-container-highest flex items-center justify-center text-primary">
                          <PortalIcon name="speed" className="text-[20px]" />
                        </div>
                        <h3 className="font-headline text-sm font-bold text-on-surface">Sub-Millisecond Routing</h3>
                        <p className="text-xs text-on-surface-variant leading-relaxed">
                          Kernel-bypass DPDK networking drivers achieving an average roundtrip execution of 0.38ms.
                        </p>
                      </div>
                      <span className="text-[10px] font-bold text-primary uppercase tracking-wide">μs Latency Benchmarked</span>
                    </div>
                  </div>
                </div>
                <div className="pt-2 space-y-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-on-surface">Primary Use Cases &amp; Operational Workflows</span>
                  <div className="space-y-2 text-xs">
                    <div className="p-3.5 rounded-xl bg-surface-container flex items-start gap-3">
                      <PortalIcon name="point_of_sale" className="text-primary text-[18px] mt-0.5" />
                      <div>
                        <span className="font-bold text-on-surface">Trader Lifecycle Order Execution:</span>
                        <span className="text-on-surface-variant ms-1">
                          Ingests market, limit, stop, and trailing bracket orders through high-frequency ingress gateways, validating challenge stage constraints before transmitting to liquidity pools.
                        </span>
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-surface-container flex items-start gap-3">
                      <PortalIcon name="rule" className="text-primary text-[18px] mt-0.5" />
                      <div>
                        <span className="font-bold text-on-surface">Real-Time Margin &amp; Max Drawdown Interception:</span>
                        <span className="text-on-surface-variant ms-1">
                          Continuous calculation against multi-broker synthetic equity feeds. Breaches instantly trigger execution throttles and automatic soft/hard position liquidations.
                        </span>
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-surface-container flex items-start gap-3">
                      <PortalIcon name="waterfall_chart" className="text-primary text-[18px] mt-0.5" />
                      <div>
                        <span className="font-bold text-on-surface">Automated Slippage &amp; Latency Arbitrage Interception:</span>
                        <span className="text-on-surface-variant ms-1">
                          Real-time delta monitoring between client click price and LP fill timestamp, flagging toxic execution flows and manipulative book-stacking maneuvers.
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-surface-container-low rounded-xl p-6 md:p-8 shadow-sm space-y-6">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline text-xl font-bold text-on-surface flex items-center gap-2.5">
                    <PortalIcon name="fact_check" className="text-primary text-[22px]" />
                    Architectural Design Decisions &amp; Rationale
                  </h2>
                  <span className="text-xs text-on-surface-variant">4 ADRs Certified</span>
                </div>
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-surface-container space-y-2">
                    <div className="flex items-start justify-between gap-4">
                      <h4 className="text-xs font-bold text-on-surface flex items-center gap-2">
                        <span className="font-mono text-primary text-[11px]">ADR-041</span>
                        Why FIX 4.4 with Binary Protocol Wrapper instead of WebSocket REST for broker sync?
                      </h4>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-primary/10 text-primary shrink-0">Deterministic</span>
                    </div>
                    <p className="text-xs text-on-surface-variant leading-relaxed">
                      Standard WebSocket connections suffer from variable TCP window buffering and JSON serialization overhead under market open volatility. The FIX 4.4 binary wrapper guarantees deterministic byte alignment, microsecond hardware timestamp synchronization (PTP IEEE 1588), and native support for drop-copy auditing.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-surface-container space-y-2">
                    <div className="flex items-start justify-between gap-4">
                      <h4 className="text-xs font-bold text-on-surface flex items-center gap-2">
                        <span className="font-mono text-primary text-[11px]">ADR-042</span>
                        Decoupled Risk Gate Interceptor vs Inline Broker Checking
                      </h4>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-surface-container-highest text-on-surface-variant shrink-0">Latency Isolation</span>
                    </div>
                    <p className="text-xs text-on-surface-variant leading-relaxed">
                      Running risk validation inline within database transactions creates queuing delays of up to 45ms. By decoupling the Risk Gate into an in-memory Redis cluster with lock-free RingBuffers, rule evaluations complete in 120 microseconds without blocking core broker order dispatch pipes.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-surface-container space-y-2">
                    <div className="flex items-start justify-between gap-4">
                      <h4 className="text-xs font-bold text-on-surface flex items-center gap-2">
                        <span className="font-mono text-primary text-[11px]">ADR-043</span>
                        Tenant-Isolated Socket Threading Architecture
                      </h4>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-primary/10 text-primary shrink-0">Noisy Neighbor Guard</span>
                    </div>
                    <p className="text-xs text-on-surface-variant leading-relaxed">
                      To prevent high-volume algorithmic desks at Firm A from exhausting thread pools or socket buffers belonging to Firm B, each of the 8 institutional tenants operates on dedicated virtual socket queues pinned to isolated CPU enclaves.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-surface-container space-y-2">
                    <div className="flex items-start justify-between gap-4">
                      <h4 className="text-xs font-bold text-on-surface flex items-center gap-2">
                        <span className="font-mono text-primary text-[11px]">ADR-044</span>
                        WORM Storage Replay Capability &amp; Event Sourcing
                      </h4>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-tertiary-fixed-dim/40 text-on-tertiary-container shrink-0">Regulatory Standard</span>
                    </div>
                    <p className="text-xs text-on-surface-variant leading-relaxed">
                      Orders are modeled as immutable state events streamed to Write-Once-Read-Many (WORM) storage. Any disputed liquidation or slippage incident can be replayed tick-for-tick in virtual simulation with absolute temporal integrity.
                    </p>
                  </div>
                </div>
              </div>

              <div className="bg-surface-container-low rounded-xl p-6 md:p-8 shadow-sm space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="font-headline text-xl font-bold text-on-surface">Module Surfaces &amp; Registered Views</h2>
                    <p className="text-xs text-on-surface-variant mt-0.5">{filteredScreens.length} of {MODULE_SCREENS.length} certified application screens wired to this execution core</p>
                  </div>
                  <div className="relative w-full sm:w-64">
                    <PortalIcon name="search" className="absolute start-3 top-2.5 text-[18px] text-on-surface-variant" />
                    <input
                      className="w-full ps-9 pe-3 py-1.5 rounded-xl bg-surface-container text-xs text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-1 focus:ring-primary"
                      id="screenSearchInput"
                      placeholder="Filter registered screens..."
                      type="text"
                      value={screenQuery}
                      onChange={(e) => setScreenQuery(e.target.value)}
                    />
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs" id="screensTable">
                    <thead>
                      <tr className="text-on-surface-variant uppercase text-[10px] tracking-wider bg-surface-container/60">
                        <th className="py-3 px-4 rounded-s-lg font-bold">View ID</th>
                        <th className="py-3 px-4 font-bold">Screen Title</th>
                        <th className="py-3 px-4 font-bold">View Type</th>
                        <th className="py-3 px-4 font-bold">Status</th>
                        <th className="py-3 px-4 text-end rounded-e-lg font-bold">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-container">
                      {filteredScreens.map((row) => (
                        <tr key={row.viewId} className="hover:bg-surface-container/40 transition-colors">
                          <td className="py-3.5 px-4 font-mono font-bold text-primary">{row.viewId}</td>
                          <td className="py-3.5 px-4 font-semibold text-on-surface">{row.title}</td>
                          <td className="py-3.5 px-4">
                            <span className="px-2 py-0.5 rounded-md bg-surface-container text-[11px] font-medium text-on-surface">{row.viewType}</span>
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                row.status === "New"
                                  ? "bg-tertiary-fixed-dim/40 text-on-tertiary-container"
                                  : "bg-primary/10 text-primary"
                              }`}
                            >
                              {row.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-end">
                            <button
                              type="button"
                              onClick={() => navigate(row.viewId)}
                              className="inline-flex items-center gap-1 text-primary hover:text-primary-foreground-fixed-variant font-bold transition-colors cursor-pointer"
                            >
                              <span>Open Screen</span>
                              <PortalIcon name="open_in_new" className="text-[14px]" />
                            </button>
                          </td>
                        </tr>
                      ))}
                      {filteredScreens.length === 0 && (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-on-surface-variant text-xs">
                            No screens match &ldquo;{screenQuery}&rdquo;.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="space-y-8">
              <div className="bg-surface-container-low rounded-xl p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-headline text-lg font-bold text-on-surface flex items-center gap-2">
                    <PortalIcon name="share" className="text-primary text-[20px]" />
                    Intersecting Modules
                  </h3>
                  <span className="text-xs text-on-surface-variant font-medium">4 Core Integrations</span>
                </div>
                <div className="space-y-3">
                  {[
                    {
                      icon: "warning",
                      iconColor: "text-error",
                      name: "Risk Management & Breaches",
                      badge: "Tight Coupling",
                      badgeStyle: "bg-error-container text-destructive-foreground-container",
                      desc: "Live margin calls, drawdowns & synthetic equity tracking via low-latency UDP broadcast.",
                      target: "risk" as ViewId,
                    },
                    {
                      icon: "manage_accounts",
                      iconColor: "text-primary",
                      name: "Account Lifecycle",
                      badge: "Direct Dep",
                      badgeStyle: "bg-surface-container-highest text-on-surface-variant",
                      desc: "Credentials creation, phase progression, leverage ceiling adjustments.",
                      target: "account-workspace" as ViewId,
                    },
                    {
                      icon: "payments",
                      iconColor: "text-primary",
                      name: "Payouts & Disbursements",
                      badge: "Settlement Ingress",
                      badgeStyle: "bg-surface-container-highest text-on-surface-variant",
                      desc: "Realized profit verification before payout ledger lock.",
                      target: "payouts" as ViewId,
                    },
                    {
                      icon: "security",
                      iconColor: "text-primary",
                      name: "SIEM & Audit Logging",
                      badge: "WORM Event Stream",
                      badgeStyle: "bg-surface-container-highest text-on-surface-variant",
                      desc: "Continuous feed replication for institutional compliance storage.",
                      target: "audit" as ViewId,
                    },
                  ].map((mod) => (
                    <div key={mod.target} className="p-3.5 rounded-xl bg-surface-container hover:bg-surface-container-high transition-colors">
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-xs text-on-surface flex items-center gap-1.5">
                          <PortalIcon name={mod.icon} className={`${mod.iconColor} text-[16px]`} />
                          {mod.name}
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${mod.badgeStyle}`}>{mod.badge}</span>
                      </div>
                      <p className="text-xs text-on-surface-variant">{mod.desc}</p>
                      <button
                        type="button"
                        onClick={() => navigate(mod.target)}
                        className="mt-2 text-[11px] font-mono text-primary font-semibold cursor-pointer hover:underline"
                      >
                        view-id: {mod.target} ↗
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-surface-container-low rounded-xl p-6 shadow-sm space-y-4">
                <h3 className="font-headline text-lg font-bold text-on-surface flex items-center gap-2">
                  <PortalIcon name="folder_special" className="text-primary text-[20px]" />
                  Engineering Artifacts
                </h3>
                <div className="space-y-2.5 text-xs">
                  {ARTIFACTS.map((artifact) => (
                    <button
                      key={artifact.id}
                      type="button"
                      onClick={() => setActiveArtifact(artifact)}
                      className="w-full flex items-center justify-between p-3 rounded-xl bg-surface-container hover:bg-surface-container-high transition-colors group text-start cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5">
                        <PortalIcon name={artifact.icon} className="text-on-surface-variant group-hover:text-primary transition-colors text-[18px]" />
                        <span className="font-semibold text-on-surface">{artifact.title}</span>
                      </div>
                      <span className="text-[11px] font-bold text-primary shrink-0">{artifact.badge}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-surface-container-low rounded-xl p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-headline text-lg font-bold text-on-surface flex items-center gap-2">
                    <PortalIcon name="update" className="text-primary text-[20px]" />
                    Protocol Changelog
                  </h3>
                  <button
                    type="button"
                    onClick={() => navigate("help-changelog")}
                    className="text-xs text-primary font-semibold cursor-pointer hover:underline"
                  >
                    Full Log
                  </button>
                </div>
                <div className="space-y-3.5 text-xs relative ps-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary text-[10px]">{schemaVersion}</span>
                      <span className="text-on-surface-variant text-[11px]">2 hours ago</span>
                    </div>
                    <p className="text-on-surface leading-snug">Added DPDK kernel-bypass buffers for NY4 cross-connect.</p>
                    <div className="text-[11px] text-on-surface-variant">by Morgan Vance (Principal Architect)</div>
                  </div>
                  <div className="space-y-1 pt-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold px-1.5 py-0.5 rounded bg-surface-container text-on-surface-variant text-[10px]">v4.2.7</span>
                      <span className="text-on-surface-variant text-[11px]">May 14, 2025</span>
                    </div>
                    <p className="text-on-surface leading-snug">Fixed high-water-mark equity trailing edge-case during weekend market gap.</p>
                    <div className="text-[11px] text-on-surface-variant">by Sarah Jenkins (L3 Edge Architect)</div>
                  </div>
                  <div className="space-y-1 pt-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold px-1.5 py-0.5 rounded bg-surface-container text-on-surface-variant text-[10px]">v4.2.6</span>
                      <span className="text-on-surface-variant text-[11px]">May 08, 2025</span>
                    </div>
                    <p className="text-on-surface leading-snug">Enhanced dual-custody approval handshake for FIX bridge reset.</p>
                    <div className="text-[11px] text-on-surface-variant">by Alex Thorne (Security Ops)</div>
                  </div>
                </div>
              </div>

              <div className="bg-surface-container-low rounded-xl p-6 shadow-sm space-y-4">
                <h3 className="font-headline text-lg font-bold text-on-surface flex items-center gap-2">
                  <PortalIcon name="badge" className="text-primary text-[20px]" />
                  Module Custodians
                </h3>
                <div className="space-y-3 text-xs">
                  <div className="flex items-center gap-3 p-3 rounded-xl bg-surface-container">
                    <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-primary-foreground font-bold">MV</div>
                    <div className="flex-1">
                      <div className="font-bold text-on-surface">Marcus Vance</div>
                      <div className="text-[11px] text-on-surface-variant">Lead Architect · Principal Bridge Eng</div>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-primary/10 text-primary">Lead</span>
                  </div>
                  <div className="flex items-center gap-3 p-3 rounded-xl bg-surface-container">
                    <div className="w-8 h-8 rounded-full bg-tertiary flex items-center justify-center text-on-tertiary font-bold">SJ</div>
                    <div className="flex-1">
                      <div className="font-bold text-on-surface">Sarah Jenkins</div>
                      <div className="text-[11px] text-on-surface-variant">Security Reviewer · L3 Edge Systems</div>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-surface-container-highest text-on-surface-variant">Security</span>
                  </div>
                  <div className="pt-2 text-[11px] text-on-surface-variant leading-relaxed">
                    Last audited: <span className="font-bold text-on-surface">May 18, 2025</span> · Verified WORM Hash <span className="font-mono text-primary font-bold">#0x9f4a218d</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 p-4 rounded-xl bg-surface-container-low flex flex-col md:flex-row items-center justify-between gap-3 text-xs text-on-surface-variant shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <PortalIcon name="verified" className="text-primary text-[18px]" />
              <span className="font-bold uppercase tracking-wider text-[11px]">SEC 17a-4 / FINRA WORM Audited</span>
              <span className="text-outline/40">·</span>
              <span>Schema: <span className="font-mono font-semibold text-on-surface">{schemaVersion}</span></span>
              <span className="text-outline/40">·</span>
              <span>Node: <span className="font-mono font-semibold text-on-surface">LD4-DOCS-01</span></span>
            </div>
            <div className="font-mono text-[11px] flex items-center gap-2">
              <span>Active Documentation Hash:</span>
              <span className="text-primary font-bold">0x4a7c598821a94182</span>
            </div>
          </div>
        </div>
      </div>

      {editModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/40 backdrop-blur-sm"
          onClick={() => setEditModalOpen(false)}
        >
          <form
            onSubmit={handleSaveDocumentation}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-lg font-bold text-on-surface">Edit Module Documentation</h2>
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-surface-container cursor-pointer"
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">Schema Version</label>
                <input
                  type="text"
                  value={draftVersion}
                  onChange={(e) => setDraftVersion(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container text-xs font-mono text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">Architecture Overview</label>
                <textarea
                  rows={5}
                  value={draftOverview}
                  onChange={(e) => setDraftOverview(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold text-muted-foreground cursor-pointer"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold cursor-pointer">
                Save Documentation
              </button>
            </div>
          </form>
        </div>
      )}

      {activeArtifact && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/40 backdrop-blur-sm"
          onClick={() => setActiveArtifact(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-mono text-primary font-bold uppercase">Verified Engineering Artifact</div>
                <h3 className="font-headline text-lg font-bold text-on-surface mt-0.5">{activeArtifact.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveArtifact(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-surface-container cursor-pointer"
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <p className="text-xs text-on-surface-variant leading-relaxed">{activeArtifact.summary}</p>
            <div className="p-3 rounded-xl bg-surface-container font-mono text-[11px] text-on-surface break-all">
              {activeArtifact.uri}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard?.writeText(activeArtifact.uri);
                  } catch {
                    /* ignore */
                  }
                  toast({ title: "Artifact URI copied", description: activeArtifact.uri });
                }}
                className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface cursor-pointer"
              >
                Copy URI
              </button>
              <button
                type="button"
                onClick={() => downloadArtifact(activeArtifact)}
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold cursor-pointer"
              >
                Download Spec (.json)
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
