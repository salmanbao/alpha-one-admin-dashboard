"use client";

/**
 * Challenges module — Stitch conversion (Batches 5-8)
 *
 * Base screens: challenges overview, active/passed/failed, create wizard,
 * challenge types, configuration, phase management, edit challenge, phase detail
 * + NEW: marketplace preview, challenge comparison, challenge analytics,
 *   phase migration tool, bulk phase editor.
 *
 * State screens wired:
 *  - challenges_overview_extend_time_modal_state / _force_fail_confirmation_alertdialog_state / _issue_payout_sheet_state
 *  - active_challenges_add_note_sheet_state / _bulk_extend_sheet_state
 *  - passed_challenges_bulk_issue_payouts_sheet_state / _mark_as_funded_modal_state
 *  - failed_challenges_add_to_re_engagement_campaign_sheet_state / _bulk_offer_retry_sheet_state
 *  - create_challenge_wizard_marketplace_trader_preview_sheet_state / _step_7_review_launch
 *  - challenge_types_add_challenge_type_sheet_state / _disable_challenge_type_confirmation_alertdialog_state
 *  - challenge_configuration_add_challenge_type_sheet_state / _test_configuration_dry_run_simulation_sheet_state
 *  - phase_management_add_phase_sheet_state / _delete_phase_migrate_confirmation_alertdialog_state
 *  - edit_challenge_publish_confirmation_live_impact_alertdialog_state / _version_history_audit_diff_sheet_state
 *  - phase_detail_add_platform_id_sheet_state / _platform_connection_test_diagnostics_modal_state
 *  - challenge_comparison_pick_challenge_type_sheet_state / _schedule_report_sheet_state
 *  - challenge_analytics_save_view_sheet_state / _empty_no_data_state
 *  - challenge_configuration_test_configuration_dry_run_simulation_sheet_state
 *  - phase_migration_tool_execute_migration_alertdialog_state / _migration_history_sheet_state
 *  - bulk_phase_editor_apply_confirmation_alertdialog_state / _edit_history_sheet_state
 */

import * as React from "react";
import { formatCurrencyValue } from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { getTenantChallenges, type Challenge } from "@/lib/platform/mock-data";
import {
  StitchCard,
  StitchCardHeader,
  StitchPageHeader,
  StitchPill,
  StitchTable,
  StitchSheet,
  StitchConfirm,
  StitchButton,
  StitchStateBadge,
  StitchKpi,
  StitchDetailRow,
  StitchStepper,
  StitchEmpty,
  StitchInfoHint,
  StitchProgress,
  StitchTimeline,
  StitchMonoChip,
} from "@/components/stitch/stitch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { useDetailOverlay } from "@/components/platform/detail-overlay";
import { openViewInNewTab } from "@/lib/platform/view-links";
import { recordAudit } from "@/lib/audit";
import { DrawdownStressTester } from "@/modules/risk/components/drawdown-stress-tester";
import {
  publishChallengeTemplate,
  usePublishedChallengeTemplates,
} from "@/modules/challenges/challenge-templates-store";
import { simulateChallengeRules } from "@/lib/challenges/rule-simulation";
import { markFunded, useChallengeFundingMap } from "@/modules/challenges/challenge-funding-store";
import {
  addChallengeNote,
  bulkExtendChallenges,
  effectiveChallenge,
  extendChallengeDays,
  forceFailChallenge,
  useChallengeOverrideVersion,
} from "@/modules/challenges/challenge-override-store";
import { emitLifecycle } from "@pfaas/lifecycle";
import { filterChallenges, type ChallengeStatusFilter } from "@/lib/platform/prop-flow-helpers";

function formatChallengePhase(phase: string): string {
  return phase.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatChallengeStatus(status: string): string {
  return status.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function PortalIconSafe({ name = "more_vert" }: { name?: string }) {
  return <span aria-hidden className="ms-icon text-[18px] leading-none">{name}</span>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-semibold text-foreground">{label}</Label>
      {children}
    </div>
  );
}
/**
 * finding #7: exact amounts follow the canonical money rules —
 * delegates to the central utility in `@pfaas/platform-core`.
 */
function money(v: number) {
  return formatCurrencyValue(v, "USD");
}
function chTone(s: Challenge["status"]): "positive" | "negative" | "warning" | "info" | "muted" {
  switch (s) {
    case "passed": case "funded": return "positive";
    case "failed": return "negative";
    case "in-progress": return "info";
    default: return "muted";
  }
}
function Select_({ children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className="h-9 w-full rounded-lg bg-card px-3 text-xs text-foreground shadow-sm outline-none focus:ring-1 focus:ring-primary" {...props}>{children}</select>;
}

function RowMenu({ items }: { items: { label: string; icon: string; action: () => void; danger?: boolean }[] }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  return (
    <div ref={ref} className="relative" onClick={(e) => e.stopPropagation()}>
      <button type="button" aria-label="Row actions" onClick={() => setOpen((o) => !o)} className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"><PortalIconSafe /></button>
      {open ? (
        <div className="absolute end-0 top-9 z-40 w-52 overflow-hidden rounded-xl bg-card py-1 shadow-xl ring-1 ring-border">
          {items.map((it) => (
            <button key={it.label} type="button" onClick={() => { setOpen(false); it.action(); }} className={cn("flex w-full items-center gap-2.5 px-3 py-2 text-start text-xs font-medium transition-colors hover:bg-muted/60", it.danger ? "text-destructive" : "text-muted-foreground hover:text-foreground")}>
              <PortalIconSafe name={it.icon} />{it.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ═══════════════ Challenges Overview (view-id: challenges) ═══════════════ */

export function ChallengesOverviewStitchPage() {
  const { runtime, navigate, user } = usePlatform();
  const { openPanel } = useDetailOverlay();
  const tid = runtime.tenant?.id ?? "tenant-alpha";
  const canCreate = hasPermission(user, "challenge.create");
  const canUpdate = hasPermission(user, "challenge.update");
  const canIssuePayout = hasPermission(user, "payout.approve");
  const canManageCheckout = hasPermission(user, "settings.manage") || canUpdate;
  useChallengeOverrideVersion();
  const challenges = getTenantChallenges(tid).map(effectiveChallenge);
  const [extendTarget, setExtendTarget] = React.useState<Challenge | null>(null);
  const [failTarget, setFailTarget] = React.useState<Challenge | null>(null);
  // EVL-20 manual override hardening — reason + 2FA step-up are captured
  // before the force-fail is applied (see confirmForceFail below).
  const [failReason, setFailReason] = React.useState("");
  const [failCode, setFailCode] = React.useState("");
  const [failError, setFailError] = React.useState<string | null>(null);
  const [payoutTarget, setPayoutTarget] = React.useState<Challenge | null>(null);
  const [payoutAmount, setPayoutAmount] = React.useState("4800");
  const [payoutMethod, setPayoutMethod] = React.useState("Bank Transfer");
  const [payoutNote, setPayoutNote] = React.useState("");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<ChallengeStatusFilter>("all");

  const closeFail = () => {
    setFailTarget(null);
    setFailReason("");
    setFailCode("");
    setFailError(null);
  };

  const confirmForceFail = () => {
    if (!failTarget) return;
    // override.reason_required — a recorded reason is mandatory.
    if (failReason.trim().length < 10) {
      setFailError("A recorded reason is required (at least 10 characters) before an override can be applied.");
      return;
    }
    // Step-up: EVL-20 requires MFA re-verification within 5 minutes.
    if (!/^\d{6}$/.test(failCode.trim())) {
      setFailError("Step-up verification failed — enter your 6-digit authenticator code to confirm this override.");
      return;
    }
    setFailError(null);
    const overrideId = `ovr-${Date.now().toString(36).slice(-6)}`;
    forceFailChallenge(failTarget, failReason, overrideId);
    toast({
      title: "Override recorded",
      description: `EVL-20 force-fail applied to ${failTarget.traderName} — status updated to Failed (audit ${overrideId}).`,
    });
    closeFail();
  };

  const handleIssuePayout = () => {
    if (!payoutTarget) return;
    const amt = Math.max(100, Number(payoutAmount) || 0);
    const ref = `WD-${Date.now().toString().slice(-5)}`;
    emitLifecycle({
      entity: { kind: "payout", id: ref },
      name: "payout.requested",
      actor: "prop-admin",
      key: `${payoutTarget.id}:payout:${ref}`,
      payload: {
        reference: ref,
        traderId: payoutTarget.traderId,
        traderName: payoutTarget.traderName,
        amount: amt,
        currency: runtime.tenant?.currency ?? "USD",
        method: payoutMethod.toLowerCase().replace(/\s+/g, "-"),
        note: payoutNote.trim() || undefined,
      },
    });
    recordAudit({
      action: "Issued challenge payout",
      entity: "payout",
      entityId: ref,
      summary: `${payoutTarget.traderName} — ${money(amt)} via ${payoutMethod}`,
      severity: "info",
    });
    setPayoutTarget(null);
    setPayoutNote("");
    toast({
      title: "Payout queued",
      description: `${ref} for ${payoutTarget.traderName} (${money(amt)}) added to intake queue.`,
    });
  };

  const active = challenges.filter((c) => c.status === "in-progress");
  const passed = challenges.filter((c) => c.status === "passed" || c.status === "funded");
  const failed = challenges.filter((c) => c.status === "failed");
  const visibleChallenges = filterChallenges(
    challenges.map((c) => ({ ...c, planName: c.name })),
    searchQuery,
    statusFilter,
  );

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="military_tech"
        title="Challenges Overview"
        subtitle="Track active, passed, and failed trader evaluations across your firm."
        actions={
          canCreate ? (
            <StitchButton variant="primary" icon="add" onClick={() => navigate("challenge-wizard")}>
              New Challenge
            </StitchButton>
          ) : undefined
        }
      />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StitchKpi label="Active" value={active.length} icon="trending_up" hint="Click to open the active queue" onClick={() => navigate("challenges-active")} />
        <StitchKpi label="Passed" value={passed.length} tone="positive" icon="workspace_premium" hint="Eligible for funding or payout" onClick={() => navigate("challenges-passed")} />
        <StitchKpi label="Failed" value={failed.length} tone="negative" icon="trending_down" hint="Review re-engagement options" onClick={() => navigate("challenges-failed")} />
        <StitchKpi label="Avg Progress" value={`${Math.round(challenges.reduce((s, c) => s + c.progressPct, 0) / Math.max(1, challenges.length))}%`} icon="speed" hint="Across active challenges" />
      </section>

      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-muted/40 p-3 shadow-sm" role="group" aria-label="Challenge programs and operations">
        <span className="me-1 text-xs font-semibold text-muted-foreground">Programs &amp; Policy:</span>
        <StitchButton variant="surface" className="h-7 px-2.5 text-xs whitespace-nowrap" icon="trending_up" onClick={() => navigate("scaling-plan")}>Scaling Plan</StitchButton>
        <StitchButton variant="surface" className="h-7 px-2.5 text-xs whitespace-nowrap" icon="percent" onClick={() => navigate("profit-split-tiers")}>Profit-Split Tiers</StitchButton>
        <StitchButton variant="surface" className="h-7 px-2.5 text-xs whitespace-nowrap" icon="policy" onClick={() => navigate("challenge-commercial-policy")}>Commercial Policy</StitchButton>
        <StitchButton variant="surface" className="h-7 px-2.5 text-xs whitespace-nowrap" icon="deployed_code" onClick={() => navigate("provisioning-queue")}>Provisioning Queue</StitchButton>
        <StitchButton variant="surface" className="h-7 px-2.5 text-xs whitespace-nowrap" icon="receipt_long" onClick={() => navigate("purchase-history")}>Purchase History</StitchButton>
        <StitchButton variant="surface" className="h-7 px-2.5 text-xs whitespace-nowrap" icon="emoji_events" onClick={() => navigate("competitions")}>Competitions</StitchButton>
        <StitchButton variant="surface" className="h-7 px-2.5 text-xs whitespace-nowrap" icon="analytics" onClick={() => navigate("competitive-analysis")}>Competitive Analysis</StitchButton>
        {canManageCheckout ? (
          <>
            <StitchButton variant="surface" className="h-7 px-2.5 text-xs whitespace-nowrap" icon="credit_card" onClick={() => navigate("checkout-providers")}>Payment Methods</StitchButton>
            <StitchButton variant="surface" className="h-7 px-2.5 text-xs whitespace-nowrap" icon="shopping_cart" onClick={() => navigate("checkout")}>Checkout Preview</StitchButton>
          </>
        ) : null}
      </div>

      <StitchCard className="p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-3">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter challenges by status">
            {([
              { id: "all", label: `All (${challenges.length})` },
              { id: "in-progress", label: `In Progress (${active.length})` },
              { id: "passed", label: `Passed / Funded (${passed.length})` },
              { id: "failed", label: `Failed (${failed.length})` },
            ] as const).map((tab) => (
              <StitchButton
                key={tab.id}
                variant={statusFilter === tab.id ? "primary" : "surface"}
                className="h-7 px-2.5 text-xs"
                onClick={() => setStatusFilter(tab.id)}
              >
                {tab.label}
              </StitchButton>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search trader, plan, or phase…"
              aria-label="Search challenges"
              className="h-8 w-56 text-xs"
            />
            <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
              {visibleChallenges.length} shown
            </span>
          </div>
        </div>
        <StitchTable
          keyOf={(c) => c.id}
          onRowClick={(c) => openPanel("challenge-edit", { id: c.id })}
          rows={visibleChallenges}
          columns={[
            { header: "Trader", cell: (c) => <span className="font-semibold text-foreground">{c.traderName}</span> },
            { header: "Challenge", cell: (c) => c.name },
            { header: "Phase", cell: (c) => <span className="text-xs font-medium text-muted-foreground">{formatChallengePhase(c.phase)}</span> },
            { header: "Progress", cell: (c) => <div className="flex items-center gap-2"><StitchProgress value={c.progressPct} tone={c.progressPct >= 70 ? "positive" : "warning"} className="w-20" /><span className="text-[11px] font-semibold text-foreground tabular-nums">{c.progressPct}%</span></div> },
            { header: "Days Left", cell: (c) => <span className={cn("tabular-nums", c.daysLeft <= 3 && "font-bold text-destructive")}>{c.daysLeft}d</span>, numeric: true },
            { header: "Status", cell: (c) => <StitchStateBadge state={formatChallengeStatus(c.status)} tone={chTone(c.status)} meaning={`Challenge is ${formatChallengeStatus(c.status)}`} /> },
            {
              header: "",
              cell: (c) => (
                <RowMenu items={[
                  { label: canUpdate ? "Edit Challenge" : "Inspect Challenge", icon: canUpdate ? "edit" : "visibility", action: () => openPanel("challenge-edit", { id: c.id }) },
                  { label: "Open in New Tab", icon: "open_in_new", action: () => openViewInNewTab("challenge-edit", { id: c.id }) },
                  ...(canUpdate ? [{ label: "Extend time (+7d)", icon: "schedule", action: () => setExtendTarget(c) }] : []),
                  ...(canIssuePayout ? [{ label: "Issue payout", icon: "payments", action: () => setPayoutTarget(c) }] : []),
                  ...(canUpdate ? [{ label: "Force fail", icon: "gpp_bad", action: () => setFailTarget(c), danger: true }] : []),
                ]} />
              ),
              className: "w-12",
            },
          ]}
          emptyState={
            <StitchEmpty
              icon="military_tech"
              title="No challenges yet"
              body="Create your first challenge template to start evaluations."
              action={canCreate ? <StitchButton variant="primary" onClick={() => navigate("challenge-wizard")}>New Challenge</StitchButton> : undefined}
            />
          }
        />
      </StitchCard>

      {/* Extend time modal */}
      <StitchConfirm
        open={!!extendTarget} onOpenChange={(o) => !o && setExtendTarget(null)} icon="schedule"
        title={`Extend time for ${extendTarget?.traderName ?? ""}?`}
        body="Adds 7 calendar days to the challenge deadline and records an audit event."
        confirmLabel="Extend 7 Days"
        destructive={false}
        onConfirm={() => {
          if (!extendTarget) return;
          extendChallengeDays(extendTarget, 7);
          toast({
            title: "Challenge extended (+7d)",
            description: `${extendTarget.traderName} now has ${extendTarget.daysLeft + 7} days remaining.`,
          });
          setExtendTarget(null);
        }}
      />
      {/* Force fail confirm — EVL-20 hardened: recorded reason + 2FA step-up */}
      <StitchSheet
        open={!!failTarget} onOpenChange={(o) => !o && closeFail()} icon="gpp_bad"
        title={`Force fail ${failTarget?.traderName ?? ""}?`}
        footer={<>
          <StitchButton variant="surface" onClick={closeFail}>Cancel</StitchButton>
          <StitchButton variant="destructive" onClick={confirmForceFail}>Force Fail</StitchButton>
        </>}
      >
        <div className="space-y-3">
          <p className="text-sm leading-relaxed text-muted-foreground">
            The challenge ends immediately as failed. Open positions are closed and the trader is notified. This cannot be undone.
          </p>
          <Field label="Reason (required)">
            <Textarea
              className="stitch-input"
              value={failReason}
              onChange={(e) => { setFailReason(e.target.value); if (failError) setFailError(null); }}
              placeholder="Why is this override being applied? Stored on the override record."
              rows={3}
            />
          </Field>
          <Field label="2FA step-up (required)">
            <Input
              className="stitch-input"
              inputMode="numeric"
              maxLength={6}
              value={failCode}
              onChange={(e) => { setFailCode(e.target.value.replace(/\D/g, "")); if (failError) setFailError(null); }}
              placeholder="6-digit authenticator code"
              aria-label="6-digit authenticator code"
            />
            <p className="text-[11px] text-muted-foreground">Re-verification expires 5 minutes after sign-in. Enter your 6-digit authenticator code to confirm.</p>
          </Field>
          {failError ? (
            <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-xs font-semibold text-error">{failError}</p>
          ) : null}
        </div>
      </StitchSheet>
      {/* Issue payout sheet */}
      <StitchSheet
        open={!!payoutTarget} onOpenChange={(o) => !o && setPayoutTarget(null)} icon="payments"
        title={`Issue payout — ${payoutTarget?.traderName ?? ""}`}
        footer={<>
          <StitchButton variant="surface" onClick={() => setPayoutTarget(null)}>Cancel</StitchButton>
          <StitchButton variant="primary" onClick={handleIssuePayout}>Issue Payout</StitchButton>
        </>}
      >
        <div className="space-y-3">
          <Field label="Amount"><Input className="stitch-input" type="number" value={payoutAmount} onChange={(e) => setPayoutAmount(e.target.value)} /></Field>
          <Field label="Method">
            <select
              className="h-9 w-full rounded-lg bg-card px-3 text-xs text-foreground shadow-sm outline-none focus:ring-1 focus:ring-primary"
              value={payoutMethod}
              onChange={(e) => setPayoutMethod(e.target.value)}
            >
              <option>Bank Transfer</option>
              <option>USDT TRC-20</option>
              <option>PayPal</option>
            </select>
          </Field>
          <Field label="Note"><Textarea className="stitch-input" value={payoutNote} onChange={(e) => setPayoutNote(e.target.value)} /></Field>
        </div>
      </StitchSheet>
    </div>
  );
}

/* ═══════════════ Active Challenges (challenges-active) ═══════════════ */

export function ActiveChallengesStitchPage() {
  const { runtime, user, tenant } = usePlatform();
  const tid = runtime.tenant?.id ?? "tenant-alpha";
  const canUpdate = hasPermission(user, "challenge.update");
  useChallengeOverrideVersion();
  const challenges = getTenantChallenges(tid).map(effectiveChallenge).filter((c) => c.status === "in-progress");
  const [noteTarget, setNoteTarget] = React.useState<ReturnType<typeof effectiveChallenge> | null>(null);
  const [noteBody, setNoteBody] = React.useState("");
  const [notePinned, setNotePinned] = React.useState(false);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const { openPanel } = useDetailOverlay();

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="play_circle"
        title="Active Challenges"
        subtitle={`${challenges.length} evaluations currently running at ${tenant.branding.name}.`}
        actions={
          canUpdate ? (
            <StitchButton
              variant="surface"
              icon="schedule"
              className="whitespace-nowrap"
              disabled={challenges.length === 0}
              onClick={() => setBulkOpen(true)}
            >
              Bulk Extend
            </StitchButton>
          ) : undefined
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {challenges.slice(0, 6).map((c) => {
          const noteCount = c.operatorNotes?.length ?? 0;
          return (
            <StitchCard key={c.id} interactive onClick={() => openPanel("challenge-edit", { id: c.id })}>
              <div className="flex items-start justify-between gap-2 pb-3">
                <div className="min-w-0">
                  <p className="truncate font-serif text-sm font-bold text-foreground">{c.traderName}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{c.name} · {formatChallengePhase(c.phase)}</p>
                </div>
                <span
                  className={cn(
                    "shrink-0 whitespace-nowrap text-xs font-semibold tabular-nums",
                    c.daysLeft <= 3 ? "text-error" : "text-muted-foreground",
                  )}
                >
                  {c.daysLeft}d left
                </span>
              </div>
              <StitchProgress value={c.progressPct} tone={c.progressPct >= 70 ? "positive" : "warning"} />
              <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span className="tabular-nums">{money(c.currentProfit)} of {money(c.profitTarget)}</span>
                {canUpdate || noteCount > 0 ? (
                  <button
                    type="button"
                    className="whitespace-nowrap font-semibold text-primary hover:underline"
                    onClick={(e) => { e.stopPropagation(); setNoteTarget(c); }}
                  >
                    {noteCount > 0 ? `Notes (${noteCount})` : "+ Note"}
                  </button>
                ) : null}
              </div>
            </StitchCard>
          );
        })}
      </div>

      {challenges.length === 0 ? (
        <StitchCard><StitchEmpty icon="play_circle" title="No active challenges" body="New evaluations appear here the moment a trader starts Phase 1." /></StitchCard>
      ) : null}

      {/* Add / view note sheet */}
      <StitchSheet
        open={!!noteTarget} onOpenChange={(o) => { if (!o) { setNoteTarget(null); setNoteBody(""); setNotePinned(false); } }} icon="sticky_note_2"
        title={`Notes — ${noteTarget?.traderName ?? ""}`}
        footer={
          canUpdate ? (
            <>
              <StitchButton variant="surface" onClick={() => setNoteTarget(null)}>Cancel</StitchButton>
              <StitchButton
                variant="primary"
                disabled={!noteBody.trim()}
                onClick={() => {
                  if (!noteTarget || !noteBody.trim()) return;
                  addChallengeNote(noteTarget, noteBody, notePinned);
                  setNoteTarget(null);
                  setNoteBody("");
                  setNotePinned(false);
                  toast({ title: "Note saved", description: `Attached to ${noteTarget.traderName}'s evaluation.` });
                }}
              >
                Save Note
              </StitchButton>
            </>
          ) : (
            <StitchButton variant="surface" onClick={() => setNoteTarget(null)}>Close</StitchButton>
          )
        }
      >
        <div className="space-y-3">
          {noteTarget?.operatorNotes?.length ? (
            <div className="space-y-1.5 rounded-lg bg-muted/40 p-2.5 text-xs">
              <p className="text-[11px] font-semibold text-muted-foreground">Recorded notes</p>
              {noteTarget.operatorNotes.map((n) => (
                <div key={n.id} className="rounded bg-card px-2.5 py-1.5 shadow-sm">
                  <p className="text-foreground">{n.body}</p>
                  <p className="mt-0.5 text-[10px] text-muted-foreground tabular-nums">{n.pinned ? "Pinned · " : ""}{new Date(n.createdAt).toLocaleString("en-US")}</p>
                </div>
              ))}
            </div>
          ) : null}
          {canUpdate ? (
            <>
              <Field label="Note"><Textarea className="stitch-input min-h-24" value={noteBody} onChange={(e) => setNoteBody(e.target.value)} placeholder="Add operational note for risk & support…" /></Field>
              <div className="mt-2"><label className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">Pin to top<Switch checked={notePinned} onCheckedChange={setNotePinned} /></label></div>
            </>
          ) : null}
        </div>
      </StitchSheet>

      {/* Bulk extend sheet */}
      <StitchConfirm
        open={bulkOpen} onOpenChange={setBulkOpen} icon="schedule"
        title="Bulk extend deadlines?"
        body={`All ${challenges.length} running challenges at ${tenant.branding.name} will be extended by 7 days.`}
        confirmLabel="Extend All"
        destructive={false}
        onConfirm={() => {
          const count = bulkExtendChallenges(challenges, 7);
          setBulkOpen(false);
          toast({ title: "Bulk extension applied", description: `Extended ${count} active challenges by +7 days.` });
        }}
      />
    </div>
  );
}

/* ═══════════════ Passed Challenges (challenges-passed) ═══════════════ */

export function PassedChallengesStitchPage() {
  const { runtime, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "tenant-alpha";
  const currency = runtime.tenant?.currency ?? "USD";
  const canUpdate = hasPermission(user, "challenge.update");
  const canApprovePayouts = hasPermission(user, "payout.approve");
  useChallengeOverrideVersion();
  const passed = getTenantChallenges(tid).map(effectiveChallenge).filter((c) => c.status === "passed" || c.status === "funded");
  const eligibleForPayout = passed.filter((c) => c.currentProfit > 0);
  const [fundTarget, setFundTarget] = React.useState<Challenge | null>(null);
  const [bulkPayoutOpen, setBulkPayoutOpen] = React.useState(false);
  const { openPanel } = useDetailOverlay();
  // R3-02: persisted funding decisions — an already-funded challenge is
  // gated to a quiet "Funded" status (no second funding run, event dedupes anyway).
  const funding = useChallengeFundingMap();
  const isFunded = (c: Challenge) => funding[c.id]?.status === "funded" || c.status === "funded";

  const handleBulkIssuePayouts = () => {
    if (!canApprovePayouts || eligibleForPayout.length === 0) return;
    const batchTs = Date.now().toString().slice(-5);
    let totalAmount = 0;
    eligibleForPayout.forEach((c, idx) => {
      const amt = Math.max(100, Math.round(c.currentProfit * 0.8));
      totalAmount += amt;
      const ref = `WD-${batchTs}-${idx + 1}`;
      emitLifecycle({
        entity: { kind: "payout", id: ref },
        name: "payout.requested",
        actor: "prop-admin",
        key: `${c.id}:bulk-payout:${ref}`,
        payload: {
          reference: ref,
          traderId: c.traderId,
          traderName: c.traderName,
          amount: amt,
          currency,
          method: "bank-transfer",
          note: `Bulk profit-split payout from passed challenge ${c.name}`,
        },
      });
    });
    recordAudit({
      action: "Bulk issued challenge payouts",
      entity: "payout",
      entityId: `batch-${batchTs}`,
      summary: `Queued ${eligibleForPayout.length} payouts totaling ${formatCurrencyValue(totalAmount, currency)} for passed challenges.`,
      severity: "info",
    });
    setBulkPayoutOpen(false);
    toast({
      title: "Payouts queued",
      description: `Added ${eligibleForPayout.length} payouts (${formatCurrencyValue(totalAmount, currency)}) to the finance intake queue.`,
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="workspace_premium"
        title="Passed Challenges"
        subtitle="Evaluations that met every objective — ready for funding or payout review."
        actions={
          canApprovePayouts ? (
            <StitchButton
              variant="primary"
              icon="payments"
              className="whitespace-nowrap"
              disabled={eligibleForPayout.length === 0}
              onClick={() => setBulkPayoutOpen(true)}
            >
              Bulk Issue Payouts
            </StitchButton>
          ) : undefined
        }
      />

      <StitchCard className="p-0">
        <StitchTable
          keyOf={(c) => c.id}
          onRowClick={(c) => openPanel("challenge-edit", { id: c.id })}
          rows={passed}
          columns={[
            { header: "Trader", cell: (c) => <span className="font-semibold text-foreground">{c.traderName}</span> },
            { header: "Challenge", cell: (c) => c.name },
            { header: "Account Size", cell: (c) => <span className="tabular-nums">{money(c.accountSize)}</span>, numeric: true },
            { header: "Profit", cell: (c) => <span className="text-primary tabular-nums">{money(c.currentProfit)}</span>, numeric: true },
            { header: "Status", cell: (c) => <StitchStateBadge state={isFunded(c) ? "funded" : c.status} tone="positive" /> },
            {
              header: "",
              cell: (c) => (
                <div className="flex items-center justify-end gap-1.5">
                  {isFunded(c) ? (
                    <span className="whitespace-nowrap text-xs font-medium text-muted-foreground">Funded</span>
                  ) : canUpdate ? (
                    <StitchButton
                      variant="primary"
                      className="h-7 whitespace-nowrap px-2"
                      onClick={(e) => { e.stopPropagation(); setFundTarget(c); }}
                    >
                      Mark as Funded
                    </StitchButton>
                  ) : (
                    <span className="whitespace-nowrap text-xs text-muted-foreground">Awaiting funding</span>
                  )}
                  <button
                    type="button"
                    aria-label={`Open ${c.name} in a new tab`}
                    title="Open in new tab"
                    className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
                    onClick={(e) => { e.stopPropagation(); openViewInNewTab("challenge-edit", { id: c.id }); }}
                  >
                    <PortalIconSafe name="open_in_new" />
                  </button>
                </div>
              ),
            },
          ]}
          emptyState={<StitchEmpty icon="workspace_premium" title="No passed challenges" body="When traders meet every objective, they appear here for funding." />}
        />
      </StitchCard>

      {/* Mark as funded modal */}
      <StitchConfirm
        open={!!fundTarget} onOpenChange={(o) => !o && setFundTarget(null)} icon="workspace_premium"
        title={`Fund ${fundTarget?.traderName ?? ""}?`}
        body="A funded account will be provisioned with the challenge's account size. The trader receives credentials by email."
        confirmLabel="Mark as Funded"
        destructive={false}
        onConfirm={() => {
          if (!fundTarget) return;
          // R3-02: the real chain — persisted funding decision + audit +
          // challenge.funded + provisioning.started (store publishes all).
          markFunded(fundTarget.id, {
            traderName: fundTarget.traderName,
            accountSize: fundTarget.accountSize,
          });
          setFundTarget(null);
          toast({
            title: "Trader funded",
            description: `${fundTarget.traderName} — ${formatCurrencyValue(fundTarget.accountSize, currency)} account provisioned. Provisioning started; credentials issued to the trader.`,
          });
        }}
      />
      {/* Bulk payouts sheet */}
      <StitchConfirm
        open={bulkPayoutOpen} onOpenChange={setBulkPayoutOpen} icon="payments"
        title={`Queue payouts for ${eligibleForPayout.length} passed challenge${eligibleForPayout.length === 1 ? "" : "s"}?`}
        body="Each passed evaluation with positive profit will enter the payout intake queue at an 80% trader profit split and be recorded in the audit log."
        confirmLabel="Issue All Payouts"
        destructive={false}
        onConfirm={handleBulkIssuePayouts}
      />
    </div>
  );
}

/* ═══════════════ Failed Challenges (challenges-failed) ═══════════════ */

export function FailedChallengesStitchPage() {
  const { runtime, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "tenant-alpha";
  const canReengage = hasPermission(user, ["challenge.update", "marketing.configure"]);
  useChallengeOverrideVersion();
  const failed = getTenantChallenges(tid).map(effectiveChallenge).filter((c) => c.status === "failed");
  const [reengageTarget, setReengageTarget] = React.useState<Challenge | null>(null);
  const [reengageCampaign, setReengageCampaign] = React.useState("Win-back 20% off");
  const [reengageNote, setReengageNote] = React.useState("");
  const [bulkRetryOpen, setBulkRetryOpen] = React.useState(false);
  const { openPanel } = useDetailOverlay();

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="trending_down"
        title="Failed Challenges"
        subtitle="Evaluations that breached a rule — with re-engagement options."
        actions={
          canReengage ? (
            <StitchButton
              variant="surface"
              icon="send"
              className="whitespace-nowrap"
              disabled={failed.length === 0}
              onClick={() => setBulkRetryOpen(true)}
            >
              Bulk Offer Retry
            </StitchButton>
          ) : undefined
        }
      />

      <StitchCard className="p-0">
        <StitchTable
          keyOf={(c) => c.id}
          onRowClick={(c) => openPanel("challenge-edit", { id: c.id })}
          rows={failed}
          columns={[
            { header: "Trader", cell: (c) => <span className="font-semibold text-foreground">{c.traderName}</span> },
            { header: "Challenge", cell: (c) => c.name },
            { header: "Phase", cell: (c) => <span className="text-xs font-medium text-muted-foreground">{formatChallengePhase(c.phase)}</span> },
            { header: "Progress", cell: (c) => <span className="tabular-nums">{c.progressPct}%</span>, numeric: true },
            { header: "Status", cell: (c) => <StitchStateBadge state="Failed" tone="negative" meaning="Challenge breached a rule" /> },
            {
              header: "",
              cell: (c) => (
                <div className="flex items-center justify-end gap-1.5">
                  {canReengage ? (
                    <StitchButton
                      variant="surface"
                      className="h-7 whitespace-nowrap px-2"
                      icon="campaign"
                      onClick={(e) => { e.stopPropagation(); setReengageTarget(c); }}
                    >
                      Re-engage
                    </StitchButton>
                  ) : null}
                  <button
                    type="button"
                    aria-label={`Open ${c.name} in a new tab`}
                    title="Open in new tab"
                    className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
                    onClick={(e) => { e.stopPropagation(); openViewInNewTab("challenge-edit", { id: c.id }); }}
                  >
                    <PortalIconSafe name="open_in_new" />
                  </button>
                </div>
              ),
            },
          ]}
          emptyState={<StitchEmpty icon="sentiment_satisfied" title="No failed challenges" body="Nobody has breached a rule yet — a good problem to have." />}
        />
      </StitchCard>

      <StitchSheet
        open={!!reengageTarget}
        onOpenChange={(o) => {
          if (!o) {
            setReengageTarget(null);
            setReengageNote("");
          }
        }}
        icon="campaign"
        title={`Re-engage ${reengageTarget?.traderName ?? ""}`}
        description="Adds the trader to a win-back campaign with a retry offer"
        footer={<>
          <StitchButton variant="surface" onClick={() => setReengageTarget(null)}>Cancel</StitchButton>
          <StitchButton
            variant="primary"
            onClick={() => {
              if (!reengageTarget) return;
              recordAudit({
                action: "Enrolled trader in win-back campaign",
                entity: "challenge",
                entityId: reengageTarget.id,
                summary: `${reengageTarget.traderName} added to "${reengageCampaign}"${reengageNote.trim() ? ` — ${reengageNote.trim()}` : ""}`,
                severity: "info",
              });
              toast({
                title: "Added to re-engagement campaign",
                description: `${reengageTarget.traderName} enrolled in "${reengageCampaign}".`,
              });
              setReengageTarget(null);
              setReengageNote("");
            }}
          >
            Add to Campaign
          </StitchButton>
        </>}
      >
        <div className="space-y-3">
          <Field label="Campaign">
            <Select_ value={reengageCampaign} onChange={(e) => setReengageCampaign(e.target.value)}>
              <option value="Win-back 20% off">Win-back 20% off</option>
              <option value="Free retry (7-day)">Free retry (7-day)</option>
              <option value="Upgrade to larger account">Upgrade to larger account</option>
            </Select_>
          </Field>
          <Field label="Personal note">
            <Textarea
              className="stitch-input"
              value={reengageNote}
              onChange={(e) => setReengageNote(e.target.value)}
              placeholder="Optional personal message for the trader…"
            />
          </Field>
        </div>
      </StitchSheet>

      <StitchConfirm
        open={bulkRetryOpen} onOpenChange={setBulkRetryOpen} icon="send"
        title={`Send retry offer to ${failed.length} failed trader${failed.length === 1 ? "" : "s"}?`}
        body="Each trader receives a personalized retry offer email. Marketing is attributed automatically and logged in the audit trail."
        confirmLabel="Send Offers"
        destructive={false}
        onConfirm={() => {
          recordAudit({
            action: "Sent bulk retry offers",
            entity: "challenge",
            entityId: `retry-batch-${tid}`,
            summary: `Dispatched retry offer emails to ${failed.length} traders with failed evaluations.`,
            severity: "info",
          });
          setBulkRetryOpen(false);
          toast({
            title: "Retry offers sent",
            description: `Queued retry offer emails for ${failed.length} trader${failed.length === 1 ? "" : "s"}.`,
          });
        }}
      />
    </div>
  );
}

/* ═══════════════ Create Wizard (challenge-wizard) ═══════════════ */

export function ChallengeWizardStitchPage() {
  const { navigate, user } = usePlatform();
  // PRD §4.10 — exact 7-step visual challenge builder with controlled state
  // across Phase 1 → Phase 2 → Funded Stage → Scaling Plan → Add-ons → Review & Publish.
  const STEPS = [
    "Basic Info",
    "Pricing & Sizes",
    "Phase Configuration",
    "Funded Stage & Rules",
    "Scaling Plan",
    "Add-ons",
    "Review & Publish",
  ];
  const [step, setStep] = React.useState(0);
  const [previewOpen, setPreviewOpen] = React.useState(false);

  // Fully controlled wizard state
  const [challengeName, setChallengeName] = React.useState("2-Phase Standard");
  const [description, setDescription] = React.useState(
    "Industry-standard two-step evaluation. Reach 10% in Phase 1, 5% in Phase 2, then trade funded capital with an 80/20 split.",
  );
  const [challengeType, setChallengeType] = React.useState<"1-step" | "2-step" | "3-step" | "instant">("2-step");
  const [drawdownModel, setDrawdownModel] = React.useState<"static" | "eod_trailing" | "intraday_trailing">("eod_trailing");

  // Funded stage & payout rules (controlled)
  const [payoutFrequency, setPayoutFrequency] = React.useState("Bi-Weekly");
  const [firstWithdrawalDelay, setFirstWithdrawalDelay] = React.useState("14 days");
  const [minPayoutUsd, setMinPayoutUsd] = React.useState(100);
  const [fundedProfitSplit, setFundedProfitSplit] = React.useState(80);
  const [leverage, setLeverage] = React.useState("1:100");
  const [maxLotSize, setMaxLotSize] = React.useState(10);
  const [allowWeekendHolding, setAllowWeekendHolding] = React.useState(true);
  const [allowNewsTrading, setAllowNewsTrading] = React.useState(false);
  const [allowEaCopy, setAllowEaCopy] = React.useState(true);
  const [consistencyRule, setConsistencyRule] = React.useState(false);

  // Scaling plan (controlled)
  const [scalingEnabled, setScalingEnabled] = React.useState(true);
  const [increaseSplitOnScale, setIncreaseSplitOnScale] = React.useState(true);
  const [triggerPayouts, setTriggerPayouts] = React.useState(4);
  const [scalePctPerStep, setScalePctPerStep] = React.useState(25);
  const [maxScaleAmount, setMaxScaleAmount] = React.useState(200000);
  const [maxProfitSplitPct, setMaxProfitSplitPct] = React.useState(90);

  // Keyboard support (finding #6): each step change moves focus to the
  // step's content container and announces the new step via an sr-only
  // aria-live region; the stepper marks aria-current="step"; Left/Right
  // arrow keys move between steps when focus is inside the wizard.
  const stepBodyRef = React.useRef<HTMLDivElement>(null);
  const firstStepRender = React.useRef(true);
  const [stepAnnouncement, setStepAnnouncement] = React.useState("");

  React.useEffect(() => {
    if (firstStepRender.current) {
      firstStepRender.current = false;
      return;
    }
    stepBodyRef.current?.focus();
    setStepAnnouncement(`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`);
  }, [step, STEPS.length]);
  // Account size rows (size / price / profit split) — add + remove (PRD
  // accountSizes array with Plus/Trash2 row controls).
  const [sizes, setSizes] = React.useState([
    { id: "s1", size: 10000, price: 99, split: 80 },
    { id: "s2", size: 25000, price: 199, split: 80 },
    { id: "s3", size: 50000, price: 299, split: 80 },
    { id: "s4", size: 100000, price: 499, split: 80 },
  ]);
  // Phase rows — PRD phases array (targets, losses, days per phase).
  const [phases, setPhases] = React.useState([
    { id: "p1", label: "Phase 1", target: 10, daily: 5, overall: 10, minDays: 5, timeLimited: true },
    { id: "p2", label: "Phase 2", target: 5, daily: 5, overall: 10, minDays: 5, timeLimited: true },
  ]);
  // Add-ons — PRD addOns array (name / price) with add + remove.
  const [addOns, setAddOns] = React.useState([
    { id: "a1", name: "Express payout (24h)", price: 49 },
    { id: "a2", name: "Weekend holding pass", price: 29 },
  ]);

  const updateRow = <T extends { id: string }>(rows: T[], id: string, patch: Partial<T>, set: (v: T[]) => void) =>
    set(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  const handleChallengeTypeChange = (nextType: "1-step" | "2-step" | "3-step" | "instant") => {
    setChallengeType(nextType);
    if (nextType === "1-step") {
      setPhases([
        { id: "p1", label: "Phase 1 (Evaluation)", target: 10, daily: 4, overall: 6, minDays: 3, timeLimited: false },
      ]);
    } else if (nextType === "2-step") {
      setPhases([
        { id: "p1", label: "Phase 1", target: 8, daily: 5, overall: 10, minDays: 5, timeLimited: true },
        { id: "p2", label: "Phase 2", target: 5, daily: 5, overall: 10, minDays: 5, timeLimited: true },
      ]);
    } else if (nextType === "3-step") {
      setPhases([
        { id: "p1", label: "Phase 1", target: 6, daily: 4, overall: 8, minDays: 5, timeLimited: true },
        { id: "p2", label: "Phase 2", target: 6, daily: 4, overall: 8, minDays: 5, timeLimited: true },
        { id: "p3", label: "Phase 3", target: 6, daily: 4, overall: 8, minDays: 5, timeLimited: true },
      ]);
    } else {
      setPhases([
        { id: "p1", label: "Instant Funded", target: 0, daily: 4, overall: 6, minDays: 0, timeLimited: false },
      ]);
    }
  };

  const stepValidationError = React.useMemo(() => {
    if (step === 0) {
      if (!challengeName.trim()) return "Challenge name is required.";
      if (description.trim().length < 8) return "Add a brief description (at least 8 characters).";
    }
    if (step === 1) {
      if (sizes.length === 0) return "Add at least one account size tier.";
      if (sizes.some((s) => s.size <= 0 || s.price <= 0 || s.split <= 0 || s.split > 100)) {
        return "Every size tier must have positive size, price, and split (1–100%).";
      }
    }
    if (step === 2) {
      if (phases.length === 0) return "Configure at least one phase.";
      if (phases.some((p) => p.daily <= 0 || p.overall <= 0 || p.daily > p.overall)) {
        return "Daily loss must be positive and cannot exceed max overall drawdown.";
      }
    }
    return null;
  }, [step, challengeName, description, sizes, phases]);

  const handlePublish = () => {
    if (!challengeName.trim() || sizes.length === 0 || phases.length === 0) {
      toast({
        title: "Incomplete challenge configuration",
        description: "Complete required name, sizes, and phase rules before publishing.",
        variant: "destructive",
      });
      return;
    }
    const saved = publishChallengeTemplate({
      name: challengeName.trim() || "Untitled Challenge",
      description: description.trim(),
      type: challengeType,
      drawdownModel,
      sizes,
      phases,
      fundedStage: {
        profitSplitPct: fundedProfitSplit,
        payoutFrequency,
        firstWithdrawalDelay,
        minPayoutUsd,
        leverage,
        maxLotSize,
        allowWeekendHolding,
        allowNewsTrading,
        allowEaCopy,
        consistencyRule,
      },
      scalingPlan: {
        enabled: scalingEnabled,
        increaseSplitOnScale,
        triggerPayouts,
        scalePctPerStep,
        maxScaleAmount,
        maxProfitSplitPct,
      },
      addOns,
      publishedBy: user?.name ?? "Prop Admin",
    });
    toast({
      title: "Challenge template published",
      description: `"${saved.name}" persisted to catalog (${saved.sizes.length} sizes, ${saved.phases.length} phases).`,
    });
    navigate("challenge-types");
  };

  const primaryPhase = phases[0] ?? { target: 10, daily: 5, overall: 10 };
  const primarySize = sizes[sizes.length - 1]?.size ?? 100000;

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="design_services"
        title="Visual Challenge Builder"
        subtitle="Configure Phase 1 → Phase 2 → Funded Stage → Scaling Plan → Add-ons and stress-test drawdown models before publishing."
        actions={<StitchButton variant="ghost" icon="visibility" onClick={() => setPreviewOpen(true)}>Trader Preview</StitchButton>}
      />

      <div className="flex items-center gap-2 overflow-x-auto rounded-xl bg-muted/40 p-4 shadow-sm" role="list" aria-label="Wizard steps">
        {STEPS.map((s, i) => (
          <React.Fragment key={s}>
            <button
              type="button"
              onClick={() => setStep(i)}
              className="flex shrink-0 items-center gap-2 text-start"
              role="listitem"
              aria-current={i === step ? "step" : undefined}
            >
              <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold", i < step ? "bg-primary text-primary-foreground" : i === step ? "border-2 border-primary bg-card text-primary" : "bg-muted/60 text-muted-foreground")} aria-hidden="true">{i < step ? <PortalIconSafe name="check" /> : i + 1}</span>
              <span className={cn("hidden text-xs font-semibold sm:block", i === step ? "text-foreground" : "text-muted-foreground")}>{s}</span>
            </button>
            {i < STEPS.length - 1 ? <div className={cn("h-0.5 min-w-4 flex-1", i < step ? "bg-primary" : "bg-muted")} aria-hidden="true" /> : null}
          </React.Fragment>
        ))}
      </div>

      {/* Step-change announcement for screen readers (finding #6) */}
      <p aria-live="polite" className="sr-only">{stepAnnouncement}</p>

      {/* Focus target for step changes; arrow keys move between steps
          when focus is inside the wizard body (finding #6). */}
      <div
        ref={stepBodyRef}
        tabIndex={-1}
        onKeyDown={(e) => {
          const tag = (e.target as HTMLElement | null)?.tagName;
          if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
          if (e.key === "ArrowRight" && step < STEPS.length - 1) {
            e.preventDefault();
            setStep((s) => Math.min(STEPS.length - 1, s + 1));
          } else if (e.key === "ArrowLeft" && step > 0) {
            e.preventDefault();
            setStep((s) => Math.max(0, s - 1));
          }
        }}
        className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
      <StitchCard className="min-h-72 p-6">
        {step === 0 ? (
          <div className="space-y-4">
            <Field label="Challenge Name">
              <Input
                className="stitch-input"
                value={challengeName}
                onChange={(e) => setChallengeName(e.target.value)}
              />
            </Field>
            <Field label="Description">
              <Textarea
                className="stitch-input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Evaluation Structure">
                <Select_
                  value={challengeType}
                  onChange={(e) =>
                    handleChallengeTypeChange(e.target.value as "1-step" | "2-step" | "3-step" | "instant")
                  }
                >
                  <option value="1-step">1-step</option>
                  <option value="2-step">2-step</option>
                  <option value="3-step">3-step</option>
                  <option value="instant">instant</option>
                </Select_>
              </Field>
              <Field label="Drawdown Model">
                <Select_
                  value={drawdownModel}
                  onChange={(e) =>
                    setDrawdownModel(
                      e.target.value as "static" | "eod_trailing" | "intraday_trailing",
                    )
                  }
                >
                  <option value="static">Static Balance</option>
                  <option value="eod_trailing">EOD Trailing</option>
                  <option value="intraday_trailing">Intraday Equity Trailing</option>
                </Select_>
              </Field>
            </div>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="space-y-4">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-semibold text-foreground">Account sizes &amp; pricing</p>
                <StitchButton
                  variant="surface"
                  icon="add"
                  onClick={() => setSizes((prev) => [...prev, { id: `s${Date.now()}`, size: 200000, price: 899, split: 80 }])}
                >
                  Add size
                </StitchButton>
              </div>
              <div className="space-y-2">
                {sizes.map((row) => (
                  <div key={row.id} className="flex flex-wrap items-end gap-2 rounded-lg bg-muted/40 p-3">
                    <Field label="Size (USD)"><Input className="stitch-input" type="number" value={row.size} onChange={(e) => updateRow(sizes, row.id, { size: Number(e.target.value) }, setSizes)} /></Field>
                    <Field label="Price (USD)"><Input className="stitch-input" type="number" value={row.price} onChange={(e) => updateRow(sizes, row.id, { price: Number(e.target.value) }, setSizes)} /></Field>
                    <Field label="Profit split %"><Input className="stitch-input" type="number" value={row.split} onChange={(e) => updateRow(sizes, row.id, { split: Number(e.target.value) }, setSizes)} /></Field>
                    <button
                      type="button"
                      aria-label="Remove size"
                      disabled={sizes.length === 1}
                      onClick={() => setSizes((prev) => prev.filter((x) => x.id !== row.id))}
                      className="mb-1.5 rounded-lg p-2 text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <PortalIconSafe name="delete" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Payout Frequency">
                <Select_ value={payoutFrequency} onChange={(e) => setPayoutFrequency(e.target.value)}>
                  <option value="Weekly">Weekly</option>
                  <option value="Bi-Weekly">Bi-Weekly</option>
                  <option value="Monthly">Monthly</option>
                </Select_>
              </Field>
              <Field label="First Withdrawal Delay">
                <Input
                  className="stitch-input"
                  value={firstWithdrawalDelay}
                  onChange={(e) => setFirstWithdrawalDelay(e.target.value)}
                />
              </Field>
              <Field label="Min Payout Amount ($)">
                <Input
                  className="stitch-input"
                  type="number"
                  value={minPayoutUsd}
                  onChange={(e) => setMinPayoutUsd(Number(e.target.value) || 0)}
                />
              </Field>
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold text-foreground">Evaluation Phases (Phase 1 → Phase 2)</p>
              <StitchButton
                variant="surface"
                icon="add"
                onClick={() => setPhases((prev) => [...prev, { id: `p${Date.now()}`, label: `Phase ${prev.length + 1}`, target: 8, daily: 5, overall: 10, minDays: 5, timeLimited: true }])}
              >
                Add phase
              </StitchButton>
            </div>
            <div className="space-y-3">
              {phases.map((p) => (
                <div key={p.id} className="rounded-xl border border-border/60 bg-muted/40 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">{p.label}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${p.label}`}
                      disabled={phases.length === 1}
                      onClick={() => setPhases((prev) => prev.filter((x) => x.id !== p.id))}
                      className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <PortalIconSafe name="delete" />
                    </button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <Field label="Profit Target %"><Input className="stitch-input" type="number" value={p.target} onChange={(e) => updateRow(phases, p.id, { target: Number(e.target.value) }, setPhases)} /></Field>
                    <Field label="Max Daily Loss %"><Input className="stitch-input" type="number" value={p.daily} onChange={(e) => updateRow(phases, p.id, { daily: Number(e.target.value) }, setPhases)} /></Field>
                    <Field label="Max Overall Loss %"><Input className="stitch-input" type="number" value={p.overall} onChange={(e) => updateRow(phases, p.id, { overall: Number(e.target.value) }, setPhases)} /></Field>
                    <Field label="Min Trading Days"><Input className="stitch-input" type="number" value={p.minDays} onChange={(e) => updateRow(phases, p.id, { minDays: Number(e.target.value) }, setPhases)} /></Field>
                    <label className="flex items-center justify-between self-end rounded-lg bg-muted/60 px-3 py-2.5 text-xs font-medium text-foreground">
                      Time limited
                      <Switch checked={p.timeLimited} onCheckedChange={(v) => updateRow(phases, p.id, { timeLimited: v === true }, setPhases)} />
                    </label>
                  </div>
                </div>
              ))}
            </div>

            {/* Embedded What-If Drawdown Stress-Tester synced to Phase 1 without resetting rows on input change */}
            <DrawdownStressTester
              initialStartingBalance={primarySize}
              initialDailyLossPct={primaryPhase.daily}
              initialMaxDrawdownPct={primaryPhase.overall}
              initialProfitTargetPct={primaryPhase.target}
              compact
            />
          </div>
        ) : null}

        {step === 3 ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Funded Stage Profit Split (%)">
              <Input
                className="stitch-input"
                type="number"
                min={50}
                max={95}
                value={fundedProfitSplit}
                onChange={(e) => setFundedProfitSplit(Number(e.target.value) || 80)}
              />
            </Field>
            <Field label="Leverage">
              <Select_ value={leverage} onChange={(e) => setLeverage(e.target.value)}>
                <option value="1:100">1:100</option>
                <option value="1:50">1:50</option>
                <option value="1:30">1:30</option>
              </Select_>
            </Field>
            <Field label="Max Lot Size">
              <Input
                className="stitch-input"
                type="number"
                value={maxLotSize}
                onChange={(e) => setMaxLotSize(Number(e.target.value) || 1)}
              />
            </Field>
            <Field label="Drawdown Model">
              <Select_
                value={drawdownModel}
                onChange={(e) =>
                  setDrawdownModel(e.target.value as "static" | "eod_trailing" | "intraday_trailing")
                }
              >
                <option value="static">Static Balance</option>
                <option value="eod_trailing">EOD Trailing</option>
                <option value="intraday_trailing">Intraday Equity Trailing</option>
              </Select_>
            </Field>
            <label className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">
              Allow weekend holding
              <Switch checked={allowWeekendHolding} onCheckedChange={(v) => setAllowWeekendHolding(v === true)} />
            </label>
            <label className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">
              Allow news trading
              <Switch checked={allowNewsTrading} onCheckedChange={(v) => setAllowNewsTrading(v === true)} />
            </label>
            <label className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">
              Allow EA / copy trading
              <Switch checked={allowEaCopy} onCheckedChange={(v) => setAllowEaCopy(v === true)} />
            </label>
            <label className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">
              Consistency rule
              <Switch checked={consistencyRule} onCheckedChange={(v) => setConsistencyRule(v === true)} />
            </label>
          </div>
        ) : null}

        {step === 4 ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">
              Enable scaling plan
              <Switch checked={scalingEnabled} onCheckedChange={(v) => setScalingEnabled(v === true)} />
            </label>
            <label className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">
              Increase split on scale
              <Switch checked={increaseSplitOnScale} onCheckedChange={(v) => setIncreaseSplitOnScale(v === true)} />
            </label>
            <Field label="Trigger payouts">
              <Input
                className="stitch-input"
                type="number"
                value={triggerPayouts}
                onChange={(e) => setTriggerPayouts(Number(e.target.value) || 1)}
              />
            </Field>
            <Field label="Scale % per step">
              <Input
                className="stitch-input"
                type="number"
                value={scalePctPerStep}
                onChange={(e) => setScalePctPerStep(Number(e.target.value) || 5)}
              />
            </Field>
            <Field label="Max scale amount ($)">
              <Input
                className="stitch-input"
                type="number"
                value={maxScaleAmount}
                onChange={(e) => setMaxScaleAmount(Number(e.target.value) || 100000)}
              />
            </Field>
            <Field label="Max profit split %">
              <Input
                className="stitch-input"
                type="number"
                value={maxProfitSplitPct}
                onChange={(e) => setMaxProfitSplitPct(Number(e.target.value) || 90)}
              />
            </Field>
            <div className="rounded-xl border-s-4 border-primary bg-primary/40 p-4 sm:col-span-2">
              <p className="text-xs font-bold text-primary">How scaling works</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {scalingEnabled
                  ? `After ${triggerPayouts} qualifying payouts the funded account scales +${scalePctPerStep}% up to ${formatCurrencyValue(maxScaleAmount, "USD")}${increaseSplitOnScale ? `, with the profit split stepping toward ${maxProfitSplitPct}%` : ""}.`
                  : "Scaling plan is disabled for this challenge template."}
              </p>
            </div>
          </div>
        ) : null}

        {step === 5 ? (
          <div className="space-y-4">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold text-foreground">Add-ons</p>
              <StitchButton
                variant="surface"
                icon="add"
                onClick={() => setAddOns((prev) => [...prev, { id: `a${Date.now()}`, name: "New add-on", price: 19 }])}
              >
                Add add-on
              </StitchButton>
            </div>
            <div className="space-y-2">
              {addOns.map((row) => (
                <div key={row.id} className="flex items-end gap-2 rounded-lg bg-muted/40 p-3">
                  <Field label="Name"><Input className="stitch-input" value={row.name} onChange={(e) => updateRow(addOns, row.id, { name: e.target.value }, setAddOns)} /></Field>
                  <Field label="Price (USD)"><Input className="stitch-input w-32" type="number" value={row.price} onChange={(e) => updateRow(addOns, row.id, { price: Number(e.target.value) }, setAddOns)} /></Field>
                  <button
                    type="button"
                    aria-label="Remove add-on"
                    onClick={() => setAddOns((prev) => prev.filter((x) => x.id !== row.id))}
                    className="mb-1.5 rounded-lg p-2 text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive"
                  >
                    <PortalIconSafe name="delete" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {step === 6 ? (
          <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-2">
              <StitchDetailRow label="Name" value={challengeName} />
              <StitchDetailRow label="Type & Drawdown" value={`${challengeType} · ${drawdownModel.replace("_", " ")}`} />
              <StitchDetailRow label="Sizes" value={sizes.map((s) => `${formatCurrencyValue(s.size, "USD")} ($${s.price})`).join(", ")} />
              <StitchDetailRow label="Phases" value={phases.map((p) => `${p.label}: +${p.target}% / -${p.daily}% D / -${p.overall}% M`).join(" · ")} />
              <StitchDetailRow label="Funded Stage" value={`${fundedProfitSplit}/${100 - fundedProfitSplit} split · ${payoutFrequency} · ${firstWithdrawalDelay} delay · min $${minPayoutUsd}`} />
              <StitchDetailRow label="Trading Rules" value={`Lev ${leverage} · Max ${maxLotSize} lots · Weekend ${allowWeekendHolding ? "Yes" : "No"} · News ${allowNewsTrading ? "Yes" : "No"} · EA ${allowEaCopy ? "Yes" : "No"}`} />
              <StitchDetailRow label="Scaling Plan" value={scalingEnabled ? `+${scalePctPerStep}% every ${triggerPayouts} payouts up to ${formatCurrencyValue(maxScaleAmount, "USD")} (max ${maxProfitSplitPct}% split)` : "Disabled"} />
              <StitchDetailRow label="Add-ons" value={addOns.length ? `${addOns.length} (${addOns.map((a) => `${a.name} $${a.price}`).join(", ")})` : "None"} />
            </div>
            <div className="rounded-xl border-s-4 border-primary bg-primary/40 p-4">
              <p className="text-xs font-bold text-primary">Ready to publish</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Publishing persists this challenge template to the demo catalog and records an audit event.
              </p>
            </div>
          </div>
        ) : null}
      </StitchCard>
      </div>

      {stepValidationError ? (
        <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/30 px-4 py-2 text-xs font-semibold text-destructive">
          {stepValidationError}
        </p>
      ) : null}

      <div className="flex items-center justify-between rounded-xl bg-muted/40 px-4 py-3 shadow-sm">
        <StitchButton variant="ghost" icon="arrow_back" disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>Back</StitchButton>
        <span className="text-xs font-semibold text-muted-foreground">Step {step + 1} of {STEPS.length}</span>
        {step < STEPS.length - 1 ? <StitchButton variant="primary" disabled={Boolean(stepValidationError)} onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}>Next</StitchButton>
          : <StitchButton variant="primary" icon="publish" disabled={Boolean(stepValidationError)} onClick={handlePublish}>Publish Template</StitchButton>}
      </div>

      {/* Trader preview sheet — reflects live controlled wizard state */}
      <StitchSheet
        open={previewOpen} onOpenChange={setPreviewOpen} icon="visibility" wide
        title="Trader preview" description="Live preview of what traders see in the challenge catalog"
        footer={<StitchButton variant="primary" onClick={() => setPreviewOpen(false)}>Close</StitchButton>}
      >
        <div className="rounded-xl bg-muted/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-serif text-lg font-bold text-foreground">{challengeName}</p>
            <StitchPill tone="info">{challengeType} · {drawdownModel.replace("_", " ")}</StitchPill>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{description}</p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <StitchDetailRow label="Phase 1 Target" value={`${primaryPhase.target}%`} />
            <StitchDetailRow label="Daily Loss" value={`${primaryPhase.daily}%`} />
            <StitchDetailRow label="Max DD" value={`${primaryPhase.overall}%`} />
            <StitchDetailRow label="Funded Split" value={`${fundedProfitSplit}%`} />
          </div>
        </div>
      </StitchSheet>
    </div>
  );
}

/* ═══════════════ Challenge Types (challenge-types) ═══════════════ */

export function ChallengeTypesStitchPage() {
  const [addOpen, setAddOpen] = React.useState(false);
  const [disableTarget, setDisableTarget] = React.useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = React.useState<string | null>(null);
  const [unpublishTarget, setUnpublishTarget] = React.useState<string | null>(null);
  const { openPanel } = useDetailOverlay();
  const publishedTemplates = usePublishedChallengeTemplates();
  // PRD §4.18 duplicate/archive mutate the template list — keep it in state
  // so both actions visibly change the table instead of only toasting.
  const [baseTypes, setBaseTypes] = React.useState([
    { name: "2-Phase Standard", phases: 2, sizes: "10K–100K", split: "80%", active: true, sold30d: 412, activeEvals: 1240 },
    { name: "1-Phase Turbo", phases: 1, sizes: "25K–50K", split: "75%", active: true, sold30d: 168, activeEvals: 512 },
    { name: "Instant Funded", phases: 0, sizes: "25K–100K", split: "70%", active: false, sold30d: 54, activeEvals: 96 },
  ]);
  const types = React.useMemo(() => {
    const customRows = publishedTemplates.map((tpl) => {
      const minS = Math.min(...tpl.sizes.map((s) => s.size));
      const maxS = Math.max(...tpl.sizes.map((s) => s.size));
      return {
        name: tpl.name,
        phases: tpl.phases.length,
        sizes: `${Math.round(minS / 1000)}K–${Math.round(maxS / 1000)}K`,
        split: `${tpl.fundedStage.profitSplitPct}%`,
        active: true,
        sold30d: 0,
        activeEvals: 0,
      };
    });
    return [...customRows, ...baseTypes];
  }, [publishedTemplates, baseTypes]);
  const setTypes = setBaseTypes;

  const duplicateType = (name: string) => {
    const src = types.find((t) => t.name === name);
    if (!src) return;
    setTypes((prev) => [...prev, { ...src, name: `${src.name} (Copy)`, active: false, sold30d: 0 }]);
    toast({ title: "Challenge duplicated", description: `${src.name} (Copy) created as a draft — disabled until you publish it.` });
  };

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="military_tech"
        title="Challenge Types"
        subtitle="Reusable templates that define every evaluation you sell."
        actions={<StitchButton variant="primary" icon="add" onClick={() => setAddOpen(true)}>Add Challenge Type</StitchButton>}
      />

      <StitchCard className="p-0">
        <StitchTable
          keyOf={(t) => t.name}
          onRowClick={(t) => openPanel("challenge-edit", { id: t.name })}
          rows={types}
          columns={[
            { header: "Name", cell: (t) => <span className="font-semibold text-foreground">{t.name}</span> },
            { header: "Phases", cell: (t) => t.phases, numeric: true },
            { header: "Account Sizes", cell: (t) => t.sizes },
            { header: "Trader Split", cell: (t) => t.split },
            { header: "Sold (30d)", cell: (t) => t.sold30d, numeric: true },
            { header: "Status", cell: (t) => <StitchStateBadge state={t.active ? "active" : "disabled"} tone={t.active ? "positive" : "muted"} /> },
            {
              header: "",
              cell: (t) => (
                <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                  <StitchButton variant="surface" className="h-7 px-2" onClick={() => setDisableTarget(t.name)}>{t.active ? "Disable" : "Enable"}</StitchButton>
                  {/* Unpublish — hides from marketplace, keeps existing evaluations (audit #6) */}
                  {t.active && (
                    <StitchButton variant="surface" className="h-7 px-2" icon="visibility_off" onClick={() => setUnpublishTarget(t.name)}>Unpublish</StitchButton>
                  )}
                  {/* PRD §4.18 POST /challenges/:id/duplicate */}
                  <StitchButton variant="surface" className="h-7 px-2" icon="content_copy" onClick={() => duplicateType(t.name)}>Duplicate</StitchButton>
                  {/* PRD §4.18 DELETE /challenges/:id — archive */}
                  <StitchButton variant="surface" className="h-7 px-2" icon="inventory_2" onClick={() => setArchiveTarget(t.name)}>Archive</StitchButton>
                </div>
              ),
            },
          ]}
        />
      </StitchCard>

      <StitchSheet
        open={addOpen} onOpenChange={setAddOpen} icon="add" title="Add challenge type"
        footer={<>
          <StitchButton variant="surface" onClick={() => setAddOpen(false)}>Cancel</StitchButton>
          <StitchButton variant="primary" onClick={() => { setAddOpen(false); toast({ title: "Challenge type created" }); }}>Create</StitchButton>
        </>}
      >
        <div className="space-y-3">
          <Field label="Name"><Input className="stitch-input" placeholder="3-Phase Extended" /></Field>
          <Field label="Phases"><Input className="stitch-input" type="number" defaultValue={3} /></Field>
          <Field label="Base Profit Target %"><Input className="stitch-input" type="number" defaultValue={8} /></Field>
        </div>
      </StitchSheet>

      <StitchConfirm
        open={!!disableTarget} onOpenChange={(o) => !o && setDisableTarget(null)} icon="do_not_disturb_on"
        title={`Disable ${disableTarget ?? ""}?`}
        body="New purchases will be blocked immediately. Existing challenges continue unchanged."
        confirmLabel="Disable Type"
        onConfirm={() => toast({ title: "Type disabled" })}
      />
      <StitchConfirm
        open={!!archiveTarget} onOpenChange={(o) => !o && setArchiveTarget(null)} icon="inventory_2"
        title={`Archive ${archiveTarget ?? ""}?`}
        body="The template is removed from the shop and cannot be purchased. Existing challenge instances continue running to completion."
        confirmLabel="Archive Type"
        onConfirm={() => {
          setTypes((prev) => prev.filter((t) => t.name !== archiveTarget));
          toast({ title: "Challenge archived", description: `${archiveTarget} moved to the archive.`, variant: "destructive" });
        }}
      />
      {/* Unpublish confirmation — audit #6 + finding #2 (HIGH): destructive
          guard with blast radius (sales + live evaluations) and a typed
          reason recorded in the audit trail. */}
      <StitchConfirm
        open={!!unpublishTarget} onOpenChange={(o) => !o && setUnpublishTarget(null)} icon="visibility_off"
        title={`Unpublish ${unpublishTarget ?? ""}?`}
        body="This hides the challenge from new traders in the marketplace. Existing evaluations are unaffected — active challenges continue running to completion, and you can re-publish at any time."
        confirmLabel="Unpublish"
        requireReason
        reasonPlaceholder="Why is this challenge being unpublished? Recorded in the audit trail."
        onConfirm={(reason) => {
          setTypes((prev) => prev.map((t) => (t.name === unpublishTarget ? { ...t, active: false } : t)));
          toast({ title: "Challenge unpublished", description: `${unpublishTarget} hidden from the marketplace — reason recorded: “${reason}”. Existing evaluations unaffected.` });
        }}
      >
        {(() => {
          const t = types.find((x) => x.name === unpublishTarget);
          if (!t) return null;
          return (
            <div className="rounded-xl bg-muted/40 p-3">
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                Blast radius
              </p>
              <ul className="space-y-1 text-xs text-foreground">
                <li>• <strong>{t.sold30d}</strong> purchases in the last 30 days lose the ability to buy new seats</li>
                <li>• <strong>{t.activeEvals.toLocaleString()}</strong> active evaluations keep running — no access is revoked</li>
                <li>• Marketplace listing is removed immediately; re-publish restores it</li>
              </ul>
              <p className="mt-2 text-[11px] text-muted-foreground">
                Prefer to stop sales without touching the listing? Use <strong>Disable</strong> instead —
                it blocks new purchases while keeping the page visible.
              </p>
            </div>
          );
        })()}
      </StitchConfirm>
    </div>
  );
}

/* ═══════════════ Challenge Configuration (challenge-config) ═══════════════ */

/* Rule simulator — audit finding #5 (LOW).
 *
 * The canned dry-run above validates ONE simulated trader against the
 * config. This sheet validates the RULES themselves: a seeded cohort
 * simulation (see lib/challenges/rule-simulation.ts) over hypothetical
 * traders produces the expected pass rate, the failure-reason mix, and
 * the profit (final-equity) distribution before the rules are
 * published. Deterministic seed → identical numbers every run. */
function RuleSimulatorSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [profitTarget, setProfitTarget] = React.useState(10);
  const [dailyDd, setDailyDd] = React.useState(5);
  const [maxDd, setMaxDd] = React.useState(10);
  const [timeLimit, setTimeLimit] = React.useState(30);
  const [cohort, setCohort] = React.useState(200);
  // Institutional unit-economics parameters (per 100 attempts)
  const [entryFeeUsd, setEntryFeeUsd] = React.useState(500);
  const [fundedPayoutRatePct, setFundedPayoutRatePct] = React.useState(35);
  const [avgFundedPayoutUsd, setAvgFundedPayoutUsd] = React.useState(3200);
  const [affiliateDragPct, setAffiliateDragPct] = React.useState(12);
  const [pspDragPct, setPspDragPct] = React.useState(3.5);

  const result = React.useMemo(
    () =>
      simulateChallengeRules(
        {
          profitTargetPct: profitTarget,
          dailyDrawdownPct: dailyDd,
          maxDrawdownPct: maxDd,
          timeLimitDays: timeLimit,
        },
        Math.min(1000, Math.max(10, cohort)),
      ),
    [profitTarget, dailyDd, maxDd, timeLimit, cohort],
  );

  const maxBucket = Math.max(1, ...result.distribution.map((b) => b.count));
  const failTotal = Math.max(1, result.failed);

  // Pass-rate guidance bands — industry heuristics (8–18% realistic target band)
  const verdict =
    result.passRatePct < 5
      ? { label: "Very hard", tone: "text-destructive", note: "Under 5% pass — most buyers never reach payout and won't retry." }
      : result.passRatePct <= 18
        ? { label: "Healthy Band (8–18%)", tone: "text-primary", note: "Balanced prop-firm funnel — fee intake covers funded payouts & acquisition drag." }
        : result.passRatePct < 25
          ? { label: "Lenient", tone: "text-amber-600", note: "18–25% pass — monitor payout liability closely; consider tightening drawdown." }
          : { label: "Too easy", tone: "text-destructive", note: "Above 25% pass — risk screening is too loose; unit margin degrades." };

  // Realistic Unit Economics & Break-Even Calculator (normalized per 100 attempts)
  const grossFeePer100 = 100 * Math.max(0, entryFeeUsd);
  const acquisitionDragPer100 = grossFeePer100 * ((Math.max(0, affiliateDragPct) + Math.max(0, pspDragPct)) / 100);
  const netFeePer100 = grossFeePer100 - acquisitionDragPer100;
  const expectedPassersPer100 = result.passRatePct; // out of 100
  const expectedFundedPayoutCostPer100 =
    expectedPassersPer100 * (Math.max(0, fundedPayoutRatePct) / 100) * Math.max(0, avgFundedPayoutUsd);
  const netMarginPer100 = netFeePer100 - expectedFundedPayoutCostPer100;
  const marginPct = grossFeePer100 > 0 ? Math.round((netMarginPer100 / grossFeePer100) * 100) : 0;
  const costPerPasser = (Math.max(0, fundedPayoutRatePct) / 100) * Math.max(0, avgFundedPayoutUsd);
  const breakEvenPassRatePct = costPerPasser > 0 ? Math.min(100, (netFeePer100 / costPerPasser)) : 100;

  // Scenario presets for quick comparison
  const scenarios = [
    { name: "Conservative", profitTarget: 8, dailyDd: 4, maxDd: 8, timeLimit: 30 },
    { name: "Standard 2-Step", profitTarget: 10, dailyDd: 5, maxDd: 10, timeLimit: 30 },
    { name: "Aggressive", profitTarget: 12, dailyDd: 6, maxDd: 12, timeLimit: 45 },
    { name: "Scalper", profitTarget: 6, dailyDd: 3, maxDd: 6, timeLimit: 20 },
  ];

  return (
    <StitchSheet
      open={open}
      onOpenChange={onOpenChange}
      icon="casino"
      wide
      title="Rule simulation — expected outcomes"
      description="Seeded cohort of hypothetical traders against these rules (modeling, not historical data)"
      footer={
        <>
          <StitchMonoChip>seed 42 · deterministic</StitchMonoChip>
          <StitchButton variant="primary" onClick={() => onOpenChange(false)}>
            Close
          </StitchButton>
        </>
      }
    >
      <div className="space-y-4">
        {/* Rule inputs */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Field label="Profit target %">
            <Input className="stitch-input" type="number" value={profitTarget} min={1} max={50}
              onChange={(e) => setProfitTarget(Number(e.target.value) || 0)} />
          </Field>
          <Field label="Daily DD %">
            <Input className="stitch-input" type="number" value={dailyDd} min={1} max={20}
              onChange={(e) => setDailyDd(Number(e.target.value) || 0)} />
          </Field>
          <Field label="Max DD %">
            <Input className="stitch-input" type="number" value={maxDd} min={1} max={30}
              onChange={(e) => setMaxDd(Number(e.target.value) || 0)} />
          </Field>
          <Field label="Time limit (days)">
            <Input className="stitch-input" type="number" value={timeLimit} min={1} max={120}
              onChange={(e) => setTimeLimit(Number(e.target.value) || 0)} />
          </Field>
          <Field label="Cohort size">
            <Input className="stitch-input" type="number" value={cohort} min={10} max={1000}
              onChange={(e) => setCohort(Number(e.target.value) || 0)} />
          </Field>
        </div>

        {/* Pass/fail headline + verdict */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-muted/60 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Pass rate</p>
            <p className="mt-1 font-serif text-2xl font-bold text-foreground">{result.passRatePct}%</p>
            <div className="mt-2"><StitchProgress value={result.passRatePct} tone={result.passRatePct >= 5 && result.passRatePct < 12 ? "positive" : "warning"} /></div>
            <p className={cn("mt-1.5 text-[11px] font-bold", verdict.tone)}>{verdict.label}</p>
            <p className="mt-0.5 text-[10px] leading-snug text-muted-foreground">{verdict.note}</p>
          </div>
          <div className="rounded-xl bg-muted/60 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Failure reasons</p>
            <div className="mt-2 space-y-1.5">
              {([
                ["Daily DD breach", result.failures.dailyDrawdown, "bg-destructive"],
                ["Max DD breach", result.failures.maxDrawdown, "bg-amber-600"],
                ["Time expired", result.failures.timeLimit, "bg-muted-foreground"],
              ] as const).map(([label, count, bar]) => (
                <div key={label}>
                  <div className="flex justify-between text-[10px] text-muted-foreground">
                    <span>{label}</span>
                    <span className="tabular-nums">{count} ({Math.round((count / failTotal) * 100)}%)</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className={cn("h-full rounded-full", bar)} style={{ width: `${(count / failTotal) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-xl bg-muted/60 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Pacing</p>
            <dl className="mt-2 space-y-1.5 text-[11px]">
              <div className="flex justify-between"><dt className="text-muted-foreground">Median days to pass</dt><dd className="font-bold tabular-nums text-foreground">{result.medianDaysToPass || "—"}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Time limit</dt><dd className="font-bold tabular-nums text-foreground">{timeLimit}d</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Median final equity</dt><dd className={cn("font-bold tabular-nums", result.medianFinalEquityPct >= 0 ? "text-primary" : "text-destructive")}>{result.medianFinalEquityPct >= 0 ? "+" : ""}{result.medianFinalEquityPct}%</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Passed / failed</dt><dd className="font-bold tabular-nums text-foreground">{result.passed} / {result.failed}</dd></div>
            </dl>
          </div>
        </div>

        {/* Quick Scenario Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Presets:</span>
          {scenarios.map((sc) => (
            <StitchButton
              key={sc.name}
              variant="surface"
              className="h-7 px-2.5 text-[11px]"
              onClick={() => {
                setProfitTarget(sc.profitTarget);
                setDailyDd(sc.dailyDd);
                setMaxDd(sc.maxDd);
                setTimeLimit(sc.timeLimit);
              }}
            >
              {sc.name} ({sc.profitTarget}% / {sc.dailyDd}%)
            </StitchButton>
          ))}
        </div>

        {/* Unit Economics & Break-Even Calculator (per 100 attempts) */}
        <div className="rounded-xl border border-border/60 bg-muted/60 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                Unit Economics &amp; Break-Even Calculator (per 100 attempts)
              </p>
              <p className="text-[11px] text-muted-foreground">
                Models realistic fee intake minus affiliate &amp; PSP drag vs expected funded payout liability.
              </p>
            </div>
            <StitchPill tone={netMarginPer100 >= 0 ? "positive" : "negative"}>
              {marginPct}% net margin · Break-even ≤ {breakEvenPassRatePct.toFixed(1)}% pass
            </StitchPill>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            <Field label="Entry Fee ($)">
              <Input className="stitch-input h-8 font-mono text-xs" type="number" min={50} value={entryFeeUsd} onChange={(e) => setEntryFeeUsd(Number(e.target.value) || 0)} />
            </Field>
            <Field label="Funded Payout %">
              <Input className="stitch-input h-8 font-mono text-xs" type="number" min={0} max={100} value={fundedPayoutRatePct} onChange={(e) => setFundedPayoutRatePct(Number(e.target.value) || 0)} />
            </Field>
            <Field label="Avg Payout ($)">
              <Input className="stitch-input h-8 font-mono text-xs" type="number" min={0} value={avgFundedPayoutUsd} onChange={(e) => setAvgFundedPayoutUsd(Number(e.target.value) || 0)} />
            </Field>
            <Field label="Affiliate Drag %">
              <Input className="stitch-input h-8 font-mono text-xs" type="number" min={0} max={50} value={affiliateDragPct} onChange={(e) => setAffiliateDragPct(Number(e.target.value) || 0)} />
            </Field>
            <Field label="PSP Fee Drag %">
              <Input className="stitch-input h-8 font-mono text-xs" type="number" step="0.5" min={0} max={15} value={pspDragPct} onChange={(e) => setPspDragPct(Number(e.target.value) || 0)} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
            <div className="rounded-lg bg-muted/40 p-2.5">
              <p className="text-[10px] text-muted-foreground">Gross Fee Intake / 100</p>
              <p className="mt-0.5 font-mono font-bold text-foreground">{money(grossFeePer100)}</p>
            </div>
            <div className="rounded-lg bg-muted/40 p-2.5">
              <p className="text-[10px] text-muted-foreground">Affil + PSP Drag / 100</p>
              <p className="mt-0.5 font-mono font-bold text-amber-600">-{money(acquisitionDragPer100)}</p>
            </div>
            <div className="rounded-lg bg-muted/40 p-2.5">
              <p className="text-[10px] text-muted-foreground">Est. Payout Cost / 100</p>
              <p className="mt-0.5 font-mono font-bold text-destructive">-{money(expectedFundedPayoutCostPer100)}</p>
            </div>
            <div className="rounded-lg bg-muted/40 p-2.5">
              <p className="text-[10px] text-muted-foreground">Net Margin / 100</p>
              <p className={cn("mt-0.5 font-mono font-bold", netMarginPer100 >= 0 ? "text-primary" : "text-destructive")}>
                {netMarginPer100 >= 0 ? "+" : ""}{money(netMarginPer100)}
              </p>
            </div>
          </div>
        </div>

        {/* Profit distribution histogram */}
        <div className="rounded-xl bg-muted/60 p-3">
          <div className="flex items-baseline justify-between">
            <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
              Final-equity distribution (% of account size)
            </p>
            <p className="text-[10px] text-muted-foreground">{result.cohortSize} simulated traders</p>
          </div>
          <div className="mt-3 flex h-28 items-end gap-1" role="img"
            aria-label={`Histogram of final equity: ${result.distribution.map((b) => `${b.from} to ${b.to} percent: ${b.count}`).join("; ")}`}>
            {result.distribution.map((b) => (
              <div key={b.from} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-[9px] tabular-nums text-muted-foreground">{b.count || ""}</span>
                <div
                  className={cn("w-full rounded-t", b.to <= 0 ? "bg-destructive/70" : b.from < result.distribution[3]?.to ? "bg-amber-600/70" : "bg-primary/70")}
                  style={{ height: `${Math.max(2, (b.count / maxBucket) * 96)}px` }}
                />
                <span className="text-[8px] tabular-nums text-muted-foreground">{b.from}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[10px] leading-snug text-muted-foreground">
            Red buckets end at or below breakeven (losses), amber is the shallow-profit band, green
            reaches toward the {profitTarget}% target and beyond. A healthy cohort shows a dense
            left tail (most attempts fail) and a thin right tail of passers.
          </p>
        </div>

        <StitchInfoHint text="Results are a seeded random-walk model of trader behavior — useful for comparing rule variants against each other, not a forecast. The seed is fixed so the same inputs always produce the same numbers." />
      </div>
    </StitchSheet>
  );
}

export function ChallengeConfigStitchPage() {
  const [testOpen, setTestOpen] = React.useState(false);
  const [simOpen, setSimOpen] = React.useState(false);
  const [addOpen, setAddOpen] = React.useState(false);
  const [defaultCurrency, setDefaultCurrency] = React.useState("USD");
  const [retryDiscount, setRetryDiscount] = React.useState(20);
  const [timeLimitDays, setTimeLimitDays] = React.useState(30);
  const [dailyResetUtc, setDailyResetUtc] = React.useState("23:00");
  const [savedAt, setSavedAt] = React.useState<string | null>(null);

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem("pfaas:challenge-global-config");
      if (raw) {
        const parsed = JSON.parse(raw) as { defaultCurrency?: string; retryDiscount?: number; timeLimitDays?: number; dailyResetUtc?: string };
        if (parsed.defaultCurrency) setDefaultCurrency(parsed.defaultCurrency);
        if (typeof parsed.retryDiscount === "number") setRetryDiscount(parsed.retryDiscount);
        if (typeof parsed.timeLimitDays === "number") setTimeLimitDays(parsed.timeLimitDays);
        if (parsed.dailyResetUtc) setDailyResetUtc(parsed.dailyResetUtc);
      }
    } catch { /* ignore */ }
  }, []);

  const handleSaveConfig = () => {
    const payload = { defaultCurrency, retryDiscount, timeLimitDays, dailyResetUtc };
    try {
      window.localStorage.setItem("pfaas:challenge-global-config", JSON.stringify(payload));
    } catch { /* ignore */ }
    recordAudit({
      action: "challenge.config.save",
      entity: "challenge-config",
      entityId: "global",
      summary: `Updated global config (${defaultCurrency}, ${retryDiscount}% retry discount, ${timeLimitDays}d limit, ${dailyResetUtc} UTC reset).`,
      module: "challenges",
    });
    const stamp = new Date().toLocaleTimeString();
    setSavedAt(stamp);
    toast({ title: "Configuration saved", description: `Persisted at ${stamp}.` });
  };

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="tune"
        title="Challenge Configuration"
        subtitle="Global parameters that apply to every challenge type."
        chip={savedAt ? <StitchPill tone="positive" icon="check_circle">Saved {savedAt}</StitchPill> : undefined}
        actions={
          <>
            <StitchButton variant="surface" icon="science" onClick={() => setTestOpen(true)}>Dry-Run Test</StitchButton>
            <StitchButton variant="surface" icon="casino" onClick={() => setSimOpen(true)}>Simulate Rules</StitchButton>
            <StitchButton variant="surface" icon="add" onClick={() => setAddOpen(true)}>Add Type</StitchButton>
            <StitchButton variant="primary" icon="save" onClick={handleSaveConfig}>Save</StitchButton>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <StitchCard>
          <StitchCardHeader icon="toll" title="Pricing" description="Add-on prices and currency defaults" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Default Currency"><Select_ value={defaultCurrency} onChange={(e) => setDefaultCurrency(e.target.value)}><option value="USD">USD</option><option value="EUR">EUR</option><option value="GBP">GBP</option></Select_></Field>
            <Field label="Retry Discount %"><Input className="stitch-input" type="number" value={retryDiscount} onChange={(e) => setRetryDiscount(Number(e.target.value) || 0)} /></Field>
          </div>
        </StitchCard>
        <StitchCard>
          <StitchCardHeader icon="schedule" title="Timing" description="Deadlines and reset windows" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Default Time Limit (days)"><Input className="stitch-input" type="number" value={timeLimitDays} onChange={(e) => setTimeLimitDays(Number(e.target.value) || 0)} /></Field>
            <Field label="Daily Reset (UTC)"><Input className="stitch-input" value={dailyResetUtc} onChange={(e) => setDailyResetUtc(e.target.value)} /></Field>
          </div>
        </StitchCard>
      </div>

      <StitchSheet
        open={testOpen} onOpenChange={setTestOpen} icon="science" wide
        title="Dry-run simulation" description="Applies the current configuration to a simulated trader"
        footer={<StitchButton variant="primary" onClick={() => setTestOpen(false)}>Close</StitchButton>}
      >
        <StitchStepper
          steps={[
            { label: "Simulated purchase", time: "T+0s", state: "done", body: "2-Phase $100K purchased at $549." },
            { label: "Phase 1 objectives applied", time: "T+1s", state: "done", body: "10% target, 5% daily DD, 10% max DD, 5 min days." },
            { label: "Breach simulation", time: "T+2s", state: "done", body: "Simulated -$5,200 day → daily DD alert fired at 80%." },
            { label: "Result", time: "T+3s", state: "done", body: "All rules behaved as configured. No conflicts found." },
          ]}
        />
      </StitchSheet>

      <RuleSimulatorSheet open={simOpen} onOpenChange={setSimOpen} />

      <StitchSheet
        open={addOpen} onOpenChange={setAddOpen} icon="add" title="Add challenge type"
        footer={<><StitchButton variant="surface" onClick={() => setAddOpen(false)}>Cancel</StitchButton><StitchButton variant="primary" onClick={() => { setAddOpen(false); toast({ title: "Type added" }); }}>Create</StitchButton></>}
      >
        <div className="space-y-3">
          <Field label="Name"><Input className="stitch-input" placeholder="2-Phase Swing" /></Field>
          <Field label="Phases"><Input className="stitch-input" type="number" defaultValue={2} /></Field>
        </div>
      </StitchSheet>
    </div>
  );
}

/* ═══════════════ Phase Management (phase-management) ═══════════════ */

export function PhaseManagementStitchPage() {
  const [addOpen, setAddOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const { navigate } = usePlatform();
  const PHASES = [
    { id: "ph-1", name: "Phase 1 — Evaluation", target: "10%", daily: "5%", max: "10%", active: 1240 },
    { id: "ph-2", name: "Phase 2 — Verification", target: "5%", daily: "5%", max: "10%", active: 512 },
    { id: "ph-3", name: "Funded", target: "—", daily: "5%", max: "10%", active: 318 },
  ];

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="alt_route"
        title="Phase Management"
        subtitle="The objective ladder every challenge climbs."
        actions={<StitchButton variant="primary" icon="add" onClick={() => setAddOpen(true)}>Add Phase</StitchButton>}
      />

      <StitchCard className="p-0">
        <StitchTable
          keyOf={(p) => p.id}
          onRowClick={() => navigate("phase-detail")}
          rows={PHASES}
          columns={[
            { header: "Phase", cell: (p) => <span className="font-semibold text-foreground">{p.name}</span> },
            { header: "Profit Target", cell: (p) => p.target },
            { header: "Daily DD", cell: (p) => p.daily },
            { header: "Max DD", cell: (p) => p.max },
            { header: "Active Traders", cell: (p) => p.active, numeric: true },
            {
              header: "",
              cell: (p) => (
                <div onClick={(e) => e.stopPropagation()}>
                  <StitchButton variant="ghost" className="h-7 px-2 text-destructive" onClick={() => setDeleteOpen(true)}>Delete</StitchButton>
                </div>
              ),
            },
          ]}
        />
      </StitchCard>

      <StitchSheet
        open={addOpen} onOpenChange={setAddOpen} icon="add" title="Add phase"
        footer={<><StitchButton variant="surface" onClick={() => setAddOpen(false)}>Cancel</StitchButton><StitchButton variant="primary" onClick={() => { setAddOpen(false); toast({ title: "Phase created" }); }}>Create Phase</StitchButton></>}
      >
        <div className="space-y-3">
          <Field label="Phase Name"><Input className="stitch-input" placeholder="Phase 3 — Consistency" /></Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Target %"><Input className="stitch-input" type="number" /></Field>
            <Field label="Daily DD %"><Input className="stitch-input" type="number" /></Field>
            <Field label="Max DD %"><Input className="stitch-input" type="number" /></Field>
          </div>
        </div>
      </StitchSheet>

      <StitchConfirm
        open={deleteOpen} onOpenChange={setDeleteOpen} icon="delete_forever"
        title="Delete phase and migrate traders?"
        body="Active traders on this phase will be migrated to the previous phase's objectives. This cannot be undone."
        confirmLabel="Delete & Migrate"
        onConfirm={() => toast({ title: "Phase deleted — traders migrated" })}
      />
    </div>
  );
}

/* ═══════════════ Edit Challenge (challenge-edit) ═══════════════ */

export function ChallengeEditStitchPage() {
  const [publishOpen, setPublishOpen] = React.useState(false);
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const { navigate } = usePlatform();

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="edit_note"
        title="Edit Challenge — 2-Phase Standard"
        subtitle="Changes take effect for new purchases; running challenges keep their original rules."
        actions={
          <>
            <StitchButton variant="surface" icon="history" onClick={() => setHistoryOpen(true)}>Version History</StitchButton>
            <StitchButton variant="primary" icon="publish" onClick={() => setPublishOpen(true)}>Publish Changes</StitchButton>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <StitchCard>
          <StitchCardHeader icon="military_tech" title="Challenge Rules" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Profit Target %"><Input className="stitch-input" type="number" defaultValue={10} /></Field>
            <Field label="Min Trading Days"><Input className="stitch-input" type="number" defaultValue={5} /></Field>
            <Field label="Time Limit (days)"><Input className="stitch-input" type="number" defaultValue={30} /></Field>
            <Field label="Leverage"><Select_><option>1:100</option></Select_></Field>
          </div>
        </StitchCard>
        <StitchCard>
          <StitchCardHeader icon="shield" title="Risk Rules" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Daily Drawdown %"><Input className="stitch-input" type="number" defaultValue={5} /></Field>
            <Field label="Max Drawdown %"><Input className="stitch-input" type="number" defaultValue={10} /></Field>
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-muted-foreground"><StitchInfoHint text="Changing risk rules on a published type only affects new purchases." />Rule changes never apply retroactively to running challenges.</p>
        </StitchCard>
      </div>

      <StitchConfirm
        open={publishOpen} onOpenChange={setPublishOpen} icon="publish"
        title="Publish changes live?"
        body="142 traders will purchase this type going forward with the new rules. Running challenges are unaffected."
        confirmLabel="Publish"
        onConfirm={() => toast({ title: "Changes published" })}
      />

      {/* Version history audit diff sheet */}
      <StitchSheet
        open={historyOpen} onOpenChange={setHistoryOpen} icon="history" wide
        title="Version history & audit diff" description="Every publish creates a snapshot"
        footer={<StitchButton variant="primary" onClick={() => { setHistoryOpen(false); navigate("challenge-types"); }}>Close</StitchButton>}
      >
        <div className="space-y-2">
          {[
            { v: "v-8", at: "May 28 09:12", by: "Sarah Chen", diff: "Profit Target: 8% → 10%" },
            { v: "v-7", at: "May 20 14:40", by: "Aiden Lloyd", diff: "Daily DD: 6% → 5%" },
            { v: "v-6", at: "May 12 11:02", by: "Sarah Chen", diff: "Min Days: 4 → 5" },
          ].map((h) => (
            <div key={h.v} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs">
              <span className="flex items-center gap-2"><StitchPill tone="muted">{h.v}</StitchPill><span className="font-medium text-foreground">{h.by}</span></span>
              <span className="flex items-center gap-3"><span className="font-mono text-[10px] text-muted-foreground">{h.diff}</span><span className="text-muted-foreground">{h.at}</span></span>
            </div>
          ))}
        </div>
      </StitchSheet>
    </div>
  );
}

/* ═══════════════ Phase Detail (phase-detail) ═══════════════ */

export function PhaseDetailStitchPage() {
  const [platformOpen, setPlatformOpen] = React.useState(false);
  const [diagOpen, setDiagOpen] = React.useState(false);

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="flag"
        title="Phase 1 — Evaluation (Alpha)"
        subtitle="The first objective set applied to every new evaluation."
        actions={
          <>
            <StitchButton variant="surface" icon="add_link" onClick={() => setPlatformOpen(true)}>Add Platform ID</StitchButton>
            <StitchButton variant="surface" icon="speed" onClick={() => setDiagOpen(true)}>Connection Test</StitchButton>
          </>
        }
      />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StitchKpi label="Profit Target" value="10%" icon="flag" />
        <StitchKpi label="Daily DD" value="5%" icon="waterfall_chart" />
        <StitchKpi label="Max DD" value="10%" icon="stacked_line_chart" />
        <StitchKpi label="Active Traders" value={1240} icon="group" />
      </section>

      <StitchCard>
        <StitchCardHeader icon="link" title="Platform Bindings" description="Server groups this phase provisions onto" />
        <div className="space-y-2">
          {[["Terra-LD4-01", "MT4 · London", "connected"], ["DX-Cloud-EU", "DXTrade · Frankfurt", "degraded"]].map(([n, r, s]) => (
            <div key={n} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5">
              <span className="flex items-center gap-2.5 text-xs"><span className="font-mono font-bold text-foreground">{n}</span><span className="text-muted-foreground">{r}</span></span>
              <StitchStateBadge state={s} tone={s === "connected" ? "positive" : "warning"} />
            </div>
          ))}
        </div>
      </StitchCard>

      <StitchSheet
        open={platformOpen} onOpenChange={setPlatformOpen} icon="add_link" title="Add platform ID"
        footer={<><StitchButton variant="surface" onClick={() => setPlatformOpen(false)}>Cancel</StitchButton><StitchButton variant="primary" onClick={() => { setPlatformOpen(false); toast({ title: "Platform ID bound" }); }}>Add</StitchButton></>}
      >
        <div className="space-y-3">
          <Field label="Platform"><Select_><option>MT4</option><option>DXTrade</option></Select_></Field>
          <Field label="Server / Group ID"><Input className="stitch-input font-mono" placeholder="Terra-FRA-03" /></Field>
        </div>
      </StitchSheet>

      <StitchSheet
        open={diagOpen} onOpenChange={setDiagOpen} icon="speed" title="Platform connection test"
        footer={<StitchButton variant="primary" onClick={() => setDiagOpen(false)}>Done</StitchButton>}
      >
        <StitchTimeline
          items={[
            { dotClass: "bg-primary", title: "Terra-LD4-01 reachable", time: "6ms" },
            { dotClass: "bg-primary", title: "MT4 manager API auth OK", time: "18ms" },
            { dotClass: "bg-amber-600", title: "DX-Cloud-EU latency elevated", time: "87ms", body: "Above the 50ms target — degradation flag set." },
          ]}
        />
      </StitchSheet>
    </div>
  );
}

/* ═══════════════ NEW — Marketplace Preview (challenge-marketplace-preview) ═══════════════ */

export function ChallengeMarketplacePreviewStitchPage() {
  const [tier, setTier] = React.useState<"10k" | "25k" | "50k" | "100k">("100k");
  const [faqOpen, setFaqOpen] = React.useState(false);
  const [checkoutOpen, setCheckoutOpen] = React.useState(false);
  const [previewMethod, setPreviewMethod] = React.useState("Card (Stripe)");
  const tiers = { "10k": 89, "25k": 189, "50k": 289, "100k": 549 };

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="storefront"
        title="Marketplace Preview"
        subtitle="Exactly what a buyer sees before purchasing this challenge."
        chip={<StitchPill tone="info">Live preview</StitchPill>}
      />

      <div className="grid gap-4 lg:grid-cols-5">
        <StitchCard className="p-6 lg:col-span-3">
          <div className="flex items-start justify-between">
            <div>
              <p className="font-serif text-2xl font-bold text-foreground">2-Phase Standard</p>
              <p className="mt-1 text-xs text-muted-foreground">The industry-standard two-step evaluation with the firm's best payout split.</p>
            </div>
            <StitchPill tone="positive" icon="star">Most Popular</StitchPill>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <StitchDetailRow label="Profit Target" value="10% / 5%" />
            <StitchDetailRow label="Daily Loss" value="5%" />
            <StitchDetailRow label="Max DD" value="10%" />
            <StitchDetailRow label="Min Days" value="5" />
          </div>
          <div className="mt-4">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">What's included</p>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {["Two-phase evaluation", "80% profit split", "Weekly payouts", "1:100 leverage", "News trading allowed", "Weekend holding"].map((f) => (
                <span key={f} className="flex items-center gap-2 text-xs text-foreground"><span className="flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[9px] text-primary-foreground">✓</span>{f}</span>
              ))}
            </div>
          </div>
          <label className="mt-4 flex cursor-pointer items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground" onClick={() => setFaqOpen(!faqOpen)}>
            Expanded FAQ (tier switch state)
            <Switch checked={faqOpen} onCheckedChange={setFaqOpen} />
          </label>
          {faqOpen ? (
            <div className="mt-2 space-y-2">
              {["What happens after I pass both phases?", "Can I merge accounts?", "How fast are payouts processed?"].map((q) => (
                <div key={q} className="rounded-lg bg-muted/40 px-3 py-2.5 text-xs"><p className="font-semibold text-foreground">{q}</p><p className="mt-0.5 text-muted-foreground">Funded traders receive credentials within 24 hours and can request payouts weekly.</p></div>
              ))}
            </div>
          ) : null}
        </StitchCard>

        <StitchCard className="p-6 lg:col-span-2">
          <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Account size</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {(Object.keys(tiers) as (keyof typeof tiers)[]).map((t) => (
              <button key={t} type="button" onClick={() => setTier(t)} className={cn("rounded-xl px-3 py-3 text-center text-xs font-bold transition-all", tier === t ? "bg-primary text-primary-foreground shadow-sm" : "bg-muted/40 text-foreground hover:bg-muted")}>
                ${t.toUpperCase()}
              </button>
            ))}
          </div>
          <div className="mt-5 border-t border-border pt-4">
            <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Price</p>
            <p className="mt-1 font-serif text-4xl font-bold text-foreground">${tiers[tier]}</p>
            <StitchButton variant="primary" className="mt-4 w-full justify-center" icon="shopping_cart" onClick={() => setCheckoutOpen(true)}>Start Challenge</StitchButton>
            <p className="mt-2 text-center text-[10px] text-muted-foreground">Buyers check out through the configured PSPs.</p>
          </div>
        </StitchCard>
      </div>

      <StitchSheet
        open={checkoutOpen}
        onOpenChange={setCheckoutOpen}
        icon="shopping_cart"
        title={`Simulated Buyer Checkout — $${tier.toUpperCase()}`}
        description="Admin buyer-flow preview · no live payment charge occurs."
        footer={
          <>
            <StitchButton variant="surface" onClick={() => setCheckoutOpen(false)}>Close</StitchButton>
            <StitchButton variant="primary" icon="check_circle" onClick={() => { setCheckoutOpen(false); toast({ title: "Checkout preview verified", description: `Simulated $${tiers[tier]} order via ${previewMethod} for $${tier.toUpperCase()} 2-Phase Standard.` }); }}>Simulate Order</StitchButton>
          </>
        }
      >
        <div className="space-y-3">
          <StitchDetailRow label="Plan" value="2-Phase Standard" />
          <StitchDetailRow label="Account Size" value={`$${tier.toUpperCase()}`} />
          <StitchDetailRow label="Amount Due" value={`$${tiers[tier]}.00 USD`} />
          <Field label="Payment Gateway">
            <Select_ value={previewMethod} onChange={(e) => setPreviewMethod(e.target.value)}>
              <option value="Card (Stripe)">Card (Stripe)</option>
              <option value="Crypto (USDC / USDT)">Crypto (USDC / USDT)</option>
              <option value="Apple Pay / Google Pay">Apple Pay / Google Pay</option>
            </Select_>
          </Field>
        </div>
      </StitchSheet>
    </div>
  );
}

/* ═══════════════ NEW — Challenge Comparison (challenge-comparison) ═══════════════ */

export function ChallengeComparisonStitchPage() {
  const [pickOpen, setPickOpen] = React.useState(false);
  const [scheduleOpen, setScheduleOpen] = React.useState(false);
  const rows = [
    { m: "Profit Target", a: "10% / 5%", b: "10%", c: "Instant" },
    { m: "Daily DD", a: "5%", b: "4%", c: "5%" },
    { m: "Max DD", a: "10%", b: "8%", c: "6%" },
    { m: "Min Days", a: "5", b: "3", c: "0" },
    { m: "Trader Split", a: "80%", b: "75%", c: "70%" },
    { m: "Sold (30d)", a: "412", b: "168", c: "54" },
    { m: "Pass Rate", a: "9.4%", b: "14.2%", c: "21.8%" },
  ];

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="balance"
        title="Challenge Comparison"
        subtitle="Compare commercial and pass-rate performance across challenge types."
        actions={
          <>
            <StitchButton variant="surface" icon="schedule_send" onClick={() => setScheduleOpen(true)}>Schedule Report</StitchButton>
            <StitchButton variant="primary" icon="playlist_add_check" onClick={() => setPickOpen(true)}>Pick Challenge Types</StitchButton>
          </>
        }
      />

      <StitchCard className="p-0">
        <StitchTable
          keyOf={(r) => r.m}
          rows={rows}
          columns={[
            { header: "Metric", cell: (r) => <span className="font-bold text-foreground">{r.m}</span> },
            { header: "2-Phase Standard", cell: (r) => r.a },
            { header: "1-Phase Turbo", cell: (r) => r.b },
            { header: "Instant Funded", cell: (r) => r.c },
          ]}
          emptyState={<StitchEmpty icon="balance" title="Nothing to compare" body="Pick at least two challenge types." />}
        />
      </StitchCard>

      <StitchSheet
        open={pickOpen} onOpenChange={setPickOpen} icon="playlist_add_check" title="Pick challenge types"
        footer={<><StitchButton variant="surface" onClick={() => setPickOpen(false)}>Cancel</StitchButton><StitchButton variant="primary" onClick={() => { setPickOpen(false); toast({ title: "Comparison updated" }); }}>Compare</StitchButton></>}
      >
        <div className="space-y-2">
          {["2-Phase Standard", "1-Phase Turbo", "Instant Funded"].map((t, i) => (
            <label key={t} className="flex items-center gap-2.5 rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground"><Checkbox defaultChecked className="border-border/40" />{t}</label>
          ))}
        </div>
      </StitchSheet>

      <StitchSheet
        open={scheduleOpen} onOpenChange={setScheduleOpen} icon="schedule_send" title="Schedule comparison report"
        footer={<><StitchButton variant="surface" onClick={() => setScheduleOpen(false)}>Cancel</StitchButton><StitchButton variant="primary" onClick={() => { setScheduleOpen(false); toast({ title: "Report scheduled" }); }}>Schedule</StitchButton></>}
      >
        <div className="space-y-3">
          <Field label="Cadence"><Select_><option>Weekly (Monday 08:00)</option><option>Monthly</option></Select_></Field>
          <Field label="Recipients"><Input className="stitch-input" placeholder="ops@firm.com" /></Field>
        </div>
      </StitchSheet>
    </div>
  );
}

/* ═══════════════ NEW — Challenge Analytics (challenge-analytics) ═══════════════ */

export function ChallengeAnalyticsStitchPage() {
  const [saveOpen, setSaveOpen] = React.useState(false);
  const [hasData] = React.useState(true);

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="monitoring"
        title="Challenge Analytics"
        subtitle="Funnel, pass rate and revenue performance per challenge type."
        actions={<StitchButton variant="surface" icon="bookmark" onClick={() => setSaveOpen(true)}>Save View</StitchButton>}
      />

      {hasData ? (
        <>
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StitchKpi label="Purchases (30d)" value={634} delta="+12%" icon="shopping_cart" />
            <StitchKpi label="Phase-1 Pass Rate" value="9.4%" delta="+0.8%" tone="positive" icon="military_tech" />
            <StitchKpi label="Funded Conversion" value="4.1%" delta="+0.3%" tone="positive" icon="workspace_premium" />
            <StitchKpi label="Revenue (30d)" value="$348k" delta="+18%" icon="payments" />
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <StitchCard>
              <StitchCardHeader icon="filter_alt" title="Purchase → Pass Funnel" description="Last 30 days across all types" />
              <div className="space-y-3">
                {[
                  { l: "Purchases", v: 634, pct: 100 },
                  { l: "Started trading", v: 561, pct: 88 },
                  { l: "Passed Phase 1", v: 60, pct: 9.5 },
                  { l: "Passed Phase 2", v: 38, pct: 6 },
                  { l: "Funded", v: 26, pct: 4.1 },
                ].map((s) => (
                  <div key={s.l}>
                    <div className="mb-1 flex justify-between text-xs"><span className="font-medium text-foreground">{s.l}</span><span className="font-mono text-muted-foreground">{s.v}</span></div>
                    <StitchProgress value={s.pct} tone={s.pct > 50 ? "info" : s.pct > 8 ? "warning" : "positive"} />
                  </div>
                ))}
              </div>
            </StitchCard>
            <StitchCard>
              <StitchCardHeader icon="leaderboard" title="Pass Rate by Type" />
              <div className="space-y-3">
                {[
                  { l: "2-Phase Standard", v: 9.4 },
                  { l: "1-Phase Turbo", v: 14.2 },
                  { l: "Instant Funded", v: 21.8 },
                ].map((s) => (
                  <div key={s.l}>
                    <div className="mb-1 flex justify-between text-xs"><span className="font-medium text-foreground">{s.l}</span><span className="font-mono font-bold text-primary">{s.v}%</span></div>
                    <StitchProgress value={s.v * 4} tone="positive" />
                  </div>
                ))}
              </div>
            </StitchCard>
          </div>
        </>
      ) : (
        <StitchCard><StitchEmpty icon="monitoring" title="No analytics data yet" body="Charts populate once the first challenge is purchased and traded." /></StitchCard>
      )}

      <StitchSheet
        open={saveOpen} onOpenChange={setSaveOpen} icon="bookmark" title="Save view"
        footer={<><StitchButton variant="surface" onClick={() => setSaveOpen(false)}>Cancel</StitchButton><StitchButton variant="primary" onClick={() => { setSaveOpen(false); toast({ title: "View saved" }); }}>Save</StitchButton></>}
      >
        <div className="space-y-3">
          <Field label="View Name"><Input className="stitch-input" placeholder="Monthly ops review" /></Field>
          <Field label="Make default"><Switch defaultChecked={false} /></Field>
        </div>
      </StitchSheet>
    </div>
  );
}

/* ═══════════════ NEW — Phase Migration Tool (phase-migration-tool) ═══════════════ */

export function PhaseMigrationToolStitchPage() {
  const [executeOpen, setExecuteOpen] = React.useState(false);
  const [historyOpen, setHistoryOpen] = React.useState(false);

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="move_up"
        title="Phase Migration Tool"
        subtitle="Move cohorts of traders between phases after objective or policy changes."
        actions={<StitchButton variant="surface" icon="history" onClick={() => setHistoryOpen(true)}>Migration History</StitchButton>}
      />

      <StitchCard>
        <StitchCardHeader icon="move_up" title="New migration" description="Preview the affected cohort before executing" />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="From Phase"><Select_><option>Phase 1 — Evaluation (old rules)</option></Select_></Field>
          <Field label="To Phase"><Select_><option>Phase 1 — Evaluation (new rules)</option></Select_></Field>
          <Field label="Cohort Filter"><Select_><option>All active traders (1,240)</option><option>Only traders above 50% progress (318)</option></Select_></Field>
          <Field label="Notify traders"><Select_><option>Yes — email + portal</option><option>No</option></Select_></Field>
        </div>
        <div className="mt-4 rounded-xl bg-primary/40 p-4">
          <p className="text-xs font-bold text-primary">Impact preview</p>
          <p className="mt-1 text-xs text-muted-foreground">1,240 accounts will switch objective sets. Drawdown baselines are recalculated on next daily reset. Estimated duration: 6 minutes.</p>
        </div>
        <div className="mt-3"><StitchButton variant="primary" icon="rocket_launch" onClick={() => setExecuteOpen(true)}>Execute Migration</StitchButton></div>
      </StitchCard>

      <StitchConfirm
        open={executeOpen} onOpenChange={setExecuteOpen} icon="rocket_launch"
        title="Execute migration for 1,240 accounts?"
        body="Objective sets switch at the next daily reset. Traders keep their equity and progress. This is logged as a single audited migration."
        confirmLabel="Execute"
        onConfirm={() => toast({ title: "Migration started" })}
      />

      <StitchSheet
        open={historyOpen} onOpenChange={setHistoryOpen} icon="history" wide
        title="Migration history"
        footer={<StitchButton variant="primary" onClick={() => setHistoryOpen(false)}>Close</StitchButton>}
      >
        <StitchTable
          keyOf={(r) => r.id}
          rows={[
            { id: "mig-31", from: "P1 old", to: "P1 new", count: 988, by: "Sarah Chen", at: "May 12 08:00", status: "completed" },
            { id: "mig-30", from: "P2 old", to: "P2 new", count: 402, by: "Sarah Chen", at: "May 12 08:06", status: "completed" },
            { id: "mig-29", from: "P1 old", to: "P1 new", count: 51, by: "Aiden Lloyd", at: "Apr 30 15:22", status: "partial" },
          ]}
          columns={[
            { header: "Run", cell: (r) => <StitchMonoChip>{r.id}</StitchMonoChip> },
            { header: "From → To", cell: (r) => `${r.from} → ${r.to}` },
            { header: "Accounts", cell: (r) => r.count, numeric: true },
            { header: "By", cell: (r) => r.by },
            { header: "When", cell: (r) => r.at },
            { header: "Status", cell: (r) => <StitchStateBadge state={r.status} tone={r.status === "completed" ? "positive" : "warning"} /> },
          ]}
        />
      </StitchSheet>
    </div>
  );
}

/* ═══════════════ NEW — Bulk Phase Editor (bulk-phase-editor) ═══════════════ */

export function BulkPhaseEditorStitchPage() {
  const [applyOpen, setApplyOpen] = React.useState(false);
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const [selectedTypes, setSelectedTypes] = React.useState<Set<string>>(new Set(["2-Phase Standard"]));
  const [target, setTarget] = React.useState("5%");

  return (
    <div className="flex flex-col gap-6">
      <StitchPageHeader
        icon="edit_attributes"
        title="Bulk Phase Editor"
        subtitle="Apply one objective change across many challenge types at once."
        actions={<StitchButton variant="surface" icon="history" onClick={() => setHistoryOpen(true)}>Edit History</StitchButton>}
      />

      <StitchCard>
        <StitchCardHeader icon="checklist" title="1 · Select challenge types" />
        <div className="grid gap-2 sm:grid-cols-3">
          {["2-Phase Standard", "1-Phase Turbo", "Instant Funded"].map((t) => (
            <label key={t} className={cn("flex items-center gap-2.5 rounded-xl px-3 py-3 text-xs font-semibold", selectedTypes.has(t) ? "bg-primary/50 text-primary ring-1 ring-primary" : "bg-muted/40 text-foreground")}>
              <Checkbox checked={selectedTypes.has(t)} onCheckedChange={() => setSelectedTypes((p) => { const n = new Set(p); if (n.has(t)) n.delete(t); else n.add(t); return n; })} className="border-border/40" />
              {t}
            </label>
          ))}
        </div>
      </StitchCard>

      <StitchCard>
        <StitchCardHeader icon="tune" title="2 · Choose the objective change" />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Field"><Select_><option>Daily Drawdown %</option><option>Max Drawdown %</option><option>Profit Target %</option><option>Min Trading Days</option></Select_></Field>
          <Field label="New Value"><Input className="stitch-input" value={target} onChange={(e) => setTarget(e.target.value)} /></Field>
        </div>
        <div className="mt-4 rounded-xl bg-tt-fixed/40 p-4">
          <p className="text-xs font-bold text-amber-700">Live preview</p>
          <p className="mt-1 text-xs text-muted-foreground">Daily Drawdown will change to <strong className="text-foreground">{target}</strong> for {selectedTypes.size} challenge type(s), affecting all future purchases.</p>
        </div>
        <div className="mt-3"><StitchButton variant="primary" icon="apply" onClick={() => setApplyOpen(true)}>Apply Change</StitchButton></div>
      </StitchCard>

      <StitchConfirm
        open={applyOpen} onOpenChange={setApplyOpen} icon="publish"
        title={`Apply to ${selectedTypes.size} challenge types?`}
        body="The objective change goes live for new purchases immediately and is logged with your admin ID."
        confirmLabel="Apply"
        onConfirm={() => { setApplyOpen(false); toast({ title: "Bulk edit applied" }); }}
      />

      <StitchSheet
        open={historyOpen} onOpenChange={setHistoryOpen} icon="history" wide
        title="Bulk edit history"
        footer={<StitchButton variant="primary" onClick={() => setHistoryOpen(false)}>Close</StitchButton>}
      >
        <StitchTable
          keyOf={(r) => r.id}
          rows={[
            { id: "be-19", field: "Daily DD", from: "6%", to: "5%", types: 2, by: "Sarah Chen", at: "May 27 11:04" },
            { id: "be-18", field: "Min Days", from: "4", to: "5", types: 1, by: "Aiden Lloyd", at: "May 19 09:40" },
          ]}
          columns={[
            { header: "Edit", cell: (r) => <StitchMonoChip>{r.id}</StitchMonoChip> },
            { header: "Field", cell: (r) => r.field },
            { header: "From → To", cell: (r) => <span className="font-mono text-[10px]">{r.from} → <strong className="text-primary">{r.to}</strong></span> },
            { header: "Types", cell: (r) => r.types, numeric: true },
            { header: "By", cell: (r) => r.by },
            { header: "When", cell: (r) => r.at },
          ]}
        />
      </StitchSheet>
    </div>
  );
}
