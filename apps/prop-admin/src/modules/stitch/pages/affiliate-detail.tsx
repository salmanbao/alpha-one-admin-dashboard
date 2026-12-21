"use client";

/**
 * Affiliate Detail — Stitch conversion (view-id: `affiliate-detail`)
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

interface DisbursementRow {
  date: string;
  amount: string;
  rail: string;
  icon: string;
  status: string;
  reference: string;
  hash: string;
}

const INITIAL_DISBURSEMENTS: DisbursementRow[] = [
  { date: "May 01, 2025", amount: "$38,400.00", rail: "Wire Transfer (USD)", icon: "account_balance", status: "Completed", reference: "PO-94108", hash: "0x9f2a4b88d3f1092a" },
  { date: "Apr 01, 2025", amount: "$31,250.00", rail: "Wire Transfer (USD)", icon: "account_balance", status: "Completed", reference: "PO-91204", hash: "0x7c1488e201ab3940" },
  { date: "Mar 01, 2025", amount: "$28,900.00", rail: "USDC (ERC-20)", icon: "toll", status: "Completed", reference: "PO-88401", hash: "0x4e8b2104aa9102bc" },
  { date: "Feb 01, 2025", amount: "$26,100.00", rail: "Wire Transfer (USD)", icon: "account_balance", status: "Completed", reference: "PO-85921", hash: "0x2a109f4c8812d73a" },
  { date: "Jan 01, 2025", amount: "$24,800.00", rail: "Wire Transfer (USD)", icon: "account_balance", status: "Completed", reference: "PO-82410", hash: "0x1d88a902b47c11e9" },
];

export function AffiliateDetailStitchPage() {
  const { navigate } = usePlatform();
  const [so0, setSo0] = React.useState(false);
  const [so1, setSo1] = React.useState(false);
  const [activeTab, setActiveTab] = React.useState<"overview" | "campaigns" | "ledger" | "audit">("overview");
  const [suspended, setSuspended] = React.useState(false);

  const [brandName, setBrandName] = React.useState("Alpha Capital Media");
  const [legalEntity, setLegalEntity] = React.useState("Alpha Capital Media LLC");
  const [businessEmail, setBusinessEmail] = React.useState("partners@alphacapitalmedia.com");
  const [contactPhone, setContactPhone] = React.useState("+1 (312) 555-0198");
  const [jurisdiction, setJurisdiction] = React.useState("United States (USA)");
  const [tierLevel, setTierLevel] = React.useState("Platinum Institutional Master");
  const [revShareRate, setRevShareRate] = React.useState("20.0%");
  const [paymentTerms, setPaymentTerms] = React.useState("Net-15 End of Month");
  const [settlementMethod, setSettlementMethod] = React.useState("Wire Transfer (USD)");
  const [repName, setRepName] = React.useState("Marcus Sterling");
  const [repTitle, setRepTitle] = React.useState("Head of Strategic Partnerships");
  const [repEmail, setRepEmail] = React.useState("m.sterling@alphacapitalmedia.com");
  const [repTelegram, setRepTelegram] = React.useState("@msterling_acm");
  const [timezone, setTimezone] = React.useState("America/Chicago (UTC-5 · Central Time)");
  const [complianceNotes, setComplianceNotes] = React.useState(
    "High-value YouTube and Discord prop trading syndicate. Whitelisted for custom $200k scaling tier promotions and priority payout batching.",
  );
  const [autoLinkCreation, setAutoLinkCreation] = React.useState(true);
  const [exemptMinThreshold, setExemptMinThreshold] = React.useState(true);

  const [refCode, setRefCode] = React.useState("ALPHACAP");
  const [pendingPayout, setPendingPayout] = React.useState(24500);
  const [disbursements, setDisbursements] = React.useState<DisbursementRow[]>(INITIAL_DISBURSEMENTS);
  const [selectedReceipt, setSelectedReceipt] = React.useState<DisbursementRow | null>(null);
  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [inviteEmail, setInviteEmail] = React.useState("");
  const [messageOpen, setMessageOpen] = React.useState(false);
  const [messageBody, setMessageBody] = React.useState("");

  const [suspendReason, setSuspendReason] = React.useState("audit");
  const [suspendNote, setSuspendNote] = React.useState(
    "Initiating temporary operational suspension pending verification of Q2 promotional disclaimers on YouTube and Discord syndication channels.",
  );
  const [suspendConfirmed, setSuspendConfirmed] = React.useState(true);

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));
  useEscapeKey(selectedReceipt !== null, () => setSelectedReceipt(null));
  useEscapeKey(inviteOpen, () => setInviteOpen(false));
  useEscapeKey(messageOpen, () => setMessageOpen(false));

  const referralIngressUrl = `trade.terradesk.com/r/${refCode}-SCALP`;

  const handleExportDossier = () => {
    const dossier = {
      uid: "ACM-8921",
      brandName,
      legalEntity,
      tierLevel,
      revShareRate,
      status: suspended ? "SUSPENDED" : "ACTIVE PARTNER",
      refCode,
      referralIngressUrl,
      pendingPayoutUsd: pendingPayout,
      disbursements,
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(dossier, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `affiliate-acm-8921-dossier.json`;
    a.click();
    URL.revokeObjectURL(url);
    recordAudit({
      action: "Exported affiliate dossier",
      entity: "affiliate",
      entityId: "ACM-8921",
      summary: `Exported complete dossier & WORM receipt archive for ${brandName}`,
    });
    toast({ title: "Affiliate dossier exported", description: "affiliate-acm-8921-dossier.json downloaded." });
  };

  const handlePayCommission = () => {
    if (pendingPayout <= 0) {
      toast({ title: "No pending commission", description: "All accrued partner commissions have been disbursed." });
      return;
    }
    const newRow: DisbursementRow = {
      date: "Today",
      amount: `$${pendingPayout.toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
      rail: settlementMethod,
      icon: settlementMethod.includes("USDC") ? "toll" : "account_balance",
      status: "Completed",
      reference: `PO-${Math.floor(94200 + Math.random() * 700)}`,
      hash: `0x${Math.random().toString(16).slice(2, 18)}`,
    };
    setDisbursements((prev) => [newRow, ...prev]);
    setPendingPayout(0);
    recordAudit({
      action: "Disbursed pending affiliate commission",
      entity: "affiliate-payout",
      entityId: "ACM-8921",
      summary: `Released ${newRow.amount} via ${settlementMethod} (${newRow.reference})`,
    });
    toast({ title: "Commission disbursed", description: `${newRow.amount} queued via ${settlementMethod} (${newRow.reference}).` });
  };

  const handleResetReferralCode = () => {
    const suffix = Math.floor(100 + Math.random() * 899);
    const nextCode = `ALPHACAP${suffix}`;
    setRefCode(nextCode);
    recordAudit({
      action: "Rotated affiliate referral code",
      entity: "affiliate",
      entityId: "ACM-8921",
      severity: "warning",
      summary: `Reset tracking ingress ref code to ${nextCode}`,
    });
    toast({ title: "Referral code reset", description: `New ingress URL: trade.terradesk.com/r/${nextCode}-SCALP` });
  };

  const handleSaveProfile = () => {
    setSo0(false);
    recordAudit({
      action: "Updated affiliate profile & terms",
      entity: "affiliate",
      entityId: "ACM-8921",
      summary: `Saved terms for ${brandName}: ${tierLevel} (${revShareRate}, ${paymentTerms})`,
    });
    toast({ title: "Affiliate profile updated", description: `${brandName} terms saved (${revShareRate}).` });
  };

  const handleSuspendConfirm = () => {
    if (!suspendConfirmed) return;
    setSuspended(true);
    setSo1(false);
    recordAudit({
      action: "Suspended affiliate partner",
      entity: "affiliate",
      entityId: "ACM-8921",
      severity: "warning",
      summary: `Suspended ${brandName} (${suspendReason}): ${suspendNote}`,
    });
    toast({ title: "Partner suspended", description: `${brandName} ingress links halted and accrued balance frozen.` });
  };

  const handleReactivatePartner = () => {
    setSuspended(false);
    recordAudit({
      action: "Re-activated affiliate partner",
      entity: "affiliate",
      entityId: "ACM-8921",
      summary: `Compliance hold lifted for ${brandName}`,
    });
    toast({ title: "Partner reactivated", description: `${brandName} tracking links restored.` });
  };

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl mb-6 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-on-surface-variant font-medium">
            <button type="button" onClick={() => navigate("overview")} className="text-[10px] tracking-wider uppercase font-semibold text-muted-foreground hover:text-primary cursor-pointer">
              OPERATIONS CORE
            </button>
            <span className="text-muted-foreground/60">/</span>
            <button type="button" onClick={() => navigate("affiliates")} className="text-muted-foreground hover:text-primary cursor-pointer uppercase">
              GROWTH &amp; ECOSYSTEM
            </button>
            <span className="text-muted-foreground/60">/</span>
            <button type="button" onClick={() => navigate("affiliates-list")} className="text-muted-foreground hover:text-primary cursor-pointer uppercase">
              AFFILIATES &amp; PARTNERS
            </button>
            <span className="text-muted-foreground/60">/</span>
            <span className="text-primary font-semibold font-mono">AFFILIATE DETAIL (ACM-8921)</span>
          </div>
          <div className="flex items-center gap-4 flex-wrap text-[11px] font-mono">
            <div className="flex items-center gap-1.5 bg-surface-container px-2.5 py-1 rounded-md text-on-surface">
              <span className={`h-2 w-2 rounded-full ${suspended ? "bg-error" : "bg-primary animate-pulse"}`}></span>
              <span className={`font-semibold ${suspended ? "text-error" : "text-primary"}`}>
                {suspended ? "SUSPENDED BY COMPLIANCE" : "ACTIVE TIER-1 MASTER"}
              </span>
            </div>
            <div className="flex items-center gap-1 text-muted-foreground">
              <span>Attribution Latency:</span>
              <span className="text-on-surface font-semibold text-primary">0.42ms</span>
            </div>
            <div className="flex items-center gap-1 text-muted-foreground">
              <span>WORM Ledger:</span>
              <span className="text-on-surface bg-surface-container px-1.5 py-0.5 rounded">0x9f2a4b88</span>
            </div>
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-2xl p-6 mb-8 shadow-sm relative overflow-hidden">
          <div className="absolute -end-16 -top-16 w-64 h-64 bg-primary/5 rounded-full blur-2xl pointer-events-none"></div>
          <div className="relative z-10 flex flex-col gap-5">
            <div className="flex items-center justify-between flex-wrap gap-4">
              <button
                type="button"
                onClick={() => navigate("affiliates-list")}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-primary transition-colors group cursor-pointer"
              >
                <PortalIcon name="arrow_back" className="text-[18px] group-hover:-translate-x-0.5 transition-transform" />
                <span>Back to Affiliates Directory</span>
              </button>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setInviteOpen(true)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-surface-container hover:bg-surface-container-high text-on-surface transition-colors cursor-pointer"
                >
                  <PortalIcon name="person_add" className="text-[16px] text-tertiary" />
                  <span>Send Invite to Refer Partner</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportDossier}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 transition-all shadow-sm cursor-pointer"
                >
                  <PortalIcon name="download" className="text-[16px]" />
                  <span>Export Affiliate Dossier</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-2">
              <div className="space-y-1.5">
                <div className="flex items-center gap-3 flex-wrap">
                  <h1 className="text-2xl lg:text-3xl font-headline font-bold text-on-surface tracking-tight">{brandName}</h1>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-primary/15 text-primary">
                    <PortalIcon name="verified" className="text-[14px]" />
                    <span>VERIFIED INSTITUTIONAL</span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                      suspended ? "bg-error text-destructive-foreground" : "bg-primary text-primary-foreground"
                    }`}
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-current"></span>
                    <span>{suspended ? "SUSPENDED" : "ACTIVE PARTNER"}</span>
                  </span>
                </div>
                <div className="flex items-center gap-2.5 flex-wrap text-xs text-muted-foreground pt-1">
                  <span className="font-medium text-on-surface flex items-center gap-1">
                    <PortalIcon name="workspace_premium" className="text-[16px] text-tertiary" />
                    <span>{tierLevel}</span>
                  </span>
                  <span className="text-muted-foreground/60">•</span>
                  <span>Ref Code: <span className="font-mono font-bold text-on-surface">{refCode}</span></span>
                  <span className="text-muted-foreground/60">•</span>
                  <span><strong className="text-on-surface font-semibold">48,200</strong> Clicks (30d)</span>
                  <span className="text-muted-foreground/60">•</span>
                  <span><strong className="text-on-surface font-semibold">1,480</strong> Conversions</span>
                  <span className="text-muted-foreground/60">•</span>
                  <span><strong className="text-primary font-semibold">$284,500</strong> Attributed Vol</span>
                </div>
              </div>
              <div className="flex items-center gap-2 self-start md:self-auto bg-surface-container-low px-3 py-2 rounded-xl">
                <div className="text-end">
                  <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Health Index</div>
                  <div className="text-sm font-bold font-mono text-primary">{suspended ? "HOLD (COMPLIANCE)" : "99.8% ROUTE INTEGRITY"}</div>
                </div>
                <PortalIcon name="speed" className="text-primary text-[28px]" />
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 flex flex-col gap-6">
            <div className="bg-surface-container-lowest rounded-2xl p-2 shadow-sm flex items-center gap-1.5 overflow-x-auto" id="affiliate-tab-strip">
              {[
                { id: "overview" as const, icon: "dashboard", label: "Overview" },
                { id: "campaigns" as const, icon: "campaign", label: "Campaigns (4 Active)" },
                { id: "ledger" as const, icon: "receipt_long", label: "Commission Ledger (1,480 Rows)" },
                { id: "audit" as const, icon: "verified_user", label: "WORM Audit Trail (38 Events)" },
              ].map((t) => {
                const isActive = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    id={`tab-btn-${t.id}`}
                    onClick={() => setActiveTab(t.id)}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      isActive
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:text-on-surface hover:bg-surface-container"
                    }`}
                  >
                    <PortalIcon name={t.icon} className="text-[16px]" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-6" id="tab-content-container">
              {activeTab === "overview" && (
                <div className="flex flex-col gap-6" id="tab-panel-overview">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-surface-container-lowest rounded-2xl p-5 shadow-sm flex flex-col justify-between">
                      <div className="flex items-center justify-between text-muted-foreground mb-2">
                        <span className="text-xs font-semibold uppercase tracking-wider">Lifetime Commission</span>
                        <PortalIcon name="account_balance_wallet" className="text-[20px] text-primary" />
                      </div>
                      <div>
                        <div className="text-2xl font-bold font-mono text-primary tracking-tight">$342,850.00</div>
                        <div className="flex items-center gap-1 text-[11px] font-semibold text-primary mt-1">
                          <PortalIcon name="trending_up" className="text-[14px]" />
                          <span>+18.2% YoY growth</span>
                        </div>
                      </div>
                    </div>
                    <div className="bg-surface-container-lowest rounded-2xl p-5 shadow-sm flex flex-col justify-between">
                      <div className="flex items-center justify-between text-muted-foreground mb-2">
                        <span className="text-xs font-semibold uppercase tracking-wider">Pending Payout</span>
                        <PortalIcon name="schedule" className="text-[20px] text-tertiary" />
                      </div>
                      <div>
                        <div className="text-2xl font-bold font-mono text-tertiary tracking-tight">
                          ${pendingPayout.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1">
                          <span className="h-1.5 w-1.5 rounded-full bg-tertiary"></span>
                          <span>{pendingPayout > 0 ? paymentTerms : "Settled in latest batch"}</span>
                        </div>
                      </div>
                    </div>
                    <div className="bg-surface-container-lowest rounded-2xl p-5 shadow-sm flex flex-col justify-between">
                      <div className="flex items-center justify-between text-muted-foreground mb-2">
                        <span className="text-xs font-semibold uppercase tracking-wider">Avg Conversion Rate</span>
                        <PortalIcon name="pie_chart" className="text-[20px] text-primary" />
                      </div>
                      <div>
                        <div className="text-2xl font-bold font-mono text-on-surface tracking-tight">3.07%</div>
                        <div className="text-[11px] text-muted-foreground mt-1">Benchmark: 2.0% – 4.0%</div>
                      </div>
                    </div>
                    <div className="bg-surface-container-lowest rounded-2xl p-5 shadow-sm flex flex-col justify-between">
                      <div className="flex items-center justify-between text-muted-foreground mb-2">
                        <span className="text-xs font-semibold uppercase tracking-wider">Active Tracking Links</span>
                        <PortalIcon name="link" className="text-[20px] text-primary" />
                      </div>
                      <div>
                        <div className="text-2xl font-bold font-mono text-on-surface tracking-tight">6 URLs</div>
                        <div className="flex items-center gap-1 text-[11px] font-semibold text-primary mt-1">
                          <PortalIcon name="check_circle" className="text-[14px]" />
                          <span>{suspended ? "Halted" : "100% healthy ingress"}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm flex flex-col gap-4">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div>
                        <h2 className="text-base font-headline font-bold text-on-surface">Recent Disbursements &amp; Settlements</h2>
                        <p className="text-xs text-muted-foreground">Verified payouts with cryptographic receipt hashes</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab("ledger")}
                        className="text-xs font-semibold text-primary cursor-pointer hover:underline"
                      >
                        View Full Ledger History →
                      </button>
                    </div>
                    <div className="overflow-x-auto -mx-6 px-6">
                      <table className="w-full text-start text-xs whitespace-nowrap">
                        <thead>
                          <tr className="bg-surface-container-low text-muted-foreground uppercase text-[10px] tracking-wider font-bold">
                            <th className="py-3 px-4 rounded-s-lg">DATE</th>
                            <th className="py-3 px-4">AMOUNT</th>
                            <th className="py-3 px-4">SETTLEMENT RAIL</th>
                            <th className="py-3 px-4">STATUS</th>
                            <th className="py-3 px-4">PAYMENT REFERENCE</th>
                            <th className="py-3 px-4 text-end rounded-e-lg">AUDIT RECEIPT</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-surface-container">
                          {disbursements.map((row) => (
                            <tr key={row.reference} className="hover:bg-surface-container-low/60 transition-colors">
                              <td className="py-3.5 px-4 font-medium text-on-surface">{row.date}</td>
                              <td className="py-3.5 px-4 font-mono font-bold text-primary">{row.amount}</td>
                              <td className="py-3.5 px-4 text-on-surface-variant flex items-center gap-1.5">
                                <PortalIcon name={row.icon} className="text-[16px] text-muted-foreground" />
                                <span>{row.rail}</span>
                              </td>
                              <td className="py-3.5 px-4">
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-primary/10 text-primary">
                                  <span className="h-1.5 w-1.5 rounded-full bg-primary"></span>
                                  {row.status}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 font-mono text-muted-foreground">{row.reference}</td>
                              <td className="py-3.5 px-4 text-end">
                                <button
                                  type="button"
                                  onClick={() => setSelectedReceipt(row)}
                                  className="inline-flex items-center gap-1 font-semibold text-primary hover:underline text-xs cursor-pointer"
                                >
                                  <span>Receipt</span>
                                  <PortalIcon name="north_east" className="text-[14px]" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "campaigns" && (
                <div className="flex flex-col gap-4" id="tab-panel-campaigns">
                  <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm">
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-base font-headline font-bold text-on-surface">Active Ecosystem Campaigns (4)</h2>
                      <button
                        type="button"
                        onClick={() => navigate("marketing-campaigns")}
                        className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                      >
                        Open Campaigns Workspace →
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {[
                        { title: "Summer Scalper Accelerator 2025", badge: "PRIMARY", desc: "Targeting high-frequency tick and momentum prop traders with discounted Phase 1 fees.", clicks: "24,102", conv: "3.42%" },
                        { title: "Q2 FX Blitz Masterclass", badge: "ACTIVE", desc: "Educational portal integration offering 15% discount vouchers for funded FX accounts.", clicks: "11,840", conv: "2.85%" },
                        { title: "Discord Exclusive Alpha Desk", badge: "ACTIVE", desc: "Private 14,000 member Discord server custom bot integration with automated invite tracking.", clicks: "8,920", conv: "3.91%" },
                        { title: "ProTrader Scaling Live Webinar", badge: "COHORT", desc: "Bi-weekly livestream sponsored segments with dedicated landing page attribution.", clicks: "3,338", conv: "2.18%" },
                      ].map((c) => (
                        <div key={c.title} className="bg-surface-container-low p-4 rounded-xl flex flex-col justify-between gap-3">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-on-surface text-sm">{c.title}</span>
                            <span className="px-2 py-0.5 rounded bg-primary/15 text-primary text-[10px] font-bold">{c.badge}</span>
                          </div>
                          <p className="text-xs text-muted-foreground">{c.desc}</p>
                          <div className="flex items-center justify-between pt-2 text-xs font-mono text-on-surface">
                            <span>Clicks: <strong>{c.clicks}</strong></span>
                            <span className="text-primary font-bold">Conv: {c.conv}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "ledger" && (
                <div className="flex flex-col gap-4" id="tab-panel-ledger">
                  <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm">
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-base font-headline font-bold text-on-surface">Commission Attributed Log (1,480 Records)</h2>
                      <span className="text-xs text-muted-foreground font-mono">RevShare Rate: {revShareRate}</span>
                    </div>
                    <div className="bg-surface-container-low p-4 rounded-xl text-xs space-y-3 font-mono">
                      <div className="flex items-center justify-between py-2 border-b border-surface-container-high">
                        <span>TX-984210 · Phase 1 $200k Scalper Challenge</span>
                        <span className="font-bold text-primary">+$180.00 ({revShareRate})</span>
                      </div>
                      <div className="flex items-center justify-between py-2 border-b border-surface-container-high">
                        <span>TX-984188 · Phase 1 $100k Standard Challenge</span>
                        <span className="font-bold text-primary">+$98.00 ({revShareRate})</span>
                      </div>
                      <div className="flex items-center justify-between py-2 border-b border-surface-container-high">
                        <span>TX-984021 · Phase 2 Reset &amp; Extend Add-on</span>
                        <span className="font-bold text-primary">+$45.00 ({revShareRate})</span>
                      </div>
                      <div className="flex items-center justify-between py-2">
                        <span>TX-983995 · Phase 1 $50k Micro Trader</span>
                        <span className="font-bold text-primary">+$54.00 ({revShareRate})</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "audit" && (
                <div className="flex flex-col gap-4" id="tab-panel-audit">
                  <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm">
                    <div className="flex items-center justify-between mb-3">
                      <h2 className="text-base font-headline font-bold text-on-surface">Cryptographic Write-Once-Read-Many Log</h2>
                      <button
                        type="button"
                        onClick={() => navigate("audit")}
                        className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                      >
                        Full Platform Audit →
                      </button>
                    </div>
                    <p className="text-xs text-muted-foreground mb-4">Immutable audit hash verified under SEC Rule 17a-4 and MiFID II RTS 25 compliance specifications.</p>
                    <div className="space-y-3 font-mono text-xs">
                      <div className="bg-surface-container-low p-3.5 rounded-xl flex items-start gap-3">
                        <PortalIcon name="lock" className="text-primary text-[18px] mt-0.5" />
                        <div className="flex-1">
                          <div className="flex items-center justify-between text-on-surface font-semibold">
                            <span>AFFILIATE_PAYOUT_BATCH_DISPATCH</span>
                            <span className="text-muted-foreground text-[11px]">2025-05-01 08:30:12 UTC</span>
                          </div>
                          <div className="text-[11px] text-muted-foreground mt-1">Hash: 0x9f2a4b88d3f1092a83c79124401824efbca92837482a9d82e1c</div>
                        </div>
                      </div>
                      <div className="bg-surface-container-low p-3.5 rounded-xl flex items-start gap-3">
                        <PortalIcon name="verified" className="text-primary text-[18px] mt-0.5" />
                        <div className="flex-1">
                          <div className="flex items-center justify-between text-on-surface font-semibold">
                            <span>RATE_RENEWAL_TIER_PLATINUM</span>
                            <span className="text-muted-foreground text-[11px]">2025-04-14 12:00:00 UTC</span>
                          </div>
                          <div className="text-[11px] text-muted-foreground mt-1">Hash: 0x82b9410940dcf92a188f40192a01948ba932400192aef1920ac</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="sticky bottom-4 z-30 bg-surface-container-lowest/95 backdrop-blur-md rounded-2xl p-4 shadow-md flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setSo0(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-surface-container hover:bg-surface-container-high text-on-surface transition-colors cursor-pointer"
                >
                  <PortalIcon name="edit" className="text-[16px]" />
                  <span>Edit Profile</span>
                </button>
                <button
                  type="button"
                  disabled={suspended || pendingPayout === 0}
                  onClick={handlePayCommission}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-primary hover:bg-primary/90 disabled:opacity-50 text-primary-foreground shadow-sm transition-all cursor-pointer"
                >
                  <PortalIcon name="payments" className="text-[16px]" />
                  <span>
                    {pendingPayout > 0
                      ? `Pay Outstanding Commission ($${(pendingPayout / 1000).toFixed(1)}k)`
                      : "Commission Settled"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setMessageOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-surface-container hover:bg-surface-container-high text-on-surface transition-colors cursor-pointer"
                >
                  <PortalIcon name="mail" className="text-[16px]" />
                  <span>Send Message</span>
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetReferralCode}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-surface-container-low text-tertiary hover:bg-tertiary-container/30 transition-colors cursor-pointer"
                >
                  <PortalIcon name="lock_reset" className="text-[16px]" />
                  <span>Reset Referral Code</span>
                </button>
                {suspended ? (
                  <button
                    type="button"
                    onClick={handleReactivatePartner}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-primary/15 text-primary hover:bg-primary/25 transition-colors cursor-pointer"
                  >
                    <PortalIcon name="check_circle" className="text-[16px]" />
                    <span>Lift Suspension</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSo1(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-error-container text-error hover:bg-error/15 transition-colors cursor-pointer"
                  >
                    <PortalIcon name="block" className="text-[16px]" />
                    <span>Suspend Affiliate</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 flex flex-col gap-6">
            <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm flex flex-col gap-5">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-primary/15 text-primary flex items-center justify-center font-headline font-bold text-lg shrink-0">ACM</div>
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-headline font-bold text-on-surface truncate">{brandName}</span>
                    <PortalIcon name="verified" className="text-[16px] text-primary" />
                  </div>
                  <span className="text-xs text-muted-foreground font-mono">@{refCode.toLowerCase()}</span>
                </div>
              </div>
              <div className="space-y-3 pt-2 text-xs">
                <div className="flex items-center justify-between py-1.5 border-b border-surface-container">
                  <span className="text-muted-foreground font-medium">Partner ID</span>
                  <span className="font-mono font-bold text-on-surface">ACM-8921</span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-surface-container">
                  <span className="text-muted-foreground font-medium">Primary Email</span>
                  <a className="font-medium text-primary hover:underline truncate max-w-[170px]" href={`mailto:${businessEmail}`}>{businessEmail}</a>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-surface-container">
                  <span className="text-muted-foreground font-medium">Phone</span>
                  <span className="text-on-surface font-mono">{contactPhone}</span>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-surface-container">
                  <span className="text-muted-foreground font-medium">Jurisdiction</span>
                  <span className="font-semibold text-on-surface">{jurisdiction}</span>
                </div>
                <div className="flex flex-col gap-1 py-1.5 border-b border-surface-container">
                  <span className="text-muted-foreground font-medium">Tier Level</span>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-on-surface">{tierLevel}</span>
                    <span className="text-[11px] font-medium text-primary bg-primary/10 px-2 py-0.5 rounded">{revShareRate} Override</span>
                  </div>
                </div>
                <div className="flex flex-col gap-1.5 py-1.5 border-b border-surface-container">
                  <span className="text-muted-foreground font-medium">Default Referral Ingress</span>
                  <div className="flex items-center gap-1.5 bg-surface-container-low p-2 rounded-xl">
                    <span className="font-mono text-[11px] text-on-surface truncate flex-1">{referralIngressUrl}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard?.writeText(`https://${referralIngressUrl}`);
                        } catch {
                          /* ignore */
                        }
                        toast({ title: "Referral ingress copied", description: referralIngressUrl });
                      }}
                      className="p-1 rounded text-muted-foreground hover:text-primary transition-colors cursor-pointer"
                      title="Copy URL"
                    >
                      <PortalIcon name="content_copy" className="text-[16px]" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm flex flex-col gap-4">
              <div className="flex items-center gap-2">
                <PortalIcon name="badge" className="text-primary text-[20px]" />
                <h2 className="text-base font-headline font-bold text-on-surface">Primary Contact</h2>
              </div>
              <div className="bg-surface-container-low p-4 rounded-xl flex flex-col gap-3">
                <div>
                  <div className="text-sm font-bold text-on-surface">{repName}</div>
                  <div className="text-xs text-muted-foreground font-medium">{repTitle}</div>
                </div>
                <div className="space-y-1.5 text-xs pt-1">
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <PortalIcon name="mail" className="text-[16px] text-outline" />
                    <a className="text-primary hover:underline truncate" href={`mailto:${repEmail}`}>{repEmail}</a>
                  </div>
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <PortalIcon name="send" className="text-[16px] text-outline" />
                    <span className="text-on-surface">Telegram: <strong className="text-primary">{repTelegram}</strong></span>
                  </div>
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <PortalIcon name="schedule" className="text-[16px] text-outline" />
                    <span className="text-on-surface">{timezone}</span>
                  </div>
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Operational Notes</span>
                <div className="bg-surface-container-low p-3.5 rounded-xl text-xs text-on-surface-variant leading-relaxed">
                  {complianceNotes}
                </div>
              </div>
            </div>

            <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm flex flex-col gap-4">
              <div className="flex items-center gap-2">
                <PortalIcon name="hub" className="text-primary text-[20px]" />
                <h2 className="text-base font-headline font-bold text-on-surface">Linked Ecosystem Resources</h2>
              </div>
              <div className="space-y-3 text-xs">
                <button
                  type="button"
                  onClick={() => setActiveTab("campaigns")}
                  className="w-full bg-surface-container-low hover:bg-surface-container p-3 rounded-xl flex items-center justify-between cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <PortalIcon name="campaign" className="text-[18px] text-primary" />
                    <span className="font-semibold text-on-surface">Linked Campaigns</span>
                  </div>
                  <span className="font-mono font-bold text-primary bg-primary/10 px-2 py-0.5 rounded">4 Live</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate("affiliate-coupons")}
                  className="w-full bg-surface-container-low hover:bg-surface-container p-3 rounded-xl flex flex-col gap-2 text-start cursor-pointer"
                >
                  <div className="flex items-center justify-between w-full">
                    <div className="flex items-center gap-2">
                      <PortalIcon name="loyalty" className="text-[18px] text-tertiary" />
                      <span className="font-semibold text-on-surface">Linked Coupon Codes</span>
                    </div>
                    <span className="font-mono text-muted-foreground">2 Codes</span>
                  </div>
                  <div className="flex items-center gap-2 pt-1 font-mono">
                    <span className="px-2 py-1 rounded bg-surface-container text-[11px] font-bold text-on-surface">SUMMER20 (-20%)</span>
                    <span className="px-2 py-1 rounded bg-surface-container text-[11px] font-bold text-on-surface">ALPHACAP15 (-15%)</span>
                  </div>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {selectedReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/50 backdrop-blur-sm" onClick={() => setSelectedReceipt(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-headline text-lg font-bold text-on-surface">Settlement Receipt · {selectedReceipt.reference}</h3>
              <button type="button" onClick={() => setSelectedReceipt(null)} className="p-1.5 rounded-lg hover:bg-surface-container cursor-pointer">
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="bg-surface-container-low rounded-xl p-4 space-y-2 text-xs">
              <div className="flex justify-between"><span className="text-muted-foreground">Partner</span><span className="font-bold text-on-surface">{brandName}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Date</span><span className="text-on-surface">{selectedReceipt.date}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Amount</span><span className="font-mono font-bold text-primary">{selectedReceipt.amount}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Rail</span><span className="text-on-surface">{selectedReceipt.rail}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">WORM Proof</span><span className="font-mono text-on-surface">{selectedReceipt.hash}</span></div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const blob = new Blob([JSON.stringify(selectedReceipt, null, 2)], { type: "application/json" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `receipt-${selectedReceipt.reference}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                  toast({ title: "Receipt downloaded", description: `receipt-${selectedReceipt.reference}.json` });
                }}
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold cursor-pointer"
              >
                Download Receipt (.json)
              </button>
            </div>
          </div>
        </div>
      )}

      {inviteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/50 backdrop-blur-sm" onClick={() => setInviteOpen(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              recordAudit({
                action: "Dispatched sub-affiliate referral invite",
                entity: "affiliate",
                entityId: "ACM-8921",
                summary: `Sent partner sub-referral invite to ${inviteEmail || "subpartner@desk.io"}`,
              });
              toast({ title: "Referral invite sent", description: `Invitation dispatched to ${inviteEmail || "partner contact"}.` });
              setInviteEmail("");
              setInviteOpen(false);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4"
          >
            <h3 className="font-headline text-lg font-bold text-on-surface">Invite Sub-Partner under {brandName}</h3>
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="partner-desk@firm.com"
              className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setInviteOpen(false)} className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold cursor-pointer">Send Invite</button>
            </div>
          </form>
        </div>
      )}

      {messageOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/50 backdrop-blur-sm" onClick={() => setMessageOpen(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              recordAudit({
                action: "Sent direct message to affiliate partner",
                entity: "affiliate",
                entityId: "ACM-8921",
                summary: `Messaged ${repName} (${repEmail}): ${messageBody.slice(0, 80)}`,
              });
              toast({ title: "Message delivered", description: `Dispatched to ${repName} (${repEmail}).` });
              setMessageBody("");
              setMessageOpen(false);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4"
          >
            <h3 className="font-headline text-lg font-bold text-on-surface">Message {repName}</h3>
            <textarea
              required
              rows={4}
              value={messageBody}
              onChange={(e) => setMessageBody(e.target.value)}
              placeholder="Write settlement notice or campaign instructions..."
              className="w-full p-3.5 rounded-xl bg-surface-container-low text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setMessageOpen(false)} className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold cursor-pointer">Send Message</button>
            </div>
          </form>
        </div>
      )}

      {so0 && (
        <div
          className="fixed inset-0 z-50 bg-[#23201d]/65 backdrop-blur-sm flex justify-end"
          id="modal-overlay"
          onClick={() => setSo0(false)}
        >
          <aside
            aria-label="Edit Profile Slide-Over"
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[624px] h-full bg-surface-bright flex flex-col shadow-2xl overflow-hidden"
          >
            <header className="px-7 py-5 bg-surface-container-low shrink-0 shadow-sm flex items-center justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-primary"></span>
                  <h2 className="font-headline text-lg font-bold text-on-surface tracking-tight">Edit Affiliate Profile — {brandName}</h2>
                </div>
                <p className="text-xs text-muted-foreground font-mono">UID: #ACM-8921 · <span className="text-tertiary font-semibold">Tier 1 Master Partner</span></p>
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                className="w-9 h-9 rounded-xl bg-surface-container hover:bg-surface-container-highest flex items-center justify-center text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
                onClick={() => setSo0(false)}
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </header>
            <div className="flex-1 overflow-y-auto px-7 py-6 space-y-7">
              <section className="space-y-4">
                <div className="flex items-center gap-2">
                  <PortalIcon name="corporate_fare" className="text-primary text-[18px]" />
                  <h3 className="font-headline text-sm font-bold text-on-surface">1. Organization &amp; Identity</h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5 md:col-span-2">
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Partner Public Brand Name</label>
                    <input
                      className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl text-sm font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                      type="text"
                      value={brandName}
                      onChange={(e) => setBrandName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5 md:col-span-2">
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Partner Legal Entity</label>
                    <input
                      className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                      type="text"
                      value={legalEntity}
                      onChange={(e) => setLegalEntity(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Primary Business Email</label>
                    <input
                      className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl text-xs font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                      type="email"
                      value={businessEmail}
                      onChange={(e) => setBusinessEmail(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Contact Phone</label>
                    <input
                      className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl text-xs font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                      type="tel"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5 md:col-span-2">
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Jurisdiction / Country</label>
                    <select
                      className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl text-xs font-medium text-on-surface focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
                      value={jurisdiction}
                      onChange={(e) => setJurisdiction(e.target.value)}
                    >
                      <option>United States (USA)</option>
                      <option>United Kingdom (UK)</option>
                      <option>United Arab Emirates (UAE)</option>
                      <option>Singapore (SG)</option>
                      <option>Switzerland (CH)</option>
                    </select>
                  </div>
                </div>
              </section>
              <div className="h-px bg-surface-container-highest"></div>
              <section className="space-y-4">
                <div className="flex items-center gap-2">
                  <PortalIcon name="payments" className="text-tertiary text-[18px]" />
                  <h3 className="font-headline text-sm font-bold text-on-surface">2. Tier &amp; Compensation Terms</h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Tier Level Classification</label>
                    <select
                      className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl text-xs font-semibold text-tertiary focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
                      value={tierLevel}
                      onChange={(e) => setTierLevel(e.target.value)}
                    >
                      <option>Bronze Syndicate</option>
                      <option>Silver Professional</option>
                      <option>Gold Institutional</option>
                      <option>Platinum Institutional Master</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">RevShare Override Rate</label>
                    <input
                      className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl text-xs font-bold text-primary focus:outline-none focus:ring-2 focus:ring-primary"
                      type="text"
                      value={revShareRate}
                      onChange={(e) => setRevShareRate(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Payment Terms</label>
                    <select
                      className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl text-xs font-medium text-on-surface focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
                      value={paymentTerms}
                      onChange={(e) => setPaymentTerms(e.target.value)}
                    >
                      <option>Weekly (Rolling Fridays)</option>
                      <option>Bi-Weekly (1st &amp; 15th)</option>
                      <option>Net-15 End of Month</option>
                      <option>Net-30 Standard</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Preferred Settlement Method</label>
                    <select
                      className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl text-xs font-medium text-on-surface focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
                      value={settlementMethod}
                      onChange={(e) => setSettlementMethod(e.target.value)}
                    >
                      <option>Wire Transfer (USD)</option>
                      <option>USDC ERC-20 (Treasury Auto-Sweep)</option>
                      <option>EUR SEPA Institutional</option>
                    </select>
                  </div>
                </div>
              </section>
              <div className="h-px bg-surface-container-highest"></div>
              <section className="space-y-4">
                <div className="flex items-center gap-2">
                  <PortalIcon name="contact_page" className="text-primary text-[18px]" />
                  <h3 className="font-headline text-sm font-bold text-on-surface">3. Primary Contact Rep</h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Contact Name</label>
                    <input className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl text-xs font-semibold text-on-surface" type="text" value={repName} onChange={(e) => setRepName(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Job Title</label>
                    <input className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl text-xs text-on-surface" type="text" value={repTitle} onChange={(e) => setRepTitle(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Direct Email</label>
                    <input className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl text-xs font-mono text-on-surface" type="email" value={repEmail} onChange={(e) => setRepEmail(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Telegram / Signal Handle</label>
                    <input className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl text-xs font-mono text-on-surface" type="text" value={repTelegram} onChange={(e) => setRepTelegram(e.target.value)} />
                  </div>
                  <div className="space-y-1.5 md:col-span-2">
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Timezone Affinity</label>
                    <select className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl text-xs font-medium text-on-surface" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                      <option>America/Chicago (UTC-5 · Central Time)</option>
                      <option>America/New_York (UTC-4 · Eastern Time)</option>
                      <option>Europe/London (UTC+0 · GMT)</option>
                      <option>Asia/Dubai (UTC+4 · GST)</option>
                    </select>
                  </div>
                </div>
              </section>
              <div className="h-px bg-surface-container-highest"></div>
              <section className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Compliance &amp; Execution Notes</label>
                  <textarea
                    className="w-full bg-surface-container-low p-3 rounded-xl text-xs leading-relaxed text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                    rows={3}
                    value={complianceNotes}
                    onChange={(e) => setComplianceNotes(e.target.value)}
                  />
                </div>
                <div className="space-y-3 pt-1">
                  <label className="flex items-center justify-between p-3.5 rounded-xl bg-surface-container-low cursor-pointer hover:bg-surface-container transition-colors">
                    <div className="space-y-0.5 pe-4">
                      <div className="text-xs font-bold text-on-surface">Auto-approve referral link creation</div>
                      <div className="text-[11px] text-muted-foreground">Allows partner sub-affiliates to generate custom UTM tags without pre-screening.</div>
                    </div>
                    <input
                      checked={autoLinkCreation}
                      onChange={(e) => setAutoLinkCreation(e.target.checked)}
                      className="h-4 w-4 accent-primary"
                      id="auto-link-toggle"
                      type="checkbox"
                    />
                  </label>
                  <label className="flex items-center justify-between p-3.5 rounded-xl bg-surface-container-low cursor-pointer hover:bg-surface-container transition-colors">
                    <div className="space-y-0.5 pe-4">
                      <div className="text-xs font-bold text-on-surface">Exempt from minimum payout threshold ($500)</div>
                      <div className="text-[11px] text-muted-foreground">Bypasses reserve constraints to disperse ad-hoc tranches upon demand.</div>
                    </div>
                    <input
                      checked={exemptMinThreshold}
                      onChange={(e) => setExemptMinThreshold(e.target.checked)}
                      className="h-4 w-4 accent-primary"
                      id="exempt-threshold-toggle"
                      type="checkbox"
                    />
                  </label>
                </div>
              </section>
            </div>
            <footer className="px-7 py-4 bg-surface-container-low shrink-0 shadow-lg flex items-center justify-between gap-4">
              <button
                type="button"
                className="px-5 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-highest text-muted-foreground hover:text-on-surface text-xs font-bold transition-all cursor-pointer"
                onClick={() => setSo0(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="px-6 py-2.5 rounded-xl bg-primary hover:opacity-90 text-primary-foreground text-xs font-bold shadow-md flex items-center gap-2 transition-all cursor-pointer"
                onClick={handleSaveProfile}
              >
                <PortalIcon name="check" className="text-[16px]" />
                Save Profile Changes
              </button>
            </footer>
          </aside>
        </div>
      )}

      {so1 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-inverse-surface/60 backdrop-blur-sm"
          id="modal-container"
          onClick={() => setSo1(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[560px] bg-surface-container-lowest rounded-xl shadow-[0_20px_50px_rgba(46,50,48,0.22)] overflow-hidden"
          >
            <div className="h-1.5 w-full bg-error"></div>
            <div className="p-6 sm:p-7 space-y-6">
              <div className="flex items-start gap-4">
                <div className="w-11 h-11 rounded-full bg-error-container text-error flex items-center justify-center shrink-0 shadow-sm">
                  <PortalIcon name="gavel" className="text-[24px]" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-[10px] tracking-widest uppercase font-bold text-error">PARTNER PROGRAM SURVEILLANCE // REGULATORY SUSPENSION</div>
                  <h2 className="text-xl font-headline font-bold text-on-surface tracking-tight mt-1 leading-snug">
                    Suspend Affiliate Partner {brandName}?
                  </h2>
                  <div className="text-xs text-muted-foreground mt-1 font-mono flex flex-wrap items-center gap-1.5">
                    <span>UID: #ACM-8921</span>
                    <span>·</span>
                    <span>Ref Code: {refCode}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="text-muted-foreground hover:text-on-surface p-1 rounded-lg hover:bg-surface-container transition-colors cursor-pointer"
                  title="Close dialog"
                  onClick={() => setSo1(false)}
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground" htmlFor="regulatory-reason">
                    Regulatory Suspension Reason <span className="text-error">*</span>
                  </label>
                  <select
                    className="w-full bg-surface-container-low text-xs font-semibold text-on-surface px-3.5 py-2.5 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                    id="regulatory-reason"
                    value={suspendReason}
                    onChange={(e) => setSuspendReason(e.target.value)}
                  >
                    <option value="audit">Affiliate Agreement Renewal &amp; Compliance Audit</option>
                    <option value="bot">Suspicious Traffic / Bot Activity</option>
                    <option value="disclosure">Regulatory Disclosure Violation</option>
                    <option value="breach">Agreement Breach</option>
                    <option value="complaint">Trader Complaint Escalation</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground" htmlFor="compliance-note">
                    Internal Compliance Note <span className="text-error">*</span>
                  </label>
                  <textarea
                    className="w-full bg-surface-container-low text-xs text-on-surface p-3 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary shadow-sm resize-none leading-relaxed"
                    id="compliance-note"
                    rows={3}
                    value={suspendNote}
                    onChange={(e) => setSuspendNote(e.target.value)}
                  />
                </div>
                <div className="bg-surface-container-low rounded-lg p-3 flex items-start gap-3">
                  <input
                    checked={suspendConfirmed}
                    onChange={(e) => setSuspendConfirmed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-primary bg-surface-container cursor-pointer"
                    id="audit-ledger-confirm"
                    type="checkbox"
                  />
                  <label className="text-xs text-on-surface leading-snug cursor-pointer select-none" htmlFor="audit-ledger-confirm">
                    I confirm that this suspension has been reviewed with the <strong className="font-semibold text-on-surface">Head of Compliance</strong> and will be logged to SEC Rule 17a-4 audit ledger.
                  </label>
                </div>
              </div>
              <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3 pt-2">
                <button
                  className="w-full sm:w-auto px-4 py-2.5 text-xs font-semibold text-muted-foreground hover:text-on-surface hover:bg-surface-container-high rounded-lg transition-colors text-center cursor-pointer"
                  type="button"
                  onClick={() => setSo1(false)}
                >
                  Cancel &amp; Keep Active
                </button>
                <button
                  disabled={!suspendConfirmed}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-lg bg-error hover:opacity-90 disabled:opacity-40 text-destructive-foreground font-medium text-xs shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
                  id="confirm-suspend-btn"
                  type="button"
                  onClick={handleSuspendConfirm}
                >
                  <span>Confirm &amp; Suspend Partner</span>
                  <PortalIcon name="block" className="text-[15px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
