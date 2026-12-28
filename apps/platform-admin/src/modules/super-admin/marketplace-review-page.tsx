"use client";
/**
 * N15 — Marketplace App Review Pipeline — Terra Operations Control Plane.
 *
 * Submission detail drawer with manifest diff, sandbox test checklist,
 * security questionnaire, staged rollout percentage, controlled notes textarea
 * (synced per submission via `key={detail.id}`), and rollback guard
 * (enabled only when `published` / `suspended` AND `publishedVersion !== version`).
 *
 * Revoke & Suspend route through two-operator `SensitiveActionDialog`
 * maker-checker approvals via `pillar6-approvals.ts`. No nested Sheet+AlertDialog.
 */
import { useMemo, useState } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  Plug,
  FileDiff,
  FlaskConical,
  ShieldQuestion,
  Gauge,
  RotateCcw,
  Ban,
  Download,
  Lock,
  Sparkles,
  CheckCircle2,
  Clock,
  AlertTriangle,
} from "lucide-react";
import {
  useMarketplace,
  publishMarketplaceApp,
  needsInfoMarketplaceApp,
  rollbackMarketplaceApp,
  applyRolloutMarketplaceApp,
  applySecurityVerdictMarketplaceApp,
  applyNotesMarketplaceApp,
  applySandboxRerunMarketplaceApp,
  type Sub,
  type State,
  type DiffKind,
  type Verdict,
  type TestStatus,
} from "@/lib/platform/marketplace-store";

const ROLLOUT_STEPS = [5, 10, 25, 50, 100];

function canRollback(r: Sub): boolean {
  return (
    (r.state === "published" || r.state === "suspended") &&
    Boolean(r.publishedVersion) &&
    r.publishedVersion !== r.version
  );
}

/** Controlled reviewer note textarea keyed by submission id so state never goes stale. */
function ReviewerNotesEditor({
  appId,
  initialNotes,
  disabled,
}: {
  appId: string;
  initialNotes: string;
  disabled: boolean;
}) {
  const [draft, setDraft] = useState(initialNotes);
  return (
    <div className="space-y-2 pt-2">
      <Textarea
        className="text-xs"
        placeholder="Reviewer note / publisher communication"
        value={draft}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (!disabled && draft !== initialNotes) {
            applyNotesMarketplaceApp(appId, draft);
          }
        }}
      />
      {!disabled && draft !== initialNotes ? (
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-[11px]"
            onClick={() => {
              applyNotesMarketplaceApp(appId, draft);
              toast({ title: "Note saved", description: "Reviewer communication persisted." });
            }}
          >
            Save note
          </Button>
        </div>
      ) : null}
    </div>
  );
}

type MarketplaceSensitiveAction =
  | { kind: "revoke"; sub: Sub }
  | { kind: "suspend"; sub: Sub }
  | null;

export function MarketplaceReviewPage() {
  const { navigate, user } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const actorName = user?.name ?? "Console operator";

  const rows = useMarketplace();
  const [detailId, setDetailId] = useState<string | null>(null);
  const [tab, setTab] = useState("manifest");
  const [act, setAct] = useState<{ r: Sub; next: "published" | "needs_info" } | null>(null);
  const [msg, setMsg] = useState("");
  const [rollout, setRollout] = useState("25");
  const [rollbackTarget, setRollbackTarget] = useState<Sub | null>(null);
  const [sensitiveAction, setSensitiveAction] = useState<MarketplaceSensitiveAction>(null);
  const [retest, setRetest] = useState<string | null>(null);

  const detail = useMemo(() => rows.find((r) => r.id === detailId) ?? null, [rows, detailId]);
  const selected = act?.r ? rows.find((r) => r.id === act.r.id) ?? act.r : null;
  const gateResult = selected ? gate(selected) : { ok: false, reasons: [] };

  const counts = (s: State) => rows.filter((r) => r.state === s).length;
  const pendingReviewCount = counts("submitted") + counts("in_review");
  const blockedCount = rows.filter((r) => r.state !== "published" && r.state !== "revoked" && !gate(r).ok).length;

  // Close sheet before opening AlertDialog / SensitiveActionDialog (no nested modals)
  const openSensitiveFromAnywhere = (action: NonNullable<MarketplaceSensitiveAction>) => {
    if (isReadOnly) return;
    setDetailId(null);
    setSensitiveAction(action);
  };

  const openRollbackFromAnywhere = (sub: Sub) => {
    if (isReadOnly || !canRollback(sub)) return;
    setDetailId(null);
    setRollbackTarget(sub);
  };

  const handleExportCsv = () => {
    recordAudit({
      actor: actorName,
      action: "marketplace.exported",
      target: "marketplace-review",
      severity: "info",
      detail: `Exported ${rows.length} marketplace review submission(s) as CSV.`,
    });
    exportToCsv(
      rows,
      [
        { key: "id", header: "ID", value: (r) => r.id },
        { key: "app", header: "App", value: (r) => r.app },
        { key: "publisher", header: "Publisher", value: (r) => r.publisher },
        { key: "version", header: "Version", value: (r) => r.version },
        { key: "publishedVersion", header: "Published Version", value: (r) => r.publishedVersion },
        { key: "state", header: "State", value: (r) => r.state },
        { key: "rollout", header: "Rollout (%)", value: (r) => r.rollout },
        { key: "perms", header: "Scopes", value: (r) => r.perms.join("; ") },
      ],
      `marketplace-review-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const cols: Column<Sub>[] = [
    {
      key: "app",
      header: "App",
      sortValue: (r) => r.app,
      cell: (r) => (
        <button
          type="button"
          className="text-start font-medium text-primary hover:underline"
          onClick={() => {
            setDetailId(r.id);
            setTab("manifest");
          }}
        >
          {r.app}
          <span className="block text-[10px] font-normal text-muted-foreground">
            {r.publisher} · v{r.version}
            {r.publishedVersion ? ` · published v${r.publishedVersion}` : " · unpublished"}
          </span>
        </button>
      ),
    },
    {
      key: "perms",
      header: "Scopes requested",
      sortValue: (r) => r.perms.length,
      cell: (r) => <span className="font-mono text-[10px]">{r.perms.join(", ")}</span>,
    },
    {
      key: "state",
      header: "State",
      sortValue: (r) => r.state,
      cell: (r) => <StatusBadge tone={stateTone(r.state)}>{r.state.replace("_", " ")}</StatusBadge>,
    },
    {
      key: "gate",
      header: "Review gate",
      sortValue: (r) => (gate(r).ok ? 1 : 0),
      cell: (r) => {
        const g = gate(r);
        return g.ok ? (
          <StatusBadge tone="success">clear</StatusBadge>
        ) : (
          <span className="text-[10px] text-muted-foreground">
            {g.reasons[0]}
            {g.reasons.length > 1 ? ` +${g.reasons.length - 1}` : ""}
          </span>
        );
      },
    },
    {
      key: "rollout",
      header: "Rollout",
      numeric: true,
      sortValue: (r) => r.rollout,
      cell: (r) => (
        <span className={cn("font-mono text-xs tabular-nums", r.rollout >= 100 && "text-emerald-700 dark:text-emerald-400")}>
          {r.rollout}%
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-end",
      cell: (r) => {
        const rollbackAllowed = canRollback(r);
        return (
          <div className="flex flex-wrap justify-end gap-1" onClick={(e) => e.stopPropagation()}>
            <Button
              size="sm"
              variant="ghost"
              className="h-6 text-[10px]"
              onClick={() => {
                setDetailId(r.id);
                setTab("manifest");
              }}
            >
              Detail
            </Button>
            {!isReadOnly ? (
              <>
                {r.state !== "published" && r.state !== "revoked" && (
                  <Button
                    size="sm"
                    className="h-6 text-[10px]"
                    onClick={() => {
                      setAct({ r, next: "published" });
                      setMsg("");
                      setRollout(String(r.rollout || 25));
                    }}
                  >
                    Publish
                  </Button>
                )}
                {r.state === "submitted" && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-6 text-[10px]"
                    onClick={() => {
                      setAct({ r, next: "needs_info" });
                      setMsg("");
                    }}
                  >
                    Needs info
                  </Button>
                )}
                {r.state === "published" && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-6 text-[10px]"
                      onClick={() => openSensitiveFromAnywhere({ kind: "suspend", sub: r })}
                    >
                      Suspend
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-6 text-[10px] text-destructive"
                      onClick={() => openSensitiveFromAnywhere({ kind: "revoke", sub: r })}
                    >
                      <Ban className="me-1 h-3 w-3" />Revoke
                    </Button>
                  </>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 text-[10px]"
                  disabled={!rollbackAllowed}
                  title={
                    rollbackAllowed
                      ? `Roll back from v${r.version} to v${r.publishedVersion}`
                      : "Rollback requires published/suspended state with a prior published version"
                  }
                  onClick={() => openRollbackFromAnywhere(r)}
                >
                  <RotateCcw className="me-1 h-3 w-3" />
                  Rollback
                </Button>
              </>
            ) : null}
          </div>
        );
      },
    },
  ];

  return (
    <Page>
      <PageContent>
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  blockedCount > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    blockedCount > 0 ? "bg-amber-600 dark:bg-amber-400" : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {pendingReviewCount} awaiting review · {counts("published")} published
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Marketplace App Review Pipeline
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Manifest diff inspection, sandbox test checklists, security questionnaires, staged rollouts, and audited revocation.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExportCsv}
              disabled={rows.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("integrations")}
            >
              <Plug className="h-3.5 w-3.5" aria-hidden="true" /> Integrations
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Marketplace review metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Submitted</span>
              <Clock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {counts("submitted")}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">New versions queued</p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">In Review</span>
              <FlaskConical className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {counts("in_review")}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Sandbox &amp; security checks active</p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Needs Info / Blocked</span>
              <AlertTriangle className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p
              className={cn(
                "mt-2 text-2xl font-semibold tracking-tight tabular-nums",
                counts("needs_info") > 0 || blockedCount > 0
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-foreground",
              )}
            >
              {counts("needs_info")}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              {blockedCount} failing publish gate
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Published</span>
              <CheckCircle2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-emerald-700 dark:text-emerald-400">
              {counts("published")}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              {counts("suspended")} suspended · {counts("revoked")} revoked
            </p>
          </div>
        </section>

        <DataTable
          columns={cols}
          data={rows}
          rowKey={(r) => r.id}
          onRowClick={(r) => {
            setDetailId(r.id);
            setTab("manifest");
          }}
          pageSize={8}
          searchableText={(r) => `${r.app} ${r.publisher} ${r.state}`}
          emptyTitle="No marketplace submissions found."
        />
      </PageContent>

      {/* ── Submission detail Sheet (no nested AlertDialog/Dialog inside) ─── */}
      <Sheet open={!!detail} onOpenChange={(o) => !o && setDetailId(null)}>
        <SheetContent size="2xl">
          {detail && (
            <>
              <SheetHeader>
                <SheetTitle>
                  {detail.app} <span className="text-muted-foreground">v{detail.version}</span>
                </SheetTitle>
                <SheetDescription>
                  {detail.publisher} · {detail.state.replace("_", " ")} ·{" "}
                  {detail.publishedVersion ? `published v${detail.publishedVersion}` : "no published version"}
                </SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <StatusBadge tone={stateTone(detail.state)}>{detail.state.replace("_", " ")}</StatusBadge>
                {gate(detail).ok ? (
                  <StatusBadge tone="success">gate clear</StatusBadge>
                ) : (
                  <StatusBadge tone="warning">gate blocked</StatusBadge>
                )}
                <StatusBadge tone="info">rollout {detail.rollout}%</StatusBadge>
              </div>

              <Tabs value={tab} onValueChange={setTab}>
                <TabsList className="flex flex-wrap justify-start">
                  <TabsTrigger value="manifest">
                    <FileDiff className="me-1 h-3 w-3" />Manifest diff
                  </TabsTrigger>
                  <TabsTrigger value="sandbox">
                    <FlaskConical className="me-1 h-3 w-3" />Sandbox
                  </TabsTrigger>
                  <TabsTrigger value="security">
                    <ShieldQuestion className="me-1 h-3 w-3" />Security
                  </TabsTrigger>
                  <TabsTrigger value="rollout">
                    <Gauge className="me-1 h-3 w-3" />Rollout
                  </TabsTrigger>
                  <TabsTrigger value="activity">Activity</TabsTrigger>
                </TabsList>

                {/* Manifest diff */}
                <TabsContent value="manifest" className="mt-3 space-y-3">
                  <Card>
                    <CardContent className="space-y-1 p-3 text-xs">
                      <p className="mb-2 font-semibold">
                        Incoming manifest vs published {detail.publishedVersion || "—"} (AC: diff surfaced before publish)
                      </p>
                      {detail.manifest.map((d) => (
                        <div key={d.key} className="grid grid-cols-[1fr_auto] items-start gap-2 rounded border px-2 py-1.5">
                          <div>
                            <code className="text-[11px]">{d.key}</code>
                            <div className="mt-0.5 flex flex-wrap gap-2 text-[10px] text-muted-foreground">
                              {d.prev !== undefined && <span>− {d.prev}</span>}
                              {d.next !== undefined && <span>+ {d.next}</span>}
                            </div>
                          </div>
                          <StatusBadge tone={diffTone(d.kind)}>{d.kind}</StatusBadge>
                        </div>
                      ))}
                      <p className="pt-1 text-[10px] text-muted-foreground">
                        Scope changes on publish are versioned &amp; audit-logged.
                      </p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="p-3 text-xs">
                      <p className="mb-2 font-semibold">Scopes requested</p>
                      <div className="flex flex-wrap gap-1">
                        {detail.perms.map((p) => (
                          <code key={p} className="rounded bg-muted px-1.5 py-0.5 text-[10px]">{p}</code>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                </TabsContent>

                {/* Sandbox checklist */}
                <TabsContent value="sandbox" className="mt-3 space-y-3">
                  <Card>
                    <CardContent className="space-y-2 p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <p className="font-semibold">Sandbox test checklist</p>
                        {!isReadOnly ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[10px]"
                            onClick={() => {
                              setRetest(detail.id);
                              setTimeout(() => {
                                applySandboxRerunMarketplaceApp(detail.id, actorName);
                                setRetest(null);
                                toast({ title: "Sandbox re-run complete", description: "All checks now pass." });
                              }, 700);
                            }}
                            disabled={retest === detail.id}
                          >
                            <FlaskConical className="me-1 h-3 w-3" />
                            {retest === detail.id ? "Running…" : "Re-run all"}
                          </Button>
                        ) : null}
                      </div>
                      {detail.sandbox.map((t) => (
                        <div key={t.id} className="flex items-center justify-between rounded border px-2 py-1.5">
                          <span>{t.name}</span>
                          <span className="flex items-center gap-2">
                            <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                              {t.ms ? `${t.ms}ms` : "—"}
                            </span>
                            <StatusBadge tone={testTone(t.status)}>{t.status}</StatusBadge>
                          </span>
                        </div>
                      ))}
                      <p className="text-[10px] text-muted-foreground">
                        Suite runs against the sandbox tenant used by the Marketing API playground.
                      </p>
                    </CardContent>
                  </Card>
                </TabsContent>

                {/* Security questionnaire */}
                <TabsContent value="security" className="mt-3 space-y-3">
                  <Card>
                    <CardContent className="space-y-2 p-3 text-xs">
                      <p className="font-semibold">Security questionnaire</p>
                      {detail.security.map((q) => (
                        <div key={q.id} className="rounded border p-2">
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-medium">{q.q}</p>
                            <StatusBadge tone={verdictTone(q.verdict)}>{q.verdict}</StatusBadge>
                          </div>
                          <p className="mt-1 text-[11px] text-muted-foreground">{q.a}</p>
                          {!isReadOnly ? (
                            <div className="mt-1.5 flex gap-1">
                              {(["pass", "fail", "pending"] as Verdict[]).map((v) => (
                                <Button
                                  key={v}
                                  size="sm"
                                  variant={q.verdict === v ? "default" : "outline"}
                                  className="h-6 text-[10px]"
                                  onClick={() => applySecurityVerdictMarketplaceApp(detail.id, q.id, v, actorName)}
                                >
                                  {v}
                                </Button>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                </TabsContent>

                {/* Staged rollout + revoke */}
                <TabsContent value="rollout" className="mt-3 space-y-3">
                  <Card>
                    <CardContent className="space-y-3 p-3 text-xs">
                      <p className="font-semibold">Staged rollout percentage</p>
                      <div className="flex items-center gap-3">
                        <Progress value={detail.rollout} className="flex-1" />
                        <span className="w-10 text-end font-semibold tabular-nums">{detail.rollout}%</span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {ROLLOUT_STEPS.map((pct) => (
                          <Button
                            key={pct}
                            size="sm"
                            variant={detail.rollout === pct ? "default" : "outline"}
                            className="h-7 text-[10px] tabular-nums"
                            disabled={isReadOnly || detail.state !== "published"}
                            onClick={() => {
                              applyRolloutMarketplaceApp(detail.id, pct, actorName);
                              toast({ title: `Rollout ${pct}%`, description: `${detail.app} ramp updated (audited).` });
                            }}
                          >
                            {pct}%
                          </Button>
                        ))}
                        {detail.state !== "published" && (
                          <span className="self-center text-[10px] text-muted-foreground">Publish before ramping.</span>
                        )}
                      </div>
                      <div>
                        <p className="mb-1 font-semibold">Ramp schedule</p>
                        <ol className="ms-4 list-decimal space-y-0.5 text-[11px] text-muted-foreground">
                          {detail.ramp.map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ol>
                      </div>
                      {!isReadOnly ? (
                        <div className="flex flex-wrap items-center gap-2 border-t pt-2">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[10px] text-destructive"
                            disabled={detail.state !== "published"}
                            onClick={() => openSensitiveFromAnywhere({ kind: "revoke", sub: detail })}
                          >
                            <Ban className="me-1 h-3 w-3" />Revoke app
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[10px]"
                            disabled={!canRollback(detail)}
                            onClick={() => openRollbackFromAnywhere(detail)}
                          >
                            <RotateCcw className="me-1 h-3 w-3" />Rollback
                          </Button>
                          <span className="self-center text-[10px] text-muted-foreground">
                            Revocation requires two-operator approval and uninstalls across all tenants.
                          </span>
                        </div>
                      ) : null}
                    </CardContent>
                  </Card>
                </TabsContent>

                {/* Activity */}
                <TabsContent value="activity" className="mt-3">
                  <Card>
                    <CardContent className="space-y-1.5 p-3 text-xs">
                      {detail.history.map((h, i) => (
                        <div key={i} className="rounded border px-2 py-1.5">
                          <p className="text-[10px] text-muted-foreground">
                            {h.at} · {h.actor}
                          </p>
                          <p>{h.note}</p>
                        </div>
                      ))}
                      <ReviewerNotesEditor
                        key={detail.id}
                        appId={detail.id}
                        initialNotes={detail.notes}
                        disabled={isReadOnly}
                      />
                    </CardContent>
                  </Card>
                </TabsContent>
              </Tabs>
              </SheetBody>
              <SheetFooter className="sm:justify-between">
                <span className="text-[11px] text-muted-foreground">
                  {gate(detail).ok ? "All publish gates cleared" : "Publish gate blocked — review checks"}
                  {" · "}Rollout {detail.rollout}%
                </span>
                <Button variant="outline" size="sm" onClick={() => setDetailId(null)}>
                  Close
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* ── State transition (publish / needs-info) ─────── */}
      <Dialog open={!!act} onOpenChange={(o) => !o && setAct(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {act?.next === "published" ? "Publish" : "Request info"} — {act?.r.app}
            </DialogTitle>
            <DialogDescription>
              {act?.next === "published"
                ? `Publish gate: ${gateResult.ok ? "clear" : `blocked — ${gateResult.reasons.join("; ")}`}. Publish applies a staged rollout (${rollout}%) and versions any scope change.`
                : "Review checklist: permissions requested, data handling, webhook endpoints verified. Add note (audited)."}
            </DialogDescription>
          </DialogHeader>
          {act?.next === "published" && (
            <div className="flex items-center gap-3 text-xs">
              <label htmlFor="rollout-select" className="font-medium">Staged rollout</label>
              <Select value={rollout} onValueChange={setRollout}>
                <SelectTrigger id="rollout-select" className="h-8 w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLLOUT_STEPS.map((p) => (
                    <SelectItem key={p} value={String(p)}>
                      {p}%
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <Textarea value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Reviewer note / publisher communication" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setAct(null)}>
              Cancel
            </Button>
            <Button
              disabled={!!(act?.next === "published" && selected && !gateResult.ok)}
              onClick={() => {
                if (!act || !selected) return;
                const pct = act.next === "published" ? Number(rollout) : selected.rollout;
                if (act.next === "published") {
                  publishMarketplaceApp(selected.id, pct, msg, actorName);
                } else {
                  needsInfoMarketplaceApp(selected.id, msg, actorName);
                }
                toast({
                  title: "Updated",
                  description: `${selected.app} is now ${act.next.replace("_", " ")}${act.next === "published" ? ` (${pct}% rollout)` : ""}.`,
                });
                setAct(null);
              }}
            >
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Maker-checker: Revoke / Suspend ───────────────────────── */}
      {sensitiveAction ? (
        <SensitiveActionDialog
          open
          onOpenChange={(open) => {
            if (!open) setSensitiveAction(null);
          }}
          actionKey={
            sensitiveAction.kind === "revoke"
              ? "marketplace.revoke"
              : "marketplace.suspend"
          }
          title={
            sensitiveAction.kind === "revoke"
              ? `Revoke ${sensitiveAction.sub.app}?`
              : `Suspend ${sensitiveAction.sub.app}?`
          }
          consequence={
            sensitiveAction.kind === "revoke"
              ? "Uninstalls the app for every tenant, cuts all scopes, and disables webhooks until full re-review."
              : "Temporarily disables the app pending security or operational review."
          }
          blastRadius={[
            `Scopes affected: ${sensitiveAction.sub.perms.join(", ")}`,
            `Current rollout: ${sensitiveAction.sub.rollout}%`,
            "Two-operator approval required — request expires in 10 minutes",
          ]}
          detail={`Marketplace ${sensitiveAction.kind} · ${sensitiveAction.sub.id}`}
          twoOperator
          requireReason
          beforeState={{
            id: sensitiveAction.sub.id,
            state: sensitiveAction.sub.state,
            rollout: `${sensitiveAction.sub.rollout}%`,
            version: sensitiveAction.sub.version,
          }}
          afterState={{
            id: sensitiveAction.sub.id,
            state: sensitiveAction.kind === "revoke" ? "revoked" : "suspended",
            rollout: sensitiveAction.kind === "revoke" ? "0%" : `${sensitiveAction.sub.rollout}%`,
            version: sensitiveAction.sub.version,
          }}
          approvalPayload={{ appId: sensitiveAction.sub.id }}
          onExecute={() => undefined}
          onApprovalInitiated={() =>
            toast({
              title:
                sensitiveAction.kind === "revoke"
                  ? "App revocation pending approval"
                  : "App suspension pending approval",
              description: "A peer Super Admin must approve within 10 minutes in the Approval Center.",
            })
          }
        />
      ) : null}

      {/* ── Rollback flow (root-level AlertDialog) ────────────────── */}
      <AlertDialog open={!!rollbackTarget} onOpenChange={(o) => !o && setRollbackTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Roll back {rollbackTarget?.app}?</AlertDialogTitle>
            <AlertDialogDescription>
              Restores the last stable release ({rollbackTarget?.publishedVersion ? `v${rollbackTarget.publishedVersion}` : "previous baseline"}) across subscribed tenants and logs a rollback entry in the platform audit trail.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!rollbackTarget || !canRollback(rollbackTarget)) return;
                rollbackMarketplaceApp(rollbackTarget.id, rollbackTarget.publishedVersion, actorName);
                toast({
                  title: "Rolled back",
                  description: `${rollbackTarget.app} restored to v${rollbackTarget.publishedVersion}.`,
                });
                setRollbackTarget(null);
              }}
            >
              Confirm rollback
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const stateTone = (s: State): Tone =>
  s === "published" ? "success" : s === "suspended" || s === "revoked" ? "danger" : s === "needs_info" ? "warning" : "info";

const testTone = (t: TestStatus): Tone => (t === "pass" ? "success" : t === "fail" ? "danger" : "muted");
const verdictTone = (v: Verdict): Tone => (v === "pass" ? "success" : v === "fail" ? "danger" : "warning");
const diffTone = (k: DiffKind): Tone =>
  k === "added" ? "success" : k === "removed" ? "danger" : k === "changed" ? "warning" : "muted";

type Tone = "default" | "success" | "warning" | "danger" | "info" | "muted";

/** Publish gate: every sandbox test green + no failed security answer + no breaking webhook removal. */
function gate(s: Sub): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const failedTests = s.sandbox.filter((t) => t.status !== "pass");
  if (failedTests.length) reasons.push(`${failedTests.length} sandbox test(s) not passing`);
  const failedQ = s.security.filter((q) => q.verdict === "fail");
  if (failedQ.length) reasons.push(`${failedQ.length} security answer(s) failed review`);
  const pendingQ = s.security.filter((q) => q.verdict === "pending");
  if (pendingQ.length) reasons.push(`${pendingQ.length} security question(s) unanswered`);
  const breaking = s.manifest.filter((d) => d.kind === "removed" && d.key.startsWith("webhooks"));
  if (breaking.length) reasons.push(`breaking manifest removal: ${breaking.map((b) => b.key).join(", ")}`);
  return { ok: reasons.length === 0, reasons };
}
