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
import { ChallengesOverviewPage } from "@/modules/challenges/pages/challenges-overview-page";
import { ActiveChallengesPage } from "@/modules/challenges/pages/active-challenges-page";
import { PassedChallengesPage } from "@/modules/challenges/pages/passed-challenges-page";
import { FailedChallengesPage } from "@/modules/challenges/pages/failed-challenges-page";
import { ChallengeWizardPage } from "@/modules/challenges/pages/challenge-wizard-page";
import { ChallengeTypesPage } from "@/modules/challenges/pages/challenge-types-page";
import { ChallengeConfigPage } from "@/modules/challenges/pages/challenge-config-page";
import { PhaseManagementPage } from "@/modules/challenges/pages/phase-management-page";
import { ChallengeEditPage } from "@/modules/challenges/pages/challenge-edit-page";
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
  return <ChallengesOverviewPage />;
}

/* ═══════════════ Active Challenges (challenges-active) ═══════════════ */

export function ActiveChallengesStitchPage() {
  return <ActiveChallengesPage />;
}

/* ═══════════════ Passed Challenges (challenges-passed) ═══════════════ */

export function PassedChallengesStitchPage() {
  return <PassedChallengesPage />;
}

/* ═══════════════ Failed Challenges (challenges-failed) ═══════════════ */

export function FailedChallengesStitchPage() {
  return <FailedChallengesPage />;
}

/* ═══════════════ Create Wizard (challenge-wizard) ═══════════════ */

export function ChallengeWizardStitchPage() {
  return <ChallengeWizardPage />;
}

/* ═══════════════ Challenge Types (challenge-types) ═══════════════ */

export function ChallengeTypesStitchPage() {
  return <ChallengeTypesPage />;
}

/* ═══════════════ Challenge Configuration (challenge-config) ═══════════════ */

export function ChallengeConfigStitchPage() {
  return <ChallengeConfigPage />;
}

/* ═══════════════ Phase Management (phase-management) ═══════════════ */

export function PhaseManagementStitchPage() {
  return <PhaseManagementPage />;
}

/* ═══════════════ Edit Challenge (challenge-edit) ═══════════════ */

export function ChallengeEditStitchPage() {
  return <ChallengeEditPage />;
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
