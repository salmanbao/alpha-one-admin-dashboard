"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  Check,
  CheckCircle2,
  CircleDashed,
  ClipboardCheck,
  CloudDownload,
  Copy,
  Database,
  FastForward,
  FileJson,
  FileSpreadsheet,
  FileUp,
  History,
  Layers,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserRoundPlus,
  Users,
} from "lucide-react";
import {
  createTenantMigration,
  getTraderPortalBaseUrl,
  listMigratedTraderProfiles,
  readTenantMigrations,
  updateTenantMigration,
  useTenantMigrations,
  type MigrationField,
  type MigrationImportMode,
  type MigrationRow,
  type TenantMigration,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTradingRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import { getTenantTraders } from "@/lib/platform/mock-data";
import { getKycBlacklistState } from "@/lib/kyc-blacklist-store";
import { recordAudit } from "@/lib/audit";
import {
  enqueueDataJob,
  saveMappingPreset,
  useDataJobsStore,
} from "@/lib/platform/data-jobs-store";
import { exportToCsv, triggerBrowserDownload } from "@/lib/platform/export-utils";
import { getBridgeServers } from "@/modules/trading/pages/bridge-infrastructure-pages";
import { usePublishedChallengeTemplates } from "@/modules/challenges/challenge-templates-store";
import {
  analyzeMigrationCohort,
  buildCrosswalkAuditCsvRows,
  buildReconciliationCertificate,
  DUAL_CONTROL_BALANCE_THRESHOLD_USD,
  evaluateCrosswalkCoverage,
  evaluateCutoverGovernance,
  extractCrosswalkSources,
  filterMigrationValidationRows,
  isRollbackPhraseValid,
  suggestPlanCrosswalk,
  suggestServerCrosswalk,
  type MigrationAnomaly,
  type TargetPlanOption,
  type TargetServerOption,
  type ValidationRowFilter,
} from "@/modules/trading/tenant-migration-logic";
import {
  acknowledgeAllAnomalies,
  applyPlanCrosswalkBatch,
  applyServerCrosswalkBatch,
  getMigrationOpsRecord,
  recordMigrationCertificateSignOff,
  setMigrationGovernanceApproval,
  setPlanCrosswalkMapping,
  setServerCrosswalkMapping,
  toggleAnomalyAcknowledged,
  useTenantMigrationOpsVersion,
} from "@/modules/trading/tenant-migration-ops-store";
import {
  buildXlsxUint8Array,
  computeBatchIdempotencyHash,
  computeSha256Hex,
  formatCsvCell,
  parseXlsxBuffer,
} from "@/lib/platform/trader-portability";
import { Page, PageContent, PageHeader } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "@/hooks/use-toast";
import {
  ASYNC_MIGRATION_THRESHOLD,
  autoMapMigrationHeaders,
  buildMigrationErrorReportCsv,
  COMPETITOR_SAMPLE_CSVS,
  countLinkedMigrationUsers,
  countMigrationUsers,
  countUpsertMigrationUsers,
  MAX_MIGRATION_ROWS,
  MIGRATION_FIELDS,
  MIGRATION_SAMPLE_CSV,
  MIGRATION_TEMPLATE_HEADERS,
  normalizeMigrationRows,
  parseMigrationCsv,
  parseMigrationJson,
  unresolvedMigrationIssues,
  type ExistingTraderSnapshot,
} from "@/modules/trading/migration-utils";

const STEPS = [
  "Plan & Mode",
  "Source Ingress",
  "28-Field Mapping",
  "Validate & Diff",
  "Dry Run",
  "Cutover & Jobs",
  "Reconcile",
] as const;

type IngressTab = "file_upload" | "broker_api" | "competitor_preset" | "sftp_s3";
type BrokerConnectorId = "mt5_manager" | "ctrader_open" | "match_trader" | "tradelocker" | "dxtrade";

const BROKER_CONNECTORS: {
  id: BrokerConnectorId;
  name: string;
  protocol: string;
  defaultHost: string;
  defaultGroup: string;
  sampleCsv: string;
}[] = [
  {
    id: "mt5_manager",
    name: "MetaTrader 5 Manager API",
    protocol: "MT5 Manager WebAPI (TLS 1.3 Read-Only)",
    defaultHost: "mt5-mgr.alphacapital-ld4.broker:443",
    defaultGroup: "real\\funded\\*",
    sampleCsv: [
      "trader_id,external_user_id,full_name,email,phone,country_iso2,status,joined_at,account_id,platform,broker_server,challenge_plan_id,phase,account_status,initial_balance,balance,equity,daily_dd_remaining,max_dd_remaining,closed_trades,total_pnl,win_rate_pct,affiliate_ib_code,total_payouts_usd,kyc_status,tax_form_status,funded_contract_signed,vip_tier",
      "mt5-pull-01,MT5U-8801,Lucas Lindholm,lucas.lindholm@example.com,+46-70-912-3310,SE,active,2024-11-18,8801442,MT5,Alpha-MT5-LD4,100K-2STEP,funded,active,100000,106420,107180,4890,9420,76,6420,62.4,IB-3011,4800,approved,W-8BEN Verified,Signed,VIP Platinum",
      "mt5-pull-02,MT5U-8802,Amara Osei,amara.osei@example.com,+44-7700-900412,GB,active,2025-01-09,8801449,MT5,Alpha-MT5-LD4,50K-2STEP,phase-2,active,50000,52310,52490,2310,4820,44,2310,59.1,IB-1120,0,approved,W-8BEN Verified,Not Required,Standard Eval",
      "mt5-pull-03,MT5U-8803,Victor Alvarez,victor.alvarez@example.com,+34-612-883-019,ES,active,2025-02-04,8801453,MT5,Alpha-MT5-LD4,200K-1STEP,funded,active,200000,211800,212450,9450,18900,112,11800,65.2,IB-3011,9200,approved,W-8BEN Verified,Signed,VIP Platinum",
    ].join("\n"),
  },
  {
    id: "ctrader_open",
    name: "cTrader Open API",
    protocol: "Spotware Open API v2 (OAuth Read-Only)",
    defaultHost: "openapi.ctrader.com:5035",
    defaultGroup: "cTrader-Prop-Live",
    sampleCsv: [
      "trader_id,external_user_id,full_name,email,phone,country_iso2,status,joined_at,account_id,platform,broker_server,challenge_plan_id,phase,account_status,initial_balance,balance,equity,daily_dd_remaining,max_dd_remaining,closed_trades,total_pnl,win_rate_pct,affiliate_ib_code,total_payouts_usd,kyc_status,tax_form_status,funded_contract_signed,vip_tier",
      "ct-pull-01,CTID-4102,Chloe Bennett,chloe.bennett@example.com,+61-412-901-884,AU,active,2024-12-03,CT-901241,cTrader,Spotware-LD4-Live,100K-2STEP,funded,active,100000,104900,105310,4620,9100,58,4900,60.3,IB-5102,3100,approved,W-8BEN Verified,Signed,Funded Core",
      "ct-pull-02,CTID-4103,Jonas Weber,jonas.weber@example.com,+49-151-8291-4402,DE,active,2025-01-27,CT-901248,cTrader,Spotware-LD4-Live,25K-2STEP,phase-1,active,25000,25890,25740,1090,2340,21,890,57.1,IB-5102,0,pending,Pending,Not Required,Standard Eval",
    ].join("\n"),
  },
  {
    id: "match_trader",
    name: "Match-Trader Broker API",
    protocol: "Match-Trade Manager REST (Read-Only)",
    defaultHost: "broker-api.match-trader.com/v1",
    defaultGroup: "PROP_FUNDED_USD",
    sampleCsv: [
      "trader_id,external_user_id,full_name,email,phone,country_iso2,status,joined_at,account_id,platform,broker_server,challenge_plan_id,phase,account_status,initial_balance,balance,equity,daily_dd_remaining,max_dd_remaining,closed_trades,total_pnl,win_rate_pct,affiliate_ib_code,total_payouts_usd,kyc_status,tax_form_status,funded_contract_signed,vip_tier",
      "mt-pull-01,MTR-7201,Farah Haddad,farah.haddad@example.com,+971-52-884-1093,AE,active,2024-10-19,MTR-55201,Match-Trader,Match-NY4-Live01,100K-2STEP,funded,active,100000,109500,110120,4910,9850,89,9500,64.0,IB-8841,7600,approved,W-8BEN Verified,Signed,VIP Platinum",
    ].join("\n"),
  },
  {
    id: "tradelocker",
    name: "TradeLocker Brand API",
    protocol: "TradeLocker Institutional REST v2",
    defaultHost: "live.tradelocker.com/backend-api",
    defaultGroup: "TL_EVAL_ALL",
    sampleCsv: [
      "trader_id,external_user_id,full_name,email,phone,country_iso2,status,joined_at,account_id,platform,broker_server,challenge_plan_id,phase,account_status,initial_balance,balance,equity,daily_dd_remaining,max_dd_remaining,closed_trades,total_pnl,win_rate_pct,affiliate_ib_code,total_payouts_usd,kyc_status,tax_form_status,funded_contract_signed,vip_tier",
      "tl-pull-01,TLU-2219,Marcus Vance-Cole,marcus.vc@example.com,+1-646-712-9034,US,active,2025-01-12,TL-311982,TradeLocker,TL-NY4-01,50K-1STEP,phase-2,active,50000,53420,53680,2480,4950,39,3420,61.5,IB-2041,0,approved,W-9 Verified,Not Required,Standard Eval",
    ].join("\n"),
  },
  {
    id: "dxtrade",
    name: "DXTrade Institutional API",
    protocol: "Devexperts DXTrade REST (Read-Only)",
    defaultHost: "dxtrade.alphacapital.io/api/v1",
    defaultGroup: "DX_FUTURES_CME",
    sampleCsv: [
      "trader_id,external_user_id,full_name,email,phone,country_iso2,status,joined_at,account_id,platform,broker_server,challenge_plan_id,phase,account_status,initial_balance,balance,equity,daily_dd_remaining,max_dd_remaining,closed_trades,total_pnl,win_rate_pct,affiliate_ib_code,total_payouts_usd,kyc_status,tax_form_status,funded_contract_signed,vip_tier",
      "dx-pull-01,DXU-6104,Sora Nakamura,sora.nakamura@example.com,+81-80-4412-9088,JP,active,2024-09-28,DX-77109,DXTrade,DX-CME-Live01,150K-FUTURES,funded,active,150000,158200,158950,4400,8800,71,8200,63.4,IB-9104,6400,approved,W-8BEN Verified,Signed,VIP Platinum",
    ].join("\n"),
  },
];

function appendAudit(
  project: TenantMigration,
  actor: string,
  action: string,
  detail: string,
  patch: Partial<TenantMigration> = {},
): TenantMigration {
  const at = new Date().toISOString();
  return {
    ...project,
    ...patch,
    audit: [
      ...project.audit,
      {
        id: `${project.id}-${Date.now().toString(36)}`,
        at,
        actor,
        action,
        detail,
      },
    ],
  };
}

function inviteUrl(token: string): string {
  const configuredTraderUrl =
    typeof process !== "undefined" ? process.env.NEXT_PUBLIC_TRADER_URL : undefined;
  const base =
    typeof window !== "undefined" && window.location.port === "81"
      ? window.location.origin
      : configuredTraderUrl || getTraderPortalBaseUrl();
  const url = new URL(base);
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/migration-claim`;
  url.searchParams.set("invite", token);
  if (url.port === "81") url.searchParams.set("XTransformPort", "3002");
  return url.toString();
}

function createInviteToken(): string {
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error("Secure random generation is unavailable in this browser.");
  }
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function resolveProjectStatus(project: TenantMigration): string {
  if (project.status === "rolled-back") return "Rolled back";
  if (project.status === "completed") return "Imported";
  if (project.status === "running") return "Cutover running";
  if (project.status === "paused") return "Paused";
  if (project.status === "ready") return "Dry run ready";
  return "Draft";
}

const FALLBACK_TARGET_PLANS: TargetPlanOption[] = [
  {
    id: "tpl-2step-pro",
    name: "2-Step Pro Evaluation",
    type: "2-step",
    drawdownModel: "static",
    profitSplitPct: 80,
    sizes: [10000, 25000, 50000, 100000, 200000],
  },
  {
    id: "tpl-1step-express",
    name: "1-Step Express Evaluation",
    type: "1-step",
    drawdownModel: "eod_trailing",
    profitSplitPct: 85,
    sizes: [25000, 50000, 100000, 200000],
  },
  {
    id: "tpl-instant-funded",
    name: "Instant Funded Account",
    type: "instant",
    drawdownModel: "eod_trailing",
    profitSplitPct: 80,
    sizes: [25000, 50000, 100000, 200000],
  },
  {
    id: "tpl-futures-150k",
    name: "Futures Pro Evaluation",
    type: "1-step",
    drawdownModel: "eod_trailing",
    profitSplitPct: 90,
    sizes: [50000, 100000, 150000],
  },
];

export function TenantMigrationCenterPage() {
  const { runtime, tenant, user, navigate } = usePlatform();
  const caps = useMemo(() => getTradingRoleCapabilities(runtime.user), [runtime.user]);
  const canWrite = caps.canImportTraders;
  const canExport = caps.canExportTraders;
  const tenantId = runtime.tenant?.id ?? tenant?.id ?? "tenant-alpha";
  const tenantName = runtime.tenant?.name ?? tenant?.name ?? "Current prop firm";
  const actor = user?.name ?? "Prop firm admin";
  const allMigrations = useTenantMigrations();
  const { mappingPresets } = useDataJobsStore();
  const publishedTemplates = usePublishedChallengeTemplates();
  const bridgeServers = useMemo(() => getBridgeServers(), []);
  const opsVersion = useTenantMigrationOpsVersion();

  const targetPlanOptions = useMemo<TargetPlanOption[]>(() => {
    if (publishedTemplates.length > 0) {
      return publishedTemplates.map((t) => ({
        id: t.id,
        name: t.name,
        type: t.type,
        drawdownModel: t.drawdownModel,
        profitSplitPct: t.fundedStage.profitSplitPct,
        sizes: t.sizes.map((s) => s.size),
      }));
    }
    return FALLBACK_TARGET_PLANS;
  }, [publishedTemplates]);

  const targetServerOptions = useMemo<TargetServerOption[]>(
    () =>
      bridgeServers.map((s) => ({
        id: s.id,
        name: s.name,
        platform: s.platform,
        region: s.region,
        status: s.status,
      })),
    [bridgeServers],
  );

  const projects = useMemo(
    () => allMigrations.filter((project) => project.tenantId === tenantId),
    [allMigrations, tenantId],
  );
  const [selectedId, setSelectedId] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [draftName, setDraftName] = useState("Q2 Legacy Provider Cutover");
  const [draftProvider, setDraftProvider] = useState("FPFX Tech");
  const [planNameDraft, setPlanNameDraft] = useState("");
  const [planProviderDraft, setPlanProviderDraft] = useState("");
  const [importMode, setImportMode] = useState<MigrationImportMode>("upsert");
  const [throttleRate, setThrottleRate] = useState(500);
  const [suppressInvites, setSuppressInvites] = useState(false);

  // Multi-channel ingress state (Ticket 9)
  const [ingressTab, setIngressTab] = useState<IngressTab>("file_upload");
  const [brokerConnector, setBrokerConnector] = useState<BrokerConnectorId>("mt5_manager");
  const [brokerHost, setBrokerHost] = useState(BROKER_CONNECTORS[0].defaultHost);
  const [brokerGroup, setBrokerGroup] = useState(BROKER_CONNECTORS[0].defaultGroup);
  const [brokerTested, setBrokerTested] = useState(false);
  const [sftpUri, setSftpUri] = useState("s3://alpha-migration-drops/inbound/nightly/");
  const [sftpCadence, setSftpCadence] = useState("Nightly 01:00 UTC");
  const [sftpPgpFingerprint, setSftpPgpFingerprint] = useState("4A9C-8812-E41F-9B01");

  // Mapping preset saver
  const [newPresetName, setNewPresetName] = useState("");

  const [fileError, setFileError] = useState("");
  const [cutoverAcks, setCutoverAcks] = useState({
    freeze: false,
    credentials: false,
    livePositions: false,
  });
  const [rollbackOpen, setRollbackOpen] = useState(false);
  const [rollbackBlocked, setRollbackBlocked] = useState(false);
  const [rollbackPhrase, setRollbackPhrase] = useState("");
  const [typedCutoverPhrase, setTypedCutoverPhrase] = useState("");
  const [validationFilter, setValidationFilter] = useState<ValidationRowFilter>("all");
  const [validationQuery, setValidationQuery] = useState("");
  const [inviteFilter, setInviteFilter] = useState<"all" | "pending" | "claimed">("all");
  const [inviteQuery, setInviteQuery] = useState("");

  const project = projects.find((item) => item.id === selectedId) ?? projects[0];
  const traders = getTenantTraders(tenantId);
  const blockedCountries = useMemo(
    () => getKycBlacklistState().blockedCountries,
    [],
  );

  const existingUsers = useMemo(
    () => new Map(traders.map((trader) => [trader.email.toLowerCase(), trader.id])),
    [traders],
  );
  const existingRecordsByEmail = useMemo(() => {
    const map = new Map<string, ExistingTraderSnapshot>();
    for (const t of traders) {
      map.set(t.email.toLowerCase(), {
        id: t.id,
        fullName: t.name,
        country: t.country,
        challengePhase: t.challengePhase,
        status: t.status,
        equity: t.equity,
        totalPnl: t.totalPnl,
        trades: t.trades,
        winRate: t.winRate,
      });
    }
    return map;
  }, [traders]);

  useEffect(() => {
    if (projects.length && !projects.some((item) => item.id === selectedId)) {
      setSelectedId(projects[0].id);
    }
  }, [projects, selectedId]);

  useEffect(() => {
    if (!project) return;
    setPlanNameDraft(project.name);
    setPlanProviderDraft(project.sourceProvider);
    setImportMode(project.importMode ?? "upsert");
    setThrottleRate(project.throttleRatePerMin ?? 500);
    setSuppressInvites(project.suppressInvites ?? false);
  }, [project?.id, project?.name, project?.sourceProvider, project?.importMode, project?.throttleRatePerMin, project?.suppressInvites]);

  const computeNormalized = (
    sourceRows: Record<string, string>[],
    fieldMapping: Partial<Record<MigrationField, string>>,
    scope: TenantMigration["scope"],
    mode: MigrationImportMode,
    previousRows: MigrationRow[] = [],
  ): MigrationRow[] => {
    const mapped = normalizeMigrationRows(sourceRows, fieldMapping, scope, existingUsers, {
      importMode: mode,
      blockedCountries,
      existingRecordsByEmail,
    });
    const prevMap = new Map(previousRows.map((r) => [r.sourceRow, r.action]));
    return mapped.map((row) => {
      const prev = prevMap.get(row.sourceRow);
      if (!prev) return row;
      if ((prev === "link" || prev === "upsert") && !row.targetUserId) {
        return { ...row, action: "include" };
      }
      return { ...row, action: prev };
    });
  };

  const mutate = (
    update: (current: TenantMigration) => TenantMigration,
  ): TenantMigration | undefined => {
    if (!project) return undefined;
    try {
      return updateTenantMigration(project.id, update);
    } catch (error) {
      toast({
        title: "Migration changes were not saved",
        description:
          error instanceof Error ? error.message : "Unable to persist migration state.",
        variant: "destructive",
      });
      return undefined;
    }
  };

  const updateProject = (
    patch: Partial<TenantMigration>,
    action?: string,
    detail?: string,
    globalSeverity?: "info" | "warning" | "critical",
  ) => {
    const updated = mutate((current) =>
      action ? appendAudit(current, actor, action, detail ?? "", patch) : { ...current, ...patch },
    );
    if (updated && action && globalSeverity) {
      recordAudit({
        action,
        entity: "tenant-migration",
        entityId: updated.id,
        module: "trading",
        severity: globalSeverity,
        summary: `[${updated.name}] ${detail ?? action}${updated.idempotencyHash ? ` · key=${updated.idempotencyHash}` : ""}`,
      });
    }
    return updated;
  };

  const loadParsedSource = (
    migrationId: string,
    parsed: { headers: string[]; rows: Record<string, string>[] },
    filename: string,
    ingress: IngressTab,
    modeOverride?: MigrationImportMode,
  ) => {
    const mapping = autoMapMigrationHeaders(parsed.headers);
    const migration = readTenantMigrations().find((item) => item.id === migrationId);
    if (!migration) throw new Error("The migration draft could not be found.");
    const activeMode = modeOverride ?? migration.importMode ?? importMode;
    const rows = computeNormalized(parsed.rows, mapping, migration.scope, activeMode, []);
    const idempotencyHash = computeBatchIdempotencyHash(
      tenantId,
      filename,
      rows.length,
      rows[0]?.email ?? "",
    );
    updateTenantMigration(migrationId, (current) =>
      appendAudit(
        current,
        actor,
        "Source data loaded",
        `${filename} (${ingress}) · ${rows.length} row(s) · ${Object.keys(mapping).length}/28 fields auto-mapped · hash=${idempotencyHash}`,
        {
          sourceFileName: filename,
          sourceHeaders: parsed.headers,
          sourceRows: parsed.rows,
          fieldMapping: mapping,
          rows,
          importMode: activeMode,
          idempotencyHash,
          ingressSource: ingress,
          step: 2,
          status: "draft",
          dryRun: null,
        },
      ),
    );
    recordAudit({
      action: "Loaded trader migration batch",
      entity: "tenant-migration",
      entityId: migrationId,
      module: "trading",
      severity: "warning",
      summary: `Loaded ${rows.length} row(s) from ${filename} via ${ingress} (mode=${activeMode}, idempotency=${idempotencyHash})`,
    });
    setFileError("");
    toast({
      title: "Source data loaded",
      description: `${rows.length} row(s) parsed from ${filename} · ${Object.keys(mapping).length} canonical fields auto-mapped.`,
    });
  };

  const loadCsv = (
    migrationId: string,
    csv: string,
    filename: string,
    ingress: IngressTab = "file_upload",
    modeOverride?: MigrationImportMode,
  ) => {
    try {
      const parsed = parseMigrationCsv(csv);
      loadParsedSource(migrationId, parsed, filename, ingress, modeOverride);
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "Unable to read this CSV file.");
    }
  };

  const createProject = (useSample: boolean) => {
    const name = draftName.trim();
    const provider = draftProvider.trim();
    if (!name || !provider) {
      toast({
        title: "Add a migration name and source provider",
        description: "These identify the cutover plan and its audit trail.",
        variant: "destructive",
      });
      return;
    }
    try {
      const created = createTenantMigration({
        tenantId,
        tenantName,
        name,
        sourceProvider: provider,
        createdBy: actor,
      });
      recordAudit({
        action: "Created migration plan",
        entity: "tenant-migration",
        entityId: created.id,
        module: "trading",
        severity: "info",
        summary: `Created migration plan "${name}" from ${provider} (mode=${importMode})`,
      });
      setSelectedId(created.id);
      setCreateOpen(false);
      if (useSample) {
        loadCsv(created.id, MIGRATION_SAMPLE_CSV, "fpfx-canonical-28-sample.csv", "competitor_preset", importMode);
      }
      toast({ title: "Migration plan created", description: `${name} is ready.` });
    } catch (error) {
      toast({
        title: "Migration draft could not be created",
        description: error instanceof Error ? error.message : "Unable to persist migration state.",
        variant: "destructive",
      });
    }
  };

  const uploadSource = async (file?: File) => {
    if (!file || !project) return;
    const maxBytes = 50 * 1024 * 1024;
    if (file.size > maxBytes) {
      setFileError("Choose a file smaller than 50 MB per batch.");
      return;
    }
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith(".xlsx")) {
        const buf = await file.arrayBuffer();
        const parsed = await parseXlsxBuffer(buf);
        loadParsedSource(project.id, parsed, file.name, "file_upload");
      } else if (lower.endsWith(".json") || lower.endsWith(".jsonl")) {
        const text = await file.text();
        const parsed = lower.endsWith(".jsonl")
          ? parseMigrationJson(
              JSON.stringify(
                text
                  .split(/\r?\n/)
                  .map((l) => l.trim())
                  .filter(Boolean)
                  .map((l) => JSON.parse(l)),
              ),
            )
          : parseMigrationJson(text);
        loadParsedSource(project.id, parsed, file.name, "file_upload");
      } else {
        loadCsv(project.id, await file.text(), file.name, "file_upload");
      }
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "Unable to parse this file.");
    }
  };

  const handleBrokerConnectorChange = (id: BrokerConnectorId) => {
    setBrokerConnector(id);
    const meta = BROKER_CONNECTORS.find((b) => b.id === id);
    if (meta) {
      setBrokerHost(meta.defaultHost);
      setBrokerGroup(meta.defaultGroup);
    }
    setBrokerTested(false);
  };

  const handleTestBrokerConnection = () => {
    const meta = BROKER_CONNECTORS.find((b) => b.id === brokerConnector)!;
    setBrokerTested(true);
    recordAudit({
      action: "Tested read-only broker ingress",
      entity: "tenant-migration",
      entityId: project?.id ?? "draft",
      module: "trading",
      severity: "info",
      summary: `Verified read-only handshake with ${meta.name} (${brokerHost}, group=${brokerGroup})`,
    });
    toast({
      title: `${meta.name} connected`,
      description: `Read-only handshake OK (${brokerHost}) · group "${brokerGroup}" ready to pull.`,
    });
  };

  const handlePullFromBroker = () => {
    if (!project) return;
    const meta = BROKER_CONNECTORS.find((b) => b.id === brokerConnector)!;
    loadCsv(
      project.id,
      meta.sampleCsv,
      `${meta.id}-live-pull-${new Date().toISOString().slice(0, 10)}.csv`,
      "broker_api",
    );
  };

  const handleLoadCompetitorPreset = (key: "fpfx" | "propaccount" | "tradeify") => {
    if (!project) return;
    const sample = COMPETITOR_SAMPLE_CSVS[key];
    loadCsv(project.id, sample.csv, sample.fileName, "competitor_preset");
  };

  const handlePullSftpDrop = () => {
    if (!project) return;
    loadCsv(
      project.id,
      MIGRATION_SAMPLE_CSV,
      `sftp-drop-${new Date().toISOString().slice(0, 10)}.csv`,
      "sftp_s3",
    );
  };

  const exportCsvTemplate = () => {
    triggerBrowserDownload(
      "pfaas-canonical-28-trader-template.csv",
      "\uFEFF" + `${MIGRATION_TEMPLATE_HEADERS.map(formatCsvCell).join(",")}\r\n`,
      "text/csv;charset=utf-8;",
    );
  };

  const exportXlsxTemplate = async () => {
    const bytes = await buildXlsxUint8Array([
      {
        name: "Traders_Canonical_28",
        headers: MIGRATION_TEMPLATE_HEADERS,
        rows: [
          [
            "trd-example-01",
            "EXT-1001",
            "Elena Althaus",
            "elena@example.com",
            "+49-151-555-0192",
            "DE",
            "active",
            "2025-01-15",
            "MT5-501204",
            "MT5",
            "Alpha-MT5-Live02",
            "100K-2STEP",
            "funded",
            "active",
            100000,
            106200,
            106850,
            4800,
            9500,
            62,
            6200,
            61.3,
            "IB-2044",
            4500,
            "approved",
            "W-8BEN Verified",
            "Signed",
            "VIP Platinum",
          ],
        ],
      },
    ]);
    triggerBrowserDownload(
      "pfaas-canonical-28-trader-template.xlsx",
      bytes,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
  };

  const updateScope = (key: keyof TenantMigration["scope"], checked: boolean) => {
    if (!project) return;
    const scope = { ...project.scope, [key]: checked };
    if (key === "accountSnapshots" && !checked) scope.tradingSummary = false;
    const rows = computeNormalized(
      project.sourceRows,
      project.fieldMapping,
      scope,
      project.importMode ?? importMode,
      project.rows,
    );
    updateProject(
      { scope, rows, dryRun: null, status: project.status === "completed" ? "completed" : "draft" },
      "Migration scope updated",
      `${key}: ${checked ? "included" : "excluded"}`,
    );
  };

  const updateMapping = (field: MigrationField, header: string) => {
    if (!project) return;
    const fieldMapping = { ...project.fieldMapping };
    if (header === "not-mapped") delete fieldMapping[field];
    else fieldMapping[field] = header;
    const rows = computeNormalized(
      project.sourceRows,
      fieldMapping,
      project.scope,
      project.importMode ?? importMode,
      project.rows,
    );
    updateProject({ fieldMapping, rows, dryRun: null });
  };

  const applySavedPreset = (presetId: string) => {
    if (!project) return;
    const preset = mappingPresets.find((p) => p.id === presetId);
    if (!preset) return;
    const headerSet = new Set(project.sourceHeaders);
    const filteredMapping: Partial<Record<MigrationField, string>> = {};
    let matched = 0;
    for (const [field, col] of Object.entries(preset.mapping)) {
      if (col && headerSet.has(col)) {
        filteredMapping[field as MigrationField] = col;
        matched += 1;
      }
    }
    const finalMapping = matched > 0 ? filteredMapping : { ...project.fieldMapping, ...preset.mapping };
    const rows = computeNormalized(
      project.sourceRows,
      finalMapping,
      project.scope,
      project.importMode ?? importMode,
      project.rows,
    );
    updateProject(
      { fieldMapping: finalMapping, rows, dryRun: null },
      "Applied mapping preset",
      `Applied "${preset.name}" (${matched} exact header matches)`,
    );
    toast({
      title: `Preset "${preset.name}" applied`,
      description: `${matched} header(s) matched directly in the uploaded file.`,
    });
  };

  const handleSaveCurrentPreset = () => {
    if (!project || !newPresetName.trim()) return;
    saveMappingPreset({
      name: newPresetName.trim(),
      provider: project.sourceProvider,
      description: `Saved from ${project.name} (${Object.keys(project.fieldMapping).length} mapped fields)`,
      mapping: project.fieldMapping,
    });
    setNewPresetName("");
    toast({
      title: "Mapping preset saved",
      description: `Saved "${newPresetName.trim()}" for future recurring imports.`,
    });
  };

  const updateRowAction = (rowId: string, action: MigrationRow["action"]) => {
    if (!project) return;
    const selectedRow = project.rows.find((row) => row.id === rowId);
    if (!selectedRow || ((action === "link" || action === "upsert") && !selectedRow.targetUserId)) {
      return;
    }
    updateProject({
      rows: project.rows.map((row) => {
        if (
          row.id !== rowId &&
          (action === "skip" || row.email.toLowerCase() !== selectedRow.email.toLowerCase())
        ) {
          return row;
        }
        return { ...row, action };
      }),
      dryRun: null,
      status: project.status === "completed" ? "completed" : "draft",
    });
  };

  const bulkSetMatchesAction = (targetAction: "link" | "upsert") => {
    if (!project) return;
    let count = 0;
    const nextRows = project.rows.map((row) => {
      if (row.targetUserId && row.action !== targetAction) {
        count += 1;
        return { ...row, action: targetAction };
      }
      return row;
    });
    updateProject(
      { rows: nextRows, dryRun: null, status: project.status === "completed" ? "completed" : "draft" },
      targetAction === "upsert" ? "Bulk upserted matching traders" : "Bulk linked existing users",
      `${count} matching row(s) set to ${targetAction}.`,
    );
    toast({
      title: targetAction === "upsert" ? "Upsert applied to matches" : "Linked matching users",
      description: `${count} row(s) updated.`,
    });
  };

  const bulkSkipAllInvalid = () => {
    if (!project) return;
    let skipped = 0;
    const nextRows = project.rows.map((row) => {
      if (row.action !== "skip" && unresolvedMigrationIssues(row, project.rows).length > 0) {
        skipped += 1;
        return { ...row, action: "skip" as const };
      }
      return row;
    });
    updateProject(
      { rows: nextRows, dryRun: null, status: project.status === "completed" ? "completed" : "draft" },
      "Bulk skipped invalid rows",
      `${skipped} invalid or sanctioned row(s) marked Skip.`,
    );
    toast({
      title: "Skipped invalid rows",
      description: `${skipped} row(s) with unresolved issues or sanctions skipped.`,
    });
  };

  const exportErrorReportCsv = () => {
    if (!project) return;
    const csv = buildMigrationErrorReportCsv(project.rows);
    const filename = `${project.id}-error-report.csv`;
    triggerBrowserDownload(filename, "\uFEFF" + csv, "text/csv;charset=utf-8;");
    recordAudit({
      action: "Exported migration error report",
      entity: "tenant-migration",
      entityId: project.id,
      module: "trading",
      severity: "info",
      summary: `Downloaded ${filename} with _error_reason diagnostics`,
    });
    toast({
      title: "Error report CSV downloaded",
      description: `Fix rows in ${filename} and re-upload cleanly.`,
    });
  };

  const exportBatchInviteLinksCsv = () => {
    if (!project) return;
    const pendingProfiles = profiles.filter((p) => p.inviteStatus === "pending" && p.inviteToken);
    const lines = [
      ["Full Name", "Email", "Linked Existing", "Legacy Accounts", "Invite Link"],
      ...pendingProfiles.map((p) => [
        p.fullName,
        p.email,
        p.linkedToExisting ? "Yes" : "No",
        String(p.legacyAccounts.length),
        inviteUrl(p.inviteToken),
      ]),
    ]
      .map((r) => r.map(formatCsvCell).join(","))
      .join("\r\n");
    triggerBrowserDownload(`${project.id}-invite-links.csv`, "\uFEFF" + lines, "text/csv;charset=utf-8;");
    recordAudit({
      action: "Exported migration invite links",
      entity: "tenant-migration",
      entityId: project.id,
      module: "trading",
      severity: "warning",
      summary: `Exported ${pendingProfiles.length} invite URL(s) for ${project.name}`,
    });
    toast({
      title: "Batch invite links exported",
      description: `${pendingProfiles.length} formula-safe invite URL(s) exported.`,
    });
  };

  const copyInvite = async (email: string, token: string) => {
    const url = inviteUrl(token);
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: "Invite link copied", description: `Ready to send to ${email}.` });
    } catch {
      toast({ title: `Migration invite for ${email}`, description: url });
    }
  };

  const startDryRun = () => {
    if (!project) return;
    const validRows = project.rows.filter(
      (row) => row.action !== "skip" && unresolvedMigrationIssues(row, project.rows).length === 0,
    );
    const conflictEmails = new Set(
      project.rows
        .filter((row) => row.issues.some((issue) => issue.includes("already belongs")))
        .map((row) => row.email.toLowerCase()),
    );
    const dryRun = {
      newUsers: countMigrationUsers(validRows.filter((r) => r.action === "include")),
      linkedUsers: countLinkedMigrationUsers(validRows),
      accountSnapshots: project.scope.accountSnapshots
        ? validRows.filter((row) => row.accountId).length
        : 0,
      skippedRows: project.rows.length - validRows.length,
      conflictEmails: conflictEmails.size,
      invalidRows: project.rows.filter(
        (row) => row.action !== "skip" && unresolvedMigrationIssues(row, project.rows).length > 0,
      ).length,
      runAt: new Date().toISOString(),
    };
    if (!dryRun.newUsers && !dryRun.linkedUsers) {
      toast({
        title: "No eligible user records",
        description: "Include, upsert, or link at least one valid row before running a dry run.",
        variant: "destructive",
      });
      return;
    }
    updateProject(
      { dryRun, status: "ready", step: 4 },
      "Migration dry run completed",
      `${dryRun.newUsers} new · ${countUpsertMigrationUsers(validRows)} upsert · ${dryRun.linkedUsers} linked · ${dryRun.accountSnapshots} snapshots · ${dryRun.skippedRows} skipped`,
      "info",
    );
    toast({
      title: "Dry run complete",
      description: `${dryRun.newUsers} new, ${dryRun.linkedUsers} linked/upserted, ${dryRun.accountSnapshots} snapshots ready.`,
    });
  };

  const startCutover = () => {
    if (!project || !canWrite || !cutoverGovernance.canExecute) {
      return;
    }
    const rollbackUntil = new Date(Date.now() + 30 * 86_400_000).toISOString();
    updateProject(
      {
        status: "running",
        progressPct: 0,
        progressMessage: `Cutover queued (throttle ${throttleRate} invites/min${suppressInvites ? ", invites suppressed" : ""}).`,
        throttleRatePerMin: throttleRate,
        suppressInvites,
        rollbackExpiresAt: rollbackUntil,
        step: 5,
      },
      "Migration cutover started",
      `Mode=${project.importMode ?? importMode}, throttle=${throttleRate}/min, suppressInvites=${suppressInvites}`,
      "warning",
    );
  };

  const enqueueAsyncWorkerJob = async () => {
    if (!project) return;
    const included = project.rows.filter(
      (row) => row.action !== "skip" && unresolvedMigrationIssues(row, project.rows).length === 0,
    );
    const sha256 = await computeSha256Hex(
      `${project.id}:${project.idempotencyHash ?? ""}:${included.length}`,
    );
    enqueueDataJob({
      tenantId,
      direction: "import",
      title: `${project.name} (${project.sourceProvider} · ${project.importMode ?? importMode})`,
      format: project.sourceFileName.toLowerCase().endsWith(".xlsx") ? "XLSX" : "CSV",
      totalRows: included.length,
      actor,
      piiMode: "unmasked",
      justification: `Chunked migration cutover (throttle ${throttleRate} emails/min)`,
      sha256,
      fileName: project.sourceFileName || `${project.id}.csv`,
      immediateReady: false,
    });
    recordAudit({
      action: "Queued async migration import job",
      entity: "tenant-migration",
      entityId: project.id,
      module: "trading",
      severity: "critical",
      summary: `Dispatched ${included.length} row(s) to Async Data Jobs Worker with 30-day rollback snapshot`,
    });
    toast({
      title: "Queued in Async Data Jobs Center",
      description: `${included.length} row(s) handed off with a 30-day rollback snapshot.`,
    });
    navigate("data-jobs");
  };

  const completeBatchCutover = async (
    targetProject: TenantMigration,
  ) => {
    const includedRows = targetProject.rows.filter(
      (row) => row.action !== "skip" && unresolvedMigrationIssues(row, targetProject.rows).length === 0,
    );
    const importedUsers = countMigrationUsers(includedRows.filter((r) => r.action === "include"));
    const linkedUsers = countLinkedMigrationUsers(includedRows);
    const accountSnapshots = targetProject.scope.accountSnapshots
      ? includedRows.filter((row) => row.accountId).length
      : 0;
    let inviteTokens: Record<string, string>;
    try {
      inviteTokens = Object.fromEntries(
        [...new Set(includedRows.map((row) => row.email.trim().toLowerCase()))]
          .filter(Boolean)
          .map((email) => [email, createInviteToken()]),
      );
    } catch (error) {
      toast({
        title: "Secure invitation links could not be created",
        description:
          error instanceof Error ? error.message : "Use a secure browser context and retry.",
        variant: "destructive",
      });
      return;
    }
    const reconciliation = {
      sourceUsers: importedUsers + linkedUsers,
      importedUsers,
      linkedUsers,
      accountSnapshots,
      skippedRows: targetProject.rows.length - includedRows.length,
      unmatchedRows: 0,
      completedAt: new Date().toISOString(),
    };
    const completedProject = updateProject(
      {
        status: "completed",
        progressPct: 100,
        progressMessage: suppressInvites
          ? "Cutover completed. Invitations held (suppressed by operator)."
          : "Cutover completed. Throttled invitations ready for dispatch.",
        reconciliation,
        inviteTokens,
        sourceRows: [],
        step: 6,
      },
      "Migration cutover completed",
      `${importedUsers} created · ${countUpsertMigrationUsers(includedRows)} upserted · ${linkedUsers} linked · ${accountSnapshots} snapshots${opsRecord.secondApproverName.trim() ? ` · Checker: ${opsRecord.secondApproverName.trim()}` : ""}${opsRecord.changeTicketRef.trim() ? ` · Ticket: ${opsRecord.changeTicketRef.trim()}` : ""}`,
      "critical",
    );
    if (!completedProject) return;

    const sha256 = await computeSha256Hex(`${targetProject.id}:${reconciliation.completedAt}`);
    enqueueDataJob({
      tenantId,
      direction: "import",
      title: `${targetProject.name} — Completed Cutover Snapshot`,
      format: targetProject.sourceFileName.toLowerCase().endsWith(".xlsx") ? "XLSX" : "CSV",
      totalRows: includedRows.length,
      actor,
      piiMode: "unmasked",
      justification: `Completed migration (${targetProject.importMode ?? importMode})`,
      sha256,
      fileName: targetProject.sourceFileName || `${targetProject.id}.csv`,
      immediateReady: true,
    });

    toast({
      title: "Cutover complete",
      description: `${importedUsers + linkedUsers} trader record(s) committed and audited.`,
    });
  };

  const processBatch = async () => {
    if (!project || !canWrite || project.status !== "running") return;
    const nextProgress = Math.min(100, project.progressPct + 25);
    const messages = [
      "Creating new identities and applying non-clobbering upserts.",
      "Recording canonical 28-field historical account snapshots.",
      suppressInvites
        ? "Invite dispatch suppressed by operator toggle."
        : `Preparing throttled invitations (${throttleRate} emails/min).`,
      "Sealing 30-day rollback snapshot and verifying totals.",
    ];
    if (nextProgress < 100) {
      updateProject({
        progressPct: nextProgress,
        progressMessage:
          messages[Math.min(Math.floor(nextProgress / 25) - 1, messages.length - 1)],
      });
      return;
    }
    await completeBatchCutover(project);
  };

  const runAllRemainingBatches = async () => {
    if (!project || !canWrite || project.status !== "running") return;
    await completeBatchCutover(project);
  };

  const rollback = () => {
    if (!project || !canWrite || !isRollbackPhraseValid(rollbackPhrase)) return;
    const claimedCount = listMigratedTraderProfiles(project.tenantId).filter(
      (profile) => profile.migrationId === project.id && profile.inviteStatus === "claimed",
    ).length;
    if (claimedCount) {
      setRollbackBlocked(true);
      setRollbackOpen(false);
      setRollbackPhrase("");
      return;
    }
    const updated = updateProject(
      {
        status: "rolled-back",
        progressPct: 0,
        progressMessage: "Imported records rolled back using 30-day snapshot; source unchanged.",
        step: 5,
        sourceRows: [],
        sourceHeaders: [],
        fieldMapping: {},
        rows: [],
        sourceFileName: "",
      },
      "Migration rolled back",
      "Rolled back cleanly within 30-day snapshot window; zero claimed invites.",
      "critical",
    );
    if (!updated) return;
    setRollbackOpen(false);
    setRollbackPhrase("");
    toast({
      title: "Migration rolled back",
      description: "Imported records removed and recorded in the global audit log.",
    });
  };

  const projectRows = project?.rows ?? [];
  const opsRecord = useMemo(
    () => getMigrationOpsRecord(project?.id ?? ""),
    [project?.id, opsVersion],
  );
  const acknowledgedAnomalySet = useMemo(
    () => new Set(opsRecord.acknowledgedAnomalyIds),
    [opsRecord.acknowledgedAnomalyIds],
  );
  const crosswalkSources = useMemo(
    () => extractCrosswalkSources(projectRows),
    [projectRows],
  );
  const crosswalkCoverage = useMemo(
    () =>
      evaluateCrosswalkCoverage(
        crosswalkSources.skus,
        crosswalkSources.servers,
        opsRecord.planCrosswalk,
        opsRecord.serverCrosswalk,
        targetServerOptions,
      ),
    [
      crosswalkSources.skus,
      crosswalkSources.servers,
      opsRecord.planCrosswalk,
      opsRecord.serverCrosswalk,
      targetServerOptions,
    ],
  );
  const cohortSummary = useMemo(
    () =>
      analyzeMigrationCohort(projectRows, {
        planMap: opsRecord.planCrosswalk,
        serverMap: opsRecord.serverCrosswalk,
        targetServers: targetServerOptions,
        acknowledgedAnomalyIds: acknowledgedAnomalySet,
      }),
    [
      projectRows,
      opsRecord.planCrosswalk,
      opsRecord.serverCrosswalk,
      targetServerOptions,
      acknowledgedAnomalySet,
    ],
  );
  const anomaliesByRowId = useMemo(() => {
    const map = new Map<string, MigrationAnomaly[]>();
    for (const anomaly of cohortSummary.anomalies) {
      const list = map.get(anomaly.rowId) ?? [];
      list.push(anomaly);
      map.set(anomaly.rowId, list);
    }
    return map;
  }, [cohortSummary.anomalies]);
  const anomalyRowIds = useMemo(
    () => new Set(anomaliesByRowId.keys()),
    [anomaliesByRowId],
  );
  const filteredValidationRows = useMemo(
    () =>
      filterMigrationValidationRows(projectRows, {
        filter: validationFilter,
        query: validationQuery,
        unresolvedFn: unresolvedMigrationIssues,
        anomalyRowIds,
      }),
    [projectRows, validationFilter, validationQuery, anomalyRowIds],
  );

  const includedRows = projectRows.filter((row) => row.action !== "skip");
  const blockingRows = includedRows.filter(
    (row) => unresolvedMigrationIssues(row, projectRows).length > 0,
  );
  const sanctionedRows = projectRows.filter((r) => Boolean(r.sanctionFlag));
  const upsertCount = projectRows.filter(
    (r) => r.action === "upsert" || r.action === "link",
  ).length;
  const skippedCount = projectRows.length - includedRows.length;
  const eligibleRows = includedRows.filter(
    (row) => unresolvedMigrationIssues(row, projectRows).length === 0,
  );
  const totalMigratedBalance = eligibleRows.reduce(
    (sum, row) => sum + (Number(row.balance) || 0),
    0,
  );
  const totalFundedAccounts = eligibleRows.filter((row) =>
    (row.challengePhase ?? "").toLowerCase().includes("funded"),
  ).length;
  const cutoverGovernance = useMemo(
    () =>
      evaluateCutoverGovernance({
        fundedAccounts: totalFundedAccounts,
        totalMigratedBalanceUsd: totalMigratedBalance,
        eligibleRowCount: eligibleRows.length,
        currentOperatorName: actor,
        secondApproverName: opsRecord.secondApproverName,
        changeTicketRef: opsRecord.changeTicketRef,
        typedConfirmation: typedCutoverPhrase,
        acks: cutoverAcks,
        unacknowledgedCriticalAnomalies: cohortSummary.unacknowledgedCriticalCount,
      }),
    [
      totalFundedAccounts,
      totalMigratedBalance,
      eligibleRows.length,
      actor,
      opsRecord.secondApproverName,
      opsRecord.changeTicketRef,
      typedCutoverPhrase,
      cutoverAcks,
      cohortSummary.unacknowledgedCriticalCount,
    ],
  );
  const profiles = project
    ? listMigratedTraderProfiles(project.tenantId).filter(
        (profile) => profile.migrationId === project.id,
      )
    : [];
  const claimedProfilesCount = profiles.filter((p) => p.inviteStatus === "claimed").length;
  const pendingProfilesCount = profiles.filter((p) => p.inviteStatus === "pending").length;
  const inviteClaimRatePct =
    profiles.length === 0 ? 0 : Math.round((claimedProfilesCount / profiles.length) * 100);
  const filteredProfiles = useMemo(() => {
    const q = inviteQuery.trim().toLowerCase();
    return profiles.filter((profile) => {
      if (inviteFilter !== "all" && profile.inviteStatus !== inviteFilter) return false;
      if (!q) return true;
      return `${profile.fullName} ${profile.email}`.toLowerCase().includes(q);
    });
  }, [profiles, inviteFilter, inviteQuery]);

  const handleAutoMatchCrosswalks = () => {
    if (!project || !canWrite) return;
    const planMatches = suggestPlanCrosswalk(crosswalkSources.skus, targetPlanOptions);
    const serverMatches = suggestServerCrosswalk(crosswalkSources.servers, targetServerOptions);
    applyPlanCrosswalkBatch(project.id, planMatches);
    applyServerCrosswalkBatch(project.id, serverMatches);
    recordAudit({
      action: "Auto-matched migration crosswalks",
      entity: "tenant-migration",
      entityId: project.id,
      module: "trading",
      severity: "info",
      summary: `Auto-matched ${Object.keys(planMatches).length} plan SKU(s) and ${Object.keys(serverMatches).length} broker server(s)`,
    });
    toast({
      title: "Crosswalks auto-matched",
      description: `Matched ${Object.keys(planMatches).length} SKU(s) and ${Object.keys(serverMatches).length} broker server(s).`,
    });
  };

  const handleExportCrosswalkCsv = () => {
    if (!project || !canExport) return;
    const rows = buildCrosswalkAuditCsvRows(
      crosswalkSources.skus,
      crosswalkSources.servers,
      opsRecord.planCrosswalk,
      opsRecord.serverCrosswalk,
      targetPlanOptions,
      targetServerOptions,
    );
    if (!rows.length) {
      toast({
        title: "No crosswalk items to export",
        description: "Map challenge plan IDs or broker servers first.",
      });
      return;
    }
    exportToCsv(`${project.id}-crosswalk-audit`, rows);
    recordAudit({
      action: "Exported migration crosswalk audit",
      entity: "tenant-migration",
      entityId: project.id,
      module: "trading",
      severity: "info",
      summary: `Exported ${rows.length} SKU/server crosswalk row(s) for ${project.name}`,
    });
    toast({ title: "Crosswalk audit CSV downloaded" });
  };

  const handleExportReconciliationCertificateJson = () => {
    if (!project || !project.reconciliation || !canExport) return;
    const certificate = buildReconciliationCertificate({
      projectId: project.id,
      projectName: project.name,
      tenantId,
      tenantName,
      sourceProvider: project.sourceProvider,
      idempotencyHash: project.idempotencyHash ?? "—",
      completedAt: project.reconciliation.completedAt,
      operatorName: actor,
      secondApproverName: opsRecord.secondApproverName,
      changeTicketRef: opsRecord.changeTicketRef,
      summary: cohortSummary,
      coverage: crosswalkCoverage,
      planMap: opsRecord.planCrosswalk,
      serverMap: opsRecord.serverCrosswalk,
      reconciliation: {
        sourceUsers: project.reconciliation.sourceUsers,
        importedUsers: project.reconciliation.importedUsers,
        linkedUsers: project.reconciliation.linkedUsers ?? 0,
        accountSnapshots: project.reconciliation.accountSnapshots,
        skippedRows: project.reconciliation.skippedRows,
        unmatchedRows: project.reconciliation.unmatchedRows,
      },
      inviteStats: {
        total: profiles.length,
        claimed: claimedProfilesCount,
        pending: pendingProfilesCount,
        claimRatePct: inviteClaimRatePct,
      },
    });
    triggerBrowserDownload(
      `${project.id}-reconciliation-certificate.json`,
      JSON.stringify(certificate, null, 2),
      "application/json;charset=utf-8;",
    );
    recordAudit({
      action: "Exported reconciliation certificate JSON",
      entity: "tenant-migration",
      entityId: project.id,
      module: "trading",
      severity: "info",
      summary: `Exported signed JSON reconciliation certificate for ${project.name}`,
    });
    toast({ title: "Reconciliation certificate exported (JSON)" });
  };
  const mappedHeaders = project ? Object.values(project.fieldMapping).filter(Boolean) : [];
  const hasDuplicateMappings = new Set(mappedHeaders).size !== mappedHeaders.length;
  const canMap =
    !!project?.fieldMapping.fullName &&
    !!project.fieldMapping.email &&
    !hasDuplicateMappings;
  const canValidate = eligibleRows.length > 0 && blockingRows.length === 0;
  const step = project?.step ?? 0;

  const groupedFields = useMemo(
    () => ({
      identity: MIGRATION_FIELDS.filter((f) => f.group === "identity"),
      account: MIGRATION_FIELDS.filter((f) => f.group === "account"),
      performance: MIGRATION_FIELDS.filter((f) => f.group === "performance"),
      compliance: MIGRATION_FIELDS.filter((f) => f.group === "compliance"),
    }),
    [],
  );

  return (
    <Page>
      <PageHeader
        title="Trader Migration & Bulk Import Center"
        description="Canonical 28-field CSV/XLSX/JSON ingress, read-only Broker API pull, idempotent Upsert diffing, geo-sanction validation, and audited cutover up to 500,000 rows."
        icon={History}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => navigate("data-jobs")}>
              <Layers className="me-1.5 h-4 w-4" /> Data Jobs Queue
            </Button>
            {projects.length > 0 && canWrite && (
              <Button size="sm" onClick={() => setCreateOpen((open) => !open)}>
                <UserRoundPlus className="me-1.5 h-4 w-4" /> New migration
              </Button>
            )}
          </div>
        }
      />
      <PageContent className="space-y-5">
        {!canWrite && (
          <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-50/70 p-3.5 text-sm dark:bg-amber-950/20">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <div className="space-y-0.5">
              <p className="font-semibold text-amber-900 dark:text-amber-200">
                Read-only migration access
              </p>
              <p className="text-xs text-muted-foreground">
                Your current role does not hold <code className="font-mono">account.write</code> permission. You can inspect crosswalks, validation anomalies, and reconciliation history, while creating batches, editing mappings, executing cutovers, and rollbacks are disabled.
              </p>
            </div>
          </div>
        )}
        <div className="flex items-start gap-3 rounded-lg border border-emerald-500/30 bg-emerald-50/50 p-4 text-sm dark:bg-emerald-950/20">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
          <div className="space-y-1">
            <p className="font-semibold">
              Enterprise Portability &amp; Global Audit Active (Cap: {MAX_MIGRATION_ROWS.toLocaleString()} rows · Async Worker &gt; {ASYNC_MIGRATION_THRESHOLD.toLocaleString()} rows)
            </p>
            <p className="text-xs text-muted-foreground">
              Every source load, dry run, cutover, and 30-day snapshot rollback emits an entry to the global Audit Log. Geo-sanction checks enforce active KYC blocked countries ({blockedCountries.join(", ") || "None"}). Passwords and broker credentials are never imported.
            </p>
          </div>
        </div>

        {createOpen && (
          <Card>
            <CardHeader>
              <CardTitle>Start a migration or bulk import plan</CardTitle>
              <CardDescription>
                Choose your source provider and import write mode (Create New, Upsert, or Link Accounts Only).
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="migration-name">Plan name</Label>
                <Input
                  id="migration-name"
                  value={draftName}
                  onChange={(event) => setDraftName(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="migration-provider">Source provider / broker</Label>
                <Input
                  id="migration-provider"
                  placeholder="FPFX Tech, MT5 Manager, PropAccount..."
                  value={draftProvider}
                  onChange={(event) => setDraftProvider(event.target.value)}
                />
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <Button disabled={!canWrite} onClick={() => createProject(false)}>Create draft</Button>
                <Button disabled={!canWrite} variant="outline" onClick={() => createProject(true)}>
                  Load 28-field sample
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {!projects.length && !createOpen ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
              <div className="rounded-full bg-muted p-3">
                <Users className="h-6 w-6 text-muted-foreground" />
              </div>
              <div>
                <h2 className="font-semibold">No migration plans yet</h2>
                <p className="mt-1 max-w-lg text-sm text-muted-foreground">
                  Import traders via CSV/XLSX/JSON, pull directly from read-only MT5/cTrader/Match-Trader/TradeLocker/DXTrade APIs, or load a competitor preset (FPFX, PropAccount, Tradeify).
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <Button disabled={!canWrite} onClick={() => setCreateOpen(true)}>Start migration</Button>
                <Button
                  disabled={!canWrite}
                  variant="outline"
                  onClick={() => {
                    setDraftName("FPFX Canonical 28-Field Import");
                    setDraftProvider("FPFX Tech");
                    createProject(true);
                  }}
                >
                  Quick-start 28-field sample
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : project ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Select value={project.id} onValueChange={setSelectedId}>
                  <SelectTrigger aria-label="Select migration plan" className="h-9 max-w-sm text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {projects.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.name} · {resolveProjectStatus(item)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <StatusBadge
                  tone={
                    project.status === "completed"
                      ? "success"
                      : project.status === "running"
                      ? "warning"
                      : project.status === "rolled-back"
                      ? "danger"
                      : "muted"
                  }
                >
                  {resolveProjectStatus(project)}
                </StatusBadge>
                {project.idempotencyHash && (
                  <Badge variant="outline" className="font-mono text-[11px]">
                    Idempotency: {project.idempotencyHash}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {project.sourceProvider} · Mode:{" "}
                <strong className="uppercase">{project.importMode ?? importMode}</strong> · Updated{" "}
                {new Date(project.updatedAt).toLocaleString()}
              </p>
            </div>

            <div className="grid gap-5 xl:grid-cols-[250px_minmax(0,1fr)]">
              <Card className="h-fit">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Migration workflow</CardTitle>
                  <CardDescription>{project.name}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-1">
                  {STEPS.map((label, index) => {
                    const complete =
                      index < step || (project.status === "completed" && index < 6);
                    const active = index === step;
                    return (
                      <button
                        key={label}
                        type="button"
                        disabled={
                          index > step ||
                          project.status === "rolled-back" ||
                          (project.status === "completed" && index < 5)
                        }
                        onClick={() => updateProject({ step: index })}
                        className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-start text-sm transition ${
                          active
                            ? "bg-primary/10 font-semibold text-primary"
                            : "text-muted-foreground hover:bg-muted"
                        } disabled:cursor-not-allowed disabled:opacity-50`}
                      >
                        {complete ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        ) : active ? (
                          <CircleDashed className="h-4 w-4 text-primary" />
                        ) : (
                          <span className="w-4 text-center text-xs">{index + 1}</span>
                        )}
                        {label}
                      </button>
                    );
                  })}
                </CardContent>
              </Card>

              <div className="space-y-5">
                {/* STEP 0: PLAN & IMPORT MODE */}
                {step === 0 && (
                  <Card>
                    <CardHeader>
                      <CardTitle>1. Plan scope, write mode &amp; invite throttling</CardTitle>
                      <CardDescription>
                        Configure write semantics (Create New vs Upsert vs Link Accounts Only) and safe invite dispatch controls.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      <div className="grid gap-4 md:grid-cols-2">
                        <div className="space-y-2">
                          <Label htmlFor="project-name">Plan name</Label>
                          <Input
                            id="project-name"
                            value={planNameDraft}
                            onChange={(event) => setPlanNameDraft(event.target.value)}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="source-provider">Source provider</Label>
                          <Input
                            id="source-provider"
                            value={planProviderDraft}
                            onChange={(event) => setPlanProviderDraft(event.target.value)}
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Write Semantics / Import Mode
                        </Label>
                        <div className="grid gap-2 md:grid-cols-3">
                          {(
                            [
                              {
                                id: "create_only",
                                title: "Create New Only",
                                desc: "Flags existing tenant emails as conflicts; never mutates existing traders.",
                              },
                              {
                                id: "upsert",
                                title: "Upsert / Update Existing",
                                desc: "Matches by email or trader_id; merges non-empty fields with per-field diff preview.",
                              },
                              {
                                id: "link_only",
                                title: "Link Trading Accounts Only",
                                desc: "Attaches broker accounts to existing traders; skips unknown emails.",
                              },
                            ] as const
                          ).map((mode) => (
                            <button
                              key={mode.id}
                              type="button"
                              onClick={() => setImportMode(mode.id)}
                              className={`rounded-lg border p-3 text-start transition cursor-pointer ${
                                importMode === mode.id
                                  ? "border-emerald-600 bg-emerald-50/70"
                                  : "border-border hover:bg-muted/40"
                              }`}
                            >
                              <p className="text-xs font-semibold">{mode.title}</p>
                              <p className="mt-1 text-[11px] text-muted-foreground">
                                {mode.desc}
                              </p>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid gap-3 md:grid-cols-2">
                        {(
                          [
                            [
                              "traderProfiles",
                              "Trader profiles & CRM identity",
                              "Name, email, phone, ISO-2 country, IB code, VIP tier, and invite token.",
                            ],
                            [
                              "accountSnapshots",
                              "Trading account & drawdown state",
                              "Platform, broker server, plan SKU, initial/current balance, equity, daily & max DD buffers.",
                            ],
                            [
                              "tradingSummary",
                              "Performance & payout totals",
                              "Closed trades, total P&L, win rate %, and lifetime payouts USD.",
                            ],
                            [
                              "kycStatus",
                              "Compliance, KYC & tax metadata",
                              "KYC verification state, W-8BEN/W-9 tax status, and funded contract seal.",
                            ],
                          ] as const
                        ).map(([key, title, description]) => (
                          <label key={key} className="flex gap-3 rounded-lg border p-3">
                            <Checkbox
                              checked={project.scope[key]}
                              onCheckedChange={(checked) => updateScope(key, checked === true)}
                              disabled={
                                key === "traderProfiles" ||
                                (key === "tradingSummary" && !project.scope.accountSnapshots)
                              }
                            />
                            <span className="space-y-1">
                              <span className="block text-sm font-medium">{title}</span>
                              <span className="block text-xs text-muted-foreground">
                                {description}
                              </span>
                            </span>
                          </label>
                        ))}
                      </div>

                      <div className="grid gap-4 rounded-lg border bg-muted/20 p-3.5 md:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="throttle-rate" className="text-xs">
                            Invite Email Throttle Rate (emails / min)
                          </Label>
                          <Input
                            id="throttle-rate"
                            type="number"
                            min={50}
                            max={5000}
                            value={throttleRate}
                            onChange={(e) => setThrottleRate(Math.max(50, Number(e.target.value) || 500))}
                            className="h-8 font-mono text-xs"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="text-xs font-medium">Suppress Invite Emails</p>
                            <p className="text-[11px] text-muted-foreground">
                              Stage accounts silently without notifying traders during testing
                            </p>
                          </div>
                          <Switch
                            checked={suppressInvites}
                            onCheckedChange={setSuppressInvites}
                          />
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <Button
                          disabled={!planNameDraft.trim() || !planProviderDraft.trim()}
                          onClick={() =>
                            updateProject(
                              {
                                name: planNameDraft.trim(),
                                sourceProvider: planProviderDraft.trim(),
                                importMode,
                                throttleRatePerMin: throttleRate,
                                suppressInvites,
                                step: 1,
                              },
                              "Migration plan confirmed",
                              `Mode=${importMode}, throttle=${throttleRate}/min, suppressInvites=${suppressInvites}`,
                              "info",
                            )
                          }
                        >
                          Continue to source ingress <ArrowRight className="ms-2 h-4 w-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* STEP 1: MULTI-CHANNEL SOURCE INGRESS (Tickets 5 & 9) */}
                {step === 1 && (
                  <Card>
                    <CardHeader>
                      <CardTitle>2. Source data ingress</CardTitle>
                      <CardDescription>
                        Upload CSV/XLSX/JSON files, pull read-only cohorts directly from MT5/cTrader/Match-Trader/TradeLocker/DXTrade, load competitor presets, or configure SFTP/S3 drop.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      <div className="flex flex-wrap gap-2 border-b pb-3">
                        {(
                          [
                            { id: "file_upload", label: "CSV / XLSX / JSON", icon: FileUp },
                            { id: "broker_api", label: "Live Broker API Pull", icon: Server },
                            { id: "competitor_preset", label: "Competitor Presets", icon: Sparkles },
                            { id: "sftp_s3", label: "SFTP / S3 Drop", icon: CloudDownload },
                          ] as const
                        ).map((t) => {
                          const Icon = t.icon;
                          return (
                            <Button
                              key={t.id}
                              size="sm"
                              variant={ingressTab === t.id ? "default" : "outline"}
                              onClick={() => setIngressTab(t.id)}
                            >
                              <Icon className="me-1.5 h-3.5 w-3.5" /> {t.label}
                            </Button>
                          );
                        })}
                      </div>

                      {ingressTab === "file_upload" && (
                        <div className="space-y-4">
                          <label className="flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed bg-muted/20 p-5 text-center hover:bg-muted/40">
                            <FileSpreadsheet className="h-7 w-7 text-emerald-700" />
                            <span className="font-medium">
                              Drop or browse CSV, Excel (.xlsx), JSON, or JSONL
                            </span>
                            <span className="text-xs text-muted-foreground">
                              Up to {MAX_MIGRATION_ROWS.toLocaleString()} rows per batch · Files &gt; {ASYNC_MIGRATION_THRESHOLD.toLocaleString()} rows execute via chunked async worker
                            </span>
                            <input
                              type="file"
                              disabled={!canWrite}
                              accept=".csv,.xlsx,.json,.jsonl,text/csv,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                              className="sr-only"
                              onChange={(event) => void uploadSource(event.target.files?.[0])}
                            />
                          </label>
                          <div className="flex flex-wrap gap-2">
                            <Button variant="outline" size="sm" onClick={exportCsvTemplate}>
                              <ArrowDownToLine className="me-1.5 h-3.5 w-3.5" /> 28-Field CSV Template
                            </Button>
                            <Button variant="outline" size="sm" onClick={() => void exportXlsxTemplate()}>
                              <FileSpreadsheet className="me-1.5 h-3.5 w-3.5" /> 28-Field XLSX Template
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={!canWrite}
                              onClick={() =>
                                loadCsv(
                                  project.id,
                                  MIGRATION_SAMPLE_CSV,
                                  "fpfx-canonical-28-sample.csv",
                                  "file_upload",
                                )
                              }
                            >
                              Load 28-Field Sample
                            </Button>
                          </div>
                        </div>
                      )}

                      {ingressTab === "broker_api" && (
                        <div className="space-y-4 rounded-xl border bg-muted/20 p-4">
                          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                            {BROKER_CONNECTORS.map((conn) => (
                              <button
                                key={conn.id}
                                type="button"
                                onClick={() => handleBrokerConnectorChange(conn.id)}
                                className={`rounded-lg border p-3 text-start text-xs transition cursor-pointer ${
                                  brokerConnector === conn.id
                                    ? "border-emerald-600 bg-emerald-50/70 font-semibold"
                                    : "border-border bg-card hover:bg-muted/50"
                                }`}
                              >
                                <p>{conn.name}</p>
                                <p className="mt-0.5 text-[10px] font-normal text-muted-foreground">
                                  {conn.protocol}
                                </p>
                              </button>
                            ))}
                          </div>
                          <div className="grid gap-3 md:grid-cols-2">
                            <div className="space-y-1.5">
                              <Label className="text-xs">Read-Only Broker Endpoint</Label>
                              <Input
                                value={brokerHost}
                                onChange={(e) => setBrokerHost(e.target.value)}
                                className="h-8 font-mono text-xs"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label className="text-xs">Server Group / Account Filter</Label>
                              <Input
                                value={brokerGroup}
                                onChange={(e) => setBrokerGroup(e.target.value)}
                                className="h-8 font-mono text-xs"
                              />
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Button size="sm" variant="outline" onClick={handleTestBrokerConnection}>
                              <RefreshCw className="me-1.5 h-3.5 w-3.5" /> Test Read-Only Connection
                            </Button>
                            <Button size="sm" disabled={!canWrite} onClick={handlePullFromBroker}>
                              <Database className="me-1.5 h-3.5 w-3.5" /> Pull Live Accounts into 28-Field Pipeline
                            </Button>
                            {brokerTested && (
                              <Badge variant="secondary" className="text-[11px] text-emerald-700">
                                Handshake verified (TLS 1.3 · Read-Only)
                              </Badge>
                            )}
                          </div>
                        </div>
                      )}

                      {ingressTab === "competitor_preset" && (
                        <div className="grid gap-3 md:grid-cols-3">
                          {(["fpfx", "propaccount", "tradeify"] as const).map((key) => {
                            const item = COMPETITOR_SAMPLE_CSVS[key];
                            return (
                              <div key={key} className="flex flex-col justify-between rounded-xl border p-4">
                                <div>
                                  <Badge variant="outline" className="mb-2 text-[10px]">
                                    {item.provider}
                                  </Badge>
                                  <p className="text-sm font-semibold">{item.label}</p>
                                  <p className="mt-1 text-xs text-muted-foreground">
                                    Pre-mapped schema with automatic country ISO-2, currency, and drawdown normalization.
                                  </p>
                                </div>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="mt-4 w-full"
                                  disabled={!canWrite}
                                  onClick={() => handleLoadCompetitorPreset(key)}
                                >
                                  Load {item.provider} Snapshot
                                </Button>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {ingressTab === "sftp_s3" && (
                        <div className="space-y-4 rounded-xl border bg-muted/20 p-4">
                          <div className="grid gap-3 md:grid-cols-3">
                            <div className="space-y-1.5">
                              <Label className="text-xs">S3 Bucket / SFTP Inbound URI</Label>
                              <Input
                                value={sftpUri}
                                onChange={(e) => setSftpUri(e.target.value)}
                                className="h-8 font-mono text-xs"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label className="text-xs">Automated Polling Cadence</Label>
                              <Input
                                value={sftpCadence}
                                onChange={(e) => setSftpCadence(e.target.value)}
                                className="h-8 text-xs"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label className="text-xs">PGP Decryption Key Fingerprint</Label>
                              <Input
                                value={sftpPgpFingerprint}
                                onChange={(e) => setSftpPgpFingerprint(e.target.value)}
                                className="h-8 font-mono text-xs"
                              />
                            </div>
                          </div>
                          <Button size="sm" disabled={!canWrite} onClick={handlePullSftpDrop}>
                            <CloudDownload className="me-1.5 h-3.5 w-3.5" /> Ingest Latest Drop File Now
                          </Button>
                        </div>
                      )}

                      {fileError && (
                        <p role="alert" className="text-sm text-destructive">
                          {fileError}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-3.5 py-2.5 text-sm">
                        {project.sourceFileName ? (
                          <span>
                            Loaded <strong className="font-mono">{project.sourceFileName}</strong> ·{" "}
                            <strong className="font-mono tabular-nums">{project.sourceRows.length}</strong> row(s) ·{" "}
                            {Object.keys(project.fieldMapping).length} fields mapped
                          </span>
                        ) : (
                          <span className="text-muted-foreground">No source dataset loaded yet.</span>
                        )}
                      </div>

                      <div className="flex justify-between">
                        <Button variant="ghost" onClick={() => updateProject({ step: 0 })}>
                          <ArrowLeft className="me-2 h-4 w-4" /> Back
                        </Button>
                        <Button
                          disabled={!project.sourceRows.length}
                          onClick={() => updateProject({ step: 2 })}
                        >
                          Map 28 fields <ArrowRight className="ms-2 h-4 w-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* STEP 2: CANONICAL 28-FIELD MAPPING + PRESETS + NORMALIZATION PREVIEW */}
                {step === 2 && (
                  <Card>
                    <CardHeader>
                      <CardTitle>3. Canonical 28-field mapping &amp; normalization preview</CardTitle>
                      <CardDescription>
                        Apply saved presets or fine-tune field mapping across Identity, Account/Risk, Performance, and Compliance groups.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border bg-muted/20 p-3">
                        <div className="space-y-1">
                          <Label className="text-xs">Apply Saved Mapping Preset</Label>
                          <div className="flex flex-wrap gap-2">
                            {mappingPresets.map((p) => (
                              <Button
                                key={p.id}
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                disabled={!canWrite}
                                onClick={() => applySavedPreset(p.id)}
                              >
                                {p.name}
                              </Button>
                            ))}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Input
                            value={newPresetName}
                            onChange={(e) => setNewPresetName(e.target.value)}
                            placeholder="Save current mapping as..."
                            className="h-8 w-52 text-xs"
                          />
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={!canWrite || !newPresetName.trim()}
                            onClick={handleSaveCurrentPreset}
                          >
                            <BookmarkPlus className="me-1.5 h-3.5 w-3.5" /> Save Preset
                          </Button>
                        </div>
                      </div>

                      {/* Live value normalization preview for first row */}
                      {project.rows[0] && (
                        <div className="rounded-lg border border-sky-500/30 bg-sky-50/50 p-3 text-xs dark:bg-sky-950/20">
                          <p className="font-semibold text-sky-900 dark:text-sky-200">
                            Live Normalization Preview (Row #2 — {project.rows[0].fullName || project.rows[0].email})
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-3 font-mono text-[11px]">
                            <span>Country ISO-2: <strong>{project.rows[0].country || "—"}</strong></span>
                            <span>Joined ISO: <strong>{project.rows[0].joinedAt || "—"}</strong></span>
                            <span>Balance: <strong>{project.rows[0].balance?.toLocaleString() ?? "—"}</strong></span>
                            <span>Equity: <strong>{project.rows[0].equity?.toLocaleString() ?? "—"}</strong></span>
                            <span>Daily DD Left: <strong>{project.rows[0].dailyDdRemaining?.toLocaleString() ?? "—"}</strong></span>
                            <span>Tax Form: <strong>{project.rows[0].taxFormStatus ?? "—"}</strong></span>
                          </div>
                        </div>
                      )}

                      {(
                        [
                          ["identity", "Identity & CRM (8 fields)", groupedFields.identity],
                          ["account", "Trading Account & Risk State (11+ fields)", groupedFields.account],
                          ["performance", "Performance & Commercial (5 fields)", groupedFields.performance],
                          ["compliance", "Compliance, Tax & Segmentation (4 fields)", groupedFields.compliance],
                        ] as const
                      ).map(([groupId, groupLabel, fields]) => (
                        <div key={groupId} className="space-y-2.5">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                            {groupLabel}
                          </h3>
                          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                            {fields.map((meta) => (
                              <div key={meta.field} className="space-y-1">
                                <Label htmlFor={`map-${meta.field}`} className="text-xs">
                                  {meta.label}
                                  {meta.required && <span className="ms-1 text-destructive">*</span>}
                                </Label>
                                <Select
                                  disabled={!canWrite}
                                  value={project.fieldMapping[meta.field] ?? "not-mapped"}
                                  onValueChange={(val) => updateMapping(meta.field, val)}
                                >
                                  <SelectTrigger id={`map-${meta.field}`} className="h-8 text-xs">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="not-mapped">Not mapped</SelectItem>
                                    {project.sourceHeaders.map((header) => (
                                      <SelectItem key={header} value={header}>
                                        {header}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}

                      {/* Plan SKU & Broker Server Crosswalk */}
                      {(crosswalkSources.skus.length > 0 || crosswalkSources.servers.length > 0) && (
                        <div className="space-y-4 rounded-xl border border-indigo-500/30 bg-indigo-50/30 p-4 dark:bg-indigo-950/15">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-sm font-semibold">
                                  Plan SKU &amp; Broker Server Crosswalk
                                </h3>
                                <Badge
                                  variant={
                                    crosswalkCoverage.coveragePct === 100
                                      ? "secondary"
                                      : "destructive"
                                  }
                                  className="font-mono text-[10px]"
                                >
                                  {crosswalkCoverage.mappedSkus + crosswalkCoverage.mappedServers}/
                                  {crosswalkCoverage.totalSkus + crosswalkCoverage.totalServers} mapped ·{" "}
                                  {crosswalkCoverage.coveragePct}%
                                </Badge>
                              </div>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                Translate legacy challenge plan SKUs and broker servers onto live PFaaS templates and active bridge servers so risk rules evaluate accurately after cutover.
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={!canWrite}
                              onClick={handleAutoMatchCrosswalks}
                            >
                              <Sparkles className="me-1.5 h-3.5 w-3.5" /> Auto-match SKUs &amp; Servers
                            </Button>
                          </div>

                          {crosswalkCoverage.degradedTargetServers.length > 0 && (
                            <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                              <span>
                                Warning: mapped target server(s) not online:{" "}
                                <strong className="font-mono">
                                  {crosswalkCoverage.degradedTargetServers.join(", ")}
                                </strong>
                              </span>
                            </div>
                          )}

                          <div className="grid gap-4 lg:grid-cols-2">
                            <div className="space-y-2 rounded-lg border bg-card p-3">
                              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                Legacy Plan SKU → Target PFaaS Plan ({crosswalkCoverage.mappedSkus}/{crosswalkCoverage.totalSkus})
                              </p>
                              {crosswalkSources.skus.length === 0 ? (
                                <p className="text-xs text-muted-foreground">
                                  No <code className="font-mono">challenge_plan_id</code> values detected.
                                </p>
                              ) : (
                                <div className="space-y-2">
                                  {crosswalkSources.skus.map((sku) => (
                                    <div
                                      key={sku.sourceValue}
                                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-xs"
                                    >
                                      <div>
                                        <p className="font-mono font-semibold">{sku.sourceValue}</p>
                                        <p className="text-[11px] text-muted-foreground">
                                          {sku.rowCount} row(s) · {sku.samplePhases.join(", ") || "—"}
                                        </p>
                                      </div>
                                      <Select
                                        disabled={!canWrite}
                                        value={opsRecord.planCrosswalk[sku.sourceValue] ?? "unmapped"}
                                        onValueChange={(val) =>
                                          setPlanCrosswalkMapping(project.id, sku.sourceValue, val)
                                        }
                                      >
                                        <SelectTrigger className="h-8 w-[220px] text-xs">
                                          <SelectValue placeholder="Select target plan" />
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="unmapped">Unmapped</SelectItem>
                                          {targetPlanOptions.map((plan) => (
                                            <SelectItem key={plan.id} value={plan.id}>
                                              {plan.name} ({plan.drawdownModel} · {plan.profitSplitPct}%)
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            <div className="space-y-2 rounded-lg border bg-card p-3">
                              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                Legacy Server → Active Bridge Server ({crosswalkCoverage.mappedServers}/{crosswalkCoverage.totalServers})
                              </p>
                              {crosswalkSources.servers.length === 0 ? (
                                <p className="text-xs text-muted-foreground">
                                  No <code className="font-mono">broker_server</code> values detected.
                                </p>
                              ) : (
                                <div className="space-y-2">
                                  {crosswalkSources.servers.map((srv) => {
                                    const selectedId = opsRecord.serverCrosswalk[srv.sourceValue] ?? "unmapped";
                                    const selectedMeta = targetServerOptions.find((t) => t.id === selectedId);
                                    return (
                                      <div
                                        key={srv.sourceValue}
                                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-xs"
                                      >
                                        <div>
                                          <p className="font-mono font-semibold">{srv.sourceValue}</p>
                                          <p className="text-[11px] text-muted-foreground">
                                            {srv.rowCount} row(s) · {srv.platforms.join(", ") || "—"}
                                          </p>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                          {selectedMeta && (
                                            <StatusBadge
                                              tone={
                                                selectedMeta.status === "online"
                                                  ? "success"
                                                  : selectedMeta.status === "degraded"
                                                  ? "warning"
                                                  : "danger"
                                              }
                                            >
                                              {selectedMeta.status}
                                            </StatusBadge>
                                          )}
                                          <Select
                                            disabled={!canWrite}
                                            value={selectedId}
                                            onValueChange={(val) =>
                                              setServerCrosswalkMapping(project.id, srv.sourceValue, val)
                                            }
                                          >
                                            <SelectTrigger className="h-8 w-[210px] text-xs">
                                              <SelectValue placeholder="Select bridge server" />
                                            </SelectTrigger>
                                            <SelectContent>
                                              <SelectItem value="unmapped">Unmapped</SelectItem>
                                              {targetServerOptions.map((target) => (
                                                <SelectItem key={target.id} value={target.id}>
                                                  {target.name} · {target.platform} ({target.status})
                                                </SelectItem>
                                              ))}
                                            </SelectContent>
                                          </Select>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      {(!project.fieldMapping.fullName || !project.fieldMapping.email) && (
                        <p className="text-sm text-destructive">
                          Map both Full name and Email address to continue.
                        </p>
                      )}
                      {hasDuplicateMappings && (
                        <p className="text-sm text-destructive">
                          Each source column can map to only one target field.
                        </p>
                      )}
                      <div className="flex justify-between">
                        <Button variant="ghost" onClick={() => updateProject({ step: 1 })}>
                          <ArrowLeft className="me-2 h-4 w-4" /> Back
                        </Button>
                        <Button
                          disabled={!canMap}
                          onClick={() => {
                            const rows = computeNormalized(
                              project.sourceRows,
                              project.fieldMapping,
                              project.scope,
                              project.importMode ?? importMode,
                              project.rows,
                            );
                            updateProject(
                              { rows, step: 3, dryRun: null, status: "draft" },
                              "Field mapping saved",
                              `${Object.keys(project.fieldMapping).length} source field(s) mapped across canonical schema.`,
                            );
                          }}
                        >
                          Validate &amp; preview diffs <ArrowRight className="ms-2 h-4 w-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* STEP 3: VALIDATION, UPSERT DIFF PREVIEW, GEO-SANCTIONS & ERROR REPORT CSV */}
                {step === 3 && (
                  <Card>
                    <CardHeader>
                      <CardTitle>4. Validate, inspect upsert diffs &amp; resolve sanctions</CardTitle>
                      <CardDescription>
                        Existing traders matched in Upsert mode merge only non-empty fields. Download failed rows with <code className="font-mono">_error_reason</code> to fix offline.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="grid gap-3 sm:grid-cols-5">
                        <div className="rounded-lg border p-3">
                          <p className="text-xs text-muted-foreground">New traders</p>
                          <p className="text-xl font-semibold font-mono tabular-nums">
                            {countMigrationUsers(eligibleRows.filter((r) => r.action === "include"))}
                          </p>
                        </div>
                        <div className="rounded-lg border p-3">
                          <p className="text-xs text-muted-foreground">Upsert updates</p>
                          <p className="text-xl font-semibold font-mono tabular-nums text-emerald-700">
                            {countUpsertMigrationUsers(eligibleRows)}
                          </p>
                        </div>
                        <div className="rounded-lg border p-3">
                          <p className="text-xs text-muted-foreground">Linked accounts</p>
                          <p className="text-xl font-semibold font-mono tabular-nums">
                            {countLinkedMigrationUsers(eligibleRows)}
                          </p>
                        </div>
                        <div className="rounded-lg border p-3">
                          <p className="text-xs text-muted-foreground">Geo-sanctioned</p>
                          <p className={`text-xl font-semibold font-mono tabular-nums ${sanctionedRows.length ? "text-destructive" : ""}`}>
                            {sanctionedRows.length}
                          </p>
                        </div>
                        <div className="rounded-lg border p-3">
                          <p className="text-xs text-muted-foreground">Blocking / Skipped</p>
                          <p className={`text-xl font-semibold font-mono tabular-nums ${blockingRows.length ? "text-destructive" : ""}`}>
                            {blockingRows.length} / {skippedCount}
                          </p>
                        </div>
                      </div>

                      {/* Cohort Financial Integrity & Risk Summary Strip */}
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                        <div className="rounded-lg border bg-muted/20 p-3">
                          <p className="text-xs text-muted-foreground">Funded Capital</p>
                          <p className="text-lg font-semibold font-mono tabular-nums">
                            ${cohortSummary.fundedCapitalUsd.toLocaleString()}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {cohortSummary.fundedAccounts} funded account(s)
                          </p>
                        </div>
                        <div className="rounded-lg border bg-muted/20 p-3">
                          <p className="text-xs text-muted-foreground">Eval Capital</p>
                          <p className="text-lg font-semibold font-mono tabular-nums">
                            ${cohortSummary.evalCapitalUsd.toLocaleString()}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {cohortSummary.evalAccounts} evaluation account(s)
                          </p>
                        </div>
                        <div className="rounded-lg border bg-muted/20 p-3">
                          <p className="text-xs text-muted-foreground">Historical Payouts</p>
                          <p className="text-lg font-semibold font-mono tabular-nums">
                            ${cohortSummary.historicalPayoutsUsd.toLocaleString()}
                          </p>
                          <p className="text-[11px] text-muted-foreground">Lifetime USD carried</p>
                        </div>
                        <div className="rounded-lg border bg-muted/20 p-3">
                          <p className="text-xs text-muted-foreground">IB Attribution</p>
                          <p className="text-lg font-semibold font-mono tabular-nums">
                            {cohortSummary.uniqueIbCodes} codes
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {cohortSummary.ibAttributedRows} attributed trader(s)
                          </p>
                        </div>
                        <div className="rounded-lg border bg-muted/20 p-3">
                          <p className="text-xs text-muted-foreground">Risk / Compliance Flags</p>
                          <p
                            className={`text-lg font-semibold font-mono tabular-nums ${
                              cohortSummary.unacknowledgedCriticalCount > 0
                                ? "text-destructive"
                                : cohortSummary.warningAnomalyCount > 0
                                ? "text-amber-700 dark:text-amber-400"
                                : "text-emerald-700"
                            }`}
                          >
                            {cohortSummary.criticalAnomalyCount} crit / {cohortSummary.warningAnomalyCount} warn
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {cohortSummary.unacknowledgedCriticalCount} unack critical
                          </p>
                        </div>
                      </div>

                      {/* Financial & Compliance Anomaly Review Panel */}
                      {cohortSummary.anomalies.length > 0 && (
                        <div className="space-y-2.5 rounded-lg border border-amber-500/30 bg-amber-50/40 p-3.5 dark:bg-amber-950/15">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs font-semibold">
                              <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                              Financial &amp; Compliance Anomaly Review ({cohortSummary.anomalies.length})
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              disabled={!canWrite}
                              onClick={() => {
                                const ids = cohortSummary.anomalies.map((a) => a.id);
                                acknowledgeAllAnomalies(project.id, ids);
                                recordAudit({
                                  action: "Acknowledged migration anomalies",
                                  entity: "tenant-migration",
                                  entityId: project.id,
                                  module: "trading",
                                  severity: "warning",
                                  summary: `Acknowledged ${ids.length} financial/compliance anomaly item(s) for ${project.name}`,
                                });
                                toast({
                                  title: "Anomalies acknowledged",
                                  description: `${ids.length} anomaly item(s) marked reviewed.`,
                                });
                              }}
                            >
                              <ShieldCheck className="me-1 h-3.5 w-3.5" /> Acknowledge all
                            </Button>
                          </div>
                          <div className="max-h-56 divide-y overflow-y-auto rounded-md border bg-card">
                            {cohortSummary.anomalies.map((anomaly) => {
                              const acked = acknowledgedAnomalySet.has(anomaly.id);
                              return (
                                <div
                                  key={anomaly.id}
                                  className="flex flex-wrap items-start justify-between gap-2 px-3 py-2 text-xs"
                                >
                                  <div className="space-y-0.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <StatusBadge
                                        tone={
                                          acked
                                            ? "muted"
                                            : anomaly.severity === "critical"
                                            ? "danger"
                                            : "warning"
                                        }
                                      >
                                        {acked ? "Acked" : anomaly.severity}
                                      </StatusBadge>
                                      <span className="font-semibold">{anomaly.label}</span>
                                      <span className="font-mono text-[11px] text-muted-foreground">
                                        Row #{anomaly.sourceRow} · {anomaly.accountId}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-muted-foreground">
                                      {anomaly.detail}
                                    </p>
                                  </div>
                                  <Button
                                    size="sm"
                                    variant={acked ? "ghost" : "outline"}
                                    className="h-6 px-2 text-[11px]"
                                    disabled={!canWrite}
                                    onClick={() => toggleAnomalyAcknowledged(project.id, anomaly.id)}
                                  >
                                    {acked ? "Undo ack" : "Acknowledge"}
                                  </Button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {projectRows.length > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3 py-2">
                          <span className="text-xs text-muted-foreground">
                            Bulk conflict &amp; exception actions:
                          </span>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              disabled={!canWrite}
                              onClick={() => bulkSetMatchesAction("upsert")}
                            >
                              Upsert all matches
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              disabled={!canWrite}
                              onClick={() => bulkSetMatchesAction("link")}
                            >
                              Link all matches
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              disabled={!canWrite}
                              onClick={bulkSkipAllInvalid}
                            >
                              Skip all invalid
                            </Button>
                            {(blockingRows.length > 0 || skippedCount > 0) && canExport && (
                              <Button
                                size="sm"
                                variant="secondary"
                                className="h-7 text-xs"
                                onClick={exportErrorReportCsv}
                              >
                                <ArrowDownToLine className="me-1 h-3.5 w-3.5" /> Download Error Report CSV (_error_reason)
                              </Button>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Search & Filter Tabs */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            [
                              ["all", `All (${projectRows.length})`],
                              ["blocking", `Blocking (${blockingRows.length})`],
                              ["anomalies", `Anomalies (${anomalyRowIds.size})`],
                              ["sanctioned", `Geo-Sanctioned (${sanctionedRows.length})`],
                              ["upsert", `Upsert/Link (${upsertCount})`],
                              ["skipped", `Skipped (${skippedCount})`],
                            ] as const
                          ).map(([id, label]) => (
                            <Button
                              key={id}
                              size="sm"
                              variant={validationFilter === id ? "default" : "outline"}
                              className="h-7 text-xs"
                              onClick={() => setValidationFilter(id)}
                            >
                              {label}
                            </Button>
                          ))}
                        </div>
                        <div className="relative w-full sm:w-64">
                          <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                          <Input
                            value={validationQuery}
                            onChange={(e) => setValidationQuery(e.target.value)}
                            placeholder="Search name, email, login, SKU, IB..."
                            className="h-7 ps-8 text-xs"
                          />
                        </div>
                      </div>

                      <div className="overflow-x-auto rounded-lg border">
                        <table className="w-full min-w-[820px] text-start text-sm">
                          <thead className="bg-muted/50 text-xs text-muted-foreground">
                            <tr>
                              <th className="p-3">Row</th>
                              <th className="p-3">Trader &amp; Geo</th>
                              <th className="p-3">Account / Plan</th>
                              <th className="p-3">Validation / Upsert Diffs</th>
                              <th className="p-3">Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredValidationRows.length === 0 ? (
                              <tr>
                                <td colSpan={5} className="p-6 text-center text-xs text-muted-foreground">
                                  No rows match the current filter or search query.
                                </td>
                              </tr>
                            ) : (
                              filteredValidationRows.map((row) => {
                                const unresolved = unresolvedMigrationIssues(row, projectRows);
                                const rowAnomalies = anomaliesByRowId.get(row.id) ?? [];
                                return (
                                  <tr key={row.id} className="border-t align-top">
                                    <td className="p-3 font-mono text-xs">{row.sourceRow}</td>
                                    <td className="p-3">
                                      <div className="font-medium">{row.fullName || "—"}</div>
                                      <div className="text-xs text-muted-foreground">
                                        {row.email || "No email"} · {row.country || "—"}
                                      </div>
                                      <div className="mt-1 flex flex-wrap gap-1">
                                        {row.vipTier && (
                                          <Badge variant="outline" className="text-[10px]">
                                            {row.vipTier}
                                          </Badge>
                                        )}
                                        {row.affiliateIbCode && (
                                          <Badge variant="secondary" className="font-mono text-[10px]">
                                            IB: {row.affiliateIbCode}
                                          </Badge>
                                        )}
                                      </div>
                                    </td>
                                    <td className="p-3">
                                      <div className="font-mono text-xs">
                                        {row.accountId || "Profile only"} ({row.accountPlatform || "—"})
                                      </div>
                                      <div className="text-xs text-muted-foreground">
                                        {row.challengePlanId ?? row.challengePhase ?? "—"} · Bal:{" "}
                                        {row.balance != null ? `$${row.balance.toLocaleString()}` : "—"}
                                      </div>
                                      {row.brokerServer && (
                                        <div className="font-mono text-[11px] text-muted-foreground">
                                          {row.brokerServer}
                                        </div>
                                      )}
                                    </td>
                                    <td className="p-3">
                                      {unresolved.length > 0 ? (
                                        <ul className="space-y-1 text-xs text-destructive">
                                          {unresolved.map((issue) => (
                                            <li key={issue}>{issue}</li>
                                          ))}
                                        </ul>
                                      ) : row.action === "upsert" ? (
                                        <div className="space-y-1">
                                          <span className="text-xs font-medium text-emerald-700">
                                            Upsert existing trader (non-clobbering)
                                          </span>
                                          {row.upsertDiffs && row.upsertDiffs.length > 0 && (
                                            <div className="flex flex-wrap gap-1">
                                              {row.upsertDiffs.slice(0, 4).map((d) => (
                                                <Badge
                                                  key={d.field}
                                                  variant="secondary"
                                                  className="font-mono text-[10px]"
                                                >
                                                  {d.field}: {d.from} → {d.to}
                                                </Badge>
                                              ))}
                                            </div>
                                          )}
                                        </div>
                                      ) : row.action === "link" ? (
                                        <span className="text-xs text-emerald-700">
                                          Will link to existing tenant user
                                        </span>
                                      ) : (
                                        <span className="text-xs text-emerald-700">Ready</span>
                                      )}
                                      {rowAnomalies.length > 0 && (
                                        <div className="mt-1.5 flex flex-wrap gap-1">
                                          {rowAnomalies.map((a) => (
                                            <Badge
                                              key={a.id}
                                              variant={
                                                acknowledgedAnomalySet.has(a.id)
                                                  ? "outline"
                                                  : a.severity === "critical"
                                                  ? "destructive"
                                                  : "secondary"
                                              }
                                              className="text-[10px]"
                                            >
                                              {a.label}
                                              {acknowledgedAnomalySet.has(a.id) ? " (ack)" : ""}
                                            </Badge>
                                          ))}
                                        </div>
                                      )}
                                    </td>
                                    <td className="p-3">
                                      <Select
                                        disabled={!canWrite}
                                        value={row.action}
                                        onValueChange={(val) =>
                                          updateRowAction(
                                            row.id,
                                            val as MigrationRow["action"],
                                          )
                                        }
                                      >
                                        <SelectTrigger
                                          aria-label={`Action for source row ${row.sourceRow}`}
                                          className="h-8 w-[140px] text-xs"
                                        >
                                          <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="include">Include (New)</SelectItem>
                                          {row.targetUserId && (
                                            <SelectItem value="upsert">Upsert existing</SelectItem>
                                          )}
                                          {row.targetUserId && (
                                            <SelectItem value="link">Link account only</SelectItem>
                                          )}
                                          <SelectItem value="skip">Skip row</SelectItem>
                                        </SelectContent>
                                      </Select>
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>

                      {blockingRows.length > 0 && (
                        <p className="text-sm text-destructive">
                          Resolve or skip every row with unresolved errors or geo-sanctions before continuing.
                        </p>
                      )}
                      <div className="flex justify-between">
                        <Button variant="ghost" onClick={() => updateProject({ step: 2 })}>
                          <ArrowLeft className="me-2 h-4 w-4" /> Back
                        </Button>
                        <Button
                          disabled={!canValidate}
                          onClick={() =>
                            updateProject(
                              { step: 4 },
                              "Validation passed",
                              `${eligibleRows.length} eligible row(s) passed canonical & geo-sanction validation.`,
                            )
                          }
                        >
                          Continue to dry run <ArrowRight className="ms-2 h-4 w-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* STEP 4: DRY RUN */}
                {step === 4 && (
                  <Card>
                    <CardHeader>
                      <CardTitle>5. Dry run — zero writes committed</CardTitle>
                      <CardDescription>
                        Simulate exact new identities, non-clobbering upserts, account snapshots, and idempotency hash before cutover.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      <div className="rounded-lg border border-sky-500/30 bg-sky-50/60 p-4 text-sm dark:bg-sky-950/20">
                        Idempotency key <code className="font-mono font-semibold">{project.idempotencyHash ?? "pending"}</code> guarantees retries will never create duplicate traders.
                      </div>
                      {project.dryRun ? (
                        <div className="space-y-4">
                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                            {[
                              ["New trader identities", project.dryRun.newUsers],
                              ["Upserted / Linked users", project.dryRun.linkedUsers ?? 0],
                              ["28-field snapshots", project.dryRun.accountSnapshots],
                              ["Rows skipped", project.dryRun.skippedRows],
                              ["Existing conflicts", project.dryRun.conflictEmails],
                            ].map(([label, value]) => (
                              <div key={String(label)} className="rounded-lg border p-3">
                                <p className="text-xs text-muted-foreground">{label}</p>
                                <p className="mt-1 text-xl font-semibold font-mono tabular-nums">
                                  {value}
                                </p>
                              </div>
                            ))}
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            <div className="rounded-lg border bg-muted/20 p-3">
                              <p className="text-xs text-muted-foreground">Funded Capital Liability</p>
                              <p className="mt-1 text-lg font-semibold font-mono tabular-nums">
                                ${cohortSummary.fundedCapitalUsd.toLocaleString()}
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                {cohortSummary.fundedAccounts} funded · ${cohortSummary.evalCapitalUsd.toLocaleString()} eval
                              </p>
                            </div>
                            <div className="rounded-lg border bg-muted/20 p-3">
                              <p className="text-xs text-muted-foreground">Historical Payouts &amp; IB Codes</p>
                              <p className="mt-1 text-lg font-semibold font-mono tabular-nums">
                                ${cohortSummary.historicalPayoutsUsd.toLocaleString()}
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                {cohortSummary.uniqueIbCodes} IB code(s) · {cohortSummary.ibAttributedRows} trader(s)
                              </p>
                            </div>
                            <div className="rounded-lg border bg-muted/20 p-3">
                              <p className="text-xs text-muted-foreground">Crosswalk &amp; Anomaly Readiness</p>
                              <p className="mt-1 text-lg font-semibold font-mono tabular-nums">
                                {crosswalkCoverage.coveragePct}% mapped
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                {cohortSummary.unacknowledgedCriticalCount} unack critical · {cohortSummary.warningAnomalyCount} warning(s)
                              </p>
                            </div>
                          </div>
                          {cutoverGovernance.requiresDualControl && (
                            <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-50/70 p-3 text-xs text-amber-900 dark:bg-amber-950/25 dark:text-amber-200">
                              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                              <div>
                                <p className="font-semibold">Dual-control approval required at cutover</p>
                                <p className="mt-0.5 text-muted-foreground">
                                  Triggered because this batch contains {totalFundedAccounts} funded account(s) or ≥${DUAL_CONTROL_BALANCE_THRESHOLD_USD.toLocaleString()} migrated balance (${totalMigratedBalance.toLocaleString()}). Step 6 will require a distinct second approver and typed phrase <code className="font-mono font-semibold">{cutoverGovernance.expectedConfirmationPhrase}</code>.
                                </p>
                              </div>
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          Run the dry run to calculate the exact financial and identity impact.
                        </p>
                      )}
                      <div className="flex flex-wrap justify-between gap-2">
                        <Button variant="ghost" onClick={() => updateProject({ step: 3 })}>
                          <ArrowLeft className="me-2 h-4 w-4" /> Back
                        </Button>
                        <div className="flex flex-wrap gap-2">
                          {canExport && (crosswalkSources.skus.length > 0 || crosswalkSources.servers.length > 0) && (
                            <Button variant="outline" onClick={handleExportCrosswalkCsv}>
                              <ArrowDownToLine className="me-2 h-4 w-4" /> Export Crosswalk CSV
                            </Button>
                          )}
                          <Button
                            variant={project.dryRun ? "outline" : "default"}
                            disabled={!canWrite || !canValidate}
                            onClick={startDryRun}
                          >
                            <ClipboardCheck className="me-2 h-4 w-4" />{" "}
                            {project.dryRun ? "Re-run dry run" : "Run dry run"}
                          </Button>
                          {project.dryRun && (
                            <Button onClick={() => updateProject({ step: 5 })}>
                              Continue to cutover <ArrowRight className="ms-2 h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* STEP 5: CUTOVER & ASYNC WORKER */}
                {step === 5 && (
                  <Card>
                    <CardHeader>
                      <CardTitle>6. Cutover, async worker &amp; 30-day rollback snapshot</CardTitle>
                      <CardDescription>
                        Execute interactively or dispatch to the chunked Async Data Jobs Queue (automatic above {ASYNC_MIGRATION_THRESHOLD.toLocaleString()} rows).
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      {!project.dryRun && (
                        <div className="rounded-lg border border-amber-500/30 bg-amber-50 p-4 text-sm dark:bg-amber-950/20">
                          Run a fresh dry run before starting cutover.
                        </div>
                      )}
                      {project.status === "running" || project.status === "paused" ? (
                        <div className="space-y-3 rounded-lg border p-4">
                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <p className="font-medium">
                                {project.status === "paused" ? "Cutover paused" : "Cutover in progress"}
                              </p>
                              <p className="text-sm text-muted-foreground">
                                {project.progressMessage}
                              </p>
                            </div>
                            <Badge variant={project.status === "paused" ? "secondary" : "default"}>
                              {project.progressPct}%
                            </Badge>
                          </div>
                          <Progress value={project.progressPct} />
                          <div className="flex flex-wrap gap-2">
                            {project.status === "running" ? (
                              <>
                                <Button disabled={!canWrite} onClick={() => void processBatch()}>
                                  <Play className="me-2 h-4 w-4" /> Process next batch
                                </Button>
                                <Button
                                  variant="secondary"
                                  disabled={!canWrite}
                                  onClick={() => void runAllRemainingBatches()}
                                >
                                  <FastForward className="me-2 h-4 w-4" /> Run all remaining batches
                                </Button>
                                <Button
                                  variant="outline"
                                  disabled={!canWrite}
                                  onClick={() =>
                                    updateProject(
                                      {
                                        status: "paused",
                                        progressMessage: "Paused by operator.",
                                      },
                                      "Cutover paused",
                                      "Paused mid-batch.",
                                      "info",
                                    )
                                  }
                                >
                                  Pause
                                </Button>
                              </>
                            ) : (
                              <Button
                                disabled={!canWrite}
                                onClick={() =>
                                  updateProject(
                                    { status: "running", progressMessage: "Cutover resumed." },
                                    "Cutover resumed",
                                    "Operator resumed import.",
                                    "info",
                                  )
                                }
                              >
                                Resume cutover
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              onClick={() =>
                                updateProject(
                                  {
                                    status: "ready",
                                    progressPct: 0,
                                    progressMessage: "Cutover stopped before commit.",
                                  },
                                  "Cutover cancelled before commit",
                                  "Zero records committed.",
                                  "warning",
                                )
                              }
                            >
                              Stop before commit
                            </Button>
                          </div>
                        </div>
                      ) : project.status === "completed" ? (
                        <div className="space-y-4">
                          <div className="flex items-start gap-3 rounded-lg border border-emerald-500/30 bg-emerald-50/60 p-4 dark:bg-emerald-950/20">
                            <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-600" />
                            <div>
                              <p className="font-semibold">Cutover completed &amp; audited</p>
                              <p className="text-sm text-muted-foreground">
                                {project.progressMessage} · 30-day rollback snapshot active.
                              </p>
                            </div>
                          </div>
                          <div className="grid gap-3 sm:grid-cols-3">
                            <div className="rounded-lg border p-3">
                              <p className="text-xs text-muted-foreground">Users migrated / upserted</p>
                              <p className="text-xl font-semibold font-mono tabular-nums">{profiles.length}</p>
                            </div>
                            <div className="rounded-lg border p-3">
                              <p className="text-xs text-muted-foreground">Pending invitations</p>
                              <p className="text-xl font-semibold font-mono tabular-nums">
                                {profiles.filter((p) => p.inviteStatus === "pending").length}
                              </p>
                            </div>
                            <div className="rounded-lg border p-3">
                              <p className="text-xs text-muted-foreground">Claimed invitations</p>
                              <p className="text-xl font-semibold font-mono tabular-nums">
                                {profiles.filter((p) => p.inviteStatus === "claimed").length}
                              </p>
                            </div>
                          </div>
                          <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium">Invite Claim Funnel</span>
                              <span className="font-mono tabular-nums">
                                {claimedProfilesCount} / {profiles.length} claimed ({inviteClaimRatePct}%)
                              </span>
                            </div>
                            <Progress value={inviteClaimRatePct} />
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              variant="outline"
                              disabled={!canWrite}
                              onClick={() => {
                                const updated = updateProject(
                                  { inviteResends: project.inviteResends + 1 },
                                  "Throttled trader invitations queued",
                                  `${pendingProfilesCount} invite(s) queued at ${throttleRate}/min`,
                                  "info",
                                );
                                if (!updated) return;
                                toast({
                                  title: "Throttled invitations queued",
                                  description: `Rate-limited at ${throttleRate} emails/min.`,
                                });
                              }}
                            >
                              Dispatch pending invites ({throttleRate}/min)
                            </Button>
                            {canExport && (
                              <Button variant="outline" onClick={exportBatchInviteLinksCsv}>
                                <ArrowDownToLine className="me-2 h-4 w-4" /> Export invite links CSV
                              </Button>
                            )}
                            {canWrite && claimedProfilesCount === 0 && (
                              <Button variant="destructive" onClick={() => setRollbackOpen(true)}>
                                <RotateCcw className="me-2 h-4 w-4" /> Roll back (30-day snapshot)
                              </Button>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex gap-1.5">
                              {(
                                [
                                  ["all", `All (${profiles.length})`],
                                  ["pending", `Pending (${pendingProfilesCount})`],
                                  ["claimed", `Claimed (${claimedProfilesCount})`],
                                ] as const
                              ).map(([id, label]) => (
                                <Button
                                  key={id}
                                  size="sm"
                                  variant={inviteFilter === id ? "default" : "outline"}
                                  className="h-7 text-xs"
                                  onClick={() => setInviteFilter(id)}
                                >
                                  {label}
                                </Button>
                              ))}
                            </div>
                            <div className="relative w-full sm:w-56">
                              <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                              <Input
                                value={inviteQuery}
                                onChange={(e) => setInviteQuery(e.target.value)}
                                placeholder="Filter trader or email..."
                                className="h-7 ps-8 text-xs"
                              />
                            </div>
                          </div>
                          <div className="overflow-x-auto rounded-lg border">
                            <table className="w-full min-w-[620px] text-start text-sm">
                              <thead className="bg-muted/50 text-xs text-muted-foreground">
                                <tr>
                                  <th className="p-3">Trader</th>
                                  <th className="p-3">Accounts</th>
                                  <th className="p-3">Invite status</th>
                                  <th className="p-3">Action</th>
                                </tr>
                              </thead>
                              <tbody>
                                {filteredProfiles.map((profile) => (
                                  <tr key={profile.id} className="border-t">
                                    <td className="p-3">
                                      <div className="font-medium">{profile.fullName}</div>
                                      <div className="text-xs text-muted-foreground">{profile.email}</div>
                                    </td>
                                    <td className="p-3">{profile.legacyAccounts.length} canonical</td>
                                    <td className="p-3">
                                      <StatusBadge tone={profile.inviteStatus === "claimed" ? "success" : "warning"}>
                                        {profile.inviteStatus === "claimed" ? "Claimed" : "Pending"}
                                      </StatusBadge>
                                    </td>
                                    <td className="p-3">
                                      {profile.inviteStatus === "pending" ? (
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          disabled={!profile.inviteToken}
                                          onClick={() => void copyInvite(profile.email, profile.inviteToken)}
                                        >
                                          <Copy className="me-1.5 h-3.5 w-3.5" /> Copy invite
                                        </Button>
                                      ) : (
                                        <span className="text-xs text-muted-foreground">Claimed</span>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ) : project.status === "rolled-back" ? (
                        <div className="rounded-lg border p-4 text-sm text-muted-foreground">
                          This migration was rolled back cleanly using its 30-day rollback snapshot and audited globally.
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div className="rounded-lg border p-4">
                            <p className="font-medium">Cutover pre-flight checklist</p>
                            <div className="mt-3 space-y-3">
                              {(
                                [
                                  ["freeze", "The source provider is frozen for the agreed cutover window."],
                                  ["credentials", "No source passwords or broker credentials will be imported."],
                                  ["livePositions", "Open positions are excluded and handled before cutover."],
                                ] as const
                              ).map(([key, label]) => (
                                <label key={key} className="flex items-start gap-3 text-sm">
                                  <Checkbox
                                    checked={cutoverAcks[key]}
                                    onCheckedChange={(checked) =>
                                      setCutoverAcks((current) => ({ ...current, [key]: checked === true }))
                                    }
                                  />
                                  <span>{label}</span>
                                </label>
                              ))}
                            </div>
                          </div>
                          <div className="rounded-lg border border-amber-500/30 bg-amber-50/60 p-4 text-sm dark:bg-amber-950/20">
                            <strong>Final review:</strong> {project.dryRun?.newUsers ?? 0} new traders,{" "}
                            {project.dryRun?.linkedUsers ?? 0} upserted/linked,{" "}
                            {project.dryRun?.accountSnapshots ?? 0} account snapshots ({totalFundedAccounts} funded · $
                            {totalMigratedBalance.toLocaleString()} balance). Throttle: {throttleRate} invites/min.
                          </div>
                          {cutoverGovernance.requiresDualControl && (
                            <div className="space-y-3 rounded-lg border border-indigo-500/30 bg-indigo-50/40 p-4 dark:bg-indigo-950/15">
                              <div className="flex items-center gap-2 text-sm font-semibold">
                                <ShieldCheck className="h-4 w-4 text-indigo-700 dark:text-indigo-400" />
                                Dual-Control Sign-Off (Maker / Checker)
                              </div>
                              <div className="grid gap-3 md:grid-cols-3">
                                <div className="space-y-1.5">
                                  <Label htmlFor="second-approver" className="text-xs">
                                    Second Approver / Risk Officer Name *
                                  </Label>
                                  <Input
                                    id="second-approver"
                                    disabled={!canWrite}
                                    value={opsRecord.secondApproverName}
                                    onChange={(e) =>
                                      setMigrationGovernanceApproval(project.id, {
                                        secondApproverName: e.target.value,
                                        changeTicketRef: opsRecord.changeTicketRef,
                                      })
                                    }
                                    placeholder={`Distinct from ${actor}`}
                                    className="h-8 text-xs"
                                  />
                                </div>
                                <div className="space-y-1.5">
                                  <Label htmlFor="change-ticket" className="text-xs">
                                    Change Ticket Ref (optional)
                                  </Label>
                                  <Input
                                    id="change-ticket"
                                    disabled={!canWrite}
                                    value={opsRecord.changeTicketRef}
                                    onChange={(e) =>
                                      setMigrationGovernanceApproval(project.id, {
                                        secondApproverName: opsRecord.secondApproverName,
                                        changeTicketRef: e.target.value,
                                      })
                                    }
                                    placeholder="e.g. CHG-2026-041"
                                    className="h-8 font-mono text-xs"
                                  />
                                </div>
                                <div className="space-y-1.5">
                                  <Label htmlFor="typed-cutover" className="text-xs">
                                    Type <code className="font-mono font-semibold">{cutoverGovernance.expectedConfirmationPhrase}</code> *
                                  </Label>
                                  <Input
                                    id="typed-cutover"
                                    disabled={!canWrite}
                                    value={typedCutoverPhrase}
                                    onChange={(e) => setTypedCutoverPhrase(e.target.value)}
                                    placeholder={cutoverGovernance.expectedConfirmationPhrase}
                                    className="h-8 font-mono text-xs"
                                  />
                                </div>
                              </div>
                            </div>
                          )}
                          {!cutoverGovernance.canExecute && (
                            <ul className="space-y-1 rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive">
                              {cutoverGovernance.reasons.map((reason) => (
                                <li key={reason}>• {reason}</li>
                              ))}
                            </ul>
                          )}
                          <div className="flex flex-wrap justify-between gap-2">
                            <Button variant="ghost" onClick={() => updateProject({ step: 4 })}>
                              <ArrowLeft className="me-2 h-4 w-4" /> Back to dry run
                            </Button>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                variant="outline"
                                disabled={!canWrite || !project.dryRun || !cutoverGovernance.canExecute}
                                onClick={() => void enqueueAsyncWorkerJob()}
                              >
                                <Layers className="me-2 h-4 w-4" /> Queue in Async Worker
                              </Button>
                              <Button
                                disabled={!canWrite || !project.dryRun || !cutoverGovernance.canExecute}
                                onClick={startCutover}
                              >
                                Begin interactive cutover <ArrowRight className="ms-2 h-4 w-4" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      )}
                      {project.status === "completed" && (
                        <div className="flex justify-end">
                          <Button onClick={() => updateProject({ step: 6 })}>
                            Review reconciliation <ArrowRight className="ms-2 h-4 w-4" />
                          </Button>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* STEP 6: RECONCILE */}
                {step === 6 && (
                  <Card>
                    <CardHeader>
                      <CardTitle>7. Reconciliation &amp; global audit trail</CardTitle>
                      <CardDescription>
                        Confirm completed counts, export formula-safe reconciliation reports, and review audit entries.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      {project.status !== "completed" || !project.reconciliation ? (
                        <div className="rounded-lg border p-4 text-sm text-muted-foreground">
                          Reconciliation becomes available after cutover completes.
                        </div>
                      ) : (
                        <>
                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                            {[
                              ["Eligible source users", project.reconciliation.sourceUsers],
                              ["New users created", project.reconciliation.importedUsers],
                              ["Upserted / Linked", project.reconciliation.linkedUsers ?? 0],
                              ["Canonical snapshots", project.reconciliation.accountSnapshots],
                              ["Skipped rows", project.reconciliation.skippedRows],
                            ].map(([label, value]) => (
                              <div key={String(label)} className="rounded-lg border p-3">
                                <p className="text-xs text-muted-foreground">{label}</p>
                                <p className="mt-1 text-xl font-semibold font-mono tabular-nums">
                                  {value}
                                </p>
                              </div>
                            ))}
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            <div className="rounded-lg border bg-muted/20 p-3">
                              <p className="text-xs text-muted-foreground">Committed Balance Parity</p>
                              <p className="mt-1 text-lg font-semibold font-mono tabular-nums">
                                ${cohortSummary.totalMigratedBalanceUsd.toLocaleString()}
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                {cohortSummary.fundedAccounts} funded · ${cohortSummary.historicalPayoutsUsd.toLocaleString()} historical payouts
                              </p>
                            </div>
                            <div className="rounded-lg border bg-muted/20 p-3">
                              <p className="text-xs text-muted-foreground">IB Attribution Preserved</p>
                              <p className="mt-1 text-lg font-semibold font-mono tabular-nums">
                                {cohortSummary.uniqueIbCodes} codes
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                {cohortSummary.ibAttributedRows} trader(s) linked
                              </p>
                            </div>
                            <div className="rounded-lg border bg-muted/20 p-3">
                              <p className="text-xs text-muted-foreground">Crosswalk Coverage</p>
                              <p className="mt-1 text-lg font-semibold font-mono tabular-nums">
                                {crosswalkCoverage.coveragePct}%
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                {crosswalkCoverage.mappedSkus}/{crosswalkCoverage.totalSkus} SKUs · {crosswalkCoverage.mappedServers}/{crosswalkCoverage.totalServers} servers
                              </p>
                            </div>
                            <div className="rounded-lg border bg-muted/20 p-3">
                              <p className="text-xs text-muted-foreground">Dual-Control Sign-Off</p>
                              <p className="mt-1 text-sm font-semibold">
                                {opsRecord.secondApproverName.trim() || "Single-operator"}
                              </p>
                              <p className="font-mono text-[11px] text-muted-foreground">
                                {opsRecord.changeTicketRef.trim() || "No ticket ref"}
                              </p>
                            </div>
                          </div>
                          <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium">Invite Claim Completion</span>
                              <span className="font-mono tabular-nums">
                                {claimedProfilesCount} / {profiles.length} claimed ({inviteClaimRatePct}%)
                              </span>
                            </div>
                            <Progress value={inviteClaimRatePct} />
                          </div>
                          <div className="flex items-start gap-3 rounded-lg border p-4">
                            <Check className="mt-0.5 h-4 w-4 text-emerald-600" />
                            <div>
                              <p className="font-medium">
                                Zero unmatched eligible records · 30-day rollback snapshot sealed
                              </p>
                              <p className="text-sm text-muted-foreground">
                                All lifecycle transitions have been mirrored to the global Audit Log.
                              </p>
                            </div>
                          </div>
                          <div className="rounded-lg border">
                            <div className="border-b px-4 py-3 font-medium">Migration activity</div>
                            <div className="divide-y">
                              {[...project.audit].reverse().map((entry) => (
                                <div
                                  key={entry.id}
                                  className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm"
                                >
                                  <div>
                                    <p className="font-medium">{entry.action}</p>
                                    <p className="text-xs text-muted-foreground">{entry.detail}</p>
                                  </div>
                                  <p className="text-xs text-muted-foreground">
                                    {new Date(entry.at).toLocaleString()} · {entry.actor}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>
                          <div className="flex flex-wrap justify-between gap-2">
                            <div className="flex flex-wrap gap-2">
                              {canExport && (
                                <>
                                  <Button
                                    variant="outline"
                                    onClick={handleExportReconciliationCertificateJson}
                                  >
                                    <FileJson className="me-2 h-4 w-4" /> Export certificate JSON
                                  </Button>
                                  <Button
                                    variant="outline"
                                    onClick={() => {
                                      const csv = [
                                        ["Metric", "Count / Value"],
                                        ["Idempotency Hash", project.idempotencyHash ?? "—"],
                                        ["Eligible source users", String(project.reconciliation?.sourceUsers ?? 0)],
                                        ["New users created", String(project.reconciliation?.importedUsers ?? 0)],
                                        ["Upserted / Linked", String(project.reconciliation?.linkedUsers ?? 0)],
                                        ["Canonical account snapshots", String(project.reconciliation?.accountSnapshots ?? 0)],
                                        ["Funded accounts", String(totalFundedAccounts)],
                                        ["Total migrated balance (USD)", String(totalMigratedBalance)],
                                        ["Historical payouts (USD)", String(cohortSummary.historicalPayoutsUsd)],
                                        ["Crosswalk coverage (%)", String(crosswalkCoverage.coveragePct)],
                                        ["Second approver", opsRecord.secondApproverName.trim() || "Single-operator"],
                                        ["Change ticket", opsRecord.changeTicketRef.trim() || "—"],
                                        ["Skipped rows", String(project.reconciliation?.skippedRows ?? 0)],
                                      ]
                                        .map((r) => r.map(formatCsvCell).join(","))
                                        .join("\r\n");
                                      triggerBrowserDownload(
                                        `${project.id}-reconciliation.csv`,
                                        "\uFEFF" + csv,
                                        "text/csv;charset=utf-8;",
                                      );
                                      recordAudit({
                                        action: "Exported migration reconciliation report",
                                        entity: "tenant-migration",
                                        entityId: project.id,
                                        module: "trading",
                                        severity: "info",
                                        summary: `Exported reconciliation CSV for ${project.name}`,
                                      });
                                    }}
                                  >
                                    <ArrowDownToLine className="me-2 h-4 w-4" /> Export reconciliation CSV
                                  </Button>
                                  <Button variant="outline" onClick={exportErrorReportCsv}>
                                    <ArrowDownToLine className="me-2 h-4 w-4" /> Export error report CSV
                                  </Button>
                                  <Button variant="outline" onClick={exportBatchInviteLinksCsv}>
                                    <ArrowDownToLine className="me-2 h-4 w-4" /> Export invite links
                                  </Button>
                                </>
                              )}
                            </div>
                            <Button
                              disabled={!canWrite || project.audit.some((e) => e.action === "Reconciliation reviewed")}
                              onClick={() => {
                                recordMigrationCertificateSignOff(project.id, actor);
                                const updated = updateProject(
                                  {},
                                  "Reconciliation reviewed",
                                  `Signed off: ${project.reconciliation?.importedUsers ?? 0} new, ${project.reconciliation?.linkedUsers ?? 0} linked/upserted.`,
                                  "info",
                                );
                                if (updated) toast({ title: "Reconciliation signed off" });
                              }}
                            >
                              {project.audit.some((e) => e.action === "Reconciliation reviewed")
                                ? "Reconciliation signed off"
                                : "Sign off reconciliation"}
                              <CheckCircle2 className="ms-2 h-4 w-4" />
                            </Button>
                          </div>
                        </>
                      )}
                    </CardContent>
                  </Card>
                )}

                {project.status === "running" && (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Processing migration batch — idempotency lock active.
                  </div>
                )}
              </div>
            </div>
          </>
        ) : null}
      </PageContent>

      <AlertDialog
        open={rollbackOpen}
        onOpenChange={(open) => {
          setRollbackOpen(open);
          if (!open) setRollbackPhrase("");
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Roll back this migration batch?</AlertDialogTitle>
            <AlertDialogDescription>
              Migrated records will be reverted using the 30-day rollback snapshot and logged globally. A claimed trader invitation blocks automated rollback.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5 py-2">
            <Label htmlFor="rollback-phrase" className="text-xs">
              Type <code className="font-mono font-semibold">ROLLBACK</code> to confirm
            </Label>
            <Input
              id="rollback-phrase"
              value={rollbackPhrase}
              onChange={(e) => setRollbackPhrase(e.target.value)}
              placeholder="ROLLBACK"
              className="h-8 font-mono text-xs"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep imported records</AlertDialogCancel>
            <AlertDialogAction
              disabled={!canWrite || !isRollbackPhraseValid(rollbackPhrase)}
              onClick={rollback}
            >
              Confirm rollback
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={rollbackBlocked} onOpenChange={setRollbackBlocked}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Rollback is blocked</AlertDialogTitle>
            <AlertDialogDescription>
              At least one migrated trader has already claimed their invitation. Contact platform operations to resolve active accounts safely.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setRollbackBlocked(false)}>Understood</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
