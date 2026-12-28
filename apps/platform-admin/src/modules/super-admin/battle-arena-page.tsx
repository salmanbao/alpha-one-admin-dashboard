"use client";

/**
 * Bynix Battles Governance — Platform Super Admin Console
 *
 * Unified modular provisioning & safety control plane across all prop firm tenants
 * spanning BOTH the 7-sub-module Bynix Battles Suite (`battles-suite.ts`) and the
 * Cross-Challenge PvP Duel & Escrow Engine (`battle-arena.ts`):
 *   1. Prop Firm Matrix — Firm Configurator + Fleet Matrix Table, 7 sub-modules,
 *      Cross-Challenge clearance & stake modes, effective policy banner, inline-
 *      validated ceilings, and 7-view Trader Portal preview.
 *   2. Access Requests — unified pending queue & history across both stores.
 *   3. Global Guardrails — concurrency, cooldown, economy, Cross-Challenge
 *      normalization weights (with live score preview), and 5 anti-abuse rules
 *      including editable `minHoldSeconds` and `minTradesRequired`.
 *   4. Fleet Oversight — filterable Scheduled Tournaments, PvP/Squad Arena Rooms,
 *      Cross-Challenge PvP Duels + Escrow Ledger, Integrity Desk, Battle Wallet
 *      KYC/withdrawals, and Season ELO Standings with standardized inspector drawers.
 *   5. Audit & Governance History — live `battles.*` / `arena.*` audit stream.
 */

import { useEffect, useMemo, useState } from "react";
import {
  advanceWithdrawalStatus,
  ALL_BATTLE_SUB_MODULE_IDS,
  applyBattlesPreset,
  ARENA_DURATION_CATALOG,
  ARENA_MODE_CATALOG,
  BATTLE_SUB_MODULE_CATALOG,
  computeNormalizedBattleScore,
  decideArenaAccessRequest,
  decideBattlesSubModuleRequest,
  ensureTenantArenaConfig,
  ensureTenantBattlesConfig,
  flagBattleForReview,
  resolveBattleDispute,
  resolveEffectiveArenaPolicy,
  resolveEffectiveBattlesPolicy,
  resolveIntegrityFlag,
  setBattleWalletKycVerified,
  settleBattleMatch,
  TOURNAMENT_TIER_CATALOG,
  updatePlatformArenaGlobalPolicy,
  updatePlatformBattlesGlobalPolicy,
  updatePlatformTenantArenaConfig,
  updatePlatformTenantBattlesProvisioning,
  type ArenaAccessRequest,
  type BattleStakeMode,
  type BattlesSubModuleRequest,
  type BattleSubModuleId,
  type TenantBattleArenaConfig,
  type TenantBattlesSuiteConfig,
} from "@pfaas/platform-core";
import { useTenants } from "@/lib/platform/tenant-store";
import { recordAudit, useConsoleStore } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { setTenantFlagOverride } from "@/lib/platform/feature-flags-store";
import {
  saveBattleFirmCap,
  saveBattleGlobalCaps,
  useConfigEcosystem,
} from "@/lib/platform/config-ecosystem-store";
import {
  useBattleArenaState,
  useBattlesSuiteState,
} from "@/lib/platform/battle-arena-hook";
import { cn } from "@/lib/utils";
import { Page, PageContent } from "@/components/platform/page";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge } from "@/components/platform/status";
import { DrawerReadOnlyNotice } from "@/components/platform/drawer-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Download,
  ExternalLink,
  FileJson,
  Flag,
  History,
  Layers,
  LayoutGrid,
  Lock,
  Plus,
  Save,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Swords,
  Table2,
  Trophy,
  Users,
  Wallet,
  XCircle,
} from "lucide-react";
import {
  BattleEntityInspectorDrawer,
  LaunchFleetTournamentDrawer,
  type BattleInspectorTarget,
} from "./battle-arena-drawers";

const SUB_MODULE_LABELS: Record<BattleSubModuleId, string> = BATTLE_SUB_MODULE_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item.name;
    return acc;
  },
  {} as Record<BattleSubModuleId, string>,
);

const STAKE_MODE_OPTIONS: ReadonlyArray<{ id: BattleStakeMode; label: string }> = [
  { id: "cash_escrow", label: "Cash Escrow" },
  { id: "free_reset_bounty", label: "Reset Bounty" },
  { id: "bragging_elo", label: "Ranked ELO" },
];

interface FirmCapDraft {
  maxEntryFeeCapUsd: string;
  maxRakeCapPct: string;
  platformRevSharePct: string;
  maxCustomCapacityCap: string;
}

interface PendingSensitiveBattleAction {
  actionKey: "battles.global_update" | "battles.firm_cap";
  title: string;
  consequence: string;
  blastRadius: string[];
  confirmPhrase?: string;
  tenantId?: string;
  approvalPayload: Record<string, unknown>;
  beforeState: Record<string, unknown>;
  afterState: Record<string, unknown>;
  execute: (reason: string) => void;
}

type UnifiedAccessRequest =
  | {
      key: string;
      source: "suite";
      id: string;
      tenantId: string;
      tenantName: string;
      requestedBy: string;
      capabilityLabel: string;
      justification: string;
      status: "pending" | "approved" | "declined";
      createdAt: string;
      reviewedBy?: string;
      reviewedAt?: string;
      reviewNote?: string;
      raw: BattlesSubModuleRequest;
    }
  | {
      key: string;
      source: "arena";
      id: string;
      tenantId: string;
      tenantName: string;
      requestedBy: string;
      capabilityLabel: string;
      justification: string;
      status: "pending" | "approved" | "declined";
      createdAt: string;
      reviewedBy?: string;
      reviewedAt?: string;
      reviewNote?: string;
      raw: ArenaAccessRequest;
    };

interface AuditDisplayRow {
  id: string;
  at: string;
  actor: string;
  action: string;
  target: string;
  severity: "info" | "warning" | "critical";
  detail: string;
  source: "live" | "baseline";
}

const BASELINE_BATTLE_AUDIT_ROWS: AuditDisplayRow[] = [
  {
    id: "baud-seed-1",
    at: "2026-12-22T08:00:00.000Z",
    actor: "Platform Ops",
    action: "battles.global_updated",
    target: "battle-arena",
    severity: "info",
    detail: "Verified default fleet guardrails (max entry $500, rake cap 15%, concurrent cap 250).",
    source: "baseline",
  },
  {
    id: "baud-seed-2",
    at: "2026-12-21T14:30:00.000Z",
    actor: "Risk Desk",
    action: "arena.cross_challenge_cleared",
    target: "tenant-alpha",
    severity: "info",
    detail: "Approved Cross-Challenge normalized PvP duels for Alpha Capital.",
    source: "baseline",
  },
  {
    id: "baud-seed-3",
    at: "2026-12-20T19:15:00.000Z",
    actor: "Platform Compliance",
    action: "battles.anti_abuse_enforced",
    target: "platform:bynix-battles",
    severity: "warning",
    detail: "Enforced 15s minimum hold guard and 85% hedging correlation ceiling fleet-wide.",
    source: "baseline",
  },
  {
    id: "baud-seed-4",
    at: "2026-12-19T11:00:00.000Z",
    actor: "Platform Ops",
    action: "battles.tenant_preset_applied",
    target: "tenant-beta",
    severity: "info",
    detail: "Provisioned Growth bundle (5/7 sub-modules) for Beta Trading.",
    source: "baseline",
  },
];

function formatUsd(val: number): string {
  return `$${val.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function BattleArenaModulePage() {
  const { user, navigate, isImpersonating } = usePlatform();
  const actor = user?.name ?? "Platform Super Admin";
  const isReadOnly =
    isImpersonating || getRoleWorkspaceProfile(user).accessLevel === "Read-only review";
  const tenants = useTenants();
  const suiteState = useBattlesSuiteState();
  const arenaState = useBattleArenaState();
  const { battleCaps } = useConfigEcosystem();
  const consoleState = useConsoleStore();

  const {
    globalPolicy,
    requests,
    tournaments,
    arenaRooms,
    integrityFlags,
    wallet,
    seasonLeaderboard,
  } = suiteState;

  // Exclude the PFaaS Platform pseudo-tenant so only real prop firms appear in provisioning.
  const propFirmTenants = useMemo(
    () => tenants.filter((t) => t.id !== "platform"),
    [tenants],
  );

  const tenantRows = useMemo(
    () =>
      propFirmTenants.map((t) => {
        const config = ensureTenantBattlesConfig(suiteState, t.id, t.name);
        const arenaConfig = ensureTenantArenaConfig(arenaState, t.id, t.name);
        const provisionedCount = ALL_BATTLE_SUB_MODULE_IDS.filter(
          (id) => config.moduleProvisioned && config.provisionedSubModules[id],
        ).length;
        const firmLiveCount = ALL_BATTLE_SUB_MODULE_IDS.filter(
          (id) =>
            config.moduleProvisioned &&
            config.firmEnabledForTraders &&
            config.provisionedSubModules[id] &&
            config.firmEnabledSubModules[id],
        ).length;
        return { tenant: t, config, arenaConfig, provisionedCount, firmLiveCount };
      }),
    [propFirmTenants, suiteState, arenaState],
  );

  const tenantNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const row of tenantRows) {
      map[row.tenant.id] = row.tenant.name;
    }
    return map;
  }, [tenantRows]);

  const [activeTab, setActiveTab] = useState("matrix");
  const [matrixViewMode, setMatrixViewMode] = useState<"configurator" | "table">("configurator");
  const [firmSearch, setFirmSearch] = useState("");
  const [firmFilter, setFirmFilter] = useState<"all" | "provisioned" | "locked">("all");
  const [selectedTenantId, setSelectedTenantId] = useState<string>(
    () => tenantRows[0]?.tenant.id ?? "tenant-alpha",
  );

  const filteredFirmRows = useMemo(() => {
    const q = firmSearch.trim().toLowerCase();
    return tenantRows.filter((row) => {
      if (firmFilter === "provisioned" && !row.config.moduleProvisioned) return false;
      if (firmFilter === "locked" && row.config.moduleProvisioned) return false;
      if (
        q &&
        !row.tenant.name.toLowerCase().includes(q) &&
        !row.tenant.id.toLowerCase().includes(q) &&
        !(row.tenant.plan ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [tenantRows, firmSearch, firmFilter]);

  const activeRow = useMemo(
    () => tenantRows.find((r) => r.tenant.id === selectedTenantId) ?? tenantRows[0],
    [tenantRows, selectedTenantId],
  );

  const activeEffectiveSuite = useMemo(
    () =>
      activeRow
        ? resolveEffectiveBattlesPolicy(globalPolicy, activeRow.config)
        : null,
    [globalPolicy, activeRow],
  );

  const activeEffectiveArena = useMemo(
    () =>
      activeRow
        ? resolveEffectiveArenaPolicy(arenaState.globalPolicy, activeRow.arenaConfig)
        : null,
    [arenaState.globalPolicy, activeRow],
  );

  const provisionedFirmOptions = useMemo(
    () =>
      tenantRows
        .filter((r) => r.config.moduleProvisioned)
        .map((r) => ({
          tenantId: r.tenant.id,
          tenantName: r.tenant.name,
          maxEntryFeeCapUsd: r.config.maxEntryFeeCapUsd,
          maxCustomCapacityCap: r.config.maxCustomCapacityCap,
        })),
    [tenantRows],
  );

  // Drawers & Dialogs
  const [inspectorTarget, setInspectorTarget] = useState<BattleInspectorTarget | null>(null);
  const [launchDrawerOpen, setLaunchDrawerOpen] = useState(false);
  const [decisionModal, setDecisionModal] = useState<{
    req: UnifiedAccessRequest;
    decision: "approved" | "declined";
  } | null>(null);
  const [decisionNote, setDecisionNote] = useState("");
  const [pendingAction, setPendingAction] = useState<PendingSensitiveBattleAction | null>(null);

  // Unified Access Requests filters
  const [reqSearch, setReqSearch] = useState("");
  const [reqStatusFilter, setReqStatusFilter] = useState<"all" | "pending" | "approved" | "declined">("all");
  const [reqSourceFilter, setReqSourceFilter] = useState<"all" | "suite" | "arena">("all");

  // Oversight filters
  const [oversightTenantFilter, setOversightTenantFilter] = useState<string>("all");
  const [oversightSearch, setOversightSearch] = useState("");
  const [oversightSection, setOversightSection] = useState<
    "all" | "competitions" | "duels_escrow" | "integrity" | "wallet_elo"
  >("all");
  const [tournamentStatusFilter, setTournamentStatusFilter] = useState<
    "all" | "live" | "coming_soon" | "finished"
  >("all");
  const [matchStatusFilter, setMatchStatusFilter] = useState<
    "all" | "open" | "live" | "flagged" | "settled" | "voided"
  >("all");
  const [flagStatusFilter, setFlagStatusFilter] = useState<
    "all" | "open" | "cleared" | "disqualified"
  >("open");

  // Audit filters
  const [auditSearch, setAuditSearch] = useState("");
  const [auditSeverityFilter, setAuditSeverityFilter] = useState<"all" | "info" | "warning" | "critical">("all");

  // Global Guardrails & Cross-Challenge Normalization draft
  const [isGlobalDirty, setIsGlobalDirty] = useState(false);
  const [globalDraft, setGlobalDraft] = useState(() => ({
    defaultMaxEntryFeeUsd: String(globalPolicy.defaultMaxEntryFeeUsd),
    defaultMaxRakePct: String(globalPolicy.defaultMaxRakePct),
    defaultStartingBalanceUsd: String(globalPolicy.defaultStartingBalanceUsd),
    eloBaseline: String(globalPolicy.eloBaseline),
    eloKFactor: String(globalPolicy.eloKFactor),
    defaultPlatformRevSharePct: String(globalPolicy.defaultPlatformRevSharePct),
    globalMaxConcurrent: String(battleCaps.globalMaxConcurrent),
    globalCooldownHours: String(battleCaps.globalCooldownHours),
    allowCrossChallengeGlobally: arenaState.globalPolicy.allowCrossChallengeGlobally,
    returnWeight: String(arenaState.globalPolicy.normalizationWeights.returnWeight),
    drawdownPenalty: String(arenaState.globalPolicy.normalizationWeights.drawdownPenalty),
    winRateBonus: String(arenaState.globalPolicy.normalizationWeights.winRateBonus),
    antiAbuse: {
      ...globalPolicy.defaultAntiAbuse,
      hedgingCorrelationThresholdPct: String(
        globalPolicy.defaultAntiAbuse.hedgingCorrelationThresholdPct,
      ),
      minHoldSeconds: String(globalPolicy.defaultAntiAbuse.minHoldSeconds),
      minTradesRequired: String(globalPolicy.defaultAntiAbuse.minTradesRequired),
    },
  }));

  useEffect(() => {
    if (isGlobalDirty) return;
    setGlobalDraft({
      defaultMaxEntryFeeUsd: String(globalPolicy.defaultMaxEntryFeeUsd),
      defaultMaxRakePct: String(globalPolicy.defaultMaxRakePct),
      defaultStartingBalanceUsd: String(globalPolicy.defaultStartingBalanceUsd),
      eloBaseline: String(globalPolicy.eloBaseline),
      eloKFactor: String(globalPolicy.eloKFactor),
      defaultPlatformRevSharePct: String(globalPolicy.defaultPlatformRevSharePct),
      globalMaxConcurrent: String(battleCaps.globalMaxConcurrent),
      globalCooldownHours: String(battleCaps.globalCooldownHours),
      allowCrossChallengeGlobally: arenaState.globalPolicy.allowCrossChallengeGlobally,
      returnWeight: String(arenaState.globalPolicy.normalizationWeights.returnWeight),
      drawdownPenalty: String(arenaState.globalPolicy.normalizationWeights.drawdownPenalty),
      winRateBonus: String(arenaState.globalPolicy.normalizationWeights.winRateBonus),
      antiAbuse: {
        ...globalPolicy.defaultAntiAbuse,
        hedgingCorrelationThresholdPct: String(
          globalPolicy.defaultAntiAbuse.hedgingCorrelationThresholdPct,
        ),
        minHoldSeconds: String(globalPolicy.defaultAntiAbuse.minHoldSeconds),
        minTradesRequired: String(globalPolicy.defaultAntiAbuse.minTradesRequired),
      },
    });
  }, [globalPolicy, arenaState.globalPolicy, battleCaps.globalMaxConcurrent, battleCaps.globalCooldownHours, isGlobalDirty]);

  // Per-Firm Ceilings draft
  const [firmCapDirty, setFirmCapDirty] = useState(false);
  const [firmCapDraft, setFirmCapDraft] = useState<FirmCapDraft>(() => ({
    maxEntryFeeCapUsd: String(activeRow?.config.maxEntryFeeCapUsd ?? 100),
    maxRakeCapPct: String(activeRow?.config.maxRakeCapPct ?? 10),
    platformRevSharePct: String(activeRow?.config.platformRevSharePct ?? 20),
    maxCustomCapacityCap: String(activeRow?.config.maxCustomCapacityCap ?? 100),
  }));

  useEffect(() => {
    if (!activeRow) return;
    setFirmCapDraft({
      maxEntryFeeCapUsd: String(activeRow.config.maxEntryFeeCapUsd),
      maxRakeCapPct: String(activeRow.config.maxRakeCapPct),
      platformRevSharePct: String(activeRow.config.platformRevSharePct),
      maxCustomCapacityCap: String(activeRow.config.maxCustomCapacityCap),
    });
    setFirmCapDirty(false);
  }, [activeRow?.tenant.id]);

  // Inline Validation: Per-Firm Ceilings
  const firmCapErrors = useMemo(() => {
    const errs: Partial<Record<keyof FirmCapDraft, string>> = {};
    const entryFee = Number(firmCapDraft.maxEntryFeeCapUsd);
    const rakePct = Number(firmCapDraft.maxRakeCapPct);
    const revSharePct = Number(firmCapDraft.platformRevSharePct);
    const capacity = Number(firmCapDraft.maxCustomCapacityCap);

    if (!Number.isFinite(entryFee) || entryFee < 0 || entryFee > 100000) {
      errs.maxEntryFeeCapUsd = "Enter $0–$100,000.";
    }
    if (!Number.isFinite(rakePct) || rakePct < 0 || rakePct > 50) {
      errs.maxRakeCapPct = "Enter 0%–50%.";
    }
    if (!Number.isFinite(revSharePct) || revSharePct < 0 || revSharePct > 50) {
      errs.platformRevSharePct = "Enter 0%–50%.";
    }
    if (!Number.isFinite(capacity) || capacity < 10 || capacity > 10000) {
      errs.maxCustomCapacityCap = "Enter 10–10,000 seats.";
    }
    return errs;
  }, [firmCapDraft]);

  const hasFirmCapErrors = Object.keys(firmCapErrors).length > 0;

  // Inline Validation: Global Baselines
  const globalErrors = useMemo(() => {
    const errs: Record<string, string> = {};
    const num = (v: string) => Number(v);
    if (!Number.isFinite(num(globalDraft.defaultMaxEntryFeeUsd)) || num(globalDraft.defaultMaxEntryFeeUsd) < 10 || num(globalDraft.defaultMaxEntryFeeUsd) > 10000) {
      errs.defaultMaxEntryFeeUsd = "$10–$10,000.";
    }
    if (!Number.isFinite(num(globalDraft.defaultMaxRakePct)) || num(globalDraft.defaultMaxRakePct) < 0 || num(globalDraft.defaultMaxRakePct) > 25) {
      errs.defaultMaxRakePct = "0%–25%.";
    }
    if (!Number.isFinite(num(globalDraft.defaultStartingBalanceUsd)) || num(globalDraft.defaultStartingBalanceUsd) < 1000 || num(globalDraft.defaultStartingBalanceUsd) > 1000000) {
      errs.defaultStartingBalanceUsd = "$1,000–$1,000,000.";
    }
    if (!Number.isFinite(num(globalDraft.defaultPlatformRevSharePct)) || num(globalDraft.defaultPlatformRevSharePct) < 0 || num(globalDraft.defaultPlatformRevSharePct) > 100) {
      errs.defaultPlatformRevSharePct = "0%–100%.";
    }
    if (!Number.isFinite(num(globalDraft.eloBaseline)) || num(globalDraft.eloBaseline) < 800 || num(globalDraft.eloBaseline) > 2000) {
      errs.eloBaseline = "800–2,000.";
    }
    if (!Number.isFinite(num(globalDraft.eloKFactor)) || num(globalDraft.eloKFactor) < 8 || num(globalDraft.eloKFactor) > 64) {
      errs.eloKFactor = "8–64.";
    }
    if (!Number.isFinite(num(globalDraft.globalMaxConcurrent)) || num(globalDraft.globalMaxConcurrent) < 10 || num(globalDraft.globalMaxConcurrent) > 10000) {
      errs.globalMaxConcurrent = "10–10,000.";
    }
    if (!Number.isFinite(num(globalDraft.globalCooldownHours)) || num(globalDraft.globalCooldownHours) < 0 || num(globalDraft.globalCooldownHours) > 168) {
      errs.globalCooldownHours = "0–168h.";
    }
    if (!Number.isFinite(num(globalDraft.returnWeight)) || num(globalDraft.returnWeight) < 1 || num(globalDraft.returnWeight) > 50) {
      errs.returnWeight = "1–50.";
    }
    if (!Number.isFinite(num(globalDraft.drawdownPenalty)) || num(globalDraft.drawdownPenalty) < 0 || num(globalDraft.drawdownPenalty) > 20) {
      errs.drawdownPenalty = "0–20.";
    }
    if (!Number.isFinite(num(globalDraft.winRateBonus)) || num(globalDraft.winRateBonus) < 0 || num(globalDraft.winRateBonus) > 2) {
      errs.winRateBonus = "0–2.";
    }
    if (!Number.isFinite(num(globalDraft.antiAbuse.hedgingCorrelationThresholdPct)) || num(globalDraft.antiAbuse.hedgingCorrelationThresholdPct) < 50 || num(globalDraft.antiAbuse.hedgingCorrelationThresholdPct) > 99) {
      errs.hedgingCorrelationThresholdPct = "50%–99%.";
    }
    if (!Number.isFinite(num(globalDraft.antiAbuse.minHoldSeconds)) || num(globalDraft.antiAbuse.minHoldSeconds) < 1 || num(globalDraft.antiAbuse.minHoldSeconds) > 300) {
      errs.minHoldSeconds = "1–300s.";
    }
    if (!Number.isFinite(num(globalDraft.antiAbuse.minTradesRequired)) || num(globalDraft.antiAbuse.minTradesRequired) < 1 || num(globalDraft.antiAbuse.minTradesRequired) > 50) {
      errs.minTradesRequired = "1–50 trades.";
    }
    return errs;
  }, [globalDraft]);

  const hasGlobalErrors = Object.keys(globalErrors).length > 0;

  const sampleNormalizedScore = useMemo(() => {
    const returnWeight = Number(globalDraft.returnWeight);
    const drawdownPenalty = Number(globalDraft.drawdownPenalty);
    const winRateBonus = Number(globalDraft.winRateBonus);
    return computeNormalizedBattleScore(
      { returnPct: 4.2, maxDrawdownUsedPct: 1.5, winRatePct: 68 },
      {
        returnWeight: Number.isFinite(returnWeight) ? returnWeight : 10,
        drawdownPenalty: Number.isFinite(drawdownPenalty) ? drawdownPenalty : 3,
        winRateBonus: Number.isFinite(winRateBonus) ? winRateBonus : 0.15,
      },
    );
  }, [globalDraft.returnWeight, globalDraft.drawdownPenalty, globalDraft.winRateBonus]);

  // Unified Access Requests
  const unifiedRequests = useMemo<UnifiedAccessRequest[]>(() => {
    const suiteItems: UnifiedAccessRequest[] = requests.map((r) => ({
      key: `suite:${r.id}`,
      source: "suite",
      id: r.id,
      tenantId: r.tenantId,
      tenantName: r.tenantName,
      requestedBy: r.requestedBy,
      capabilityLabel:
        r.requestType === "enable_module"
          ? "Enable Full Bynix Battles Module"
          : r.requestType === "enable_sub_module" && r.subModuleId
            ? `Unlock ${SUB_MODULE_LABELS[r.subModuleId]}`
            : r.requestType === "raise_entry_cap"
              ? `Raise Entry Cap → $${r.requestedValue ?? 0}`
              : `Raise Capacity Cap → ${r.requestedValue ?? 0} seats`,
      justification: r.justification,
      status: r.status,
      createdAt: r.createdAt,
      reviewedBy: r.reviewedBy,
      reviewedAt: r.reviewedAt,
      reviewNote: r.reviewNote,
      raw: r,
    }));

    const arenaItems: UnifiedAccessRequest[] = arenaState.accessRequests.map((r) => ({
      key: `arena:${r.id}`,
      source: "arena",
      id: r.id,
      tenantId: r.tenantId,
      tenantName: r.tenantName,
      requestedBy: r.requestedBy,
      capabilityLabel:
        r.requestedCapability === "unlock_cross_challenge"
          ? `Unlock Cross-Challenge Duels${r.requestedCapUsd ? ` ($${r.requestedCapUsd} cap)` : ""}`
          : r.requestedCapability === "raise_stake_cap"
            ? `Raise PvP Stake Cap → $${r.requestedCapUsd ?? 0}`
            : "Provision PvP Duel Engine",
      justification: r.justification,
      status: r.status,
      createdAt: r.requestedAt,
      reviewedBy: r.decidedBy,
      reviewedAt: r.decidedAt,
      reviewNote: r.decisionNote,
      raw: r,
    }));

    return [...suiteItems, ...arenaItems].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [requests, arenaState.accessRequests]);

  const filteredRequests = useMemo(() => {
    const q = reqSearch.trim().toLowerCase();
    return unifiedRequests.filter((r) => {
      if (reqStatusFilter !== "all" && r.status !== reqStatusFilter) return false;
      if (reqSourceFilter !== "all" && r.source !== reqSourceFilter) return false;
      if (
        q &&
        !r.tenantName.toLowerCase().includes(q) &&
        !r.capabilityLabel.toLowerCase().includes(q) &&
        !r.justification.toLowerCase().includes(q) &&
        !r.requestedBy.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [unifiedRequests, reqSearch, reqStatusFilter, reqSourceFilter]);

  const pendingRequests = filteredRequests.filter((r) => r.status === "pending");
  const historicalRequests = filteredRequests.filter((r) => r.status !== "pending");

  // Metrics
  const escrowTotals = useMemo(() => {
    return arenaState.escrowLedger.reduce(
      (acc, e) => {
        if (e.status === "held") acc.held += e.amountUsd;
        if (e.type === "payout_released") acc.payouts += e.amountUsd;
        if (e.type === "rake_collected") acc.rake += e.amountUsd;
        if (e.status === "refunded") acc.refunded += e.amountUsd;
        return acc;
      },
      { held: 0, payouts: 0, rake: 0, refunded: 0 },
    );
  }, [arenaState.escrowLedger]);

  const metrics = useMemo(() => {
    const provisionedFirms = tenantRows.filter((r) => r.config.moduleProvisioned).length;
    const totalSubSeats = tenantRows.reduce((sum, r) => sum + r.provisionedCount, 0);
    const pendingReqs = unifiedRequests.filter((r) => r.status === "pending").length;
    const liveTournaments = tournaments.filter((t) => t.status === "live").length;
    const liveRooms = arenaRooms.filter((r) => r.status === "live").length;
    const liveMatches = arenaState.matches.filter((m) => m.status === "live").length;
    const livePrizePoolUsd = tournaments
      .filter((t) => t.status === "live")
      .reduce((sum, t) => sum + t.prizePoolUsd, 0);
    const openFlags = integrityFlags.filter((f) => f.status === "open").length;
    const flaggedMatches = arenaState.matches.filter((m) => m.status === "flagged").length;
    return {
      provisionedFirms,
      totalSubSeats,
      pendingReqs,
      liveCompetitions: liveTournaments + liveRooms + liveMatches,
      liveTournaments,
      liveRooms,
      liveMatches,
      totalPoolAndEscrow: livePrizePoolUsd + escrowTotals.held + wallet.escrowedUsd,
      livePrizePoolUsd,
      openFlags,
      flaggedMatches,
      integrityAndDisputes: openFlags + flaggedMatches,
    };
  }, [tenantRows, unifiedRequests, tournaments, arenaRooms, arenaState.matches, integrityFlags, escrowTotals.held, wallet.escrowedUsd]);

  // Oversight filtered collections
  const filteredTournaments = useMemo(() => {
    const q = oversightSearch.trim().toLowerCase();
    return tournaments.filter((t) => {
      if (oversightTenantFilter !== "all" && t.tenantId !== oversightTenantFilter) return false;
      if (tournamentStatusFilter !== "all" && t.status !== tournamentStatusFilter) return false;
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !t.id.toLowerCase().includes(q) &&
        !t.tier.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [tournaments, oversightTenantFilter, tournamentStatusFilter, oversightSearch]);

  const filteredRooms = useMemo(() => {
    const q = oversightSearch.trim().toLowerCase();
    return arenaRooms.filter((r) => {
      if (oversightTenantFilter !== "all" && r.tenantId !== oversightTenantFilter) return false;
      if (
        q &&
        !r.title.toLowerCase().includes(q) &&
        !r.partyCode.toLowerCase().includes(q) &&
        !r.id.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [arenaRooms, oversightTenantFilter, oversightSearch]);

  const filteredMatches = useMemo(() => {
    const q = oversightSearch.trim().toLowerCase();
    return arenaState.matches.filter((m) => {
      if (oversightTenantFilter !== "all" && m.tenantId !== oversightTenantFilter) return false;
      if (matchStatusFilter !== "all" && m.status !== matchStatusFilter) return false;
      if (
        q &&
        !m.title.toLowerCase().includes(q) &&
        !m.id.toLowerCase().includes(q) &&
        !m.challenger.handle.toLowerCase().includes(q) &&
        !(m.opponent?.handle.toLowerCase().includes(q) ?? false)
      ) {
        return false;
      }
      return true;
    });
  }, [arenaState.matches, oversightTenantFilter, matchStatusFilter, oversightSearch]);

  const filteredEscrow = useMemo(() => {
    const q = oversightSearch.trim().toLowerCase();
    return arenaState.escrowLedger.filter((e) => {
      if (oversightTenantFilter !== "all" && e.tenantId !== oversightTenantFilter) return false;
      if (
        q &&
        !e.battleId.toLowerCase().includes(q) &&
        !e.traderName.toLowerCase().includes(q) &&
        !e.note.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [arenaState.escrowLedger, oversightTenantFilter, oversightSearch]);

  const filteredFlags = useMemo(() => {
    const q = oversightSearch.trim().toLowerCase();
    return integrityFlags.filter((f) => {
      if (oversightTenantFilter !== "all" && f.tenantId !== oversightTenantFilter) return false;
      if (flagStatusFilter !== "all" && f.status !== flagStatusFilter) return false;
      if (
        q &&
        !f.traderHandle.toLowerCase().includes(q) &&
        !f.battleTitle.toLowerCase().includes(q) &&
        !f.accountCode.toLowerCase().includes(q) &&
        !f.ruleTriggered.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [integrityFlags, oversightTenantFilter, flagStatusFilter, oversightSearch]);

  const withdrawalTransactions = useMemo(
    () => wallet.transactions.filter((tx) => tx.type === "withdrawal"),
    [wallet.transactions],
  );

  // Unified Audit Stream
  const auditRows = useMemo<AuditDisplayRow[]>(() => {
    const liveMatches: AuditDisplayRow[] = consoleState.audit
      .filter((entry) => {
        const action = entry.action.toLowerCase();
        const target = (entry.target ?? "").toLowerCase();
        return (
          action.startsWith("battles.") ||
          action.startsWith("arena.") ||
          action.startsWith("firm_battles.") ||
          target.includes("battle")
        );
      })
      .map((entry) => ({
        id: entry.id,
        at: typeof entry.at === "number" ? new Date(entry.at).toISOString() : String(entry.at),
        actor: entry.actor,
        action: entry.action,
        target: entry.target ?? "—",
        severity: entry.severity,
        detail: entry.detail ?? "",
        source: "live" as const,
      }));
    const merged = [...liveMatches, ...BASELINE_BATTLE_AUDIT_ROWS];
    const q = auditSearch.trim().toLowerCase();
    return merged.filter((row) => {
      if (auditSeverityFilter !== "all" && row.severity !== auditSeverityFilter) return false;
      if (
        q &&
        !row.action.toLowerCase().includes(q) &&
        !row.actor.toLowerCase().includes(q) &&
        !row.target.toLowerCase().includes(q) &&
        !row.detail.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [consoleState.audit, auditSearch, auditSeverityFilter]);

  // Handlers
  const updateGlobalDraft = (updater: (prev: typeof globalDraft) => typeof globalDraft) => {
    if (isReadOnly) return;
    setGlobalDraft(updater);
    setIsGlobalDirty(true);
  };

  const updateFirmCapField = (field: keyof FirmCapDraft, value: string) => {
    if (isReadOnly) return;
    setFirmCapDraft((prev) => ({ ...prev, [field]: value }));
    setFirmCapDirty(true);
  };

  const requestToggleGlobalMaster = (nextEnabled: boolean) => {
    if (isReadOnly) return;
    setPendingAction({
      actionKey: "battles.global_update",
      title: nextEnabled ? "Resume Bynix Battles Globally" : "Pause Bynix Battles Globally",
      consequence: nextEnabled
        ? "Restores live access to enabled Battles sub-modules and Cross-Challenge PvP duels across all provisioned prop firms."
        : "Immediately suspends all tournaments, PvP arena rooms, duels, and trader battle entry points fleet-wide.",
      blastRadius: [
        `${metrics.provisionedFirms} provisioned prop firm${metrics.provisionedFirms === 1 ? "" : "s"} affected immediately`,
        `${tournaments.length} tournaments, ${arenaRooms.length} arena rooms, and ${arenaState.matches.length} PvP duels impacted`,
        "Synced across Battles Suite, Battle Arena, and Config Ecosystem stores",
      ],
      confirmPhrase: nextEnabled ? undefined : "PAUSE",
      approvalPayload: { patch: { paused: !nextEnabled } },
      beforeState: {
        globalBattlesEnabled: globalPolicy.globalBattlesEnabled,
        globalKillSwitch: arenaState.globalPolicy.globalKillSwitch,
        paused: battleCaps.paused,
      },
      afterState: {
        globalBattlesEnabled: nextEnabled,
        globalKillSwitch: !nextEnabled,
        paused: !nextEnabled,
      },
      execute: (reason) => {
        updatePlatformBattlesGlobalPolicy({ globalBattlesEnabled: nextEnabled });
        updatePlatformArenaGlobalPolicy({ globalKillSwitch: !nextEnabled });
        saveBattleGlobalCaps({ paused: !nextEnabled }, actor, reason);
        recordAudit({
          actor,
          action: nextEnabled ? "battles.global_resumed" : "battles.global_paused",
          target: "platform:bynix-battles",
          severity: nextEnabled ? "info" : "warning",
          detail: `${nextEnabled ? "Resumed" : "Paused"} Bynix Battles globally.${reason ? ` Reason: ${reason}` : ""}`,
        });
        toast({
          title: nextEnabled ? "Bynix Battles active globally" : "Bynix Battles paused globally",
          description: nextEnabled
            ? "Provisioned prop firms and traders have live access to enabled sub-modules."
            : "All tournaments, arena rooms, duels, and trader entry points are suspended.",
        });
      },
    });
  };

  const handleToggleFirmModule = (cfg: TenantBattlesSuiteConfig, nextProvisioned: boolean) => {
    if (isReadOnly) return;
    updatePlatformTenantBattlesProvisioning(cfg.tenantId, cfg.tenantName, {
      moduleProvisioned: nextProvisioned,
      provisionedSubModules: nextProvisioned
        ? ALL_BATTLE_SUB_MODULE_IDS.some((id) => cfg.provisionedSubModules[id])
          ? cfg.provisionedSubModules
          : applyBattlesPreset("starter")
        : cfg.provisionedSubModules,
    });
    updatePlatformTenantArenaConfig(
      cfg.tenantId,
      { platformProvisioned: nextProvisioned, platformLocked: !nextProvisioned },
      cfg.tenantName,
    );
    recordAudit({
      actor,
      action: nextProvisioned ? "battles.tenant_module_enabled" : "battles.tenant_module_revoked",
      target: cfg.tenantId,
      tenantId: cfg.tenantId,
      severity: nextProvisioned ? "info" : "warning",
      detail: `${nextProvisioned ? "Provisioned" : "Revoked"} Bynix Battles module for ${cfg.tenantName}.`,
    });
    toast({
      title: nextProvisioned ? `${cfg.tenantName} provisioned` : `${cfg.tenantName} revoked`,
      description: nextProvisioned
        ? "Prop Firm Admin can now configure and enable provisioned sub-modules for traders."
        : "All Battles sub-modules immediately hidden from this firm's Trader Portal.",
    });
  };

  const handleToggleFirmSubModule = (
    cfg: TenantBattlesSuiteConfig,
    subModuleId: BattleSubModuleId,
    nextVal: boolean,
  ) => {
    if (isReadOnly) return;
    updatePlatformTenantBattlesProvisioning(cfg.tenantId, cfg.tenantName, {
      moduleProvisioned: nextVal ? true : cfg.moduleProvisioned,
      provisionedSubModules: {
        ...cfg.provisionedSubModules,
        [subModuleId]: nextVal,
      },
    });
    recordAudit({
      actor,
      action: "battles.tenant_submodule_updated",
      target: `${cfg.tenantId}:${subModuleId}`,
      tenantId: cfg.tenantId,
      severity: "info",
      detail: `${nextVal ? "Enabled" : "Revoked"} sub-module ${SUB_MODULE_LABELS[subModuleId]} for ${cfg.tenantName}.`,
    });
    toast({
      title: `${SUB_MODULE_LABELS[subModuleId]} ${nextVal ? "provisioned" : "locked"}`,
      description: `${cfg.tenantName} ${nextVal ? "can now activate this sub-module for traders." : "no longer has access to this sub-module."}`,
    });
  };

  const handleApplyPreset = (
    cfg: TenantBattlesSuiteConfig,
    preset: "starter" | "growth" | "full_suite",
  ) => {
    if (isReadOnly) return;
    const presetMap = applyBattlesPreset(preset);
    const capDefaults =
      preset === "full_suite"
        ? { maxEntryFeeCapUsd: 500, maxCustomCapacityCap: 500 }
        : preset === "growth"
          ? { maxEntryFeeCapUsd: 200, maxCustomCapacityCap: 250 }
          : { maxEntryFeeCapUsd: 50, maxCustomCapacityCap: 100 };

    updatePlatformTenantBattlesProvisioning(cfg.tenantId, cfg.tenantName, {
      moduleProvisioned: true,
      provisionedSubModules: presetMap,
      ...capDefaults,
    });
    updatePlatformTenantArenaConfig(
      cfg.tenantId,
      {
        platformProvisioned: true,
        platformLocked: false,
        maxEntryFeeUsdCap: capDefaults.maxEntryFeeCapUsd,
      },
      cfg.tenantName,
    );
    setFirmCapDraft((prev) => ({
      ...prev,
      maxEntryFeeCapUsd: String(capDefaults.maxEntryFeeCapUsd),
      maxCustomCapacityCap: String(capDefaults.maxCustomCapacityCap),
    }));
    setFirmCapDirty(false);
    recordAudit({
      actor,
      action: "battles.tenant_preset_applied",
      target: cfg.tenantId,
      tenantId: cfg.tenantId,
      severity: "info",
      detail: `Applied "${preset}" Bynix Battles bundle preset to ${cfg.tenantName}.`,
    });
    toast({
      title: `Applied ${preset.replace("_", " ")} bundle`,
      description: `Updated provisioned sub-modules and caps for ${cfg.tenantName}.`,
    });
  };

  const handleToggleCrossChallenge = (
    cfg: TenantBattleArenaConfig,
    nextVal: boolean,
  ) => {
    if (isReadOnly) return;
    updatePlatformTenantArenaConfig(
      cfg.tenantId,
      { allowCrossChallengeByPlatform: nextVal },
      cfg.tenantName,
    );
    setTenantFlagOverride(
      "battle-arena.cross-challenge",
      cfg.tenantId,
      nextVal,
      actor,
      `${nextVal ? "Unlocked" : "Locked"} Cross-Challenge Open Battles from Bynix Battles console`,
    );
    recordAudit({
      actor,
      action: nextVal ? "arena.cross_challenge_cleared" : "arena.cross_challenge_locked",
      target: cfg.tenantId,
      tenantId: cfg.tenantId,
      severity: nextVal ? "info" : "warning",
      detail: `${nextVal ? "Cleared" : "Locked"} Cross-Challenge PvP duels for ${cfg.tenantName} (synced to feature flag battle-arena.cross-challenge).`,
    });
    toast({
      title: `Cross-Challenge ${nextVal ? "cleared" : "locked"}`,
      description: `${cfg.tenantName} updated and synced with feature flag battle-arena.cross-challenge.`,
    });
  };

  const handleToggleStakeMode = (
    cfg: TenantBattleArenaConfig,
    mode: BattleStakeMode,
  ) => {
    if (isReadOnly) return;
    const exists = cfg.allowedStakeModes.includes(mode);
    const nextModes = exists
      ? cfg.allowedStakeModes.filter((m) => m !== mode)
      : [...cfg.allowedStakeModes, mode];
    if (nextModes.length === 0) {
      toast({
        title: "At least one stake mode required",
        description: "Keep at least one stake mode allowed for this tenant.",
        variant: "destructive",
      });
      return;
    }
    updatePlatformTenantArenaConfig(
      cfg.tenantId,
      { allowedStakeModes: nextModes },
      cfg.tenantName,
    );
    recordAudit({
      actor,
      action: "arena.stake_modes_updated",
      target: cfg.tenantId,
      tenantId: cfg.tenantId,
      severity: "info",
      detail: `Set allowed PvP stake modes for ${cfg.tenantName}: ${nextModes.join(", ")}.`,
    });
    toast({
      title: "Stake modes updated",
      description: `${cfg.tenantName}: ${nextModes.join(", ")}.`,
    });
  };

  const handleRequestSaveFirmCaps = (cfg: TenantBattlesSuiteConfig) => {
    if (isReadOnly || hasFirmCapErrors) return;
    const nextEntry = Math.round(Number(firmCapDraft.maxEntryFeeCapUsd));
    const rakePct = Number(firmCapDraft.maxRakeCapPct);
    const revSharePct = Number(firmCapDraft.platformRevSharePct);
    const nextCap = Math.round(Number(firmCapDraft.maxCustomCapacityCap));

    setPendingAction({
      actionKey: "battles.firm_cap",
      title: `Save Battle Arena ceilings — ${cfg.tenantName}`,
      consequence: `Applies updated entry fee, rake, rev-share, and seat capacity ceilings for ${cfg.tenantName} and syncs to Battle Arena & Config Ecosystem stores.`,
      blastRadius: [
        `Tenant: ${cfg.tenantName} (${cfg.tenantId})`,
        `Seat capacity cap: ${nextCap} seats`,
        `Entry fee ceiling: $${nextEntry}`,
      ],
      tenantId: cfg.tenantId,
      approvalPayload: { tenantId: cfg.tenantId, cap: nextCap },
      beforeState: {
        maxEntryFeeCapUsd: cfg.maxEntryFeeCapUsd,
        maxRakeCapPct: cfg.maxRakeCapPct,
        platformRevSharePct: cfg.platformRevSharePct,
        maxCustomCapacityCap: cfg.maxCustomCapacityCap,
      },
      afterState: {
        maxEntryFeeCapUsd: nextEntry,
        maxRakeCapPct: rakePct,
        platformRevSharePct: revSharePct,
        maxCustomCapacityCap: nextCap,
      },
      execute: (reason) => {
        updatePlatformTenantBattlesProvisioning(cfg.tenantId, cfg.tenantName, {
          maxEntryFeeCapUsd: nextEntry,
          maxRakeCapPct: rakePct,
          platformRevSharePct: revSharePct,
          maxCustomCapacityCap: nextCap,
        });
        updatePlatformTenantArenaConfig(
          cfg.tenantId,
          { maxEntryFeeUsdCap: nextEntry, platformRevSharePct: revSharePct },
          cfg.tenantName,
        );
        saveBattleFirmCap(cfg.tenantId, nextCap, actor, reason);
        setFirmCapDirty(false);
        toast({
          title: `Saved ceilings for ${cfg.tenantName}`,
          description: `Updated seat cap (${nextCap}), entry cap ($${nextEntry}), and rev-share (${revSharePct}%).`,
        });
      },
    });
  };

  const handleResetFirmCaps = (cfg: TenantBattlesSuiteConfig) => {
    setFirmCapDraft({
      maxEntryFeeCapUsd: String(cfg.maxEntryFeeCapUsd),
      maxRakeCapPct: String(cfg.maxRakeCapPct),
      platformRevSharePct: String(cfg.platformRevSharePct),
      maxCustomCapacityCap: String(cfg.maxCustomCapacityCap),
    });
    setFirmCapDirty(false);
    toast({ title: "Reverted draft ceilings", description: `Restored saved caps for ${cfg.tenantName}.` });
  };

  const handleConfirmDecision = () => {
    if (!decisionModal || isReadOnly) return;
    const { req, decision } = decisionModal;
    const note = decisionNote.trim();
    if (req.source === "suite") {
      decideBattlesSubModuleRequest(req.id, decision, actor, note || undefined);
    } else {
      decideArenaAccessRequest(req.id, decision, actor, note || undefined);
      if (decision === "approved" && req.raw.requestedCapability === "unlock_cross_challenge") {
        setTenantFlagOverride(
          "battle-arena.cross-challenge",
          req.tenantId,
          true,
          actor,
          `Approved access request ${req.id}`,
        );
      }
    }
    recordAudit({
      actor,
      action:
        decision === "approved" ? "battles.request_approved" : "battles.request_declined",
      target: `${req.tenantId}:${req.id}`,
      tenantId: req.tenantId,
      severity: decision === "approved" ? "info" : "warning",
      detail: `${decision === "approved" ? "Approved" : "Declined"} ${req.source} request ${req.id} (${req.capabilityLabel}) for ${req.tenantName}. ${note}`,
    });
    toast({
      title: decision === "approved" ? "Request approved & unlocked" : "Request declined",
      description: `${req.tenantName} — ${req.capabilityLabel}.`,
    });
    setDecisionModal(null);
    setDecisionNote("");
  };

  const handleRequestSaveGlobalPolicy = () => {
    if (isReadOnly || hasGlobalErrors) return;
    const nextEntry = Math.round(Number(globalDraft.defaultMaxEntryFeeUsd));
    const nextRake = Number(globalDraft.defaultMaxRakePct);
    const nextBalance = Math.round(Number(globalDraft.defaultStartingBalanceUsd));
    const nextEloBase = Math.round(Number(globalDraft.eloBaseline));
    const nextEloK = Math.round(Number(globalDraft.eloKFactor));
    const nextRevShare = Number(globalDraft.defaultPlatformRevSharePct);
    const nextConcurrent = Math.round(Number(globalDraft.globalMaxConcurrent));
    const nextCooldown = Math.round(Number(globalDraft.globalCooldownHours));
    const nextReturnW = Number(globalDraft.returnWeight);
    const nextDdPen = Number(globalDraft.drawdownPenalty);
    const nextWinBonus = Number(globalDraft.winRateBonus);
    const nextHedgePct = Math.round(Number(globalDraft.antiAbuse.hedgingCorrelationThresholdPct));
    const nextMinHold = Math.round(Number(globalDraft.antiAbuse.minHoldSeconds));
    const nextMinTrades = Math.round(Number(globalDraft.antiAbuse.minTradesRequired));

    const capPatch = {
      globalMaxConcurrent: nextConcurrent,
      globalEntryCapUsd: nextEntry,
      globalCooldownHours: nextCooldown,
    };

    setPendingAction({
      actionKey: "battles.global_update",
      title: "Save Global Bynix Battles Baselines",
      consequence:
        "Commits platform-wide competition economy, concurrency, cooldown, Cross-Challenge normalization weights, and anti-abuse enforcement floors across all prop firms.",
      blastRadius: [
        `Applies to ${metrics.provisionedFirms} provisioned prop firm${metrics.provisionedFirms === 1 ? "" : "s"}`,
        `Max entry $${nextEntry} · Concurrent ${nextConcurrent} · Cooldown ${nextCooldown}h`,
        `Min hold ${nextMinHold}s · Min trades ${nextMinTrades} · Hedge ${nextHedgePct}%`,
      ],
      approvalPayload: { patch: capPatch },
      beforeState: {
        defaultMaxEntryFeeUsd: globalPolicy.defaultMaxEntryFeeUsd,
        defaultMaxRakePct: globalPolicy.defaultMaxRakePct,
        globalMaxConcurrent: battleCaps.globalMaxConcurrent,
        globalCooldownHours: battleCaps.globalCooldownHours,
        allowCrossChallengeGlobally: arenaState.globalPolicy.allowCrossChallengeGlobally,
        minHoldSeconds: globalPolicy.defaultAntiAbuse.minHoldSeconds,
        minTradesRequired: globalPolicy.defaultAntiAbuse.minTradesRequired,
      },
      afterState: {
        defaultMaxEntryFeeUsd: nextEntry,
        defaultMaxRakePct: nextRake,
        globalMaxConcurrent: nextConcurrent,
        globalCooldownHours: nextCooldown,
        allowCrossChallengeGlobally: globalDraft.allowCrossChallengeGlobally,
        minHoldSeconds: nextMinHold,
        minTradesRequired: nextMinTrades,
      },
      execute: (reason) => {
        updatePlatformBattlesGlobalPolicy({
          defaultMaxEntryFeeUsd: nextEntry,
          defaultMaxRakePct: nextRake,
          defaultStartingBalanceUsd: nextBalance,
          eloBaseline: nextEloBase,
          eloKFactor: nextEloK,
          defaultPlatformRevSharePct: nextRevShare,
          defaultAntiAbuse: {
            crossAccountHedgingDetection: globalDraft.antiAbuse.crossAccountHedgingDetection,
            hedgingCorrelationThresholdPct: nextHedgePct,
            sybilOneEntryPerUserDeviceIp: globalDraft.antiAbuse.sybilOneEntryPerUserDeviceIp,
            latencyArbitrageTickScalpGuard: globalDraft.antiAbuse.latencyArbitrageTickScalpGuard,
            minHoldSeconds: nextMinHold,
            minimumActivityRequirement: globalDraft.antiAbuse.minimumActivityRequirement,
            minTradesRequired: nextMinTrades,
            mandatoryEndOfMatchAutoFlatten: globalDraft.antiAbuse.mandatoryEndOfMatchAutoFlatten,
          },
        });
        updatePlatformArenaGlobalPolicy({
          allowCrossChallengeGlobally: globalDraft.allowCrossChallengeGlobally,
          defaultMaxEntryFeeUsd: nextEntry,
          maxPlatformRakePct: nextRake,
          minTradesRequired: nextMinTrades,
          minHoldSeconds: nextMinHold,
          normalizationWeights: {
            returnWeight: nextReturnW,
            drawdownPenalty: nextDdPen,
            winRateBonus: nextWinBonus,
          },
        });
        saveBattleGlobalCaps(capPatch, actor, reason);
        setIsGlobalDirty(false);
        toast({
          title: "Global Battles guardrails saved",
          description: "Synced across Battles Suite, PvP Duel Arena, and Config Ecosystem stores.",
        });
      },
    });
  };

  const handleDiscardGlobalPolicy = () => {
    setIsGlobalDirty(false);
    setGlobalDraft({
      defaultMaxEntryFeeUsd: String(globalPolicy.defaultMaxEntryFeeUsd),
      defaultMaxRakePct: String(globalPolicy.defaultMaxRakePct),
      defaultStartingBalanceUsd: String(globalPolicy.defaultStartingBalanceUsd),
      eloBaseline: String(globalPolicy.eloBaseline),
      eloKFactor: String(globalPolicy.eloKFactor),
      defaultPlatformRevSharePct: String(globalPolicy.defaultPlatformRevSharePct),
      globalMaxConcurrent: String(battleCaps.globalMaxConcurrent),
      globalCooldownHours: String(battleCaps.globalCooldownHours),
      allowCrossChallengeGlobally: arenaState.globalPolicy.allowCrossChallengeGlobally,
      returnWeight: String(arenaState.globalPolicy.normalizationWeights.returnWeight),
      drawdownPenalty: String(arenaState.globalPolicy.normalizationWeights.drawdownPenalty),
      winRateBonus: String(arenaState.globalPolicy.normalizationWeights.winRateBonus),
      antiAbuse: {
        ...globalPolicy.defaultAntiAbuse,
        hedgingCorrelationThresholdPct: String(
          globalPolicy.defaultAntiAbuse.hedgingCorrelationThresholdPct,
        ),
        minHoldSeconds: String(globalPolicy.defaultAntiAbuse.minHoldSeconds),
        minTradesRequired: String(globalPolicy.defaultAntiAbuse.minTradesRequired),
      },
    });
    toast({ title: "Discarded unsaved edits" });
  };

  const handleResolveFlag = (flagId: string, resolution: "cleared" | "disqualified") => {
    if (isReadOnly) return;
    resolveIntegrityFlag(flagId, resolution);
    recordAudit({
      actor,
      action: resolution === "cleared" ? "battles.flag_cleared" : "battles.account_disqualified",
      target: flagId,
      severity: resolution === "cleared" ? "info" : "warning",
      detail: `Integrity Desk marked flag ${flagId} as ${resolution}.`,
    });
    toast({
      title: resolution === "cleared" ? "Integrity flag cleared" : "Account disqualified",
      description: `Updated status for flag ${flagId}.`,
    });
  };

  const handleSettleMatch = (matchId: string, note: string) => {
    if (isReadOnly) return;
    const settled = settleBattleMatch(matchId, undefined, note || undefined);
    if (!settled) return;
    recordAudit({
      actor,
      action: "arena.match_force_settled",
      target: matchId,
      tenantId: settled.tenantId,
      severity: "warning",
      detail: `Force settled duel ${matchId}. ${note || ""}`.trim(),
    });
    toast({ title: `Match ${matchId} settled`, description: settled.resolutionNote });
  };

  const handleFlagMatch = (matchId: string, reason: string) => {
    if (isReadOnly) return;
    const flagged = flagBattleForReview(matchId, reason);
    if (!flagged) return;
    recordAudit({
      actor,
      action: "arena.match_flagged",
      target: matchId,
      tenantId: flagged.tenantId,
      severity: "warning",
      detail: `Frozen escrow & flagged duel ${matchId}: ${reason}`,
    });
    toast({ title: `Match ${matchId} flagged`, description: "Escrow frozen pending dispute review." });
  };

  const handleResolveDispute = (
    matchId: string,
    action: "void_refund" | "clear_resume" | "award_challenger" | "award_opponent",
    note: string,
  ) => {
    if (isReadOnly) return;
    const updated = resolveBattleDispute(matchId, action, note);
    if (!updated) return;
    recordAudit({
      actor,
      action: `arena.dispute_${action}`,
      target: matchId,
      tenantId: updated.tenantId,
      severity: action === "void_refund" ? "warning" : "info",
      detail: `Resolved dispute on ${matchId} (${action}): ${note}`,
    });
    toast({
      title: `Dispute resolved — ${matchId}`,
      description: updated.resolutionNote ?? `Action applied: ${action}.`,
    });
  };

  const handleAdvanceWithdrawal = (txId: string, status: "approved" | "paid") => {
    if (isReadOnly) return;
    advanceWithdrawalStatus(txId, status);
    recordAudit({
      actor,
      action: `battles.withdrawal_${status}`,
      target: txId,
      severity: "info",
      detail: `Updated Battle Wallet withdrawal ${txId} to ${status}.`,
    });
    toast({
      title: `Withdrawal ${status}`,
      description: `Transaction ${txId} updated to ${status}.`,
    });
  };

  const handleToggleWalletKyc = (verified: boolean) => {
    if (isReadOnly) return;
    setBattleWalletKycVerified(verified);
    recordAudit({
      actor,
      action: "battles.wallet_kyc_updated",
      target: "battle-wallet",
      severity: "info",
      detail: `Set Battle Wallet KYC verification status to ${verified ? "verified" : "unverified"}.`,
    });
    toast({
      title: verified ? "Battle Wallet KYC verified" : "Battle Wallet KYC revoked",
    });
  };

  const handleExportCsv = () => {
    exportToCsv(
      tenantRows,
      [
        { key: "tenantId", header: "Tenant ID", value: (r) => r.tenant.id },
        { key: "tenantName", header: "Prop Firm", value: (r) => r.tenant.name },
        { key: "provisioned", header: "Provisioned", value: (r) => (r.config.moduleProvisioned ? "Yes" : "No") },
        { key: "crossChallenge", header: "Cross-Challenge", value: (r) => (r.arenaConfig.allowCrossChallengeByPlatform ? "Yes" : "No") },
        { key: "firmEnabled", header: "Firm Live", value: (r) => (r.config.firmEnabledForTraders ? "Yes" : "No") },
        { key: "subModulesProvisioned", header: "Sub-Modules Provisioned", value: (r) => r.provisionedCount },
        { key: "subModulesLive", header: "Sub-Modules Live", value: (r) => r.firmLiveCount },
        { key: "maxEntryFeeCapUsd", header: "Max Entry Cap ($)", value: (r) => r.config.maxEntryFeeCapUsd },
        { key: "maxRakeCapPct", header: "Max Rake Cap (%)", value: (r) => r.config.maxRakeCapPct },
        { key: "platformRevSharePct", header: "Platform Rev Share (%)", value: (r) => r.config.platformRevSharePct },
        { key: "maxCustomCapacityCap", header: "Seat Capacity Cap", value: (r) => r.config.maxCustomCapacityCap },
      ],
      "battle-arena-governance.csv",
    );
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      globalPolicy,
      arenaGlobalPolicy: arenaState.globalPolicy,
      battleCaps,
      tenants: tenantRows.map((r) => ({
        tenantId: r.tenant.id,
        tenantName: r.tenant.name,
        suiteConfig: r.config,
        arenaConfig: r.arenaConfig,
      })),
      summary: metrics,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "battle-arena-governance.json";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast({ title: "JSON snapshot exported", description: "battle-arena-governance.json downloaded." });
  };

  return (
    <Page>
      {/* Editorial Command Header */}
      <div className="mb-4 rounded-xl border border-border bg-card px-5 py-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
                <Swords className="h-4 w-4" />
              </div>
              <h1 className="text-lg font-semibold tracking-tight text-foreground">
                Bynix Battles Governance
              </h1>
              <StatusBadge tone={globalPolicy.globalBattlesEnabled ? "success" : "danger"}>
                {globalPolicy.globalBattlesEnabled ? "Engine Live" : "Engine Paused"}
              </StatusBadge>
              <Badge variant="outline" className="font-mono text-[10px] uppercase">
                {metrics.provisionedFirms}/{tenantRows.length} Firms Provisioned
              </Badge>
              <Badge
                variant={arenaState.globalPolicy.allowCrossChallengeGlobally ? "secondary" : "outline"}
                className="font-mono text-[10px] uppercase"
              >
                Cross-Challenge {arenaState.globalPolicy.allowCrossChallengeGlobally ? "On" : "Off"}
              </Badge>
            </div>
            <p className="max-w-3xl text-xs text-muted-foreground">
              Modular provisioning control plane across the 7-sub-module Bynix Battles Suite and the Cross-Challenge PvP Duel &amp; Escrow Engine. Manage per-firm entitlements, caps, access approvals, global anti-abuse floors, and live integrity disputes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/25 px-3 py-1.5">
              <span className="text-xs font-medium text-foreground">Global Engine</span>
              <Switch
                checked={globalPolicy.globalBattlesEnabled}
                onCheckedChange={requestToggleGlobalMaster}
                disabled={isReadOnly}
                aria-label="Global Bynix Battles engine switch"
              />
            </div>
            <Button
              size="sm"
              disabled={isReadOnly || provisionedFirmOptions.length === 0}
              onClick={() => setLaunchDrawerOpen(true)}
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Launch Tournament
            </Button>
            <Button variant="outline" size="sm" onClick={handleExportJson}>
              <FileJson className="mr-1.5 h-3.5 w-3.5" /> Export JSON
            </Button>
            <Button variant="outline" size="sm" onClick={handleExportCsv}>
              <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="gap-1.5"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </div>

        {/* Cross-Console Quick Links */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-3">
          <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Connected Controls:
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs"
            onClick={() => navigate("module-settings", { module: "battle-arena" })}
          >
            <Sliders className="h-3 w-3" /> Module Settings
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs"
            onClick={() => navigate("feature-flags")}
          >
            <Flag className="h-3 w-3" /> Feature Flags
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs"
            onClick={() => navigate("abuse-signals")}
          >
            <ShieldAlert className="h-3 w-3" /> Abuse Signals
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs"
            onClick={() => navigate("fraud-consortium")}
          >
            <AlertTriangle className="h-3 w-3" /> Fraud Consortium
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs"
            onClick={() => navigate("approval-center")}
          >
            <ShieldCheck className="h-3 w-3" /> Approval Center
          </Button>
        </div>
      </div>

      {isReadOnly && (
        <div className="mb-4">
          <DrawerReadOnlyNotice />
        </div>
      )}

      <PageContent className="space-y-5">
        {/* 5-Card Interactive KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {[
            {
              label: "Firms Provisioned",
              value: `${metrics.provisionedFirms} / ${tenantRows.length}`,
              hint: `${metrics.totalSubSeats} sub-module seats active`,
              icon: Building2,
              targetTab: "matrix",
              accent: "text-foreground",
            },
            {
              label: "Pending Requests",
              value: String(metrics.pendingReqs),
              hint: `${requests.filter((r) => r.status === "pending").length} suite · ${arenaState.accessRequests.filter((r) => r.status === "pending").length} duel`,
              icon: CheckCircle2,
              targetTab: "requests",
              accent: metrics.pendingReqs > 0 ? "text-amber-600 dark:text-amber-400" : "text-foreground",
            },
            {
              label: "Live Competitions",
              value: String(metrics.liveCompetitions),
              hint: `${metrics.liveTournaments} cup · ${metrics.liveRooms} room · ${metrics.liveMatches} duel`,
              icon: Trophy,
              targetTab: "oversight",
              accent: "text-emerald-600 dark:text-emerald-400",
            },
            {
              label: "Prize Pool & Escrow",
              value: formatUsd(metrics.totalPoolAndEscrow),
              hint: `${formatUsd(metrics.livePrizePoolUsd)} live · ${formatUsd(escrowTotals.held + wallet.escrowedUsd)} held`,
              icon: Wallet,
              targetTab: "oversight",
              accent: "text-primary",
            },
            {
              label: "Integrity & Disputes",
              value: String(metrics.integrityAndDisputes),
              hint: `${metrics.openFlags} open flags · ${metrics.flaggedMatches} frozen duels`,
              icon: ShieldAlert,
              targetTab: "oversight",
              accent: metrics.integrityAndDisputes > 0 ? "text-destructive" : "text-foreground",
            },
          ].map((kpi) => {
            const Icon = kpi.icon;
            return (
              <button
                key={kpi.label}
                type="button"
                onClick={() => {
                  setActiveTab(kpi.targetTab);
                  if (kpi.label === "Integrity & Disputes") {
                    setOversightSection("integrity");
                  } else if (kpi.label === "Prize Pool & Escrow") {
                    setOversightSection("duels_escrow");
                  } else if (kpi.label === "Live Competitions") {
                    setOversightSection("competitions");
                  }
                }}
                className="group rounded-xl border border-border bg-card p-3.5 text-left transition-colors hover:border-primary/40 hover:bg-muted/20"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-muted-foreground">
                    {kpi.label}
                  </span>
                  <Icon className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary" />
                </div>
                <div className={cn("mt-1.5 font-mono text-xl font-bold tabular-nums", kpi.accent)}>
                  {kpi.value}
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">{kpi.hint}</div>
              </button>
            );
          })}
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-muted/40 p-1">
            <TabsTrigger value="matrix" className="gap-1.5 text-xs">
              <Layers className="h-3.5 w-3.5" /> Prop Firm Matrix
            </TabsTrigger>
            <TabsTrigger value="requests" className="gap-1.5 text-xs">
              <CheckCircle2 className="h-3.5 w-3.5" /> Access Requests
              {metrics.pendingReqs > 0 && (
                <Badge variant="secondary" className="ml-1 h-4 px-1.5 font-mono text-[10px]">
                  {metrics.pendingReqs}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="global" className="gap-1.5 text-xs">
              <Sliders className="h-3.5 w-3.5" /> Global &amp; Anti-Abuse
              {isGlobalDirty && (
                <span className="ml-1 h-1.5 w-1.5 rounded-full bg-amber-500" />
              )}
            </TabsTrigger>
            <TabsTrigger value="oversight" className="gap-1.5 text-xs">
              <ShieldAlert className="h-3.5 w-3.5" /> Fleet Oversight &amp; Escrow
              {metrics.integrityAndDisputes > 0 && (
                <Badge variant="destructive" className="ml-1 h-4 px-1.5 font-mono text-[10px]">
                  {metrics.integrityAndDisputes}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="audit" className="gap-1.5 text-xs">
              <History className="h-3.5 w-3.5" /> Audit History
            </TabsTrigger>
          </TabsList>

          {/* ================================================================ */}
          {/* TAB 1: PROP FIRM PROVISIONING MATRIX                             */}
          {/* ================================================================ */}
          <TabsContent value="matrix" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant={matrixViewMode === "configurator" ? "default" : "outline"}
                  onClick={() => setMatrixViewMode("configurator")}
                  className="h-8 gap-1.5 text-xs"
                >
                  <LayoutGrid className="h-3.5 w-3.5" /> Firm Configurator
                </Button>
                <Button
                  size="sm"
                  variant={matrixViewMode === "table" ? "default" : "outline"}
                  onClick={() => setMatrixViewMode("table")}
                  className="h-8 gap-1.5 text-xs"
                >
                  <Table2 className="h-3.5 w-3.5" /> Fleet Matrix Table
                </Button>
              </div>
              <div className="text-xs text-muted-foreground">
                Showing {filteredFirmRows.length} of {tenantRows.length} prop firm tenants
              </div>
            </div>

            {matrixViewMode === "table" ? (
              <Card>
                <CardHeader className="border-b border-border pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold text-foreground">
                        Cross-Firm 7-Sub-Module Entitlement Matrix
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        Click any row to open that firm inside the Configurator.
                      </p>
                    </div>
                    <div className="relative w-56">
                      <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        value={firmSearch}
                        onChange={(e) => setFirmSearch(e.target.value)}
                        placeholder="Filter firms..."
                        className="h-8 pl-8 text-xs"
                      />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-[11px]">Prop Firm</TableHead>
                          <TableHead className="text-center text-[11px]">Module</TableHead>
                          {BATTLE_SUB_MODULE_CATALOG.map((sm) => (
                            <TableHead key={sm.id} className="text-center text-[10px]">
                              {sm.shortName}
                            </TableHead>
                          ))}
                          <TableHead className="text-center text-[10px]">Cross-Chal</TableHead>
                          <TableHead className="text-right text-[11px]">Entry Cap</TableHead>
                          <TableHead className="text-right text-[11px]">Rake Cap</TableHead>
                          <TableHead className="text-right text-[11px]">Seats</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredFirmRows.map((row) => (
                          <TableRow
                            key={row.tenant.id}
                            className="cursor-pointer hover:bg-muted/30"
                            onClick={() => {
                              setSelectedTenantId(row.tenant.id);
                              setMatrixViewMode("configurator");
                            }}
                          >
                            <TableCell>
                              <div className="text-xs font-semibold text-foreground">{row.tenant.name}</div>
                              <div className="font-mono text-[10px] text-muted-foreground">{row.tenant.id}</div>
                            </TableCell>
                            <TableCell className="text-center">
                              <StatusBadge tone={row.config.moduleProvisioned ? "success" : "muted"}>
                                {row.config.moduleProvisioned ? "On" : "Locked"}
                              </StatusBadge>
                            </TableCell>
                            {BATTLE_SUB_MODULE_CATALOG.map((sm) => {
                              const on = row.config.moduleProvisioned && row.config.provisionedSubModules[sm.id];
                              return (
                                <TableCell key={sm.id} className="text-center">
                                  {on ? (
                                    <CheckCircle2 className="mx-auto h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                  ) : (
                                    <Lock className="mx-auto h-3.5 w-3.5 text-muted-foreground/50" />
                                  )}
                                </TableCell>
                              );
                            })}
                            <TableCell className="text-center">
                              <Badge
                                variant={row.arenaConfig.allowCrossChallengeByPlatform ? "default" : "outline"}
                                className="text-[10px]"
                              >
                                {row.arenaConfig.allowCrossChallengeByPlatform ? "Yes" : "No"}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs tabular-nums">
                              ${row.config.maxEntryFeeCapUsd}
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs tabular-nums">
                              {row.config.maxRakeCapPct}%
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs tabular-nums">
                              {row.config.maxCustomCapacityCap}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                {/* Left Firm Selector */}
                <Card className="lg:col-span-4">
                  <CardHeader className="space-y-2.5 border-b border-border pb-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-foreground">Prop Firm Tenants</h2>
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {filteredFirmRows.length}
                      </Badge>
                    </div>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        value={firmSearch}
                        onChange={(e) => setFirmSearch(e.target.value)}
                        placeholder="Search prop firms..."
                        className="h-8 pl-8 text-xs"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(["all", "provisioned", "locked"] as const).map((filter) => (
                        <Button
                          key={filter}
                          size="sm"
                          variant={firmFilter === filter ? "default" : "outline"}
                          className="h-6 flex-1 px-2 text-[11px] capitalize"
                          onClick={() => setFirmFilter(filter)}
                        >
                          {filter}
                        </Button>
                      ))}
                    </div>
                  </CardHeader>
                  <CardContent className="divide-y divide-border p-0">
                    {filteredFirmRows.length === 0 ? (
                      <div className="px-4 py-8 text-center text-xs text-muted-foreground">
                        No prop firms match your search/filter.
                      </div>
                    ) : (
                      filteredFirmRows.map(({ tenant, config, arenaConfig, provisionedCount, firmLiveCount }) => {
                        const isSelected = activeRow?.tenant.id === tenant.id;
                        return (
                          <button
                            key={tenant.id}
                            type="button"
                            onClick={() => setSelectedTenantId(tenant.id)}
                            className={cn(
                              "flex w-full items-start justify-between gap-3 px-4 py-3 text-left transition-colors",
                              isSelected ? "bg-primary/5" : "hover:bg-muted/30",
                            )}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="truncate text-sm font-semibold text-foreground">
                                  {tenant.name}
                                </span>
                                {isSelected && (
                                  <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                                )}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                <span className="font-mono">{tenant.plan}</span>
                                <span>·</span>
                                <span className="font-mono tabular-nums">{provisionedCount}/7 prov</span>
                                {arenaConfig.allowCrossChallengeByPlatform && (
                                  <Badge variant="outline" className="h-4 px-1 text-[9px]">
                                    Cross-Chal
                                  </Badge>
                                )}
                              </div>
                            </div>
                            <div className="flex flex-col items-end gap-1">
                              <StatusBadge tone={config.moduleProvisioned ? "success" : "muted"}>
                                {config.moduleProvisioned ? "Provisioned" : "Locked"}
                              </StatusBadge>
                              <span className="font-mono text-[10px] text-muted-foreground">
                                {firmLiveCount}/7 firm live
                              </span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </CardContent>
                </Card>

                {/* Right Configurator Detail */}
                {activeRow && (
                  <div className="space-y-4 lg:col-span-8">
                    <Card>
                      <CardHeader className="border-b border-border pb-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="text-base font-semibold text-foreground">
                                {activeRow.tenant.name}
                              </h2>
                              <StatusBadge tone={activeRow.config.moduleProvisioned ? "success" : "muted"}>
                                {activeRow.config.moduleProvisioned ? "Provisioned" : "Module Locked"}
                              </StatusBadge>
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-6 gap-1 px-1.5 text-[11px]"
                                onClick={() => navigate("tenant-detail", { id: activeRow.tenant.id })}
                              >
                                <ExternalLink className="h-3 w-3" /> Open Tenant
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-6 gap-1 px-1.5 text-[11px]"
                                onClick={() =>
                                  navigate("module-settings", {
                                    module: "battle-arena",
                                    tenant: activeRow.tenant.id,
                                  })
                                }
                              >
                                <Sliders className="h-3 w-3" /> Module Settings
                              </Button>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/25 px-3 py-1.5">
                            <span className="text-xs font-medium">Master Access</span>
                            <Switch
                              checked={activeRow.config.moduleProvisioned}
                              onCheckedChange={(v) => handleToggleFirmModule(activeRow.config, v)}
                              disabled={isReadOnly}
                              aria-label={`Provision Bynix Battles for ${activeRow.tenant.name}`}
                            />
                          </div>
                        </div>

                        {/* Effective Policy Status Banner */}
                        {activeEffectiveSuite && activeEffectiveArena && (
                          <div
                            className={cn(
                              "mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs",
                              activeEffectiveSuite.moduleEnabled
                                ? "border-emerald-500/30 bg-emerald-500/5"
                                : "border-amber-500/30 bg-amber-500/5",
                            )}
                          >
                            <div className="flex items-center gap-2">
                              {activeEffectiveSuite.moduleEnabled ? (
                                <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                              )}
                              <span>
                                <strong className="text-foreground">Effective Trader Status: </strong>
                                {activeEffectiveSuite.moduleEnabled
                                  ? `Live (${activeRow.firmLiveCount}/7 sub-modules open · PvP Arena ${activeEffectiveArena.arenaAvailable ? "Active" : "Paused"})`
                                  : activeEffectiveSuite.disabledReason ?? "Disabled"}
                              </span>
                            </div>
                            <span className="font-mono text-[11px] text-muted-foreground">
                              Effective max entry: ${activeEffectiveSuite.maxEntryFeeUsd} · rake: {activeEffectiveSuite.rakePct}%
                            </span>
                          </div>
                        )}

                        {/* Bundle Presets */}
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                            Quick Bundle:
                          </span>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            disabled={isReadOnly}
                            onClick={() => handleApplyPreset(activeRow.config, "starter")}
                          >
                            Starter (2/7)
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            disabled={isReadOnly}
                            onClick={() => handleApplyPreset(activeRow.config, "growth")}
                          >
                            Growth (5/7)
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            disabled={isReadOnly}
                            onClick={() => handleApplyPreset(activeRow.config, "full_suite")}
                          >
                            Full Suite (7/7)
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 text-xs text-destructive hover:text-destructive"
                            disabled={isReadOnly || !activeRow.config.moduleProvisioned}
                            onClick={() => handleToggleFirmModule(activeRow.config, false)}
                          >
                            Disable All
                          </Button>
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-5 pt-4">
                        {/* 7 Sub-Modules */}
                        <div>
                          <div className="mb-2.5 flex items-center justify-between">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                              7 Granular Sub-Modules
                            </h3>
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {activeRow.provisionedCount}/7 provisioned
                            </span>
                          </div>
                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            {BATTLE_SUB_MODULE_CATALOG.map((sm) => {
                              const isProv =
                                activeRow.config.moduleProvisioned &&
                                activeRow.config.provisionedSubModules[sm.id];
                              const isFirmLive = isProv && activeRow.config.firmEnabledSubModules[sm.id];
                              return (
                                <div
                                  key={sm.id}
                                  className={cn(
                                    "flex items-start justify-between gap-3 rounded-lg border p-3 transition-colors",
                                    isProv ? "border-primary/25 bg-primary/[0.03]" : "border-border bg-muted/15",
                                  )}
                                >
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-xs font-semibold text-foreground">{sm.name}</span>
                                    </div>
                                    <p className="text-[11px] leading-snug text-muted-foreground">
                                      {sm.description}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                      <Badge variant="outline" className="text-[9px] uppercase">
                                        {sm.category}
                                      </Badge>
                                      {isProv ? (
                                        <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                                          {isFirmLive ? "Firm Live" : "Provisioned (Firm Off)"}
                                        </span>
                                      ) : (
                                        <span className="text-[10px] text-muted-foreground">Locked</span>
                                      )}
                                    </div>
                                  </div>
                                  <Switch
                                    checked={isProv}
                                    onCheckedChange={(v) =>
                                      handleToggleFirmSubModule(activeRow.config, sm.id, v)
                                    }
                                    disabled={isReadOnly}
                                    aria-label={`Toggle ${sm.name} for ${activeRow.tenant.name}`}
                                  />
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Cross-Challenge PvP Duel Clearance */}
                        <div className="rounded-lg border border-border bg-muted/15 p-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-foreground">
                                <Swords className="h-3.5 w-3.5 text-primary" /> Cross-Challenge PvP Duel Clearance
                              </h3>
                              <p className="mt-0.5 text-[11px] text-muted-foreground">
                                Controls whether traders across different challenge tiers can duel each other using normalized scores. Syncs to feature flag <code className="font-mono text-[10px]">battle-arena.cross-challenge</code>.
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-medium">
                                {activeRow.arenaConfig.allowCrossChallengeByPlatform ? "Cleared" : "Locked"}
                              </span>
                              <Switch
                                checked={activeRow.arenaConfig.allowCrossChallengeByPlatform}
                                onCheckedChange={(v) => handleToggleCrossChallenge(activeRow.arenaConfig, v)}
                                disabled={isReadOnly || !activeRow.config.moduleProvisioned}
                                aria-label={`Cross-Challenge clearance for ${activeRow.tenant.name}`}
                              />
                            </div>
                          </div>
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-medium text-muted-foreground">
                              Allowed Stake Modes:
                            </span>
                            {STAKE_MODE_OPTIONS.map((opt) => {
                              const enabled = activeRow.arenaConfig.allowedStakeModes.includes(opt.id);
                              return (
                                <Button
                                  key={opt.id}
                                  size="sm"
                                  variant={enabled ? "default" : "outline"}
                                  className="h-6 px-2.5 text-[11px]"
                                  disabled={isReadOnly}
                                  onClick={() => handleToggleStakeMode(activeRow.arenaConfig, opt.id)}
                                >
                                  {opt.label}
                                </Button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Per-Firm Commercial & Risk Ceilings */}
                        <div className="space-y-3 rounded-lg border border-border p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
                                Per-Firm Commercial &amp; Risk Ceilings
                              </h3>
                              <p className="text-[11px] text-muted-foreground">
                                Changes require justification and sync to Battle Arena &amp; Config Ecosystem stores.
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              {firmCapDirty && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 text-xs"
                                  onClick={() => handleResetFirmCaps(activeRow.config)}
                                >
                                  Discard
                                </Button>
                              )}
                              <Button
                                size="sm"
                                className="h-7 text-xs"
                                disabled={isReadOnly || !firmCapDirty || hasFirmCapErrors}
                                onClick={() => handleRequestSaveFirmCaps(activeRow.config)}
                              >
                                <Save className="mr-1.5 h-3 w-3" /> Save Ceilings
                              </Button>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            <div className="space-y-1">
                              <Label htmlFor="cap-entry-fee" className="text-[11px]">
                                Max Entry Cap ($)
                              </Label>
                              <Input
                                id="cap-entry-fee"
                                type="number"
                                value={firmCapDraft.maxEntryFeeCapUsd}
                                onChange={(e) => updateFirmCapField("maxEntryFeeCapUsd", e.target.value)}
                                disabled={isReadOnly}
                                className="h-8 font-mono text-xs"
                              />
                              {firmCapErrors.maxEntryFeeCapUsd && (
                                <p className="text-[10px] text-destructive">{firmCapErrors.maxEntryFeeCapUsd}</p>
                              )}
                            </div>

                            <div className="space-y-1">
                              <Label htmlFor="cap-rake" className="text-[11px]">
                                Max Rake Cap (%)
                              </Label>
                              <Input
                                id="cap-rake"
                                type="number"
                                value={firmCapDraft.maxRakeCapPct}
                                onChange={(e) => updateFirmCapField("maxRakeCapPct", e.target.value)}
                                disabled={isReadOnly}
                                className="h-8 font-mono text-xs"
                              />
                              {firmCapErrors.maxRakeCapPct && (
                                <p className="text-[10px] text-destructive">{firmCapErrors.maxRakeCapPct}</p>
                              )}
                            </div>

                            <div className="space-y-1">
                              <Label htmlFor="cap-revshare" className="text-[11px]">
                                Platform Rev Share (%)
                              </Label>
                              <Input
                                id="cap-revshare"
                                type="number"
                                value={firmCapDraft.platformRevSharePct}
                                onChange={(e) => updateFirmCapField("platformRevSharePct", e.target.value)}
                                disabled={isReadOnly}
                                className="h-8 font-mono text-xs"
                              />
                              {firmCapErrors.platformRevSharePct && (
                                <p className="text-[10px] text-destructive">{firmCapErrors.platformRevSharePct}</p>
                              )}
                            </div>

                            <div className="space-y-1">
                              <Label htmlFor="cap-seats" className="text-[11px]">
                                Max Capacity (Seats)
                              </Label>
                              <Input
                                id="cap-seats"
                                type="number"
                                value={firmCapDraft.maxCustomCapacityCap}
                                onChange={(e) => updateFirmCapField("maxCustomCapacityCap", e.target.value)}
                                disabled={isReadOnly}
                                className="h-8 font-mono text-xs"
                              />
                              {firmCapErrors.maxCustomCapacityCap && (
                                <p className="text-[10px] text-destructive">{firmCapErrors.maxCustomCapacityCap}</p>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Trader Portal 7-View Surface Preview */}
                        <div className="space-y-2 rounded-lg border border-border bg-muted/10 p-3.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Trader Portal 7-View Surface Preview ({activeRow.tenant.name})
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {BATTLE_SUB_MODULE_CATALOG.map((sm) => {
                              const live =
                                activeEffectiveSuite?.moduleEnabled &&
                                activeEffectiveSuite.subModules[sm.id];
                              return (
                                <Badge
                                  key={sm.id}
                                  variant={live ? "default" : "outline"}
                                  className={cn("text-[10px]", !live && "opacity-60")}
                                >
                                  {live ? "● " : "○ "}
                                  {sm.traderSurface}
                                </Badge>
                              );
                            })}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                )}
              </div>
            )}
          </TabsContent>

          {/* ================================================================ */}
          {/* TAB 2: UNIFIED FIRM ACCESS REQUESTS                              */}
          {/* ================================================================ */}
          <TabsContent value="requests" className="space-y-4">
            <Card>
              <CardHeader className="border-b border-border pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      Unified Prop Firm Access Requests ({unifiedRequests.length})
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Combined approval queue from Bynix Battles Suite and Cross-Challenge PvP Duel Arena.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative w-48">
                      <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        value={reqSearch}
                        onChange={(e) => setReqSearch(e.target.value)}
                        placeholder="Search requests..."
                        className="h-8 pl-8 text-xs"
                      />
                    </div>
                    <Select
                      value={reqSourceFilter}
                      onValueChange={(v) => setReqSourceFilter(v as "all" | "suite" | "arena")}
                    >
                      <SelectTrigger className="h-8 w-36 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Sources</SelectItem>
                        <SelectItem value="suite">Battles Suite</SelectItem>
                        <SelectItem value="arena">PvP Duel Arena</SelectItem>
                      </SelectContent>
                    </Select>
                    <Select
                      value={reqStatusFilter}
                      onValueChange={(v) =>
                        setReqStatusFilter(v as "all" | "pending" | "approved" | "declined")
                      }
                    >
                      <SelectTrigger className="h-8 w-32 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Status</SelectItem>
                        <SelectItem value="pending">Pending</SelectItem>
                        <SelectItem value="approved">Approved</SelectItem>
                        <SelectItem value="declined">Declined</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-5 pt-4">
                <div className="space-y-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Pending Review ({pendingRequests.length})
                  </div>
                  {pendingRequests.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
                      No pending access requests matching your filters.
                    </div>
                  ) : (
                    pendingRequests.map((req) => (
                      <div
                        key={req.key}
                        className="flex flex-wrap items-start justify-between gap-4 rounded-lg border border-amber-500/30 bg-amber-500/[0.03] p-4"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-foreground">{req.tenantName}</span>
                            <Badge variant="outline" className="text-[10px]">
                              {req.source === "suite" ? "Battles Suite" : "PvP Duel Arena"}
                            </Badge>
                            <StatusBadge tone="warning">pending</StatusBadge>
                            <span className="font-mono text-[10px] text-muted-foreground">{req.id}</span>
                          </div>
                          <div className="text-xs font-medium text-foreground">{req.capabilityLabel}</div>
                          <p className="text-xs text-muted-foreground">{req.justification}</p>
                          <div className="text-[11px] text-muted-foreground">
                            Requested by {req.requestedBy} · {formatDateTime(req.createdAt)}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isReadOnly}
                            onClick={() => {
                              setDecisionModal({ req, decision: "declined" });
                              setDecisionNote("");
                            }}
                          >
                            <XCircle className="mr-1.5 h-3.5 w-3.5" /> Decline
                          </Button>
                          <Button
                            size="sm"
                            disabled={isReadOnly}
                            onClick={() => {
                              setDecisionModal({ req, decision: "approved" });
                              setDecisionNote("");
                            }}
                          >
                            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Approve &amp; Unlock
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {historicalRequests.length > 0 && (
                  <div className="space-y-2.5 border-t border-border pt-4">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Decided History ({historicalRequests.length})
                    </div>
                    <div className="divide-y divide-border rounded-lg border border-border">
                      {historicalRequests.map((req) => (
                        <div key={req.key} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-foreground">{req.tenantName}</span>
                              <span className="text-muted-foreground">{req.capabilityLabel}</span>
                              <Badge variant="outline" className="text-[9px] uppercase">
                                {req.source}
                              </Badge>
                            </div>
                            {req.reviewNote && (
                              <div className="text-[11px] text-muted-foreground">Note: {req.reviewNote}</div>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <StatusBadge tone={req.status === "approved" ? "success" : "danger"}>
                              {req.status}
                            </StatusBadge>
                            <span className="text-[10px] text-muted-foreground">
                              {req.reviewedBy ?? "Admin"} · {req.reviewedAt ? formatDateTime(req.reviewedAt) : ""}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ================================================================ */}
          {/* TAB 3: GLOBAL GUARDRAILS, NORMALIZATION & ANTI-ABUSE             */}
          {/* ================================================================ */}
          <TabsContent value="global" className="space-y-4">
            <Card>
              <CardHeader className="border-b border-border pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      Global Competition, Economy &amp; Concurrency Baselines
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Synced across Bynix Battles Suite, PvP Duel Arena, and Config Ecosystem stores.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {isGlobalDirty && (
                      <Button variant="outline" size="sm" onClick={handleDiscardGlobalPolicy}>
                        Discard Changes
                      </Button>
                    )}
                    <Button
                      size="sm"
                      disabled={isReadOnly || !isGlobalDirty || hasGlobalErrors}
                      onClick={handleRequestSaveGlobalPolicy}
                    >
                      <Save className="mr-1.5 h-3.5 w-3.5" /> Save Global Baselines
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-4 pt-4 sm:grid-cols-4">
                {[
                  {
                    id: "g-entry",
                    key: "defaultMaxEntryFeeUsd" as const,
                    label: "Default Max Entry ($)",
                    hint: "$10–$10,000",
                  },
                  {
                    id: "g-rake",
                    key: "defaultMaxRakePct" as const,
                    label: "Default Max Rake (%)",
                    hint: "0%–25%",
                  },
                  {
                    id: "g-bal",
                    key: "defaultStartingBalanceUsd" as const,
                    label: "Starting Balance ($)",
                    hint: "$1,000–$1,000,000",
                  },
                  {
                    id: "g-rev",
                    key: "defaultPlatformRevSharePct" as const,
                    label: "Default Rev Share (%)",
                    hint: "0%–100%",
                  },
                  {
                    id: "g-elo-base",
                    key: "eloBaseline" as const,
                    label: "ELO Baseline",
                    hint: "800–2,000",
                  },
                  {
                    id: "g-elo-k",
                    key: "eloKFactor" as const,
                    label: "ELO K-Factor",
                    hint: "8–64",
                  },
                  {
                    id: "g-concurrent",
                    key: "globalMaxConcurrent" as const,
                    label: "Max Concurrent Battles",
                    hint: "10–10,000 fleet cap",
                  },
                  {
                    id: "g-cooldown",
                    key: "globalCooldownHours" as const,
                    label: "Rematch Cooldown (h)",
                    hint: "0–168 hours",
                  },
                ].map((field) => (
                  <div key={field.id} className="space-y-1">
                    <Label htmlFor={field.id} className="text-xs">
                      {field.label}
                    </Label>
                    <Input
                      id={field.id}
                      type="number"
                      value={globalDraft[field.key]}
                      onChange={(e) =>
                        updateGlobalDraft((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      disabled={isReadOnly}
                      className="h-8 font-mono text-xs"
                    />
                    {globalErrors[field.key] ? (
                      <p className="text-[10px] text-destructive">{globalErrors[field.key]}</p>
                    ) : (
                      <p className="text-[10px] text-muted-foreground">{field.hint}</p>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Cross-Challenge Normalization Formula */}
            <Card>
              <CardHeader className="border-b border-border pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      Cross-Challenge Duel Policy &amp; Normalization Formula
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Normalizes duel scoring when traders compete across different account sizes or challenge phases.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/25 px-3 py-1.5">
                    <span className="text-xs font-medium">Allow Cross-Challenge Globally</span>
                    <Switch
                      checked={globalDraft.allowCrossChallengeGlobally}
                      onCheckedChange={(v) =>
                        updateGlobalDraft((prev) => ({ ...prev, allowCrossChallengeGlobally: v }))
                      }
                      disabled={isReadOnly}
                      aria-label="Allow Cross-Challenge duels globally"
                    />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-4 pt-4 md:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="norm-return" className="text-xs">
                    Return Weight (×)
                  </Label>
                  <Input
                    id="norm-return"
                    type="number"
                    step={0.5}
                    value={globalDraft.returnWeight}
                    onChange={(e) =>
                      updateGlobalDraft((prev) => ({ ...prev, returnWeight: e.target.value }))
                    }
                    disabled={isReadOnly}
                    className="h-8 font-mono text-xs"
                  />
                  {globalErrors.returnWeight && (
                    <p className="text-[10px] text-destructive">{globalErrors.returnWeight}</p>
                  )}
                </div>
                <div className="space-y-1">
                  <Label htmlFor="norm-dd" className="text-xs">
                    Drawdown Penalty (−×)
                  </Label>
                  <Input
                    id="norm-dd"
                    type="number"
                    step={0.5}
                    value={globalDraft.drawdownPenalty}
                    onChange={(e) =>
                      updateGlobalDraft((prev) => ({ ...prev, drawdownPenalty: e.target.value }))
                    }
                    disabled={isReadOnly}
                    className="h-8 font-mono text-xs"
                  />
                  {globalErrors.drawdownPenalty && (
                    <p className="text-[10px] text-destructive">{globalErrors.drawdownPenalty}</p>
                  )}
                </div>
                <div className="space-y-1">
                  <Label htmlFor="norm-wr" className="text-xs">
                    Win Rate Bonus (+×)
                  </Label>
                  <Input
                    id="norm-wr"
                    type="number"
                    step={0.05}
                    value={globalDraft.winRateBonus}
                    onChange={(e) =>
                      updateGlobalDraft((prev) => ({ ...prev, winRateBonus: e.target.value }))
                    }
                    disabled={isReadOnly}
                    className="h-8 font-mono text-xs"
                  />
                  {globalErrors.winRateBonus && (
                    <p className="text-[10px] text-destructive">{globalErrors.winRateBonus}</p>
                  )}
                </div>
                <div className="rounded-lg border border-primary/25 bg-primary/5 px-3.5 py-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Live Formula Preview
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-bold text-primary tabular-nums">
                    {sampleNormalizedScore.toFixed(1)} pts
                  </div>
                  <div className="text-[10px] text-muted-foreground">
                    Sample: +4.2% ret · 1.5% DD · 68% WR
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* 5 Anti-Abuse & Fair-Play Baselines */}
            <Card>
              <CardHeader className="border-b border-border pb-3">
                <h2 className="text-sm font-semibold text-foreground">
                  5 Anti-Abuse &amp; Fair-Play Baselines
                </h2>
                <p className="text-xs text-muted-foreground">
                  Prop firms cannot relax rules below these global platform security floors.
                </p>
              </CardHeader>
              <CardContent className="divide-y divide-border p-0">
                {/* Rule 1: Hedging */}
                <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-xs font-semibold text-foreground">
                      1. Cross-Account Hedging Detection
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Flags mirrored opposite-side executions exceeding the correlation threshold.
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-28 space-y-0.5">
                      <Label htmlFor="aa-hedge-pct" className="text-[10px] text-muted-foreground">
                        Threshold (%)
                      </Label>
                      <Input
                        id="aa-hedge-pct"
                        type="number"
                        value={globalDraft.antiAbuse.hedgingCorrelationThresholdPct}
                        onChange={(e) =>
                          updateGlobalDraft((prev) => ({
                            ...prev,
                            antiAbuse: {
                              ...prev.antiAbuse,
                              hedgingCorrelationThresholdPct: e.target.value,
                            },
                          }))
                        }
                        disabled={isReadOnly}
                        className="h-7 font-mono text-xs"
                      />
                      {globalErrors.hedgingCorrelationThresholdPct && (
                        <p className="text-[10px] text-destructive">
                          {globalErrors.hedgingCorrelationThresholdPct}
                        </p>
                      )}
                    </div>
                    <Switch
                      checked={globalDraft.antiAbuse.crossAccountHedgingDetection}
                      onCheckedChange={(v) =>
                        updateGlobalDraft((prev) => ({
                          ...prev,
                          antiAbuse: { ...prev.antiAbuse, crossAccountHedgingDetection: v },
                        }))
                      }
                      disabled={isReadOnly}
                      aria-label="Cross-account hedging detection"
                    />
                  </div>
                </div>

                {/* Rule 2: Sybil */}
                <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-xs font-semibold text-foreground">
                      2. Sybil One-Entry-Per-User / Device / IP
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Prevents multi-accounting and bracket flooding inside tournaments and squads.
                    </p>
                  </div>
                  <Switch
                    checked={globalDraft.antiAbuse.sybilOneEntryPerUserDeviceIp}
                    onCheckedChange={(v) =>
                      updateGlobalDraft((prev) => ({
                        ...prev,
                        antiAbuse: { ...prev.antiAbuse, sybilOneEntryPerUserDeviceIp: v },
                      }))
                    }
                    disabled={isReadOnly}
                    aria-label="Sybil one entry per user device IP"
                  />
                </div>

                {/* Rule 3: Latency Arbitrage / Min Hold Seconds */}
                <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-xs font-semibold text-foreground">
                      3. Latency Arbitrage &amp; Tick-Scalp Guard
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Flags rapid fills closed shorter than the global minimum hold duration ({globalDraft.antiAbuse.minHoldSeconds}s).
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-28 space-y-0.5">
                      <Label htmlFor="aa-min-hold" className="text-[10px] text-muted-foreground">
                        Min Hold (sec)
                      </Label>
                      <Input
                        id="aa-min-hold"
                        type="number"
                        value={globalDraft.antiAbuse.minHoldSeconds}
                        onChange={(e) =>
                          updateGlobalDraft((prev) => ({
                            ...prev,
                            antiAbuse: { ...prev.antiAbuse, minHoldSeconds: e.target.value },
                          }))
                        }
                        disabled={isReadOnly}
                        className="h-7 font-mono text-xs"
                      />
                      {globalErrors.minHoldSeconds && (
                        <p className="text-[10px] text-destructive">{globalErrors.minHoldSeconds}</p>
                      )}
                    </div>
                    <Switch
                      checked={globalDraft.antiAbuse.latencyArbitrageTickScalpGuard}
                      onCheckedChange={(v) =>
                        updateGlobalDraft((prev) => ({
                          ...prev,
                          antiAbuse: { ...prev.antiAbuse, latencyArbitrageTickScalpGuard: v },
                        }))
                      }
                      disabled={isReadOnly}
                      aria-label="Latency arbitrage tick scalp guard"
                    />
                  </div>
                </div>

                {/* Rule 4: Minimum Activity / Min Trades Required */}
                <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-xs font-semibold text-foreground">
                      4. Minimum Activity Requirement
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Participants must complete at least {globalDraft.antiAbuse.minTradesRequired}+ qualifying trades to rank for prizes.
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-28 space-y-0.5">
                      <Label htmlFor="aa-min-trades" className="text-[10px] text-muted-foreground">
                        Min Trades
                      </Label>
                      <Input
                        id="aa-min-trades"
                        type="number"
                        value={globalDraft.antiAbuse.minTradesRequired}
                        onChange={(e) =>
                          updateGlobalDraft((prev) => ({
                            ...prev,
                            antiAbuse: { ...prev.antiAbuse, minTradesRequired: e.target.value },
                          }))
                        }
                        disabled={isReadOnly}
                        className="h-7 font-mono text-xs"
                      />
                      {globalErrors.minTradesRequired && (
                        <p className="text-[10px] text-destructive">{globalErrors.minTradesRequired}</p>
                      )}
                    </div>
                    <Switch
                      checked={globalDraft.antiAbuse.minimumActivityRequirement}
                      onCheckedChange={(v) =>
                        updateGlobalDraft((prev) => ({
                          ...prev,
                          antiAbuse: { ...prev.antiAbuse, minimumActivityRequirement: v },
                        }))
                      }
                      disabled={isReadOnly}
                      aria-label="Minimum activity requirement"
                    />
                  </div>
                </div>

                {/* Rule 5: Auto-Flatten */}
                <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-xs font-semibold text-foreground">
                      5. Mandatory End-of-Match Auto-Flatten
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Automatically closes all open demo positions at match expiration prior to settlement.
                    </p>
                  </div>
                  <Switch
                    checked={globalDraft.antiAbuse.mandatoryEndOfMatchAutoFlatten}
                    onCheckedChange={(v) =>
                      updateGlobalDraft((prev) => ({
                        ...prev,
                        antiAbuse: { ...prev.antiAbuse, mandatoryEndOfMatchAutoFlatten: v },
                      }))
                    }
                    disabled={isReadOnly}
                    aria-label="Mandatory end of match auto flatten"
                  />
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ================================================================ */}
          {/* TAB 4: FLEET OVERSIGHT, ESCROW, INTEGRITY & SEASON ELO           */}
          {/* ================================================================ */}
          <TabsContent value="oversight" className="space-y-4">
            {/* Shared Oversight Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "all", label: "All Sections" },
                    { id: "competitions", label: "Tournaments & Rooms" },
                    { id: "duels_escrow", label: "PvP Duels & Escrow" },
                    { id: "integrity", label: "Integrity Desk" },
                    { id: "wallet_elo", label: "Wallet & Season ELO" },
                  ] as const
                ).map((s) => (
                  <Button
                    key={s.id}
                    size="sm"
                    variant={oversightSection === s.id ? "default" : "outline"}
                    className="h-7 px-2.5 text-xs"
                    onClick={() => setOversightSection(s.id)}
                  >
                    {s.label}
                  </Button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-48">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={oversightSearch}
                    onChange={(e) => setOversightSearch(e.target.value)}
                    placeholder="Search battles, handles..."
                    className="h-8 pl-8 text-xs"
                  />
                </div>
                <Select value={oversightTenantFilter} onValueChange={setOversightTenantFilter}>
                  <SelectTrigger className="h-8 w-44 text-xs">
                    <SelectValue placeholder="All Prop Firms" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Prop Firms</SelectItem>
                    {tenantRows.map((r) => (
                      <SelectItem key={r.tenant.id} value={r.tenant.id}>
                        {r.tenant.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Tournaments & Arena Rooms */}
            {(oversightSection === "all" || oversightSection === "competitions") && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader className="border-b border-border pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                        <Trophy className="h-4 w-4 text-primary" /> Scheduled Tournaments ({filteredTournaments.length})
                      </h2>
                      <div className="flex items-center gap-2">
                        <Select
                          value={tournamentStatusFilter}
                          onValueChange={(v) =>
                            setTournamentStatusFilter(v as "all" | "live" | "coming_soon" | "finished")
                          }
                        >
                          <SelectTrigger className="h-7 w-28 text-[11px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All</SelectItem>
                            <SelectItem value="live">Live</SelectItem>
                            <SelectItem value="coming_soon">Upcoming</SelectItem>
                            <SelectItem value="finished">Finished</SelectItem>
                          </SelectContent>
                        </Select>
                        <Button
                          size="sm"
                          className="h-7 text-[11px]"
                          disabled={isReadOnly || provisionedFirmOptions.length === 0}
                          onClick={() => setLaunchDrawerOpen(true)}
                        >
                          <Plus className="mr-1 h-3 w-3" /> Launch
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="divide-y divide-border p-0">
                    {filteredTournaments.length === 0 ? (
                      <div className="px-4 py-8 text-center text-xs text-muted-foreground">
                        No tournaments match the selected filters.
                      </div>
                    ) : (
                      filteredTournaments.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setInspectorTarget({ kind: "tournament", id: t.id })}
                          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/30"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-foreground">{t.title}</div>
                            <div className="mt-0.5 text-[11px] text-muted-foreground">
                              {tenantNameById[t.tenantId] ?? t.tenantId} ·{" "}
                              {TOURNAMENT_TIER_CATALOG.find((x) => x.id === t.tier)?.label ?? t.tier} ·{" "}
                              <span className="font-mono">{t.participantsCount}/{t.maxCapacity}</span> seats ·{" "}
                              <span className="font-mono">{formatUsd(t.prizePoolUsd)}</span> pool
                            </div>
                          </div>
                          <StatusBadge
                            tone={t.status === "live" ? "success" : t.status === "coming_soon" ? "warning" : "muted"}
                          >
                            {t.status.replace("_", " ")}
                          </StatusBadge>
                        </button>
                      ))
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="border-b border-border pb-3">
                    <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                      <Users className="h-4 w-4 text-primary" /> Active PvP &amp; Squad Arena Rooms ({filteredRooms.length})
                    </h2>
                  </CardHeader>
                  <CardContent className="divide-y divide-border p-0">
                    {filteredRooms.length === 0 ? (
                      <div className="px-4 py-8 text-center text-xs text-muted-foreground">
                        No arena rooms match the selected filters.
                      </div>
                    ) : (
                      filteredRooms.map((room) => (
                        <button
                          key={room.id}
                          type="button"
                          onClick={() => setInspectorTarget({ kind: "room", id: room.id })}
                          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/30"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-foreground">{room.title}</div>
                            <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                              {tenantNameById[room.tenantId] ?? room.tenantId} ·{" "}
                              {ARENA_MODE_CATALOG.find((m) => m.id === room.mode)?.shortLabel ?? room.mode} ·{" "}
                              {ARENA_DURATION_CATALOG.find((d) => d.id === room.duration)?.label ?? room.duration} ·{" "}
                              Code {room.partyCode} · {formatUsd(room.potUsd)} pot
                            </div>
                          </div>
                          <StatusBadge tone={room.status === "live" ? "success" : room.status === "settled" ? "muted" : "warning"}>
                            {room.status.replace("_", " ")}
                          </StatusBadge>
                        </button>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>
            )}

            {/* Cross-Challenge PvP Duels & Escrow Ledger */}
            {(oversightSection === "all" || oversightSection === "duels_escrow") && (
              <div className="space-y-4">
                <Card>
                  <CardHeader className="border-b border-border pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                          <Scale className="h-4 w-4 text-primary" /> Cross-Challenge PvP Duels ({filteredMatches.length})
                        </h2>
                        <p className="text-xs text-muted-foreground">
                          Click any duel to inspect normalized scores, escrow entries, force settle, or adjudicate disputes.
                        </p>
                      </div>
                      <Select
                        value={matchStatusFilter}
                        onValueChange={(v) =>
                          setMatchStatusFilter(
                            v as "all" | "open" | "live" | "flagged" | "settled" | "voided",
                          )
                        }
                      >
                        <SelectTrigger className="h-7 w-32 text-[11px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Status</SelectItem>
                          <SelectItem value="flagged">Flagged</SelectItem>
                          <SelectItem value="live">Live</SelectItem>
                          <SelectItem value="open">Open</SelectItem>
                          <SelectItem value="settled">Settled</SelectItem>
                          <SelectItem value="voided">Voided</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </CardHeader>
                  <CardContent className="divide-y divide-border p-0">
                    {filteredMatches.length === 0 ? (
                      <div className="px-4 py-8 text-center text-xs text-muted-foreground">
                        No PvP duels match the selected filters.
                      </div>
                    ) : (
                      filteredMatches.map((m) => (
                        <div
                          key={m.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs hover:bg-muted/20"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-foreground">{m.title}</span>
                              <Badge
                                variant={m.compatibilityMode === "cross_challenge" ? "default" : "outline"}
                                className="text-[9px]"
                              >
                                {m.compatibilityMode === "cross_challenge" ? "Cross-Chal" : "Same-Chal"}
                              </Badge>
                              <span className="font-mono text-[10px] text-muted-foreground">{m.id}</span>
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {m.tenantName} · {m.challenger.handle} ({m.challenger.normalizedScore.toFixed(1)}) vs{" "}
                              {m.opponent ? `${m.opponent.handle} (${m.opponent.normalizedScore.toFixed(1)})` : "open lobby"} ·{" "}
                              <span className="font-mono">{formatUsd(m.prizePoolUsd)}</span> pool
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <StatusBadge
                              tone={
                                m.status === "live"
                                  ? "success"
                                  : m.status === "flagged"
                                    ? "danger"
                                    : m.status === "open"
                                      ? "warning"
                                      : "muted"
                              }
                            >
                              {m.status}
                            </StatusBadge>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px]"
                              onClick={() => setInspectorTarget({ kind: "match", id: m.id })}
                            >
                              {m.status === "flagged" ? "Adjudicate" : "Inspect"}
                            </Button>
                          </div>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="border-b border-border pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold text-foreground">
                        Arena Escrow Ledger ({filteredEscrow.length})
                      </h2>
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                        <Badge variant="outline">Held {formatUsd(escrowTotals.held)}</Badge>
                        <Badge variant="outline">Paid {formatUsd(escrowTotals.payouts)}</Badge>
                        <Badge variant="outline">Rake {formatUsd(escrowTotals.rake)}</Badge>
                        <Badge variant="outline">Refunded {formatUsd(escrowTotals.refunded)}</Badge>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="p-0">
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="text-[11px]">Entry</TableHead>
                            <TableHead className="text-[11px]">Battle</TableHead>
                            <TableHead className="text-[11px]">Type</TableHead>
                            <TableHead className="text-[11px]">Party</TableHead>
                            <TableHead className="text-right text-[11px]">Amount</TableHead>
                            <TableHead className="text-[11px]">Status</TableHead>
                            <TableHead className="text-[11px]">Note</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredEscrow.map((e) => (
                            <TableRow key={e.id}>
                              <TableCell className="font-mono text-[11px]">{e.id}</TableCell>
                              <TableCell className="font-mono text-[11px]">{e.battleId}</TableCell>
                              <TableCell className="text-xs">{e.type.replace(/_/g, " ")}</TableCell>
                              <TableCell className="text-xs text-muted-foreground">{e.traderName}</TableCell>
                              <TableCell className="text-right font-mono text-xs tabular-nums">
                                {formatUsd(e.amountUsd)}
                              </TableCell>
                              <TableCell>
                                <StatusBadge
                                  tone={e.status === "settled" ? "success" : e.status === "held" ? "warning" : "muted"}
                                >
                                  {e.status}
                                </StatusBadge>
                              </TableCell>
                              <TableCell className="max-w-xs truncate text-[11px] text-muted-foreground">
                                {e.note}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            {/* Integrity Desk */}
            {(oversightSection === "all" || oversightSection === "integrity") && (
              <Card>
                <CardHeader className="border-b border-border pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                      <ShieldAlert className="h-4 w-4 text-destructive" /> Anti-Abuse Integrity Desk ({filteredFlags.length})
                    </h2>
                    <Select
                      value={flagStatusFilter}
                      onValueChange={(v) =>
                        setFlagStatusFilter(v as "all" | "open" | "cleared" | "disqualified")
                      }
                    >
                      <SelectTrigger className="h-7 w-32 text-[11px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Status</SelectItem>
                        <SelectItem value="open">Open</SelectItem>
                        <SelectItem value="cleared">Cleared</SelectItem>
                        <SelectItem value="disqualified">Disqualified</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </CardHeader>
                <CardContent className="divide-y divide-border p-0">
                  {filteredFlags.length === 0 ? (
                    <div className="px-4 py-8 text-center text-xs text-muted-foreground">
                      No integrity flags match the selected filter.
                    </div>
                  ) : (
                    filteredFlags.map((flag) => (
                      <div key={flag.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5 text-xs">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-foreground">{flag.traderHandle}</span>
                            <span className="font-mono text-[10px] text-muted-foreground">{flag.accountCode}</span>
                            <StatusBadge tone={flag.severity === "high" ? "danger" : "warning"}>
                              {flag.severity}
                            </StatusBadge>
                            <StatusBadge
                              tone={
                                flag.status === "open"
                                  ? "warning"
                                  : flag.status === "cleared"
                                    ? "success"
                                    : "danger"
                              }
                            >
                              {flag.status}
                            </StatusBadge>
                          </div>
                          <div className="text-[11px] font-medium text-foreground">
                            {tenantNameById[flag.tenantId] ?? flag.tenantId} · {flag.battleTitle}
                          </div>
                          <p className="text-[11px] text-muted-foreground">{flag.evidenceSummary}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            onClick={() => setInspectorTarget({ kind: "flag", id: flag.id })}
                          >
                            Inspect
                          </Button>
                          {flag.status === "open" && (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px]"
                                disabled={isReadOnly}
                                onClick={() => handleResolveFlag(flag.id, "cleared")}
                              >
                                Clear
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                className="h-7 text-[11px]"
                                disabled={isReadOnly}
                                onClick={() => handleResolveFlag(flag.id, "disqualified")}
                              >
                                Disqualify
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            )}

            {/* Battle Wallet & Season ELO */}
            {(oversightSection === "all" || oversightSection === "wallet_elo") && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <Card className="lg:col-span-5">
                  <CardHeader className="border-b border-border pb-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                        <Wallet className="h-4 w-4 text-primary" /> Battle Wallet Governance
                      </h2>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-muted-foreground">KYC Verified</span>
                        <Switch
                          checked={wallet.kycVerified}
                          onCheckedChange={handleToggleWalletKyc}
                          disabled={isReadOnly}
                          aria-label="Battle wallet KYC verified"
                        />
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4 pt-4">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-lg border border-border bg-muted/20 p-2.5">
                        <div className="text-[10px] uppercase text-muted-foreground">Available</div>
                        <div className="font-mono text-sm font-bold">{formatUsd(wallet.availableUsd)}</div>
                      </div>
                      <div className="rounded-lg border border-border bg-muted/20 p-2.5">
                        <div className="text-[10px] uppercase text-muted-foreground">Escrowed</div>
                        <div className="font-mono text-sm font-bold">{formatUsd(wallet.escrowedUsd)}</div>
                      </div>
                      <div className="rounded-lg border border-border bg-muted/20 p-2.5">
                        <div className="text-[10px] uppercase text-muted-foreground">Withdrawable</div>
                        <div className="font-mono text-sm font-bold">{formatUsd(wallet.withdrawableUsd)}</div>
                      </div>
                      <div className="rounded-lg border border-border bg-muted/20 p-2.5">
                        <div className="text-[10px] uppercase text-muted-foreground">Lifetime Winnings</div>
                        <div className="font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400">
                          {formatUsd(wallet.lifetimeWinningsUsd)}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Withdrawal Queue ({withdrawalTransactions.length})
                      </div>
                      {withdrawalTransactions.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                          No pending withdrawal requests.
                        </div>
                      ) : (
                        <div className="divide-y divide-border rounded-lg border border-border">
                          {withdrawalTransactions.map((tx) => (
                            <div key={tx.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                              <div className="min-w-0">
                                <div className="font-mono font-semibold">{formatUsd(tx.amountUsd)}</div>
                                <div className="truncate text-[10px] text-muted-foreground">
                                  {tx.rail ?? "INTERNAL"} · {tx.description}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <StatusBadge
                                  tone={tx.status === "paid" || tx.status === "completed" ? "success" : "warning"}
                                >
                                  {tx.status}
                                </StatusBadge>
                                {tx.status === "pending" && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-6 px-2 text-[10px]"
                                    disabled={isReadOnly}
                                    onClick={() => handleAdvanceWithdrawal(tx.id, "approved")}
                                  >
                                    Approve
                                  </Button>
                                )}
                                {tx.status === "approved" && (
                                  <Button
                                    size="sm"
                                    className="h-6 px-2 text-[10px]"
                                    disabled={isReadOnly}
                                    onClick={() => handleAdvanceWithdrawal(tx.id, "paid")}
                                  >
                                    Mark Paid
                                  </Button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>

                <Card className="lg:col-span-7">
                  <CardHeader className="border-b border-border pb-3">
                    <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                      <Trophy className="h-4 w-4 text-primary" /> Season ELO Standings ({seasonLeaderboard.length})
                    </h2>
                  </CardHeader>
                  <CardContent className="p-0">
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="text-[11px]">#</TableHead>
                            <TableHead className="text-[11px]">Trader</TableHead>
                            <TableHead className="text-right text-[11px]">ELO</TableHead>
                            <TableHead className="text-right text-[11px]">Season Pts</TableHead>
                            <TableHead className="text-right text-[11px]">W/L (WR%)</TableHead>
                            <TableHead className="text-right text-[11px]">Best Return</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {seasonLeaderboard.map((row, idx) => (
                            <TableRow key={row.traderId}>
                              <TableCell className="font-mono text-xs font-semibold tabular-nums">
                                {idx + 1}
                              </TableCell>
                              <TableCell>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-xs font-semibold text-foreground">{row.handle}</span>
                                  {row.hasDoublePointsBoost && (
                                    <Badge variant="secondary" className="h-4 px-1 text-[9px]">
                                      2×
                                    </Badge>
                                  )}
                                </div>
                                <div className="text-[10px] text-muted-foreground">
                                  {row.displayName} · {row.country}
                                </div>
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs font-semibold tabular-nums">
                                {row.eloRating}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs tabular-nums">
                                {row.seasonPoints.toLocaleString()}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs tabular-nums">
                                {row.wins}/{row.losses} ({row.winRatePct.toFixed(1)}%)
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
                                +{row.bestReturnPct.toFixed(1)}%
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}
          </TabsContent>

          {/* ================================================================ */}
          {/* TAB 5: AUDIT & GOVERNANCE HISTORY                                */}
          {/* ================================================================ */}
          <TabsContent value="audit" className="space-y-4">
            <Card>
              <CardHeader className="border-b border-border pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      Battle Arena Audit &amp; Governance History ({auditRows.length})
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Live `battles.*`, `arena.*`, and `firm_battles.*` console audit entries merged with baseline governance checkpoints.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative w-48">
                      <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        value={auditSearch}
                        onChange={(e) => setAuditSearch(e.target.value)}
                        placeholder="Search audit events..."
                        className="h-8 pl-8 text-xs"
                      />
                    </div>
                    <Select
                      value={auditSeverityFilter}
                      onValueChange={(v) =>
                        setAuditSeverityFilter(v as "all" | "info" | "warning" | "critical")
                      }
                    >
                      <SelectTrigger className="h-8 w-32 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Severity</SelectItem>
                        <SelectItem value="info">Info</SelectItem>
                        <SelectItem value="warning">Warning</SelectItem>
                        <SelectItem value="critical">Critical</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs"
                      onClick={() => navigate("audit-log")}
                    >
                      <ExternalLink className="mr-1.5 h-3 w-3" /> Platform Audit Log
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-[11px]">Timestamp</TableHead>
                        <TableHead className="text-[11px]">Action</TableHead>
                        <TableHead className="text-[11px]">Actor</TableHead>
                        <TableHead className="text-[11px]">Target</TableHead>
                        <TableHead className="text-[11px]">Severity</TableHead>
                        <TableHead className="text-[11px]">Detail</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {auditRows.map((row) => (
                        <TableRow key={row.id}>
                          <TableCell className="whitespace-nowrap font-mono text-[11px] text-muted-foreground">
                            {formatDateTime(row.at)}
                          </TableCell>
                          <TableCell className="font-mono text-[11px] font-medium text-foreground">
                            {row.action}
                          </TableCell>
                          <TableCell className="text-xs">{row.actor}</TableCell>
                          <TableCell className="font-mono text-[11px] text-muted-foreground">
                            {row.target}
                          </TableCell>
                          <TableCell>
                            <StatusBadge
                              tone={
                                row.severity === "critical"
                                  ? "danger"
                                  : row.severity === "warning"
                                    ? "warning"
                                    : "muted"
                              }
                            >
                              {row.severity}
                            </StatusBadge>
                          </TableCell>
                          <TableCell className="max-w-md text-xs text-muted-foreground">
                            {row.detail}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* Inspector Drawer */}
      <BattleEntityInspectorDrawer
        target={inspectorTarget}
        onClose={() => setInspectorTarget(null)}
        tournaments={tournaments}
        arenaRooms={arenaRooms}
        matches={arenaState.matches}
        escrowLedger={arenaState.escrowLedger}
        integrityFlags={integrityFlags}
        tenantNameById={tenantNameById}
        isReadOnly={isReadOnly}
        onResolveFlag={handleResolveFlag}
        onSettleMatch={handleSettleMatch}
        onFlagMatch={handleFlagMatch}
        onResolveDispute={handleResolveDispute}
      />

      {/* Launch Fleet Tournament Drawer */}
      <LaunchFleetTournamentDrawer
        open={launchDrawerOpen}
        onOpenChange={setLaunchDrawerOpen}
        provisionedFirms={provisionedFirmOptions}
        defaultTenantId={selectedTenantId}
        actor={actor}
        isReadOnly={isReadOnly}
        onLaunch={(created) => {
          setActiveTab("oversight");
          setOversightSection("competitions");
          setInspectorTarget({ kind: "tournament", id: created.id });
        }}
      />

      {/* Access Request Decision Dialog */}
      <Dialog open={Boolean(decisionModal)} onOpenChange={(o) => !o && setDecisionModal(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {decisionModal?.decision === "approved"
                ? "Approve & Provision Battles Request"
                : "Decline Battles Request"}
            </DialogTitle>
            <DialogDescription>
              {decisionModal?.req.tenantName} — {decisionModal?.req.capabilityLabel}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <div className="rounded-md border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
              {decisionModal?.req.justification}
            </div>
            <Label htmlFor="decision-note" className="text-xs">
              Super Admin Audit Note
            </Label>
            <Textarea
              id="decision-note"
              value={decisionNote}
              onChange={(e) => setDecisionNote(e.target.value)}
              placeholder="Document approval terms or decline reason..."
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDecisionModal(null)}>
              Cancel
            </Button>
            <Button
              variant={decisionModal?.decision === "approved" ? "default" : "destructive"}
              onClick={handleConfirmDecision}
            >
              {decisionModal?.decision === "approved" ? "Confirm Approval" : "Confirm Decline"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Sensitive Action Confirmation Dialog */}
      <SensitiveActionDialog
        open={pendingAction !== null}
        onOpenChange={(open) => !open && setPendingAction(null)}
        actionKey={pendingAction?.actionKey ?? "battles.global_update"}
        title={pendingAction?.title ?? "Update Bynix Battles policy"}
        consequence={pendingAction?.consequence ?? "Applies Battle Arena governance update."}
        blastRadius={pendingAction?.blastRadius}
        confirmPhrase={pendingAction?.confirmPhrase}
        tenantId={pendingAction?.tenantId}
        approvalPayload={pendingAction?.approvalPayload}
        beforeState={pendingAction?.beforeState}
        afterState={pendingAction?.afterState}
        requireReason
        onExecute={(reason) => {
          pendingAction?.execute(reason);
          setPendingAction(null);
        }}
      />
    </Page>
  );
}
