"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Page,
  PageContent,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatusBadge,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  toast,
  triggerTextFileDownload,
} from "@pfaas/ui";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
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
import { useAuth, usePlatform } from "@/lib/platform/platform-context";
import { addTenant, readTenants, useTenants } from "@/lib/platform/tenant-store";
import { updateTenantBranding } from "@/lib/platform/tenant-branding-store";
import { openRun, stampStage } from "@/lib/platform/onboarding-runs-store";
import { createIncident, setIncidentOverride } from "@/lib/platform/incident-center-store";
import { recordAudit } from "@/lib/platform/console-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { cn } from "@/lib/utils";
import {
  publishGlobalIncidentBanner,
  readGlobalIncidentBanners,
  resolveGlobalIncidentBanner,
} from "@pfaas/platform-core";
import {
  advanceEngineRollout,
  buildPublicStatusFeedJson,
  decideTenantKyb,
  getPlatformKybStatusServerSnapshot,
  getPlatformKybStatusSnapshot,
  mutatePlatformKybStatus,
  pinTenantToEngineVersion,
  publishStatusIncident,
  resolveStatusIncident,
  subscribePlatformKybStatus,
  unpinTenantFromEngineVersion,
  updateComponentHealth,
  type ComponentHealth,
  type IncidentSeverity,
  type KybApprovalAttestation,
  type KybRiskTier,
  type KybStatus,
  type RolloutStage,
  type TenantKybCase,
} from "@/lib/platform-kyb-status-store";
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  FileCheck2,
  GitBranch,
  Globe,
  Lock,
  Radio,
  Rocket,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from "lucide-react";

const KYB_STATUS_META: Record<
  KybStatus,
  { label: string; tone: "warning" | "info" | "success" | "danger" }
> = {
  pending: { label: "Pending Review", tone: "warning" },
  docs_requested: { label: "Docs Requested", tone: "info" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
};

const HEALTH_META: Record<
  ComponentHealth,
  { label: string; tone: "success" | "warning" | "danger" }
> = {
  operational: { label: "Operational", tone: "success" },
  degraded: { label: "Degraded", tone: "warning" },
  partial_outage: { label: "Partial Outage", tone: "danger" },
  major_outage: { label: "Major Outage", tone: "danger" },
};

export function PlatformKybStatusPage() {
  const { user } = useAuth();
  const { navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const canManageGovernance =
    !isReadOnlyRole && can(["platform.tenants.manage", "platform.config.manage"], user);

  const allTenants = useTenants();
  const liveTenants = useMemo(
    () => allTenants.filter((t) => t.id !== "platform"),
    [allTenants],
  );
  const liveTenantIdSet = useMemo(
    () => new Set(liveTenants.map((t) => t.id)),
    [liveTenants],
  );
  const actor = user?.email ?? "superadmin@pfaas.io";

  const state = useSyncExternalStore(
    subscribePlatformKybStatus,
    getPlatformKybStatusSnapshot,
    getPlatformKybStatusServerSnapshot,
  );

  // Filters for KYB tab
  const [kybSearch, setKybSearch] = useState("");
  const [kybStatusFilter, setKybStatusFilter] = useState<"all" | KybStatus>("all");
  const [kybRiskFilter, setKybRiskFilter] = useState<"all" | KybRiskTier>("all");

  // Filters for Audit trail card
  const [auditSearch, setAuditSearch] = useState("");
  const [auditDomainFilter, setAuditDomainFilter] = useState<
    "all" | "kyb" | "engine_rollout" | "status_page"
  >("all");

  // Active tab (allows KPI cards to jump tabs)
  const [activeTab, setActiveTab] = useState("kyb");

  // KYB review dialog state
  const [kybModal, setKybModal] = useState<{
    item: TenantKybCase;
    decision: KybStatus;
  } | null>(null);
  const [kybReason, setKybReason] = useState("");
  const [kybVerification, setKybVerification] =
    useState<KybApprovalAttestation | null>(null);
  const [rejectedDocIds, setRejectedDocIds] = useState<string[]>([]);
  const [docRejectionReason, setDocRejectionReason] = useState("");
  const [confirmRejectOpen, setConfirmRejectOpen] = useState(false);

  // Rule Engine rollout dialog state
  const [rolloutVersion, setRolloutVersion] = useState<string | null>(null);
  const [rolloutStage, setRolloutStage] = useState<RolloutStage>("staged");
  const [rolloutPct, setRolloutPct] = useState("50");
  const [rolloutReason, setRolloutReason] = useState("");
  const [rolloutError, setRolloutError] = useState<string | null>(null);
  const [confirmRollbackOpen, setConfirmRollbackOpen] = useState(false);

  // Unpin tenant dialog state
  const [unpinTarget, setUnpinTarget] = useState<{
    tenantId: string;
    tenantLabel: string;
    version: string;
  } | null>(null);
  const [unpinReason, setUnpinReason] = useState("");

  // Pin tenant to engine version
  const [pinTenantId, setPinTenantId] = useState<string>(liveTenants[0]?.id ?? "tenant-alpha");
  const [pinVersion, setPinVersion] = useState<string>(
    state.engineReleases[0]?.version ?? "v2.5.0-canary",
  );
  const [pinReason, setPinReason] = useState("");

  // Component outage confirmation
  const [pendingOutage, setPendingOutage] = useState<{
    componentId: string;
    componentName: string;
    nextStatus: ComponentHealth;
  } | null>(null);

  // Resolve tenant label from live store or KYB cases fallback
  const resolveTenantLabel = (tid: string): string => {
    const live = liveTenants.find((t) => t.id === tid);
    if (live) return live.name;
    const fromKyb = state.kybCases.find((c) => c.tenantId === tid || c.provisionedTenantId === tid);
    return fromKyb?.tenantName ?? tid;
  };

  // Status page incident publish dialog
  const [incidentOpen, setIncidentOpen] = useState(false);
  const [incidentTitle, setIncidentTitle] = useState("");
  const [incidentSeverity, setIncidentSeverity] = useState<IncidentSeverity>("minor");
  const [incidentComponentId, setIncidentComponentId] = useState("cmp-payout-rails");
  const [incidentMessage, setIncidentMessage] = useState("");

  // Resolve incident dialog
  const [resolveIncidentId, setResolveIncidentId] = useState<string | null>(null);
  const [resolveNote, setResolveNote] = useState("");

  const kpis = useMemo(() => {
    const pendingKyb = state.kybCases.filter(
      (c) => c.status === "pending" || c.status === "docs_requested",
    ).length;
    const activeIncidents = state.incidents.filter((i) => i.status !== "resolved").length;
    const degradedComponents = state.components.filter(
      (c) => c.status !== "operational",
    ).length;
    const pinnedTenants = state.engineReleases.reduce(
      (sum, r) => sum + r.pinnedTenantIds.length,
      0,
    );
    return { pendingKyb, activeIncidents, degradedComponents, pinnedTenants };
  }, [state]);

  const filteredKybCases = useMemo(() => {
    const q = kybSearch.trim().toLowerCase();
    return state.kybCases.filter((item) => {
      if (kybStatusFilter !== "all" && item.status !== kybStatusFilter) return false;
      if (kybRiskFilter !== "all" && item.riskTier !== kybRiskFilter) return false;
      if (!q) return true;
      return [
        item.id,
        item.applicationCode,
        item.tenantName,
        item.legalEntity,
        item.jurisdiction,
        item.registrationNumber,
        item.customDomain ?? "",
        item.contactEmail ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [state.kybCases, kybSearch, kybStatusFilter, kybRiskFilter]);

  const kybActiveFilters =
    (kybSearch.trim() ? 1 : 0) +
    (kybStatusFilter !== "all" ? 1 : 0) +
    (kybRiskFilter !== "all" ? 1 : 0);

  const filteredAudit = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return state.auditLog.filter((entry) => {
      if (auditDomainFilter !== "all" && entry.domain !== auditDomainFilter) return false;
      if (!q) return true;
      return `${entry.id} ${entry.domain} ${entry.action} ${entry.targetId} ${entry.actor} ${entry.reason}`
        .toLowerCase()
        .includes(q);
    });
  }, [state.auditLog, auditSearch, auditDomainFilter]);

  const openKybDecision = (item: TenantKybCase, decision: KybStatus) => {
    if (!canManageGovernance) return;
    setKybModal({ item, decision });
    setKybReason("");
    setRejectedDocIds([]);
    setDocRejectionReason("");
    setConfirmRejectOpen(false);
    setKybVerification(
      decision === "approved"
        ? {
            uboVerified: item.uboVerified,
            sanctionsCleared: item.sanctionsScreening === "clear",
            paymentUnderwritingApproved:
              item.paymentUnderwritingStatus === "approved",
            verifiedDocumentIds: (item.documents ?? [])
              .filter((doc) => doc.status === "verified")
              .map((doc) => doc.id),
          }
        : null,
    );
    if (decision === "docs_requested") {
      const pendingOrRejected = (item.documents ?? [])
        .filter((doc) => doc.status !== "verified")
        .map((doc) => doc.id);
      setRejectedDocIds(
        pendingOrRejected.length > 0
          ? pendingOrRejected
          : (item.documents ?? []).slice(0, 1).map((doc) => doc.id),
      );
    }
  };

  const commitKybDecision = () => {
    if (!canManageGovernance || !kybModal) return;
    try {
      const { item, decision } = kybModal;
      const reason = kybReason.trim();
      const verification =
        decision === "approved" ? kybVerification ?? undefined : undefined;

      decideTenantKyb(state, {
        caseId: item.id,
        decision,
        reason,
        actor,
        rejectedDocIds: decision === "docs_requested" ? rejectedDocIds : undefined,
        docRejectionReason:
          decision === "docs_requested" ? docRejectionReason : undefined,
        verification,
      });

      let provisionedTenantId: string | undefined;

      if (decision === "approved") {
        const existing = readTenants().find(
          (t) =>
            t.id === (item.provisionedTenantId ?? item.tenantId) ||
            t.name.toLowerCase() === item.tenantName.toLowerCase(),
        );
        if (existing) {
          provisionedTenantId = existing.id;
        } else {
          const slug =
            item.tenantName
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")
              .replace(/^-+|-+$/g, "") || "firm";
          const newId = item.tenantId || `tenant-${slug}`;
          const initials =
            item.tenantName
              .trim()
              .split(/\s+/)
              .slice(0, 2)
              .map((w) => w[0]?.toUpperCase() ?? "")
              .join("") || "PF";
          const nowIso = new Date().toISOString();
          const domain = item.customDomain?.trim().toLowerCase() || `${slug}.alpha1.io`;
          const brandColor = item.brandColor || "#0f766e";
          addTenant({
            id: newId,
            slug,
            name: item.tenantName,
            application: "prop-admin",
            branding: {
              name: item.tenantName,
              tagline: `${item.tenantName} Funded Trading`,
              initials,
              primaryColor: brandColor,
              accentColor: "#705c30",
              surfaceColor: "#f5efe6",
              radius: "0.75rem",
            },
            locale: "en-US",
            timezone: "UTC",
            currency: "USD",
            domain,
            subdomain: slug,
            enabledModules: ["trading", "challenges", "risk", "payouts", "settings"],
            enabledFeatures: ["challenges.two-phase", "risk.daily-drawdown"],
            moduleRollout: { trading: 100, challenges: 100, risk: 100, payouts: 100, settings: 100 },
            terminology: {},
            plan: item.saasPlan ?? "growth",
            status: "onboarding",
            createdAt: nowIso,
            owner: item.uboName || item.tenantName,
            ownerEmail: item.contactEmail,
            statusHistory: [
              {
                status: "onboarding",
                at: nowIso,
                by: actor,
                reason: `Provisioned automatically after KYB ${item.id} approval`,
              },
            ],
          });

          const rootHost = domain.includes(".")
            ? domain.split(".").slice(-2).join(".")
            : `${slug}.alpha1.io`;
          updateTenantBranding(newId, {
            customDomain: domain,
            emailSenderDomain: `mail.${rootHost}`,
            brandAccentColor: brandColor,
            portalTitle: `${item.tenantName} Portal`,
          });

          openRun("go-live");
          stampStage("go-live", "kyc", { tenantId: newId, tenantName: item.tenantName });

          recordAudit({
            actor,
            action: "tenant.provisioned_from_kyb",
            target: newId,
            tenantId: newId,
            severity: "info",
            detail: `Auto-registered tenant ${item.tenantName} (${newId}, plan=${item.saasPlan ?? "growth"}) in onboarding after KYB ${item.id} approval.`,
          });

          provisionedTenantId = newId;
        }
      }

      mutatePlatformKybStatus((prev) =>
        decideTenantKyb(prev, {
          caseId: item.id,
          decision,
          reason,
          actor,
          rejectedDocIds: decision === "docs_requested" ? rejectedDocIds : undefined,
          docRejectionReason: decision === "docs_requested" ? docRejectionReason : undefined,
          provisionedTenantId,
          verification,
        }),
      );
      toast({
        title: `KYB ${KYB_STATUS_META[decision].label}`,
        description:
          decision === "approved" && provisionedTenantId
            ? `${item.tenantName} approved & registered (${provisionedTenantId}) in Onboarding. Launch Go-Live Wizard to activate.`
            : decision === "docs_requested" && rejectedDocIds.length > 0
              ? `${item.tenantName} updated — ${rejectedDocIds.length} document(s) flagged for applicant re-upload on /apply.`
              : `${item.tenantName} updated with logged compliance audit entry.`,
      });
      setConfirmRejectOpen(false);
      setKybModal(null);
      setKybReason("");
      setKybVerification(null);
      setRejectedDocIds([]);
      setDocRejectionReason("");
    } catch (err) {
      toast({
        title: "Cannot save KYB decision",
        description:
          err instanceof Error ? err.message : "Review the decision details and try again.",
        variant: "destructive",
      });
    }
  };

  const handleKybSubmit = () => {
    if (!kybModal) return;
    if (kybModal.decision === "rejected") {
      setConfirmRejectOpen(true);
      return;
    }
    commitKybDecision();
  };

  const validateRollout = (): number | null => {
    const numPct = Number(rolloutPct);
    if (rolloutStage !== "rolled_back" && (!Number.isFinite(numPct) || numPct < 0 || numPct > 100)) {
      setRolloutError("Rollout percentage must be between 0 and 100.");
      return null;
    }
    if (rolloutReason.trim().length < 5) {
      setRolloutError("Enter a change justification of at least 5 characters.");
      return null;
    }
    setRolloutError(null);
    return rolloutStage === "rolled_back" ? 0 : Math.round(numPct);
  };

  const commitRolloutChange = () => {
    if (!canManageGovernance || !rolloutVersion) return;
    const effectivePct = validateRollout();
    if (effectivePct === null) return;
    try {
      mutatePlatformKybStatus((prev) =>
        advanceEngineRollout(prev, {
          version: rolloutVersion,
          nextStage: rolloutStage,
          rolloutPct: effectivePct,
          reason: rolloutReason,
          actor,
        }),
      );
      toast({
        title: `Rule engine ${rolloutVersion} updated`,
        description: `Stage set to ${rolloutStage.toUpperCase()} (${effectivePct}%).`,
      });
      setConfirmRollbackOpen(false);
      setRolloutVersion(null);
      setRolloutReason("");
      setRolloutError(null);
    } catch (err) {
      toast({
        title: "Cannot update rollout",
        description: err instanceof Error ? err.message : "Check rollout parameters.",
        variant: "destructive",
      });
    }
  };

  const handleRolloutSubmit = () => {
    const effectivePct = validateRollout();
    if (effectivePct === null) return;
    if (rolloutStage === "rolled_back") {
      setConfirmRollbackOpen(true);
      return;
    }
    commitRolloutChange();
  };

  const handlePinTenant = () => {
    if (!canManageGovernance) return;
    try {
      mutatePlatformKybStatus((prev) =>
        pinTenantToEngineVersion(prev, {
          tenantId: pinTenantId,
          version: pinVersion,
          reason: pinReason,
          actor,
        }),
      );
      const tName = resolveTenantLabel(pinTenantId);
      toast({
        title: "Tenant engine version pinned",
        description: `${tName} is now pinned to ${pinVersion}.`,
      });
      setPinReason("");
    } catch (err) {
      toast({
        title: "Reason required",
        description: err instanceof Error ? err.message : "Enter an audit reason.",
        variant: "destructive",
      });
    }
  };

  const handleConfirmUnpin = () => {
    if (!canManageGovernance || !unpinTarget) return;
    try {
      mutatePlatformKybStatus((prev) =>
        unpinTenantFromEngineVersion(prev, {
          tenantId: unpinTarget.tenantId,
          reason: unpinReason,
          actor,
        }),
      );
      toast({
        title: "Tenant unpinned",
        description: `${unpinTarget.tenantLabel} removed from ${unpinTarget.version} and returned to fleet rollout.`,
      });
      setUnpinTarget(null);
      setUnpinReason("");
    } catch (err) {
      toast({
        title: "Reason required",
        description: err instanceof Error ? err.message : "Enter an audit reason (min 5 chars).",
        variant: "destructive",
      });
    }
  };

  const handlePublishIncident = () => {
    if (!canManageGovernance) return;
    try {
      const nextState = mutatePlatformKybStatus((prev) =>
        publishStatusIncident(prev, {
          title: incidentTitle,
          severity: incidentSeverity,
          affectedComponentIds: [incidentComponentId],
          message: incidentMessage,
          actor,
        }),
      );
      const published = nextState.incidents[0];
      const bannerSeverity =
        incidentSeverity === "critical"
          ? "critical"
          : incidentSeverity === "major"
            ? "warning"
            : "info";
      const centerSeverity =
        incidentSeverity === "critical"
          ? "critical"
          : incidentSeverity === "major"
            ? "high"
            : "medium";
      const cmp = state.components.find((c) => c.id === incidentComponentId);
      const category =
        incidentComponentId === "cmp-mt5-bridge"
          ? "bridge-degradation"
          : incidentComponentId === "cmp-payout-rails"
            ? "payout-advisory"
            : "lp-latency";

      publishGlobalIncidentBanner({
        incidentId: published?.id,
        title: incidentTitle.trim(),
        message: incidentMessage.trim(),
        category,
        severity: bannerSeverity,
        target: "all",
        publishedBy: actor,
      });

      const createdCenterIncident = createIncident(
        {
          title: incidentTitle.trim(),
          severity: centerSeverity,
          affectedTenantIds: liveTenants.map((t) => t.id),
          affectedServices: [cmp?.name ?? incidentComponentId],
          currentImpact: incidentMessage.trim(),
          owner: actor,
          runbook: "RB-STATUS-001",
        },
        actor,
      );

      // Persist cross-store link so resolving here also resolves Incident Center.
      if (published?.id && createdCenterIncident?.id) {
        mutatePlatformKybStatus((prev) => ({
          ...prev,
          incidents: prev.incidents.map((inc) =>
            inc.id === published.id
              ? { ...inc, incidentCenterId: createdCenterIncident.id }
              : inc,
          ),
        }));
      }

      toast({
        title: "Status incident published",
        description: "Public status feed, Incident Center, and cross-app global incident banner updated.",
      });
      setIncidentOpen(false);
      setIncidentTitle("");
      setIncidentMessage("");
    } catch (err) {
      toast({
        title: "Incomplete incident details",
        description: err instanceof Error ? err.message : "Provide title and status update.",
        variant: "destructive",
      });
    }
  };

  const handleResolveIncident = () => {
    if (!canManageGovernance || !resolveIncidentId) return;
    const targetIncident = state.incidents.find((i) => i.id === resolveIncidentId);
    try {
      mutatePlatformKybStatus((prev) =>
        resolveStatusIncident(prev, {
          incidentId: resolveIncidentId,
          resolutionNote: resolveNote,
          actor,
        }),
      );
      if (targetIncident?.incidentCenterId) {
        setIncidentOverride(targetIncident.incidentCenterId, { severity: "resolved" });
      }
      for (const banner of readGlobalIncidentBanners()) {
        if (banner.active && banner.incidentId === resolveIncidentId) {
          resolveGlobalIncidentBanner(banner.id);
        }
      }
      toast({
        title: "Incident resolved",
        description: "Affected components restored to Operational, Incident Center updated, and global banner cleared.",
      });
      setResolveIncidentId(null);
      setResolveNote("");
    } catch (err) {
      toast({
        title: "Resolution note required",
        description: err instanceof Error ? err.message : "Provide a post-resolution summary.",
        variant: "destructive",
      });
    }
  };

  const commitComponentStatusChange = (componentId: string, nextStatus: ComponentHealth) => {
    if (!canManageGovernance) return;
    mutatePlatformKybStatus((prev) =>
      updateComponentHealth(prev, {
        componentId,
        status: nextStatus,
        reason: `Operator manually updated component status to ${nextStatus}.`,
        actor,
      }),
    );
    toast({
      title: "Component status updated",
      description: `Status page component set to ${HEALTH_META[nextStatus].label}.`,
    });
  };

  const handleComponentStatusChange = (
    componentId: string,
    componentName: string,
    nextStatus: ComponentHealth,
  ) => {
    if (!canManageGovernance) return;
    if (nextStatus === "partial_outage" || nextStatus === "major_outage") {
      setPendingOutage({ componentId, componentName, nextStatus });
      return;
    }
    commitComponentStatusChange(componentId, nextStatus);
  };

  const handleExportStatusFeed = () => {
    const json = buildPublicStatusFeedJson(state);
    triggerTextFileDownload(
      `pfaas-public-status-${new Date().toISOString().slice(0, 10)}.json`,
      json,
      "application/json;charset=utf-8",
    );
    toast({
      title: "Public status JSON exported",
      description: "Downloaded machine-readable status feed for tenant portals.",
    });
  };

  const handleExportKybCsv = () => {
    exportToCsv(
      filteredKybCases,
      [
        { key: "id", header: "Case ID", value: (c) => c.id },
        { key: "code", header: "Application Code", value: (c) => c.applicationCode },
        { key: "tenant", header: "Brand Name", value: (c) => c.tenantName },
        { key: "entity", header: "Legal Entity", value: (c) => c.legalEntity },
        { key: "jurisdiction", header: "Jurisdiction", value: (c) => c.jurisdiction },
        { key: "status", header: "Status", value: (c) => c.status },
        { key: "risk", header: "Risk Tier", value: (c) => c.riskTier },
        { key: "ubo", header: "UBO Verified", value: (c) => (c.uboVerified ? "Yes" : "No") },
        { key: "sanctions", header: "Sanctions", value: (c) => c.sanctionsScreening },
        { key: "updatedBy", header: "Updated By", value: (c) => c.updatedBy },
      ],
      "platform-kyb-queue.csv",
    );
    recordAudit({
      actor,
      action: "kyb.queue_exported",
      target: "platform-kyb-queue.csv",
      severity: "info",
      detail: `Exported ${filteredKybCases.length} filtered KYB case(s) to CSV.`,
    });
  };

  const handleExportAuditCsv = () => {
    exportToCsv(
      filteredAudit,
      [
        { key: "id", header: "Entry ID", value: (e) => e.id },
        { key: "domain", header: "Domain", value: (e) => e.domain },
        { key: "action", header: "Action", value: (e) => e.action },
        { key: "target", header: "Target", value: (e) => e.targetId },
        { key: "actor", header: "Actor", value: (e) => e.actor },
        { key: "reason", header: "Reason", value: (e) => e.reason },
        { key: "timestamp", header: "Timestamp (UTC)", value: (e) => e.timestamp },
      ],
      "kyb-rollout-audit-log.csv",
    );
    recordAudit({
      actor,
      action: "kyb.audit_exported",
      target: "kyb-rollout-audit-log.csv",
      severity: "info",
      detail: `Exported ${filteredAudit.length} governance audit row(s) to CSV.`,
    });
  };

  const navigateApprovedTenant = (
    item: TenantKybCase,
    targetView: "go-live-wizard" | "tenant-detail",
  ) => {
    const candidateId = item.provisionedTenantId ?? item.tenantId;
    if (!liveTenantIdSet.has(candidateId)) {
      toast({
        title: "Tenant not in live roster",
        description: `${item.tenantName} (${candidateId}) is a seeded/archived KYB record and has no active workspace in the current tenant store.`,
        variant: "destructive",
      });
      return;
    }
    if (targetView === "go-live-wizard") {
      navigate("go-live-wizard", { tenant: candidateId });
    } else {
      navigate("tenant-detail", { id: candidateId });
    }
  };

  return (
    <Page>
      <PageContent className="space-y-6">
        {/* ══ ZONE 1: Terra Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  kpis.activeIncidents > 0
                    ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    : kpis.pendingKyb > 0
                      ? "border-primary/30 bg-primary/10 text-primary"
                      : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                )}
              >
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    kpis.activeIncidents > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : kpis.pendingKyb > 0
                        ? "bg-primary"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {kpis.activeIncidents > 0
                  ? `${kpis.activeIncidents} active status incident${kpis.activeIncidents === 1 ? "" : "s"}`
                  : kpis.pendingKyb > 0
                    ? `${kpis.pendingKyb} KYB review${kpis.pendingKyb === 1 ? "" : "s"} pending`
                    : "All systems operational"}
              </span>
              {!canManageGovernance ? (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                KYB, Engine Rollouts &amp; Status
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Underwrite onboarding prop firms (KYB/UBO), manage staged rule-engine rollouts per tenant, and publish live incidents to the tenant status page.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button variant="outline" size="sm" asChild className="h-8 text-xs">
              <Link href="/apply">
                <ExternalLink className="me-1.5 h-3.5 w-3.5" /> Founder Intake (/apply)
              </Link>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportStatusFeed}
              className="h-8 text-xs"
            >
              <Download className="me-1.5 h-3.5 w-3.5" /> Status JSON
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 text-xs"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            {canManageGovernance ? (
              <Button size="sm" onClick={() => setIncidentOpen(true)} className="h-8 text-xs">
                <Radio className="me-1.5 h-3.5 w-3.5" /> Publish Incident
              </Button>
            ) : null}
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="KYB and status metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => setActiveTab("kyb")}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Pending Tenant KYB</span>
              <FileCheck2
                className={cn(
                  "h-4 w-4 shrink-0",
                  kpis.pendingKyb > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {kpis.pendingKyb}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              awaiting UBO / payment underwriting
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("rollouts")}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Engine Releases</span>
              <Cpu className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {state.engineReleases.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {kpis.pinnedTenants} tenant{kpis.pinnedTenants === 1 ? "" : "s"} explicitly pinned
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("status")}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Status Incidents</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  kpis.activeIncidents > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {kpis.activeIncidents}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {kpis.degradedComponents} component(s) non-operational
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Governance Audit Events</span>
              <Activity className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {state.auditLog.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              immutable operator decisions
            </p>
          </div>
        </section>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList className="w-full justify-start overflow-x-auto">
            <TabsTrigger value="kyb">Tenant KYB Queue ({state.kybCases.length})</TabsTrigger>
            <TabsTrigger value="rollouts">Rule Engine Rollouts ({state.engineReleases.length})</TabsTrigger>
            <TabsTrigger value="status">Public Status Page ({state.components.length})</TabsTrigger>
          </TabsList>

          {/* ── TAB 1: TENANT KYB ── */}
          <TabsContent value="kyb" className="space-y-4">
            <Card>
              <CardHeader className="flex flex-col gap-3 pb-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <div className="text-sm font-medium">Prop Firm KYB &amp; Underwriting Queue</div>
                  <p className="text-xs text-muted-foreground">
                    Verify corporate registration, beneficial owners (UBO), sanctions screening, and payout rail underwriting before lifting live tenant limits.
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={handleExportKybCsv} className="h-8 text-xs">
                  <Download className="me-1.5 h-3.5 w-3.5" /> Export KYB CSV
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {/* Search + filters */}
                <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/20 p-2.5">
                  <div className="relative min-w-[200px] flex-1">
                    <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={kybSearch}
                      onChange={(e) => setKybSearch(e.target.value)}
                      placeholder="Search case ID, brand, entity, or domain…"
                      className="h-8 bg-background ps-8 pe-8 text-xs"
                      aria-label="Search KYB cases"
                    />
                    {kybSearch ? (
                      <button
                        type="button"
                        onClick={() => setKybSearch("")}
                        aria-label="Clear KYB search"
                        className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                  <Select
                    value={kybStatusFilter}
                    onValueChange={(v) => setKybStatusFilter(v as typeof kybStatusFilter)}
                  >
                    <SelectTrigger className="h-8 w-[150px] bg-background text-xs">
                      <SelectValue placeholder="Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All statuses</SelectItem>
                      <SelectItem value="pending">Pending Review</SelectItem>
                      <SelectItem value="docs_requested">Docs Requested</SelectItem>
                      <SelectItem value="approved">Approved</SelectItem>
                      <SelectItem value="rejected">Rejected</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select
                    value={kybRiskFilter}
                    onValueChange={(v) => setKybRiskFilter(v as typeof kybRiskFilter)}
                  >
                    <SelectTrigger className="h-8 w-[140px] bg-background text-xs">
                      <SelectValue placeholder="Risk tier" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All risk tiers</SelectItem>
                      <SelectItem value="high">High Risk</SelectItem>
                      <SelectItem value="medium">Medium Risk</SelectItem>
                      <SelectItem value="low">Low Risk</SelectItem>
                    </SelectContent>
                  </Select>
                  {kybActiveFilters > 0 ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 text-xs"
                      onClick={() => {
                        setKybSearch("");
                        setKybStatusFilter("all");
                        setKybRiskFilter("all");
                      }}
                    >
                      Clear ({kybActiveFilters})
                    </Button>
                  ) : null}
                </div>

                {filteredKybCases.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed py-10 text-center">
                    <FileCheck2 className="h-7 w-7 text-muted-foreground/60" />
                    <p className="text-sm font-medium text-foreground">No KYB cases match your filters</p>
                    <p className="text-xs text-muted-foreground">
                      Clear the search or adjust status/risk filters to see the full queue.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setKybSearch("");
                        setKybStatusFilter("all");
                        setKybRiskFilter("all");
                      }}
                    >
                      Clear filters
                    </Button>
                  </div>
                ) : (
                  filteredKybCases.map((item) => {
                    const meta = KYB_STATUS_META[item.status];
                    const targetTenantId = item.provisionedTenantId ?? item.tenantId;
                    const existsInRoster = liveTenantIdSet.has(targetTenantId);
                    return (
                      <div
                        key={item.id}
                        className="flex flex-col gap-3 rounded-lg border p-4 lg:flex-row lg:items-center lg:justify-between"
                      >
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs text-muted-foreground">{item.id}</span>
                            {item.brandColor ? (
                              <span
                                className="inline-block h-3 w-3 shrink-0 rounded-full border"
                                style={{ backgroundColor: item.brandColor }}
                                title={`Brand color ${item.brandColor}`}
                              />
                            ) : null}
                            <span className="text-sm font-semibold">{item.tenantName}</span>
                            <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                            {item.saasPlan ? (
                              <StatusBadge tone="info">{item.saasPlan.toUpperCase()} PLAN</StatusBadge>
                            ) : null}
                            <StatusBadge
                              tone={
                                item.riskTier === "high"
                                  ? "danger"
                                  : item.riskTier === "medium"
                                    ? "warning"
                                    : "success"
                              }
                            >
                              {item.riskTier.toUpperCase()} RISK
                            </StatusBadge>
                            {item.status === "approved" && !existsInRoster ? (
                              <Badge variant="outline" className="text-[11px] text-muted-foreground">
                                Seeded · not in live roster
                              </Badge>
                            ) : null}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            <span className="font-medium text-foreground">{item.legalEntity}</span> ·{" "}
                            {item.jurisdiction} · Reg:{" "}
                            <span className="font-mono">{item.registrationNumber}</span>
                            {item.customDomain ? (
                              <>
                                {" "}·{" "}
                                <span className="inline-flex items-center gap-1 font-mono text-foreground">
                                  <Globe className="h-3 w-3" /> {item.customDomain}
                                </span>
                              </>
                            ) : null}
                          </div>
                          {item.documents && item.documents.length > 0 ? (
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {item.documents.map((doc) => (
                                <span
                                  key={doc.id}
                                  className="inline-flex items-center gap-1 rounded border bg-muted/40 px-2 py-0.5 font-mono text-[11px] text-muted-foreground"
                                  title={`SHA-256 ${doc.checksum} · ${doc.sizeLabel}`}
                                >
                                  <FileCheck2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                                  {doc.filename} ({doc.sizeLabel})
                                </span>
                              ))}
                            </div>
                          ) : null}
                          <div className="flex flex-wrap gap-3 text-xs">
                            <span>
                              UBO:{" "}
                              <strong
                                className={
                                  item.uboVerified
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-amber-600 dark:text-amber-400"
                                }
                              >
                                {item.uboVerified ? "Verified" : "Pending"}
                              </strong>
                            </span>
                            <span>
                              Sanctions:{" "}
                              <strong
                                className={
                                  item.sanctionsScreening === "clear"
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-rose-600 dark:text-rose-400"
                                }
                              >
                                {item.sanctionsScreening === "clear" ? "Clear" : "Manual Review"}
                              </strong>
                            </span>
                            <span>
                              Payment Rail:{" "}
                              <strong className="capitalize">
                                {item.paymentUnderwritingStatus.replace("_", " ")}
                              </strong>
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Latest note: {item.lastDecisionNote} ({item.updatedBy})
                          </p>
                        </div>

                        <div className="flex shrink-0 flex-wrap gap-2">
                          {item.status === "approved" ? (
                            <>
                              <Button
                                size="sm"
                                variant="default"
                                onClick={() => navigateApprovedTenant(item, "go-live-wizard")}
                              >
                                <Rocket className="me-1.5 h-3.5 w-3.5" /> Launch Go-Live Wizard
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => navigateApprovedTenant(item, "tenant-detail")}
                              >
                                <Building2 className="me-1.5 h-3.5 w-3.5" /> Open Tenant Detail
                              </Button>
                            </>
                          ) : canManageGovernance ? (
                            <>
                              <Button
                                size="sm"
                                variant="default"
                                onClick={() => openKybDecision(item, "approved")}
                              >
                                <CheckCircle2 className="me-1.5 h-3.5 w-3.5" /> Approve KYB
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openKybDecision(item, "docs_requested")}
                              >
                                Request Docs
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                disabled={item.status === "rejected"}
                                onClick={() => openKybDecision(item, "rejected")}
                              >
                                Reject
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── TAB 2: RULE ENGINE STAGED ROLLOUT ── */}
          <TabsContent value="rollouts" className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-3">
              {state.engineReleases.map((rel) => (
                <Card key={rel.version}>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <GitBranch className="h-4 w-4 text-primary" />
                        <span className="font-mono text-sm font-semibold">{rel.version}</span>
                      </div>
                      <StatusBadge
                        tone={
                          rel.stage === "ga"
                            ? "success"
                            : rel.stage === "rolled_back"
                              ? "danger"
                              : "info"
                        }
                      >
                        {rel.stage.toUpperCase()} · {rel.rolloutPct}%
                      </StatusBadge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Codename: {rel.codename} · Published {rel.publishedAt.slice(0, 10)}
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <p className="text-xs leading-relaxed text-muted-foreground">{rel.releaseNotes}</p>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full bg-primary transition-all"
                        style={{ width: `${rel.rolloutPct}%` }}
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="text-[11px] font-medium text-muted-foreground">
                        Pinned Tenants ({rel.pinnedTenantIds.length})
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {rel.pinnedTenantIds.length === 0 ? (
                          <span className="text-xs text-muted-foreground">None pinned</span>
                        ) : (
                          rel.pinnedTenantIds.map((tid) => {
                            const label = resolveTenantLabel(tid);
                            return (
                              <span
                                key={tid}
                                className="inline-flex items-center gap-1 rounded border bg-muted/40 px-2 py-0.5 text-[11px]"
                              >
                                <Building2 className="h-3 w-3 text-muted-foreground" />
                                {label}
                                {canManageGovernance ? (
                                  <button
                                    type="button"
                                    aria-label={`Unpin ${label} from ${rel.version}`}
                                    onClick={() => {
                                      setUnpinTarget({
                                        tenantId: tid,
                                        tenantLabel: label,
                                        version: rel.version,
                                      });
                                      setUnpinReason("");
                                    }}
                                    className="ms-0.5 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                ) : null}
                              </span>
                            );
                          })
                        )}
                      </div>
                    </div>
                    {canManageGovernance ? (
                      <div className="flex gap-2 pt-1">
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex-1"
                          onClick={() => {
                            setRolloutVersion(rel.version);
                            setRolloutStage(rel.stage === "canary" ? "staged" : "ga");
                            setRolloutPct(rel.stage === "canary" ? "25" : "100");
                            setRolloutReason("");
                            setRolloutError(null);
                          }}
                        >
                          Adjust Rollout
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          aria-label={`Rollback ${rel.version}`}
                          onClick={() => {
                            setRolloutVersion(rel.version);
                            setRolloutStage("rolled_back");
                            setRolloutPct("0");
                            setRolloutReason("");
                            setRolloutError(null);
                          }}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              ))}
            </div>

            <Card>
              <CardHeader className="pb-2">
                <div className="text-sm font-medium">Pin Specific Tenant to Rule Engine Version</div>
                <p className="text-xs text-muted-foreground">
                  Safely enroll a single prop firm into a canary release or lock an enterprise tenant onto an LTS evaluator.
                </p>
              </CardHeader>
              <CardContent className="grid items-end gap-3 md:grid-cols-4">
                <div className="space-y-1.5">
                  <Label>Tenant</Label>
                  <Select
                    value={pinTenantId}
                    disabled={!canManageGovernance}
                    onValueChange={setPinTenantId}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {liveTenants.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Target Engine Version</Label>
                  <Select
                    value={pinVersion}
                    disabled={!canManageGovernance}
                    onValueChange={setPinVersion}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {state.engineReleases.map((r) => (
                        <SelectItem key={r.version} value={r.version}>
                          {r.version} ({r.stage.toUpperCase()})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Audit Reason</Label>
                  <Input
                    disabled={!canManageGovernance}
                    value={pinReason}
                    onChange={(e) => setPinReason(e.target.value)}
                    placeholder="e.g. Tenant opted into Cobalt beta"
                  />
                </div>
                <Button disabled={!canManageGovernance} onClick={handlePinTenant}>
                  Pin Tenant Version
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── TAB 3: PUBLIC STATUS PAGE ── */}
          <TabsContent value="status" className="space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <div className="text-sm font-medium">Live Service Components</div>
                <p className="text-xs text-muted-foreground">
                  Changes immediately update the public status JSON feed consumed by tenant admin consoles and trader portals.
                </p>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {state.components.map((cmp) => {
                  const meta = HEALTH_META[cmp.status];
                  return (
                    <div
                      key={cmp.id}
                      className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium">{cmp.name}</span>
                          <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {cmp.group} · 30d Uptime:{" "}
                          <span className="font-mono">{cmp.uptime30dPct.toFixed(2)}%</span> · Avg Latency:{" "}
                          <span className="font-mono">{cmp.latencyMs}ms</span>
                        </div>
                      </div>
                      <Select
                        value={cmp.status}
                        disabled={!canManageGovernance}
                        onValueChange={(val) =>
                          handleComponentStatusChange(
                            cmp.id,
                            cmp.name,
                            val as ComponentHealth,
                          )
                        }
                      >
                        <SelectTrigger className="h-8 w-44 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="operational">Operational</SelectItem>
                          <SelectItem value="degraded">Degraded</SelectItem>
                          <SelectItem value="partial_outage">Partial Outage</SelectItem>
                          <SelectItem value="major_outage">Major Outage</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div>
                  <div className="text-sm font-medium">Published Status Incidents</div>
                  <p className="text-xs text-muted-foreground">
                    Customer-facing incident advisories with resolution history.
                  </p>
                </div>
                {canManageGovernance ? (
                  <Button size="sm" variant="outline" onClick={() => setIncidentOpen(true)}>
                    New Advisory
                  </Button>
                ) : null}
              </CardHeader>
              <CardContent className="space-y-3">
                {state.incidents.length === 0 ? (
                  <p className="rounded-md border border-dashed p-6 text-center text-xs text-muted-foreground">
                    No status incidents published.
                  </p>
                ) : (
                  state.incidents.map((inc) => (
                    <div key={inc.id} className="space-y-2 rounded-lg border p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-muted-foreground">{inc.id}</span>
                          <span className="text-sm font-semibold">{inc.title}</span>
                          <StatusBadge
                            tone={
                              inc.status === "resolved"
                                ? "success"
                                : inc.severity === "critical"
                                  ? "danger"
                                  : "warning"
                            }
                          >
                            {inc.status.toUpperCase()} · {inc.severity.toUpperCase()}
                          </StatusBadge>
                          {inc.incidentCenterId ? (
                            <Badge variant="outline" className="font-mono text-[11px]">
                              Linked: {inc.incidentCenterId}
                            </Badge>
                          ) : null}
                        </div>
                        {inc.status !== "resolved" && canManageGovernance ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setResolveIncidentId(inc.id);
                              setResolveNote("");
                            }}
                          >
                            Mark Resolved
                          </Button>
                        ) : null}
                      </div>
                      <p className="whitespace-pre-line text-xs text-muted-foreground">{inc.message}</p>
                      <div className="text-[11px] text-muted-foreground">
                        Posted by {inc.author} · Created {inc.createdAt.slice(0, 16).replace("T", " ")} UTC
                        {inc.resolvedAt
                          ? ` · Resolved ${inc.resolvedAt.slice(0, 16).replace("T", " ")} UTC`
                          : ""}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* Governance audit trail with search, domain filter & CSV export */}
        <Card>
          <CardHeader className="flex flex-col gap-3 pb-3 md:flex-row md:items-center md:justify-between">
            <div className="text-sm font-medium">KYB, Rollout &amp; Status Audit Trail</div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-52">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Filter audit trail…"
                  className="h-8 ps-8 pe-7 text-xs"
                  aria-label="Filter governance audit trail"
                />
                {auditSearch ? (
                  <button
                    type="button"
                    onClick={() => setAuditSearch("")}
                    aria-label="Clear audit search"
                    className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
              <Select
                value={auditDomainFilter}
                onValueChange={(v) => setAuditDomainFilter(v as typeof auditDomainFilter)}
              >
                <SelectTrigger className="h-8 w-[145px] text-xs">
                  <SelectValue placeholder="Domain" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All domains</SelectItem>
                  <SelectItem value="kyb">KYB</SelectItem>
                  <SelectItem value="engine_rollout">Engine Rollout</SelectItem>
                  <SelectItem value="status_page">Status Page</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="outline" size="sm" onClick={handleExportAuditCsv} className="h-8 text-xs">
                <Download className="me-1.5 h-3.5 w-3.5" /> Export CSV
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {filteredAudit.length === 0 ? (
              <p className="rounded-md border border-dashed p-6 text-center text-xs text-muted-foreground">
                No audit entries match the current filters.
              </p>
            ) : (
              filteredAudit.slice(0, 20).map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/20 px-3 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge tone="muted">{entry.domain}</StatusBadge>
                    <span className="font-mono font-medium">{entry.action}</span>
                    <span className="text-muted-foreground">on {entry.targetId}</span>
                    <span>— {entry.reason}</span>
                  </div>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {entry.actor} · {entry.timestamp.slice(0, 16).replace("T", " ")} UTC
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </PageContent>

      {/* KYB Decision Dialog */}
      <Dialog
        open={!!kybModal}
        onOpenChange={(open) => {
          if (!open) {
            setKybModal(null);
            setConfirmRejectOpen(false);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif">
              {kybModal ? `${KYB_STATUS_META[kybModal.decision].label} — ${kybModal.item.tenantName}` : ""}
            </DialogTitle>
            <DialogDescription>
              Every KYB underwriting decision requires a compliance reason recorded to the immutable governance log.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {kybModal?.decision === "approved" ? (
              <div className="space-y-2 rounded-md border bg-muted/20 p-3">
                <div>
                  <p className="text-xs font-semibold">Reviewer verification checklist</p>
                  <p className="text-xs text-muted-foreground">
                    Approval records these checks as cleared. Confirm each only after reviewing its evidence.
                  </p>
                </div>
                {(
                  [
                    ["uboVerified", "Beneficial owner identity and ownership verified"],
                    ["sanctionsCleared", "Sanctions screening completed with no unresolved matches"],
                    ["paymentUnderwritingApproved", "Payment rail underwriting approved"],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className="flex items-start gap-2">
                    <Checkbox
                      id={`kyb-check-${key}`}
                      checked={kybVerification?.[key] ?? false}
                      onCheckedChange={(checked) =>
                        setKybVerification((prev) =>
                          prev ? { ...prev, [key]: checked === true } : prev,
                        )
                      }
                    />
                    <Label
                      htmlFor={`kyb-check-${key}`}
                      className="text-xs font-normal leading-tight"
                    >
                      {label}
                    </Label>
                  </div>
                ))}
                {(kybModal.item.documents ?? []).map((doc) => (
                  <div key={doc.id} className="flex items-start gap-2">
                    <Checkbox
                      id={`kyb-verify-${doc.id}`}
                      checked={
                        kybVerification?.verifiedDocumentIds.includes(doc.id) ?? false
                      }
                      onCheckedChange={(checked) =>
                        setKybVerification((prev) => {
                          if (!prev) return prev;
                          const verifiedDocumentIds =
                            checked === true
                              ? [...new Set([...prev.verifiedDocumentIds, doc.id])]
                              : prev.verifiedDocumentIds.filter((id) => id !== doc.id);
                          return { ...prev, verifiedDocumentIds };
                        })
                      }
                    />
                    <Label
                      htmlFor={`kyb-verify-${doc.id}`}
                      className="text-xs font-normal leading-tight"
                    >
                      Verify document: {doc.label}
                      {doc.status === "verified" ? " (already verified)" : ""}
                    </Label>
                  </div>
                ))}
              </div>
            ) : null}
            {kybModal?.decision === "docs_requested" &&
            kybModal.item.documents &&
            kybModal.item.documents.length > 0 ? (
              <div className="space-y-2 rounded-md border bg-muted/20 p-3">
                <Label className="text-xs font-semibold">
                  Select Documents Requiring Re-upload ({rejectedDocIds.length} selected)
                </Label>
                <div className="space-y-2">
                  {kybModal.item.documents.map((doc) => {
                    const checked = rejectedDocIds.includes(doc.id);
                    return (
                      <div key={doc.id} className="flex items-start gap-2.5">
                        <Checkbox
                          id={`kyb-doc-${doc.id}`}
                          checked={checked}
                          onCheckedChange={(val) => {
                            setRejectedDocIds((prev) =>
                              val === true
                                ? [...new Set([...prev, doc.id])]
                                : prev.filter((id) => id !== doc.id),
                            );
                          }}
                        />
                        <Label
                          htmlFor={`kyb-doc-${doc.id}`}
                          className="grid cursor-pointer gap-0.5 text-xs font-normal leading-tight"
                        >
                          <span className="font-medium text-foreground">{doc.label}</span>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {doc.filename} ({doc.sizeLabel})
                          </span>
                        </Label>
                      </div>
                    );
                  })}
                </div>
                <div className="space-y-1 pt-1">
                  <Label className="text-xs">Document Rejection Reason (shown inline on /apply)</Label>
                  <Input
                    value={docRejectionReason}
                    onChange={(e) => setDocRejectionReason(e.target.value)}
                    placeholder="e.g. Passport scan cropped; please upload notarized full-page copy"
                  />
                </div>
              </div>
            ) : null}
            <div className="space-y-2">
              <Label>Compliance Reason (minimum 5 characters)</Label>
              <Textarea
                value={kybReason}
                onChange={(e) => setKybReason(e.target.value)}
                placeholder="Cite registry check, UBO verification, or missing documents..."
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setKybModal(null)}>
              Cancel
            </Button>
            <Button
              variant={kybModal?.decision === "rejected" ? "destructive" : "default"}
              onClick={handleKybSubmit}
              disabled={
                kybReason.trim().length < 5 ||
                (kybModal?.decision === "approved" &&
                  (!kybVerification?.uboVerified ||
                    !kybVerification.sanctionsCleared ||
                    !kybVerification.paymentUnderwritingApproved ||
                    (kybModal.item.documents ?? []).some(
                      (doc) =>
                        !kybVerification.verifiedDocumentIds.includes(doc.id),
                    )))
              }
            >
              {kybModal?.decision === "rejected" ? "Reject KYB Case…" : "Confirm KYB Decision"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm KYB Reject AlertDialog */}
      <AlertDialog open={confirmRejectOpen} onOpenChange={setConfirmRejectOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm KYB rejection?</AlertDialogTitle>
            <AlertDialogDescription>
              {kybModal
                ? `Rejecting ${kybModal.item.tenantName} (${kybModal.item.id}) blocks tenant provisioning and records an immutable compliance rejection entry.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep reviewing</AlertDialogCancel>
            <AlertDialogAction
              onClick={commitKybDecision}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Confirm Rejection
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Rule Engine Rollout Dialog */}
      <Dialog
        open={!!rolloutVersion}
        onOpenChange={(open) => {
          if (!open) {
            setRolloutVersion(null);
            setRolloutError(null);
            setConfirmRollbackOpen(false);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif">
              Update Rule Engine Rollout — {rolloutVersion}
            </DialogTitle>
            <DialogDescription>
              Control staged rollout percentage or trigger an immediate rollback to protect live tenant accounts.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1.5">
              <Label>Rollout Stage</Label>
              <Select
                value={rolloutStage}
                onValueChange={(v) => {
                  const next = v as RolloutStage;
                  setRolloutStage(next);
                  if (next === "rolled_back") {
                    setRolloutPct("0");
                  }
                  setRolloutError(null);
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="canary">Canary</SelectItem>
                  <SelectItem value="staged">Staged</SelectItem>
                  <SelectItem value="ga">General Availability (GA)</SelectItem>
                  <SelectItem value="rolled_back">Rolled Back (0%)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Fleet Rollout Percentage (0–100)</Label>
              <Input
                type="number"
                min={0}
                max={100}
                value={rolloutPct}
                onChange={(e) => {
                  setRolloutPct(e.target.value);
                  setRolloutError(null);
                }}
                disabled={rolloutStage === "rolled_back"}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Change Justification (minimum 5 characters)</Label>
              <Textarea
                value={rolloutReason}
                onChange={(e) => {
                  setRolloutReason(e.target.value);
                  setRolloutError(null);
                }}
                placeholder="Explain soak-test results or rollback trigger..."
                rows={3}
              />
            </div>
            {rolloutError ? (
              <p role="alert" className="text-[11px] font-medium text-destructive">
                {rolloutError}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRolloutVersion(null)}>
              Cancel
            </Button>
            <Button
              variant={rolloutStage === "rolled_back" ? "destructive" : "default"}
              onClick={handleRolloutSubmit}
            >
              {rolloutStage === "rolled_back" ? "Rollback Engine…" : "Apply Rollout Change"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Engine Rollback AlertDialog */}
      <AlertDialog open={confirmRollbackOpen} onOpenChange={setConfirmRollbackOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm rule engine rollback?</AlertDialogTitle>
            <AlertDialogDescription>
              Rolling back {rolloutVersion} drops fleet traffic to 0% immediately and logs a rollback audit event.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={commitRolloutChange}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Confirm Rollback (0%)
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Unpin Tenant Dialog */}
      <Dialog
        open={!!unpinTarget}
        onOpenChange={(open) => {
          if (!open) {
            setUnpinTarget(null);
            setUnpinReason("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif">
              Unpin {unpinTarget?.tenantLabel}
            </DialogTitle>
            <DialogDescription>
              Remove {unpinTarget?.tenantLabel} from {unpinTarget?.version} so it follows the standard fleet rollout stage.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Audit Reason (minimum 5 characters)</Label>
            <Textarea
              value={unpinReason}
              onChange={(e) => setUnpinReason(e.target.value)}
              placeholder="e.g. Canary verification complete, moving to GA fleet"
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUnpinTarget(null)}>
              Cancel
            </Button>
            <Button disabled={unpinReason.trim().length < 5} onClick={handleConfirmUnpin}>
              Confirm Unpin
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Component Outage AlertDialog */}
      <AlertDialog
        open={!!pendingOutage}
        onOpenChange={(open) => {
          if (!open) setPendingOutage(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Declare component outage?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingOutage
                ? `Setting "${pendingOutage.componentName}" to ${HEALTH_META[pendingOutage.nextStatus].label} updates the public status feed immediately for all tenant consoles and trader portals.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (pendingOutage) {
                  commitComponentStatusChange(
                    pendingOutage.componentId,
                    pendingOutage.nextStatus,
                  );
                }
                setPendingOutage(null);
              }}
            >
              Confirm Outage Status
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Publish Status Incident Dialog */}
      <Dialog open={incidentOpen} onOpenChange={setIncidentOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif">Publish Status Page Incident</DialogTitle>
            <DialogDescription>
              Post a customer-visible advisory to the platform status feed and automatically flag the impacted component.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1.5">
              <Label>Incident Title</Label>
              <Input
                value={incidentTitle}
                onChange={(e) => setIncidentTitle(e.target.value)}
                placeholder="e.g. Delayed MT5 order-sync telemetry in EU-West"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Severity</Label>
                <Select
                  value={incidentSeverity}
                  onValueChange={(v) => setIncidentSeverity(v as IncidentSeverity)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="minor">Minor (Degraded)</SelectItem>
                    <SelectItem value="major">Major (Partial Outage)</SelectItem>
                    <SelectItem value="critical">Critical (Major Outage)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Affected Component</Label>
                <Select value={incidentComponentId} onValueChange={setIncidentComponentId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {state.components.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Public Status Update</Label>
              <Textarea
                value={incidentMessage}
                onChange={(e) => setIncidentMessage(e.target.value)}
                placeholder="Describe impact, workaround, and next update ETA..."
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIncidentOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handlePublishIncident}>Publish Advisory</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Resolve Incident Dialog */}
      <Dialog
        open={!!resolveIncidentId}
        onOpenChange={(open) => !open && setResolveIncidentId(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif">Resolve Incident {resolveIncidentId}</DialogTitle>
            <DialogDescription>
              Provide a closing root-cause note for tenants and restore affected components to Operational.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Resolution Summary</Label>
            <Textarea
              value={resolveNote}
              onChange={(e) => setResolveNote(e.target.value)}
              placeholder="Root cause mitigated and settlement queues drained..."
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResolveIncidentId(null)}>
              Cancel
            </Button>
            <Button onClick={handleResolveIncident}>Confirm Resolution</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
