"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";

type TxStatus = "Succeeded" | "Refunded (Full)" | "Refunded (Partial)" | "Disputed (RDR)" | "Pending Settlement";

interface CheckoutTx {
  id: string;
  gatewayId: string;
  traderName: string;
  traderEmail: string;
  accountId: string;
  planName: string;
  source: "Embedded Checkout" | "External Webhook" | "Admin Manual";
  provider: "Stripe Direct" | "Checkout.com" | "Coinbase Commerce";
  amountUsd: number;
  feeUsd: number;
  status: TxStatus;
  createdAt: string;
  cardLabel: string;
}

const INITIAL_TXS: CheckoutTx[] = [
  {
    id: "#tx_94182_live",
    gatewayId: "ch_3N82b8209849a1",
    traderName: "Elena Althaus",
    traderEmail: "elena.althaus@capitaltrade.de",
    accountId: "#MT5-882049",
    planName: "$100k Challenge Scalper",
    source: "Embedded Checkout",
    provider: "Stripe Direct",
    amountUsd: 540,
    feeUsd: 15.66,
    status: "Succeeded",
    createdAt: "May 18, 2025 · 14:38 UTC",
    cardLabel: "Visa ending in 4210",
  },
  {
    id: "#tx_94179_live",
    gatewayId: "ch_3N82b7110482c9",
    traderName: "David Zhao",
    traderEmail: "david.zhao@quantdesk.sg",
    accountId: "#MT5-774012",
    planName: "$200k Swing Pro",
    source: "Embedded Checkout",
    provider: "Stripe Direct",
    amountUsd: 980,
    feeUsd: 28.42,
    status: "Succeeded",
    createdAt: "May 18, 2025 · 13:12 UTC",
    cardLabel: "Mastercard ending in 8841",
  },
  {
    id: "#tx_94168_wh",
    gatewayId: "evt_wh_992041_cko",
    traderName: "Henrik Vestergaard",
    traderEmail: "h.vestergaard@nordicfx.dk",
    accountId: "#MT5-904118",
    planName: "$100k 2-Phase Standard",
    source: "External Webhook",
    provider: "Checkout.com",
    amountUsd: 540,
    feeUsd: 14.04,
    status: "Disputed (RDR)",
    createdAt: "May 18, 2025 · 11:04 UTC",
    cardLabel: "Visa Corporate 1902",
  },
  {
    id: "#tx_94152_live",
    gatewayId: "ch_cb_8812049_usdc",
    traderName: "Liam Henderson",
    traderEmail: "liam.h@apexprop.co.uk",
    accountId: "#MT5-901824",
    planName: "$200k Stellar Elite",
    source: "Embedded Checkout",
    provider: "Coinbase Commerce",
    amountUsd: 1080,
    feeUsd: 10.8,
    status: "Succeeded",
    createdAt: "May 17, 2025 · 22:18 UTC",
    cardLabel: "USDC Polygon Settlement",
  },
  {
    id: "#tx_94140_man",
    gatewayId: "ch_3N81a2104882x4",
    traderName: "Marco Rossi",
    traderEmail: "m.rossi@milanotrades.it",
    accountId: "#MT5-880210",
    planName: "$50k 1-Phase Express",
    source: "Admin Manual",
    provider: "Stripe Direct",
    amountUsd: 340,
    feeUsd: 9.86,
    status: "Refunded (Full)",
    createdAt: "May 17, 2025 · 17:45 UTC",
    cardLabel: "Visa Debit 5510",
  },
  {
    id: "#tx_94121_wh",
    gatewayId: "evt_wh_771022_cko",
    traderName: "Sarah Jenkins",
    traderEmail: "s.jenkins@londoncapital.uk",
    accountId: "#MT5-879004",
    planName: "$100k Challenge Scalper",
    source: "External Webhook",
    provider: "Checkout.com",
    amountUsd: 540,
    feeUsd: 14.04,
    status: "Pending Settlement",
    createdAt: "May 17, 2025 · 09:20 UTC",
    cardLabel: "Amex Platinum 3001",
  },
];

function downloadBlob(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function CheckoutTransactionsStitchPage() {
  const [txs, setTxs] = React.useState<CheckoutTx[]>(INITIAL_TXS);
  const [selectedTxId, setSelectedTxId] = React.useState<string>("#tx_94182_live");
  const [drawerTab, setDrawerTab] = React.useState<"detail" | "timeline" | "refund">("detail");
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string>("all");
  const [sourceFilter, setSourceFilter] = React.useState<string>("all");
  const [providerFilter, setProviderFilter] = React.useState<string>("all");
  const [dateRangeLabel, setDateRangeLabel] = React.useState("Last 30 Days");
  const [presetOpen, setPresetOpen] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(25);

  const [so0, setSo0] = React.useState(false);
  const [refundQuantum, setRefundQuantum] = React.useState<"full" | "partial">("full");
  const [partialAmount, setPartialAmount] = React.useState("120.00");
  const [lockMt5, setLockMt5] = React.useState(true);
  const [sendReceipt, setSendReceipt] = React.useState(true);
  const [refundReason, setRefundReason] = React.useState("Trader Requested (14-Day Challenge Policy Window)");
  const [refundNote, setRefundNote] = React.useState(
    "Trader requested full refund within 48h cooling-off period prior to executing any challenge trades. Zero open positions on MT5 Server Alpha-02. Approved by Marcus Vance.",
  );
  const [refundAttested, setRefundAttested] = React.useState(true);

  const [so1, setSo1] = React.useState(false);

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));
  useEscapeKey(presetOpen, () => setPresetOpen(false));

  const filteredTxs = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return txs.filter((tx) => {
      if (statusFilter !== "all" && tx.status !== statusFilter) return false;
      if (sourceFilter !== "all" && tx.source !== sourceFilter) return false;
      if (providerFilter !== "all" && tx.provider !== providerFilter) return false;
      if (!q) return true;
      return `${tx.id} ${tx.gatewayId} ${tx.traderName} ${tx.traderEmail} ${tx.accountId} ${tx.planName}`
        .toLowerCase()
        .includes(q);
    });
  }, [txs, search, statusFilter, sourceFilter, providerFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredTxs.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visibleTxs = filteredTxs.slice((safePage - 1) * pageSize, safePage * pageSize);
  const selectedTx = txs.find((t) => t.id === selectedTxId) ?? txs[0];

  const handleExportCsv = () => {
    exportToCsv(
      filteredTxs,
      [
        { key: "id", header: "Transaction ID", value: (t) => t.id },
        { key: "gatewayId", header: "Gateway Ref", value: (t) => t.gatewayId },
        { key: "traderName", header: "Trader", value: (t) => t.traderName },
        { key: "accountId", header: "Account", value: (t) => t.accountId },
        { key: "provider", header: "Provider", value: (t) => t.provider },
        { key: "amountUsd", header: "Gross USD", value: (t) => t.amountUsd.toFixed(2) },
        { key: "feeUsd", header: "Fee USD", value: (t) => t.feeUsd.toFixed(2) },
        { key: "status", header: "Status", value: (t) => t.status },
      ],
      "checkout-transactions-ledger.csv",
    );
    recordAudit({
      action: "Exported checkout transactions CSV",
      entity: "treasury",
      entityId: "checkout-transactions",
      summary: `Exported ${filteredTxs.length} payment ledger transactions.`,
    });
    toast({ title: "CSV exported", description: `Downloaded ${filteredTxs.length} checkout transactions.` });
  };

  const handleConfirmRefund = () => {
    if (!refundAttested || !refundNote.trim()) {
      toast({
        title: "Attestation & note required",
        description: "Confirm Level-4 Treasury Authorization and provide a ledger justification note.",
        variant: "destructive",
      });
      return;
    }
    const nextStatus: TxStatus = refundQuantum === "full" ? "Refunded (Full)" : "Refunded (Partial)";
    const reversedUsd = refundQuantum === "full" ? selectedTx.amountUsd : Number(partialAmount) || 0;
    setTxs((prev) => prev.map((t) => (t.id === selectedTx.id ? { ...t, status: nextStatus } : t)));
    recordAudit({
      action: `Issued ${refundQuantum} refund on ${selectedTx.id}`,
      entity: "payment",
      entityId: selectedTx.id,
      summary: `$${reversedUsd.toFixed(2)} USD reversed for ${selectedTx.traderName} (${refundReason}).`,
    });
    toast({
      title: `Refund issued (${selectedTx.id})`,
      description: `$${reversedUsd.toFixed(2)} USD reversed via ${selectedTx.provider}.${lockMt5 ? ` Locked ${selectedTx.accountId}.` : ""}`,
    });
    setSo0(false);
  };

  const shaDigest = "8fa7b2c9104e0192a83e74b92104a91f82c400192b4a7c598821a941828812c3";

  return (
    <>
      <div className="flex flex-col w-full pb-12 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>Operations</span>
              <span className="text-muted-foreground/60">/</span>
              <span>Finance &amp; Billing</span>
              <span className="text-muted-foreground/60">/</span>
              <span className="font-semibold text-on-surface">Checkout Transactions</span>
            </div>
            <h1 className="font-headline text-2xl sm:text-3xl font-bold text-on-surface tracking-tight">
              Checkout Transactions
            </h1>
            <p className="text-xs sm:text-sm text-on-surface-variant max-w-2xl">
              Real-time payment reconciliation, gateway audit verification, and challenge credential provisioning
              ledger.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 relative">
            <button
              type="button"
              onClick={() => setSo1(true)}
              className="px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface flex items-center gap-1.5 shadow-sm"
            >
              <PortalIcon name="verified_user" className="text-[16px] text-primary" />
              <span>Reconciliation Summary</span>
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setPresetOpen((v) => !v)}
                className="px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface flex items-center gap-1.5 shadow-sm"
              >
                <PortalIcon name="tune" className="text-[16px]" />
                <span>Filter Presets</span>
              </button>
              {presetOpen && (
                <div className="absolute end-0 mt-2 w-52 rounded-xl bg-surface-container-lowest shadow-xl border border-border/20 py-1.5 z-30 text-xs">
                  {[
                    { label: "All Transactions", status: "all", source: "all" },
                    { label: "Succeeded Only", status: "Succeeded", source: "all" },
                    { label: "Disputed (RDR)", status: "Disputed (RDR)", source: "all" },
                    { label: "External Webhooks", status: "all", source: "External Webhook" },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setStatusFilter(p.status);
                        setSourceFilter(p.source);
                        setPresetOpen(false);
                        setPage(1);
                      }}
                      className="w-full px-3.5 py-2 text-start hover:bg-surface-container font-medium text-on-surface"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold flex items-center gap-1.5 shadow-sm hover:opacity-95"
            >
              <PortalIcon name="download" className="text-[16px]" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-2xl bg-surface-container-lowest shadow-sm space-y-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Gross Volume (30D)</span>
            <div className="font-headline text-2xl font-bold text-on-surface">$284,420.00</div>
            <span className="text-xs font-semibold text-primary">+14.2% vs prior cycle</span>
          </div>
          <div className="p-5 rounded-2xl bg-surface-container-lowest shadow-sm space-y-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Approval Rate</span>
            <div className="font-headline text-2xl font-bold text-on-surface">98.4%</div>
            <span className="text-xs text-muted-foreground">3DS2.2 Frictionless Enabled</span>
          </div>
          <div className="p-5 rounded-2xl bg-surface-container-lowest shadow-sm space-y-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Net Provisioned</span>
            <div className="font-headline text-2xl font-bold text-primary">
              {txs.filter((t) => t.status === "Succeeded").length} / {txs.length} Active
            </div>
            <span className="text-xs text-muted-foreground">Zero-match GL reconciled</span>
          </div>
          <div className="p-5 rounded-2xl bg-surface-container-lowest shadow-sm space-y-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Chargebacks / RDR</span>
            <div className="font-headline text-2xl font-bold text-error">
              {txs.filter((t) => t.status === "Disputed (RDR)").length} Open
            </div>
            <span className="text-xs text-muted-foreground">0.35% dispute ratio (Low)</span>
          </div>
        </div>

        <div className="bg-surface-container-low rounded-2xl p-4 space-y-3 shadow-sm">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-4 relative">
              <PortalIcon name="search" className="absolute start-3 top-1/2 -translate-y-1/2 text-[17px] text-muted-foreground" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="w-full bg-surface-container-lowest rounded-xl ps-9 pe-3 py-2 text-xs text-on-surface"
                placeholder="Search tx ID, gateway ref, trader, MT5..."
                type="text"
              />
            </div>
            <div className="md:col-span-2">
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full bg-surface-container-lowest rounded-xl px-3 py-2 text-xs font-medium text-on-surface"
              >
                <option value="all">Status: All</option>
                <option value="Succeeded">Succeeded</option>
                <option value="Disputed (RDR)">Disputed (RDR)</option>
                <option value="Pending Settlement">Pending Settlement</option>
                <option value="Refunded (Full)">Refunded (Full)</option>
                <option value="Refunded (Partial)">Refunded (Partial)</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <select
                value={sourceFilter}
                onChange={(e) => {
                  setSourceFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full bg-surface-container-lowest rounded-xl px-3 py-2 text-xs font-medium text-on-surface"
              >
                <option value="all">Source: All</option>
                <option value="Embedded Checkout">Embedded Checkout</option>
                <option value="External Webhook">External Webhook</option>
                <option value="Admin Manual">Admin Manual</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <select
                value={providerFilter}
                onChange={(e) => {
                  setProviderFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full bg-surface-container-lowest rounded-xl px-3 py-2 text-xs font-medium text-on-surface"
              >
                <option value="all">Rail: All Rails</option>
                <option value="Stripe Direct">Stripe Direct</option>
                <option value="Checkout.com">Checkout.com</option>
                <option value="Coinbase Commerce">Coinbase Commerce</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <button
                type="button"
                onClick={() =>
                  setDateRangeLabel((d) =>
                    d === "Last 30 Days" ? "Last 7 Days" : d === "Last 7 Days" ? "Today (UTC)" : "Last 30 Days",
                  )
                }
                className="w-full bg-surface-container-lowest rounded-xl px-3 py-2 text-xs font-semibold text-on-surface flex items-center justify-between"
              >
                <span>{dateRangeLabel}</span>
                <PortalIcon name="calendar_today" className="text-[15px] text-muted-foreground" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {statusFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => setStatusFilter("all")}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container-lowest text-on-surface font-semibold"
                >
                  <span>Status: {statusFilter}</span>
                  <PortalIcon name="close" className="text-[13px]" />
                </button>
              )}
              {sourceFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => setSourceFilter("all")}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container-lowest text-on-surface font-semibold"
                >
                  <span>Source: {sourceFilter}</span>
                  <PortalIcon name="close" className="text-[13px]" />
                </button>
              )}
              {providerFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => setProviderFilter("all")}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container-lowest text-on-surface font-semibold"
                >
                  <span>Rail: {providerFilter}</span>
                  <PortalIcon name="close" className="text-[13px]" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setStatusFilter("all");
                setSourceFilter("all");
                setProviderFilter("all");
                setPage(1);
              }}
              className="text-xs font-bold text-primary hover:underline"
            >
              Reset Filters
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-8 bg-surface-container-lowest rounded-2xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="bg-surface-container-low text-muted-foreground uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-3.5 px-4">Transaction</th>
                    <th className="py-3.5 px-4">Trader / Account</th>
                    <th className="py-3.5 px-4">Rail / Source</th>
                    <th className="py-3.5 px-4">Amount</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-end">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-container-low">
                  {visibleTxs.map((tx) => {
                    const active = tx.id === selectedTx.id;
                    return (
                      <tr
                        key={tx.id}
                        onClick={() => setSelectedTxId(tx.id)}
                        className={`cursor-pointer transition-colors ${
                          active ? "bg-primary-fixed/20" : "hover:bg-surface-container-low/60"
                        }`}
                      >
                        <td className="py-3.5 px-4">
                          <div className="font-mono font-bold text-on-surface">{tx.id}</div>
                          <div className="text-[10px] font-mono text-muted-foreground">{tx.gatewayId}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-on-surface">{tx.traderName}</div>
                          <div className="text-[11px] font-mono text-muted-foreground">
                            {tx.accountId} · {tx.planName}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-on-surface">{tx.provider}</div>
                          <div className="text-[10px] text-muted-foreground">{tx.source}</div>
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold text-on-surface">
                          ${tx.amountUsd.toFixed(2)}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              tx.status === "Succeeded"
                                ? "bg-primary-fixed text-primary-foreground-fixed-variant"
                                : tx.status === "Disputed (RDR)"
                                  ? "bg-error-container text-destructive-foreground-container"
                                  : "bg-secondary-container text-on-secondary-container"
                            }`}
                          >
                            {tx.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-end" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTxId(tx.id);
                              setDrawerTab("detail");
                            }}
                            className="px-2.5 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high font-bold text-primary"
                          >
                            {tx.status === "Disputed (RDR)" ? "Resolve →" : "Inspect →"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="p-4 bg-surface-container-low flex items-center justify-between text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <span>
                  Showing {visibleTxs.length} of {filteredTxs.length}
                </span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="bg-surface-container-lowest rounded-lg px-2 py-1 text-on-surface"
                >
                  <option value={10}>10 / page</option>
                  <option value={25}>25 / page</option>
                  <option value={50}>50 / page</option>
                </select>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded-lg bg-surface-container-lowest disabled:opacity-40"
                >
                  Prev
                </button>
                <span className="px-2.5 py-1 rounded-lg bg-primary text-primary-foreground font-bold">{safePage}</span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 rounded-lg bg-surface-container-lowest disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>

          <div className="xl:col-span-4 bg-surface-container-lowest rounded-2xl shadow-sm p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">Active Inspection</span>
                <h2 className="font-headline text-lg font-bold text-on-surface">{selectedTx.id}</h2>
                <p className="text-xs text-muted-foreground">{selectedTx.createdAt}</p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant text-[10px] font-bold">
                {selectedTx.status}
              </span>
            </div>

            <div className="flex items-center gap-1 bg-surface-container p-1 rounded-xl text-xs">
              {[
                { id: "detail" as const, label: "Summary" },
                { id: "timeline" as const, label: "Provisioning" },
                { id: "refund" as const, label: "Ledger & Fees" },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDrawerTab(t.id)}
                  className={`flex-1 py-1.5 rounded-lg font-semibold ${
                    drawerTab === t.id ? "bg-surface-container-lowest text-on-surface shadow-sm" : "text-muted-foreground"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {drawerTab === "detail" && (
              <div className="space-y-2.5 text-xs bg-surface-container-low p-4 rounded-xl">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Trader</span>
                  <span className="font-bold text-on-surface">{selectedTx.traderName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Account</span>
                  <span className="font-mono font-semibold text-primary">{selectedTx.accountId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Instrument / Card</span>
                  <span className="font-medium text-on-surface">{selectedTx.cardLabel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Gross Collected</span>
                  <span className="font-mono font-bold text-on-surface">${selectedTx.amountUsd.toFixed(2)} USD</span>
                </div>
              </div>
            )}

            {drawerTab === "timeline" && (
              <div className="space-y-2 text-xs bg-surface-container-low p-4 rounded-xl">
                <div className="font-semibold text-on-surface">✓ 3D-Secure 2.2 Approved (Radar 02)</div>
                <div className="font-semibold text-on-surface">✓ Ed25519 Webhook Verified (0.8ms)</div>
                <div className="font-semibold text-primary">✓ Provisioned {selectedTx.accountId}</div>
              </div>
            )}

            {drawerTab === "refund" && (
              <div className="space-y-2 text-xs bg-surface-container-low p-4 rounded-xl font-mono">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Challenge Purchase</span>
                  <span>+${selectedTx.amountUsd.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-error">
                  <span>PSP Fee</span>
                  <span>-${selectedTx.feeUsd.toFixed(2)}</span>
                </div>
                <div className="flex justify-between font-bold text-primary pt-1 border-t border-surface-container">
                  <span>Net Cleared</span>
                  <span>+${(selectedTx.amountUsd - selectedTx.feeUsd).toFixed(2)}</span>
                </div>
              </div>
            )}

            <div className="space-y-2 pt-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSo0(true)}
                  className="px-3 py-2.5 rounded-xl bg-error-container text-destructive-foreground-container text-xs font-bold hover:opacity-90 flex items-center justify-center gap-1.5"
                >
                  <PortalIcon name="replay" className="text-[16px]" />
                  <span>Issue Refund</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    toast({
                      title: `${selectedTx.provider} rail record loaded`,
                      description: `Gateway ref ${selectedTx.gatewayId} reconciled in Audit Sheet.`,
                    });
                    setSo1(true);
                  }}
                  className="px-3 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <PortalIcon name="open_in_new" className="text-[15px]" />
                  <span>Gateway Proof</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSo1(true)}
                className="w-full px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center gap-2 shadow-sm"
              >
                <PortalIcon name="verified_user" className="text-[16px]" />
                <span>Verify Audit Proof (WORM)</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {so0 && (
        <div
          className="fixed inset-0 z-50 bg-inverse-surface/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          id="refundModalOverlay"
        >
          <div className="w-full max-w-[640px] my-auto bg-surface-container-lowest rounded-2xl shadow-2xl p-7 relative flex flex-col gap-5 text-on-surface">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-error/10 text-error">
                  Treasury Governance // Settlement Reversal
                </span>
                <h2 className="font-headline font-bold text-2xl text-on-surface mt-1.5">
                  Issue Refund for {selectedTx.id}?
                </h2>
                <p className="text-xs text-on-surface-variant mt-1">
                  Triggers clawback via {selectedTx.provider}, revokes {selectedTx.accountId}, and stamps double-entry
                  reversal.
                </p>
              </div>
              <button
                aria-label="Close dialog"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-surface-container"
                type="button"
                onClick={() => setSo0(false)}
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <label
                className={`flex items-center gap-3 p-3 rounded-xl cursor-pointer ${
                  refundQuantum === "full" ? "bg-surface-container-high ring-1 ring-primary" : "bg-surface-container-low"
                }`}
              >
                <input
                  checked={refundQuantum === "full"}
                  onChange={() => setRefundQuantum("full")}
                  className="accent-primary w-4 h-4"
                  name="refund_quantum"
                  type="radio"
                />
                <div>
                  <span className="font-bold text-on-surface block">Full Refund</span>
                  <span className="text-[11px] text-muted-foreground">${selectedTx.amountUsd.toFixed(2)} USD</span>
                </div>
              </label>
              <label
                className={`flex items-center gap-3 p-3 rounded-xl cursor-pointer ${
                  refundQuantum === "partial"
                    ? "bg-surface-container-high ring-1 ring-primary"
                    : "bg-surface-container-low"
                }`}
              >
                <input
                  checked={refundQuantum === "partial"}
                  onChange={() => setRefundQuantum("partial")}
                  className="accent-primary w-4 h-4"
                  name="refund_quantum"
                  type="radio"
                />
                <div className="w-full">
                  <span className="font-bold text-on-surface block">Partial Adjustment</span>
                  <div className="flex items-center gap-1 mt-0.5">
                    <span>$</span>
                    <input
                      disabled={refundQuantum !== "partial"}
                      value={partialAmount}
                      onChange={(e) => setPartialAmount(e.target.value)}
                      className="w-24 bg-surface-container-lowest px-2 py-0.5 rounded text-xs disabled:opacity-50"
                      type="number"
                    />
                  </div>
                </div>
              </label>
            </div>

            <div className="bg-surface-container-low p-3.5 rounded-xl flex flex-col gap-2.5 text-xs">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  checked={lockMt5}
                  onChange={(e) => setLockMt5(e.target.checked)}
                  className="mt-0.5 accent-primary w-4 h-4"
                  type="checkbox"
                />
                <span>Immediately lock &amp; de-provision {selectedTx.accountId}.</span>
              </label>
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  checked={sendReceipt}
                  onChange={(e) => setSendReceipt(e.target.checked)}
                  className="mt-0.5 accent-primary w-4 h-4"
                  type="checkbox"
                />
                <span>Dispatch immutable reversal receipt to {selectedTx.traderEmail}.</span>
              </label>
            </div>

            <select
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              className="w-full bg-surface-container-low text-on-surface px-3.5 py-2.5 rounded-xl font-medium text-xs"
            >
              <option>Trader Requested (14-Day Challenge Policy Window)</option>
              <option>Billing Error / Duplicate Acquisition Charge</option>
              <option>Fraudulent / Unauthorized Cardholder Ingress</option>
              <option>Trader Dissatisfaction / Dispute Pre-emption</option>
              <option>Administrative Concession (Executive Level-4 Signed)</option>
            </select>

            <textarea
              value={refundNote}
              onChange={(e) => setRefundNote(e.target.value)}
              className="w-full bg-surface-container-low text-on-surface p-3 rounded-xl text-xs resize-none"
              rows={2}
            />

            <label className="p-3 bg-tertiary-fixed/30 rounded-xl flex items-start gap-2.5 text-[11px] cursor-pointer">
              <input
                checked={refundAttested}
                onChange={(e) => setRefundAttested(e.target.checked)}
                className="mt-0.5 accent-tertiary w-4 h-4"
                type="checkbox"
              />
              <span>
                I certify I hold active <strong>Level-4 Treasury Authorization</strong> for this reversal.
              </span>
            </label>

            <div className="flex items-center justify-end gap-3">
              <button
                className="px-4 py-2.5 rounded-xl text-xs font-semibold text-on-surface-variant hover:bg-surface-container"
                type="button"
                onClick={() => setSo0(false)}
              >
                Cancel &amp; Keep Transaction
              </button>
              <button
                className="px-5 py-2.5 rounded-xl text-xs font-bold bg-error text-destructive-foreground shadow-md flex items-center gap-2"
                type="button"
                onClick={handleConfirmRefund}
              >
                <PortalIcon name="replay" className="text-[16px]" />
                <span>
                  Confirm &amp; Issue Refund ($
                  {refundQuantum === "full" ? selectedTx.amountUsd.toFixed(2) : partialAmount} USD)
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {so1 && (
        <div
          className="fixed inset-0 bg-stone-950/45 backdrop-blur-[2px] z-50 flex justify-end"
          id="drawer-backdrop"
          onClick={() => setSo1(false)}
        >
          <aside
            className="h-screen w-full max-w-[700px] bg-surface-container-lowest shadow-2xl flex flex-col overflow-hidden text-on-surface"
            id="audit-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 bg-surface-container-low flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wider uppercase bg-primary/15 text-primary">
                  <PortalIcon name="lock" className="text-[13px]" />
                  Treasury Audit // WORM Ledger
                </span>
                <button
                  aria-label="Close reconciliation drawer"
                  className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center"
                  id="close-drawer-btn"
                  type="button"
                  onClick={() => setSo1(false)}
                >
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>
              <div>
                <h2 className="font-headline text-2xl font-bold text-on-surface">
                  Transaction Audit &amp; Reconciliation
                </h2>
                <p className="text-xs text-muted-foreground mt-1">
                  Cryptographic proof &amp; double-entry reconciliation for{" "}
                  <span className="font-semibold text-primary">{selectedTx.id}</span>.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    downloadBlob(
                      `${selectedTx.id.replace("#", "")}-worm.sig`,
                      `WORM-SIG-ED25519\nTX=${selectedTx.id}\nSHA256=${shaDigest}\n`,
                      "text/plain;charset=utf-8",
                    );
                    toast({ title: "WORM certificate exported", description: "Downloaded .sig verification file." });
                  }}
                  className="px-3 py-1.5 rounded-lg bg-surface-container text-xs font-semibold hover:bg-surface-container-high flex items-center gap-1.5"
                >
                  <PortalIcon name="verified" className="text-primary text-[15px]" />
                  Export WORM Certificate (.sig)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(shaDigest).catch(() => {});
                    toast({ title: "SHA-256 digest copied", description: "Copied digest to clipboard." });
                  }}
                  className="px-3 py-1.5 rounded-lg bg-surface-container text-xs font-semibold hover:bg-surface-container-high flex items-center gap-1.5"
                >
                  <PortalIcon name="content_copy" className="text-tertiary text-[15px]" />
                  Copy SHA-256 Digest
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadBlob(
                      `${selectedTx.id.replace("#", "")}-audit.json`,
                      JSON.stringify({ ...selectedTx, shaDigest, merkleRoot: "0x4a7c598821a94182" }, null, 2),
                      "application/json;charset=utf-8",
                    );
                    toast({ title: "Raw JSON downloaded", description: `Saved ${selectedTx.id} audit payload.` });
                  }}
                  className="px-3 py-1.5 rounded-lg bg-surface-container text-xs font-semibold hover:bg-surface-container-high flex items-center gap-1.5"
                >
                  <PortalIcon name="code" className="text-muted-foreground text-[15px]" />
                  Download Raw JSON
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="p-4 rounded-xl bg-surface-container-low space-y-2">
                  <div className="font-bold text-on-surface">Gateway Record ({selectedTx.provider})</div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Gross</span>
                    <span className="font-semibold">${selectedTx.amountUsd.toFixed(2)} USD</span>
                  </div>
                  <div className="flex justify-between text-error">
                    <span>Fee</span>
                    <span>-${selectedTx.feeUsd.toFixed(2)} USD</span>
                  </div>
                  <div className="flex justify-between font-bold text-primary">
                    <span>Net Captured</span>
                    <span>${(selectedTx.amountUsd - selectedTx.feeUsd).toFixed(2)} USD</span>
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-surface-container-low space-y-2">
                  <div className="font-bold text-on-surface">Tenant General Ledger</div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Acct #4010</span>
                    <span className="font-semibold">+${selectedTx.amountUsd.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-error">
                    <span>Acct #6020</span>
                    <span>-${selectedTx.feeUsd.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-primary">
                    <span>Acct #1020</span>
                    <span>+${(selectedTx.amountUsd - selectedTx.feeUsd).toFixed(2)}</span>
                  </div>
                </div>
              </div>
              <div className="p-4 rounded-xl bg-surface-container">
                <div className="text-[10px] font-bold uppercase text-muted-foreground mb-1">HSM SHA-256 Digest</div>
                <div className="font-mono text-[11px] break-all">{shaDigest}</div>
              </div>
            </div>

            <div className="p-4 px-6 bg-surface-container-low flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-primary">Immutable WORM Vault Sealed</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  className="px-4 py-2.5 rounded-xl bg-surface-container text-on-surface text-xs font-bold"
                  onClick={() => setSo1(false)}
                >
                  Close Drawer
                </button>
                <button
                  type="button"
                  className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold flex items-center gap-1.5"
                  onClick={() => {
                    downloadBlob(
                      `${selectedTx.id.replace("#", "")}-certified-proof.json`,
                      JSON.stringify({ ...selectedTx, shaDigest, certified: true }, null, 2),
                      "application/json;charset=utf-8",
                    );
                    recordAudit({
                      action: `Exported certified reconciliation proof ${selectedTx.id}`,
                      entity: "treasury",
                      entityId: selectedTx.id,
                      summary: `Downloaded certified reconciliation proof bundle.`,
                    });
                    toast({ title: "Certified proof exported", description: `Saved proof for ${selectedTx.id}.` });
                    setSo1(false);
                  }}
                >
                  <PortalIcon name="download" className="text-[16px]" />
                  Download Certified Proof
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
