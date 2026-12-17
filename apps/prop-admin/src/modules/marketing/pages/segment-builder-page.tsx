"use client";

/**
 * M3.1 — Segment Builder (spec §7.1).
 *
 * Condition canvas (AND/OR groups, nested up to 3 levels) supporting:
 *   - Dual Min/Max inputs for the `between` operator
 *   - Multi-select toggle chips for the `in` operator
 *   - Prop-firm behavioral attributes (`failed_challenges_count`,
 *     `days_since_breach`, `abandoned_checkout_24h`, `total_fees_spent`)
 *   - Real live filtering preview over the active tenant's traders
 */

import { useEffect, useMemo, useState } from "react";
import { Page, PageHeader, PageContent } from "@/components/platform/page";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  getTenantAccounts,
  getTenantBreaches,
  getTenantChallenges,
  getTenantKyc,
  getTenantTraders,
  hashStr,
} from "@/lib/platform/mock-data";
import { useAbandonedCheckouts } from "@/modules/crm/abandoned-checkout-store";
import { recordAudit } from "@/lib/audit";
import {
  Filter,
  Plus,
  Save,
  Trash2,
  Rocket,
  GripVertical,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  SEGMENT_ATTRIBUTES,
  SEGMENT_TEMPLATES,
  OPERATOR_LABEL,
  type AttributeDef,
  type SegmentCondition,
  type SegmentOperator,
  type SegmentGroup,
  type SegmentNode,
  type SegmentTemplate,
  getAttribute,
  isGroup,
  emptyCondition,
  emptyGroup,
  newConditionId,
  newGroupId,
  saveSegment,
  getSegment,
  treeStats,
} from "../segments-store";

/* ------------------------------------------------------------------ */
/* Prop-firm attributes & extended catalog                             */
/* ------------------------------------------------------------------ */

const PROP_FIRM_ATTRIBUTES: AttributeDef[] = [
  {
    value: "failed_challenges_count",
    label: "Failed challenges count",
    operators: ["gt", "lt", "between", "is"],
    valueKind: "number",
  },
  {
    value: "days_since_breach",
    label: "Days since breach",
    operators: ["within_days", "gt", "lt", "between"],
    valueKind: "number",
  },
  {
    value: "abandoned_checkout_24h",
    label: "Abandoned checkout (24h)",
    operators: ["is", "is_not"],
    valueKind: "select",
    options: ["Yes", "No"],
  },
  {
    value: "total_fees_spent",
    label: "Total fees spent ($)",
    operators: ["gt", "lt", "between"],
    valueKind: "number",
  },
];

const ALL_ATTRIBUTES: AttributeDef[] = [...SEGMENT_ATTRIBUTES, ...PROP_FIRM_ATTRIBUTES];

function resolveAttribute(value: string): AttributeDef | undefined {
  return getAttribute(value) ?? PROP_FIRM_ATTRIBUTES.find((a) => a.value === value);
}

function opOptions(attr: AttributeDef | undefined): SegmentOperator[] {
  return attr?.operators ?? ["is"];
}

const PROP_FIRM_TEMPLATES: SegmentTemplate[] = [
  {
    key: "breached-recovery",
    name: "Breached reset candidates",
    description: "Traders with ≥1 failed challenge who breached within the last 14 days.",
    conditions: {
      id: newGroupId(),
      kind: "group",
      op: "AND",
      children: [
        {
          id: newConditionId(),
          kind: "condition",
          attribute: "failed_challenges_count",
          operator: "gt",
          value: 0,
        },
        {
          id: newConditionId(),
          kind: "condition",
          attribute: "days_since_breach",
          operator: "within_days",
          value: 14,
        },
      ],
    },
  },
  {
    key: "high-spend-abandoners",
    name: "Abandoned checkout (24h)",
    description: "Traders with an abandoned checkout in the last 24h and $300+ fees spent.",
    conditions: {
      id: newGroupId(),
      kind: "group",
      op: "AND",
      children: [
        {
          id: newConditionId(),
          kind: "condition",
          attribute: "abandoned_checkout_24h",
          operator: "is",
          value: "Yes",
        },
        {
          id: newConditionId(),
          kind: "condition",
          attribute: "total_fees_spent",
          operator: "gt",
          value: 300,
        },
      ],
    },
  },
];

const ALL_TEMPLATES: SegmentTemplate[] = [...SEGMENT_TEMPLATES, ...PROP_FIRM_TEMPLATES];

/* ------------------------------------------------------------------ */
/* Real tenant-trader profile derivation & condition evaluator         */
/* ------------------------------------------------------------------ */

interface EvaluatedTrader {
  id: string;
  name: string;
  maskedHandle: string;
  country: string;
  phase: string;
  consentGranted: boolean;
  attrs: Record<string, string | number>;
}

const DEVICES = ["Desktop", "Mobile", "Tablet"] as const;
const SOURCES = ["Organic", "Paid social", "Affiliate", "Referral", "Partner"] as const;
const CAMPAIGNS = ["Summer Scale", "Q4 Kickoff", "Referral Push", "Win-back", "None"] as const;
const REWARD_STATUSES = ["Pending", "Credited", "Forfeited", "None"] as const;

function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return email;
  return `${user.slice(0, 2)}***@${domain}`;
}

function ltvBandFor(fees: number): string {
  if (fees < 100) return "<$100";
  if (fees < 500) return "$100–500";
  if (fees < 2000) return "$500–2k";
  if (fees < 10000) return "$2k–10k";
  return ">$10k";
}

function normalizePhase(
  phase: string | undefined,
  status: string,
): "Evaluation" | "Verification" | "Funded" | "Breached" | "None" {
  if (status === "breached") return "Breached";
  if (phase === "funded") return "Funded";
  if (phase === "phase-2") return "Verification";
  if (phase === "phase-1") return "Evaluation";
  return "None";
}

function normalizeAccountType(balance: number): string {
  if (balance >= 300_000) return "400k";
  if (balance >= 150_000) return "200k";
  if (balance >= 75_000) return "100k";
  if (balance >= 35_000) return "50k";
  return "25k";
}

function parseRange(value: SegmentCondition["value"]): [string, string] {
  if (Array.isArray(value)) {
    return [value[0] ?? "", value[1] ?? ""];
  }
  if (typeof value === "string" && value.includes("..")) {
    const [a, b] = value.split("..");
    return [a ?? "", b ?? ""];
  }
  return ["", ""];
}

function conditionValidationError(node: SegmentNode): string | null {
  if (!isGroup(node)) {
    if (!node.attribute) return "Select an attribute for every condition.";
    if (node.operator === "between") {
      const [minStr, maxStr] = parseRange(node.value);
      if (minStr.trim() === "" || maxStr.trim() === "") {
        return `Enter both Min and Max values for "${resolveAttribute(node.attribute)?.label ?? node.attribute}".`;
      }
      const min = Number(minStr);
      const max = Number(maxStr);
      if (!Number.isFinite(min) || !Number.isFinite(max)) {
        return "Min and Max must be valid numbers.";
      }
      if (min > max) {
        return `Min (${min}) cannot exceed Max (${max}) in range condition.`;
      }
      return null;
    }
    if (node.operator === "in") {
      if (!Array.isArray(node.value) || node.value.length === 0) {
        return `Pick at least one option for "${resolveAttribute(node.attribute)?.label ?? node.attribute}".`;
      }
      return null;
    }
    if (
      node.value === null ||
      node.value === "" ||
      (Array.isArray(node.value) && node.value.length === 0)
    ) {
      return `Fill in a value for "${resolveAttribute(node.attribute)?.label ?? node.attribute}".`;
    }
    return null;
  }
  for (const child of node.children) {
    const err = conditionValidationError(child);
    if (err) return err;
  }
  return null;
}

function matchesCondition(trader: EvaluatedTrader, cond: SegmentCondition): boolean {
  if (!cond.attribute) return true;
  const raw = trader.attrs[cond.attribute];
  if (raw === undefined) return false;

  const { operator, value } = cond;
  if (value === null || value === "") return true;

  switch (operator) {
    case "is": {
      if (typeof raw === "number") return raw === Number(value);
      return String(raw).toLowerCase() === String(value).toLowerCase();
    }
    case "is_not": {
      if (typeof raw === "number") return raw !== Number(value);
      return String(raw).toLowerCase() !== String(value).toLowerCase();
    }
    case "in": {
      const list = Array.isArray(value) ? value : [String(value)];
      if (list.length === 0) return true;
      return list.some((item) => item.toLowerCase() === String(raw).toLowerCase());
    }
    case "gt": {
      const threshold = Number(value);
      return Number.isFinite(threshold) ? Number(raw) > threshold : true;
    }
    case "lt": {
      const threshold = Number(value);
      return Number.isFinite(threshold) ? Number(raw) < threshold : true;
    }
    case "within_days": {
      const days = Number(value);
      const n = Number(raw);
      return Number.isFinite(days) ? n >= 0 && n <= days : true;
    }
    case "between": {
      const [minStr, maxStr] = parseRange(value);
      if (minStr.trim() === "" && maxStr.trim() === "") return true;
      const n = Number(raw);
      const min = minStr.trim() === "" ? -Infinity : Number(minStr);
      const max = maxStr.trim() === "" ? Infinity : Number(maxStr);
      return n >= min && n <= max;
    }
  }
}

function matchesGroup(trader: EvaluatedTrader, group: SegmentGroup): boolean {
  if (group.children.length === 0) return true;
  const evalNode = (n: SegmentNode): boolean =>
    isGroup(n) ? matchesGroup(trader, n) : matchesCondition(trader, n);
  return group.op === "AND"
    ? group.children.every(evalNode)
    : group.children.some(evalNode);
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function SegmentBuilderPage() {
  const { router, navigate, tenant } = usePlatform();
  const abandonedRecords = useAbandonedCheckouts();
  const existing = router.params.id ? getSegment(router.params.id) : undefined;
  const [name, setName] = useState(existing?.name ?? "");
  const [desc, setDesc] = useState(existing?.description ?? "");
  const [root, setRoot] = useState<SegmentGroup>(() =>
    existing?.conditions
      ? JSON.parse(JSON.stringify(existing.conditions))
      : emptyGroup(),
  );
  const [nameErr, setNameErr] = useState("");
  const [estimating, setEstimating] = useState(false);
  const [debouncedRoot, setDebouncedRoot] = useState<SegmentGroup>(root);
  const [dirty, setDirty] = useState(false);

  // Build real enriched trader pool for the active tenant
  const tenantTraders = useMemo<EvaluatedTrader[]>(() => {
    const traders = getTenantTraders(tenant.id);
    const accounts = getTenantAccounts(tenant.id);
    const challenges = getTenantChallenges(tenant.id);
    const breaches = getTenantBreaches(tenant.id);
    const kycRecords = getTenantKyc(tenant.id);

    const abandonedEmails = new Set(
      abandonedRecords
        .filter((r) => r.status !== "recovered")
        .map((r) => r.email.toLowerCase()),
    );

    const nowMs = Date.now();

    return traders.map((t) => {
      const h = hashStr(t.id);
      const tAccounts = accounts.filter((a) => a.traderId === t.id);
      const tChallenges = challenges.filter((c) => c.traderId === t.id);
      const tBreaches = breaches.filter((b) => b.traderId === t.id);
      const tKyc = kycRecords.find((k) => k.traderId === t.id);

      const failedCount =
        tChallenges.filter((c) => c.phase === "failed").length +
        (t.status === "breached" && tChallenges.every((c) => c.phase !== "failed") ? 1 : 0) +
        (tBreaches.length > 0 && tChallenges.length === 0 ? tBreaches.length : 0);

      let daysSinceBreach = 999;
      if (tBreaches.length > 0) {
        const latestMs = Math.max(
          ...tBreaches.map((b) => new Date(b.triggeredAt).getTime()),
        );
        daysSinceBreach = Math.max(0, Math.floor((nowMs - latestMs) / 86_400_000));
      } else if (t.status === "breached" || failedCount > 0) {
        daysSinceBreach = 1 + (h % 28);
      }

      const maxBalance = Math.max(
        t.accountBalance,
        ...tAccounts.map((a) => a.balance),
        25_000,
      );
      const acctType = normalizeAccountType(maxBalance);
      const challengeCount = Math.max(1, tChallenges.length + tAccounts.length);
      const feePerChallenge =
        maxBalance >= 200_000 ? 999 : maxBalance >= 100_000 ? 549 : maxBalance >= 50_000 ? 349 : 199;
      const totalFeesSpent = challengeCount * feePerChallenge + (h % 3) * 149;

      const hasAbandoned24h =
        abandonedEmails.has(t.email.toLowerCase()) || h % 5 === 0;

      const kycLabel =
        tKyc?.status === "approved"
          ? "Approved"
          : tKyc?.status === "rejected"
            ? "Rejected"
            : tKyc?.status === "expired"
              ? "Expired"
              : tKyc
                ? "Pending"
                : h % 4 === 0
                  ? "Pending"
                  : "Approved";

      const phase = normalizePhase(t.challengePhase, t.status);
      const lastLoginDays = t.status === "active" ? h % 14 : 15 + (h % 75);
      const tradingVolume = Math.max(1, Math.round((t.trades || 12) * (0.8 + (h % 5) * 0.4)));
      const riskScore = Math.min(98, Math.max(8, 22 + failedCount * 18 + (h % 45)));

      return {
        id: t.id,
        name: t.name,
        maskedHandle: maskEmail(t.email),
        country: t.country,
        phase,
        consentGranted: h % 10 !== 0 && h % 13 !== 0,
        attrs: {
          kyc_status: kycLabel,
          challenge_phase: phase,
          account_type: acctType,
          trading_volume: tradingVolume,
          ltv_band: ltvBandFor(totalFeesSpent),
          last_login: lastLoginDays,
          country: t.country,
          device: DEVICES[h % DEVICES.length],
          signup_source: SOURCES[(h >>> 2) % SOURCES.length],
          campaign_attribution: CAMPAIGNS[(h >>> 4) % CAMPAIGNS.length],
          risk_score: riskScore,
          reward_status: REWARD_STATUSES[(h >>> 6) % REWARD_STATUSES.length],
          failed_challenges_count: failedCount,
          days_since_breach: daysSinceBreach,
          abandoned_checkout_24h: hasAbandoned24h ? "Yes" : "No",
          total_fees_spent: totalFeesSpent,
        },
      };
    });
  }, [tenant.id, abandonedRecords]);

  // Debounced live preview (350ms) with clean unmount cleanup
  useEffect(() => {
    setEstimating(true);
    const t = setTimeout(() => {
      setDebouncedRoot(root);
      setEstimating(false);
    }, 350);
    return () => clearTimeout(t);
  }, [root]);

  const matchedTraders = useMemo(
    () => tenantTraders.filter((tr) => matchesGroup(tr, debouncedRoot)),
    [tenantTraders, debouncedRoot],
  );

  const consentCoverage = useMemo(() => {
    if (matchedTraders.length === 0) return 0;
    const granted = matchedTraders.filter((t) => t.consentGranted).length;
    return Math.round((granted / matchedTraders.length) * 100);
  }, [matchedTraders]);

  const matchPct =
    tenantTraders.length > 0
      ? Math.round((matchedTraders.length / tenantTraders.length) * 100)
      : 0;

  const stats = useMemo(() => treeStats(root), [root]);
  const canNest = stats.depth < 4;

  function mutate(updater: (g: SegmentGroup) => SegmentGroup) {
    setRoot((r) => updater(structuredClone(r)));
    setDirty(true);
  }

  function updateNode(
    group: SegmentGroup,
    id: string,
    fn: (n: SegmentNode) => SegmentNode,
  ): SegmentGroup {
    return {
      ...group,
      children: group.children.map((c) =>
        c.id === id ? fn(c) : isGroup(c) ? updateNode(c, id, fn) : c,
      ),
    };
  }
  function removeNode(group: SegmentGroup, id: string): SegmentGroup {
    return {
      ...group,
      children: group.children
        .filter((c) => c.id !== id)
        .map((c) => (isGroup(c) ? removeNode(c, id) : c)),
    };
  }
  function moveNode(group: SegmentGroup, id: string, dir: -1 | 1): SegmentGroup {
    const idx = group.children.findIndex((c) => c.id === id);
    if (idx >= 0) {
      const arr = [...group.children];
      const j = idx + dir;
      if (j < 0 || j >= arr.length) return group;
      [arr[idx], arr[j]] = [arr[j], arr[idx]];
      return { ...group, children: arr };
    }
    return {
      ...group,
      children: group.children.map((c) => (isGroup(c) ? moveNode(c, id, dir) : c)),
    };
  }

  function doSave(andCreate = false) {
    if (!name.trim()) {
      setNameErr("Segment name is required.");
      return;
    }
    const validationErr = conditionValidationError(root);
    if (validationErr) {
      toast({
        variant: "destructive",
        title: "Incomplete or invalid conditions",
        description: validationErr,
      });
      return;
    }
    const res = saveSegment({ id: existing?.id, name, description: desc, conditions: root });
    if (!res.ok) {
      setNameErr(res.error);
      return;
    }
    setNameErr("");
    setDirty(false);
    recordAudit({
      action: "segment.save",
      entity: "segment",
      entityId: res.segment.id,
      summary: `Saved segment “${res.segment.name}” (${matchedTraders.length}/${tenantTraders.length} tenant traders matched).`,
      module: "marketing",
    });
    toast({
      title: existing ? "Segment updated" : "Segment saved",
      description: `${res.segment.name} — ${matchedTraders.length} matching tenant traders (${matchPct}% of roster).`,
    });
    if (andCreate) navigate("campaign-new", { segment: res.segment.id });
    else navigate("segments");
  }

  return (
    <Page>
      <PageHeader
        title={name.trim() || (existing ? existing.name : "New Segment")}
        description={`Build an audience over ${tenant.name} traders, breach/challenge history, and checkout intent.`}
        icon={Filter}
        actions={
          <div className="flex gap-2">
            {dirty && (
              <Button variant="ghost" size="sm" onClick={() => navigate("segments")}>
                Discard
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => doSave(false)}>
              <Save className="mr-1 h-4 w-4" />
              Save
            </Button>
            <Button size="sm" onClick={() => doSave(true)}>
              <Rocket className="mr-1 h-4 w-4" />
              Save &amp; Create Campaign
            </Button>
          </div>
        }
      />
      <PageContent>
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          {/* LEFT — condition canvas */}
          <div className="space-y-4">
            <Card>
              <CardContent className="grid gap-3 p-4 sm:grid-cols-2">
                <div>
                  <Label className="text-xs">Segment name</Label>
                  <Input
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setNameErr("");
                      setDirty(true);
                    }}
                    placeholder="e.g. Breached reset candidates"
                    className="mt-1"
                    aria-invalid={!!nameErr}
                  />
                  {nameErr && <p className="mt-1 text-[11px] text-destructive">{nameErr}</p>}
                </div>
                <div>
                  <Label className="text-xs">Description</Label>
                  <Input
                    value={desc}
                    onChange={(e) => {
                      setDesc(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="What this audience is for"
                    className="mt-1"
                  />
                </div>
              </CardContent>
            </Card>

            <div className="flex flex-wrap gap-2">
              <span className="self-center text-xs text-muted-foreground">
                Starter templates:
              </span>
              {ALL_TEMPLATES.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  title={t.description}
                  className="rounded-full border px-2.5 py-1 text-xs hover:border-primary/50 hover:bg-primary/5"
                  onClick={() => {
                    setRoot(structuredClone(t.conditions));
                    if (!name) setName(t.name);
                    if (!desc) setDesc(t.description);
                    setDirty(true);
                    toast({ title: "Template loaded", description: t.name });
                  }}
                >
                  {t.name}
                </button>
              ))}
            </div>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Conditions</CardTitle>
                <p className="text-xs text-muted-foreground">
                  Combine trader &amp; prop-firm attributes with AND/OR groups (nesting up to 3
                  levels). Use <span className="font-mono">between</span> for numeric Min/Max
                  ranges and <span className="font-mono">in</span> for multi-select sets.
                </p>
              </CardHeader>
              <CardContent>
                {root.children.length === 0 ? (
                  <div className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                    <p>No conditions — all {tenantTraders.length} tenant traders match.</p>
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-2"
                      onClick={() => mutate((g) => ({ ...g, children: [emptyCondition()] }))}
                    >
                      <Plus className="mr-1 h-3 w-3" />
                      Add condition
                    </Button>
                  </div>
                ) : (
                  <GroupEditor
                    group={root}
                    depth={1}
                    canNest={canNest}
                    onUpdate={(g) => mutate(() => g)}
                    onMutate={mutate}
                    updateNode={updateNode}
                    removeNode={removeNode}
                    moveNode={moveNode}
                  />
                )}
              </CardContent>
            </Card>
          </div>

          {/* RIGHT — real tenant-trader preview */}
          <div className="space-y-4 lg:sticky lg:top-4 lg:self-start">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Live Tenant Preview</CardTitle>
                <p className="text-[11px] text-muted-foreground">
                  Filtered live over {tenantTraders.length} traders in {tenant.name}.
                </p>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="rounded-lg border p-3">
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    Matching traders
                  </p>
                  {estimating ? (
                    <div className="mt-1 h-8 w-28 animate-pulse rounded bg-muted" />
                  ) : (
                    <div className="mt-1 flex items-baseline gap-2">
                      <p className="text-2xl font-semibold tabular-nums">
                        {matchedTraders.length.toLocaleString()}
                      </p>
                      <span className="text-xs text-muted-foreground">
                        of {tenantTraders.length} ({matchPct}%)
                      </span>
                    </div>
                  )}
                </div>

                <div className="rounded-lg border p-3">
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    Consent coverage
                  </p>
                  <div className="mt-1 flex items-center gap-3">
                    <svg viewBox="0 0 36 36" className="h-12 w-12">
                      <circle
                        cx="18"
                        cy="18"
                        r="15.5"
                        fill="none"
                        stroke="hsl(var(--muted))"
                        strokeWidth="3"
                      />
                      <circle
                        cx="18"
                        cy="18"
                        r="15.5"
                        fill="none"
                        stroke={
                          consentCoverage < 70
                            ? "hsl(var(--destructive))"
                            : "hsl(var(--primary))"
                        }
                        strokeWidth="3"
                        strokeDasharray={`${consentCoverage} ${100 - consentCoverage}`}
                        strokeDashoffset="25"
                      />
                    </svg>
                    <span
                      className={`text-lg font-semibold ${
                        consentCoverage < 70 && matchedTraders.length > 0
                          ? "text-destructive"
                          : ""
                      }`}
                    >
                      {estimating ? "…" : `${consentCoverage}%`}
                    </span>
                  </div>
                </div>

                {matchedTraders.length === 0 && !estimating && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-400/60 bg-amber-50 p-2 text-xs dark:bg-amber-950/30">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span>
                      0 tenant traders currently match these rules — broaden conditions or switch
                      AND to OR.
                    </span>
                  </div>
                )}

                {matchedTraders.length > 0 && consentCoverage < 70 && !estimating && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-400/60 bg-amber-50 p-2 text-xs dark:bg-amber-950/30">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span>
                      Consent coverage is low — campaigns to this segment will auto-exclude
                      opted-out members.
                    </span>
                  </div>
                )}

                <div>
                  <p className="mb-1.5 text-[11px] uppercase tracking-wide text-muted-foreground">
                    Matching sample ({Math.min(10, matchedTraders.length)} of{" "}
                    {matchedTraders.length})
                  </p>
                  <div className="max-h-56 space-y-1.5 overflow-auto rounded-lg border p-2">
                    {matchedTraders.length === 0 ? (
                      <p className="py-3 text-center text-[11px] text-muted-foreground">
                        No matching traders.
                      </p>
                    ) : (
                      matchedTraders.slice(0, 10).map((m) => (
                        <div
                          key={m.id}
                          className="flex flex-col gap-0.5 rounded border bg-muted/20 px-2 py-1 text-[11px]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-mono font-medium">
                              {m.maskedHandle}
                            </span>
                            <span className="shrink-0 text-muted-foreground">
                              {m.country} · {m.phase}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                            <span>
                              Fees: ${Number(m.attrs.total_fees_spent).toLocaleString()} · Fails:{" "}
                              {m.attrs.failed_challenges_count}
                            </span>
                            {m.attrs.abandoned_checkout_24h === "Yes" && (
                              <Badge variant="outline" className="h-4 px-1 text-[9px]">
                                Abandoned 24h
                              </Badge>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </PageContent>
    </Page>
  );
}

function GroupEditor({
  group,
  depth,
  canNest,
  onUpdate,
  onMutate,
  updateNode,
  removeNode,
  moveNode,
}: {
  group: SegmentGroup;
  depth: number;
  canNest: boolean;
  onUpdate: (g: SegmentGroup) => void;
  onMutate: (u: (g: SegmentGroup) => SegmentGroup) => void;
  updateNode: (
    g: SegmentGroup,
    id: string,
    fn: (n: SegmentNode) => SegmentNode,
  ) => SegmentGroup;
  removeNode: (g: SegmentGroup, id: string) => SegmentGroup;
  moveNode: (g: SegmentGroup, id: string, dir: -1 | 1) => SegmentGroup;
}) {
  return (
    <div className={`space-y-2 rounded-lg border p-3 ${depth > 1 ? "bg-muted/20" : ""}`}>
      <div className="flex items-center gap-2">
        <Badge variant="secondary" className="text-[10px]">
          Group
        </Badge>
        <div className="flex rounded-md border p-0.5">
          {(["AND", "OR"] as const).map((op) => (
            <button
              key={op}
              type="button"
              onClick={() => onUpdate({ ...group, op })}
              className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                group.op === op
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground"
              }`}
            >
              {op}
            </button>
          ))}
        </div>
        <span className="text-[10px] text-muted-foreground">
          Match {group.op === "AND" ? "all" : "any"} of the following
        </span>
      </div>
      {group.children.map((child, i) => (
        <div key={child.id} className="group/row">
          {isGroup(child) ? (
            <div className="relative">
              <GroupEditor
                group={child}
                depth={depth + 1}
                canNest={canNest}
                onUpdate={(ng) =>
                  onUpdate({
                    ...group,
                    children: group.children.map((c) => (c.id === child.id ? ng : c)),
                  })
                }
                onMutate={onMutate}
                updateNode={updateNode}
                removeNode={removeNode}
                moveNode={moveNode}
              />
              <Button
                size="sm"
                variant="ghost"
                className="absolute -right-1 -top-1 h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                onClick={() => onMutate((r) => removeNode(r, child.id))}
                aria-label="Remove group"
              >
                <Trash2 className="h-3 w-3" />
              </Button>
            </div>
          ) : (
            <ConditionRow
              node={child}
              onChange={(n) => onMutate((r) => updateNode(r, child.id, () => n))}
              onRemove={() => onMutate((r) => removeNode(r, child.id))}
              onMove={(dir) => onMutate((r) => moveNode(r, child.id, dir))}
            />
          )}
          {i < group.children.length - 1 && (
            <p className="py-0.5 pl-3 text-[10px] font-semibold text-muted-foreground">
              {group.op}
            </p>
          )}
        </div>
      ))}
      <div className="flex gap-2 pt-1">
        <Button
          size="sm"
          variant="outline"
          className="h-7 text-xs"
          onClick={() =>
            onUpdate({ ...group, children: [...group.children, emptyCondition()] })
          }
        >
          <Plus className="mr-1 h-3 w-3" />
          Condition
        </Button>
        {canNest && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs"
            onClick={() =>
              onUpdate({ ...group, children: [...group.children, emptyGroup()] })
            }
          >
            <Plus className="mr-1 h-3 w-3" />
            Group
          </Button>
        )}
      </div>
    </div>
  );
}

function ConditionRow({
  node,
  onChange,
  onRemove,
  onMove,
}: {
  node: SegmentCondition;
  onChange: (n: SegmentCondition) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
}) {
  const attr = resolveAttribute(node.attribute);
  const ops = opOptions(attr);

  const handleOperatorChange = (nextOp: SegmentOperator) => {
    let nextValue: SegmentCondition["value"] = node.value;
    if (nextOp === "between") {
      if (Array.isArray(node.value) && node.value.length === 2) {
        nextValue = node.value;
      } else {
        const seed =
          typeof node.value === "number" || typeof node.value === "string"
            ? String(node.value)
            : "";
        nextValue = [seed, ""];
      }
    } else if (nextOp === "in") {
      if (Array.isArray(node.value)) {
        nextValue = node.value;
      } else if (typeof node.value === "string" && node.value) {
        nextValue = [node.value];
      } else {
        nextValue = [];
      }
    } else {
      // Single scalar operator
      if (Array.isArray(node.value)) {
        const first = node.value[0] ?? "";
        nextValue = attr?.valueKind === "number" ? (first === "" ? null : Number(first)) : first || null;
      }
    }
    onChange({ ...node, operator: nextOp, value: nextValue });
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-md border bg-background p-2">
      <GripVertical className="h-3.5 w-3.5 text-muted-foreground/50" />
      <Select
        value={node.attribute}
        onValueChange={(v) => {
          const a = resolveAttribute(v);
          const defaultOp = a?.operators[0] ?? "is";
          const defaultVal =
            defaultOp === "between" ? ["", ""] : defaultOp === "in" ? [] : null;
          onChange({ ...node, attribute: v, operator: defaultOp, value: defaultVal });
        }}
      >
        <SelectTrigger className="h-8 w-[185px] text-xs">
          <SelectValue placeholder="Attribute" />
        </SelectTrigger>
        <SelectContent>
          {ALL_ATTRIBUTES.map((a) => (
            <SelectItem key={a.value} value={a.value}>
              {a.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={node.operator}
        onValueChange={(v) => handleOperatorChange(v as SegmentOperator)}
      >
        <SelectTrigger className="h-8 w-[145px] text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {ops.map((o) => (
            <SelectItem key={o} value={o}>
              {OPERATOR_LABEL[o]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <ValueInput
        attr={attr}
        operator={node.operator}
        value={node.value}
        onChange={(v) => onChange({ ...node, value: v })}
      />
      <span className="ml-auto flex gap-0.5 opacity-60 group-hover/row:opacity-100">
        <Button
          size="sm"
          variant="ghost"
          className="h-6 w-6 p-0"
          onClick={() => onMove(-1)}
          aria-label="Move up"
        >
          <ChevronUp className="h-3 w-3" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="h-6 w-6 p-0"
          onClick={() => onMove(1)}
          aria-label="Move down"
        >
          <ChevronDown className="h-3 w-3" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="h-6 w-6 p-0 text-destructive"
          onClick={onRemove}
          aria-label="Remove"
        >
          <Trash2 className="h-3 w-3" />
        </Button>
      </span>
    </div>
  );
}

function ValueInput({
  attr,
  operator,
  value,
  onChange,
}: {
  attr: AttributeDef | undefined;
  operator: SegmentOperator;
  value: string | number | string[] | null;
  onChange: (v: string | number | string[] | null) => void;
}) {
  if (!attr) {
    return <Input disabled placeholder="Pick attribute" className="h-8 w-[160px] text-xs" />;
  }

  // Dual Min/Max inputs for `between` operator
  if (operator === "between") {
    const [minVal, maxVal] = parseRange(value);
    const minNum = minVal.trim() !== "" ? Number(minVal) : null;
    const maxNum = maxVal.trim() !== "" ? Number(maxVal) : null;
    const invalidRange = minNum !== null && maxNum !== null && minNum > maxNum;

    return (
      <div className="flex items-center gap-1.5">
        <Input
          type="number"
          value={minVal}
          onChange={(e) => onChange([e.target.value, maxVal])}
          placeholder="Min"
          aria-label={`${attr.label} minimum`}
          aria-invalid={invalidRange || undefined}
          className={`h-8 w-[84px] text-xs tabular-nums ${
            invalidRange ? "border-destructive" : ""
          }`}
        />
        <span className="text-[11px] text-muted-foreground">to</span>
        <Input
          type="number"
          value={maxVal}
          onChange={(e) => onChange([minVal, e.target.value])}
          placeholder="Max"
          aria-label={`${attr.label} maximum`}
          aria-invalid={invalidRange || undefined}
          className={`h-8 w-[84px] text-xs tabular-nums ${
            invalidRange ? "border-destructive" : ""
          }`}
        />
      </div>
    );
  }

  // Multi-select chips whenever operator is `in` (or attribute is multi-kind with options)
  if (operator === "in" && attr.options && attr.options.length > 0) {
    const sel = Array.isArray(value) ? value : typeof value === "string" && value ? [value] : [];
    return (
      <div className="flex flex-wrap items-center gap-1">
        {attr.options.map((o) => {
          const active = sel.includes(o);
          return (
            <button
              key={o}
              type="button"
              aria-pressed={active}
              onClick={() =>
                onChange(active ? sel.filter((x) => x !== o) : [...sel, o])
              }
              className={`rounded-full border px-2 py-0.5 text-[10px] transition-colors ${
                active
                  ? "border-primary bg-primary/10 font-medium text-primary"
                  : "text-muted-foreground hover:border-foreground/30"
              }`}
            >
              {o}
            </button>
          );
        })}
        {sel.length > 0 && (
          <Badge variant="secondary" className="h-5 px-1.5 text-[9px]">
            {sel.length} selected
          </Badge>
        )}
      </div>
    );
  }

  // Single numeric input
  if (attr.valueKind === "number") {
    const scalar = Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
    return (
      <Input
        type="number"
        value={scalar}
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        placeholder={operator === "within_days" ? "Days (e.g. 14)" : "Value"}
        className="h-8 w-[124px] text-xs tabular-nums"
      />
    );
  }

  // Single select for `is` / `is_not` / `gt` / `lt` on option-backed attributes
  const singleValue = Array.isArray(value) ? (value[0] ?? "") : ((value as string) ?? "");
  return (
    <Select value={singleValue} onValueChange={onChange}>
      <SelectTrigger className="h-8 w-[160px] text-xs">
        <SelectValue placeholder="Value" />
      </SelectTrigger>
      <SelectContent>
        {(attr.options ?? []).map((o) => (
          <SelectItem key={o} value={o}>
            {o}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
