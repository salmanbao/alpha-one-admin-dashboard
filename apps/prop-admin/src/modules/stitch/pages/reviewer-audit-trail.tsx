"use client";

/**
 * Reviewer Audit Trail — Stitch conversion (view-id: `reviewer-audit-trail`)
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

interface ReviewerEntry {
  id: string;
  reviewer: string;
  role: string;
  timestamp: string;
  headline: string;
  detail: string;
  path: string;
  txId: string;
  amount: string;
  account: string;
  status: "RECONCILED" | "PENDING REVIEW" | "VERIFIED";
  highlighted?: boolean;
}

const INITIAL_ENTRIES: ReviewerEntry[] = [
  {
    id: "rev-1",
    reviewer: "Marcus Vance",
    role: "Reviewer · CRO Desk A",
    timestamp: "2025-05-18 14:35 UTC",
    headline: "Inspected transaction TX-94182",
    detail:
      "Verified reconciliation against JPMC bank statement LN-2184. Dual-entry balance confirmed at $540.00 with zero variance. WORM seal integrity validated.",
    path: "accounting",
    txId: "TX-94182",
    amount: "$540.00 USD",
    account: "GL #4100",
    status: "RECONCILED",
    highlighted: true,
  },
  {
    id: "rev-2",
    reviewer: "Elena Althaus",
    role: "Self-Service Audit Review",
    timestamp: "2025-05-18 14:32 UTC",
    headline: "Requested transaction detail TX-94181",
    detail: "Reviewed pending withdrawal transaction details including amount, status, and account attribution.",
    path: "portfolio-and-risk",
    txId: "TX-94181",
    amount: "$2,840.00 USD",
    account: "GL #4120",
    status: "PENDING REVIEW",
  },
  {
    id: "rev-3",
    reviewer: "Morgan Vance",
    role: "Auditor · Compliance Desk B",
    timestamp: "2025-05-18 13:45 UTC",
    headline: "Reviewed KYC documentation batch #KYC-2025-05-18",
    detail: "Completed audit review of 12 KYC documents. All files verified against regulation standards. Batch approved for processing.",
    path: "compliance-and-kyc",
    txId: "KYC-2025-05-18",
    amount: "12 Records",
    account: "KYC Vault #02",
    status: "VERIFIED",
  },
];

const INITIAL_CHECKLIST = [
  {
    id: "amt",
    title: "Verify transaction amount matches ledger entry",
    desc: "Confirmed: debit / credit balanced",
    checked: true,
  },
  {
    id: "bank",
    title: "Confirm bank statement line pairing",
    desc: "JPMC-20250518-LN-2184 matched",
    checked: true,
  },
  {
    id: "worm",
    title: "Validate WORM seal cryptographic hash",
    desc: "Hash verified: 0x8a9fc271be940176d54cf882199b0c034fead924",
    checked: true,
  },
  {
    id: "dual",
    title: "Check dual-entry accounting balance",
    desc: "Variance: $0.00 — perfectly balanced",
    checked: true,
  },
];

const AVAILABLE_PROOFS = [
  {
    id: "proof-1",
    title: "Transaction TX-94182 Reconciliation Proof",
    hash: "0x8a9fc271be940176d54cf882199b0c034fead924 · SEC 17a-4 WORM",
    time: "14:35 UTC",
  },
  {
    id: "proof-2",
    title: "Security Event evt_sec_20250518_412",
    hash: "0x4b7e2d1c5a9f8e2d6c1b3a7e5f9c2d4b8a1e6f3c7d2b5a9e1f4c8d2b6a3e7",
    time: "14:32 UTC",
  },
  {
    id: "proof-3",
    title: "Order Capture evt_ord_20250518_41m8",
    hash: "0x9c2e1f5a7b3d8e2c6f1a4b9e5d3c7b2a8f6e1d4c9b5a7e2f8c1d4b6a3e9f2",
    time: "14:11 UTC",
  },
];

export function ReviewerAuditTrailStitchPage() {
  const { navigate } = usePlatform();
  const [entries, setEntries] = React.useState<ReviewerEntry[]>(INITIAL_ENTRIES);
  const [selectedPath, setSelectedPath] = React.useState("All");
  const [statusFilter, setStatusFilter] = React.useState<"ALL" | "RECONCILED" | "PENDING REVIEW" | "VERIFIED">("ALL");
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [inspectedEntry, setInspectedEntry] = React.useState<ReviewerEntry | null>(null);
  const [checklist, setChecklist] = React.useState(INITIAL_CHECKLIST);
  const [exportModalOpen, setExportModalOpen] = React.useState(false);
  const [selectedProofIds, setSelectedProofIds] = React.useState<string[]>(AVAILABLE_PROOFS.map((p) => p.id));
  const [exportFormat, setExportFormat] = React.useState<"json" | "pdf" | "worm">("json");

  useEscapeKey(inspectedEntry !== null, () => setInspectedEntry(null));
  useEscapeKey(exportModalOpen, () => setExportModalOpen(false));

  const filteredEntries = entries.filter((item) => {
    const matchesPath = selectedPath === "All" || item.path === selectedPath;
    const matchesStatus = statusFilter === "ALL" || item.status === statusFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      item.reviewer.toLowerCase().includes(q) ||
      item.headline.toLowerCase().includes(q) ||
      item.txId.toLowerCase().includes(q) ||
      item.detail.toLowerCase().includes(q);
    return matchesPath && matchesStatus && matchesQuery;
  });

  const cycleFilter = () => {
    const order: Array<"ALL" | "RECONCILED" | "PENDING REVIEW" | "VERIFIED"> = [
      "ALL",
      "RECONCILED",
      "PENDING REVIEW",
      "VERIFIED",
    ];
    const next = order[(order.indexOf(statusFilter) + 1) % order.length];
    setStatusFilter(next);
  };

  const handleRefresh = () => {
    setEntries((prev) =>
      prev.map((entry, idx) => (idx === 0 ? { ...entry, timestamp: "Just now · Synced" } : entry)),
    );
    toast({ title: "Audit trail refreshed", description: `${filteredEntries.length} reviewer records synchronized.` });
  };

  const openInspection = (entry: ReviewerEntry) => {
    setChecklist(INITIAL_CHECKLIST);
    setInspectedEntry(entry);
  };

  const handleCompleteReview = () => {
    if (!inspectedEntry) return;
    setEntries((prev) =>
      prev.map((e) => (e.id === inspectedEntry.id ? { ...e, status: "VERIFIED", highlighted: true } : e)),
    );
    recordAudit({
      action: "Completed reviewer inspection",
      entity: "audit-trail",
      entityId: inspectedEntry.txId,
      summary: `Signed off inspection checklist for ${inspectedEntry.txId} (${inspectedEntry.reviewer})`,
    });
    toast({ title: "Review completed", description: `${inspectedEntry.txId} marked VERIFIED in WORM trail.` });
    setInspectedEntry(null);
  };

  const toggleProofSelection = (id: string) => {
    setSelectedProofIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const handleExportProofs = () => {
    const chosen = AVAILABLE_PROOFS.filter((p) => selectedProofIds.includes(p.id));
    if (chosen.length === 0) return;
    const ext = exportFormat === "json" ? "json" : exportFormat === "pdf" ? "txt" : "worm";
    const payload =
      exportFormat === "pdf"
        ? `TERRADESK CERTIFIED AUDIT DOSSIER\nGenerated: ${new Date().toISOString()}\n\n` +
          chosen.map((p) => `- ${p.title}\n  Hash: ${p.hash}\n  Timestamp: ${p.time}`).join("\n\n")
        : JSON.stringify(
            {
              standard: "SEC Rule 17a-4 / WORM",
              format: exportFormat,
              exportedAt: new Date().toISOString(),
              proofCount: chosen.length,
              proofs: chosen,
            },
            null,
            2,
          );
    const blob = new Blob([payload], { type: exportFormat === "pdf" ? "text/plain" : "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `reviewer-cryptographic-proofs.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
    recordAudit({
      action: "Exported cryptographic proofs",
      entity: "compliance-proofs",
      summary: `Exported ${chosen.length} WORM proofs in ${exportFormat.toUpperCase()} format`,
    });
    toast({ title: "Cryptographic proofs exported", description: `${chosen.length} proof(s) saved as .${ext}` });
    setExportModalOpen(false);
  };

  return (
    <>
      <div className="flex flex-col w-full space-y-6 pb-24">
        <div className="flex flex-col w-full space-y-5 pb-6">
          <div className="flex flex-col md:flex-row justify-between gap-5">
            <div className="flex flex-col gap-1">
              <div className="text-xs font-semibold text-muted-foreground">Compliance Review Console</div>
              <div className="text-3xl font-headline font-bold text-on-surface leading-tight">Reviewer Audit Trail</div>
              <div className="text-xs text-muted-foreground font-mono">
                <PortalIcon name="shield" className="inline me-1 text-primary" />
                REVIEWER INSPECTION LOG · COMPLIANCE DASHBOARD
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRefresh}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold transition-colors cursor-pointer"
              >
                <PortalIcon name="refresh" className="text-[15px]" />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => setExportModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground hover:opacity-95 text-xs font-semibold shadow-sm transition-all cursor-pointer"
              >
                <PortalIcon name="download" className="text-[15px]" />
                <span>Export Proofs</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-container-low text-xs font-mono text-muted-foreground">
              <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
              <span className="font-semibold">Path:</span>
              <select
                value={selectedPath}
                onChange={(e) => setSelectedPath(e.target.value)}
                className="bg-transparent text-muted-foreground font-medium outline-none cursor-pointer text-xs"
              >
                <option value="All">All</option>
                <option value="overview">overview</option>
                <option value="acquisition-campaigns">acquisition-campaigns</option>
                <option value="trader-funnels">trader-funnels</option>
                <option value="affiliate-partners">affiliate-partners</option>
                <option value="portfolio-and-risk">portfolio-and-risk</option>
                <option value="compliance-and-kyc">compliance-and-kyc</option>
                <option value="accounting">accounting</option>
                <option value="marketing-dashboard">marketing-dashboard</option>
                <option value="system-telemetry">system-telemetry</option>
              </select>
            </div>
            <button
              type="button"
              onClick={cycleFilter}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container text-muted-foreground text-xs font-semibold hover:bg-surface-container-high transition-colors cursor-pointer"
            >
              <PortalIcon name="filter" className="text-[15px]" />
              <span>Filter: {statusFilter}</span>
            </button>
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container text-muted-foreground text-xs font-semibold hover:bg-surface-container-high transition-colors cursor-pointer"
            >
              <PortalIcon name="search" className="text-[15px]" />
              <span>Search</span>
            </button>
            {searchOpen && (
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by reviewer, TX ID, or summary..."
                className="px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-border text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary w-64"
              />
            )}
          </div>

          <div className="flex items-center gap-2 text-[11px] font-semibold tracking-wider uppercase text-muted-foreground">
            <button
              type="button"
              onClick={() => navigate("overview")}
              className="hover:text-primary transition-colors uppercase cursor-pointer"
            >
              Platform
            </button>
            <span>/</span>
            <button
              type="button"
              onClick={() => navigate("compliance-workspace")}
              className="hover:text-primary transition-colors uppercase cursor-pointer"
            >
              Compliance
            </button>
            <span>/</span>
            <span className="text-on-surface font-bold">Reviewer Audit Trail</span>
          </div>

          {filteredEntries.length > 0 ? (
            <div className="space-y-3">
              {filteredEntries.map((entry) => (
                <div key={entry.id} className="p-5 rounded-2xl bg-surface-container-low shadow-sm flex items-start gap-4">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                      entry.highlighted ? "bg-primary/10" : "bg-surface-container"
                    }`}
                  >
                    <PortalIcon name="person" className={`text-[20px] ${entry.highlighted ? "text-primary" : "text-muted-foreground"}`} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-on-surface">{entry.reviewer}</span>
                      <span className="px-2 py-0.5 rounded-full bg-surface-container text-[10px] font-mono font-semibold text-primary">
                        {entry.status}
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">{entry.role}</div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2 py-0.5 rounded-full bg-surface-container text-muted-foreground font-mono">{entry.timestamp}</span>
                      <span className="text-muted-foreground">·</span>
                      <span className="text-on-surface">{entry.headline}</span>
                    </div>
                    <div className="mt-1 text-xs text-on-surface-variant leading-relaxed">{entry.detail}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openInspection(entry)}
                    title="Inspect Reviewer Record"
                    className="p-1.5 rounded-lg hover:bg-surface-container transition-colors flex-shrink-0 cursor-pointer"
                  >
                    <PortalIcon name="more_vert" className="text-[16px] text-muted-foreground" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="w-16 h-16 rounded-3xl bg-surface-container flex items-center justify-center mb-4">
                <PortalIcon name="history" className="text-[32px] text-muted-foreground" />
              </div>
              <div className="text-lg font-headline font-bold text-on-surface">No Activity</div>
              <div className="text-sm text-muted-foreground mt-1 max-w-sm">
                No reviewer inspection activity matches the active path or search filter.
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedPath("All");
                  setStatusFilter("ALL");
                  setSearchQuery("");
                }}
                className="mt-4 px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          )}
        </div>

        {inspectedEntry && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/40 backdrop-blur-sm"
            id="reviewerInspectionSheet"
            onClick={() => setInspectedEntry(null)}
          >
            <div
              className="relative w-full max-w-3xl bg-surface-bright rounded-2xl shadow-2xl p-6 my-8"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center">
                    <PortalIcon name="search" className="text-[20px] text-muted-foreground" />
                  </div>
                  <div>
                    <div className="font-headline font-bold text-lg text-on-surface">Reviewer Inspection · {inspectedEntry.reviewer}</div>
                    <div className="text-xs font-mono text-muted-foreground">IN-DEPTH RECORDS REVIEW · COMPLIANCE VERIFICATION</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedEntry(null)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-surface-container hover:text-on-surface transition-colors cursor-pointer"
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>

              <div className="space-y-4 mb-4">
                <div>
                  <div className="text-xs font-bold text-muted-foreground mb-1">Inspection Subject</div>
                  <div className="bg-surface-container-lowest rounded-xl p-4">
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <span className="text-muted-foreground">Transaction ID:</span>
                        <span className="ms-2 font-mono text-on-surface font-medium">{inspectedEntry.txId}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Amount:</span>
                        <span className="ms-2 font-mono font-bold text-primary">{inspectedEntry.amount}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Account:</span>
                        <span className="ms-2 font-mono text-on-surface">{inspectedEntry.account}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Status:</span>
                        <span className="ms-2 px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-semibold">
                          {inspectedEntry.status}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-bold text-muted-foreground mb-1">Inspection Checklist</div>
                  <div className="space-y-2">
                    {checklist.map((item) => (
                      <label
                        key={item.id}
                        className="flex items-center gap-3 p-3 rounded-lg bg-surface-container-low cursor-pointer hover:bg-surface-container transition-colors"
                      >
                        <input
                          checked={item.checked}
                          onChange={() =>
                            setChecklist((prev) =>
                              prev.map((c) => (c.id === item.id ? { ...c, checked: !c.checked } : c)),
                            )
                          }
                          className="h-4 w-4 rounded accent-primary"
                          type="checkbox"
                        />
                        <div className="text-xs">
                          <span className="font-medium text-on-surface">{item.title}</span>
                          <div className="text-muted-foreground mt-0.5">{item.desc}</div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setInspectedEntry(null)}
                  className="px-4 py-2 rounded-lg bg-surface-container text-muted-foreground text-xs font-semibold hover:bg-surface-container-high transition-colors cursor-pointer"
                >
                  Close Inspection
                </button>
                <button
                  type="button"
                  onClick={handleCompleteReview}
                  className="px-5 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95 transition-opacity flex items-center gap-2 cursor-pointer"
                >
                  <PortalIcon name="check" className="text-[15px]" />
                  Complete Review
                </button>
              </div>
            </div>
          </div>
        )}

        {exportModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/40 backdrop-blur-sm"
            id="cryptoProofsExportModal"
            onClick={() => setExportModalOpen(false)}
          >
            <div
              className="relative w-full max-w-2xl bg-surface-bright rounded-2xl shadow-2xl p-6 my-8"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                    <PortalIcon name="security" className="text-[20px] text-primary" />
                  </div>
                  <div>
                    <div className="font-headline font-bold text-lg text-on-surface">Export Cryptographic Proofs</div>
                    <div className="text-xs font-mono text-muted-foreground">WORM AUDIT TRAIL · CRYPTO-CERTIFICATE EXPORT</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setExportModalOpen(false)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-surface-container hover:text-on-surface transition-colors cursor-pointer"
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>

              <div className="p-4 rounded-xl bg-surface-container-low mb-4">
                <div className="text-xs font-semibold text-muted-foreground mb-2">Available Proofs for Export</div>
                <div className="space-y-2">
                  {AVAILABLE_PROOFS.map((proof) => (
                    <label
                      key={proof.id}
                      className="flex items-center justify-between p-3 rounded-lg bg-surface-container cursor-pointer hover:bg-surface-container-high transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <input
                          checked={selectedProofIds.includes(proof.id)}
                          onChange={() => toggleProofSelection(proof.id)}
                          className="h-4 w-4 rounded accent-primary"
                          type="checkbox"
                        />
                        <div>
                          <div className="text-sm font-medium text-on-surface">{proof.title}</div>
                          <div className="text-xs text-muted-foreground mt-0.5">Hash: {proof.hash}</div>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono text-muted-foreground">{proof.time}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-surface-container-low mb-4">
                <div className="text-xs font-semibold text-muted-foreground mb-2">Export Format</div>
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      checked={exportFormat === "json"}
                      onChange={() => setExportFormat("json")}
                      name="format"
                      className="h-4 w-4 rounded accent-primary"
                      type="radio"
                    />
                    <span className="text-xs text-on-surface">JSON (Cryptographic Certificate)</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      checked={exportFormat === "pdf"}
                      onChange={() => setExportFormat("pdf")}
                      name="format"
                      className="h-4 w-4 rounded accent-primary"
                      type="radio"
                    />
                    <span className="text-xs text-on-surface">Certified Audit Dossier (.txt)</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      checked={exportFormat === "worm"}
                      onChange={() => setExportFormat("worm")}
                      name="format"
                      className="h-4 w-4 rounded accent-primary"
                      type="radio"
                    />
                    <span className="text-xs text-on-surface">WORM-Sealed Archive (.worm)</span>
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setExportModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-surface-container text-muted-foreground text-xs font-semibold hover:bg-surface-container-high transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={selectedProofIds.length === 0}
                  onClick={handleExportProofs}
                  className="px-5 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:opacity-95 disabled:opacity-40 transition-opacity flex items-center gap-2 cursor-pointer"
                >
                  <PortalIcon name="download" className="text-[15px]" />
                  Export Proofs ({selectedProofIds.length})
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
