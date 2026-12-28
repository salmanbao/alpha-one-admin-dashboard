"use client";
/**
 * Cross-Tenant Message Archive / e-Discovery — Terra Operations Control Plane.
 *
 * Sealed export bundles (bundle ID + deterministic SHA-256 seal), persistent
 * case folders with legal-hold toggles and deletion, channel/hold filtering,
 * and 2FA-gated PII bundle exports & legal-hold mutations.
 */
import { useEffect, useMemo, useState } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { TwoFactorDialog } from "@/components/platform/two-factor-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DrawerCopyButton } from "@/components/platform/drawer-parts";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { useTenants } from "@/lib/platform/tenant-store";
import { cn } from "@/lib/utils";
import {
  Archive,
  Building2,
  Download,
  FolderLock,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  Search,
  Eye,
} from "lucide-react";
import { downloadText } from "./bundle-utils";
import {
  createCase,
  deleteCase,
  exportCaseBundle,
  exportSelection,
  getMessage,
  getTenantFilterOptions,
  isMessageUnderLegalHold,
  listCases,
  listMessages,
  toggleCaseLegalHold,
  useArchiveStoreVersion,
  type ArchivedMsg,
  type BundleFormat,
  type CaseFolder,
} from "./cross-tenant-archive-store";

type PendingTwoFactorAction =
  | { kind: "export_selection"; ids: string[]; label: string; scopeNote: string }
  | { kind: "export_case"; caseId: string; caseName: string }
  | { kind: "toggle_hold"; caseId: string; caseName: string; currentlyHeld: boolean }
  | { kind: "delete_case"; caseId: string; caseName: string };

export function CrossTenantArchivePage() {
  const { user, router, navigate } = usePlatform();
  const tenants = useTenants();
  useArchiveStoreVersion();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManageArchive =
    !isReadOnly &&
    can(
      ["*", "platform.audit.*", "platform.security.manage", "platform.compliance.manage", "platform.archive.manage"],
      user,
    );
  const actor = user.name;

  const resolveTenantParam = (raw?: string): string => {
    if (!raw) return "";
    const options = getTenantFilterOptions();
    const direct = options.find((opt) => opt.toLowerCase() === raw.toLowerCase());
    if (direct) return direct;
    const byTenantRecord = tenants.find(
      (t) =>
        t.id.toLowerCase() === raw.toLowerCase() ||
        t.slug.toLowerCase() === raw.toLowerCase() ||
        t.name.toLowerCase() === raw.toLowerCase(),
    );
    if (byTenantRecord && options.includes(byTenantRecord.name)) return byTenantRecord.name;
    return "";
  };

  const paramTenant = router.params.tenant ?? router.params.tenantId;
  const [tenant, setTenant] = useState<string>(() => resolveTenantParam(paramTenant));
  const [channel, setChannel] = useState<string>("all");
  const [legalHoldOnly, setLegalHoldOnly] = useState(false);
  const [q, setQ] = useState("");
  const [format, setFormat] = useState<BundleFormat>("pdf");
  const [detail, setDetail] = useState<ArchivedMsg | null>(null);
  const [inspectedCaseId, setInspectedCaseId] = useState<string | null>(null);
  const [caseName, setCaseName] = useState("");
  const [pending2FA, setPending2FA] = useState<PendingTwoFactorAction | null>(null);
  const [accessLog, setAccessLog] = useState<string[]>(() => [
    `${new Date().toLocaleTimeString()} — ${actor} opened archive view`,
  ]);

  useEffect(() => {
    if (paramTenant) {
      const resolved = resolveTenantParam(paramTenant);
      if (resolved) setTenant(resolved);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramTenant]);

  useEffect(() => {
    setAccessLog((prev) => {
      if (prev.length === 1 && prev[0].endsWith("opened archive view")) {
        return [`${new Date().toLocaleTimeString()} — ${actor} opened archive view`];
      }
      return prev;
    });
  }, [actor]);

  const cases = listCases();
  const inspectedCase: CaseFolder | null = inspectedCaseId
    ? cases.find((c) => c.id === inspectedCaseId) ?? null
    : null;

  const tenantOptions = useMemo(() => getTenantFilterOptions(), [tenants]);

  const rows = useMemo(
    () =>
      listMessages({
        tenant: tenant || undefined,
        channel: channel === "all" ? undefined : channel,
        text: q || undefined,
        legalHoldOnly: legalHoldOnly || undefined,
      }),
    [tenant, channel, q, legalHoldOnly, cases],
  );

  // Compute legal holds across the non-hold-filtered current corpus scope for KPI accuracy.
  const scopeBeforeHoldFilter = useMemo(
    () =>
      listMessages({
        tenant: tenant || undefined,
        channel: channel === "all" ? undefined : channel,
        text: q || undefined,
      }),
    [tenant, channel, q],
  );

  const legalHoldCount = useMemo(
    () => scopeBeforeHoldFilter.filter((m) => isMessageUnderLegalHold(m, cases)).length,
    [scopeBeforeHoldFilter, cases],
  );

  const tenantsInScope = useMemo(
    () => new Set(rows.map((r) => r.tenant)).size,
    [rows],
  );

  const pushAccessLog = (msg: string, shouldAudit = true) => {
    const line = `${new Date().toLocaleTimeString()} — ${actor}: ${msg}`;
    setAccessLog((l) => [line, ...l.slice(0, 19)]);
    if (shouldAudit) {
      recordAudit({
        action: "archive.access",
        target: "cross-tenant-archive",
        actor,
        detail: msg,
        severity: "info",
      });
    }
  };

  // Audit search queries cleanly without firing on every keystroke.
  useEffect(() => {
    const trimmed = q.trim();
    if (!trimmed) return;
    const timer = setTimeout(() => {
      pushAccessLog(
        `searched "${trimmed}"${tenant ? ` in ${tenant}` : ""}${channel !== "all" ? ` (${channel})` : ""}`,
        true,
      );
    }, 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const executeSelectionExport = (ids: string[], label: string, scopeNote: string) => {
    const res = exportSelection(ids, label, format, actor);
    if (!res.ok) {
      toast({
        title: "Nothing to export",
        description: "No messages in the current scope.",
        variant: "destructive",
      });
      return;
    }
    downloadText(res.content, res.filename, res.mime);
    // Store already recorded `archive.bundle.export`; update local log only.
    pushAccessLog(`exported sealed bundle ${res.bundleId} (${scopeNote}, ${format})`, false);
    toast({
      title: `Sealed bundle ${res.bundleId}`,
      description: `${res.count} message(s) · sha256:${res.seal.slice(0, 16)}… · ${res.filename}`,
    });
  };

  const executeCaseExport = (caseId: string, name: string) => {
    const res = exportCaseBundle(caseId, format, actor);
    if (!res.ok) {
      toast({
        title: "Export failed",
        description: `Case "${name}" contains no exportable messages.`,
        variant: "destructive",
      });
      return;
    }
    downloadText(res.content, res.filename, res.mime);
    // Store already recorded `archive.case.export`; update local log only.
    pushAccessLog(`exported case "${name}" (${res.bundleId}, ${format})`, false);
    toast({
      title: `Case sealed — ${res.bundleId}`,
      description: `${name}: ${res.count} message(s) · sha256:${res.seal.slice(0, 16)}…`,
    });
  };

  const handleCreateCase = () => {
    if (!canManageArchive) return;
    const clean = caseName.trim();
    if (!clean) return;
    if (rows.length === 0) {
      toast({
        title: "No messages in scope",
        description: "Broaden your search or filters before creating a case folder.",
        variant: "destructive",
      });
      return;
    }
    const created = createCase(clean, rows.map((r) => r.id), actor, true);
    if (!created) {
      toast({
        title: "Case creation failed",
        description: "Provide a case name and ensure at least one message is in scope.",
        variant: "destructive",
      });
      return;
    }
    // Store already recorded `archive.case.create`; update local log only.
    pushAccessLog(`created case folder "${created.name}" (${created.ids.length} msgs)`, false);
    toast({
      title: "Case folder created",
      description: `${created.name} — ${created.ids.length} message(s) placed under legal hold.`,
    });
    setCaseName("");
  };

  const cols: Column<ArchivedMsg>[] = [
    {
      key: "id",
      header: "Message",
      sortValue: (r) => r.id,
      cell: (r) => (
        <button
          type="button"
          className="text-start font-medium text-primary hover:underline"
          onClick={() => {
            setDetail(r);
            pushAccessLog(`opened message ${r.id} (${r.tenant})`, true);
          }}
        >
          <span className="font-mono text-xs">{r.id}</span>
          <span className="block text-[11px] font-normal text-muted-foreground">
            {r.tenant} · {r.campaign}
          </span>
        </button>
      ),
    },
    {
      key: "channel",
      header: "Channel",
      sortValue: (r) => r.channel,
      cell: (r) => (
        <Badge variant="outline" className="text-[10px] uppercase">
          {r.channel}
        </Badge>
      ),
    },
    {
      key: "to",
      header: "Recipient",
      sortValue: (r) => r.to,
      cell: (r) => <span className="font-mono text-xs">{r.to}</span>,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (r) => r.status,
      cell: (r) => (
        <StatusBadge tone={r.status === "delivered" ? "success" : "danger"}>
          {r.status}
        </StatusBadge>
      ),
    },
    {
      key: "hold",
      header: "Hold",
      sortValue: (r) => (isMessageUnderLegalHold(r, cases) ? 1 : 0),
      cell: (r) => {
        const held = isMessageUnderLegalHold(r, cases);
        return held ? (
          <StatusBadge tone="warning">Legal hold</StatusBadge>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        );
      },
    },
    {
      key: "sentAt",
      header: "Sent",
      sortValue: (r) => Date.parse(r.sentAt),
      cell: (r) => (
        <span className="text-xs text-muted-foreground tabular-nums">
          {new Date(r.sentAt).toLocaleString()}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      cell: (r) => (
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-xs"
          onClick={(ev) => {
            ev.stopPropagation();
            setDetail(r);
            pushAccessLog(`opened message ${r.id} (${r.tenant})`, true);
          }}
        >
          <Eye className="me-1 h-3.5 w-3.5" /> Inspect
        </Button>
      ),
    },
  ];

  const twoFactorMeta = useMemo(() => {
    if (!pending2FA) return { title: "", description: "", submitLabel: "Verify & continue" };
    switch (pending2FA.kind) {
      case "export_selection":
        return {
          title: "Verify PII bundle export",
          description: `Exporting ${pending2FA.scopeNote} as ${format.toUpperCase()} includes recipient addresses, consent receipts, and rendered message snapshots.`,
          submitLabel: "Verify & export",
        };
      case "export_case":
        return {
          title: `Export case "${pending2FA.caseName}"`,
          description: `Confirm 2FA to generate a deterministic SHA-256 sealed ${format.toUpperCase()} evidence bundle and record the seal on the case folder.`,
          submitLabel: "Verify & export",
        };
      case "toggle_hold":
        return {
          title: pending2FA.currentlyHeld ? "Release legal hold" : "Enable legal hold",
          description: pending2FA.currentlyHeld
            ? `Releasing the legal hold on "${pending2FA.caseName}" re-enables tenant-side purge policies once no other holds apply.`
            : `Enabling a legal hold on "${pending2FA.caseName}" blocks tenant-side purge for all messages in this case.`,
          submitLabel: pending2FA.currentlyHeld ? "Verify & release hold" : "Verify & enable hold",
        };
      case "delete_case":
        return {
          title: `Delete case "${pending2FA.caseName}"`,
          description: `This removes the case folder and its stored seal metadata. Underlying archive messages remain immutable.`,
          submitLabel: "Verify & delete",
        };
    }
  }, [pending2FA, format]);

  const activeHoldCases = cases.filter((c) => c.legalHold).length;

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  legalHoldCount > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    legalHoldCount > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {legalHoldCount > 0
                  ? `${legalHoldCount} message${legalHoldCount === 1 ? "" : "s"} under legal hold`
                  : `${rows.length} archived messages indexed`}
              </span>
              {!canManageArchive ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Cross-Tenant Message Archive
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Search sent communications across permitted prop firms, freeze e-discovery case folders under legal hold, and export deterministic SHA-256 sealed evidence bundles.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Select value={format} onValueChange={(v) => setFormat(v as BundleFormat)}>
              <SelectTrigger className="h-8 w-[168px] text-xs" aria-label="Export bundle format">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pdf">PDF evidence book</SelectItem>
                <SelectItem value="manifest">JSON manifest</SelectItem>
              </SelectContent>
            </Select>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            {canManageArchive ? (
              <Button
                size="sm"
                disabled={rows.length === 0}
                onClick={() =>
                  setPending2FA({
                    kind: "export_selection",
                    ids: rows.map((r) => r.id),
                    label: `search: ${tenant || "all tenants"}${q.trim() ? ` "${q.trim()}"` : ""}`,
                    scopeNote: `${rows.length} filtered message(s)`,
                  })
                }
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Export sealed bundle
              </Button>
            ) : null}
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Archive metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => setLegalHoldOnly(false)}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
              !legalHoldOnly ? "border-border/80" : "border-border/80 opacity-80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Messages in Scope</span>
              <Archive className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {rows.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {legalHoldOnly ? "Filtered to legal holds only" : "Matching current filters"}
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Tenants in Scope</span>
              <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {tenantsInScope}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Of {tenantOptions.length} permitted tenants
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Case Folders</span>
              <FolderLock className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {cases.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {activeHoldCases} active legal hold{activeHoldCases === 1 ? "" : "s"}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setLegalHoldOnly((prev) => !prev)}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-amber-500/50 hover:bg-muted/30",
              legalHoldOnly ? "border-amber-500 ring-1 ring-amber-500/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Messages on Legal Hold</span>
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {legalHoldCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {legalHoldOnly ? "Click to show all messages" : "Click to filter held traffic"}
            </p>
          </button>
        </section>

        {/* Access audit banner */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
          <div className="flex min-w-0 items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
            <span className="font-medium">Strict e-discovery audit active:</span>
            <span className="truncate font-mono text-[11px]">{accessLog[0]}</span>
          </div>
          {can(["*", "platform.audit.read"], user) ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-[11px] text-amber-950 hover:bg-amber-500/20 dark:text-amber-200"
              onClick={() => navigate("platform-audit")}
            >
              Open Platform Audit
            </Button>
          ) : null}
        </div>

        {/* Filters & Case Creation Toolbar */}
        <Card>
          <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <Select
                value={tenant || "all"}
                onValueChange={(v) => {
                  const next = v === "all" ? "" : v;
                  setTenant(next);
                  pushAccessLog(`filtered tenant=${next || "all"}`, true);
                }}
              >
                <SelectTrigger className="h-9 w-full sm:w-[190px]" aria-label="Filter by tenant">
                  <SelectValue placeholder="All permitted tenants" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All tenants (permitted)</SelectItem>
                  {tenantOptions.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={channel} onValueChange={setChannel}>
                <SelectTrigger className="h-9 w-full sm:w-[140px]" aria-label="Filter by channel">
                  <SelectValue placeholder="All channels" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All channels</SelectItem>
                  <SelectItem value="email">Email</SelectItem>
                  <SelectItem value="sms">SMS</SelectItem>
                  <SelectItem value="push">Push</SelectItem>
                </SelectContent>
              </Select>

              <div className="relative min-w-0 flex-1 sm:min-w-[200px]">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search recipient, campaign, ID, or body…"
                  className="h-9 ps-8 text-xs"
                />
              </div>

              <Button
                size="sm"
                variant={legalHoldOnly ? "default" : "outline"}
                className="h-9 gap-1.5 text-xs whitespace-nowrap"
                onClick={() => setLegalHoldOnly((prev) => !prev)}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Legal Hold Only
              </Button>
            </div>

            {canManageArchive ? (
              <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                <Input
                  value={caseName}
                  onChange={(e) => setCaseName(e.target.value)}
                  placeholder="New case folder name…"
                  className="h-9 w-full text-xs sm:w-[200px]"
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 gap-1.5 text-xs whitespace-nowrap"
                  disabled={!caseName.trim() || rows.length === 0}
                  onClick={handleCreateCase}
                >
                  <FolderLock className="h-3.5 w-3.5" />
                  Create case ({rows.length})
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Main Archive Table */}
        <Card>
          <CardContent className="p-4">
            <div className="overflow-x-auto">
              <DataTable
                columns={cols}
                data={rows}
                rowKey={(r) => r.id}
                pageSize={10}
                onRowClick={(r) => {
                  setDetail(r);
                  pushAccessLog(`opened message ${r.id} (${r.tenant})`, true);
                }}
                emptyTitle="No archived messages match"
                emptyDescription="Adjust the tenant, channel, legal hold, or search filters."
              />
            </div>
          </CardContent>
        </Card>

        {/* Case Folders Section */}
        {cases.length > 0 ? (
          <Card>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium">
                  e-Discovery Case Folders ({cases.length})
                </span>
                <span className="text-[11px] text-muted-foreground">
                  Legal hold prevents tenant-side purge until released with 2FA.
                </span>
              </div>
            </CardHeader>
            <CardContent className="divide-y divide-border/70">
              {cases.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setInspectedCaseId(c.id)}
                        className="text-start text-sm font-medium text-foreground hover:text-primary hover:underline"
                      >
                        {c.name}
                      </button>
                      <StatusBadge tone={c.legalHold ? "warning" : "muted"}>
                        {c.legalHold ? "Legal Hold" : "No Hold"}
                      </StatusBadge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {c.ids.length} message{c.ids.length === 1 ? "" : "s"} · created by {c.createdBy} ·{" "}
                      {new Date(c.createdAt).toLocaleDateString()}
                    </p>
                    {c.sealed ? (
                      <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          sealed {c.sealed.format.toUpperCase()} ·{" "}
                          <code className="font-mono">sha256:{c.sealed.seal.slice(0, 12)}…</code> ·{" "}
                          {c.sealed.bundleId} · {new Date(c.sealed.at).toLocaleString()}
                        </span>
                      </p>
                    ) : (
                      <p className="text-[11px] text-muted-foreground">Not yet exported</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setInspectedCaseId(c.id)}
                    >
                      Inspect
                    </Button>
                    {canManageArchive ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-xs"
                          onClick={() =>
                            setPending2FA({
                              kind: "export_case",
                              caseId: c.id,
                              caseName: c.name,
                            })
                          }
                        >
                          <Download className="me-1 h-3 w-3" /> Export ({format.toUpperCase()})
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs"
                          onClick={() =>
                            setPending2FA({
                              kind: "toggle_hold",
                              caseId: c.id,
                              caseName: c.name,
                              currentlyHeld: Boolean(c.legalHold),
                            })
                          }
                        >
                          {c.legalHold ? (
                            <Unlock className="me-1 h-3 w-3" />
                          ) : (
                            <Lock className="me-1 h-3 w-3" />
                          )}
                          {c.legalHold ? "Release" : "Hold"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                          onClick={() =>
                            setPending2FA({
                              kind: "delete_case",
                              caseId: c.id,
                              caseName: c.name,
                            })
                          }
                          aria-label={`Delete case ${c.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    ) : null}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : null}
      </PageContent>

      {/* Message Detail Sheet */}
      <Sheet open={detail !== null} onOpenChange={(o) => { if (!o) setDetail(null); }}>
        <SheetContent size="xl">
          <SheetHeader>
            <div className="flex flex-wrap items-center gap-2">
              <SheetTitle className="font-mono text-base">
                {detail?.id} ({detail?.tenant})
              </SheetTitle>
              {detail ? (
                <DrawerCopyButton
                  value={detail.id}
                  label="Copy ID"
                  toastTitle="Message ID copied"
                  variant="ghost"
                  className="h-6 px-1.5 text-[10px]"
                />
              ) : null}
            </div>
            <SheetDescription>
              Rendered message snapshot, consent receipt (N10), and campaign approval trail (N6).
            </SheetDescription>
          </SheetHeader>
          {detail ? (
            <>
              <SheetBody className="space-y-3 text-xs">
              <div className="rounded-lg border bg-card p-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-foreground">{detail.tenant}</span>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge tone={detail.status === "delivered" ? "success" : "danger"}>
                      {detail.status}
                    </StatusBadge>
                    {isMessageUnderLegalHold(detail, cases) ? (
                      <StatusBadge tone="warning">Legal hold</StatusBadge>
                    ) : null}
                  </div>
                </div>
                <p className="text-muted-foreground">
                  Campaign: {detail.campaign} · Snapshot: <code className="font-mono">{detail.snapshot}</code>
                </p>
                <p className="text-muted-foreground">
                  Recipient: <code className="font-mono">{detail.to}</code> · Channel: {detail.channel.toUpperCase()} · Sent {new Date(detail.sentAt).toLocaleString()}
                </p>
                {isMessageUnderLegalHold(detail, cases) ? (
                  <p className="text-amber-700 dark:text-amber-400">
                    Under legal hold — tenant-side purge is blocked.
                  </p>
                ) : null}
              </div>

              <div className="rounded-lg border bg-card p-3 space-y-1.5">
                <p className="font-semibold text-foreground">Rendered snapshot (as sent)</p>
                <pre className="whitespace-pre-wrap rounded-md bg-muted p-2.5 font-mono text-[11px] leading-relaxed">
                  {detail.body}
                </pre>
              </div>

              <div className="rounded-lg border bg-card p-3 space-y-1.5">
                <p className="font-semibold text-foreground">Included in sealed export bundle</p>
                <ul className="list-disc space-y-1 ps-4 text-muted-foreground">
                  <li>
                    Consent receipt (N10): <code className="font-mono text-foreground">{detail.consentRef}</code>
                  </li>
                  <li>
                    Campaign approval trail (N6): <code className="font-mono text-foreground">{detail.approvalRef}</code>
                  </li>
                  <li>Delivery timeline, SHA-256 deterministic seal, and hold state</li>
                </ul>
              </div>

              </SheetBody>

              <SheetFooter className="sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setDetail(null)}>
                  Close
                </Button>
                {canManageArchive ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setPending2FA({
                        kind: "export_selection",
                        ids: [detail.id],
                        label: `message ${detail.id}`,
                        scopeNote: `1 message (${detail.id})`,
                      })
                    }
                  >
                    <Download className="me-1.5 h-3.5 w-3.5" />
                    Export this message ({format.toUpperCase()})
                  </Button>
                ) : null}
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Case Inspector Sheet */}
      <Sheet open={inspectedCase !== null} onOpenChange={(o) => { if (!o) setInspectedCaseId(null); }}>
        <SheetContent size="lg">
          <SheetHeader>
            <div className="flex flex-wrap items-center gap-2">
              <SheetTitle className="flex flex-wrap items-center gap-2">
                <FolderLock className="h-4 w-4 text-primary" />
                <span>{inspectedCase?.name}</span>
              </SheetTitle>
              {inspectedCase ? (
                <DrawerCopyButton
                  value={inspectedCase.id}
                  label="Copy Case ID"
                  toastTitle="Case ID copied"
                  variant="ghost"
                  className="h-6 px-1.5 text-[10px]"
                />
              ) : null}
            </div>
            <SheetDescription>
              Case folder evidence scope, seal history, and legal-hold controls.
            </SheetDescription>
          </SheetHeader>
          {inspectedCase ? (
            <>
              <SheetBody className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-lg border bg-card p-3">
                <div>
                  <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Hold Status</Label>
                  <div className="mt-1">
                    <StatusBadge tone={inspectedCase.legalHold ? "warning" : "muted"}>
                      {inspectedCase.legalHold ? "Legal Hold Active" : "No Hold"}
                    </StatusBadge>
                  </div>
                </div>
                <div>
                  <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Messages</Label>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
                    {inspectedCase.ids.length}
                  </p>
                </div>
                <div>
                  <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Created By</Label>
                  <p className="mt-1 font-medium">{inspectedCase.createdBy}</p>
                </div>
                <div>
                  <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Created</Label>
                  <p className="mt-1 tabular-nums">{new Date(inspectedCase.createdAt).toLocaleDateString()}</p>
                </div>
              </div>

              <div className="rounded-lg border bg-card p-3 space-y-1.5">
                <p className="font-semibold text-foreground">Latest Seal</p>
                {inspectedCase.sealed ? (
                  <div className="space-y-1 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                    <p>Bundle: {inspectedCase.sealed.bundleId} ({inspectedCase.sealed.format.toUpperCase()})</p>
                    <p className="break-all">SHA-256: {inspectedCase.sealed.seal}</p>
                    <p className="text-muted-foreground">
                      {new Date(inspectedCase.sealed.at).toLocaleString()} · {inspectedCase.sealed.bytes.toLocaleString()} bytes
                    </p>
                  </div>
                ) : (
                  <p className="text-muted-foreground">Not exported yet. Export to record a deterministic seal.</p>
                )}
              </div>

              <div className="rounded-lg border bg-card p-3 space-y-2">
                <p className="font-semibold text-foreground">Frozen Scope ({inspectedCase.ids.length})</p>
                <div className="max-h-56 space-y-1.5 overflow-y-auto pe-1">
                  {inspectedCase.ids.map((id) => {
                    const m = getMessage(id);
                    return (
                      <div
                        key={id}
                        className="flex items-center justify-between gap-2 rounded border bg-muted/30 px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-medium">{id}</span>
                          {m ? (
                            <span className="ms-2 text-muted-foreground">
                              {m.tenant} · {m.channel} · {m.to}
                            </span>
                          ) : null}
                        </div>
                        {m ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-2 text-[11px]"
                            onClick={() => {
                              setInspectedCaseId(null);
                              setDetail(m);
                            }}
                          >
                            View
                          </Button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>

              </SheetBody>

              <SheetFooter className="flex-wrap sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setInspectedCaseId(null)}>
                  Close
                </Button>
                {canManageArchive ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setPending2FA({
                          kind: "export_case",
                          caseId: inspectedCase.id,
                          caseName: inspectedCase.name,
                        })
                      }
                    >
                      <Download className="me-1.5 h-3.5 w-3.5" /> Export {format.toUpperCase()}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setPending2FA({
                          kind: "toggle_hold",
                          caseId: inspectedCase.id,
                          caseName: inspectedCase.name,
                          currentlyHeld: Boolean(inspectedCase.legalHold),
                        })
                      }
                    >
                      {inspectedCase.legalHold ? (
                        <Unlock className="me-1.5 h-3.5 w-3.5" />
                      ) : (
                        <Lock className="me-1.5 h-3.5 w-3.5" />
                      )}
                      {inspectedCase.legalHold ? "Release Hold" : "Enable Hold"}
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() =>
                        setPending2FA({
                          kind: "delete_case",
                          caseId: inspectedCase.id,
                          caseName: inspectedCase.name,
                        })
                      }
                    >
                      <Trash2 className="me-1.5 h-3.5 w-3.5" /> Delete Case
                    </Button>
                  </div>
                ) : null}
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Shared 2FA Step-Up Dialog */}
      <TwoFactorDialog
        open={pending2FA !== null}
        onOpenChange={(o) => { if (!o) setPending2FA(null); }}
        title={twoFactorMeta.title}
        description={twoFactorMeta.description}
        submitLabel={twoFactorMeta.submitLabel}
        onVerify={(code) => {
          if (code === "000000") return Promise.reject(new Error("Invalid code. Please try again."));
          if (!pending2FA) return undefined;
          if (pending2FA.kind === "export_selection") {
            executeSelectionExport(pending2FA.ids, pending2FA.label, pending2FA.scopeNote);
          } else if (pending2FA.kind === "export_case") {
            executeCaseExport(pending2FA.caseId, pending2FA.caseName);
          } else if (pending2FA.kind === "toggle_hold") {
            const updated = toggleCaseLegalHold(pending2FA.caseId, actor);
            if (updated) {
              pushAccessLog(
                `${updated.legalHold ? "enabled" : "released"} legal hold on case "${updated.name}"`,
                false,
              );
              toast({
                title: updated.legalHold ? "Legal hold enabled" : "Legal hold released",
                description: `${updated.name} updated and recorded in the platform audit trail.`,
              });
            }
          } else if (pending2FA.kind === "delete_case") {
            const ok = deleteCase(pending2FA.caseId, actor);
            if (ok) {
              if (inspectedCaseId === pending2FA.caseId) setInspectedCaseId(null);
              pushAccessLog(`deleted case folder "${pending2FA.caseName}"`, false);
              toast({
                title: "Case folder deleted",
                description: `${pending2FA.caseName} removed. Underlying archive messages remain immutable.`,
              });
            }
          }
          setPending2FA(null);
          return undefined;
        }}
      />
    </Page>
  );
}
