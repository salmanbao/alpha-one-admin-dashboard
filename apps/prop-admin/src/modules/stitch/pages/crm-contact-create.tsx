"use client";

/**
 * Add Contact Flow — Stitch conversion (view-id: `crm-contact-create`)
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

interface SavedContact {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  company: string;
  stage: string;
  allocationTier: string;
  desk: string;
  riskTier: string;
  leadScore: number;
}

const INITIAL_ROSTER: SavedContact[] = [
  {
    id: "CR-8089",
    firstName: "Lukas",
    lastName: "Meyer",
    email: "l.meyer@helvetiaquant.ch",
    company: "Helvetia Quant Desk",
    stage: "VIP Institutional",
    allocationTier: "$200,000 Challenge",
    desk: "Zurich Equities & FX Desk (Desk-04)",
    riskTier: "High Frequency HFT (Max 3% Daily Drawdown)",
    leadScore: 91,
  },
  {
    id: "CR-8090",
    firstName: "Sofia",
    lastName: "Conti",
    email: "s.conti@milanoalpha.it",
    company: "Milano Alpha Partners",
    stage: "Active Trader",
    allocationTier: "$100,000 Challenge (Scalper Surge)",
    desk: "LDN FX Primary",
    riskTier: "Standard Scalper (Max 5% Daily Drawdown)",
    leadScore: 84,
  },
];

export function CrmContactCreateStitchPage() {
  const { navigate } = usePlatform();
  const [drawerOpen, setDrawerOpen] = React.useState(true);
  const [step, setStep] = React.useState<1 | 2>(2);
  const [roster, setRoster] = React.useState<SavedContact[]>(INITIAL_ROSTER);

  const [firstName, setFirstName] = React.useState("Alexander");
  const [lastName, setLastName] = React.useState("Vogel");
  const [email, setEmail] = React.useState("a.vogel@zurich-scalpers.ch");
  const [phone, setPhone] = React.useState("+41 44 215 8890");
  const [company, setCompany] = React.useState("Zurich Scalping Partners GmbH");
  const [acquisitionSource, setAcquisitionSource] = React.useState("Affiliate (Alpha Capital Referral Hub)");
  const [dnsOverride, setDnsOverride] = React.useState(false);

  const [stage, setStage] = React.useState("Evaluation Qualified (Stage 2)");
  const [allocationTier, setAllocationTier] = React.useState("$100,000 Challenge (Scalper Surge)");
  const [tradingDesk, setTradingDesk] = React.useState("Zurich Equities & FX Desk (Desk-04)");
  const [riskTier, setRiskTier] = React.useState("Standard Scalper (Max 5% Daily Drawdown)");
  const [owner, setOwner] = React.useState("Marcus Vance (CRO / Ops Principal)");
  const [pipelineValue, setPipelineValue] = React.useState("24,500.00");
  const [onboardingDate, setOnboardingDate] = React.useState("2025-06-15");
  const [operatorNotes, setOperatorNotes] = React.useState(
    "Candidate referred via Zurich Scalping Partners GmbH. Experienced high-frequency scalper with proven track record on cTrader / MT5. Fast-track allocation requested.",
  );

  const [autoWelcome, setAutoWelcome] = React.useState(true);
  const [autoKyc, setAutoKyc] = React.useState(true);
  const [autoMarginAlerts, setAutoMarginAlerts] = React.useState(true);
  const [tags, setTags] = React.useState<string[]>(["scalper-pro", "mt5-ea-bot", "high-conv-prob"]);
  const [addingTag, setAddingTag] = React.useState(false);
  const [newTag, setNewTag] = React.useState("");

  useEscapeKey(drawerOpen, () => setDrawerOpen(false));

  const missingFirstName = !firstName.trim();
  const missingLastName = !lastName.trim();
  const domainPart = email.split("@")[1] ?? "";
  const invalidEmailFormat = !email.includes("@") || !domainPart.includes(".");
  const disposableDomain =
    !dnsOverride &&
    (domainPart.endsWith(".xyz") || domainPart.includes("nonexistent") || domainPart.includes("temp"));
  const missingAttribution = !acquisitionSource.trim();
  const validationErrors = [
    ...(missingFirstName ? ["First name is required."] : []),
    ...(missingLastName ? ["Last name is required for compliance screening (FINRA Rule 4511 / SEC 17a-4)."] : []),
    ...(invalidEmailFormat ? ["A valid trader or corporate email address is required."] : []),
    ...(disposableDomain ? [`Domain verification failed: NXDOMAIN for ${domainPart}.`] : []),
    ...(missingAttribution ? ["Select a primary acquisition attribution source."] : []),
  ];

  const activeTriggerCount = [autoWelcome, autoKyc, autoMarginAlerts].filter(Boolean).length;
  const computedScore = validationErrors.length > 0 ? 0 : 72 + (autoKyc ? 8 : 0) + (tags.length >= 3 ? 8 : 4);

  const handleExportCsv = () => {
    exportToCsv(
      roster,
      [
        { key: "id", header: "ID" },
        { key: "firstName", header: "First Name" },
        { key: "lastName", header: "Last Name" },
        { key: "email", header: "Email" },
        { key: "company", header: "Company" },
        { key: "stage", header: "Stage" },
        { key: "allocationTier", header: "Allocation Tier" },
        { key: "leadScore", header: "Lead Score" },
      ],
      "crm-institutional-contacts.csv",
    );
  };

  const handleDnsRecheck = () => {
    setDnsOverride(true);
    toast({
      title: "Domain DNS verified",
      description: `MX & SPF records resolved for ${domainPart || "corporate domain"}.`,
    });
  };

  const handleAddTagSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newTag.trim().toLowerCase().replace(/\s+/g, "-");
    if (cleaned && !tags.includes(cleaned)) {
      setTags((prev) => [...prev, cleaned]);
    }
    setNewTag("");
    setAddingTag(false);
  };

  const handleSaveDraft = () => {
    try {
      window.localStorage.setItem(
        "pfaas:crmContactDraft",
        JSON.stringify({
          firstName,
          lastName,
          email,
          company,
          stage,
          allocationTier,
          tradingDesk,
          riskTier,
          tags,
        }),
      );
    } catch {
      /* ignore */
    }
    recordAudit({
      action: "Saved CRM contact draft",
      entity: "crm-contact",
      entityId: "CR-8092",
      summary: `Saved draft dossier for ${firstName} ${lastName} (${email})`,
    });
    toast({ title: "Contact draft saved", description: `${firstName} ${lastName} draft persisted locally.` });
  };

  const buildNewContact = (): SavedContact => ({
    id: `CR-${8092 + roster.length}`,
    firstName: firstName.trim(),
    lastName: lastName.trim(),
    email: email.trim(),
    company: company.trim() || "Independent Trader",
    stage,
    allocationTier,
    desk: tradingDesk,
    riskTier,
    leadScore: computedScore,
  });

  const handleSubmit = (mode: "open" | "another") => {
    if (validationErrors.length > 0) {
      setStep(1);
      toast({
        title: `${validationErrors.length} validation issue(s) remain`,
        description: validationErrors[0],
      });
      return;
    }
    const created = buildNewContact();
    setRoster((prev) => [created, ...prev]);
    recordAudit({
      action: "Provisioned CRM trader contact",
      entity: "crm-contact",
      entityId: created.id,
      summary: `Created dossier for ${created.firstName} ${created.lastName} (${created.allocationTier})`,
    });
    if (mode === "another") {
      toast({ title: "Contact saved", description: `${created.firstName} ${created.lastName} added. Ready for next contact.` });
      setFirstName("");
      setLastName("");
      setEmail("");
      setPhone("");
      setCompany("");
      setDnsOverride(false);
      setStep(1);
      return;
    }
    toast({ title: "Contact & Dossier Provisioned", description: `${created.firstName} ${created.lastName} (${created.id}) created.` });
    navigate("crm-contacts");
  };

  return (
    <>
      <div className="flex flex-col w-full relative min-h-[calc(100vh-4rem)] overflow-hidden font-body text-on-surface">
        <div className={`w-full p-8 transition-all ${drawerOpen ? "select-none opacity-75" : ""}`}>
          <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-widest mb-1.5">
                <button type="button" onClick={() => navigate("crm")} className="hover:text-primary uppercase cursor-pointer">
                  Marketing &amp; Growth
                </button>
                <span className="text-muted-foreground/60">/</span>
                <button type="button" onClick={() => navigate("crm-contacts")} className="text-primary font-bold uppercase hover:underline cursor-pointer">
                  Trader Directory &amp; CRM
                </button>
              </div>
              <h1 className="text-3xl font-headline font-bold text-on-surface tracking-tight">Institutional Contacts Blotter</h1>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-4 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-variant text-xs font-bold text-on-surface shadow-sm flex items-center gap-2 cursor-pointer"
              >
                <PortalIcon name="file_download" className="text-[18px]" />
                Export CSV
              </button>
              <button
                type="button"
                className="px-4 py-2.5 rounded-xl bg-primary text-xs font-bold text-primary-foreground shadow-sm flex items-center gap-2 cursor-pointer"
                onClick={() => {
                  setStep(1);
                  setDrawerOpen(true);
                }}
              >
                <PortalIcon name="add" className="text-[18px]" />
                New Contact
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-8">
            <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Active Scalper Accounts</span>
                <span className="w-7 h-7 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                  <PortalIcon name="groups" className="text-[16px]" />
                </span>
              </div>
              <div className="text-2xl font-headline font-bold text-on-surface mb-1">{1480 + roster.length}</div>
              <div className="flex items-center gap-1.5 text-xs text-primary font-bold">
                <PortalIcon name="trending_up" className="text-[14px]" />
                <span>+8.4% from last epoch</span>
              </div>
            </div>
            <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Pipeline TVL Value</span>
                <span className="w-7 h-7 rounded-lg bg-surface-container flex items-center justify-center text-tertiary">
                  <PortalIcon name="account_balance" className="text-[16px]" />
                </span>
              </div>
              <div className="text-2xl font-headline font-bold text-on-surface mb-1">$4,820,400</div>
              <div className="flex items-center gap-1.5 text-xs text-primary font-bold">
                <PortalIcon name="trending_up" className="text-[14px]" />
                <span>+$340k tier commitments</span>
              </div>
            </div>
            <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Affiliate Attribution</span>
                <span className="w-7 h-7 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                  <PortalIcon name="share" className="text-[16px]" />
                </span>
              </div>
              <div className="text-2xl font-headline font-bold text-on-surface mb-1">64.2%</div>
              <div className="text-xs text-muted-foreground font-medium">952 traders via broker hubs</div>
            </div>
            <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Algorithmic Warmth Index</span>
                <span className="w-7 h-7 rounded-lg bg-surface-container flex items-center justify-center text-tertiary">
                  <PortalIcon name="bolt" className="text-[16px]" />
                </span>
              </div>
              <div className="text-2xl font-headline font-bold text-on-surface mb-1">79.4</div>
              <div className="text-xs text-muted-foreground font-medium">Top decile qualified volume</div>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-xl shadow-sm p-6">
            <div className="flex items-center justify-between pb-4">
              <span className="text-sm font-headline font-bold text-on-surface">
                Institutional Directory Roster ({roster.length} Session Records)
              </span>
              <button
                type="button"
                onClick={() => navigate("crm-contacts")}
                className="text-xs font-bold text-primary hover:underline cursor-pointer"
              >
                Open Full Contacts Directory →
              </button>
            </div>
            <div className="space-y-3">
              {roster.map((contact) => (
                <div key={contact.id} className="p-3.5 rounded-xl bg-surface-container-low flex flex-wrap items-center justify-between gap-4 text-xs">
                  <div>
                    <div className="font-bold text-on-surface">
                      {contact.firstName} {contact.lastName} <span className="font-mono text-primary ms-1">{contact.id}</span>
                    </div>
                    <div className="text-muted-foreground">{contact.email} · {contact.company}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="px-2.5 py-1 rounded-lg bg-surface-container font-semibold text-on-surface">{contact.allocationTier}</span>
                    <span className="px-2.5 py-1 rounded-full bg-primary/10 text-primary font-mono font-bold">Score {contact.leadScore}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {drawerOpen && (
          <>
            <div
              className="fixed inset-0 top-16 start-0 md:start-72 bg-inverse-surface/40 backdrop-blur-[3px] z-40"
              id="backdrop-overlay"
              onClick={() => setDrawerOpen(false)}
            ></div>
            <aside
              className="fixed top-16 end-0 bottom-0 w-full max-w-2xl bg-surface shadow-2xl z-50 flex flex-col overflow-hidden"
              id="contact-slideover"
            >
              <div className="p-6 bg-surface-container-low shrink-0 relative">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-primary-fixed flex items-center justify-center text-primary-foreground-fixed shadow-sm shrink-0">
                      <PortalIcon name="person_add" className="text-[26px]" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <h2 className="text-xl font-headline font-bold text-on-surface tracking-tight">
                          {step === 1
                            ? "Add Contact Flow — Step 1: Identity & Contact Info"
                            : "Add Contact Flow — Step 2: Stage, Allocation & Owner"}
                        </h2>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-primary text-primary-foreground uppercase tracking-wider">
                          CR-8092
                        </span>
                        {validationErrors.length > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-error text-destructive-foreground uppercase tracking-wider">
                            {validationErrors.length} VALIDATION ISSUE{validationErrors.length > 1 ? "S" : ""}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed max-w-md">
                        Add a contact to this trader tenant directory. Real-time lead scoring and attribution will be computed automatically.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    className="w-8 h-8 rounded-xl bg-surface-container hover:bg-surface-container-highest text-muted-foreground hover:text-on-surface flex items-center justify-center transition-colors cursor-pointer"
                    id="close-drawer-btn"
                  >
                    <PortalIcon name="close" className="text-[20px]" />
                  </button>
                </div>
                <div className="mt-4 pt-3 flex items-center justify-between text-[11px] font-mono text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-primary"></span>
                    <span className="font-bold text-on-surface">Tenant: LDN-ALPHA-SCALPER-01</span>
                    <span className="text-muted-foreground/60">•</span>
                    <span>ClickHouse v3.2 Ledger</span>
                  </div>
                  <span className="bg-surface-container px-2 py-0.5 rounded text-[10px] text-on-surface-variant font-medium">Session: 0x9f4a...e12</span>
                </div>
              </div>

              <div className="bg-surface-container-lowest px-6 pt-3 shrink-0 flex items-center justify-between">
                <div className="flex items-center gap-8">
                  <button
                    type="button"
                    id="tab-btn-1"
                    onClick={() => setStep(1)}
                    className={`pb-3 text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
                      step === 1 ? "text-primary border-b-2 border-primary" : "text-primary"
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-primary text-primary-foreground text-[11px] flex items-center justify-center font-mono font-bold">
                      {step === 2 && validationErrors.length === 0 ? <PortalIcon name="check" className="text-[14px]" /> : "1"}
                    </span>
                    <span className={step === 2 && validationErrors.length === 0 ? "line-through opacity-80" : ""}>
                      Identity &amp; Contact Info
                    </span>
                    {step === 2 && validationErrors.length === 0 && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-primary-fixed text-primary-foreground-fixed-variant uppercase font-bold">Done</span>
                    )}
                  </button>
                  <button
                    type="button"
                    id="tab-btn-2"
                    onClick={() => setStep(2)}
                    className={`pb-3 text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
                      step === 2 ? "text-primary border-b-2 border-primary" : "text-muted-foreground hover:text-on-surface"
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full text-[10px] flex items-center justify-center font-mono font-bold ${
                        step === 2 ? "bg-primary text-primary-foreground" : "bg-surface-container-highest text-muted-foreground"
                      }`}
                    >
                      2
                    </span>
                    <span className="font-bold">Stage, Allocation &amp; Owner</span>
                    {step === 2 && (
                      <span className="px-1.5 py-0.5 rounded-full text-[9px] font-mono bg-primary text-primary-foreground uppercase font-bold">Active</span>
                    )}
                  </button>
                </div>
                <span className="text-[11px] font-mono font-medium text-muted-foreground">Step {step} of 2</span>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-surface">
                {step === 1 ? (
                  <div className="space-y-6" id="step-1-container">
                    {validationErrors.length > 0 && (
                      <div className="p-4 rounded-xl bg-error-container/40 border border-error/30 text-on-surface flex items-start gap-3 shadow-sm">
                        <PortalIcon name="error" className="text-error text-[24px] shrink-0 mt-0.5" />
                        <div className="flex-1">
                          <h3 className="text-xs font-bold text-error tracking-wide uppercase">
                            {validationErrors.length} Validation Error{validationErrors.length > 1 ? "s" : ""} — Contact Creation Blocked
                          </h3>
                          <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                            {validationErrors[0]} Resolve highlighted issues or override with manual KYC review.
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                          <PortalIcon name="badge" className="text-[16px] text-primary" />
                          Trader Identity
                        </span>
                        <span className="text-[11px] font-mono text-muted-foreground">* Required fields</span>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-on-surface mb-1.5">First Name *</label>
                          <input
                            className={`w-full h-10 px-3.5 rounded-xl text-xs text-on-surface focus:outline-none focus:ring-2 font-medium transition-all ${
                              missingFirstName
                                ? "bg-error-container/30 border border-error focus:ring-error/40"
                                : "bg-surface-container-low focus:ring-primary/40"
                            }`}
                            placeholder="e.g. Liam"
                            type="text"
                            value={firstName}
                            onChange={(e) => setFirstName(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-on-surface mb-1.5">Last Name *</label>
                          <input
                            className={`w-full h-10 px-3.5 rounded-xl text-xs text-on-surface focus:outline-none focus:ring-2 font-medium transition-all ${
                              missingLastName
                                ? "bg-error-container/30 border border-error focus:ring-error/40"
                                : "bg-surface-container-low focus:ring-primary/40"
                            }`}
                            placeholder="e.g. Dubois"
                            type="text"
                            value={lastName}
                            onChange={(e) => setLastName(e.target.value)}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-on-surface mb-1.5">Corporate / Trader Email *</label>
                        <div className="relative">
                          <input
                            className={`w-full h-10 pl-3.5 pr-10 rounded-xl text-xs text-on-surface font-mono font-medium focus:outline-none focus:ring-2 transition-all ${
                              invalidEmailFormat || disposableDomain
                                ? "bg-error-container/30 border border-error focus:ring-error/40"
                                : "bg-surface-container-low focus:ring-primary/40"
                            }`}
                            type="email"
                            value={email}
                            onChange={(e) => {
                              setEmail(e.target.value);
                              setDnsOverride(false);
                            }}
                          />
                          <PortalIcon
                            name={invalidEmailFormat || disposableDomain ? "error" : "check_circle"}
                            className={`absolute right-3 top-1/2 -translate-y-1/2 text-[18px] ${
                              invalidEmailFormat || disposableDomain ? "text-error" : "text-primary"
                            }`}
                            fill
                          />
                        </div>
                        {disposableDomain ? (
                          <div className="mt-2 p-3 rounded-lg bg-error-container/40 border border-error/30 space-y-2">
                            <p className="text-[11px] text-error font-medium">
                              Domain verification failed for <code>{domainPart}</code>.
                            </p>
                            <div className="flex items-center gap-3 pt-1 text-[11px] border-t border-error/20 font-semibold">
                              <button type="button" onClick={handleDnsRecheck} className="text-error hover:underline flex items-center gap-1 cursor-pointer">
                                <PortalIcon name="refresh" className="text-[13px]" />
                                <span>Check domain DNS again</span>
                              </button>
                              <span className="text-muted-foreground/60">•</span>
                              <button
                                type="button"
                                onClick={() => navigate("kyc-reviews")}
                                className="text-tertiary hover:underline flex items-center gap-1 cursor-pointer"
                              >
                                <PortalIcon name="shield_person" className="text-[13px]" />
                                <span>Override with KYC Manual Review</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 mt-1 text-[11px] text-primary font-semibold">
                            <PortalIcon name="verified" className="text-[13px]" />
                            <span>Validated institutional domain (MX record &amp; DNS resolved)</span>
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-on-surface mb-1.5">Direct Phone / Signal (Optional)</label>
                          <input
                            className="w-full h-10 px-3.5 rounded-xl bg-surface-container-low text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 font-medium transition-all"
                            placeholder="+1..."
                            type="text"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-on-surface mb-1.5">Company / Fund Desk (Optional)</label>
                          <input
                            className="w-full h-10 px-3.5 rounded-xl bg-surface-container-low text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 font-medium transition-all"
                            placeholder="Desk Name"
                            type="text"
                            value={company}
                            onChange={(e) => setCompany(e.target.value)}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                          <PortalIcon name="hub" className="text-[16px] text-primary" />
                          Channel &amp; Campaign Attribution
                        </span>
                        <span className="text-[11px] font-mono text-tertiary">Rule: First-Touch Direct</span>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-on-surface mb-1.5">Acquisition Source *</label>
                        <div className="relative">
                          <select
                            className="w-full h-10 ps-3.5 pe-10 rounded-xl bg-surface-container-low text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold appearance-none transition-all"
                            value={acquisitionSource}
                            onChange={(e) => setAcquisitionSource(e.target.value)}
                          >
                            <option value="">Select an attribution channel...</option>
                            <option>Affiliate (Alpha Capital Referral Hub)</option>
                            <option>Organic Search / High Frequency Blog</option>
                            <option>Institutional Referral Desk</option>
                            <option>Outbound Sales &amp; VIP Desk</option>
                            <option>Inbound Lead Capture / Webinar</option>
                            <option>Geneva Forex Summit 2025 Event</option>
                          </select>
                          <PortalIcon name="arrow_drop_down" className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none text-[18px]" />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3 pt-1">
                        <div className="p-3 rounded-lg bg-surface-container flex items-center justify-between">
                          <span className="text-[11px] text-muted-foreground">Partner ID</span>
                          <span className="text-xs font-mono font-bold text-on-surface">AFF-ZUR-8902</span>
                        </div>
                        <div className="p-3 rounded-lg bg-surface-container flex items-center justify-between">
                          <span className="text-[11px] text-muted-foreground">Commission Rev-Share</span>
                          <span className="text-xs font-mono font-bold text-primary">12.5% Spread</span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-2">
                      <button
                        type="button"
                        disabled={validationErrors.length > 0}
                        onClick={() => setStep(2)}
                        className="w-full py-3 rounded-xl bg-surface-container-high hover:bg-surface-container-highest disabled:opacity-50 disabled:cursor-not-allowed text-on-surface font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
                      >
                        <span>Continue to Stage, Allocation &amp; Owner</span>
                        <PortalIcon name="arrow_forward" className="text-[16px]" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-6" id="step-2-container">
                    <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                          <PortalIcon name="account_tree" className="text-[16px] text-primary" />
                          Pipeline Stage &amp; Allocation
                        </span>
                        <span className="text-[11px] font-mono text-muted-foreground">Phase 2 Configuration</span>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-on-surface mb-1.5">Pipeline Stage *</label>
                          <div className="relative">
                            <select
                              className="w-full h-10 ps-3.5 pe-10 rounded-xl bg-surface-container-low text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold appearance-none transition-all"
                              value={stage}
                              onChange={(e) => setStage(e.target.value)}
                            >
                              <option>Lead Inbound</option>
                              <option>Evaluation Qualified (Stage 2)</option>
                              <option>KYC Verification</option>
                              <option>Active Trader</option>
                              <option>VIP Institutional</option>
                            </select>
                            <PortalIcon name="arrow_drop_down" className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none text-[18px]" />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-on-surface mb-1.5">Estimated Evaluation Allocation Tier *</label>
                          <div className="relative">
                            <select
                              className="w-full h-10 ps-3.5 pe-10 rounded-xl bg-surface-container-low text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold appearance-none transition-all"
                              value={allocationTier}
                              onChange={(e) => setAllocationTier(e.target.value)}
                            >
                              <option>$25,000 Challenge</option>
                              <option>$50,000 Challenge</option>
                              <option>$100,000 Challenge (Scalper Surge)</option>
                              <option>$200,000 Challenge</option>
                              <option>Custom Sovereign Pool</option>
                            </select>
                            <PortalIcon name="arrow_drop_down" className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none text-[18px]" />
                          </div>
                        </div>
                      </div>
                      <div className="p-3.5 rounded-xl bg-primary-fixed/30 border border-primary/20 flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <PortalIcon name="verified" className="text-primary text-[20px]" />
                          <div>
                            <div className="text-xs font-bold text-on-surface flex items-center gap-2">
                              Initial Lead Score: <span className="font-mono font-bold text-primary">{computedScore} / 100</span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-primary text-primary-foreground uppercase">High Intent</span>
                            </div>
                            <p className="text-[11px] text-on-surface-variant">High Intent scalper based on domain verification &amp; {company}</p>
                          </div>
                        </div>
                        <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground bg-surface-container px-2 py-1 rounded">Auto-computed</span>
                      </div>
                    </div>

                    <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                          <PortalIcon name="meeting_room" className="text-[16px] text-primary" />
                          Trading Profile &amp; Desk Routing
                        </span>
                        <span className="text-[11px] font-mono text-tertiary">Live Routing Enabled</span>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-on-surface mb-1.5">Trading Desk Assignment *</label>
                          <div className="relative">
                            <select
                              className="w-full h-10 ps-3.5 pe-10 rounded-xl bg-surface-container-low text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold appearance-none transition-all"
                              value={tradingDesk}
                              onChange={(e) => setTradingDesk(e.target.value)}
                            >
                              <option>LDN FX Primary</option>
                              <option>Zurich Equities &amp; FX Desk (Desk-04)</option>
                              <option>Tokyo Arbitrage</option>
                              <option>US Prop Desk</option>
                            </select>
                            <PortalIcon name="arrow_drop_down" className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none text-[18px]" />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-on-surface mb-1.5">Risk Tier Category *</label>
                          <div className="relative">
                            <select
                              className="w-full h-10 ps-3.5 pe-10 rounded-xl bg-surface-container-low text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold appearance-none transition-all"
                              value={riskTier}
                              onChange={(e) => setRiskTier(e.target.value)}
                            >
                              <option>Standard Scalper (Max 5% Daily Drawdown)</option>
                              <option>High Frequency HFT (Max 3% Daily Drawdown)</option>
                              <option>Swing Allocator (Max 8% Trailing Drawdown)</option>
                              <option>Institutional Sovereign Arbitrage</option>
                            </select>
                            <PortalIcon name="arrow_drop_down" className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none text-[18px]" />
                          </div>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-on-surface mb-1.5">Assigned Account Executive / Owner *</label>
                        <div className="relative">
                          <select
                            className="w-full h-10 ps-3.5 pe-10 rounded-xl bg-surface-container-low text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold appearance-none transition-all"
                            value={owner}
                            onChange={(e) => setOwner(e.target.value)}
                          >
                            <option>Marcus Vance (CRO / Ops Principal)</option>
                            <option>Elena Rostova (Senior Risk Manager)</option>
                            <option>Julian Kesting (Scalper Desk Lead)</option>
                          </select>
                          <PortalIcon name="arrow_drop_down" className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none text-[18px]" />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-on-surface mb-1.5">Target Allocation / Pipeline Value</label>
                          <div className="relative">
                            <span className="absolute start-3.5 top-1/2 -translate-y-1/2 text-muted-foreground font-mono text-xs font-bold">$</span>
                            <input
                              className="w-full h-10 ps-8 pe-12 rounded-xl bg-surface-container-low text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-2 focus:ring-primary/40"
                              type="text"
                              value={pipelineValue}
                              onChange={(e) => setPipelineValue(e.target.value)}
                            />
                            <span className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground font-mono text-[10px]">USD</span>
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-on-surface mb-1.5">Expected Onboarding Date</label>
                          <input
                            className="w-full h-10 px-3.5 rounded-xl bg-surface-container-low text-xs text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
                            type="date"
                            value={onboardingDate}
                            onChange={(e) => setOnboardingDate(e.target.value)}
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-on-surface mb-2">Trader Operational Tags</label>
                        <div className="flex flex-wrap gap-2 items-center p-3 rounded-xl bg-surface-container-low">
                          {tags.map((tag) => (
                            <span
                              key={tag}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-container-highest text-on-surface text-xs font-mono font-semibold"
                            >
                              {tag}
                              <button
                                className="text-muted-foreground hover:text-error cursor-pointer"
                                type="button"
                                aria-label={`Remove tag ${tag}`}
                                onClick={() => setTags((prev) => prev.filter((item) => item !== tag))}
                              >
                                <PortalIcon name="close" className="text-[14px]" />
                              </button>
                            </span>
                          ))}
                          {addingTag ? (
                            <form onSubmit={handleAddTagSubmit} className="inline-flex items-center gap-1">
                              <input
                                type="text"
                                value={newTag}
                                onChange={(e) => setNewTag(e.target.value)}
                                placeholder="tag-slug"
                                autoFocus
                                className="w-28 px-2 py-1 rounded-lg bg-surface-container-lowest border border-border text-xs font-mono focus:outline-none"
                              />
                              <button type="submit" className="px-2 py-1 rounded-lg bg-primary text-primary-foreground text-xs font-bold cursor-pointer">
                                Add
                              </button>
                            </form>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setAddingTag(true)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container text-muted-foreground hover:text-on-surface text-xs font-semibold cursor-pointer"
                            >
                              <PortalIcon name="add" className="text-[14px]" />
                              <span>Add tag</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                          <PortalIcon name="tune" className="text-[16px] text-primary" />
                          Compliance &amp; Onboarding Automations
                        </span>
                        <span className="text-[11px] font-mono text-primary font-bold">{activeTriggerCount} Triggers Active</span>
                      </div>
                      <div className="space-y-3">
                        {[
                          {
                            title: "Auto-dispatch Welcome & Trader Portal Access",
                            desc: "Generates instant single sign-on link and cTrader credentials via email",
                            checked: autoWelcome,
                            onToggle: () => setAutoWelcome((v) => !v),
                          },
                          {
                            title: "Queue Automated KYC Document Request (Sumsub Level-3)",
                            desc: "Requires institutional PEP check, Proof of Address & passport verification",
                            checked: autoKyc,
                            onToggle: () => setAutoKyc((v) => !v),
                          },
                          {
                            title: "Enable Immediate Margin Breach SMS/Telegram Alerts",
                            desc: "Broadcasts automated push events when 80% daily loss buffer is reached",
                            checked: autoMarginAlerts,
                            onToggle: () => setAutoMarginAlerts((v) => !v),
                          },
                        ].map((row) => (
                          <div key={row.title} className="p-3 rounded-xl bg-surface-container-low flex items-center justify-between gap-4">
                            <div>
                              <div className="text-xs font-bold text-on-surface">{row.title}</div>
                              <div className="text-[11px] text-muted-foreground">{row.desc}</div>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={row.checked}
                              onClick={row.onToggle}
                              className={`w-10 h-6 rounded-full relative flex items-center p-1 cursor-pointer shrink-0 transition-colors ${
                                row.checked ? "bg-primary" : "bg-surface-variant"
                              }`}
                            >
                              <div
                                className={`w-4 h-4 bg-surface-container-lowest rounded-full shadow-sm transition-transform ${
                                  row.checked ? "translate-x-4" : "translate-x-0"
                                }`}
                              ></div>
                            </button>
                          </div>
                        ))}
                      </div>
                      <div className="space-y-1.5 pt-2">
                        <div className="flex items-center justify-between">
                          <label className="block text-xs font-bold text-on-surface">Internal Operator Notes</label>
                          <span className="text-[10px] text-muted-foreground font-mono">Dossier Note</span>
                        </div>
                        <textarea
                          className="w-full p-3.5 rounded-xl bg-surface-container-low text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 font-medium transition-all"
                          rows={3}
                          value={operatorNotes}
                          onChange={(e) => setOperatorNotes(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="p-6 bg-surface-container-lowest shrink-0 shadow-[0_-4px_20px_rgba(46,50,48,0.04)]">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {step === 2 ? (
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="px-4 py-2.5 rounded-xl text-xs font-bold text-on-surface bg-surface-container hover:bg-surface-container-high transition-all flex items-center gap-1.5 cursor-pointer"
                      id="back-step-btn"
                    >
                      <PortalIcon name="arrow_back" className="text-[16px]" />
                      <span>Back to Identity</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setDrawerOpen(false)}
                      className="px-4 py-2.5 rounded-xl text-xs font-bold text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-all cursor-pointer"
                      id="cancel-drawer-btn"
                    >
                      Cancel
                    </button>
                  )}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleSaveDraft}
                      className="px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-bold text-on-surface transition-all flex items-center gap-2 cursor-pointer"
                      id="save-draft-btn"
                    >
                      <PortalIcon name="bookmark_border" className="text-[16px]" />
                      <span>Save Draft</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSubmit("another")}
                      className="px-4 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-variant text-xs font-bold text-on-surface transition-all flex items-center gap-2 cursor-pointer"
                      id="save-another-btn"
                    >
                      <PortalIcon name="add_circle" className="text-[16px]" />
                      <span>Save &amp; Add Another</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSubmit("open")}
                      className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-primary-foreground font-bold text-xs shadow-sm transition-all flex items-center gap-2 cursor-pointer"
                      id="create-contact-btn"
                    >
                      <span>Create Contact &amp; Provision Dossier</span>
                      <PortalIcon name="arrow_forward" className="text-[16px]" />
                    </button>
                  </div>
                </div>
                <div className="mt-3 pt-3 flex items-center justify-between text-[10px] text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <PortalIcon name="gavel" className="text-[12px] text-primary" />
                    <span>SEC Rule 17a-4 / FINRA WORM storage ledger enforced</span>
                  </span>
                  <span className="font-mono">GDPR Compliant Audit Trail: ENABLED</span>
                </div>
              </div>
            </aside>
          </>
        )}
      </div>
    </>
  );
}
