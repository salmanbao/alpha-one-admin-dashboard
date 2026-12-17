"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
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
  PageHeader,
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
import { Checkbox } from "@/components/ui/checkbox";
import { MetricCard } from "@/components/platform/page";
import { useAuth, usePlatform } from "@/lib/platform/platform-context";
import { addTenant, readTenants, useTenants } from "@/lib/platform/tenant-store";
import { updateTenantBranding } from "@/lib/platform/tenant-branding-store";
import { openRun, stampStage } from "@/lib/platform/onboarding-runs-store";
import { createIncident } from "@/lib/platform/incident-center-store";
import { recordAudit } from "@/lib/platform/console-store";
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
  updateComponentHealth,
  type ComponentHealth,
  type IncidentSeverity,
  type KybApprovalAttestation,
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
  Radio,
  Rocket,
  RotateCcw,
  ShieldCheck,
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
  const allTenants = useTenants();
  const liveTenants = useMemo(
    () => allTenants.filter((t) => t.id !== "platform"),
    [allTenants],
  );
  const actor = user?.email ?? "superadmin@pfaas.io";

  const state = useSyncExternalStore(
    subscribePlatformKybStatus,
    getPlatformKybStatusSnapshot,
    getPlatformKybStatusServerSnapshot,
  );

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

  // Rule Engine rollout dialog state
  const [rolloutVersion, setRolloutVersion] = useState<string | null>(null);
  const [rolloutStage, setRolloutStage] = useState<RolloutStage>("staged");
  const [rolloutPct, setRolloutPct] = useState("50");
  const [rolloutReason, setRolloutReason] = useState("");

  // Pin tenant to engine version
  const [pinTenantId, setPinTenantId] = useState<string>(liveTenants[0]?.id ?? "tenant-alpha");
  const [pinVersion, setPinVersion] = useState<string>("v2.5.0-canary");
  const [pinReason, setPinReason] = useState("");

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

  const openKybDecision = (item: TenantKybCase, decision: KybStatus) => {
    setKybModal({ item, decision });
    setKybReason("");
    setRejectedDocIds([]);
    setDocRejectionReason("");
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

  const handleKybSubmit = () => {
    if (!kybModal) return;
    try {
      const { item, decision } = kybModal;
      const reason = kybReason.trim();
      const verification =
        decision === "approved" ? kybVerification ?? undefined : undefined;

      // Validate the decision before provisioning or writing any related state.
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
        // Ensure a live tenant record exists in tenant-store (onboarding stage)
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
          const domain = item.customDomain?.trim().toLowerCase() || `app.${slug}.pfaas.io`;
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

          // Seed tenant branding with custom domain & brand color
          const rootHost = domain.includes(".") ? domain.split(".").slice(-2).join(".") : `${slug}.pfaas.io`;
          updateTenantBranding(newId, {
            customDomain: domain,
            emailSenderDomain: `mail.${rootHost}`,
            brandAccentColor: brandColor,
            portalTitle: `${item.tenantName} Portal`,
          });

          // Start go-live onboarding run in onboarding-runs-store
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

  const handleRolloutSubmit = () => {
    if (!rolloutVersion) return;
    try {
      mutatePlatformKybStatus((prev) =>
        advanceEngineRollout(prev, {
          version: rolloutVersion,
          nextStage: rolloutStage,
          rolloutPct: Number(rolloutPct) || 0,
          reason: rolloutReason,
          actor,
        }),
      );
      toast({
        title: `Rule engine ${rolloutVersion} updated`,
        description: `Stage set to ${rolloutStage.toUpperCase()} (${rolloutStage === "rolled_back" ? 0 : rolloutPct}%).`,
      });
      setRolloutVersion(null);
      setRolloutReason("");
    } catch (err) {
      toast({
        title: "Cannot update rollout",
        description: err instanceof Error ? err.message : "Check rollout parameters.",
        variant: "destructive",
      });
    }
  };

  const handlePinTenant = () => {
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

  const handlePublishIncident = () => {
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

      createIncident(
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
    if (!resolveIncidentId) return;
    try {
      mutatePlatformKybStatus((prev) =>
        resolveStatusIncident(prev, {
          incidentId: resolveIncidentId,
          resolutionNote: resolveNote,
          actor,
        }),
      );
      // Resolve any matching active global incident banner broadcast across apps
      for (const banner of readGlobalIncidentBanners()) {
        if (banner.active && banner.incidentId === resolveIncidentId) {
          resolveGlobalIncidentBanner(banner.id);
        }
      }
      toast({
        title: "Incident resolved",
        description: "Affected components restored to Operational and global banner cleared.",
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

  const handleComponentStatusChange = (componentId: string, nextStatus: ComponentHealth) => {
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

  return (
    <Page>
      <PageHeader
        title="Tenant KYB, Engine Rollouts & Status Page"
        description="Underwrite onboarding prop firms (KYB/UBO), manage staged rule-engine rollouts per tenant, and publish live incidents to the tenant status page."
        icon={ShieldCheck}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => window.open("/apply", "_blank", "noopener")}
            >
              <ExternalLink className="mr-1.5 h-3.5 w-3.5" /> Preview Founder Intake (/apply)
            </Button>
            <Button variant="outline" size="sm" onClick={handleExportStatusFeed}>
              <Download className="mr-1.5 h-3.5 w-3.5" /> Export Status JSON
            </Button>
            <Button size="sm" onClick={() => setIncidentOpen(true)}>
              <Radio className="mr-1.5 h-3.5 w-3.5" /> Publish Incident
            </Button>
          </div>
        }
      />

      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Pending Tenant KYB"
            value={kpis.pendingKyb}
            icon={FileCheck2}
            tone={kpis.pendingKyb > 0 ? "warning" : "positive"}
            deltaLabel="awaiting UBO / payment underwriting"
          />
          <MetricCard
            label="Engine Releases"
            value={state.engineReleases.length}
            icon={Cpu}
            deltaLabel={`${kpis.pinnedTenants} tenants explicitly pinned`}
          />
          <MetricCard
            label="Active Status Incidents"
            value={kpis.activeIncidents}
            icon={AlertTriangle}
            tone={kpis.activeIncidents > 0 ? "warning" : "positive"}
            deltaLabel={`${kpis.degradedComponents} component(s) non-operational`}
          />
          <MetricCard
            label="Governance Audit Events"
            value={state.auditLog.length}
            icon={Activity}
            deltaLabel="immutable operator decisions"
          />
        </div>

        <Tabs defaultValue="kyb" className="space-y-4">
          <TabsList className="w-full justify-start overflow-x-auto">
            <TabsTrigger value="kyb">Tenant KYB Queue ({state.kybCases.length})</TabsTrigger>
            <TabsTrigger value="rollouts">Rule Engine Rollouts ({state.engineReleases.length})</TabsTrigger>
            <TabsTrigger value="status">Public Status Page ({state.components.length})</TabsTrigger>
          </TabsList>

          {/* ── TAB 1: TENANT KYB ── */}
          <TabsContent value="kyb" className="space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <div className="text-sm font-medium">Prop Firm KYB & Underwriting Queue</div>
                <p className="text-xs text-muted-foreground">
                  Verify corporate registration, beneficial owners (UBO), sanctions screening, and payout rail underwriting before lifting live tenant limits.
                </p>
              </CardHeader>
              <CardContent className="space-y-3">
                {state.kybCases.map((item) => {
                  const meta = KYB_STATUS_META[item.status];
                  return (
                    <div
                      key={item.id}
                      className="rounded-lg border p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-muted-foreground">{item.id}</span>
                          {item.brandColor ? (
                            <span
                              className="inline-block h-3 w-3 rounded-full border shrink-0"
                              style={{ backgroundColor: item.brandColor }}
                              title={`Brand color ${item.brandColor}`}
                            />
                          ) : null}
                          <span className="font-semibold text-sm">{item.tenantName}</span>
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
                        </div>
                        <div className="text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">{item.legalEntity}</span> ·{" "}
                          {item.jurisdiction} · Reg: <span className="font-mono">{item.registrationNumber}</span>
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
                                className="inline-flex items-center gap-1 rounded border bg-muted/40 px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
                                title={`SHA-256 ${doc.checksum} · ${doc.sizeLabel}`}
                              >
                                <FileCheck2 className="h-3 w-3 text-emerald-600" />
                                {doc.filename} ({doc.sizeLabel})
                              </span>
                            ))}
                          </div>
                        ) : null}
                        <div className="flex flex-wrap gap-3 text-xs">
                          <span>
                            UBO:{" "}
                            <strong className={item.uboVerified ? "text-emerald-600" : "text-amber-600"}>
                              {item.uboVerified ? "Verified" : "Pending"}
                            </strong>
                          </span>
                          <span>
                            Sanctions:{" "}
                            <strong
                              className={
                                item.sanctionsScreening === "clear" ? "text-emerald-600" : "text-rose-600"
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

                      <div className="flex flex-wrap gap-2 shrink-0">
                        {item.status === "approved" ? (
                          <>
                            <Button
                              size="sm"
                              variant="default"
                              onClick={() =>
                                navigate("go-live-wizard", {
                                  tenant: item.provisionedTenantId ?? item.tenantId,
                                })
                              }
                            >
                              <Rocket className="mr-1.5 h-3.5 w-3.5" /> Launch Go-Live Wizard
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                navigate("tenant-detail", {
                                  id: item.provisionedTenantId ?? item.tenantId,
                                })
                              }
                            >
                              <Building2 className="mr-1.5 h-3.5 w-3.5" /> Open Tenant Detail
                            </Button>
                          </>
                        ) : (
                          <>
                            <Button
                              size="sm"
                              variant="default"
                              onClick={() => openKybDecision(item, "approved")}
                            >
                              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Approve KYB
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
                        )}
                      </div>
                    </div>
                  );
                })}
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
                        <span className="font-mono font-semibold text-sm">{rel.version}</span>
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
                    <p className="text-xs text-muted-foreground leading-relaxed">{rel.releaseNotes}</p>
                    <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full bg-primary transition-all"
                        style={{ width: `${rel.rolloutPct}%` }}
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="text-[11px] font-medium text-muted-foreground">
                        Pinned Tenants ({rel.pinnedTenantIds.length})
                      </div>
                      <div className="flex flex-wrap gap-1">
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
                                <Building2 className="h-3 w-3" />
                                {label}
                              </span>
                            );
                          })
                        )}
                      </div>
                    </div>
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
                        }}
                      >
                        Adjust Rollout
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => {
                          setRolloutVersion(rel.version);
                          setRolloutStage("rolled_back");
                          setRolloutPct("0");
                          setRolloutReason("");
                        }}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </Button>
                    </div>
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
              <CardContent className="grid gap-3 md:grid-cols-4 items-end">
                <div className="space-y-1.5">
                  <Label>Tenant</Label>
                  <Select value={pinTenantId} onValueChange={setPinTenantId}>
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
                  <Select value={pinVersion} onValueChange={setPinVersion}>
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
                    value={pinReason}
                    onChange={(e) => setPinReason(e.target.value)}
                    placeholder="e.g. Tenant opted into Cobalt beta"
                  />
                </div>
                <Button onClick={handlePinTenant}>Pin Tenant Version</Button>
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
                          <span className="font-medium text-sm">{cmp.name}</span>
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
                        onValueChange={(val) =>
                          handleComponentStatusChange(cmp.id, val as ComponentHealth)
                        }
                      >
                        <SelectTrigger className="w-44 h-8 text-xs">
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
              <CardHeader className="pb-2 flex flex-row items-center justify-between">
                <div>
                  <div className="text-sm font-medium">Published Status Incidents</div>
                  <p className="text-xs text-muted-foreground">
                    Customer-facing incident advisories with resolution history.
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => setIncidentOpen(true)}>
                  New Advisory
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {state.incidents.map((inc) => (
                  <div key={inc.id} className="rounded-lg border p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-muted-foreground">{inc.id}</span>
                        <span className="font-semibold text-sm">{inc.title}</span>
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
                      </div>
                      {inc.status !== "resolved" && (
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
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground whitespace-pre-line">{inc.message}</p>
                    <div className="text-[11px] text-muted-foreground">
                      Posted by {inc.author} · Created {inc.createdAt.slice(0, 16).replace("T", " ")} UTC
                      {inc.resolvedAt
                        ? ` · Resolved ${inc.resolvedAt.slice(0, 16).replace("T", " ")} UTC`
                        : ""}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* Recent governance audit trail */}
        <Card>
          <CardHeader className="pb-2">
            <div className="text-sm font-medium">Recent KYB, Rollout & Status Audit Trail</div>
          </CardHeader>
          <CardContent className="space-y-2">
            {state.auditLog.slice(0, 8).map((entry) => (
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
            ))}
          </CardContent>
        </Card>
      </PageContent>

      {/* KYB Decision Dialog */}
      <Dialog open={!!kybModal} onOpenChange={(open) => !open && setKybModal(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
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
                          className="grid gap-0.5 text-xs font-normal leading-tight cursor-pointer"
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
              Confirm KYB Decision
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rule Engine Rollout Dialog */}
      <Dialog open={!!rolloutVersion} onOpenChange={(open) => !open && setRolloutVersion(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Update Rule Engine Rollout — {rolloutVersion}</DialogTitle>
            <DialogDescription>
              Control staged rollout percentage or trigger an immediate rollback to protect live tenant accounts.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1.5">
              <Label>Rollout Stage</Label>
              <Select
                value={rolloutStage}
                onValueChange={(v) => setRolloutStage(v as RolloutStage)}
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
                onChange={(e) => setRolloutPct(e.target.value)}
                disabled={rolloutStage === "rolled_back"}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Change Justification</Label>
              <Textarea
                value={rolloutReason}
                onChange={(e) => setRolloutReason(e.target.value)}
                placeholder="Explain soak-test results or rollback trigger..."
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRolloutVersion(null)}>
              Cancel
            </Button>
            <Button onClick={handleRolloutSubmit}>Apply Rollout Change</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Publish Status Incident Dialog */}
      <Dialog open={incidentOpen} onOpenChange={setIncidentOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Publish Status Page Incident</DialogTitle>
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
            <div className="grid grid-cols-2 gap-3">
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
            <DialogTitle>Resolve Incident {resolveIncidentId}</DialogTitle>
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
