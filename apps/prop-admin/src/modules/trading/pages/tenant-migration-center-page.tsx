"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  CircleDashed,
  ClipboardCheck,
  Copy,
  FileUp,
  History,
  Loader2,
  Play,
  RotateCcw,
  ShieldAlert,
  UserRoundPlus,
  Users,
} from "lucide-react";
import {
  createTenantMigration,
  getTraderPortalBaseUrl,
  listMigratedTraderProfiles,
  readTenantMigrations,
  updateTenantMigration,
  useTenantMigrations,
  type MigrationField,
  type MigrationRow,
  type TenantMigration,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantTraders } from "@/lib/platform/mock-data";
import { Page, PageContent, PageHeader } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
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
import { toast } from "@/hooks/use-toast";
import {
  autoMapMigrationHeaders,
  countLinkedMigrationUsers,
  countMigrationUsers,
  MIGRATION_FIELDS,
  MAX_MIGRATION_ROWS,
  MIGRATION_SAMPLE_CSV,
  MIGRATION_TEMPLATE_HEADERS,
  normalizeMigrationRows,
  parseMigrationCsv,
  unresolvedMigrationIssues,
} from "@/modules/trading/migration-utils";

const STEPS = [
  "Plan",
  "Source data",
  "Field mapping",
  "Validate",
  "Dry run",
  "Cutover",
  "Reconcile",
] as const;

function appendAudit(
  project: TenantMigration,
  actor: string,
  action: string,
  detail: string,
  patch: Partial<TenantMigration> = {},
): TenantMigration {
  const at = new Date().toISOString();
  return {
    ...project,
    ...patch,
    audit: [
      ...project.audit,
      {
        id: `${project.id}-${Date.now().toString(36)}`,
        at,
        actor,
        action,
        detail,
      },
    ],
  };
}

function canonicalRows(
  project: TenantMigration,
  existingUsers: ReadonlyMap<string, string>,
): MigrationRow[] {
  const mapped = normalizeMigrationRows(
    project.sourceRows,
    project.fieldMapping,
    project.scope,
    existingUsers,
  );
  const previousActions = new Map(project.rows.map((row) => [row.sourceRow, row.action]));
  return mapped.map((row) => {
    const previousAction = previousActions.get(row.sourceRow) ?? "include";
    return {
      ...row,
      action: previousAction === "link" && !row.targetUserId ? "include" : previousAction,
    };
  });
}

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function downloadFile(filename: string, content: string, type = "text/csv;charset=utf-8"): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function inviteUrl(token: string): string {
  const configuredTraderUrl =
    typeof process !== "undefined" ? process.env.NEXT_PUBLIC_TRADER_URL : undefined;
  const base =
    typeof window !== "undefined" && window.location.port === "81"
      ? window.location.origin
      : configuredTraderUrl || getTraderPortalBaseUrl();
  const url = new URL(base);
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/migration-claim`;
  url.searchParams.set("invite", token);
  if (url.port === "81") url.searchParams.set("XTransformPort", "3002");
  return url.toString();
}

function createInviteToken(): string {
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error("Secure random generation is unavailable in this browser.");
  }
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function resolveProjectStatus(project: TenantMigration): string {
  if (project.status === "rolled-back") return "Rolled back";
  if (project.status === "completed") return "Imported";
  if (project.status === "running") return "Cutover running";
  if (project.status === "paused") return "Paused";
  if (project.status === "ready") return "Dry run ready";
  return "Draft";
}

export function TenantMigrationCenterPage() {
  const { runtime, tenant, user } = usePlatform();
  const tenantId = runtime.tenant?.id ?? tenant?.id ?? "tenant-alpha";
  const tenantName = runtime.tenant?.name ?? tenant?.name ?? "Current prop firm";
  const actor = user?.name ?? "Prop firm admin";
  const allMigrations = useTenantMigrations();
  const projects = useMemo(
    () => allMigrations.filter((project) => project.tenantId === tenantId),
    [allMigrations, tenantId],
  );
  const [selectedId, setSelectedId] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [draftName, setDraftName] = useState("Provider migration");
  const [draftProvider, setDraftProvider] = useState("");
  const [planNameDraft, setPlanNameDraft] = useState("");
  const [planProviderDraft, setPlanProviderDraft] = useState("");
  const [fileError, setFileError] = useState("");
  const [cutoverAcks, setCutoverAcks] = useState({ freeze: false, credentials: false, livePositions: false });
  const [rollbackOpen, setRollbackOpen] = useState(false);
  const [rollbackBlocked, setRollbackBlocked] = useState(false);
  const project = projects.find((item) => item.id === selectedId) ?? projects[0];
  const traders = getTenantTraders(tenantId);
  const existingUsers = useMemo(
    () => new Map(traders.map((trader) => [trader.email.toLowerCase(), trader.id])),
    [traders],
  );

  useEffect(() => {
    if (projects.length && !projects.some((item) => item.id === selectedId)) {
      setSelectedId(projects[0].id);
    }
  }, [projects, selectedId]);

  useEffect(() => {
    if (!project) return;
    setPlanNameDraft(project.name);
    setPlanProviderDraft(project.sourceProvider);
  }, [project?.id, project?.name, project?.sourceProvider]);

  const mutate = (
    update: (current: TenantMigration) => TenantMigration,
  ): TenantMigration | undefined => {
    if (!project) return undefined;
    try {
      return updateTenantMigration(project.id, update);
    } catch (error) {
      toast({
        title: "Migration changes were not saved",
        description: error instanceof Error ? error.message : "The browser could not persist demo state.",
        variant: "destructive",
      });
      return undefined;
    }
  };

  const createProject = (useSample: boolean) => {
    const name = draftName.trim();
    const provider = draftProvider.trim();
    if (!name || !provider) {
      toast({
        title: "Add a migration name and source provider",
        description: "These identify the cutover plan and its audit trail.",
        variant: "destructive",
      });
      return;
    }
    try {
      const created = createTenantMigration({
        tenantId,
        tenantName,
        name,
        sourceProvider: provider,
        createdBy: actor,
      });
      setSelectedId(created.id);
      setCreateOpen(false);
      if (useSample) {
        loadCsv(created.id, MIGRATION_SAMPLE_CSV, "northstar-trader-export.csv");
      }
      toast({ title: "Migration draft created", description: `${name} is saved as demo data.` });
    } catch (error) {
      toast({
        title: "Migration draft could not be created",
        description: error instanceof Error ? error.message : "The browser could not persist demo state.",
        variant: "destructive",
      });
    }
  };

  const loadCsv = (migrationId: string, csv: string, filename: string) => {
    try {
      const parsed = parseMigrationCsv(csv);
      const mapping = autoMapMigrationHeaders(parsed.headers);
      const migration = readTenantMigrations().find((item) => item.id === migrationId);
      if (!migration) throw new Error("The migration draft could not be found.");
      const rows = normalizeMigrationRows(
        parsed.rows,
        mapping,
        migration.scope,
        existingUsers,
      );
      updateTenantMigration(migrationId, (current) =>
        appendAudit(current, actor, "Source file loaded", `${filename} · ${rows.length} row(s)`, {
          sourceFileName: filename,
          sourceHeaders: parsed.headers,
          sourceRows: parsed.rows,
          fieldMapping: mapping,
          rows,
          step: 2,
          status: "draft",
          dryRun: null,
        }),
      );
      setFileError("");
      toast({ title: "Source data loaded", description: `${rows.length} row(s) parsed from ${filename}.` });
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "Unable to read this CSV file.");
    }
  };

  const updateProject = (patch: Partial<TenantMigration>, action?: string, detail?: string) => {
    return mutate((current) =>
      action
        ? appendAudit(current, actor, action, detail ?? "", patch)
        : { ...current, ...patch },
    );
  };

  const updateScope = (key: keyof TenantMigration["scope"], checked: boolean) => {
    if (!project) return;
    const scope = { ...project.scope, [key]: checked };
    if (key === "accountSnapshots" && !checked) scope.tradingSummary = false;
    const rows = normalizeMigrationRows(
      project.sourceRows,
      project.fieldMapping,
      scope,
      existingUsers,
    );
    const previousActions = new Map(project.rows.map((row) => [row.sourceRow, row.action]));
    const normalizedRows = rows.map((row) => {
      const previousAction = previousActions.get(row.sourceRow) ?? "include";
      return {
        ...row,
        action: previousAction === "link" && !row.targetUserId ? "include" : previousAction,
      };
    });
    updateProject(
      { scope, rows: normalizedRows, dryRun: null, status: project.status === "completed" ? "completed" : "draft" },
      "Migration scope updated",
      `${key}: ${checked ? "included" : "excluded"}`,
    );
  };

  const updateMapping = (field: MigrationField, header: string) => {
    if (!project) return;
    const fieldMapping = { ...project.fieldMapping };
    if (header === "not-mapped") delete fieldMapping[field];
    else fieldMapping[field] = header;
    const rows = normalizeMigrationRows(
      project.sourceRows,
      fieldMapping,
      project.scope,
      existingUsers,
    ).map((row) => ({
      ...row,
      action: project.rows.find((previous) => previous.sourceRow === row.sourceRow)?.action === "link" && !row.targetUserId
        ? "include"
        : project.rows.find((previous) => previous.sourceRow === row.sourceRow)?.action ?? "include",
    }));
    updateProject({ fieldMapping, rows, dryRun: null });
  };

  const updateRowAction = (rowId: string, action: MigrationRow["action"]) => {
    if (!project) return;
    const selectedRow = project.rows.find((row) => row.id === rowId);
    if (!selectedRow || (action === "link" && !selectedRow.targetUserId)) return;
    updateProject({
      rows: project.rows.map((row) => {
        if (row.id !== rowId && (action === "skip" || row.email.toLowerCase() !== selectedRow.email.toLowerCase())) {
          return row;
        }
        return { ...row, action };
      }),
      dryRun: null,
      status: project.status === "completed" ? "completed" : "draft",
    });
  };

  const bulkLinkAllMatches = () => {
    if (!project) return;
    let linkedCount = 0;
    const nextRows = project.rows.map((row) => {
      if (row.targetUserId && row.action !== "link") {
        linkedCount += 1;
        return { ...row, action: "link" as const };
      }
      return row;
    });
    updateProject(
      { rows: nextRows, dryRun: null, status: project.status === "completed" ? "completed" : "draft" },
      "Bulk linked existing users",
      `${linkedCount} matching row(s) linked to existing tenant users.`,
    );
    toast({ title: "Linked matching users", description: `${linkedCount} row(s) set to Link.` });
  };

  const bulkSkipAllInvalid = () => {
    if (!project) return;
    let skipped = 0;
    const nextRows = project.rows.map((row) => {
      if (row.action !== "skip" && unresolvedMigrationIssues(row, project.rows).length > 0) {
        skipped += 1;
        return { ...row, action: "skip" as const };
      }
      return row;
    });
    updateProject(
      { rows: nextRows, dryRun: null, status: project.status === "completed" ? "completed" : "draft" },
      "Bulk skipped invalid rows",
      `${skipped} invalid row(s) marked Skip.`,
    );
    toast({ title: "Skipped invalid rows", description: `${skipped} row(s) with unresolved issues skipped.` });
  };

  const exportSkippedRowsCsv = () => {
    if (!project) return;
    const skippedRows = project.rows.filter(
      (row) => row.action === "skip" || unresolvedMigrationIssues(row, project.rows).length > 0,
    );
    const lines = [
      ["Source Row", "Full Name", "Email", "Legacy Account", "Action", "Issues"],
      ...skippedRows.map((row) => [
        String(row.sourceRow),
        row.fullName || "",
        row.email || "",
        row.accountId || "",
        row.action,
        row.issues.join("; "),
      ]),
    ]
      .map((r) => r.map(csvCell).join(","))
      .join("\n");
    downloadFile(`${project.id}-skipped-rows.csv`, lines);
    toast({ title: "Skipped rows CSV exported", description: `${skippedRows.length} row(s) exported.` });
  };

  const exportBatchInviteLinksCsv = () => {
    if (!project) return;
    const pendingProfiles = profiles.filter((p) => p.inviteStatus === "pending" && p.inviteToken);
    const lines = [
      ["Full Name", "Email", "Linked Existing", "Legacy Accounts", "Invite Link"],
      ...pendingProfiles.map((p) => [
        p.fullName,
        p.email,
        p.linkedToExisting ? "Yes" : "No",
        String(p.legacyAccounts.length),
        inviteUrl(p.inviteToken),
      ]),
    ]
      .map((r) => r.map(csvCell).join(","))
      .join("\n");
    downloadFile(`${project.id}-invite-links.csv`, lines);
    toast({ title: "Batch invite links exported", description: `${pendingProfiles.length} invite URL(s) exported.` });
  };

  const uploadSource = async (file?: File) => {
    if (!file || !project) return;
    if (file.size > 1024 * 1024) {
      setFileError("Choose a CSV smaller than 1 MB for this browser-backed demo.");
      return;
    }
    try {
      loadCsv(project.id, await file.text(), file.name);
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "Unable to read this file.");
    }
  };

  const exportTemplate = () => {
    downloadFile("prop-firm-migration-template.csv", `${MIGRATION_TEMPLATE_HEADERS.join(",")}\n`);
  };

  const copyInvite = async (email: string, token: string) => {
    const url = inviteUrl(token);
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: "Invite link copied", description: `Ready to send to ${email}.` });
    } catch {
      toast({ title: `Migration invite for ${email}`, description: url });
    }
  };

  const startDryRun = () => {
    if (!project) return;
    const validRows = project.rows.filter(
      (row) => row.action !== "skip" && unresolvedMigrationIssues(row, project.rows).length === 0,
    );
    const conflictEmails = new Set(
      project.rows
        .filter((row) => row.issues.some((issue) => issue.includes("already belongs")))
        .map((row) => row.email.toLowerCase()),
    );
    const dryRun = {
      newUsers: countMigrationUsers(validRows),
      linkedUsers: countLinkedMigrationUsers(validRows),
      accountSnapshots: project.scope.accountSnapshots
        ? validRows.filter((row) => row.accountId).length
        : 0,
      skippedRows: project.rows.length - validRows.length,
      conflictEmails: conflictEmails.size,
      invalidRows: project.rows.filter(
        (row) => row.action !== "skip" && unresolvedMigrationIssues(row, project.rows).length > 0,
      ).length,
      runAt: new Date().toISOString(),
    };
    if (!dryRun.newUsers && !dryRun.linkedUsers) {
      toast({
        title: "No eligible user records",
        description: "Include or link at least one valid row before running a dry run.",
        variant: "destructive",
      });
      return;
    }
    updateProject(
      { dryRun, status: "ready", step: 4 },
      "Dry run completed",
      `${dryRun.newUsers} new users · ${dryRun.linkedUsers} existing users linked · ${dryRun.accountSnapshots} historical account snapshots · ${dryRun.skippedRows} skipped rows`,
    );
    toast({
      title: "Dry run complete",
      description: `${dryRun.newUsers} new, ${dryRun.linkedUsers} linked, ${dryRun.accountSnapshots} snapshots ready. Review totals before continuing to Cutover.`,
    });
  };

  const startCutover = () => {
    if (!project || !cutoverAcks.freeze || !cutoverAcks.credentials || !cutoverAcks.livePositions) return;
    updateProject(
      {
        status: "running",
        progressPct: 0,
        progressMessage: "Cutover is queued. Run the next mock batch to continue.",
        step: 5,
      },
      "Mock cutover started",
      "Source freeze, credentials boundary, and open-position exclusions acknowledged.",
    );
  };

  const processBatch = () => {
    if (!project || project.status !== "running") return;
    const nextProgress = Math.min(100, project.progressPct + 25);
    const messages = [
      "Creating new identities and linking existing users.",
      "Recording read-only historical account snapshots.",
      "Preparing one-time trader invitations.",
      "Verifying imported and skipped record totals.",
    ];
    if (nextProgress < 100) {
      updateProject({
        progressPct: nextProgress,
        progressMessage: messages[Math.min(Math.floor(nextProgress / 25) - 1, messages.length - 1)],
      });
      return;
    }
    const includedRows = project.rows.filter(
      (row) => row.action !== "skip" && unresolvedMigrationIssues(row, project.rows).length === 0,
    );
    const importedUsers = countMigrationUsers(includedRows);
    const linkedUsers = countLinkedMigrationUsers(includedRows);
    const accountSnapshots = project.scope.accountSnapshots
      ? includedRows.filter((row) => row.accountId).length
      : 0;
    let inviteTokens: Record<string, string>;
    try {
      inviteTokens = Object.fromEntries(
        [...new Set(includedRows.map((row) => row.email.trim().toLowerCase()))]
          .filter(Boolean)
          .map((email) => [email, createInviteToken()]),
      );
    } catch (error) {
      toast({
        title: "Secure invitation links could not be created",
        description: error instanceof Error ? error.message : "Use a secure browser context and retry the final batch.",
        variant: "destructive",
      });
      return;
    }
    const reconciliation = {
      sourceUsers: importedUsers + linkedUsers,
      importedUsers,
      linkedUsers,
      accountSnapshots,
      skippedRows: project.rows.length - includedRows.length,
      unmatchedRows: 0,
      completedAt: new Date().toISOString(),
    };
    const completedProject = updateProject(
      {
        status: "completed",
        progressPct: 100,
        progressMessage: "Mock cutover completed. Invitations are ready to send.",
        reconciliation,
        inviteTokens,
        sourceRows: [],
        step: 6,
      },
      "Mock cutover completed",
      `${importedUsers} new user(s) imported · ${linkedUsers} existing user(s) linked · ${accountSnapshots} read-only account snapshot(s)`,
    );
    if (!completedProject) return;
    toast({
      title: "Mock cutover complete",
      description: `${importedUsers + linkedUsers} trader invitation(s) are ready for distribution.`,
    });
  };

  const rollback = () => {
    if (!project) return;
    const claimedCount = listMigratedTraderProfiles(project.tenantId)
      .filter((profile) => profile.migrationId === project.id && profile.inviteStatus === "claimed")
      .length;
    if (claimedCount) {
      setRollbackBlocked(true);
      setRollbackOpen(false);
      return;
    }
    const updated = updateProject(
      {
        status: "rolled-back",
        progressPct: 0,
        progressMessage: "Imported demo records hidden; source-provider data is unchanged.",
        step: 5,
        sourceRows: [],
        sourceHeaders: [],
        fieldMapping: {},
        rows: [],
        sourceFileName: "",
      },
      "Mock import rolled back",
      "No migrated trader had claimed an invitation.",
    );
    if (!updated) return;
    setRollbackOpen(false);
    toast({ title: "Mock import rolled back", description: "Source-provider records were not changed." });
  };

  const projectRows = project?.rows ?? [];
  const includedRows = projectRows.filter((row) => row.action !== "skip");
  const blockingRows = includedRows.filter((row) => unresolvedMigrationIssues(row, projectRows).length > 0);
  const skippedCount = projectRows.length - includedRows.length;
  const eligibleRows = includedRows.filter((row) => unresolvedMigrationIssues(row, projectRows).length === 0);
  const totalMigratedBalance = eligibleRows.reduce((sum, row) => sum + (Number(row.balance) || 0), 0);
  const totalFundedAccounts = eligibleRows.filter((row) =>
    (row.challengePhase ?? "").toLowerCase().includes("funded"),
  ).length;
  const profiles = project ? listMigratedTraderProfiles(project.tenantId).filter((profile) => profile.migrationId === project.id) : [];
  const mappedHeaders = project ? Object.values(project.fieldMapping).filter(Boolean) : [];
  const hasDuplicateMappings = new Set(mappedHeaders).size !== mappedHeaders.length;
  const canMap = !!project?.fieldMapping.fullName && !!project.fieldMapping.email && !hasDuplicateMappings;
  const canValidate = eligibleRows.length > 0 && blockingRows.length === 0;
  const step = project?.step ?? 0;

  return (
    <Page>
      <PageHeader
        title="Provider migration"
        description="Import a firm’s trader identities and historical records with a reviewed, auditable cutover."
        icon={History}
        actions={
          projects.length ? (
            <Button size="sm" variant="outline" onClick={() => setCreateOpen((open) => !open)}>
              <UserRoundPlus className="mr-2 h-4 w-4" /> New migration
            </Button>
          ) : undefined
        }
      />
      <PageContent className="space-y-5">
        <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-50/60 p-4 text-sm dark:bg-amber-950/20">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <div className="space-y-1">
            <p className="font-semibold">Mock migration workspace — no provider connection is active</p>
            <p className="text-muted-foreground">
              Parsed source rows and migrated identities stay in this browser’s demo storage until cutover; raw source rows are cleared when it completes. Passwords, broker credentials, open positions, and KYC documents are never imported. Account and performance data is retained as read-only history; traders receive a new-platform invitation instead of inheriting credentials.
            </p>
            <p className="text-xs text-muted-foreground">
              Cross-dashboard invitations work only when Prop Admin, Platform Admin, and Trader Portal are opened through the same browser origin (the local demo gateway uses port 81). Direct ports 3000, 3001, and 3002 have separate browser storage.
            </p>
          </div>
        </div>

        {createOpen && (
          <Card>
            <CardHeader>
              <CardTitle>Start a migration plan</CardTitle>
              <CardDescription>Identify the source firm/provider and make a tenant-scoped draft.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="migration-name">Migration name</Label>
                <Input id="migration-name" value={draftName} onChange={(event) => setDraftName(event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="migration-provider">Current provider</Label>
                <Input
                  id="migration-provider"
                  placeholder="Enter the existing provider"
                  value={draftProvider}
                  onChange={(event) => setDraftProvider(event.target.value)}
                />
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <Button onClick={() => createProject(false)}>Create draft</Button>
                <Button variant="outline" onClick={() => createProject(true)}>Try sample migration</Button>
              </div>
            </CardContent>
          </Card>
        )}

        {!projects.length && !createOpen ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
              <div className="rounded-full bg-muted p-3"><Users className="h-6 w-6 text-muted-foreground" /></div>
              <div>
                <h2 className="font-semibold">No migration plans yet</h2>
                <p className="mt-1 max-w-lg text-sm text-muted-foreground">
                  Create a plan or load the sample CSV to explore mapping, validation, dry-run, cutover, invitation,
                  and reconciliation states without connecting a provider.
                </p>
              </div>
              <div className="flex gap-2">
                <Button onClick={() => setCreateOpen(true)}>Start migration</Button>
                <Button variant="outline" onClick={() => { setDraftProvider("Northstar Legacy"); setCreateOpen(true); }}>
                  Set up sample
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : project ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <select
                  aria-label="Select migration plan"
                  className="h-9 max-w-sm rounded-md border bg-background px-3 text-sm"
                  value={project.id}
                  onChange={(event) => setSelectedId(event.target.value)}
                >
                  {projects.map((item) => (
                    <option key={item.id} value={item.id}>{item.name} · {resolveProjectStatus(item)}</option>
                  ))}
                </select>
                <StatusBadge tone={project.status === "completed" ? "success" : project.status === "running" ? "warning" : project.status === "rolled-back" ? "danger" : "muted"}>
                  {resolveProjectStatus(project)}
                </StatusBadge>
              </div>
              <p className="text-xs text-muted-foreground">
                {project.sourceProvider} · Updated {new Date(project.updatedAt).toLocaleString()}
              </p>
            </div>

            <div className="grid gap-5 xl:grid-cols-[250px_minmax(0,1fr)]">
              <Card className="h-fit">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Migration workflow</CardTitle>
                  <CardDescription>{project.name}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-1">
                  {STEPS.map((label, index) => {
                    const complete = index < step || (project.status === "completed" && index < 6);
                    const active = index === step;
                    return (
                      <button
                        key={label}
                        type="button"
                        disabled={
                          index > step ||
                          project.status === "rolled-back" ||
                          (project.status === "completed" && index < 5)
                        }
                        onClick={() => updateProject({ step: index })}
                        className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm transition ${
                          active ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground hover:bg-muted"
                        } disabled:cursor-not-allowed disabled:opacity-50`}
                      >
                        {complete ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : active ? <CircleDashed className="h-4 w-4 text-primary" /> : <span className="w-4 text-center text-xs">{index + 1}</span>}
                        {label}
                      </button>
                    );
                  })}
                </CardContent>
              </Card>

              <div className="space-y-5">
                {step === 0 && (
                  <Card>
                    <CardHeader>
                      <CardTitle>1. Plan scope and safety boundary</CardTitle>
                      <CardDescription>Define what this import preserves. A migration does not provision new live trading accounts.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      <div className="grid gap-4 md:grid-cols-2">
                        <div className="space-y-2">
                          <Label htmlFor="project-name">Plan name</Label>
                          <Input id="project-name" value={planNameDraft} onChange={(event) => setPlanNameDraft(event.target.value)} />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="source-provider">Source provider</Label>
                          <Input id="source-provider" value={planProviderDraft} onChange={(event) => setPlanProviderDraft(event.target.value)} />
                        </div>
                      </div>
                      <div className="grid gap-3 md:grid-cols-2">
                        {([
                          ["traderProfiles", "Trader profiles", "Name, email, country, legacy ID, and a new invitation."],
                          ["accountSnapshots", "Account and challenge snapshots", "Historical account identifiers, phase, balances, and status; read-only."],
                          ["tradingSummary", "Closed-trade summary", "Closed-trade count, historical P&L, and win rate when supplied."],
                          ["kycStatus", "Legacy KYC status metadata", "Status label only. Documents and verification decisions are not carried forward."],
                        ] as const).map(([key, title, description]) => (
                          <label key={key} className="flex gap-3 rounded-lg border p-3">
                            <Checkbox
                              checked={project.scope[key]}
                              onCheckedChange={(checked) => updateScope(key, checked === true)}
                              disabled={key === "traderProfiles" || (key === "tradingSummary" && !project.scope.accountSnapshots)}
                            />
                            <span className="space-y-1">
                              <span className="block text-sm font-medium">{title}</span>
                              <span className="block text-xs text-muted-foreground">{description}</span>
                            </span>
                          </label>
                        ))}
                      </div>
                      <div className="flex justify-end">
                        <Button
                          disabled={!planNameDraft.trim() || !planProviderDraft.trim()}
                          onClick={() => updateProject(
                            { name: planNameDraft.trim(), sourceProvider: planProviderDraft.trim(), step: 1 },
                            "Migration plan confirmed",
                            "Tenant, source provider, and data scope set.",
                          )}
                        >
                          Continue to source data <ArrowRight className="ml-2 h-4 w-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {step === 1 && (
                  <Card>
                    <CardHeader>
                      <CardTitle>2. Add source data</CardTitle>
                      <CardDescription>Upload a CSV export or use the sample file. Data is parsed locally and is not sent to a provider.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      <label className="flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed bg-muted/20 p-5 text-center hover:bg-muted/40">
                        <FileUp className="h-7 w-7 text-muted-foreground" />
                        <span className="font-medium">Choose a CSV export</span>
                        <span className="text-xs text-muted-foreground">CSV only · up to 1 MB and {MAX_MIGRATION_ROWS.toLocaleString()} rows · quoted fields and commas supported</span>
                        <input
                          type="file"
                          accept=".csv,text/csv"
                          className="sr-only"
                          onChange={(event) => void uploadSource(event.target.files?.[0])}
                        />
                      </label>
                      {fileError && <p role="alert" className="text-sm text-destructive">{fileError}</p>}
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="text-sm">
                          {project.sourceFileName ? (
                            <span><span className="font-medium">{project.sourceFileName}</span> · {project.sourceRows.length} rows parsed</span>
                          ) : (
                            <span className="text-muted-foreground">No source file loaded.</span>
                          )}
                        </div>
                        <div className="flex gap-2">
                          <Button variant="outline" onClick={exportTemplate}>
                            <ArrowDownToLine className="mr-2 h-4 w-4" /> Download template
                          </Button>
                          <Button
                            variant="outline"
                            onClick={() => loadCsv(project.id, MIGRATION_SAMPLE_CSV, "northstar-trader-export.csv")}
                          >
                            Load sample data
                          </Button>
                        </div>
                      </div>
                      <div className="flex justify-between">
                        <Button variant="ghost" onClick={() => updateProject({ step: 0 })}><ArrowLeft className="mr-2 h-4 w-4" /> Back</Button>
                        <Button disabled={!project.sourceRows.length} onClick={() => updateProject({ step: 2 })}>
                          Map fields <ArrowRight className="ml-2 h-4 w-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {step === 2 && (
                  <Card>
                    <CardHeader>
                      <CardTitle>3. Map source fields</CardTitle>
                      <CardDescription>Review the automatic matches. Required trader identity fields must map before validation.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="grid gap-3 md:grid-cols-2">
                        {MIGRATION_FIELDS.map((field) => (
                          <div key={field.key} className="space-y-1.5">
                            <Label htmlFor={`map-${field.key}`}>
                              {field.label}{field.required && <span className="ml-1 text-destructive">*</span>}
                            </Label>
                            <select
                              id={`map-${field.key}`}
                              className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                              value={project.fieldMapping[field.key] ?? "not-mapped"}
                              onChange={(event) => updateMapping(field.key, event.target.value)}
                            >
                              <option value="not-mapped">Not mapped</option>
                              {project.sourceHeaders.map((header) => (
                                <option key={header} value={header}>{header}</option>
                              ))}
                            </select>
                          </div>
                        ))}
                      </div>
                      {(!project.fieldMapping.fullName || !project.fieldMapping.email) && <p className="text-sm text-destructive">Map both full name and email address to continue.</p>}
                      {hasDuplicateMappings && <p className="text-sm text-destructive">Each source column can map to only one target field.</p>}
                      <div className="flex justify-between">
                        <Button variant="ghost" onClick={() => updateProject({ step: 1 })}><ArrowLeft className="mr-2 h-4 w-4" /> Back</Button>
                        <Button disabled={!canMap} onClick={() => {
                          const rows = canonicalRows(project, existingUsers);
                          updateProject(
                            { rows, step: 3, dryRun: null, status: "draft" },
                            "Field mapping saved",
                            `${Object.keys(project.fieldMapping).length} source field(s) mapped.`,
                          );
                        }}>
                          Validate records <ArrowRight className="ml-2 h-4 w-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {step === 3 && (
                  <Card>
                    <CardHeader>
                      <CardTitle>4. Validate and resolve conflicts</CardTitle>
                      <CardDescription>Resolve existing-user conflicts by linking the legacy records to that tenant user, or skip records that should not migrate. Repeated email rows can represent multiple legacy accounts.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="grid gap-3 sm:grid-cols-4">
                        <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">New users</p><p className="text-xl font-semibold">{countMigrationUsers(eligibleRows)}</p></div>
                        <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Existing users to link</p><p className="text-xl font-semibold">{countLinkedMigrationUsers(eligibleRows)}</p></div>
                        <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Rows needing action</p><p className={`text-xl font-semibold ${blockingRows.length ? "text-destructive" : ""}`}>{blockingRows.length}</p></div>
                        <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Skipped rows</p><p className="text-xl font-semibold">{skippedCount}</p></div>
                      </div>
                      {projectRows.length > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3 py-2">
                          <span className="text-xs text-muted-foreground">
                            Bulk conflict resolution &amp; exceptions:
                          </span>
                          <div className="flex flex-wrap gap-2">
                            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={bulkLinkAllMatches}>
                              Link all matches
                            </Button>
                            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={bulkSkipAllInvalid}>
                              Skip all invalid
                            </Button>
                            {skippedCount > 0 || blockingRows.length > 0 ? (
                              <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={exportSkippedRowsCsv}>
                                <ArrowDownToLine className="mr-1 h-3.5 w-3.5" /> Export skipped CSV
                              </Button>
                            ) : null}
                          </div>
                        </div>
                      )}
                      {!projectRows.length ? (
                        <p className="rounded-lg border border-amber-500/30 bg-amber-50 p-4 text-sm dark:bg-amber-950/20">No rows are mapped yet. Return to Field mapping and save the required identity fields.</p>
                      ) : (
                        <div className="overflow-x-auto rounded-lg border">
                          <table className="w-full min-w-[760px] text-left text-sm">
                            <thead className="bg-muted/50 text-xs text-muted-foreground">
                              <tr><th className="p-3">Source row</th><th className="p-3">Trader</th><th className="p-3">Legacy account</th><th className="p-3">Validation</th><th className="p-3">Action</th></tr>
                            </thead>
                            <tbody>
                              {projectRows.map((row) => {
                                const unresolvedIssues = unresolvedMigrationIssues(row, projectRows);
                                return (
                                <tr key={row.id} className="border-t align-top">
                                  <td className="p-3 font-mono text-xs">{row.sourceRow}</td>
                                  <td className="p-3"><div className="font-medium">{row.fullName || "—"}</div><div className="text-xs text-muted-foreground">{row.email || "No email"}</div></td>
                                  <td className="p-3"><div>{row.accountId || "Profile only"}</div><div className="text-xs text-muted-foreground">{row.challengePhase || "No phase supplied"}</div></td>
                                  <td className="p-3">
                                    {unresolvedIssues.length ? <ul className="space-y-1 text-xs text-destructive">{unresolvedIssues.map((issue) => <li key={issue}>{issue}</li>)}</ul> : row.action === "link" ? <span className="text-xs text-emerald-700">Will link to existing tenant user</span> : <span className="text-xs text-emerald-700">Ready</span>}
                                  </td>
                                  <td className="p-3">
                                    <select
                                      aria-label={`Action for source row ${row.sourceRow}`}
                                      className="h-8 rounded-md border bg-background px-2 text-xs"
                                      value={row.action}
                                      onChange={(event) => updateRowAction(row.id, event.target.value as MigrationRow["action"])}
                                    >
                                      <option value="include">Include</option>
                                      {row.targetUserId && <option value="link">Link to existing user</option>}
                                      <option value="skip">Skip row</option>
                                    </select>
                                  </td>
                                </tr>
                              );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                      {blockingRows.length > 0 && <p className="text-sm text-destructive">Resolve or skip every included row with issues before continuing.</p>}
                      <div className="flex justify-between">
                        <Button variant="ghost" onClick={() => updateProject({ step: 2 })}><ArrowLeft className="mr-2 h-4 w-4" /> Back</Button>
                        <Button
                          disabled={!canValidate}
                          onClick={() => updateProject({ step: 4 }, "Validation passed", `${countMigrationUsers(eligibleRows)} new and ${countLinkedMigrationUsers(eligibleRows)} existing user(s) are eligible for a dry run.`)}
                        >
                          Continue to dry run <ArrowRight className="ml-2 h-4 w-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {step === 4 && (
                  <Card>
                    <CardHeader>
                      <CardTitle>5. Dry run — no records are written</CardTitle>
                      <CardDescription>Preview identity creation, historical snapshots, and exclusions before cutover.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      <div className="rounded-lg border border-sky-500/30 bg-sky-50/60 p-4 text-sm dark:bg-sky-950/20">
                        A dry run only calculates the expected result. No invitations are sent and no migrated users appear in the tenant directory until cutover completes.
                      </div>
                      {project.dryRun ? (
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                          {[
                            ["New trader identities", project.dryRun.newUsers],
                            ["Existing users linked", project.dryRun.linkedUsers ?? 0],
                            ["Read-only snapshots", project.dryRun.accountSnapshots],
                            ["Rows skipped", project.dryRun.skippedRows],
                            ["Existing email conflicts", project.dryRun.conflictEmails],
                          ].map(([label, value]) => (
                            <div key={label} className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-semibold">{value}</p></div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">Run the dry run to calculate the exact impact.</p>
                      )}
                      <div className="flex flex-wrap justify-between gap-2">
                        <Button variant="ghost" onClick={() => updateProject({ step: 3 })}><ArrowLeft className="mr-2 h-4 w-4" /> Back</Button>
                        <div className="flex flex-wrap gap-2">
                          <Button variant={project.dryRun ? "outline" : "default"} disabled={!canValidate} onClick={startDryRun}>
                            <ClipboardCheck className="mr-2 h-4 w-4" /> {project.dryRun ? "Re-run dry run" : "Run dry run"}
                          </Button>
                          {project.dryRun ? (
                            <Button onClick={() => updateProject({ step: 5 })}>
                              Continue to cutover <ArrowRight className="ml-2 h-4 w-4" />
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {step === 5 && (
                  <Card>
                    <CardHeader>
                      <CardTitle>6. Cutover and trader invitations</CardTitle>
                      <CardDescription>Start, pause, resume, or stop the mock cutover. Imported historical accounts remain read-only.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      {!project.dryRun && (
                        <div className="rounded-lg border border-amber-500/30 bg-amber-50 p-4 text-sm dark:bg-amber-950/20">
                          Run a fresh dry run before starting cutover.
                        </div>
                      )}
                      {project.status === "running" || project.status === "paused" ? (
                        <div className="space-y-3 rounded-lg border p-4">
                          <div className="flex items-center justify-between gap-3">
                            <div><p className="font-medium">{project.status === "paused" ? "Cutover paused" : "Mock cutover in progress"}</p><p className="text-sm text-muted-foreground">{project.progressMessage}</p></div>
                            <Badge variant={project.status === "paused" ? "secondary" : "default"}>{project.progressPct}%</Badge>
                          </div>
                          <Progress value={project.progressPct} />
                          <div className="flex flex-wrap gap-2">
                            {project.status === "running" ? (
                              <>
                                <Button onClick={processBatch}><Play className="mr-2 h-4 w-4" /> Process next batch</Button>
                                <Button variant="outline" onClick={() => updateProject({ status: "paused", progressMessage: "Paused by operator. Resume to continue." }, "Cutover paused", "No source-provider records were changed.")}>Pause</Button>
                              </>
                            ) : (
                              <Button onClick={() => updateProject({ status: "running", progressMessage: "Cutover resumed." }, "Cutover resumed", "Operator resumed the mock import.")}>Resume cutover</Button>
                            )}
                            <Button variant="ghost" onClick={() => updateProject({ status: "ready", progressPct: 0, progressMessage: "Cutover stopped before commit." }, "Cutover stopped", "Import stopped before completion; no users were activated.")}>Stop before commit</Button>
                          </div>
                        </div>
                      ) : project.status === "completed" ? (
                        <div className="space-y-4">
                          <div className="flex items-start gap-3 rounded-lg border border-emerald-500/30 bg-emerald-50/60 p-4 dark:bg-emerald-950/20">
                            <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-600" />
                            <div><p className="font-semibold">Cutover completed</p><p className="text-sm text-muted-foreground">{project.progressMessage}</p></div>
                          </div>
                          <div className="grid gap-3 sm:grid-cols-3">
                            <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Users migrated or linked</p><p className="text-xl font-semibold">{profiles.length}</p></div>
                            <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Pending invitations</p><p className="text-xl font-semibold">{profiles.filter((profile) => profile.inviteStatus === "pending").length}</p></div>
                            <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Claimed invitations</p><p className="text-xl font-semibold">{profiles.filter((profile) => profile.inviteStatus === "claimed").length}</p></div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Button variant="outline" onClick={() => {
                              const updated = updateProject({ inviteResends: project.inviteResends + 1 }, "Trader invitations resent", `${profiles.filter((profile) => profile.inviteStatus === "pending").length} pending invitation(s) marked for resend.`);
                              if (!updated) return;
                              toast({ title: "Invitation resend queued", description: "Demo email delivery is simulated; no email was sent." });
                            }}>Resend pending invites</Button>
                            <Button variant="outline" onClick={exportBatchInviteLinksCsv}>
                              <ArrowDownToLine className="mr-2 h-4 w-4" /> Export batch invite links CSV
                            </Button>
                            {!profiles.some((profile) => profile.inviteStatus === "claimed") && (
                              <Button variant="destructive" onClick={() => setRollbackOpen(true)}><RotateCcw className="mr-2 h-4 w-4" /> Roll back mock import</Button>
                            )}
                          </div>
                          <div className="overflow-x-auto rounded-lg border">
                            <table className="w-full min-w-[620px] text-left text-sm">
                              <thead className="bg-muted/50 text-xs text-muted-foreground"><tr><th className="p-3">Trader</th><th className="p-3">Legacy accounts</th><th className="p-3">Invite status</th><th className="p-3">Demo action</th></tr></thead>
                              <tbody>{profiles.map((profile) => (
                                <tr key={profile.id} className="border-t">
                                  <td className="p-3"><div className="font-medium">{profile.fullName}</div><div className="text-xs text-muted-foreground">{profile.email}</div><div className="text-xs text-muted-foreground">{profile.linkedToExisting ? "Linked to existing tenant user" : "New tenant identity"}</div></td>
                                  <td className="p-3">{profile.legacyAccounts.length} read-only</td>
                                  <td className="p-3"><StatusBadge tone={profile.inviteStatus === "claimed" ? "success" : "warning"}>{profile.inviteStatus === "claimed" ? "Claimed" : "Invitation pending"}</StatusBadge></td>
                                  <td className="p-3">{profile.inviteStatus === "pending" ? (
                                    <Button size="sm" variant="outline" disabled={!profile.inviteToken} onClick={() => void copyInvite(profile.email, profile.inviteToken)}><Copy className="mr-2 h-3.5 w-3.5" /> Copy invite link</Button>
                                  ) : <span className="text-xs text-muted-foreground">Account claimed</span>}</td>
                                </tr>
                              ))}</tbody>
                            </table>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Invite links open the Trader Portal demo at <code>/migration-claim</code>. Email delivery, password creation, and identity verification are simulated in this mock workflow.
                          </p>
                        </div>
                      ) : project.status === "rolled-back" ? (
                        <div className="rounded-lg border border-muted p-4 text-sm text-muted-foreground">
                          This mock import is rolled back and excluded from the tenant directory. The source provider was never modified.
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div className="rounded-lg border p-4">
                            <p className="font-medium">Cutover checklist</p>
                            <div className="mt-3 space-y-3">
                              {([
                                ["freeze", "The source provider is frozen for the agreed cutover window."],
                                ["credentials", "No source passwords or broker credentials will be imported."],
                                ["livePositions", "Open positions are excluded and handled before cutover."],
                              ] as const).map(([key, label]) => (
                                <label key={key} className="flex items-start gap-3 text-sm">
                                  <Checkbox checked={cutoverAcks[key]} onCheckedChange={(checked) => setCutoverAcks((current) => ({ ...current, [key]: checked === true }))} />
                                  <span>{label}</span>
                                </label>
                              ))}
                            </div>
                          </div>
                          <div className="rounded-lg border border-amber-500/30 bg-amber-50/60 p-4 text-sm dark:bg-amber-950/20">
                            <strong>Final financial &amp; identity review:</strong> {project.dryRun?.newUsers ?? 0} new users, {project.dryRun?.linkedUsers ?? 0} existing users linked, {project.dryRun?.accountSnapshots ?? 0} historical snapshots ({totalFundedAccounts} funded · ${totalMigratedBalance.toLocaleString()} total balance), {project.dryRun?.skippedRows ?? 0} skipped rows. User invitations are prepared only after the mock cutover reaches completion.
                          </div>
                          <div className="flex justify-between">
                            <Button variant="ghost" onClick={() => updateProject({ step: 4 })}><ArrowLeft className="mr-2 h-4 w-4" /> Back to dry run</Button>
                            <Button disabled={!project.dryRun || !cutoverAcks.freeze || !cutoverAcks.credentials || !cutoverAcks.livePositions} onClick={startCutover}>
                              Begin mock cutover <ArrowRight className="ml-2 h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      )}
                      {project.status === "completed" && (
                        <div className="flex justify-end">
                          <Button onClick={() => updateProject({ step: 6 })}>Review reconciliation <ArrowRight className="ml-2 h-4 w-4" /></Button>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {step === 6 && (
                  <Card>
                    <CardHeader>
                      <CardTitle>7. Reconciliation and handoff</CardTitle>
                      <CardDescription>Compare the completed import with the eligible source set, then review invitation and audit status.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      {project.status !== "completed" || !project.reconciliation ? (
                        <div className="rounded-lg border p-4 text-sm text-muted-foreground">Reconciliation becomes available after cutover completes.</div>
                      ) : (
                        <>
                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                            {[
                              ["Eligible source users", project.reconciliation.sourceUsers],
                              ["New users created", project.reconciliation.importedUsers],
                              ["Existing users linked", project.reconciliation.linkedUsers ?? 0],
                              ["Read-only snapshots", project.reconciliation.accountSnapshots],
                              ["Skipped source rows", project.reconciliation.skippedRows],
                            ].map(([label, value]) => (
                              <div key={label} className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="text-xl font-semibold">{value}</p></div>
                            ))}
                          </div>
                          <div className="flex items-start gap-3 rounded-lg border p-4">
                            <Check className="mt-0.5 h-4 w-4 text-emerald-600" />
                            <div><p className="font-medium">{project.reconciliation.unmatchedRows === 0 ? "No unmatched eligible records" : `${project.reconciliation.unmatchedRows} records need review`}</p><p className="text-sm text-muted-foreground">Skipped rows remain excluded and are listed in the validation step; they are not counted as successful imports.</p></div>
                          </div>
                          <div className="rounded-lg border">
                            <div className="border-b px-4 py-3 font-medium">Migration activity</div>
                            <div className="divide-y">
                              {[...project.audit].reverse().map((entry) => (
                                <div key={entry.id} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm">
                                  <div><p className="font-medium">{entry.action}</p><p className="text-xs text-muted-foreground">{entry.detail}</p></div>
                                  <p className="text-xs text-muted-foreground">{new Date(entry.at).toLocaleString()} · {entry.actor}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                          <div className="flex flex-wrap justify-between gap-2">
                            <div className="flex flex-wrap gap-2">
                              <Button variant="outline" onClick={() => {
                                const rows = [
                                  ["Metric", "Count / Value"],
                                  ["Eligible source users", String(project.reconciliation?.sourceUsers ?? 0)],
                                  ["Imported users", String(project.reconciliation?.importedUsers ?? 0)],
                                  ["Existing users linked", String(project.reconciliation?.linkedUsers ?? 0)],
                                  ["Read-only account snapshots", String(project.reconciliation?.accountSnapshots ?? 0)],
                                  ["Funded accounts reconciled", String(totalFundedAccounts)],
                                  ["Total migrated balance (USD)", String(totalMigratedBalance)],
                                  ["Skipped rows", String(project.reconciliation?.skippedRows ?? 0)],
                                  ["Unmatched rows", String(project.reconciliation?.unmatchedRows ?? 0)],
                                ].map((row) => row.map(csvCell).join(",")).join("\n");
                                downloadFile(`${project.id}-reconciliation.csv`, rows);
                              }}><ArrowDownToLine className="mr-2 h-4 w-4" /> Export reconciliation</Button>
                              <Button variant="outline" onClick={exportSkippedRowsCsv}>
                                <ArrowDownToLine className="mr-2 h-4 w-4" /> Export skipped rows
                              </Button>
                              <Button variant="outline" onClick={exportBatchInviteLinksCsv}>
                                <ArrowDownToLine className="mr-2 h-4 w-4" /> Export invite links
                              </Button>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                variant="outline"
                                disabled={project.platformReview !== "not-requested"}
                                onClick={() => {
                                  const updated = updateProject(
                                    { platformReview: "requested" },
                                    "Platform review requested",
                                    "Tenant requested a platform-level review of the completed migration summary.",
                                  );
                                  if (!updated) return;
                                  toast({ title: "Platform review requested" });
                                }}
                              >
                                {project.platformReview === "reviewed" ? "Platform review complete" : project.platformReview === "requested" ? "Platform review requested" : "Request platform review"}
                              </Button>
                              <Button
                                disabled={project.audit.some((entry) => entry.action === "Reconciliation reviewed")}
                                onClick={() => {
                                  const updated = updateProject(
                                    {},
                                    "Reconciliation reviewed",
                                    `Counts confirmed: ${project.reconciliation?.importedUsers ?? 0} users, ${project.reconciliation?.accountSnapshots ?? 0} snapshots.`,
                                  );
                                  if (!updated) return;
                                  toast({ title: "Reconciliation review recorded" });
                                }}
                              >
                                {project.audit.some((entry) => entry.action === "Reconciliation reviewed") ? "Reconciliation reviewed" : "Mark reconciliation reviewed"}
                                <CheckCircle2 className="ml-2 h-4 w-4" />
                              </Button>
                            </div>
                          </div>
                        </>
                      )}
                    </CardContent>
                  </Card>
                )}

                {project.status === "running" && (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Demo processing is operator-stepped and does not call an external provider.</div>
                )}
              </div>
            </div>
          </>
        ) : null}
      </PageContent>

      <AlertDialog open={rollbackOpen} onOpenChange={setRollbackOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Roll back this mock import?</AlertDialogTitle>
            <AlertDialogDescription>
              Migrated users will be hidden from the tenant directory. This does not roll back or change records at the existing provider. A claimed invitation prevents rollback.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep imported records</AlertDialogCancel>
            <AlertDialogAction onClick={rollback}>Roll back mock import</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={rollbackBlocked} onOpenChange={setRollbackBlocked}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Rollback is blocked</AlertDialogTitle>
            <AlertDialogDescription>
              At least one migrated trader has claimed their invitation. Contact the platform team to resolve the account safely instead of removing an active identity.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogAction onClick={() => setRollbackBlocked(false)}>Understood</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
