"use client";

import * as React from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  FileCheck2,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Tag,
  UserPlus,
  X,
} from "lucide-react";
import { formatCurrencyValue } from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { recordAudit } from "@/lib/audit";
import { startImpersonation } from "@/lib/platform/impersonation";
import { addBlacklistEntry, checkBlacklistMatch } from "@/lib/kyc-blacklist-store";
import { applyKycDecision, requestKyc, reinitiateKyc } from "@/modules/kyc/kyc-store";
import { applyTraderStatus } from "@/modules/trading/trader-store";
import {
  addParticipantCrmNote,
  addTenantParticipant,
  setParticipantAllocationCap,
  setParticipantBlacklist,
  setParticipantPayoutHold,
  setParticipantTags,
  setParticipantTaxStatus,
} from "@/modules/trading/participant-governance-store";
import {
  DEFAULT_MAX_ALLOCATION_CAP_USD,
  PRESET_PARTICIPANT_TAGS,
  validateGovernanceReason,
  validateNewParticipantInput,
  type BlacklistScope,
  type EnrichedParticipant,
  type ParticipantCrmNote,
} from "@/modules/trading/participant-desk-logic";
import type { Trader } from "@/lib/platform/mock-data";
import {
  StitchButton,
  StitchDetailRow,
  StitchSheet,
  StitchStateBadge,
} from "@/components/stitch/stitch";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs font-semibold text-foreground">{label}</Label>
        {hint ? <span className="text-[11px] text-muted-foreground">{hint}</span> : null}
      </div>
      {children}
    </div>
  );
}

const COUNTRY_OPTIONS = [
  { value: "US", label: "United States (US)" },
  { value: "GB", label: "United Kingdom (GB)" },
  { value: "DE", label: "Germany (DE)" },
  { value: "AE", label: "United Arab Emirates (AE)" },
  { value: "SG", label: "Singapore (SG)" },
  { value: "CA", label: "Canada (CA)" },
  { value: "AU", label: "Australia (AU)" },
  { value: "FR", label: "France (FR)" },
  { value: "NL", label: "Netherlands (NL)" },
  { value: "IN", label: "India (IN)" },
  { value: "BR", label: "Brazil (BR)" },
  { value: "ZA", label: "South Africa (ZA)" },
  { value: "IR", label: "Iran (IR — OFAC Restricted)" },
  { value: "KP", label: "North Korea (KP — OFAC Restricted)" },
];

const CAP_PRESETS = [200_000, 400_000, 600_000, 1_000_000];

/* ═══════════════════════════════════════════════════════════════ */
/* 1. Quick Compliance, Risk & Multi-Account Snapshot Sheet        */
/* ═══════════════════════════════════════════════════════════════ */

export function ParticipantComplianceDrawer({
  participant,
  currency,
  canManage,
  onClose,
  onOpenFullProfile,
  onOpenAccountConfig,
  onOpenTags,
  onOpenPayoutHold,
  onOpenBlacklist,
}: {
  participant: EnrichedParticipant | null;
  currency: string;
  canManage: boolean;
  onClose: () => void;
  onOpenFullProfile: (traderId: string) => void;
  onOpenAccountConfig: (accountId: string) => void;
  onOpenTags: (p: EnrichedParticipant) => void;
  onOpenPayoutHold: (p: EnrichedParticipant) => void;
  onOpenBlacklist: (p: EnrichedParticipant) => void;
}) {
  const { user, navigate } = usePlatform();
  const [noteBody, setNoteBody] = React.useState("");
  const [noteCategory, setNoteCategory] = React.useState<ParticipantCrmNote["category"]>("compliance");

  if (!participant) {
    return (
      <StitchSheet open={false} onOpenChange={() => {}} icon="verified_user" title="">
        <div />
      </StitchSheet>
    );
  }

  const { trader } = participant;
  const actor = user?.name ?? "Prop Admin";

  const handleAddNote = () => {
    const trimmed = noteBody.trim();
    if (trimmed.length < 3) return;
    addParticipantCrmNote(trader.id, trader.name, {
      body: trimmed,
      author: actor,
      category: noteCategory,
    });
    setNoteBody("");
    toast({
      title: "CRM note saved",
      description: `Logged under ${noteCategory} for ${trader.name}.`,
    });
  };

  const handleApproveKyc = () => {
    if (!participant.kycRecord) {
      toast({
        title: "No KYC submission yet",
        description: "Trigger a KYC request first so the participant uploads ID & liveness.",
      });
      return;
    }
    const res = applyKycDecision(participant.kycRecord.id, "approved", {
      reason: "Approved from Participants compliance desk",
    });
    if (!res.ok) {
      toast({
        title: "Approval blocked by sanctions/blacklist",
        description: res.reason,
        variant: "destructive",
      });
      return;
    }
    toast({
      title: "KYC verified",
      description: `${trader.name} cleared identity verification.`,
    });
  };

  const handleRequestKyc = () => {
    const recId = participant.kycRecord?.id ?? `kyc-req-${trader.id}`;
    if (participant.kycRecord) {
      reinitiateKyc(recId, trader.name);
    } else {
      requestKyc(recId, trader.name);
    }
    toast({
      title: "KYC verification requested",
      description: `Sumsub biometric link sent to ${trader.email}.`,
    });
  };

  const joinedDisplay = trader.joinedAt ? trader.joinedAt.slice(0, 10) : "—";

  return (
    <StitchSheet
      open={Boolean(participant)}
      onOpenChange={(o) => !o && onClose()}
      wide
      icon="verified_user"
      title={trader.name}
      description={`${trader.email} · ${trader.country} · Joined ${joinedDisplay}${participant.affiliateCode ? ` · Ref ${participant.affiliateCode}` : ""}`}
      footer={
        <>
          <StitchButton variant="surface" onClick={onClose}>
            Close
          </StitchButton>
          <StitchButton
            variant="primary"
            icon="person"
            onClick={() => {
              onClose();
              onOpenFullProfile(trader.id);
            }}
          >
            Open Full 360° Profile
          </StitchButton>
        </>
      }
    >
      <div className="space-y-5">
        {/* Governance alert banner if blacklisted or payout held */}
        {participant.blacklisted ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-destructive">
                <Ban className="h-3.5 w-3.5" />
                Permanent Blacklist Active
              </span>
              {canManage ? (
                <button
                  type="button"
                  onClick={() => onOpenBlacklist(participant)}
                  className="font-semibold text-destructive underline underline-offset-2"
                >
                  Review
                </button>
              ) : null}
            </div>
            <p className="mt-1 text-foreground">{participant.blacklisted.reason}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Scopes: {participant.blacklisted.scopes.join(" · ")} · By {participant.blacklisted.setBy}
            </p>
          </div>
        ) : null}

        {participant.payoutHold ? (
          <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                <Lock className="h-3.5 w-3.5" />
                Payout Hold Active
              </span>
              {canManage ? (
                <button
                  type="button"
                  onClick={() => onOpenPayoutHold(participant)}
                  className="font-semibold text-amber-900 underline underline-offset-2 dark:text-amber-200"
                >
                  Release / Edit
                </button>
              ) : null}
            </div>
            <p className="mt-1 text-foreground">{participant.payoutHold.reason}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Set by {participant.payoutHold.setBy}
              {participant.payoutHold.until ? ` · Review ${participant.payoutHold.until.slice(0, 10)}` : ""}
            </p>
          </div>
        ) : null}

        {/* Payout Eligibility Ladder */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-foreground">Payout & Funding Gate Checklist</h4>
            <StitchStateBadge
              state={participant.payoutEligible ? "Eligible" : `${participant.payoutBlockers.length} Blocker(s)`}
              tone={participant.payoutEligible ? "positive" : "warning"}
            />
          </div>
          <div className="divide-y divide-border/60 rounded-lg border border-border/70 bg-card text-xs">
            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <div className="flex items-center gap-2">
                {participant.kycStatus === "verified" ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                )}
                <span>Identity Verification (KYC)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-medium capitalize text-muted-foreground">{participant.kycStatus}</span>
                {canManage && participant.kycStatus !== "verified" ? (
                  <>
                    {participant.kycRecord ? (
                      <button
                        type="button"
                        onClick={handleApproveKyc}
                        className="font-semibold text-primary hover:underline"
                      >
                        Approve
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={handleRequestKyc}
                      className="font-semibold text-muted-foreground hover:text-foreground hover:underline"
                    >
                      Request
                    </button>
                  </>
                ) : null}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <div className="flex items-center gap-2">
                {participant.taxFormStatus === "verified" ? (
                  <FileCheck2 className="h-3.5 w-3.5 text-primary" />
                ) : (
                  <Clock className="h-3.5 w-3.5 text-amber-600" />
                )}
                <span>Tax Certification ({participant.taxFormType})</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-medium capitalize text-muted-foreground">{participant.taxFormStatus}</span>
                {canManage && participant.taxFormStatus !== "verified" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setParticipantTaxStatus(trader.id, trader.name, "verified");
                      toast({
                        title: `${participant.taxFormType} verified`,
                        description: `${trader.name} cleared tax documentation.`,
                      });
                    }}
                    className="font-semibold text-primary hover:underline"
                  >
                    Verify
                  </button>
                ) : null}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <div className="flex items-center gap-2">
                {participant.criticalBreachCount === 0 ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                ) : (
                  <ShieldAlert className="h-3.5 w-3.5 text-destructive" />
                )}
                <span>Rule Compliance & Breaches</span>
              </div>
              <span className="tabular-nums text-muted-foreground">
                {participant.openBreachCount} open ({participant.criticalBreachCount} critical)
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="font-medium text-foreground">Risk Score</span>
              </div>
              <span
                className={cn(
                  "font-semibold tabular-nums capitalize",
                  participant.riskTier === "critical" || participant.riskTier === "high"
                    ? "text-destructive"
                    : participant.riskTier === "elevated"
                      ? "text-amber-700 dark:text-amber-400"
                      : "text-primary",
                )}
              >
                {participant.riskScore}/100 · {participant.riskTier}
              </span>
            </div>
          </div>
        </section>

        {/* Funded Allocation Cap & Payout Summary */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-foreground">Funded Capital & Allocation Cap</h4>
            {canManage ? (
              <button
                type="button"
                onClick={() => onOpenTags(participant)}
                className="text-xs font-semibold text-primary hover:underline"
              >
                Edit Cap & Tags
              </button>
            ) : null}
          </div>
          <div className="rounded-lg border border-border/70 bg-card p-3">
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-semibold tabular-nums text-foreground">
                {formatCurrencyValue(participant.fundedAllocationUsd, currency)}
              </span>
              <span className="tabular-nums text-muted-foreground">
                of {formatCurrencyValue(participant.allocationCapUsd, currency)} cap ({participant.allocationUtilizationPct}%)
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  participant.isCapExceeded
                    ? "bg-destructive"
                    : participant.isCapWarning
                      ? "bg-amber-500"
                      : "bg-primary",
                )}
                style={{ width: `${Math.min(100, participant.allocationUtilizationPct)}%` }}
              />
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-border/50 pt-2 text-xs">
              <StitchDetailRow
                label="Lifetime Paid Out"
                value={formatCurrencyValue(participant.totalPaidOutUsd, currency)}
              />
              <StitchDetailRow
                label="Pending Payouts"
                value={
                  participant.pendingPayoutCount > 0
                    ? `${participant.pendingPayoutCount} (${formatCurrencyValue(participant.pendingPayoutUsd, currency)})`
                    : "None"
                }
              />
            </div>
          </div>
        </section>

        {/* Multi-Account Portfolio */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-foreground">
              Linked Trading Accounts ({participant.accountCount})
            </h4>
            {canManage ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate("trading-add-account");
                }}
                className="text-xs font-semibold text-primary hover:underline"
              >
                + Provision Account
              </button>
            ) : null}
          </div>
          {participant.accounts.length === 0 ? (
            <p className="rounded-lg border border-border/60 bg-muted/30 px-3 py-2.5 text-xs text-muted-foreground">
              No provisioned trading accounts linked yet.
            </p>
          ) : (
            <div className="divide-y divide-border/60 rounded-lg border border-border/70 bg-card text-xs">
              {participant.accounts.map((acc) => (
                <div key={acc.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-foreground">
                      #{acc.login} <span className="font-sans font-normal text-muted-foreground">· {acc.platform} · {acc.phase}</span>
                    </p>
                    <p className="tabular-nums text-[11px] text-muted-foreground">
                      Balance {formatCurrencyValue(acc.balance, currency)} · Equity {formatCurrencyValue(acc.equity, currency)} · {acc.status}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAccountConfig(acc.id);
                    }}
                    className="shrink-0 font-semibold text-primary hover:underline"
                  >
                    Configure
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Risk / Fraud Telemetry Signals */}
        <section className="space-y-2">
          <h4 className="text-xs font-semibold text-foreground">Behavioral & Multi-Account Signals</h4>
          {participant.fraudSignals.length === 0 ? (
            <p className="rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
              No IP overlap, copy-ring, or billing mismatch flags detected.
            </p>
          ) : (
            <ul className="space-y-1.5 rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-xs">
              {participant.fraudSignals.map((sig) => (
                <li key={sig} className="flex items-start gap-2 text-foreground">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" />
                  <span>{sig}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Quick Governance Controls */}
        {canManage ? (
          <div className="flex flex-wrap gap-2 border-y border-border/60 py-3">
            <StitchButton variant="surface" onClick={() => onOpenTags(participant)}>
              Tags & Cap
            </StitchButton>
            <StitchButton variant="surface" onClick={() => onOpenPayoutHold(participant)}>
              {participant.payoutHold ? "Manage Payout Hold" : "Place Payout Hold"}
            </StitchButton>
            <StitchButton variant="destructive" onClick={() => onOpenBlacklist(participant)}>
              {participant.blacklisted ? "Manage Blacklist" : "Blacklist"}
            </StitchButton>
          </div>
        ) : null}

        {/* Internal CRM Notes */}
        <section className="space-y-2.5">
          <h4 className="text-xs font-semibold text-foreground">
            Internal CRM Notes ({participant.notes.length})
          </h4>
          <div className="space-y-2 rounded-lg border border-border/70 bg-muted/25 p-3">
            <div className="flex items-center gap-2">
              <Select
                value={noteCategory}
                onValueChange={(v) => setNoteCategory(v as ParticipantCrmNote["category"])}
              >
                <SelectTrigger className="h-8 w-36 bg-card text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="compliance">Compliance</SelectItem>
                  <SelectItem value="risk">Risk Desk</SelectItem>
                  <SelectItem value="finance">Finance / Payout</SelectItem>
                  <SelectItem value="support">Support</SelectItem>
                </SelectContent>
              </Select>
              <span className="text-[11px] text-muted-foreground">Logged to audit trail</span>
            </div>
            <Textarea
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
              placeholder="Record risk callout, KYC follow-up, or payout review note…"
              className="min-h-16 bg-card text-xs"
            />
            <div className="flex justify-end">
              <StitchButton
                variant="primary"
                disabled={noteBody.trim().length < 3}
                onClick={handleAddNote}
              >
                Save Note
              </StitchButton>
            </div>
          </div>

          {participant.notes.length > 0 ? (
            <div className="space-y-2">
              {participant.notes.map((n) => (
                <div key={n.id} className="rounded-lg border border-border/60 bg-card px-3 py-2 text-xs">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span className="font-semibold capitalize text-foreground">{n.category} · {n.author}</span>
                    <span className="tabular-nums">{n.at.slice(0, 16).replace("T", " ")} UTC</span>
                  </div>
                  <p className="mt-1 text-foreground">{n.body}</p>
                </div>
              ))}
            </div>
          ) : null}
        </section>
      </div>
    </StitchSheet>
  );
}

/* ═══════════════════════════════════════════════════════════════ */
/* 2. Tags & Max Allocation Cap Sheet (Single or Bulk)             */
/* ═══════════════════════════════════════════════════════════════ */

export function TagsAndCapSheet({
  targets,
  onClose,
}: {
  targets: EnrichedParticipant[];
  onClose: () => void;
}) {
  const open = targets.length > 0;
  const isBulk = targets.length > 1;
  const single = targets.length === 1 ? targets[0] : null;

  const [selectedTags, setSelectedTags] = React.useState<string[]>([]);
  const [customTag, setCustomTag] = React.useState("");
  const [capUsd, setCapUsd] = React.useState<number>(DEFAULT_MAX_ALLOCATION_CAP_USD);

  React.useEffect(() => {
    if (single) {
      setSelectedTags(single.tags);
      setCapUsd(single.allocationCapUsd);
    } else if (isBulk) {
      setSelectedTags([]);
      setCapUsd(DEFAULT_MAX_ALLOCATION_CAP_USD);
    }
    setCustomTag("");
  }, [single, isBulk]);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const addCustomTag = () => {
    const clean = customTag.trim();
    if (!clean) return;
    if (!selectedTags.includes(clean)) {
      setSelectedTags((prev) => [...prev, clean]);
    }
    setCustomTag("");
  };

  const handleSave = () => {
    if (single) {
      setParticipantTags(single.trader.id, single.trader.name, selectedTags);
      if (capUsd !== single.allocationCapUsd && capUsd >= 10_000) {
        setParticipantAllocationCap(single.trader.id, single.trader.name, capUsd);
      }
      toast({
        title: "Participant updated",
        description: `Saved tags & $${capUsd.toLocaleString()} allocation cap for ${single.trader.name}.`,
      });
    } else {
      for (const p of targets) {
        const merged = Array.from(new Set([...p.tags, ...selectedTags]));
        setParticipantTags(p.trader.id, p.trader.name, merged);
      }
      toast({
        title: "Bulk tags applied",
        description: `Added ${selectedTags.length} tag(s) to ${targets.length} participants.`,
      });
    }
    onClose();
  };

  return (
    <StitchSheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      icon="label"
      title={isBulk ? `Tag ${targets.length} Selected Participants` : `Tags & Allocation Cap · ${single?.trader.name ?? ""}`}
      description={
        isBulk
          ? "Selected tags will be merged onto each chosen participant without removing their existing tags."
          : "Organize behavioral/commercial cohorts and override per-participant funded capital ceilings."
      }
      footer={
        <>
          <StitchButton variant="surface" onClick={onClose}>Cancel</StitchButton>
          <StitchButton
            variant="primary"
            disabled={isBulk && selectedTags.length === 0}
            onClick={handleSave}
          >
            {isBulk ? `Apply to ${targets.length}` : "Save Changes"}
          </StitchButton>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Preset Prop-Firm Segments">
          <div className="flex flex-wrap gap-2">
            {PRESET_PARTICIPANT_TAGS.map((tag) => {
              const active = selectedTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
                    active
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Tag className="h-3 w-3" />
                  {tag}
                </button>
              );
            })}
          </div>
        </Field>

        <Field label="Add Custom Tag">
          <div className="flex gap-2">
            <Input
              value={customTag}
              onChange={(e) => setCustomTag(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addCustomTag();
                }
              }}
              placeholder="e.g. Q4 Promo Cohort"
              className="stitch-input flex-1"
            />
            <StitchButton variant="surface" onClick={addCustomTag} disabled={!customTag.trim()}>
              <Plus className="h-3.5 w-3.5" /> Add
            </StitchButton>
          </div>
        </Field>

        {selectedTags.length > 0 ? (
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">Active Selection</Label>
            <div className="flex flex-wrap gap-1.5">
              {selectedTags.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/50 px-2 py-1 text-xs font-medium text-foreground"
                >
                  {t}
                  <button
                    type="button"
                    aria-label={`Remove tag ${t}`}
                    onClick={() => toggleTag(t)}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        ) : null}

        {single ? (
          <Field
            label="Max Funded Allocation Cap (USD)"
            hint={`Current funded: $${single.fundedAllocationUsd.toLocaleString()}`}
          >
            <Input
              type="number"
              min={10000}
              max={5000000}
              step={25000}
              value={capUsd}
              onChange={(e) => setCapUsd(Number(e.target.value) || 0)}
              className="stitch-input tabular-nums"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {CAP_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setCapUsd(preset)}
                  className={cn(
                    "rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors",
                    capUsd === preset
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  ${(preset / 1000).toLocaleString()}k
                </button>
              ))}
            </div>
          </Field>
        ) : null}
      </div>
    </StitchSheet>
  );
}

/* ═══════════════════════════════════════════════════════════════ */
/* 3. Payout Hold Sheet (Single or Bulk)                           */
/* ═══════════════════════════════════════════════════════════════ */

export function PayoutHoldSheet({
  targets,
  onClose,
}: {
  targets: EnrichedParticipant[];
  onClose: () => void;
}) {
  const { user } = usePlatform();
  const open = targets.length > 0;
  const single = targets.length === 1 ? targets[0] : null;
  const isReleasing = Boolean(single?.payoutHold?.active);

  const [reason, setReason] = React.useState("");
  const [windowDays, setWindowDays] = React.useState("14");
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setReason("");
    setWindowDays("14");
    setError(null);
  }, [targets]);

  const handleSubmit = () => {
    const err = validateGovernanceReason(reason);
    if (err) {
      setError(err);
      return;
    }
    const actor = user?.name ?? "Prop Admin";
    const until =
      windowDays === "indefinite"
        ? undefined
        : new Date(Date.now() + Number(windowDays) * 86_400_000).toISOString();

    for (const p of targets) {
      setParticipantPayoutHold(p.trader.id, p.trader.name, {
        active: !isReleasing,
        reason: reason.trim(),
        until,
        setBy: actor,
      });
    }
    toast({
      title: isReleasing ? "Payout hold released" : "Payout hold placed",
      description: single
        ? `${single.trader.name} — ${reason.trim()}`
        : `Updated ${targets.length} participants and logged to audit trail.`,
    });
    onClose();
  };

  return (
    <StitchSheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      icon="lock"
      title={
        isReleasing
          ? `Release Payout Hold · ${single?.trader.name ?? ""}`
          : targets.length > 1
            ? `Place Payout Hold on ${targets.length} Participants`
            : `Place Payout Hold · ${single?.trader.name ?? ""}`
      }
      description={
        isReleasing
          ? "Restores payout withdrawal eligibility once compliance review is complete."
          : "Freezes withdrawal approvals while keeping trading accounts inspectable during risk or chargeback review."
      }
      footer={
        <>
          <StitchButton variant="surface" onClick={onClose}>Cancel</StitchButton>
          <StitchButton
            variant={isReleasing ? "primary" : "destructive"}
            onClick={handleSubmit}
          >
            {isReleasing ? "Release Hold" : "Confirm Payout Hold"}
          </StitchButton>
        </>
      }
    >
      <div className="space-y-4">
        {isReleasing && single?.payoutHold ? (
          <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs">
            <p className="font-semibold text-foreground">Current hold reason</p>
            <p className="mt-1 text-muted-foreground">{single.payoutHold.reason}</p>
          </div>
        ) : null}

        {!isReleasing ? (
          <Field label="Hold Review Window">
            <Select value={windowDays} onValueChange={setWindowDays}>
              <SelectTrigger className="h-9 w-full bg-card text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="7">7 days (short risk check)</SelectItem>
                <SelectItem value="14">14 days (standard clearing window)</SelectItem>
                <SelectItem value="30">30 days (chargeback / dispute hold)</SelectItem>
                <SelectItem value="indefinite">Indefinite (manual compliance release)</SelectItem>
              </SelectContent>
            </Select>
          </Field>
        ) : null}

        <Field label="Mandatory Audit Reason" hint="Min 5 characters">
          <Textarea
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (error) setError(null);
            }}
            placeholder={
              isReleasing
                ? "e.g. Clearing-house check completed; trade audit clean"
                : "e.g. Correlated news-straddle review across linked logins"
            }
            className="stitch-input min-h-24"
          />
          {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
        </Field>
      </div>
    </StitchSheet>
  );
}

/* ═══════════════════════════════════════════════════════════════ */
/* 4. Blacklist / Permanent Ban Sheet                              */
/* ═══════════════════════════════════════════════════════════════ */

export function BlacklistParticipantSheet({
  target,
  onClose,
}: {
  target: EnrichedParticipant | null;
  onClose: () => void;
}) {
  const { user } = usePlatform();
  const isRemoving = Boolean(target?.blacklisted?.active);
  const [reason, setReason] = React.useState("");
  const [scopes, setScopes] = React.useState<BlacklistScope[]>([
    "identity",
    "ip-device",
    "payout-rail",
  ]);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setReason("");
    setScopes(["identity", "ip-device", "payout-rail"]);
    setError(null);
  }, [target]);

  const toggleScope = (s: BlacklistScope) => {
    setScopes((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s],
    );
  };

  const handleConfirm = () => {
    if (!target) return;
    const err = validateGovernanceReason(reason);
    if (err) {
      setError(err);
      return;
    }
    if (!isRemoving && scopes.length === 0) {
      setError("Select at least one enforcement scope.");
      return;
    }
    const actor = user?.name ?? "Prop Admin";

    setParticipantBlacklist(target.trader.id, target.trader.name, {
      active: !isRemoving,
      reason: reason.trim(),
      scopes,
      setBy: actor,
    });

    if (!isRemoving) {
      applyTraderStatus(target.trader.id, "suspended");
      if (scopes.includes("identity")) {
        addBlacklistEntry({
          type: "email",
          value: target.trader.email,
          reason: reason.trim(),
          actor,
        });
      }
      toast({
        title: "Participant blacklisted",
        description: `${target.trader.name} suspended and added to tenant KYC/compliance blacklist.`,
      });
    } else {
      toast({
        title: "Blacklist removed",
        description: `${target.trader.name} removed from blacklist (status remains suspended until reactivated).`,
      });
    }
    onClose();
  };

  return (
    <StitchSheet
      open={Boolean(target)}
      onOpenChange={(o) => !o && onClose()}
      icon="block"
      title={
        isRemoving
          ? `Remove Blacklist · ${target?.trader.name ?? ""}`
          : `Blacklist ${target?.trader.name ?? ""}`
      }
      description={
        isRemoving
          ? "Lifts permanent compliance block. You may reactivate trading separately if cleared."
          : "Suspends trading immediately and syncs email/fingerprint identifiers to the tenant KYC blacklist to block re-registration."
      }
      footer={
        <>
          <StitchButton variant="surface" onClick={onClose}>Cancel</StitchButton>
          <StitchButton
            variant={isRemoving ? "primary" : "destructive"}
            onClick={handleConfirm}
          >
            {isRemoving ? "Remove Blacklist" : "Confirm Permanent Blacklist"}
          </StitchButton>
        </>
      }
    >
      <div className="space-y-4">
        {!isRemoving ? (
          <Field label="Enforcement Scopes">
            <div className="space-y-2 rounded-lg border border-border/70 bg-muted/30 p-3 text-xs">
              {(
                [
                  ["identity", "Identity & Email", "Blocks email re-signup and flags KYC approvals"],
                  ["ip-device", "IP Subnet & Device Fingerprint", "Prevents alternate-alias account farming"],
                  ["payout-rail", "Payout Wallets & Bank Rails", "Blocks linked crypto wallets & bank IBANs"],
                ] as const
              ).map(([id, label, desc]) => (
                <label key={id} className="flex cursor-pointer items-start gap-2.5">
                  <Checkbox
                    checked={scopes.includes(id)}
                    onCheckedChange={() => toggleScope(id)}
                    className="mt-0.5 border-muted-foreground/50"
                  />
                  <span>
                    <span className="block font-semibold text-foreground">{label}</span>
                    <span className="text-[11px] text-muted-foreground">{desc}</span>
                  </span>
                </label>
              ))}
            </div>
          </Field>
        ) : null}

        <Field label="Mandatory Compliance Reason" hint="Min 5 characters">
          <Textarea
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (error) setError(null);
            }}
            placeholder="e.g. Confirmed third-party pass service & cross-firm group hedging"
            className="stitch-input min-h-24"
          />
          {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
        </Field>
      </div>
    </StitchSheet>
  );
}

/* ═══════════════════════════════════════════════════════════════ */
/* 5. Audited Suspend Sheet (Single or Bulk)                       */
/* ═══════════════════════════════════════════════════════════════ */

export function AuditedSuspendSheet({
  targets,
  onClose,
  onDone,
}: {
  targets: Trader[];
  onClose: () => void;
  onDone?: () => void;
}) {
  const [reason, setReason] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setReason("");
    setError(null);
  }, [targets]);

  const handleConfirm = () => {
    const err = validateGovernanceReason(reason);
    if (err) {
      setError(err);
      return;
    }
    for (const t of targets) {
      applyTraderStatus(t.id, "suspended");
      recordAudit({
        action: "trader.suspend.reason",
        entity: "trader",
        entityId: t.id,
        summary: `Suspended ${t.name}: ${reason.trim()}`,
        severity: "warning",
        module: "trading",
      });
    }
    toast({
      title: targets.length > 1 ? "Participants suspended" : "Participant suspended",
      description:
        targets.length > 1
          ? `${targets.length} participants suspended and logged to the audit trail.`
          : `${targets[0]?.name} can no longer trade.`,
    });
    onDone?.();
    onClose();
  };

  return (
    <StitchSheet
      open={targets.length > 0}
      onOpenChange={(o) => !o && onClose()}
      icon="pause_circle"
      title={
        targets.length > 1
          ? `Suspend ${targets.length} Participants?`
          : `Suspend ${targets[0]?.name ?? "participant"}?`
      }
      description="Halts new order execution immediately. Existing open positions remain visible for risk desk action. Reversible from the profile."
      footer={
        <>
          <StitchButton variant="surface" onClick={onClose}>Cancel</StitchButton>
          <StitchButton variant="destructive" onClick={handleConfirm}>
            {targets.length > 1 ? `Suspend ${targets.length}` : "Suspend Participant"}
          </StitchButton>
        </>
      }
    >
      <Field label="Mandatory Suspension Reason" hint="Min 5 characters">
        <Textarea
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            if (error) setError(null);
          }}
          placeholder="e.g. Pending manual review of rapid martingale scaling during CPI release"
          className="stitch-input min-h-24"
        />
        {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
      </Field>
    </StitchSheet>
  );
}

/* ═══════════════════════════════════════════════════════════════ */
/* 6. Enhanced Add Participant Sheet (Jurisdiction Screening)      */
/* ═══════════════════════════════════════════════════════════════ */

export function AddParticipantSheet({
  open,
  onOpenChange,
  tenantId,
  termLabel,
  existingEmails,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  tenantId: string;
  termLabel: string;
  existingEmails: string[];
}) {
  const [welcome, setWelcome] = React.useState(true);
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [country, setCountry] = React.useState("US");
  const [phase, setPhase] = React.useState<"phase-1" | "phase-2" | "funded">("phase-1");
  const [affiliateCode, setAffiliateCode] = React.useState("");
  const [capUsd, setCapUsd] = React.useState(DEFAULT_MAX_ALLOCATION_CAP_USD);
  const [initialTag, setInitialTag] = React.useState("none");
  const [error, setError] = React.useState<string | null>(null);

  const blacklistHit = React.useMemo(
    () => checkBlacklistMatch({ email: email.trim() || undefined, country }),
    [email, country],
  );

  const handleSubmit = () => {
    const check = validateNewParticipantInput({
      name,
      email,
      country,
      allocationCapUsd: capUsd,
      existingEmails,
    });
    if (!check.valid) {
      setError(check.error ?? "Invalid participant details.");
      return;
    }
    if (blacklistHit.matched) {
      setError(blacklistHit.reason ?? "Blocked by compliance sanctions / blacklist policy.");
      return;
    }

    const newTrader: Trader = {
      id: `tr-${Date.now().toString(36)}`,
      tenantId,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      country,
      status: "active",
      challengePhase: phase,
      accountBalance: phase === "funded" ? 100_000 : 50_000,
      equity: phase === "funded" ? 100_000 : 50_000,
      totalPnl: 0,
      trades: 0,
      winRate: 0,
      joinedAt: new Date().toISOString().slice(0, 10),
    };

    addTenantParticipant(tenantId, newTrader, {
      allocationCapUsd: capUsd,
      affiliateCode: affiliateCode.trim() ? affiliateCode.trim().toUpperCase() : undefined,
      tags: initialTag !== "none" ? [initialTag] : undefined,
    });

    setName("");
    setEmail("");
    setAffiliateCode("");
    setInitialTag("none");
    setError(null);
    onOpenChange(false);
    toast({
      title: `${termLabel} onboarded`,
      description: welcome
        ? `${newTrader.name} added and welcome onboarding email dispatched.`
        : `${newTrader.name} added to directory.`,
    });
  };

  return (
    <StitchSheet
      open={open}
      onOpenChange={onOpenChange}
      icon="person_add"
      title={`Add ${termLabel}`}
      description="Screens jurisdiction and tenant blacklist before creating a master participant record."
      footer={
        <>
          <StitchButton variant="surface" onClick={() => onOpenChange(false)}>Cancel</StitchButton>
          <StitchButton variant="primary" onClick={handleSubmit} disabled={blacklistHit.matched}>
            <UserPlus className="h-3.5 w-3.5" /> Create {termLabel}
          </StitchButton>
        </>
      }
    >
      <div className="space-y-3.5">
        {blacklistHit.matched ? (
          <div className="rounded-lg border border-destructive/35 bg-destructive/10 p-3 text-xs text-destructive">
            <p className="font-semibold">Compliance Screening Blocked</p>
            <p className="mt-0.5">{blacklistHit.reason}</p>
          </div>
        ) : null}

        {error && !blacklistHit.matched ? (
          <div className="rounded-lg border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
            {error}
          </div>
        ) : null}

        <Field label="Full Legal Name">
          <Input
            className="stitch-input"
            value={name}
            onChange={(e) => { setName(e.target.value); setError(null); }}
            placeholder="Clara Jensen"
          />
        </Field>
        <Field label="Email Address">
          <Input
            className="stitch-input"
            type="email"
            value={email}
            onChange={(e) => { setEmail(e.target.value); setError(null); }}
            placeholder="clara.jensen@example.com"
          />
        </Field>
        <Field label="Country of Residence" hint="Screened against OFAC & firm policy">
          <Select value={country} onValueChange={(v) => { setCountry(v); setError(null); }}>
            <SelectTrigger className="h-9 w-full bg-card text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COUNTRY_OPTIONS.map((c) => (
                <SelectItem key={c.value} value={c.value}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <Field label="Initial Phase">
              <Select value={phase} onValueChange={(v) => setPhase(v as "phase-1" | "phase-2" | "funded")}>
                <SelectTrigger className="h-9 w-full bg-card text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="phase-1">Phase 1 — Evaluation</SelectItem>
                  <SelectItem value="phase-2">Phase 2 — Verification</SelectItem>
                  <SelectItem value="funded">Funded</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>
          <div className="min-w-0">
            <Field label="Max Allocation Cap ($)">
              <Input
                type="number"
                min={10000}
                max={5000000}
                step={50000}
                value={capUsd}
                onChange={(e) => setCapUsd(Number(e.target.value) || 0)}
                className="stitch-input w-full tabular-nums"
              />
            </Field>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <Field label="Affiliate Code (Optional)">
              <Input
                className="stitch-input w-full uppercase"
                value={affiliateCode}
                onChange={(e) => setAffiliateCode(e.target.value)}
                placeholder="APEX20"
              />
            </Field>
          </div>
          <div className="min-w-0">
            <Field label="Initial Cohort Tag">
              <Select value={initialTag} onValueChange={setInitialTag}>
                <SelectTrigger className="h-9 w-full bg-card text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {PRESET_PARTICIPANT_TAGS.map((t) => (
                    <SelectItem key={t} value={t}>{t}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
        </div>
        <label className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">
          Send welcome & KYC onboarding email
          <Switch checked={welcome} onCheckedChange={setWelcome} />
        </label>
      </div>
    </StitchSheet>
  );
}

/* ═══════════════════════════════════════════════════════════════ */
/* 7. Message & View-As (Impersonate) Sheets                       */
/* ═══════════════════════════════════════════════════════════════ */

export function MessageParticipantSheet({
  target,
  onClose,
}: {
  target: Trader | null;
  onClose: () => void;
}) {
  const [compliance, setCompliance] = React.useState(false);
  const [subject, setSubject] = React.useState("");
  const [body, setBody] = React.useState("");

  return (
    <StitchSheet
      open={Boolean(target)}
      onOpenChange={(o) => !o && onClose()}
      icon="mail"
      title={`Message ${target?.name ?? ""}`}
      description="Delivered to the participant's portal inbox and registered email."
      footer={
        <>
          <StitchButton variant="surface" onClick={onClose}>Cancel</StitchButton>
          <StitchButton
            variant="primary"
            icon="send"
            disabled={!subject.trim() || !body.trim()}
            onClick={() => {
              if (target) {
                recordAudit({
                  action: "trader.message.send",
                  entity: "trader",
                  entityId: target.id,
                  summary: `Sent "${subject.trim()}" to ${target.email}${compliance ? " (+compliance CC)" : ""}.`,
                  module: "trading",
                });
              }
              setSubject("");
              setBody("");
              onClose();
              toast({
                title: "Message sent",
                description: compliance ? "Delivered and copied to compliance." : "Delivered to inbox.",
              });
            }}
          >
            Send
          </StitchButton>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Subject">
          <Input
            className="stitch-input"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Regarding your KYC or payout request…"
          />
        </Field>
        <Field label="Body">
          <Textarea
            className="stitch-input min-h-28"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </Field>
        <label className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2.5 text-xs font-medium text-foreground">
          Send copy to compliance archive
          <Switch checked={compliance} onCheckedChange={setCompliance} />
        </label>
      </div>
    </StitchSheet>
  );
}

export function ImpersonateParticipantSheet({
  target,
  onClose,
}: {
  target: Trader | null;
  onClose: () => void;
}) {
  const { user, navigate } = usePlatform();
  const [ack, setAck] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const allowed = hasPermission(user, "impersonation.start");
  const canBegin = Boolean(allowed && target && ack && reason.trim().length >= 5);

  const launch = () => {
    if (!target || !canBegin) return;
    startImpersonation(target.name, user?.name ?? "Firm Admin", {
      reason: reason.trim(),
      durationMinutes: 30,
      traderId: target.id,
      traderEmail: target.email,
    });
    setAck(false);
    setReason("");
    onClose();
    navigate("trader-shadow-view", { id: target.id });
    toast({
      title: "Read-only Trader View opened",
      description: `Inspecting ${target.name} in audited support mode (30m cap).`,
    });
  };

  return (
    <StitchSheet
      open={Boolean(target)}
      onOpenChange={(o) => !o && onClose()}
      icon="swap_horiz"
      title={`View-As ${target?.name ?? ""}`}
      description="Opens a time-limited (30 min), read-only shadow view of the participant's portal. All views are recorded in the immutable audit trail."
      footer={
        <>
          <StitchButton variant="surface" onClick={onClose}>Cancel</StitchButton>
          <StitchButton variant="primary" disabled={!canBegin} onClick={launch}>
            Open Read-Only View
          </StitchButton>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Support / Audit Reason" hint="Min 5 characters">
          <Textarea
            className="stitch-input min-h-20"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Verifying payout eligibility banner reported in ticket #4412"
          />
        </Field>
        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border/70 bg-muted/35 p-3 text-xs">
          <Checkbox
            checked={ack}
            onCheckedChange={(v) => setAck(Boolean(v))}
            className="mt-0.5 border-muted-foreground/50"
          />
          <span className="text-foreground">
            I acknowledge this View-As session is logged under my operator identity and automatically expires in 30 minutes.
          </span>
        </label>
      </div>
    </StitchSheet>
  );
}
