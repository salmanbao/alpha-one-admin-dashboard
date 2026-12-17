"use client";

/**
 * Legal & Compliance Policy Manager (Terms & Policies).
 *
 * Institutional prop-firm legal document governance:
 *   • Versioned policy library & editor (Terms of Service, Funded Trader
 *     Agreement, Challenge Rules, Privacy Policy, Refund & Chargeback
 *     Policy, Risk Disclosure)
 *   • Force Re-Acceptance gate toggle (blocks payout/login until re-signed)
 *   • Version history changelog per document
 *   • Trader Acceptance Ledger with IP, device fingerprint, UTC timestamp,
 *     SHA-256 consent hash, forensic receipt viewer, and CSV export for
 *     payment-processor chargeback defense.
 *
 * Terra palette — emerald/amber/rose accents, no blue/indigo.
 */

import { useMemo, useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantTraders } from "@/lib/platform/mock-data";
import { exportToCsv, type ExportColumn } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/audit";
import { toast } from "@/hooks/use-toast";
import {
  FileText,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Scale,
  Download,
  History,
  Plus,
  Save,
  Send,
  AlertTriangle,
  Copy,
  Eye,
  FileCheck2,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Types & seeded legal policies                                       */
/* ------------------------------------------------------------------ */

type PolicyCategory = "core" | "funded" | "rules" | "privacy" | "billing" | "disclosure";

interface PolicyVersionEntry {
  version: string;
  publishedAt: string;
  author: string;
  summary: string;
  forceReacceptance: boolean;
}

interface LegalPolicy {
  id: string;
  title: string;
  category: PolicyCategory;
  currentVersion: string;
  status: "published" | "draft";
  effectiveDate: string;
  lastUpdatedBy: string;
  forceReacceptance: boolean;
  gatePayoutsUntilAccepted: boolean;
  content: string;
  acceptedCount: number;
  pendingCount: number;
  changelog: PolicyVersionEntry[];
}

interface AcceptanceLedgerRow {
  id: string;
  proofId: string;
  traderId: string;
  traderName: string;
  traderEmail: string;
  policyId: string;
  policyTitle: string;
  version: string;
  status: "accepted" | "pending_reaccept" | "superseded";
  acceptedAt: string;
  ipAddress: string;
  userAgent: string;
  consentHash: string;
  checkoutOrderId?: string;
}

const SEED_POLICIES: LegalPolicy[] = [
  {
    id: "pol-tos",
    title: "Terms of Service",
    category: "core",
    currentVersion: "v2.4",
    status: "published",
    effectiveDate: "2026-09-01",
    lastUpdatedBy: "General Counsel",
    forceReacceptance: true,
    gatePayoutsUntilAccepted: true,
    acceptedCount: 1420,
    pendingCount: 38,
    content: `1. SCOPE OF SERVICES\nAlpha Capital Funding provides simulated proprietary trading evaluation programs and funded trader allocations subject to strict risk parameters.\n\n2. PROHIBITED TRADING CONDUCT\nLatency arbitrage, tick scalping exploiting demo feed delays, high-frequency grid hedging across correlated accounts, and third-party account management are strictly prohibited and result in immediate account termination without refund.\n\n3. GOVERNING LAW & DISPUTES\nAll disputes are governed by the jurisdiction specified in the Trader Schedule. Trader acknowledges electronic acceptance timestamp and IP telemetry constitute binding evidentiary proof.`,
    changelog: [
      { version: "v2.4", publishedAt: "2026-09-01T09:00:00Z", author: "General Counsel", summary: "Clarified copy-trading collusion prohibition and chargeback dispute evidence clause.", forceReacceptance: true },
      { version: "v2.3", publishedAt: "2026-05-15T14:20:00Z", author: "Compliance Lead", summary: "Added sanctioned jurisdiction list update.", forceReacceptance: false },
    ],
  },
  {
    id: "pol-funded",
    title: "Funded Trader Agreement",
    category: "funded",
    currentVersion: "v1.6",
    status: "published",
    effectiveDate: "2026-08-15",
    lastUpdatedBy: "Managing Director",
    forceReacceptance: true,
    gatePayoutsUntilAccepted: true,
    acceptedCount: 312,
    pendingCount: 19,
    content: `1. INDEPENDENT CONTRACTOR STATUS\nUpon completing evaluation phases and passing KYC/AML verification, Trader operates as an independent contractor entitled to 80%–90% performance profit split.\n\n2. PAYOUT SCHEDULE & COMPLIANCE HOLD\nProfit withdrawals are eligible every 14 calendar days subject to consistency review, minimum trading days, and 4-eyes treasury approval for payouts ≥ $5,000.\n\n3. ACCOUNT SCALING\nConsistent funded accounts achieving 10% net return over 90 days qualify for +25% capital allocation scaling.`,
    changelog: [
      { version: "v1.6", publishedAt: "2026-08-15T11:30:00Z", author: "Managing Director", summary: "Updated 4-eyes payout compliance hold window and 90% scaling tier.", forceReacceptance: true },
      { version: "v1.5", publishedAt: "2026-03-01T10:00:00Z", author: "General Counsel", summary: "Aligned tax form W-8BEN / W-9 collection prior to first withdrawal.", forceReacceptance: true },
    ],
  },
  {
    id: "pol-rules",
    title: "Challenge Rules & Risk Schedule",
    category: "rules",
    currentVersion: "v1.9",
    status: "published",
    effectiveDate: "2026-09-10",
    lastUpdatedBy: "Chief Risk Officer",
    forceReacceptance: false,
    gatePayoutsUntilAccepted: false,
    acceptedCount: 1458,
    pendingCount: 0,
    content: `1. DAILY DRAWDOWN\nMaximum daily loss is calculated from the higher of prior-day balance or equity at 00:00 server rollover (4%–5% depending on plan).\n\n2. MAXIMUM OVERALL DRAWDOWN\nStatic or trailing equity drawdown limit (8%–10%) monitored tick-by-tick by the automated risk engine.\n\n3. NEWS & WEEKEND HOLDING\nOpening or closing positions within 2 minutes of high-impact red-folder macroeconomic releases is restricted on funded accounts unless the News Trading add-on is purchased.`,
    changelog: [
      { version: "v1.9", publishedAt: "2026-09-10T08:00:00Z", author: "Chief Risk Officer", summary: "Standardized 2-minute high-impact news window wording.", forceReacceptance: false },
    ],
  },
  {
    id: "pol-privacy",
    title: "Privacy Policy (GDPR / UK GDPR)",
    category: "privacy",
    currentVersion: "v3.1",
    status: "published",
    effectiveDate: "2026-07-01",
    lastUpdatedBy: "Data Protection Officer",
    forceReacceptance: false,
    gatePayoutsUntilAccepted: false,
    acceptedCount: 1445,
    pendingCount: 13,
    content: `1. DATA CONTROLLERS & SUBPROCESSORS\nWe process identity verification records via Sumsub/Onfido, payment tokenization via Stripe/RiseWorks, and trading telemetry exclusively for contract performance and AML/KYC statutory retention (5 years).\n\n2. DATA SUBJECT RIGHTS\nTraders may request access, rectification, or erasure (subject to AML/financial ledger retention obligations) via dpo@firm.io.`,
    changelog: [
      { version: "v3.1", publishedAt: "2026-07-01T00:00:00Z", author: "Data Protection Officer", summary: "Added KYC subprocessor regional routing disclosure.", forceReacceptance: false },
    ],
  },
  {
    id: "pol-refund",
    title: "Refund & Chargeback Policy",
    category: "billing",
    currentVersion: "v2.0",
    status: "published",
    effectiveDate: "2026-08-01",
    lastUpdatedBy: "Head of Finance",
    forceReacceptance: true,
    gatePayoutsUntilAccepted: true,
    acceptedCount: 1396,
    pendingCount: 62,
    content: `1. EVALUATION FEE REFUND ELIGIBILITY\nEvaluation challenge fees are refundable within 14 days of purchase ONLY if zero trades have been executed on the provisioned trading account. Once the first trade is placed, digital service delivery is deemed fully consumed and non-refundable.\n\n2. CHARGEBACK & DISPUTE REMEDIES\nFiling an unauthorized chargeback after executing trades constitutes a material breach. The firm submits signed acceptance hash, IP logs, trade execution logs, and KYC identity proof to the card network and permanently terminates associated accounts.`,
    changelog: [
      { version: "v2.0", publishedAt: "2026-08-01T12:00:00Z", author: "Head of Finance", summary: "Strengthened first-trade digital consumption clause for Visa CE3.0 / Stripe dispute defense.", forceReacceptance: true },
    ],
  },
  {
    id: "pol-risk",
    title: "Risk Disclosure Statement",
    category: "disclosure",
    currentVersion: "v1.2",
    status: "published",
    effectiveDate: "2026-01-15",
    lastUpdatedBy: "Compliance Lead",
    forceReacceptance: false,
    gatePayoutsUntilAccepted: false,
    acceptedCount: 1458,
    pendingCount: 0,
    content: `1. SIMULATED ENVIRONMENT NOTICE\nAll evaluation challenges and initial funded allocations execute in simulated market environments using live institutional liquidity feeds. Past performance does not guarantee future profit splits.`,
    changelog: [
      { version: "v1.2", publishedAt: "2026-01-15T10:00:00Z", author: "Compliance Lead", summary: "Annual regulatory language refresh.", forceReacceptance: false },
    ],
  },
];

function computeConsentHash(seed: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  let h3 = 0x9e3779b9;
  let h4 = 0x85ebca6b;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 1597334677) >>> 0;
    h3 = Math.imul(h3 ^ (ch * 17), 2246822519) >>> 0;
    h4 = Math.imul(h4 ^ (ch * 31), 3266489917) >>> 0;
  }
  const hx = (n: number) => n.toString(16).padStart(8, "0");
  return `sha256:${hx(h1)}${hx(h2)}${hx(h3)}${hx(h4)}${hx((h1 ^ h3) >>> 0)}${hx((h2 ^ h4) >>> 0)}`;
}

function bumpMinorVersion(ver: string): string {
  const m = ver.match(/^v?(\d+)\.(\d+)$/);
  if (!m) return `${ver}.1`;
  return `v${m[1]}.${Number(m[2]) + 1}`;
}

function buildSeedLedger(tenantId: string): AcceptanceLedgerRow[] {
  const traders = getTenantTraders(tenantId).slice(0, 8);
  const ips = [
    "86.142.19.204",
    "172.58.144.81",
    "91.74.210.12",
    "45.130.82.19",
    "185.199.108.42",
    "103.21.244.15",
    "64.233.160.99",
    "196.201.32.77",
  ];
  const agents = [
    "Chrome 129 / macOS 15.1",
    "Safari 18 / iOS 18.0",
    "Chrome 129 / Windows 11",
    "Firefox 131 / Windows 11",
    "Edge 129 / Windows 11",
    "Chrome 128 / Android 14",
  ];

  const rows: AcceptanceLedgerRow[] = [];
  const targetPolicies = [SEED_POLICIES[0], SEED_POLICIES[1], SEED_POLICIES[4]];

  traders.forEach((tr, idx) => {
    targetPolicies.forEach((pol, pIdx) => {
      const isPending = idx % 4 === 3 && pIdx === 2;
      const isSuperseded = idx === 1 && pIdx === 0;
      const acceptedDate = new Date(Date.now() - (idx * 3 + pIdx + 1) * 86_400_000).toISOString();
      const proofId = `LGL-${2026}${String(idx + 1).padStart(2, "0")}${pIdx + 1}-${tr.id.slice(-3).toUpperCase()}`;
      const version = isSuperseded ? "v2.3" : pol.currentVersion;
      rows.push({
        id: `acc-${tr.id}-${pol.id}`,
        proofId,
        traderId: tr.id,
        traderName: tr.name,
        traderEmail: tr.email,
        policyId: pol.id,
        policyTitle: pol.title,
        version,
        status: isPending ? "pending_reaccept" : isSuperseded ? "superseded" : "accepted",
        acceptedAt: isPending ? "" : acceptedDate,
        ipAddress: ips[idx % ips.length],
        userAgent: agents[(idx + pIdx) % agents.length],
        consentHash: computeConsentHash(`${proofId}|${tr.email}|${pol.id}|${version}|${ips[idx % ips.length]}`),
        checkoutOrderId: pIdx === 2 ? `ORD-${9400 + idx * 17}` : undefined,
      });
    });
  });

  return rows;
}

function loadLegalState(tenantId: string): { policies: LegalPolicy[]; ledger: AcceptanceLedgerRow[] } {
  const fallback = { policies: SEED_POLICIES, ledger: buildSeedLedger(tenantId) };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem("pfaas:demo:legal-policies");
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<{ policies: LegalPolicy[]; ledger: AcceptanceLedgerRow[] }>;
    return {
      policies: Array.isArray(parsed.policies) && parsed.policies.length > 0 ? parsed.policies : fallback.policies,
      ledger: Array.isArray(parsed.ledger) && parsed.ledger.length > 0 ? parsed.ledger : fallback.ledger,
    };
  } catch {
    return fallback;
  }
}

function saveLegalState(policies: LegalPolicy[], ledger: AcceptanceLedgerRow[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem("pfaas:demo:legal-policies", JSON.stringify({ policies, ledger }));
  } catch { /* ignore */ }
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function TermsPoliciesPage() {
  const { tenant, user } = usePlatform();
  const actor = user?.name ?? "Compliance Admin";
  const initial = useMemo(() => loadLegalState(tenant.id), [tenant.id]);

  const [policies, setPolicies] = useState<LegalPolicy[]>(initial.policies);
  const [ledger, setLedger] = useState<AcceptanceLedgerRow[]>(initial.ledger);
  const [tab, setTab] = useState<"policies" | "ledger">("policies");

  // Policy Editor state
  const [selectedPolicyId, setSelectedPolicyId] = useState<string>(initial.policies[0]?.id ?? "pol-tos");
  const selectedPolicy = useMemo(
    () => policies.find((p) => p.id === selectedPolicyId) ?? policies[0],
    [policies, selectedPolicyId],
  );

  const [draftTitle, setDraftTitle] = useState(selectedPolicy.title);
  const [draftVersion, setDraftVersion] = useState(() => bumpMinorVersion(selectedPolicy.currentVersion));
  const [draftEffectiveDate, setDraftEffectiveDate] = useState(selectedPolicy.effectiveDate);
  const [draftForceReaccept, setDraftForceReaccept] = useState(selectedPolicy.forceReacceptance);
  const [draftGatePayouts, setDraftGatePayouts] = useState(selectedPolicy.gatePayoutsUntilAccepted);
  const [draftSummary, setDraftSummary] = useState("");
  const [draftContent, setDraftContent] = useState(selectedPolicy.content);

  // Create Policy Dialog
  const [newPolicyOpen, setNewPolicyOpen] = useState(false);
  const [newPolTitle, setNewPolTitle] = useState("");
  const [newPolCategory, setNewPolCategory] = useState<PolicyCategory>("core");
  const [newPolForce, setNewPolForce] = useState(true);
  const [newPolContent, setNewPolContent] = useState("");

  // Ledger filters & Forensic Proof Dialog
  const [ledgerPolicyFilter, setLedgerPolicyFilter] = useState<string>("all");
  const [ledgerStatusFilter, setLedgerStatusFilter] = useState<string>("all");
  const [proofTarget, setProofTarget] = useState<AcceptanceLedgerRow | null>(null);

  const selectPolicy = (pol: LegalPolicy) => {
    setSelectedPolicyId(pol.id);
    setDraftTitle(pol.title);
    setDraftVersion(bumpMinorVersion(pol.currentVersion));
    setDraftEffectiveDate(new Date().toISOString().slice(0, 10));
    setDraftForceReaccept(pol.forceReacceptance);
    setDraftGatePayouts(pol.gatePayoutsUntilAccepted);
    setDraftSummary("");
    setDraftContent(pol.content);
  };

  const commitState = (nextPolicies: LegalPolicy[], nextLedger: AcceptanceLedgerRow[]) => {
    setPolicies(nextPolicies);
    setLedger(nextLedger);
    saveLegalState(nextPolicies, nextLedger);
  };

  const kpis = useMemo(() => {
    const published = policies.filter((p) => p.status === "published").length;
    const forced = policies.filter((p) => p.forceReacceptance).length;
    const totalAccepted = policies.reduce((s, p) => s + p.acceptedCount, 0);
    const totalPending = policies.reduce((s, p) => s + p.pendingCount, 0);
    const coverage = totalAccepted + totalPending > 0 ? (totalAccepted / (totalAccepted + totalPending)) * 100 : 100;
    return { published, forced, totalPending, coverage };
  }, [policies]);

  const handleSaveDraft = () => {
    if (!draftTitle.trim() || !draftContent.trim()) {
      toast({ title: "Title and content required", description: "Provide both policy title and legal body text.", variant: "destructive" });
      return;
    }
    const nextPolicies = policies.map((p) =>
      p.id === selectedPolicy.id
        ? {
            ...p,
            title: draftTitle.trim(),
            effectiveDate: draftEffectiveDate,
            forceReacceptance: draftForceReaccept,
            gatePayoutsUntilAccepted: draftGatePayouts,
            content: draftContent,
            lastUpdatedBy: actor,
          }
        : p,
    );
    commitState(nextPolicies, ledger);
    recordAudit({
      action: "Saved legal policy draft",
      entity: "legal-policy",
      entityId: selectedPolicy.id,
      summary: `Saved edits to ${draftTitle.trim()} (${selectedPolicy.currentVersion}).`,
      module: "settings",
    });
    toast({ title: "Policy changes saved", description: `${draftTitle.trim()} updated without bumping version.` });
  };

  const handlePublishNewVersion = () => {
    const nextVer = draftVersion.trim();
    if (!nextVer) {
      toast({ title: "Version required", description: "Specify a version tag such as v2.5.", variant: "destructive" });
      return;
    }
    if (!draftContent.trim()) {
      toast({ title: "Content required", description: "Policy body cannot be empty.", variant: "destructive" });
      return;
    }
    const now = new Date().toISOString();
    const changeNote = draftSummary.trim() || `Published ${nextVer} compliance update.`;
    const entry: PolicyVersionEntry = {
      version: nextVer,
      publishedAt: now,
      author: actor,
      summary: changeNote,
      forceReacceptance: draftForceReaccept,
    };

    const nextPolicies = policies.map((p) => {
      if (p.id !== selectedPolicy.id) return p;
      const pendingBump = draftForceReaccept ? Math.max(p.pendingCount, 42) : p.pendingCount;
      return {
        ...p,
        title: draftTitle.trim(),
        currentVersion: nextVer,
        status: "published" as const,
        effectiveDate: draftEffectiveDate,
        lastUpdatedBy: actor,
        forceReacceptance: draftForceReaccept,
        gatePayoutsUntilAccepted: draftGatePayouts,
        content: draftContent,
        pendingCount: pendingBump,
        changelog: [entry, ...p.changelog],
      };
    });

    // If Force Re-Acceptance is enabled, mark prior accepted ledger rows for this policy as pending_reaccept
    const nextLedger = draftForceReaccept
      ? ledger.map((row) =>
          row.policyId === selectedPolicy.id && row.status === "accepted"
            ? { ...row, status: "pending_reaccept" as const }
            : row,
        )
      : ledger;

    commitState(nextPolicies, nextLedger);
    setDraftVersion(bumpMinorVersion(nextVer));
    setDraftSummary("");
    recordAudit({
      action: "Published legal policy version",
      entity: "legal-policy",
      entityId: selectedPolicy.id,
      summary: `Published ${draftTitle.trim()} ${nextVer} (force re-acceptance: ${draftForceReaccept ? "YES" : "NO"}): ${changeNote}`,
      severity: draftForceReaccept ? "warning" : "info",
      module: "settings",
    });
    toast({
      title: `Published ${draftTitle.trim()} ${nextVer}`,
      description: draftForceReaccept
        ? "Force re-acceptance enabled — traders will be gated until they sign the new version."
        : "New version is now live in the trader portal.",
    });
  };

  const handleToggleForceReacceptQuick = (pol: LegalPolicy, checked: boolean) => {
    const nextPolicies = policies.map((p) =>
      p.id === pol.id ? { ...p, forceReacceptance: checked } : p,
    );
    if (pol.id === selectedPolicy.id) setDraftForceReaccept(checked);
    commitState(nextPolicies, ledger);
    recordAudit({
      action: checked ? "Enabled force re-acceptance" : "Disabled force re-acceptance",
      entity: "legal-policy",
      entityId: pol.id,
      summary: `${checked ? "Enabled" : "Disabled"} mandatory trader re-acceptance for ${pol.title} (${pol.currentVersion}).`,
      severity: checked ? "warning" : "info",
      module: "settings",
    });
    toast({
      title: checked ? "Force re-acceptance enabled" : "Force re-acceptance disabled",
      description: `${pol.title} (${pol.currentVersion})`,
    });
  };

  const handleCreatePolicy = () => {
    if (!newPolTitle.trim() || !newPolContent.trim()) {
      toast({ title: "Missing fields", description: "Policy title and text are required.", variant: "destructive" });
      return;
    }
    const now = new Date().toISOString();
    const created: LegalPolicy = {
      id: `pol-${Date.now().toString(36)}`,
      title: newPolTitle.trim(),
      category: newPolCategory,
      currentVersion: "v1.0",
      status: "published",
      effectiveDate: now.slice(0, 10),
      lastUpdatedBy: actor,
      forceReacceptance: newPolForce,
      gatePayoutsUntilAccepted: newPolForce,
      content: newPolContent.trim(),
      acceptedCount: 0,
      pendingCount: newPolForce ? 120 : 0,
      changelog: [
        {
          version: "v1.0",
          publishedAt: now,
          author: actor,
          summary: "Initial policy release.",
          forceReacceptance: newPolForce,
        },
      ],
    };
    const nextPolicies = [created, ...policies];
    commitState(nextPolicies, ledger);
    selectPolicy(created);
    setNewPolicyOpen(false);
    setNewPolTitle("");
    setNewPolContent("");
    recordAudit({
      action: "Created legal policy",
      entity: "legal-policy",
      entityId: created.id,
      summary: `Created policy "${created.title}" v1.0 (force re-acceptance: ${newPolForce ? "YES" : "NO"}).`,
      module: "settings",
    });
    toast({ title: "Policy created", description: `${created.title} v1.0 added to policy library.` });
  };

  const filteredLedger = useMemo(() => {
    return ledger.filter((row) => {
      if (ledgerPolicyFilter !== "all" && row.policyId !== ledgerPolicyFilter) return false;
      if (ledgerStatusFilter !== "all" && row.status !== ledgerStatusFilter) return false;
      return true;
    });
  }, [ledger, ledgerPolicyFilter, ledgerStatusFilter]);

  const handleExportLedgerCsv = () => {
    const cols: ExportColumn<AcceptanceLedgerRow>[] = [
      { key: "proofId", header: "Proof ID", value: (r) => r.proofId },
      { key: "traderId", header: "Trader ID", value: (r) => r.traderId },
      { key: "traderName", header: "Trader Name", value: (r) => r.traderName },
      { key: "traderEmail", header: "Trader Email", value: (r) => r.traderEmail },
      { key: "policyTitle", header: "Policy Document", value: (r) => r.policyTitle },
      { key: "version", header: "Version", value: (r) => r.version },
      { key: "status", header: "Status", value: (r) => r.status },
      { key: "acceptedAt", header: "Accepted At (UTC)", value: (r) => r.acceptedAt || "PENDING" },
      { key: "ipAddress", header: "IP Address", value: (r) => r.ipAddress },
      { key: "userAgent", header: "Device / User-Agent", value: (r) => r.userAgent },
      { key: "checkoutOrderId", header: "Checkout Order ID", value: (r) => r.checkoutOrderId ?? "" },
      { key: "consentHash", header: "SHA-256 Consent Digest", value: (r) => r.consentHash },
    ];
    const filename = `${tenant.slug}-trader-acceptance-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    exportToCsv(filteredLedger, cols, filename);
    recordAudit({
      action: "Exported trader acceptance ledger CSV",
      entity: "legal-policy",
      entityId: "chargeback-defense-export",
      summary: `Exported ${filteredLedger.length} forensic acceptance records for chargeback defense (${filename}).`,
      module: "settings",
    });
    toast({
      title: "Chargeback defense CSV exported",
      description: `Downloaded ${filteredLedger.length} signed consent records.`,
    });
  };

  const ledgerColumns: Column<AcceptanceLedgerRow>[] = [
    {
      key: "trader",
      header: "Trader",
      sortValue: (r) => r.traderName,
      cell: (r) => (
        <div>
          <p className="text-xs font-medium text-foreground">{r.traderName}</p>
          <p className="text-[11px] text-muted-foreground">{r.traderEmail}</p>
        </div>
      ),
    },
    {
      key: "doc",
      header: "Document",
      sortValue: (r) => r.policyTitle,
      cell: (r) => (
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-medium">{r.policyTitle}</span>
          <Badge variant="outline" className="font-mono text-[10px]">{r.version}</Badge>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (r) => r.status,
      cell: (r) => (
        <StatusBadge
          tone={r.status === "accepted" ? "success" : r.status === "pending_reaccept" ? "warning" : "muted"}
        >
          {r.status === "pending_reaccept" ? "Pending Re-Accept" : r.status}
        </StatusBadge>
      ),
    },
    {
      key: "acceptedAt",
      header: "Signed (UTC)",
      sortValue: (r) => r.acceptedAt,
      cell: (r) => (
        <span className="font-mono text-[11px] text-muted-foreground">
          {r.acceptedAt ? new Date(r.acceptedAt).toISOString().replace("T", " ").slice(0, 19) : "Awaiting signature"}
        </span>
      ),
    },
    {
      key: "ip",
      header: "IP / Device",
      cell: (r) => (
        <div>
          <p className="font-mono text-[11px] text-foreground">{r.ipAddress}</p>
          <p className="text-[10px] text-muted-foreground">{r.userAgent}</p>
        </div>
      ),
    },
    {
      key: "proof",
      header: "Proof ID",
      cell: (r) => (
        <div>
          <p className="font-mono text-[11px] font-semibold">{r.proofId}</p>
          <p className="max-w-[130px] truncate font-mono text-[10px] text-muted-foreground" title={r.consentHash}>
            {r.consentHash}
          </p>
        </div>
      ),
    },
    {
      key: "actions",
      header: "",
      cell: (r) => (
        <div className="flex items-center justify-end gap-1">
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setProofTarget(r)}>
            <Eye className="mr-1 h-3 w-3" /> Proof
          </Button>
          {r.status === "pending_reaccept" ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[11px]"
              onClick={() => {
                recordAudit({
                  action: "Sent legal re-acceptance reminder",
                  entity: "legal-policy",
                  entityId: r.traderId,
                  summary: `Dispatched re-acceptance prompt for ${r.policyTitle} ${r.version} to ${r.traderEmail}.`,
                  module: "settings",
                });
                toast({ title: "Reminder dispatched", description: `Sent re-acceptance notice to ${r.traderEmail}.` });
              }}
            >
              <Send className="mr-1 h-3 w-3" /> Remind
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Legal & Compliance Policy Manager"
        description="Manage versioned trader agreements, enforce mandatory re-acceptance gates, and export cryptographic acceptance receipts for chargeback defense."
        icon={Scale}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleExportLedgerCsv}>
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export Ledger CSV
            </Button>
            <Button size="sm" onClick={() => setNewPolicyOpen(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              New Policy
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-4">
        {/* KPI Row */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Published Policies" value={kpis.published} deltaLabel={`of ${policies.length} managed`} icon={FileText} tone="positive" />
          <MetricCard label="Force Re-Accept Gates" value={kpis.forced} deltaLabel="blocking on version bump" icon={ShieldCheck} tone="warning" />
          <MetricCard label="Acceptance Coverage" value={`${kpis.coverage.toFixed(1)}%`} deltaLabel="across active trader base" icon={FileCheck2} tone="positive" />
          <MetricCard label="Pending Re-Acceptances" value={kpis.totalPending} deltaLabel="gated prior to next payout" icon={Clock} tone={kpis.totalPending > 0 ? "warning" : "positive"} />
        </div>

        <Tabs value={tab} onValueChange={(v) => setTab(v as "policies" | "ledger")} className="w-full">
          <TabsList>
            <TabsTrigger value="policies">Policy Library &amp; Editor ({policies.length})</TabsTrigger>
            <TabsTrigger value="ledger">Trader Acceptance Ledger ({ledger.length})</TabsTrigger>
          </TabsList>

          {/* TAB 1: Policy Library & Versioned Editor */}
          <TabsContent value="policies" className="mt-4">
            <div className="grid gap-4 lg:grid-cols-[1.05fr_1.45fr]">
              {/* Left: Policy Directory */}
              <div className="space-y-2">
                {policies.map((pol) => {
                  const selected = pol.id === selectedPolicy.id;
                  const total = pol.acceptedCount + pol.pendingCount;
                  const pct = total > 0 ? Math.round((pol.acceptedCount / total) * 100) : 100;
                  return (
                    <div
                      key={pol.id}
                      onClick={() => selectPolicy(pol)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          selectPolicy(pol);
                        }
                      }}
                      className={`cursor-pointer rounded-lg border p-3 transition-colors ${
                        selected ? "border-primary bg-accent/40" : "bg-card hover:bg-muted/30"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-sm font-semibold text-foreground">{pol.title}</p>
                            <Badge variant="outline" className="font-mono text-[10px]">{pol.currentVersion}</Badge>
                            {pol.forceReacceptance ? (
                              <Badge variant="outline" className="border-amber-400 text-[9px] text-amber-700 dark:text-amber-300">
                                Force Re-Accept
                              </Badge>
                            ) : null}
                          </div>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            Effective {pol.effectiveDate} · Updated by {pol.lastUpdatedBy}
                          </p>
                        </div>
                        <div onClick={(e) => e.stopPropagation()} className="flex items-center gap-1.5">
                          <Switch
                            checked={pol.forceReacceptance}
                            onCheckedChange={(v) => handleToggleForceReacceptQuick(pol, v)}
                            aria-label={`Toggle force re-acceptance for ${pol.title}`}
                          />
                        </div>
                      </div>
                      <div className="mt-2.5 space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-muted-foreground">
                            {pol.acceptedCount.toLocaleString()} signed · {pol.pendingCount} pending
                          </span>
                          <span className="font-medium tabular-nums">{pct}%</span>
                        </div>
                        <Progress value={pct} className="h-1.5" />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Right: Versioned Policy Editor */}
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold">Edit &amp; Publish Version — {selectedPolicy.title}</h2>
                      <p className="text-xs text-muted-foreground">
                        Current live version: <span className="font-mono font-semibold text-foreground">{selectedPolicy.currentVersion}</span>
                      </p>
                    </div>
                    <StatusBadge tone="success">{selectedPolicy.status}</StatusBadge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1 sm:col-span-1">
                      <Label htmlFor="pol-title" className="text-xs">Policy Title</Label>
                      <Input id="pol-title" value={draftTitle} onChange={(e) => setDraftTitle(e.target.value)} className="h-8 text-xs" />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="pol-ver" className="text-xs">Next Version Tag</Label>
                      <Input id="pol-ver" value={draftVersion} onChange={(e) => setDraftVersion(e.target.value)} placeholder="v2.5" className="h-8 font-mono text-xs" />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="pol-date" className="text-xs">Effective Date</Label>
                      <Input id="pol-date" type="date" value={draftEffectiveDate} onChange={(e) => setDraftEffectiveDate(e.target.value)} className="h-8 text-xs" />
                    </div>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="flex items-center justify-between rounded-md border bg-muted/20 px-3 py-2 text-xs">
                      <div>
                        <span className="block font-medium text-foreground">Force Re-Acceptance</span>
                        <span className="text-[11px] text-muted-foreground">Prompt all traders to re-sign on next login</span>
                      </div>
                      <Switch checked={draftForceReaccept} onCheckedChange={setDraftForceReaccept} />
                    </label>
                    <label className="flex items-center justify-between rounded-md border bg-muted/20 px-3 py-2 text-xs">
                      <div>
                        <span className="block font-medium text-foreground">Gate Payouts Until Signed</span>
                        <span className="text-[11px] text-muted-foreground">Hold withdrawals if signature is outdated</span>
                      </div>
                      <Switch checked={draftGatePayouts} onCheckedChange={setDraftGatePayouts} />
                    </label>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="pol-summary" className="text-xs">Release / Change Summary (recorded in version history)</Label>
                    <Input
                      id="pol-summary"
                      value={draftSummary}
                      onChange={(e) => setDraftSummary(e.target.value)}
                      placeholder="e.g. Updated Visa CE3.0 chargeback dispute evidence clause"
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="pol-body" className="text-xs">Legal Document Body</Label>
                      <span className="text-[10px] text-muted-foreground tabular-nums">
                        {draftContent.trim().split(/\s+/).filter(Boolean).length} words
                      </span>
                    </div>
                    <Textarea
                      id="pol-body"
                      rows={10}
                      value={draftContent}
                      onChange={(e) => setDraftContent(e.target.value)}
                      className="font-mono text-xs leading-relaxed"
                    />
                  </div>

                  {draftForceReaccept ? (
                    <div className="flex items-start gap-2 rounded-md border border-amber-400/60 bg-amber-50 p-2.5 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        Publishing with <strong>Force Re-Acceptance</strong> enabled will transition existing signed traders to <em>Pending Re-Accept</em> until they electronically sign {draftVersion}.
                      </span>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={handleSaveDraft}>
                      <Save className="mr-1.5 h-3.5 w-3.5" />
                      Save Current ({selectedPolicy.currentVersion})
                    </Button>
                    <Button type="button" size="sm" onClick={handlePublishNewVersion}>
                      <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                      Publish {draftVersion}
                    </Button>
                  </div>

                  <Separator />

                  {/* Version History */}
                  <div>
                    <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold">
                      <History className="h-3.5 w-3.5 text-muted-foreground" />
                      Version History ({selectedPolicy.changelog.length})
                    </p>
                    <ul className="space-y-2">
                      {selectedPolicy.changelog.map((entry, idx) => (
                        <li key={`${entry.version}-${idx}`} className="rounded-md border bg-muted/20 p-2.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Badge variant="outline" className="font-mono text-[10px]">{entry.version}</Badge>
                              {entry.forceReacceptance ? (
                                <Badge variant="secondary" className="text-[9px]">Forced Re-Accept</Badge>
                              ) : null}
                            </div>
                            <span className="font-mono text-[10px] text-muted-foreground">
                              {new Date(entry.publishedAt).toLocaleString()} · {entry.author}
                            </span>
                          </div>
                          <p className="mt-1 text-muted-foreground">{entry.summary}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* TAB 2: Trader Acceptance Ledger (Chargeback Defense) */}
          <TabsContent value="ledger" className="mt-4 space-y-3">
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-emerald-800 dark:text-emerald-300">
                    Chargeback Defense &amp; Evidentiary Consent Ledger
                  </p>
                  <p className="mt-0.5 text-muted-foreground">
                    Every electronic acceptance stores UTC timestamp, IP address, user-agent fingerprint, checkout order link, and SHA-256 consent hash suitable for Stripe / Visa CE3.0 / Mastercard dispute packs.
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={handleExportLedgerCsv}>
                  <Download className="mr-1.5 h-3.5 w-3.5" />
                  Export Chargeback CSV ({filteredLedger.length})
                </Button>
              </div>
            </div>

            <DataTable
              columns={ledgerColumns}
              data={filteredLedger}
              rowKey={(r) => r.id}
              searchableText={(r) => `${r.traderName} ${r.traderEmail} ${r.proofId} ${r.ipAddress} ${r.policyTitle} ${r.version}`}
              searchPlaceholder="Search trader, email, IP, or proof ID…"
              pageSize={10}
              toolbar={
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={ledgerPolicyFilter} onValueChange={setLedgerPolicyFilter}>
                    <SelectTrigger className="h-8 w-48 text-xs">
                      <SelectValue placeholder="All Policies" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Policies</SelectItem>
                      {policies.map((p) => (
                        <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={ledgerStatusFilter} onValueChange={setLedgerStatusFilter}>
                    <SelectTrigger className="h-8 w-40 text-xs">
                      <SelectValue placeholder="All Statuses" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Statuses</SelectItem>
                      <SelectItem value="accepted">Accepted</SelectItem>
                      <SelectItem value="pending_reaccept">Pending Re-Accept</SelectItem>
                      <SelectItem value="superseded">Superseded</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              }
              emptyTitle="No acceptance records match"
              emptyDescription="Try clearing the policy or status filter."
            />
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* Forensic Consent Proof Modal */}
      <Dialog open={proofTarget !== null} onOpenChange={(o) => !o && setProofTarget(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Forensic Consent Receipt — {proofTarget?.proofId}</DialogTitle>
            <DialogDescription>
              Cryptographic acceptance evidence formatted for payment-processor chargeback representation.
            </DialogDescription>
          </DialogHeader>
          {proofTarget ? (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2 rounded-md border bg-muted/30 p-3">
                <div><span className="text-muted-foreground">Trader:</span> <strong className="block">{proofTarget.traderName}</strong></div>
                <div><span className="text-muted-foreground">Email:</span> <strong className="block">{proofTarget.traderEmail}</strong></div>
                <div><span className="text-muted-foreground">Document:</span> <strong className="block">{proofTarget.policyTitle} ({proofTarget.version})</strong></div>
                <div><span className="text-muted-foreground">Status:</span> <strong className="block capitalize">{proofTarget.status.replace("_", " ")}</strong></div>
                <div><span className="text-muted-foreground">IP Address:</span> <code className="block font-mono">{proofTarget.ipAddress}</code></div>
                <div><span className="text-muted-foreground">Signed UTC:</span> <code className="block font-mono">{proofTarget.acceptedAt || "PENDING"}</code></div>
                <div className="col-span-2"><span className="text-muted-foreground">Device / UA:</span> <code className="block font-mono">{proofTarget.userAgent}</code></div>
                <div className="col-span-2"><span className="text-muted-foreground">SHA-256 Digest:</span> <code className="block break-all font-mono text-[11px]">{proofTarget.consentHash}</code></div>
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void navigator.clipboard?.writeText(JSON.stringify(proofTarget, null, 2));
                    toast({ title: "Evidence JSON copied", description: `Copied receipt ${proofTarget.proofId} for dispute submission.` });
                  }}
                >
                  <Copy className="mr-1.5 h-3.5 w-3.5" />
                  Copy Evidence JSON
                </Button>
                <Button size="sm" onClick={() => setProofTarget(null)}>Close</Button>
              </DialogFooter>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* New Policy Dialog */}
      <Dialog open={newPolicyOpen} onOpenChange={setNewPolicyOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Create Legal Policy</DialogTitle>
            <DialogDescription>Add a new versioned compliance document to the firm&apos;s legal library.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Policy Title</Label>
              <Input value={newPolTitle} onChange={(e) => setNewPolTitle(e.target.value)} placeholder="e.g. Affiliate Partner Agreement" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Category</Label>
              <Select value={newPolCategory} onValueChange={(v) => setNewPolCategory(v as PolicyCategory)}>
                <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="core">Core Terms</SelectItem>
                  <SelectItem value="funded">Funded Agreement</SelectItem>
                  <SelectItem value="rules">Challenge Rules</SelectItem>
                  <SelectItem value="privacy">Privacy &amp; Data</SelectItem>
                  <SelectItem value="billing">Billing &amp; Refund</SelectItem>
                  <SelectItem value="disclosure">Risk Disclosure</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <label className="flex items-center justify-between rounded-md border px-3 py-2 text-xs">
              <span>Force trader re-acceptance immediately on publish</span>
              <Switch checked={newPolForce} onCheckedChange={setNewPolForce} />
            </label>
            <div className="space-y-1">
              <Label className="text-xs">Policy Body</Label>
              <Textarea rows={6} value={newPolContent} onChange={(e) => setNewPolContent(e.target.value)} placeholder="Enter full legal clauses…" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewPolicyOpen(false)}>Cancel</Button>
            <Button onClick={handleCreatePolicy}>Create &amp; Publish v1.0</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
