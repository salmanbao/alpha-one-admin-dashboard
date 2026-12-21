"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

type TokenStatus = "Active" | "Expiring Soon" | "Revoked";

interface ApiTokenItem {
  id: string;
  label: string;
  badge: string;
  badgeClass: string;
  prefix: string;
  fullId: string;
  scopes: string[];
  createdDate: string;
  createdAge: string;
  lastUsed: string;
  lastIp: string;
  calls24h: number;
  callSharePct: number;
  status: TokenStatus;
  statusLabel: string;
  cidr: string;
}

const INITIAL_TOKENS: ApiTokenItem[] = [
  {
    id: "tok-1",
    label: "Mac Pro Local FIX 4.4 Bridge Daemon",
    badge: "Enclave-Bound",
    badgeClass: "bg-secondary-container text-on-secondary-container",
    prefix: "terra_live_94a7...c81f",
    fullId: "terra_live_94a7c88b432e021fa09cd3491bc01ae4c81f",
    scopes: ["trading:fix-bridge", "tenants:all"],
    createdDate: "Apr 12, 2025",
    createdAge: "36 days ago",
    lastUsed: "Just now",
    lastIp: "84.115.19.42",
    calls24h: 12840,
    callSharePct: 88,
    status: "Active",
    statusLabel: "Active · Validated",
    cidr: "84.115.19.42/32",
  },
  {
    id: "tok-2",
    label: "Sovereign CLI Automation Tool",
    badge: "L5 Root",
    badgeClass: "bg-secondary-container text-on-secondary-container",
    prefix: "terra_live_82b1...39ae",
    fullId: "terra_live_82b1c902a14f7783de0194b1a39ae",
    scopes: ["admin:read-write", "audit:read"],
    createdDate: "May 02, 2025",
    createdAge: "16 days ago",
    lastUsed: "2h ago",
    lastIp: "84.115.19.42",
    calls24h: 4210,
    callSharePct: 45,
    status: "Active",
    statusLabel: "Active · Validated",
    cidr: "84.115.19.42/32",
  },
  {
    id: "tok-3",
    label: "ClickHouse Stream Ingest Token",
    badge: "Expiring Soon",
    badgeClass: "bg-tertiary-fixed text-on-tertiary-fixed",
    prefix: "terra_live_77c4...11d0",
    fullId: "terra_live_77c4e82101f4a3c89a2111d0",
    scopes: ["telemetry:stream", "analytics:write"],
    createdDate: "Feb 19, 2025",
    createdAge: "87 days ago",
    lastUsed: "Yesterday",
    lastIp: "10.240.0.14",
    calls24h: 1379,
    callSharePct: 22,
    status: "Expiring Soon",
    statusLabel: "Expiring in 3d",
    cidr: "10.240.0.0/24",
  },
  {
    id: "tok-4",
    label: "Emergency Risk Circuit Breaker Key",
    badge: "Standby Hot",
    badgeClass: "bg-primary-fixed text-primary-foreground-fixed",
    prefix: "terra_live_38d9...90ff",
    fullId: "terra_live_38d9f01a8812d7c4a12990ff",
    scopes: ["risk:override", "kill-switch:execute"],
    createdDate: "Jan 04, 2025",
    createdAge: "134 days ago",
    lastUsed: "Never used",
    lastIp: "—",
    calls24h: 0,
    callSharePct: 0,
    status: "Active",
    statusLabel: "Active · Validated",
    cidr: "10.120.4.0/24",
  },
  {
    id: "tok-5",
    label: "Dev Staging Sync Worker",
    badge: "Decommissioned",
    badgeClass: "bg-surface-container text-muted-foreground",
    prefix: "terra_rev_01e9...44a2",
    fullId: "terra_rev_01e9847c112a9844a2",
    scopes: ["dev:staging"],
    createdDate: "Dec 11, 2024",
    createdAge: "158 days ago",
    lastUsed: "Revoked May 01",
    lastIp: "By Marcus Vance",
    calls24h: 0,
    callSharePct: 0,
    status: "Revoked",
    statusLabel: "Revoked",
    cidr: "172.16.8.12/32",
  },
];

const SCOPE_OPTIONS = [
  { id: "trading:fix-bridge", title: "Trading Execution & FIX Bridge", desc: "trading:fix-bridge, quotes:stream" },
  { id: "risk:override", title: "Risk Gateway & Overrides", desc: "risk:override, limit:modify" },
  { id: "audit:read", title: "Audit Log Stream & SIEM", desc: "audit:read, telemetry:stream" },
  { id: "admin:read-write", title: "Multi-Tenant Query & Config", desc: "tenants:read, config:write" },
];

export function ProfileApiTokensStitchPage() {
  const { navigate } = usePlatform();

  const [tokens, setTokens] = React.useState<ApiTokenItem[]>(INITIAL_TOKENS);
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("All");
  const [scopeFilter, setScopeFilter] = React.useState("All");
  const [sortBy, setSortBy] = React.useState<"last_used" | "calls_desc" | "created">("last_used");
  const [perPage, setPerPage] = React.useState(10);
  const [page, setPage] = React.useState(1);

  // Generator form state
  const [tokenLabel, setTokenLabel] = React.useState("Trading Bridge Automation Daemon");
  const [selectedScopes, setSelectedScopes] = React.useState<string[]>(["trading:fix-bridge", "audit:read"]);
  const [expiryWindow, setExpiryWindow] = React.useState("30 Days (Recommended for Platform L5)");
  const [allowedCidr, setAllowedCidr] = React.useState("84.115.19.42/32");
  const [hwKeyEnforced, setHwKeyEnforced] = React.useState(true);

  // Modals
  const [so0, setSo0] = React.useState(false); // Revoke confirmation
  const [so1, setSo1] = React.useState(false); // One-time reveal
  const [docsOpen, setDocsOpen] = React.useState(false);
  const [detailToken, setDetailToken] = React.useState<ApiTokenItem | null>(null);

  const [revokeTarget, setRevokeTarget] = React.useState<ApiTokenItem>(INITIAL_TOKENS[0]);
  const [revokeReason, setRevokeReason] = React.useState("scheduled");
  const [revokeNote, setRevokeNote] = React.useState("Rotating bridge authentication token ahead of Slough LD4 maintenance window.");
  const [revokeAck, setRevokeAck] = React.useState(true);

  // Generated secret modal state
  const [generatedTokenName, setGeneratedTokenName] = React.useState("Trading Bridge Automation Daemon (Enclave L5)");
  const [generatedSecret, setGeneratedSecret] = React.useState("terra_live_94a7c88b432e021fa09cd3491bc01ae4_sec_9941a87c12f0e4b8");
  const [generatedCidr, setGeneratedCidr] = React.useState("84.115.19.42/32");
  const [generatedScopes, setGeneratedScopes] = React.useState<string[]>(["trading:fix-bridge", "audit:read"]);
  const [secretVisible, setSecretVisible] = React.useState(true);
  const [secretAck, setSecretAck] = React.useState(false);

  useEscapeKey(so0 || so1 || docsOpen || Boolean(detailToken), () => {
    if (so0) setSo0(false);
    else if (so1 && secretAck) setSo1(false);
    else if (docsOpen) setDocsOpen(false);
    else if (detailToken) setDetailToken(null);
  });

  const filteredTokens = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = tokens.filter((t) => {
      if (statusFilter !== "All" && t.status !== statusFilter) return false;
      if (scopeFilter !== "All" && !t.scopes.includes(scopeFilter)) return false;
      if (!q) return true;
      return (
        t.label.toLowerCase().includes(q) ||
        t.prefix.toLowerCase().includes(q) ||
        t.scopes.some((s) => s.toLowerCase().includes(q))
      );
    });
    if (sortBy === "calls_desc") {
      return [...list].sort((a, b) => b.calls24h - a.calls24h);
    }
    if (sortBy === "created") {
      return [...list].sort((a, b) => a.createdDate.localeCompare(b.createdDate));
    }
    return list;
  }, [tokens, search, statusFilter, scopeFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredTokens.length / perPage));
  const safePage = Math.min(page, totalPages);
  const pageRows = filteredTokens.slice((safePage - 1) * perPage, safePage * perPage);

  const activeCount = tokens.filter((t) => t.status === "Active" || t.status === "Expiring Soon").length;
  const revokedCount = tokens.filter((t) => t.status === "Revoked").length;
  const total24hCalls = tokens.reduce((acc, t) => acc + t.calls24h, 0);

  const handleCopy = (value: string, label: string) => {
    navigator.clipboard?.writeText(value);
    toast({ title: "Copied to clipboard", description: label });
  };

  const handleConfirmRevoke = () => {
    if (!revokeAck || !revokeNote.trim()) {
      toast({
        title: "Confirmation required",
        description: "Enter an audit note and acknowledge operational impact.",
        variant: "destructive",
      });
      return;
    }
    setTokens((prev) =>
      prev.map((t) =>
        t.id === revokeTarget.id
          ? {
              ...t,
              status: "Revoked",
              statusLabel: "Revoked",
              badge: "Decommissioned",
              badgeClass: "bg-surface-container text-muted-foreground",
              lastUsed: "Revoked just now",
              lastIp: "By Marcus Vance",
            }
          : t
      )
    );
    recordAudit({
      action: "api_token.revoke",
      target: revokeTarget.prefix,
      metadata: { reason: revokeReason, note: revokeNote },
    });
    toast({ title: "Token revoked permanently", description: `${revokeTarget.label} invalidated across global CRL.` });
    setSo0(false);
  };

  const handleGenerateToken = () => {
    const label = tokenLabel.trim();
    if (!label) {
      toast({ title: "Label required", description: "Provide a token label before generating.", variant: "destructive" });
      return;
    }
    if (selectedScopes.length === 0) {
      toast({ title: "Select at least one scope", description: "Choose at least one authorized API scope.", variant: "destructive" });
      return;
    }
    const hex = Math.random().toString(16).slice(2, 6);
    const tail = Math.random().toString(16).slice(2, 6);
    const fullSecret = `terra_live_${hex}c88b432e021fa09cd3491bc01ae4_sec_${tail}a87c12f0e4b8`;
    const newItem: ApiTokenItem = {
      id: `tok-${Date.now()}`,
      label,
      badge: hwKeyEnforced ? "Enclave-Bound" : "L5 Key",
      badgeClass: "bg-secondary-container text-on-secondary-container",
      prefix: `terra_live_${hex}...${tail}`,
      fullId: fullSecret.slice(0, 42),
      scopes: selectedScopes,
      createdDate: "Today",
      createdAge: "Just now",
      lastUsed: "Never used",
      lastIp: allowedCidr.split("/")[0] || "—",
      calls24h: 0,
      callSharePct: 0,
      status: "Active",
      statusLabel: "Active · Validated",
      cidr: allowedCidr,
    };
    setTokens((prev) => [newItem, ...prev]);
    setGeneratedTokenName(`${label} (Enclave L5)`);
    setGeneratedSecret(fullSecret);
    setGeneratedCidr(allowedCidr);
    setGeneratedScopes(selectedScopes);
    setSecretVisible(true);
    setSecretAck(false);
    setSo1(true);
    recordAudit({
      action: "api_token.generate",
      target: newItem.prefix,
      metadata: { label, scopes: selectedScopes, expiry: expiryWindow, cidr: allowedCidr },
    });
  };

  const downloadEnvSecret = () => {
    const content = `TERRADESK_API_TOKEN=${generatedSecret}\nTERRADESK_CIDR_ALLOWLIST=${generatedCidr}\nTERRADESK_SCOPES=${generatedScopes.join(",")}\n`;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${generatedTokenName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.env`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast({ title: ".env secret downloaded", description: "Store the downloaded file inside your secrets vault." });
  };

  return (
    <>
      <div className="flex flex-col w-full pb-16 space-y-8">
        <section className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-2 pb-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium tracking-wide">
              <button
                className="hover:text-primary transition-colors flex items-center gap-1 group"
                type="button"
                onClick={() => navigate("profile")}
              >
                <PortalIcon name="arrow_back" className="text-[15px] group-hover:-translate-x-0.5 transition-transform" />
                <span>Back to Profile</span>
              </button>
              <span className="text-muted-foreground/60 font-light">/</span>
              <span className="text-on-surface-variant">Security &amp; Credentials</span>
              <span className="text-muted-foreground/60 font-light">/</span>
              <span className="text-primary font-semibold">My API Tokens</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container-high text-on-surface font-medium">
                <PortalIcon name="verified_user" className="text-[13px] text-primary" />
                <span>OPERATOR: Marcus Vance (Principal Platform Admin · L5)</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-secondary-container text-on-secondary-container font-medium">
                <PortalIcon name="lock" className="text-[13px] text-tertiary" />
                <span>VAULT: AWS KMS / CloudHSM Level-3</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-fixed text-primary-foreground-fixed font-bold tracking-wider">
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                <span>WORM AUDIT: ENABLED</span>
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 self-start md:self-auto">
            <span className="text-[11px] font-mono text-muted-foreground px-3 py-1.5 rounded-lg bg-surface-container-low">
              Session Enclave: <strong className="text-on-surface">LD4-HSM-A9</strong>
            </span>
          </div>
        </section>

        <section className="flex flex-col xl:flex-row xl:items-end justify-between gap-6 pb-2">
          <div className="max-w-3xl space-y-2">
            <h1 className="font-headline text-3xl md:text-4xl text-on-surface font-semibold tracking-tight leading-tight">My API Tokens</h1>
            <p className="text-on-surface-variant text-sm md:text-base leading-relaxed font-body">
              Manage personal developer and automation API tokens issued under your operator authority. Tokens inherit your L5 administrative permissions and are cryptographically bound to your hardware key sessions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold shadow-sm transition-all"
              type="button"
              onClick={() => navigate("token-management")}
            >
              <span>Open Full Token Management</span>
              <PortalIcon name="open_in_new" className="text-[16px]" />
            </button>
            <button
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold shadow-sm transition-all"
              type="button"
              onClick={() => setDocsOpen(true)}
            >
              <PortalIcon name="menu_book" className="text-[16px] text-tertiary" />
              <span>Token Usage Docs</span>
            </button>
            <button
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-primary-foreground text-xs font-bold shadow-md hover:shadow-lg transition-all active:scale-[0.98]"
              id="open-drawer-btn"
              type="button"
              onClick={() => document.getElementById("token-generator-panel")?.scrollIntoView({ behavior: "smooth" })}
            >
              <PortalIcon name="key" className="text-[18px]" />
              <span>Generate New Token</span>
            </button>
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="relative overflow-hidden rounded-xl bg-surface-container-lowest p-6 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                  <PortalIcon name="vpn_key" className="text-[20px]" />
                </div>
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">My Active Tokens</span>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-primary-fixed text-primary-foreground-fixed text-[11px] font-bold flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                Operational
              </span>
            </div>
            <div className="space-y-1">
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-4xl text-on-surface font-bold tracking-tight">{activeCount}</span>
                <span className="text-xs text-muted-foreground font-medium">tokens active</span>
              </div>
              <p className="text-xs text-on-surface-variant flex items-center gap-1.5 pt-1">
                <PortalIcon name="security" className="text-[14px] text-primary" />
                All bound to CloudHSM enclave
              </p>
            </div>
          </div>
          <div className="relative overflow-hidden rounded-xl bg-surface-container-lowest p-6 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-secondary-container flex items-center justify-center text-muted-foreground">
                  <PortalIcon name="history_toggle_off" className="text-[20px]" />
                </div>
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">My Revoked Tokens</span>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-surface-container-high text-on-surface-variant text-[11px] font-bold">Revoked</span>
            </div>
            <div className="space-y-1">
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-4xl text-on-surface font-bold tracking-tight">{revokedCount}</span>
                <span className="text-xs text-muted-foreground font-medium">cryptographic revocations</span>
              </div>
              <p className="text-xs text-on-surface-variant flex items-center gap-1.5 pt-1">
                <PortalIcon name="inventory_2" className="text-[14px] text-muted-foreground" />
                Archived &amp; rotatable in CRL
              </p>
            </div>
          </div>
          <div className="relative overflow-hidden rounded-xl bg-surface-container-lowest p-6 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-tertiary-fixed flex items-center justify-center text-on-tertiary-fixed">
                  <PortalIcon name="monitoring" className="text-[20px]" />
                </div>
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">My 24h API Calls</span>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant text-[11px] font-bold">
                <PortalIcon name="trending_up" className="text-[12px]" />
                +14.2% vs yesterday
              </span>
            </div>
            <div className="space-y-1">
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-4xl text-on-surface font-bold tracking-tight">{total24hCalls.toLocaleString()}</span>
                <span className="text-xs text-muted-foreground font-medium">requests</span>
              </div>
              <p className="text-xs text-on-surface-variant flex items-center gap-1.5 pt-1">
                <PortalIcon name="hub" className="text-[14px] text-tertiary" />
                Across FIX Bridge &amp; Admin CLI
              </p>
            </div>
          </div>
        </section>

        <section className="p-4 rounded-xl bg-surface-container-low shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
          <div className="flex-1 flex flex-col sm:flex-row items-center gap-3">
            <div className="relative w-full sm:w-80">
              <PortalIcon name="search" className="absolute start-3.5 top-1/2 -translate-y-1/2 text-[18px] text-muted-foreground" />
              <input
                className="w-full ps-10 pe-4 py-2.5 rounded-xl bg-surface-container-lowest text-xs text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all shadow-sm"
                id="token-search"
                placeholder="Filter by token label or key prefix..."
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
              <div className="relative">
                <select
                  aria-label="Filter by token status"
                  className="appearance-none bg-surface-container-lowest ps-3.5 pe-8 py-2.5 rounded-xl text-xs font-semibold text-on-surface shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="All">Status: All</option>
                  <option value="Active">Status: Active</option>
                  <option value="Expiring Soon">Status: Expiring Soon</option>
                  <option value="Revoked">Status: Revoked</option>
                </select>
                <PortalIcon name="expand_more" className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 text-[16px] text-muted-foreground" />
              </div>
              <div className="relative">
                <select
                  aria-label="Filter by scope"
                  className="appearance-none bg-surface-container-lowest ps-3.5 pe-8 py-2.5 rounded-xl text-xs font-semibold text-on-surface shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer"
                  value={scopeFilter}
                  onChange={(e) => {
                    setScopeFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="All">Scope: All Scopes</option>
                  <option value="admin:read-write">Scope: admin:read-write</option>
                  <option value="trading:fix-bridge">Scope: trading:fix-bridge</option>
                  <option value="risk:override">Scope: risk:override</option>
                  <option value="audit:read">Scope: audit:read</option>
                </select>
                <PortalIcon name="expand_more" className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 text-[16px] text-muted-foreground" />
              </div>
              <div className="relative hidden sm:block">
                <select
                  aria-label="Sort tokens"
                  className="appearance-none bg-surface-container-lowest ps-3.5 pe-8 py-2.5 rounded-xl text-xs font-semibold text-on-surface shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as "last_used" | "calls_desc" | "created")}
                >
                  <option value="last_used">Sort: Last Used</option>
                  <option value="created">Sort: Created Date</option>
                  <option value="calls_desc">Sort: 24h Calls (High to Low)</option>
                </select>
                <PortalIcon name="expand_more" className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 text-[16px] text-muted-foreground" />
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3 justify-end shrink-0">
            <button
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-surface-container-lowest hover:bg-surface-container text-xs font-semibold text-on-surface shadow-sm transition-colors"
              type="button"
              onClick={() =>
                exportToCsv(
                  "personal-api-tokens.csv",
                  filteredTokens.map((t) => ({
                    Label: t.label,
                    Prefix: t.prefix,
                    Scopes: t.scopes.join(" | "),
                    Created: t.createdDate,
                    LastUsed: t.lastUsed,
                    Calls24h: t.calls24h,
                    Status: t.statusLabel,
                    CIDR: t.cidr,
                  }))
                )
              }
            >
              <PortalIcon name="download" className="text-[16px] text-muted-foreground" />
              <span>Export Audit (.csv)</span>
            </button>
            <button
              aria-label="Reload Token Telemetry"
              className="p-2.5 rounded-xl bg-surface-container-lowest text-muted-foreground hover:text-on-surface shadow-sm transition-colors"
              title="Reload Token Telemetry"
              type="button"
              onClick={() => toast({ title: "Telemetry refreshed", description: "CloudHSM CRL status and 24h call counters synced." })}
            >
              <PortalIcon name="refresh" className="text-[18px]" />
            </button>
          </div>
        </section>

        <section className="rounded-xl bg-surface-container-lowest shadow-sm overflow-hidden flex flex-col">
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="bg-surface-container-low text-muted-foreground font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3.5 px-6 font-semibold">Key Name &amp; Monospace Prefix</th>
                  <th className="py-3.5 px-4 font-semibold">Scopes</th>
                  <th className="py-3.5 px-4 font-semibold">Created Date</th>
                  <th className="py-3.5 px-4 font-semibold">Last Used</th>
                  <th className="py-3.5 px-4 font-semibold">24h Calls</th>
                  <th className="py-3.5 px-4 font-semibold">Status</th>
                  <th className="py-3.5 px-6 font-semibold text-end">Actions</th>
                </tr>
              </thead>
              <tbody className="text-on-surface divide-y-0">
                {pageRows.length === 0 ? (
                  <tr>
                    <td className="py-10 px-6 text-center text-xs text-on-surface-variant" colSpan={7}>
                      No API tokens match the current filter.
                    </td>
                  </tr>
                ) : (
                  pageRows.map((t) => {
                    const isRevoked = t.status === "Revoked";
                    const isExpiring = t.status === "Expiring Soon";
                    const statusBadge = isRevoked
                      ? "bg-error-container text-destructive-foreground-container"
                      : isExpiring
                      ? "bg-tertiary-fixed text-on-tertiary-fixed"
                      : "bg-primary-fixed text-primary-foreground-fixed";
                    const statusDot = isRevoked ? "bg-error" : isExpiring ? "bg-tertiary" : "bg-primary";
                    return (
                      <tr key={t.id} className={`hover:bg-surface-container/60 transition-colors group ${isRevoked ? "opacity-75" : ""}`}>
                        <td className="py-4 px-6">
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-2">
                              <span className={`font-bold text-sm ${isRevoked ? "line-through text-on-surface-variant" : "text-on-surface"}`}>
                                {t.label}
                              </span>
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${t.badgeClass}`}>{t.badge}</span>
                            </div>
                            <div className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                              <span className={`px-2 py-0.5 rounded-md bg-surface-container font-semibold ${isRevoked ? "line-through text-muted-foreground" : "text-on-surface-variant"}`}>
                                {t.prefix}
                              </span>
                              <button
                                aria-label={`Copy key prefix for ${t.label}`}
                                className="text-muted-foreground hover:text-primary transition-colors p-0.5"
                                title="Copy Key ID"
                                type="button"
                                onClick={() => handleCopy(t.prefix, `${t.prefix} copied`)}
                              >
                                <PortalIcon name="content_copy" className="text-[14px]" />
                              </button>
                            </div>
                          </div>
                        </td>
                        <td className="py-4 px-4">
                          <div className="flex flex-wrap gap-1 max-w-[200px]">
                            {t.scopes.map((sc) => (
                              <span key={sc} className="px-2 py-0.5 rounded-md bg-primary-fixed text-primary-foreground-fixed font-mono text-[10px] font-semibold">
                                {sc}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-4 px-4 whitespace-nowrap">
                          <div className="flex flex-col">
                            <span className="font-medium text-on-surface">{t.createdDate}</span>
                            <span className="text-[11px] text-muted-foreground">{t.createdAge}</span>
                          </div>
                        </td>
                        <td className="py-4 px-4 whitespace-nowrap">
                          <div className="flex flex-col">
                            <span className="font-medium text-on-surface">{t.lastUsed}</span>
                            <span className="text-[11px] font-mono text-muted-foreground">{t.lastIp}</span>
                          </div>
                        </td>
                        <td className="py-4 px-4">
                          <div className="flex flex-col gap-1 w-28">
                            <span className="font-bold text-on-surface">{t.calls24h.toLocaleString()} calls</span>
                            <div className="w-full bg-surface-container-low h-1.5 rounded-full overflow-hidden">
                              <div className={`${isExpiring ? "bg-tertiary" : "bg-primary"} h-full rounded-full`} style={{ width: `${t.callSharePct}%` }}></div>
                            </div>
                          </div>
                        </td>
                        <td className="py-4 px-4 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold ${statusBadge}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${statusDot}`}></span>
                            {t.statusLabel}
                          </span>
                        </td>
                        <td className="py-4 px-6 text-end whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {isRevoked ? (
                              <button
                                aria-label={`Audit Log for ${t.label}`}
                                className="p-1.5 rounded-lg text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-colors"
                                title="Audit Log"
                                type="button"
                                onClick={() => navigate("user-audit-timeline")}
                              >
                                <PortalIcon name="receipt_long" className="text-[18px]" />
                              </button>
                            ) : (
                              <>
                                <button
                                  aria-label={`Copy full token ID for ${t.label}`}
                                  className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-surface-container transition-colors"
                                  title="Copy Full Token ID"
                                  type="button"
                                  onClick={() => handleCopy(t.fullId, `${t.label} token ID copied`)}
                                >
                                  <PortalIcon name="content_copy" className="text-[18px]" />
                                </button>
                                <button
                                  aria-label={`Revoke ${t.label}`}
                                  className="p-1.5 rounded-lg text-muted-foreground hover:text-error hover:bg-error-container/40 transition-colors"
                                  title="Revoke Token"
                                  type="button"
                                  onClick={() => {
                                    setRevokeTarget(t);
                                    setSo0(true);
                                  }}
                                >
                                  <PortalIcon name="block" className="text-[18px]" />
                                </button>
                              </>
                            )}
                            <button
                              aria-label={`View detail for ${t.label}`}
                              className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-surface-container transition-colors"
                              title="View Detail"
                              type="button"
                              onClick={() => setDetailToken(t)}
                            >
                              <PortalIcon name="visibility" className="text-[18px]" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="p-4 bg-surface-container-low flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground font-medium">
            <div className="flex items-center gap-2">
              <span>
                Showing <strong className="text-on-surface">{filteredTokens.length === 0 ? 0 : (safePage - 1) * perPage + 1}–{Math.min(safePage * perPage, filteredTokens.length)}</strong> of{" "}
                <strong className="text-on-surface">{filteredTokens.length}</strong> personal tokens
              </span>
              <span className="text-muted-foreground/60">|</span>
              <div className="flex items-center gap-1">
                <span>Per page:</span>
                <select
                  aria-label="Tokens per page"
                  className="bg-surface-container-lowest text-xs font-semibold px-2 py-1 rounded-md text-on-surface focus:outline-none"
                  value={perPage}
                  onChange={(e) => {
                    setPerPage(Number(e.target.value));
                    setPage(1);
                  }}
                >
                  <option value={5}>5</option>
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                </select>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                className="px-3 py-1.5 rounded-lg bg-surface-container-lowest hover:bg-surface-container text-on-surface font-semibold disabled:opacity-40 transition-colors"
                disabled={safePage <= 1}
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span className="px-2 text-on-surface font-bold">
                {safePage} / {totalPages}
              </span>
              <button
                className="px-3 py-1.5 rounded-lg bg-surface-container-lowest hover:bg-surface-container text-on-surface font-semibold disabled:opacity-40 transition-colors"
                disabled={safePage >= totalPages}
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
          <div className="xl:col-span-8 rounded-xl bg-surface-container-lowest p-6 md:p-8 shadow-sm space-y-6" id="token-generator-panel">
            <div className="flex items-start justify-between pb-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <PortalIcon name="add_moderator" className="text-primary text-[22px]" />
                  <h2 className="font-headline text-2xl text-on-surface font-bold">Generate Personal API Token</h2>
                </div>
                <p className="text-on-surface-variant text-xs md:text-sm">
                  Provision a cryptographically signed personal token for automation or terminal workloads. Requires session confirmation with your physical FIDO2 key.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-surface-container text-muted-foreground text-[11px] font-mono font-semibold">Form L5-TOKEN-NEW</span>
            </div>
            <div className="space-y-5">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-on-surface flex items-center justify-between">
                  <span>
                    Token Label / Workload Identifier <span className="text-error">*</span>
                  </span>
                  <span className="text-[11px] text-muted-foreground font-normal">Descriptive identifier for audit SIEM</span>
                </label>
                <input
                  className="w-full px-4 py-2.5 rounded-xl bg-surface-container-low text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all font-medium"
                  placeholder="e.g. FIX-4.4-Bridge-MacPro"
                  type="text"
                  value={tokenLabel}
                  onChange={(e) => setTokenLabel(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold text-on-surface">Select Authorized Scopes</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {SCOPE_OPTIONS.map((sc) => {
                    const checked = selectedScopes.includes(sc.id);
                    return (
                      <label key={sc.id} className="flex items-start gap-3 p-3 rounded-xl bg-surface-container-low hover:bg-surface-container transition-colors cursor-pointer group">
                        <input
                          checked={checked}
                          className="mt-0.5 rounded text-primary focus:ring-primary h-4 w-4 accent-primary"
                          type="checkbox"
                          onChange={() =>
                            setSelectedScopes((prev) => (prev.includes(sc.id) ? prev.filter((x) => x !== sc.id) : [...prev, sc.id]))
                          }
                        />
                        <div className="flex flex-col">
                          <span className="text-xs font-bold text-on-surface group-hover:text-primary transition-colors">{sc.title}</span>
                          <span className="text-[11px] text-on-surface-variant font-mono">{sc.desc}</span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-on-surface">Expiry Selector</label>
                  <div className="relative">
                    <select
                      className="w-full appearance-none bg-surface-container-low px-4 py-2.5 rounded-xl text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer"
                      value={expiryWindow}
                      onChange={(e) => setExpiryWindow(e.target.value)}
                    >
                      <option value="30 Days (Recommended for Platform L5)">30 Days (Recommended for Platform L5)</option>
                      <option value="60 Days">60 Days</option>
                      <option value="90 Days (Requires Dual Sign-off)">90 Days (Requires Dual Sign-off)</option>
                    </select>
                    <PortalIcon name="expand_more" className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-[18px] text-muted-foreground" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-on-surface flex items-center justify-between">
                    <span>Allowed IP / CIDR Whitelist</span>
                    <span className="text-[11px] text-primary font-medium">Single IP or /24</span>
                  </label>
                  <input
                    className="w-full px-4 py-2.5 rounded-xl bg-surface-container-low font-mono text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all"
                    placeholder="e.g. 84.115.19.42/32"
                    type="text"
                    value={allowedCidr}
                    onChange={(e) => setAllowedCidr(e.target.value)}
                  />
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-tertiary-fixed/40 flex items-start gap-3">
                <input
                  checked={hwKeyEnforced}
                  className="mt-0.5 rounded text-primary focus:ring-primary h-4 w-4 accent-primary"
                  id="hw-key-req"
                  type="checkbox"
                  onChange={(e) => setHwKeyEnforced(e.target.checked)}
                />
                <label className="text-xs text-on-surface cursor-pointer leading-relaxed" htmlFor="hw-key-req">
                  <strong className="font-bold text-on-tertiary-fixed">Enforce Hardware Key Touch:</strong> Require physical touch on registered YubiKey 5C on every new session initialization.
                </label>
              </div>
              <div className="flex items-center justify-end gap-3 pt-3">
                <button
                  className="px-5 py-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-xs font-bold text-muted-foreground transition-colors"
                  type="button"
                  onClick={() => {
                    setTokenLabel("");
                    setSelectedScopes(["trading:fix-bridge"]);
                    toast({ title: "Form cleared", description: "Token provisioning form reset." });
                  }}
                >
                  Cancel
                </button>
                <button
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-primary-foreground text-xs font-bold shadow-md hover:shadow-lg transition-all active:scale-[0.98]"
                  type="button"
                  onClick={handleGenerateToken}
                >
                  <PortalIcon name="touch_app" className="text-[16px]" />
                  <span>Generate Token &amp; Show Key →</span>
                </button>
              </div>
            </div>
          </div>

          <div className="xl:col-span-4 space-y-6">
            <div className="rounded-xl bg-surface-container-lowest p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">HSM Session Topology</span>
                <span className="w-2 h-2 rounded-full bg-primary"></span>
              </div>
              <div className="p-4 rounded-xl bg-surface-container-low space-y-3 font-mono text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Signing Node:</span>
                  <span className="font-semibold text-on-surface">LD4-CloudHSM-Cluster</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Key Derivation:</span>
                  <span className="font-semibold text-on-surface">Ed25519-Dilithium5</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Dual-Custody:</span>
                  <span className="font-semibold text-primary">Active (SecRule-17a4)</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Active FIDO2 Key:</span>
                  <span className="font-semibold text-on-surface">YubiKey 5C NFC #8812</span>
                </div>
              </div>
              <p className="text-xs text-on-surface-variant leading-relaxed">
                Tokens generated here expire automatically after the selected window. Re-issuance generates an immutable event streamed to the institutional SIEM.
              </p>
            </div>

            <div className="rounded-xl bg-secondary-container p-6 shadow-sm space-y-3 text-on-secondary-container">
              <div className="flex items-center gap-2">
                <PortalIcon name="lightbulb" className="text-[20px] text-tertiary" />
                <h3 className="font-headline font-semibold text-sm">Operator Best Practice</h3>
              </div>
              <p className="text-xs leading-relaxed">
                Never embed personal L5 tokens into CI/CD scripts without IP restrictions. For headless workers, provision a dedicated{" "}
                <em>Service Tenant Workload Identity</em> instead of a personal administrative token.
              </p>
              <button
                className="inline-flex items-center gap-1 text-xs font-bold text-tertiary hover:underline pt-1"
                type="button"
                onClick={() => setDocsOpen(true)}
              >
                <span>Read Workload Identity Guide</span>
                <PortalIcon name="arrow_forward" className="text-[14px]" />
              </button>
            </div>
          </div>
        </section>

        <section className="rounded-xl bg-surface-container-low p-6 md:p-8 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex items-start gap-4 max-w-4xl">
            <div className="w-12 h-12 rounded-xl bg-primary flex items-center justify-center text-primary-foreground shrink-0 shadow-sm">
              <PortalIcon name="verified" className="text-2xl" />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <h4 className="font-headline text-base text-on-surface font-semibold">Institutional Governance &amp; Tamper-Evident Storage</h4>
                <span className="px-2 py-0.5 rounded text-[10px] bg-primary-fixed text-primary-foreground-fixed font-mono font-bold">SEC 17a-4</span>
              </div>
              <p className="text-xs text-on-surface-variant leading-relaxed">
                Tokens issued under Principal Platform Admin credentials are logged in tamper-evident SEC Rule 17a-4 WORM storage and trigger automated dual-custody audit alerts when making cross-tenant modifications.
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 font-mono text-[11px] text-muted-foreground">
                <span>
                  Merkle Root: <strong className="text-on-surface font-semibold">0x4a7c88b432e021fa09cd3491bc01ae4f8876c2</strong>
                </span>
                <span className="text-muted-foreground/60">·</span>
                <span>
                  Active Enclave Node: <strong className="text-on-surface font-semibold">LD4-KMS-01</strong>
                </span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0 self-end md:self-center">
            <button
              className="px-4 py-2 rounded-xl bg-surface-container-lowest hover:bg-surface-container text-xs font-semibold text-on-surface shadow-sm transition-colors"
              type="button"
              onClick={() => {
                recordAudit({ action: "api_token.verify_merkle_root", target: "LD4-KMS-01" });
                toast({ title: "Merkle Root Verified", description: "LD4-KMS-01 Dilithium5 attestation validated (0 mismatches)." });
              }}
            >
              Verify Cryptographic Root
            </button>
          </div>
        </section>
      </div>

      {so0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-inverse-surface/65 backdrop-blur-sm"
          onClick={() => setSo0(false)}
        >
          <div
            className="relative w-full max-w-xl bg-surface-container-lowest rounded-2xl shadow-[0_20px_60px_-15px_rgba(46,50,48,0.35)] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-1.5 w-full bg-error"></div>
            <div className="p-6 sm:p-7 flex flex-col gap-5 max-h-[85vh] overflow-y-auto">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-error-container text-error flex items-center justify-center shrink-0 shadow-sm">
                  <PortalIcon name="warning" className="text-2xl font-bold" fill />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold tracking-wider uppercase text-error">Security Intervention</span>
                    <span className="w-1.5 h-1.5 rounded-full bg-error"></span>
                    <span className="text-[11px] font-mono text-on-surface-variant">NODE_CRL_SYNC</span>
                  </div>
                  <h2 className="text-2xl font-headline font-bold text-on-surface tracking-tight mt-0.5">Revoke Personal API Token?</h2>
                  <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                    This action immediately terminates cryptographic validity across the entire global platform mesh.
                  </p>
                </div>
              </div>
              <div className="p-4 rounded-xl bg-surface-container-low flex flex-col gap-2">
                <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                  <span className="text-sm font-bold text-on-surface">{revokeTarget.label}</span>
                  <code className="text-xs font-mono bg-surface-container-high px-2 py-0.5 rounded text-on-surface font-semibold">
                    {revokeTarget.prefix}
                  </code>
                </div>
                <div className="text-[11px] text-on-surface-variant">
                  Scopes: <strong className="text-on-surface">{revokeTarget.scopes.join(" · ")}</strong> · 24h calls:{" "}
                  <strong className="text-on-surface">{revokeTarget.calls24h.toLocaleString()}</strong>
                </div>
              </div>
              <div className="space-y-4 text-xs">
                <div className="space-y-1.5">
                  <label className="block font-bold text-on-surface uppercase tracking-wider text-[11px]">
                    Reason for Revocation <span className="text-error">*</span>
                  </label>
                  <select
                    className="w-full bg-surface-container-low text-on-surface px-3.5 py-2.5 rounded-xl font-medium text-xs focus:outline-none"
                    id="revokeReason"
                    value={revokeReason}
                    onChange={(e) => setRevokeReason(e.target.value)}
                  >
                    <option value="scheduled">Security credential rotation (Scheduled window)</option>
                    <option value="compromise">Potential credential compromise or leak</option>
                    <option value="decommission">Decommissioned bridge daemon / bare-metal server</option>
                    <option value="reassignment">Operator role reassignment</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block font-bold text-on-surface uppercase tracking-wider text-[11px]">
                    Operator Audit Note <span className="text-error">*</span>
                  </label>
                  <textarea
                    className="w-full bg-surface-container-low text-on-surface px-3.5 py-2.5 rounded-xl text-xs font-mono resize-none"
                    id="auditNote"
                    rows={2}
                    value={revokeNote}
                    onChange={(e) => setRevokeNote(e.target.value)}
                  />
                </div>
                <label className="p-3.5 rounded-xl bg-surface-container-low flex items-start gap-3 cursor-pointer">
                  <input
                    checked={revokeAck}
                    className="mt-0.5 w-4 h-4 rounded text-primary accent-primary cursor-pointer"
                    id="revokeAckCheckbox"
                    type="checkbox"
                    onChange={(e) => setRevokeAck(e.target.checked)}
                  />
                  <span className="text-xs text-on-surface leading-tight">
                    <strong className="font-bold">I confirm the operational impact:</strong> Dependent bridge connections will drop immediately.
                  </span>
                </label>
              </div>
            </div>
            <div className="px-6 py-4 bg-surface-container flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-3">
              <button
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                id="cancelBtn"
                type="button"
                onClick={() => setSo0(false)}
              >
                Keep Token Active
              </button>
              <button
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-bold bg-error hover:bg-error/90 text-destructive-foreground shadow-sm flex items-center justify-center gap-2 transition-all"
                id="confirmRevokeBtn"
                type="button"
                onClick={handleConfirmRevoke}
              >
                <PortalIcon name="key_off" className="text-[16px]" />
                <span>Revoke Token Permanently</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {so1 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 md:p-8 bg-inverse-surface/65 backdrop-blur-md" id="tokenModalBackdrop">
          <div className="relative w-full max-w-2xl bg-surface-container-lowest rounded-2xl shadow-2xl p-6 sm:p-8 flex flex-col gap-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-primary-container/30 text-primary flex items-center justify-center shrink-0 shadow-sm relative">
                <PortalIcon name="security" className="text-2xl" fill />
              </div>
              <div className="flex flex-col min-w-0 pe-6">
                <div className="flex items-center gap-2">
                  <h2 className="font-headline text-xl sm:text-2xl font-semibold text-on-surface tracking-tight">Personal API Token Generated</h2>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-primary-fixed text-primary-foreground-fixed-variant">
                    L5 Enclave
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed mt-1">
                  This secret token is displayed <span className="font-bold text-on-surface">once</span> and cannot be retrieved again. Copy and store it immediately in your secrets manager.
                </p>
              </div>
            </div>
            <div className="rounded-xl bg-surface-container p-4 sm:p-5 flex flex-col gap-3 shadow-inner">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <PortalIcon name="badge" className="text-[16px] text-primary shrink-0" />
                  <span className="font-semibold text-on-surface truncate">{generatedTokenName}</span>
                </div>
                <span className="text-on-surface-variant text-[11px] font-medium shrink-0">Just now · {expiryWindow}</span>
              </div>
              <div className="rounded-xl bg-inverse-surface text-inverse-on-surface p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md">
                <div className="flex items-center gap-2.5 overflow-hidden">
                  <PortalIcon name="key" className="text-primary-fixed-dim text-[18px] shrink-0" />
                  <span className="font-mono text-xs sm:text-[13px] tracking-wide break-all select-all text-primary-foreground-container" id="secretValueText">
                    {secretVisible ? generatedSecret : "terra_live_••••••••••••••••••••••••••••••••_sec_••••••••••••••••"}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                  <button
                    aria-label="Toggle secret visibility"
                    className="p-2 rounded-lg bg-surface-container-high/20 hover:bg-surface-container-high/40 text-inverse-on-surface transition-colors"
                    id="toggleSecretBtn"
                    title="Toggle Secret Visibility"
                    type="button"
                    onClick={() => setSecretVisible((v) => !v)}
                  >
                    <PortalIcon name={secretVisible ? "visibility_off" : "visibility"} className="text-[18px]" />
                  </button>
                  <button
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-container text-primary-foreground transition-all text-xs font-semibold shadow-sm active:scale-95"
                    id="copyTokenBtn"
                    title="Copy to Clipboard"
                    type="button"
                    onClick={() => handleCopy(generatedSecret, "Personal API token secret copied to clipboard.")}
                  >
                    <PortalIcon name="content_copy" className="text-[16px]" />
                    <span id="copyLabel">Copy Token</span>
                  </button>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-surface-container-low flex flex-col gap-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <PortalIcon name="lan" className="text-[15px] text-primary" />
                  <span>Enforced IP / CIDR Restriction</span>
                </div>
                <div className="font-mono text-xs font-semibold text-on-surface bg-surface-container px-2 py-1 rounded inline-block w-fit">
                  {generatedCidr}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-surface-container-low flex flex-col gap-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <PortalIcon name="policy" className="text-[15px] text-primary" />
                  <span>Associated Scopes ({generatedScopes.length})</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {generatedScopes.map((sc) => (
                    <span key={sc} className="font-mono text-[10px] bg-secondary-container text-on-secondary-container px-2 py-0.5 rounded-md font-semibold">
                      {sc}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <label className="flex items-start gap-3 p-3.5 rounded-xl bg-surface-container-low cursor-pointer transition-colors hover:bg-surface-container">
              <input
                checked={secretAck}
                className="mt-0.5 h-4 w-4 rounded text-primary focus:ring-primary/20 accent-[#4a7c59] cursor-pointer"
                id="ackCheckbox"
                type="checkbox"
                onChange={(e) => setSecretAck(e.target.checked)}
              />
              <span className="text-xs text-on-surface font-medium leading-relaxed select-none">
                I have securely copied and saved this token secret in a compliant key vault or production environment file.
              </span>
            </label>
            <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3 pt-2">
              <button
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold text-xs transition-colors flex items-center justify-center gap-2 shadow-sm"
                id="downloadEnvBtn"
                type="button"
                onClick={downloadEnvSecret}
              >
                <PortalIcon name="file_download" className="text-[16px]" />
                <span>Download Secret (.env format)</span>
              </button>
              <button
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-primary disabled:opacity-40 disabled:cursor-not-allowed hover:bg-primary-container text-primary-foreground font-semibold text-xs tracking-wide transition-all shadow-md flex items-center justify-center gap-2"
                disabled={!secretAck}
                id="dismissBtn"
                type="button"
                onClick={() => setSo1(false)}
              >
                <span>Done &amp; Dismiss</span>
                <PortalIcon name="check_circle" className="text-[16px]" />
              </button>
            </div>
          </div>
        </div>
      )}

      {detailToken && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setDetailToken(null)}>
          <div className="w-full max-w-lg bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="font-headline font-bold text-lg text-on-surface">{detailToken.label}</h2>
              <button
                aria-label="Close token detail"
                className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-muted-foreground"
                type="button"
                onClick={() => setDetailToken(null)}
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="p-4 rounded-xl bg-surface-container-low space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Prefix</span>
                <span className="font-mono font-bold text-on-surface">{detailToken.prefix}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">CIDR Whitelist</span>
                <span className="font-mono text-on-surface">{detailToken.cidr}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">24h Requests</span>
                <span className="font-mono font-bold text-primary">{detailToken.calls24h.toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Status</span>
                <span className="font-bold text-on-surface">{detailToken.statusLabel}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold" type="button" onClick={() => setDetailToken(null)}>
                Close
              </button>
              <button
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
                type="button"
                onClick={() => {
                  setDetailToken(null);
                  navigate("token-detail");
                }}
              >
                Open Full Token Page
              </button>
            </div>
          </div>
        </div>
      )}

      {docsOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setDocsOpen(false)}>
          <div className="w-full max-w-lg bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="font-headline font-bold text-lg text-on-surface">API Token &amp; Workload Identity Guide</h2>
              <button
                aria-label="Close docs modal"
                className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-muted-foreground"
                type="button"
                onClick={() => setDocsOpen(false)}
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="space-y-3 text-xs text-on-surface-variant leading-relaxed">
              <p>Pass personal tokens via HTTP Bearer headers on mTLS-authenticated admin endpoints:</p>
              <pre className="p-3 rounded-xl bg-surface-container font-mono text-[11px] text-on-surface overflow-x-auto">
                curl -H "Authorization: Bearer terra_live_..." https://api.terradesk.io/v2/admin/audit
              </pre>
              <p>For unattended CI/CD or bridge workers, bind strict CIDR masks and rotate keys every 30 days.</p>
            </div>
            <div className="flex justify-end">
              <button className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold" type="button" onClick={() => setDocsOpen(false)}>
                Close Guide
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
