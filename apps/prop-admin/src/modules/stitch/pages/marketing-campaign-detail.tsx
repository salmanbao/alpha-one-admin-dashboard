"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

interface CreativeVariant {
  id: string;
  label: string;
  share: number;
  roas: string;
  headline: string;
  body: string;
  ctr: string;
  cpa: string;
  isControl?: boolean;
}

interface AuditItem {
  title: string;
  time: string;
  actor: string;
  detail: string;
  tone: "primary" | "tertiary" | "neutral";
}

const REGION_LABELS: Record<string, string> = {
  US: "🇺🇸 United States (US)",
  UK: "🇬🇧 United Kingdom (UK)",
  DE: "🇩🇪 Germany (DE)",
  AU: "🇦🇺 Australia (AU)",
  SG: "🇸🇬 Singapore (SG)",
  CA: "🇨🇦 Canada (CA)",
  AE: "🇦🇪 UAE (AE)",
  CH: "🇨🇭 Switzerland (CH)",
};

const INITIAL_VARIANTS: CreativeVariant[] = [
  {
    id: "var-a",
    label: "Variant A (Control)",
    share: 68,
    roas: "4.62x",
    headline: '"Elevate Your Trading Capital — Scale Up to $200k This Weekend"',
    body: "Join over 14,000 verified prop traders. Trade with institutional-grade FIX 4.4 liquidity, zero commission slippage, and same-day profit split disbursements.",
    ctr: "3.65%",
    cpa: "$72.10",
    isControl: true,
  },
  {
    id: "var-b",
    label: "Variant B (Challenger)",
    share: 32,
    roas: "3.84x",
    headline: '"Instant Capital Allocation — Zero Slippage 100k Challenge"',
    body: "Zero restrictions on scalping news events. Keep up to 90% profit split with automated payouts within 4 hours. No hidden evaluation time limits.",
    ctr: "2.84%",
    cpa: "$89.20",
  },
];

const INITIAL_ACTIVITY: AuditItem[] = [
  {
    title: "Automated Bid Adjustment (+8%)",
    time: "Today 09:14 UTC",
    actor: "Algorithmic Pacer",
    detail: "ROAS reached 4.37x, daily velocity increased smoothly.",
    tone: "primary",
  },
  {
    title: "Creative Variant B Swapped",
    time: "May 14, 16:30 UTC",
    actor: "Elena S. (Growth Ops)",
    detail: 'Headline adjusted to "Instant Capital Allocation".',
    tone: "tertiary",
  },
  {
    title: "Budget Expanded ($45k → $58.4k)",
    time: "May 10, 11:15 UTC",
    actor: "Marcus Vance",
    detail: "Approved via Treasury Ops allocation #TR-9941.",
    tone: "primary",
  },
  {
    title: "Campaign Resumed",
    time: "May 06, 08:00 UTC",
    actor: "Desk Engine",
    detail: "Re-activated post-weekend rollover execution schedule.",
    tone: "neutral",
  },
  {
    title: "Campaign Activated",
    time: "May 01, 00:01 UTC",
    actor: "Marcus Vance",
    detail: "Live ingress launched across 5 target tier-1 countries.",
    tone: "primary",
  },
  {
    title: "Campaign Created & Staged",
    time: "Apr 28, 14:22 UTC",
    actor: "Marcus Vance",
    detail: "Initial setup with $45,000 preliminary liquidity cap.",
    tone: "neutral",
  },
];

export function MarketingCampaignDetailStitchPage() {
  const { navigate } = usePlatform();
  const [so0, setSo0] = React.useState(false);
  const [so1, setSo1] = React.useState(false);
  const [so2, setSo2] = React.useState(false);
  const [so3, setSo3] = React.useState(false);
  const [headlineModalOpen, setHeadlineModalOpen] = React.useState(false);

  const [activeTab, setActiveTab] = React.useState<"overview" | "performance" | "creative" | "attribution">("overview");
  const [campaignName, setCampaignName] = React.useState("100k Challenge Scalper Surge");
  const [channel, setChannel] = React.useState("Google Ads (Search & Performance Max)");
  const [owner, setOwner] = React.useState("Marcus Vance (CRO / Ops Principal)");
  const [status, setStatus] = React.useState<"active" | "paused" | "scheduled">("active");
  const [lifetimeBudget, setLifetimeBudget] = React.useState("58,400.00");
  const [dailySpend, setDailySpend] = React.useState("2,500.00");
  const [smoothing, setSmoothing] = React.useState(true);
  const [targetCpa, setTargetCpa] = React.useState("100.00");
  const [targetRoas, setTargetRoas] = React.useState("2.0x");
  const [geos, setGeos] = React.useState<string[]>(["US", "UK", "DE", "AU", "SG"]);
  const [audienceSeg, setAudienceSeg] = React.useState("High-intent forex/crypto scalpers, prop evaluation hunters");
  const [ingressUrl, setIngressUrl] = React.useState("https://terradesk.com/challenges/100k-scalper");
  const [changeReason, setChangeReason] = React.useState(
    "Re-allocating $13,400 surplus liquidity from closed European campaign to accelerate qualified phase 1 scalper acquisitions before end of month.",
  );

  // Draft values inside edit drawer (so1)
  const [draftDirty, setDraftDirty] = React.useState(false);
  const [draftName, setDraftName] = React.useState(campaignName);
  const [draftChannel, setDraftChannel] = React.useState(channel);
  const [draftOwner, setDraftOwner] = React.useState(owner);
  const [draftStatus, setDraftStatus] = React.useState<"active" | "paused" | "scheduled">(status);
  const [draftBudget, setDraftBudget] = React.useState(lifetimeBudget);
  const [draftDaily, setDraftDaily] = React.useState(dailySpend);
  const [draftSmoothing, setDraftSmoothing] = React.useState(smoothing);
  const [draftCpa, setDraftCpa] = React.useState(targetCpa);
  const [draftRoas, setDraftRoas] = React.useState(targetRoas);
  const [draftGeos, setDraftGeos] = React.useState<string[]>(geos);
  const [draftAudience, setDraftAudience] = React.useState(audienceSeg);
  const [draftUrl, setDraftUrl] = React.useState(ingressUrl);
  const [draftReason, setDraftReason] = React.useState(changeReason);

  const [variants, setVariants] = React.useState<CreativeVariant[]>(INITIAL_VARIANTS);
  const [activity, setActivity] = React.useState<AuditItem[]>(INITIAL_ACTIVITY);
  const [copiedUrl, setCopiedUrl] = React.useState(false);

  // New headline modal
  const [newHeadline, setNewHeadline] = React.useState("");
  const [newBody, setNewBody] = React.useState("");

  // Delete modal (so0)
  const [deleteCode, setDeleteCode] = React.useState("");
  const [deleteReason, setDeleteReason] = React.useState("Campaign lifecycle concluded ahead of Q3 challenge restructuring.");

  // Edge sandbox (so3)
  const [simGeo, setSimGeo] = React.useState("Germany (Frankfurt POP - FRA)");
  const [simUa, setSimUa] = React.useState("Mobile Safari iOS 17.5 (iPhone 15 Pro)");
  const [simReferrer, setSimReferrer] = React.useState("https://www.youtube.com/watch?v=scAlp392");
  const [simLatency, setSimLatency] = React.useState("0.34ms");
  const [simHash, setSimHash] = React.useState("0x8a92...11d0");

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => {
    if (draftDirty) setSo2(true);
    else setSo1(false);
  });
  useEscapeKey(so2, () => setSo2(false));
  useEscapeKey(so3, () => setSo3(false));
  useEscapeKey(headlineModalOpen, () => setHeadlineModalOpen(false));

  const openEditDrawer = () => {
    setDraftName(campaignName);
    setDraftChannel(channel);
    setDraftOwner(owner);
    setDraftStatus(status);
    setDraftBudget(lifetimeBudget);
    setDraftDaily(dailySpend);
    setDraftSmoothing(smoothing);
    setDraftCpa(targetCpa);
    setDraftRoas(targetRoas);
    setDraftGeos(geos);
    setDraftAudience(audienceSeg);
    setDraftUrl(ingressUrl);
    setDraftReason(changeReason);
    setDraftDirty(false);
    setSo1(true);
  };

  const commitDraft = (nextStatus?: "active" | "paused" | "scheduled") => {
    setCampaignName(draftName.trim() || campaignName);
    setChannel(draftChannel);
    setOwner(draftOwner);
    setStatus(nextStatus ?? draftStatus);
    setLifetimeBudget(draftBudget);
    setDailySpend(draftDaily);
    setSmoothing(draftSmoothing);
    setTargetCpa(draftCpa);
    setTargetRoas(draftRoas);
    setGeos(draftGeos);
    setAudienceSeg(draftAudience);
    setIngressUrl(draftUrl);
    setChangeReason(draftReason);
    setDraftDirty(false);
    setSo1(false);
    setSo2(false);
    setActivity((prev) => [
      {
        title: nextStatus === "paused" ? "Saved Campaign Draft" : "Configuration Updated",
        time: "Just now",
        actor: "Marcus Vance",
        detail: draftReason || "Updated spend caps and geo ingress routing.",
        tone: "primary",
      },
      ...prev,
    ]);
    recordAudit({
      action: nextStatus === "paused" ? "Saved campaign draft" : "Updated campaign configuration",
      entity: "campaign",
      entityId: "CMP-2025-01",
      summary: `Updated "${draftName}" (${draftChannel}, Budget $${draftBudget})`,
    });
    toast({
      title: nextStatus === "paused" ? "Saved as draft" : "Campaign updated",
      description: `Changes synced for #CMP-2025-01 (${draftGeos.join(", ")}).`,
    });
  };

  const handleTogglePause = () => {
    const next = status === "paused" ? "active" : "paused";
    setStatus(next);
    setActivity((prev) => [
      {
        title: next === "paused" ? "Campaign Paused" : "Campaign Resumed",
        time: "Just now",
        actor: "Marcus Vance",
        detail: next === "paused" ? "Ad network bidding suspended via OAuth token." : "Live pacing resumed across active geo cluster.",
        tone: next === "paused" ? "tertiary" : "primary",
      },
      ...prev,
    ]);
    recordAudit({
      action: next === "paused" ? "Paused campaign" : "Resumed campaign",
      entity: "campaign",
      entityId: "CMP-2025-01",
      summary: `${campaignName} transitioned to ${next}`,
    });
    toast({
      title: next === "paused" ? "Campaign paused" : "Campaign resumed",
      description: `#CMP-2025-01 is now ${next}.`,
    });
  };

  const handleDuplicate = () => {
    setActivity((prev) => [
      {
        title: "Campaign Cloned to Draft (#CMP-2025-09)",
        time: "Just now",
        actor: "Marcus Vance",
        detail: `Duplicated ${campaignName} with $${lifetimeBudget} cap template.`,
        tone: "neutral",
      },
      ...prev,
    ]);
    recordAudit({
      action: "Duplicated campaign template",
      entity: "campaign",
      entityId: "CMP-2025-01",
      summary: `Cloned #CMP-2025-01 into draft #CMP-2025-09`,
    });
    toast({ title: "Campaign duplicated", description: "Staged clone #CMP-2025-09 in drafts." });
  };

  const handleCopyIngressUrl = async () => {
    const full = `${ingressUrl}?utm_campaign=scalper_surge`;
    try {
      await navigator.clipboard?.writeText(full);
    } catch {
      // ignore clipboard restrictions
    }
    setCopiedUrl(true);
    window.setTimeout(() => setCopiedUrl(false), 1800);
    toast({ title: "Ingress URL copied", description: full });
  };

  const handleSwapVariant = () => {
    setVariants((prev) => {
      const updated = prev.map((v, idx) =>
        idx === 0
          ? { ...v, share: v.share === 68 ? 32 : 68, isControl: v.share !== 68 }
          : idx === 1
            ? { ...v, share: v.share === 32 ? 68 : 32, isControl: v.share !== 32 }
            : v,
      );
      return updated;
    });
    setActivity((prev) => [
      {
        title: "Primary Creative Traffic Split Swapped",
        time: "Just now",
        actor: "Growth Ops",
        detail: "Shifted primary search traffic weighting between Variant A and Variant B.",
        tone: "tertiary",
      },
      ...prev,
    ]);
    recordAudit({
      action: "Swapped creative variant weighting",
      entity: "campaign",
      entityId: "CMP-2025-01",
      summary: "Inverted A/B traffic weighting for #CMP-2025-01",
    });
    toast({ title: "Creative variant swapped", description: "Traffic weighting updated live on Search & PMax." });
  };

  const handleExportBlotter = () => {
    exportToCsv("cmp-2025-01-pacing-blotter.csv", [
      { placement: "100k prop firm challenge", impressions: 420120, clicks: 16210, ctr: "3.86%", funded: 228, avgCpa: "$68.40" },
      { placement: "crypto scalper evaluation mt5", impressions: 312400, clicks: 11402, ctr: "3.65%", funded: 164, avgCpa: "$74.20" },
      { placement: "best zero spread prop challenge", impressions: 284100, clicks: 8920, ctr: "3.14%", funded: 92, avgCpa: "$88.50" },
      { placement: "PMax / YouTube Trading Desks", impressions: 231880, clicks: 5792, ctr: "2.50%", funded: 60, avgCpa: "$94.10" },
    ]);
    recordAudit({
      action: "Exported campaign pacing blotter",
      entity: "campaign",
      entityId: "CMP-2025-01",
      summary: "Downloaded cmp-2025-01-pacing-blotter.csv",
    });
    toast({ title: "Blotter exported", description: "cmp-2025-01-pacing-blotter.csv downloaded." });
  };

  const handleAddHeadline = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHeadline.trim()) {
      toast({ title: "Headline required", description: "Provide ad copy headline before deploying test." });
      return;
    }
    const letter = String.fromCharCode(65 + variants.length);
    setVariants((prev) => [
      ...prev,
      {
        id: `var-${letter.toLowerCase()}`,
        label: `Variant ${letter} (New Test)`,
        share: 15,
        roas: "Pending",
        headline: `"${newHeadline.trim()}"`,
        body: newBody.trim() || "Trade institutional FIX 4.4 liquidity with automated same-day profit split payouts.",
        ctr: "—",
        cpa: "—",
      },
    ]);
    setNewHeadline("");
    setNewBody("");
    setHeadlineModalOpen(false);
    recordAudit({
      action: "Created creative headline test",
      entity: "campaign",
      entityId: "CMP-2025-01",
      summary: `Deployed Variant ${letter} headline test`,
    });
    toast({ title: `Variant ${letter} deployed`, description: "Added to multivariate rotation matrix." });
  };

  const handleConfirmDelete = () => {
    if (deleteCode.trim() !== "DELETE-CMP-2025-01") return;
    recordAudit({
      action: "Deleted marketing campaign",
      entity: "campaign",
      entityId: "CMP-2025-01",
      severity: "warning",
      summary: `Decommissioned ${campaignName}: ${deleteReason}`,
    });
    setSo0(false);
    toast({ title: "Campaign decommissioned", description: "#CMP-2025-01 halted and archived to WORM storage." });
    navigate("marketing-campaigns");
  };

  const handleRerunSandbox = () => {
    const ms = (0.24 + Math.random() * 0.25).toFixed(2);
    const hash = `0x${Math.random().toString(16).slice(2, 6)}...${Math.random().toString(16).slice(2, 6)}`;
    setSimLatency(`${ms}ms`);
    setSimHash(hash);
    toast({ title: "Edge trace re-simulated", description: `${simGeo} resolved in ${ms}ms (${hash}).` });
  };

  const handleCopySandboxReport = async () => {
    const report = {
      campaign: "CMP-2025-04",
      pop: simGeo,
      userAgent: simUa,
      referrer: simReferrer,
      totalLatency: simLatency,
      traceHash: simHash,
    };
    try {
      await navigator.clipboard?.writeText(JSON.stringify(report, null, 2));
    } catch {
      // ignore
    }
    toast({ title: "Diagnostic report copied", description: `Edge trace (${simLatency}) copied to clipboard.` });
  };

  const primaryVar = variants.find((v) => v.isControl) ?? variants[0];

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="px-8 pt-6 pb-4 flex flex-wrap items-center justify-between gap-4 bg-surface-container-low/60">
          <div className="flex items-center gap-2 text-xs font-label">
            <button type="button" onClick={() => navigate("marketing")} className="text-muted-foreground hover:text-on-surface font-medium cursor-pointer">
              Marketing &amp; Growth
            </button>
            <span className="text-muted-foreground/60">›</span>
            <button
              type="button"
              onClick={() => navigate("marketing-campaigns")}
              className="text-muted-foreground hover:text-on-surface transition-colors font-medium cursor-pointer"
            >
              Campaigns
            </button>
            <span className="text-muted-foreground/60">›</span>
            <span className="text-on-surface font-bold tracking-tight">{campaignName}</span>
            <span className="ms-2 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-surface-container-high text-on-surface-variant">
              #CMP-2025-01
            </span>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-mono">
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/10 text-primary font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-ping"></span>
              <span>ENGINE SYNC: LIVE (UTC) 12s ago</span>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container text-on-surface-variant">
              <PortalIcon name="verified" className="text-[13px] text-tertiary" />
              <span>SEC RULE 17A-4 AUDIT READY</span>
            </div>
          </div>
        </div>

        <div className="px-8 py-6 bg-surface-container-low flex flex-col gap-6 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-2xl bg-primary/15 text-primary flex items-center justify-center shadow-inner">
                <PortalIcon name="campaign" className="text-[32px]" />
              </div>
              <div className="flex flex-col gap-1">
                <div className="flex items-center flex-wrap gap-3">
                  <h1 className="font-headline text-2xl lg:text-3xl font-bold tracking-tight text-on-surface">{campaignName}</h1>
                  <div
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-label font-bold tracking-wide ${
                      status === "active"
                        ? "bg-primary/15 text-primary"
                        : status === "paused"
                          ? "bg-tertiary-fixed text-on-tertiary-fixed"
                          : "bg-surface-container-high text-muted-foreground"
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${status === "active" ? "bg-primary" : "bg-tertiary"}`}></span>
                    {status === "active" ? "Active Pacing" : status === "paused" ? "Paused" : "Scheduled"}
                  </div>
                  <span className="text-xs font-mono font-semibold text-tertiary bg-secondary-container/80 px-2.5 py-0.5 rounded-md">
                    {channel}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs text-muted-foreground font-label mt-0.5 flex-wrap">
                  <span className="font-mono">Deployment: 2025-05-01 00:00 UTC → 2025-05-31 23:59 UTC</span>
                  <span className="text-muted-foreground/60">•</span>
                  <span>Target Desk: FX / High-Frequency Scalpers</span>
                  <span className="text-muted-foreground/60">•</span>
                  <span className="text-primary font-semibold">MT5 &amp; DXTrade Ingress</span>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-label font-bold text-on-surface bg-surface hover:bg-surface-container-high rounded-xl shadow-sm transition-all duration-150 cursor-pointer"
                type="button"
                onClick={openEditDrawer}
              >
                <PortalIcon name="edit" className="text-[16px] text-muted-foreground" />
                <span>Edit Campaign</span>
              </button>
              <button
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-label font-bold text-on-surface bg-surface hover:bg-surface-container-high rounded-xl shadow-sm transition-all duration-150 cursor-pointer"
                type="button"
                onClick={handleTogglePause}
              >
                <PortalIcon name={status === "paused" ? "play_circle" : "pause_circle"} className="text-[16px] text-tertiary" />
                <span>{status === "paused" ? "Resume" : "Pause"}</span>
              </button>
              <button
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-label font-bold text-on-surface bg-surface hover:bg-surface-container-high rounded-xl shadow-sm transition-all duration-150 cursor-pointer"
                type="button"
                onClick={handleDuplicate}
              >
                <PortalIcon name="content_copy" className="text-[16px] text-muted-foreground" />
                <span>Duplicate</span>
              </button>
              <button
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-label font-bold text-error bg-error-container/40 hover:bg-error-container text-destructive-foreground-container rounded-xl shadow-sm transition-all duration-150 cursor-pointer"
                type="button"
                onClick={() => setSo0(true)}
              >
                <PortalIcon name="delete" className="text-[16px]" />
                <span>Delete</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1 pt-2 flex-wrap">
            {(
              [
                { id: "overview", label: "Overview" },
                { id: "performance", label: "Performance Engine" },
                { id: "creative", label: "Creative Assets & Splits" },
                { id: "attribution", label: "Attribution & Multi-Touch" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                id={`tab-btn-${tab.id}`}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2 text-xs font-label font-bold rounded-lg transition-all cursor-pointer ${
                  activeTab === tab.id ? "bg-primary text-primary-foreground shadow-sm" : "text-on-surface-variant hover:bg-surface-container-high"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="px-8 py-6">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
            <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-label uppercase font-bold tracking-wider text-muted-foreground">Budget</span>
                <span className="text-[10px] font-label font-bold px-1.5 py-0.5 rounded bg-surface-container text-on-surface-variant">72% Cap</span>
              </div>
              <div className="mt-2">
                <span className="font-headline text-xl font-bold text-on-surface">${lifetimeBudget}</span>
                <div className="w-full bg-surface-container h-1.5 rounded-full mt-2 overflow-hidden">
                  <div className="bg-primary h-full rounded-full" style={{ width: "72.2%" }}></div>
                </div>
              </div>
              <span className="text-[11px] text-muted-foreground mt-1 font-mono">Lifetime allocated</span>
            </div>
            <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-label uppercase font-bold tracking-wider text-muted-foreground">Spend (30d)</span>
                <span className="text-[10px] font-label font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary">+12.4%</span>
              </div>
              <div className="mt-2">
                <span className="font-headline text-xl font-bold text-on-surface">$42,180.00</span>
              </div>
              <span className="text-[11px] text-muted-foreground mt-1 font-mono">Daily cap: ${dailySpend}</span>
            </div>
            <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-label uppercase font-bold tracking-wider text-muted-foreground">Impressions</span>
                <span className="text-[10px] font-label font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary">+8.2%</span>
              </div>
              <div className="mt-2">
                <span className="font-headline text-xl font-bold text-on-surface">1,248,500</span>
              </div>
              <span className="text-[11px] text-muted-foreground mt-1 font-mono">99.1% geo-matched</span>
            </div>
            <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-label uppercase font-bold tracking-wider text-muted-foreground">Clicks</span>
                <span className="text-[10px] font-label font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary">+14.1% MoM</span>
              </div>
              <div className="mt-2">
                <span className="font-headline text-xl font-bold text-on-surface">42,324</span>
              </div>
              <span className="text-[11px] text-muted-foreground mt-1 font-mono">Cost/Click $0.99</span>
            </div>
            <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-label uppercase font-bold tracking-wider text-muted-foreground">Conversions</span>
                <span className="text-[10px] font-label font-bold px-1.5 py-0.5 rounded bg-primary/15 text-primary">24.2% Pass</span>
              </div>
              <div className="mt-2">
                <span className="font-headline text-xl font-bold text-primary">544 Funded</span>
              </div>
              <span className="text-[11px] text-muted-foreground mt-1 font-mono">Phase-1 Scalper Accs</span>
            </div>
            <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-label uppercase font-bold tracking-wider text-muted-foreground">Gross Revenue</span>
                <span className="text-[10px] font-label font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary">+$38.4k surplus</span>
              </div>
              <div className="mt-2">
                <span className="font-headline text-xl font-bold text-on-surface">$184,200.00</span>
              </div>
              <span className="text-[11px] text-muted-foreground mt-1 font-mono">Target: $145,800.00</span>
            </div>
            <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-label uppercase font-bold tracking-wider text-muted-foreground">Net ROI</span>
                <span className="text-[10px] font-label font-bold px-1.5 py-0.5 rounded bg-primary/15 text-primary">High Yield</span>
              </div>
              <div className="mt-2">
                <span className="font-headline text-xl font-bold text-primary">+336.7%</span>
              </div>
              <span className="text-[11px] text-muted-foreground mt-1 font-mono">3.37x capital return</span>
            </div>
            <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-label uppercase font-bold tracking-wider text-muted-foreground">CPA (Acquisition)</span>
                <span className="text-[10px] font-label font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary font-mono">-$22.46 optimal</span>
              </div>
              <div className="mt-2">
                <span className="font-headline text-xl font-bold text-on-surface">$77.54</span>
              </div>
              <span className="text-[11px] text-muted-foreground mt-1 font-mono">Hard Ceiling: ${targetCpa}</span>
            </div>
            <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-label uppercase font-bold tracking-wider text-muted-foreground">Click-Through</span>
                <span className="text-[10px] font-label font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary">+61.4% beat</span>
              </div>
              <div className="mt-2">
                <span className="font-headline text-xl font-bold text-on-surface">3.39%</span>
              </div>
              <span className="text-[11px] text-muted-foreground mt-1 font-mono">Sector Mean: 2.10%</span>
            </div>
            <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col justify-between bg-gradient-to-br from-surface-container-lowest to-surface-container-low">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-label uppercase font-bold tracking-wider text-muted-foreground">Target ROAS</span>
                <span className="text-[10px] font-label font-bold px-1.5 py-0.5 rounded bg-tertiary-container/30 text-on-tertiary-container">
                  Outstanding
                </span>
              </div>
              <div className="mt-2">
                <span className="font-headline text-xl font-bold text-tertiary">4.37x</span>
              </div>
              <span className="text-[11px] text-muted-foreground mt-1 font-mono">Mandate Floor: ≥ {targetRoas}</span>
            </div>
          </div>
        </div>

        <div className="px-8 pb-12 flex flex-col gap-8">
          {activeTab === "overview" && (
            <div className="flex flex-col gap-6" id="tab-content-overview">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-sm flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between pb-4 border-b border-surface-container">
                      <div className="flex items-center gap-2.5">
                        <PortalIcon name="tune" className="text-[20px] text-primary" />
                        <h2 className="font-headline text-lg font-bold text-on-surface">Campaign Facts &amp; Specifications</h2>
                      </div>
                      <span className="text-[11px] font-mono text-muted-foreground">REG-ID: GCP-MKT-8902</span>
                    </div>
                    <dl className="divide-y divide-surface-container text-xs font-body mt-2">
                      <div className="py-3 grid grid-cols-3 gap-2 items-center">
                        <dt className="text-muted-foreground font-medium">Campaign Name</dt>
                        <dd className="col-span-2 text-on-surface font-semibold">{campaignName}</dd>
                      </div>
                      <div className="py-3 grid grid-cols-3 gap-2 items-center">
                        <dt className="text-muted-foreground font-medium">Ingress Channel</dt>
                        <dd className="col-span-2 text-on-surface font-semibold flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-primary"></span>
                          {channel}
                        </dd>
                      </div>
                      <div className="py-3 grid grid-cols-3 gap-2 items-center">
                        <dt className="text-muted-foreground font-medium">Campaign Owner</dt>
                        <dd className="col-span-2 text-on-surface font-semibold flex items-center gap-2">
                          <div className="w-5 h-5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-bold flex items-center justify-center">
                            MV
                          </div>
                          {owner}
                        </dd>
                      </div>
                      <div className="py-3 grid grid-cols-3 gap-2 items-center">
                        <dt className="text-muted-foreground font-medium">Lifecycle Status</dt>
                        <dd className="col-span-2">
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-primary/10 text-primary">
                            {status === "active"
                              ? `Active (${smoothing ? "Auto-pacing enabled" : "Fixed pacing"})`
                              : status === "paused"
                                ? "Paused by Desk Ops"
                                : "Scheduled"}
                          </span>
                        </dd>
                      </div>
                      <div className="py-3 grid grid-cols-3 gap-2 items-center">
                        <dt className="text-muted-foreground font-medium">Deployment Window</dt>
                        <dd className="col-span-2 font-mono text-on-surface">2025-05-01 00:00 UTC → 2025-05-31 23:59 UTC</dd>
                      </div>
                      <div className="py-3 grid grid-cols-3 gap-2 items-center">
                        <dt className="text-muted-foreground font-medium">Allocation Model</dt>
                        <dd className="col-span-2 text-on-surface">
                          Total Lifetime Budget (${lifetimeBudget}) {smoothing ? "with Dynamic Daily Smoothing" : ""}
                        </dd>
                      </div>
                      <div className="py-3 grid grid-cols-3 gap-2 items-start">
                        <dt className="text-muted-foreground font-medium pt-1">Target Audience</dt>
                        <dd className="col-span-2 text-on-surface leading-relaxed">
                          {audienceSeg} in <strong className="font-bold text-on-surface">{geos.join(", ") || "Global"}</strong>.
                        </dd>
                      </div>
                      <div className="py-3 grid grid-cols-3 gap-2 items-center">
                        <dt className="text-muted-foreground font-medium">Ingress Route</dt>
                        <dd className="col-span-2 flex items-center justify-between bg-surface-container-low px-3 py-1.5 rounded-lg font-mono text-[11px] text-primary truncate">
                          <span className="truncate">{`${ingressUrl}?utm_campaign=scalper_surge`}</span>
                          <button
                            onClick={handleCopyIngressUrl}
                            className="ms-2 text-muted-foreground hover:text-on-surface cursor-pointer shrink-0"
                            title="Copy URL"
                            type="button"
                          >
                            <PortalIcon name={copiedUrl ? "check" : "content_copy"} className="text-[14px]" />
                          </button>
                        </dd>
                      </div>
                    </dl>
                  </div>
                  <div className="pt-4 mt-2 border-t border-surface-container flex items-center justify-between text-[11px] text-muted-foreground font-mono">
                    <span>Created: 2025-04-28 14:22:01 UTC</span>
                    <span>Sync: 2025-05-18 09:14:32 UTC</span>
                  </div>
                </div>

                <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-sm flex flex-col">
                  <div className="flex items-center justify-between pb-4 border-b border-surface-container mb-4">
                    <div className="flex items-center gap-2.5">
                      <PortalIcon name="history" className="text-[20px] text-tertiary" />
                      <h2 className="font-headline text-lg font-bold text-on-surface">Activity &amp; Audit Timeline</h2>
                    </div>
                    <span className="text-[11px] font-label font-bold text-muted-foreground uppercase tracking-wider">{activity.length} Ledger Events</span>
                  </div>
                  <div className="relative ps-6 space-y-5 before:absolute before:start-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-surface-container">
                    {activity.map((item, idx) => (
                      <div key={`${item.title}-${idx}`} className="relative group">
                        <span
                          className={`absolute -left-6 top-1 w-3.5 h-3.5 rounded-full ring-4 ring-surface-container-lowest ${
                            item.tone === "primary" ? "bg-primary" : item.tone === "tertiary" ? "bg-tertiary" : "bg-surface-dim"
                          }`}
                        ></span>
                        <div className="flex flex-col">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-on-surface">{item.title}</span>
                            <span className="text-[11px] font-mono text-muted-foreground">{item.time}</span>
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                            <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-surface-container text-on-surface-variant">
                              {item.actor}
                            </span>
                            <span className="text-xs text-muted-foreground">{item.detail}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-sm flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between pb-3 border-b border-surface-container mb-4">
                      <div className="flex items-center gap-2.5">
                        <PortalIcon name="view_quilt" className="text-[20px] text-primary" />
                        <div>
                          <h3 className="font-headline text-base font-bold text-on-surface">Active Creative Asset</h3>
                          <span className="text-[11px] text-muted-foreground">
                            {primaryVar.label} (Receiving {primaryVar.share}% traffic share)
                          </span>
                        </div>
                      </div>
                      <button
                        onClick={handleSwapVariant}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-label font-bold text-primary bg-primary/10 hover:bg-primary/20 rounded-lg transition-colors cursor-pointer"
                        type="button"
                      >
                        <PortalIcon name="swap_horiz" className="text-[15px]" />
                        <span>Swap Variant</span>
                      </button>
                    </div>
                    <div className="bg-surface-container-low p-4 rounded-xl space-y-3">
                      <div className="flex items-center justify-between text-[11px] font-mono text-muted-foreground">
                        <span>Google Search Ad Preview</span>
                        <span className="text-primary font-semibold">Ad Strength: Excellent</span>
                      </div>
                      <div>
                        <span className="text-xs font-bold text-primary block">{primaryVar.headline.replaceAll('"', "")}</span>
                        <span className="text-[11px] text-on-surface-variant block mt-1 leading-relaxed">{primaryVar.body}</span>
                      </div>
                      <div className="pt-2 border-t border-surface-container flex items-center justify-between text-[11px]">
                        <span className="text-muted-foreground font-mono truncate">terradesk.com/challenges/100k-scalper</span>
                        <div className="flex items-center gap-1 text-primary font-bold">
                          <span>ROAS {primaryVar.roas}</span>
                        </div>
                      </div>
                    </div>
                    <div className="mt-4 pt-3 border-t border-surface-container">
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-semibold text-on-surface">Variant Split Weighting</span>
                        <span className="font-mono text-muted-foreground">
                          A: {variants[0].share}% / B: {variants[1].share}%
                        </span>
                      </div>
                      <div className="h-2 w-full bg-surface-container rounded-full overflow-hidden flex">
                        <div className="bg-primary h-full transition-all" style={{ width: `${variants[0].share}%` }}></div>
                        <div className="bg-tertiary-container h-full transition-all" style={{ width: `${variants[1].share}%` }}></div>
                      </div>
                    </div>
                  </div>
                  <div className="mt-4 pt-3 flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Visual Assets: 4 Responsive Banners</span>
                    <button
                      type="button"
                      onClick={() => navigate("asset-library")}
                      className="text-primary font-semibold hover:underline cursor-pointer"
                    >
                      View All Assets →
                    </button>
                  </div>
                </div>

                <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-sm flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between pb-3 border-b border-surface-container mb-4">
                      <div className="flex items-center gap-2.5">
                        <PortalIcon name="hub" className="text-[20px] text-tertiary" />
                        <div>
                          <h3 className="font-headline text-base font-bold text-on-surface">Attribution &amp; Multi-Touch</h3>
                          <span className="text-[11px] text-muted-foreground">Markov Multi-Touch v2.4 (Algorithmic Ingress Pacing)</span>
                        </div>
                      </div>
                      <span className="text-[11px] font-mono font-bold text-primary bg-primary/10 px-2 py-0.5 rounded">WORM Sealed</span>
                    </div>
                    <div className="space-y-2">
                      <span className="text-[11px] font-label font-bold uppercase tracking-wider text-muted-foreground">Active Ingress Telemetry (UTM Matrix)</span>
                      <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                        <div className="bg-surface-container-low p-2 rounded-lg flex items-center justify-between">
                          <span className="text-muted-foreground">utm_source:</span>
                          <span className="text-on-surface font-semibold">google</span>
                        </div>
                        <div className="bg-surface-container-low p-2 rounded-lg flex items-center justify-between">
                          <span className="text-muted-foreground">utm_medium:</span>
                          <span className="text-on-surface font-semibold">cpc</span>
                        </div>
                        <div className="bg-surface-container-low p-2 rounded-lg flex items-center justify-between">
                          <span className="text-muted-foreground">utm_campaign:</span>
                          <span className="text-on-surface font-semibold">scalper_surge</span>
                        </div>
                        <div className="bg-surface-container-low p-2 rounded-lg flex items-center justify-between">
                          <span className="text-muted-foreground">utm_term:</span>
                          <span className="text-on-surface font-semibold truncate max-w-[120px]">prop+trading</span>
                        </div>
                      </div>
                    </div>
                    <div className="mt-4 p-3 rounded-xl bg-surface-container flex flex-col gap-1.5 text-xs">
                      <div className="flex items-center justify-between font-semibold text-on-surface">
                        <span>Verification Window: 30-Day Click / 24h View</span>
                        <span className="text-primary font-mono text-[11px]">99.8% Conf.</span>
                      </div>
                      <p className="text-on-surface-variant text-[11px] leading-relaxed">
                        ClickHouse NY4 ledger tracks cross-device evaluation purchases. All trader IDs are tied to KYC stage zero token and validated
                        against MT5 bridge records.
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 pt-3 flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Attribution Hash: 9f72b..c81e</span>
                    <button
                      type="button"
                      onClick={() => navigate("cookie-attribution")}
                      className="text-primary font-semibold hover:underline cursor-pointer"
                    >
                      Deep-Dive Attribution Graph →
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "performance" && (
            <div className="flex flex-col gap-6" id="tab-content-performance">
              <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-sm">
                <div className="flex items-center justify-between mb-6">
                  <div>
                    <h2 className="font-headline text-lg font-bold text-on-surface">Daily Conversion &amp; Pacing Velocity</h2>
                    <p className="text-xs text-muted-foreground mt-0.5">30-day continuous run tracking vs. daily spend allocation envelope</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-mono text-primary font-semibold">Target ROAS 4.37x Sustained</span>
                    <button
                      type="button"
                      onClick={handleExportBlotter}
                      className="px-3 py-1.5 text-xs font-label font-bold text-on-surface bg-surface hover:bg-surface-container-high rounded-lg transition-colors cursor-pointer"
                    >
                      Export Blotter
                    </button>
                  </div>
                </div>
                <div className="w-full bg-surface-container-low p-4 rounded-xl">
                  <div className="flex items-center justify-between text-xs font-mono text-muted-foreground mb-3">
                    <span>May 01, 2025</span>
                    <span>MID-MONTH SPRINT (MAY 15)</span>
                    <span>May 31, 2025</span>
                  </div>
                  <svg className="w-full h-44 text-primary" fill="none" preserveAspectRatio="none" viewBox="0 0 800 160">
                    <defs>
                      <linearGradient id="chartGrad" x1="0%" x2="0%" y1="0%" y2="100%">
                        <stop offset="0%" stopColor="#4a7c59" stopOpacity={0.3}></stop>
                        <stop offset="100%" stopColor="#4a7c59" stopOpacity={0.0}></stop>
                      </linearGradient>
                    </defs>
                    <line stroke="#dbd7cf" strokeDasharray="4 4" strokeWidth={1} x1={0} x2={800} y1={40} y2={40}></line>
                    <line stroke="#dbd7cf" strokeDasharray="4 4" strokeWidth={1} x1={0} x2={800} y1={80} y2={80}></line>
                    <line stroke="#dbd7cf" strokeDasharray="4 4" strokeWidth={1} x1={0} x2={800} y1={120} y2={120}></line>
                    <path d="M 0 140 Q 120 110, 200 95 T 400 65 T 600 45 T 800 20 L 800 160 L 0 160 Z" fill="url(#chartGrad)"></path>
                    <path d="M 0 140 Q 120 110, 200 95 T 400 65 T 600 45 T 800 20" stroke="currentColor" strokeLinecap="round" strokeWidth={2.5}></path>
                    <path d="M 0 100 L 800 50" stroke="#705c30" strokeDasharray="6 6" strokeWidth={1.5}></path>
                    <circle cx={200} cy={95} fill="#4a7c59" r={4}></circle>
                    <circle cx={400} cy={65} fill="#4a7c59" r={4}></circle>
                    <circle cx={600} cy={45} fill="#705c30" r={5}></circle>
                    <circle cx={800} cy={20} fill="#4a7c59" r={5}></circle>
                  </svg>
                  <div className="flex items-center justify-between text-xs mt-3 pt-2 border-t border-surface-container">
                    <div className="flex items-center gap-4">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-primary"></span> Live Funded Accounts (Actual)
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-tertiary"></span> Target Projection Baseline
                      </span>
                    </div>
                    <span className="font-mono text-primary font-bold">Velocity: +18.4 funded accounts / 24h</span>
                  </div>
                </div>
                <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl bg-surface-container-low">
                    <span className="text-xs font-semibold text-muted-foreground">Search Impr. Share</span>
                    <p className="font-headline text-2xl font-bold text-on-surface mt-1">74.2%</p>
                    <span className="text-[11px] text-primary font-mono font-semibold">+4.1% rank gain vs competitors</span>
                  </div>
                  <div className="p-4 rounded-xl bg-surface-container-low">
                    <span className="text-xs font-semibold text-muted-foreground">PMax Placement Yield</span>
                    <p className="font-headline text-2xl font-bold text-on-surface mt-1">91.6%</p>
                    <span className="text-[11px] text-muted-foreground font-mono">YouTube &amp; Discover networks</span>
                  </div>
                  <div className="p-4 rounded-xl bg-surface-container-low">
                    <span className="text-xs font-semibold text-muted-foreground">Funded Evaluation Velocity</span>
                    <p className="font-headline text-2xl font-bold text-primary mt-1">17.5 / day</p>
                    <span className="text-[11px] text-tertiary font-mono font-semibold">Exceeding sprint target (+28%)</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "creative" && (
            <div className="flex flex-col gap-6" id="tab-content-creative">
              <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-sm">
                <div className="flex items-center justify-between mb-6">
                  <div>
                    <h2 className="font-headline text-lg font-bold text-on-surface">Creative Variants &amp; Messaging Matrix</h2>
                    <p className="text-xs text-muted-foreground mt-0.5">Automated A/B multivariate testing deployed across Tier-1 geo clusters</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHeadlineModalOpen(true)}
                    className="px-3.5 py-1.5 text-xs font-label font-bold text-primary-foreground bg-primary hover:bg-primary/90 rounded-xl transition-all cursor-pointer"
                  >
                    + Add New Headline Test
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {variants.map((v) => (
                    <div key={v.id} className="p-5 rounded-xl bg-surface-container-low flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                              v.isControl ? "bg-primary text-primary-foreground" : "bg-tertiary-container text-on-tertiary-container"
                            }`}
                          >
                            {v.label} · {v.share}%
                          </span>
                          <span className={`text-xs font-mono font-bold ${v.isControl ? "text-primary" : "text-tertiary"}`}>ROAS {v.roas}</span>
                        </div>
                        <h4 className="font-headline text-sm font-bold text-on-surface">{v.headline}</h4>
                        <p className="text-xs text-on-surface-variant mt-2 leading-relaxed">{v.body}</p>
                      </div>
                      <div className="mt-4 pt-3 border-t border-surface-container flex items-center justify-between text-xs font-mono">
                        <span className="text-muted-foreground">CTR: {v.ctr}</span>
                        <span className={v.isControl ? "text-primary font-bold" : "text-muted-foreground"}>CPA: {v.cpa}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === "attribution" && (
            <div className="flex flex-col gap-6" id="tab-content-attribution">
              <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="font-headline text-lg font-bold text-on-surface">Ingress Touchpoint Breakdown</h2>
                    <p className="text-xs text-muted-foreground mt-0.5">ClickHouse NY4 verified ledger attribution with MT5 conversion timestamp hashes</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSo3(true)}
                      className="text-xs font-semibold text-primary bg-primary/10 hover:bg-primary/20 px-3 py-1 rounded-lg cursor-pointer"
                    >
                      Edge Sandbox
                    </button>
                    <span className="text-xs font-mono text-on-surface-variant bg-surface-container px-3 py-1 rounded-lg">
                      Cluster: NY4-MKT-PARTITION-04
                    </span>
                  </div>
                </div>
                <div className="overflow-x-auto mt-4">
                  <table className="w-full text-start text-xs font-body">
                    <thead>
                      <tr className="border-b border-surface-container text-muted-foreground font-label uppercase tracking-wider text-[11px]">
                        <th className="pb-3 font-bold">Keyword / Placement Token</th>
                        <th className="pb-3 font-bold">Impressions</th>
                        <th className="pb-3 font-bold">Clicks</th>
                        <th className="pb-3 font-bold">CTR</th>
                        <th className="pb-3 font-bold">Funded</th>
                        <th className="pb-3 font-bold text-end">Avg CPA</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-container">
                      <tr>
                        <td className="py-3 font-mono font-semibold text-on-surface">"100k prop firm challenge"</td>
                        <td className="py-3 font-mono text-muted-foreground">420,120</td>
                        <td className="py-3 font-mono text-muted-foreground">16,210</td>
                        <td className="py-3 font-mono text-on-surface">3.86%</td>
                        <td className="py-3 font-mono font-bold text-primary">228</td>
                        <td className="py-3 font-mono text-end font-bold text-on-surface">$68.40</td>
                      </tr>
                      <tr>
                        <td className="py-3 font-mono font-semibold text-on-surface">"crypto scalper evaluation mt5"</td>
                        <td className="py-3 font-mono text-muted-foreground">312,400</td>
                        <td className="py-3 font-mono text-muted-foreground">11,402</td>
                        <td className="py-3 font-mono text-on-surface">3.65%</td>
                        <td className="py-3 font-mono font-bold text-primary">164</td>
                        <td className="py-3 font-mono text-end font-bold text-on-surface">$74.20</td>
                      </tr>
                      <tr>
                        <td className="py-3 font-mono font-semibold text-on-surface">"best zero spread prop challenge"</td>
                        <td className="py-3 font-mono text-muted-foreground">284,100</td>
                        <td className="py-3 font-mono text-muted-foreground">8,920</td>
                        <td className="py-3 font-mono text-on-surface">3.14%</td>
                        <td className="py-3 font-mono font-bold text-primary">92</td>
                        <td className="py-3 font-mono text-end font-bold text-on-surface">$88.50</td>
                      </tr>
                      <tr>
                        <td className="py-3 font-mono font-semibold text-on-surface">PMax / YouTube Trading Desks</td>
                        <td className="py-3 font-mono text-muted-foreground">231,880</td>
                        <td className="py-3 font-mono text-muted-foreground">5,792</td>
                        <td className="py-3 font-mono text-on-surface">2.50%</td>
                        <td className="py-3 font-mono font-bold text-primary">60</td>
                        <td className="py-3 font-mono text-end font-bold text-on-surface">$94.10</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          <div className="px-6 py-4 rounded-xl bg-surface-container-high/60 flex items-center justify-between text-xs text-muted-foreground font-label">
            <div className="flex items-center gap-2">
              <PortalIcon name="policy" className="text-[18px] text-primary" />
              <span>
                Institutional Marketing Blotter: All conversions cross-verified with MT5 &amp; DXTrade ledger sync. Attribution hashes stored in
                ClickHouse NY4-MKT partition.
              </span>
            </div>
            <span className="font-mono text-[11px] font-semibold">WORM VERIFIED</span>
          </div>
        </div>
      </div>

      {headlineModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/50 backdrop-blur-sm">
          <form onSubmit={handleAddHeadline} className="w-full max-w-md bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-headline font-bold text-lg text-on-surface">Deploy New Headline Test</h3>
              <button type="button" onClick={() => setHeadlineModalOpen(false)} className="text-muted-foreground hover:text-on-surface cursor-pointer">
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-on-surface block mb-1">Ad Headline Copy *</label>
                <input
                  type="text"
                  value={newHeadline}
                  onChange={(e) => setNewHeadline(e.target.value)}
                  placeholder="e.g. Zero Commission 100k Scalper Account — Same-Day Payouts"
                  className="w-full h-10 px-3 rounded-xl bg-surface-container-low text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              <div>
                <label className="font-bold text-on-surface block mb-1">Description Body</label>
                <textarea
                  rows={2}
                  value={newBody}
                  onChange={(e) => setNewBody(e.target.value)}
                  placeholder="Optional primary text..."
                  className="w-full p-3 rounded-xl bg-surface-container-low text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setHeadlineModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:bg-surface-container cursor-pointer"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold cursor-pointer">
                Deploy Variant
              </button>
            </div>
          </form>
        </div>
      )}

      {so0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/60 backdrop-blur-sm" id="alert-scrim">
          <div
            aria-describedby="dialog-desc"
            aria-labelledby="dialog-title"
            aria-modal="true"
            className="relative w-full max-w-[550px] bg-surface-container-lowest rounded-2xl shadow-[0_20px_60px_rgba(46,50,48,0.28)] p-7 space-y-5"
            role="alertdialog"
          >
            <div className="flex items-start gap-4">
              <div className="flex-shrink-0 w-12 h-12 rounded-xl bg-error-container text-error flex items-center justify-center shadow-sm">
                <PortalIcon name="delete_sweep" className="text-[26px]" />
              </div>
              <div className="flex flex-col space-y-1 min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-label font-extrabold uppercase tracking-widest text-error bg-error-container/60 px-2 py-0.5 rounded-full">
                    Destructive Lifecycle Action
                  </span>
                  <span className="text-[11px] font-mono text-muted-foreground">Rev-Lock #9921</span>
                </div>
                <h2 className="text-xl font-headline font-bold text-on-surface leading-tight" id="dialog-title">
                  Delete Campaign &amp; Disconnect Ingress?
                </h2>
              </div>
              <button
                aria-label="Close dialog"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-outline hover:text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
                id="btn-close-x"
                type="button"
                onClick={() => setSo0(false)}
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>
            <p className="text-xs text-on-surface-variant font-body leading-relaxed" id="dialog-desc">
              You are about to permanently delete and decommission campaign <strong className="text-on-surface font-semibold">{campaignName}</strong> (
              <code className="bg-surface-container-high px-1.5 py-0.5 rounded text-[11px] font-mono font-bold text-on-surface">#CMP-2025-01</code>). This
              action will immediately deactivate active Google Ads ad groups and halt real-time traffic routing.
            </p>
            <div className="bg-surface-container-low rounded-xl p-4 text-[12px] space-y-2.5 text-on-surface-variant">
              <div className="text-[10px] font-label font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 mb-1">
                <PortalIcon name="crisis_alert" className="text-[14px] text-tertiary" />
                Ledger &amp; Operational Impact Matrix
              </div>
              <div className="flex items-start gap-2 leading-snug">
                <span className="text-muted-foreground font-bold">•</span>
                <span>
                  <strong className="text-on-surface">Active Spend:</strong>{" "}
                  <span className="font-mono font-semibold text-on-surface">$42,180.00</span> spent of ${lifetimeBudget} allocation (Remaining{" "}
                  <span className="font-mono font-bold text-primary">$16,220.00</span> refunded to Treasury ledger #MKT-POOL).
                </span>
              </div>
              <div className="flex items-start gap-2 leading-snug">
                <span className="text-muted-foreground font-bold">•</span>
                <span>
                  <strong className="text-on-surface">Attributed Traders:</strong> <strong className="text-on-surface">544 Funded Scalper Accounts</strong>{" "}
                  will remain intact in ClickHouse, while future UTM ingress routes to fallback.
                </span>
              </div>
            </div>
            <div className="space-y-3 pt-1">
              <div className="space-y-1.5">
                <label className="block text-xs font-label text-on-surface" htmlFor="confirmation-code">
                  Type <strong className="font-mono font-bold text-error select-all bg-error-container/50 px-1 py-0.5 rounded">DELETE-CMP-2025-01</strong>{" "}
                  to confirm decommissioning:
                </label>
                <div className="relative">
                  <input
                    autoComplete="off"
                    value={deleteCode}
                    onChange={(e) => setDeleteCode(e.target.value)}
                    className="w-full h-10 px-3.5 text-xs font-mono font-semibold tracking-wider rounded-xl bg-surface-container-high/70 text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-error transition-all"
                    id="confirmation-code"
                    placeholder="DELETE-CMP-2025-01"
                    spellCheck={false}
                    type="text"
                  />
                  {deleteCode.trim() === "DELETE-CMP-2025-01" && (
                    <PortalIcon name="verified" className="absolute end-3 top-1/2 -translate-y-1/2 text-primary text-[18px]" />
                  )}
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-label font-semibold text-on-surface" htmlFor="deletion-reason">
                  Reason for Deletion <span className="text-muted-foreground font-normal font-mono text-[11px]">(Required for compliance audit trail)</span>:
                </label>
                <textarea
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  className="w-full p-3 text-xs font-body rounded-xl bg-surface-container-high/70 text-on-surface focus:outline-none focus:ring-2 focus:ring-primary transition-all resize-none leading-relaxed"
                  id="deletion-reason"
                  rows={2}
                />
              </div>
            </div>
            <div className="flex items-center justify-between pt-3 gap-3">
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <PortalIcon name="lock" className="text-[15px] text-tertiary" />
                <span className="font-mono">Signer: Vance_M (L3)</span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  className="px-4 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container text-xs font-label font-bold text-on-surface-variant transition-colors cursor-pointer"
                  id="btn-cancel"
                  type="button"
                  onClick={() => setSo0(false)}
                >
                  Cancel
                </button>
                <button
                  disabled={deleteCode.trim() !== "DELETE-CMP-2025-01" || !deleteReason.trim()}
                  className={`px-5 py-2.5 rounded-xl text-xs font-label font-bold shadow-sm flex items-center gap-2 transition-all ${
                    deleteCode.trim() === "DELETE-CMP-2025-01" && deleteReason.trim()
                      ? "bg-error text-destructive-foreground hover:opacity-90 cursor-pointer"
                      : "bg-error/40 text-destructive-foreground cursor-not-allowed"
                  }`}
                  id="btn-destructive-delete"
                  type="button"
                  onClick={handleConfirmDelete}
                >
                  <PortalIcon name="delete_forever" className="text-[18px]" />
                  <span>Confirm &amp; Delete Campaign</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {so1 && (
        <aside
          aria-label="Edit Campaign Drawer"
          className="fixed top-16 end-0 bottom-0 w-full sm:w-[680px] lg:w-[730px] bg-background shadow-2xl z-50 flex flex-col border-s border-border/40 animate-in slide-in-from-right duration-300 ease-out"
        >
          <div className="px-7 py-5 bg-surface-container-lowest/80 backdrop-blur-md flex items-start justify-between border-b border-border/30 flex-shrink-0">
            <div className="flex flex-col pe-4">
              <div className="flex items-center gap-2 mb-1">
                <span className="inline-block w-2 h-2 rounded-full bg-primary"></span>
                <span className="text-[10px] font-label font-bold uppercase tracking-widest text-primary">Campaign Lifecycle &amp; Budget Control</span>
                <span className="text-[10px] font-mono text-muted-foreground px-2 py-0.5 rounded bg-surface-container">#CMP-2025-01</span>
              </div>
              <h2 className="text-xl md:text-2xl font-headline font-bold text-on-surface leading-tight">Edit Campaign Configuration</h2>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                Modify active spend caps, target ingress parameters, and ad-network pacing rules for #CMP-2025-01.
              </p>
            </div>
            <button
              className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface flex items-center justify-center transition-colors group flex-shrink-0 cursor-pointer"
              id="close-drawer"
              title="Close Panel"
              type="button"
              onClick={() => (draftDirty ? setSo2(true) : setSo1(false))}
            >
              <PortalIcon name="close" className="text-[18px] text-muted-foreground group-hover:text-on-surface" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-7 py-6 flex flex-col gap-6" id="drawer-content">
            <section className="bg-surface-container-lowest p-5 rounded-2xl shadow-sm flex flex-col gap-4">
              <div className="flex items-center justify-between pb-3 border-b border-surface-container">
                <div className="flex items-center gap-2">
                  <PortalIcon name="tune" className="text-primary text-[19px]" />
                  <h3 className="text-sm font-headline font-bold text-on-surface">1. General Specifications</h3>
                </div>
                <span className="text-[10px] font-label uppercase font-bold tracking-wider text-muted-foreground">Core Metadata</span>
              </div>
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-label font-bold text-on-surface flex items-center justify-between" htmlFor="camp-name">
                    <span>Campaign Identifier Name</span>
                    <span className="text-[10px] font-normal text-muted-foreground">Immutable ledger slug: cmp_100k_scalper_srg</span>
                  </label>
                  <input
                    className="w-full h-10 px-3.5 text-xs font-body rounded-xl bg-surface-container-low border-0 text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all font-medium"
                    id="camp-name"
                    type="text"
                    value={draftName}
                    onChange={(e) => {
                      setDraftName(e.target.value);
                      setDraftDirty(true);
                    }}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-label font-bold text-on-surface" htmlFor="ingress-channel">
                      Ingress Channel
                    </label>
                    <div className="relative">
                      <select
                        className="w-full h-10 ps-3.5 pe-8 text-xs font-body rounded-xl bg-surface-container-low border-0 text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 appearance-none font-medium cursor-pointer"
                        id="ingress-channel"
                        value={draftChannel}
                        onChange={(e) => {
                          setDraftChannel(e.target.value);
                          setDraftDirty(true);
                        }}
                      >
                        <option>Google Ads (Search &amp; Performance Max)</option>
                        <option>Meta Ads (Direct Response Instagram/FB)</option>
                        <option>TradingView Sponsored Terminal Placement</option>
                        <option>Institutional Discord Direct Syndicate</option>
                      </select>
                      <PortalIcon name="expand_more" className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground text-[18px] pointer-events-none" />
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-label font-bold text-on-surface" htmlFor="campaign-owner">
                      Campaign Owner
                    </label>
                    <div className="relative">
                      <select
                        className="w-full h-10 ps-3.5 pe-8 text-xs font-body rounded-xl bg-surface-container-low border-0 text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 appearance-none font-medium cursor-pointer"
                        id="campaign-owner"
                        value={draftOwner}
                        onChange={(e) => {
                          setDraftOwner(e.target.value);
                          setDraftDirty(true);
                        }}
                      >
                        <option>Marcus Vance (CRO / Ops Principal)</option>
                        <option>Elena Rostova (Head of Growth)</option>
                        <option>Julian Chen (Risk Analytics Lead)</option>
                      </select>
                      <PortalIcon name="expand_more" className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground text-[18px] pointer-events-none" />
                    </div>
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-label font-bold text-on-surface">Lifecycle Execution Status</label>
                  <div className="grid grid-cols-3 gap-2.5">
                    {(
                      [
                        { id: "active", label: "Active (Auto-pacing)" },
                        { id: "paused", label: "Paused" },
                        { id: "scheduled", label: "Scheduled" },
                      ] as const
                    ).map((opt) => (
                      <label
                        key={opt.id}
                        className={`cursor-pointer flex items-center justify-center gap-2 p-2.5 rounded-xl font-bold text-xs transition-all ${
                          draftStatus === opt.id
                            ? "bg-primary/10 text-primary shadow-sm border border-primary/20"
                            : "bg-surface-container-low text-muted-foreground hover:text-on-surface"
                        }`}
                      >
                        <input
                          checked={draftStatus === opt.id}
                          onChange={() => {
                            setDraftStatus(opt.id);
                            setDraftDirty(true);
                          }}
                          className="accent-primary"
                          name="status"
                          type="radio"
                          value={opt.id}
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            <section className="bg-surface-container-lowest p-5 rounded-2xl shadow-sm flex flex-col gap-4">
              <div className="flex items-center justify-between pb-3 border-b border-surface-container">
                <div className="flex items-center gap-2">
                  <PortalIcon name="account_balance" className="text-primary text-[19px]" />
                  <h3 className="text-sm font-headline font-bold text-on-surface">2. Budget &amp; Pacing Controls</h3>
                </div>
                <span className="text-[10px] font-label uppercase font-bold tracking-wider text-tertiary">Real-Time Risk Parameters</span>
              </div>
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-label font-bold text-on-surface" htmlFor="lifetime-budget">
                      Lifetime Allocation Cap ($ USD)
                    </label>
                    <span className="text-xs font-bold text-primary font-mono">$42,180.00 spent (72.2%)</span>
                  </div>
                  <div className="relative">
                    <span className="absolute start-3.5 top-1/2 -translate-y-1/2 font-mono text-muted-foreground text-xs">$</span>
                    <input
                      className="w-full h-10 ps-8 pe-4 text-xs font-mono font-bold rounded-xl bg-surface-container-low border-0 text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                      id="lifetime-budget"
                      type="text"
                      value={draftBudget}
                      onChange={(e) => {
                        setDraftBudget(e.target.value);
                        setDraftDirty(true);
                      }}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-label font-bold text-on-surface" htmlFor="daily-spend">
                      Daily Spend Cap ($ USD)
                    </label>
                    <div className="relative">
                      <span className="absolute start-3.5 top-1/2 -translate-y-1/2 font-mono text-muted-foreground text-xs">$</span>
                      <input
                        className="w-full h-10 ps-8 pe-4 text-xs font-mono font-bold rounded-xl bg-surface-container-low border-0 text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                        id="daily-spend"
                        type="text"
                        value={draftDaily}
                        onChange={(e) => {
                          setDraftDaily(e.target.value);
                          setDraftDirty(true);
                        }}
                      />
                    </div>
                  </div>
                  <div className="flex flex-col justify-between p-3 rounded-xl bg-surface-container-low/70">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-label font-bold text-on-surface">Dynamic Daily Smoothing</span>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          checked={draftSmoothing}
                          onChange={(e) => {
                            setDraftSmoothing(e.target.checked);
                            setDraftDirty(true);
                          }}
                          className="sr-only peer"
                          id="smoothing-toggle"
                          type="checkbox"
                        />
                        <div className="w-9 h-5 bg-surface-container-highest rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary"></div>
                      </label>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-label font-bold text-on-surface" htmlFor="target-cpa">
                      Target CPA Hard Ceiling
                    </label>
                    <div className="relative">
                      <span className="absolute start-3.5 top-1/2 -translate-y-1/2 font-mono text-muted-foreground text-xs">$</span>
                      <input
                        className="w-full h-10 ps-8 pe-4 text-xs font-mono font-bold rounded-xl bg-surface-container-low border-0 text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                        id="target-cpa"
                        type="text"
                        value={draftCpa}
                        onChange={(e) => {
                          setDraftCpa(e.target.value);
                          setDraftDirty(true);
                        }}
                      />
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-label font-bold text-on-surface" htmlFor="target-roas">
                      Target ROAS Mandate Floor
                    </label>
                    <input
                      className="w-full h-10 px-3.5 text-xs font-mono font-bold rounded-xl bg-surface-container-low border-0 text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                      id="target-roas"
                      type="text"
                      value={draftRoas}
                      onChange={(e) => {
                        setDraftRoas(e.target.value);
                        setDraftDirty(true);
                      }}
                    />
                  </div>
                </div>
              </div>
            </section>

            <section className="bg-surface-container-lowest p-5 rounded-2xl shadow-sm flex flex-col gap-4">
              <div className="flex items-center justify-between pb-3 border-b border-surface-container">
                <div className="flex items-center gap-2">
                  <PortalIcon name="public" className="text-primary text-[19px]" />
                  <h3 className="text-sm font-headline font-bold text-on-surface">3. Targeting &amp; Audience Ingress</h3>
                </div>
                <span className="text-[10px] font-label uppercase font-bold tracking-wider text-muted-foreground">Geo &amp; Funnel Routing</span>
              </div>
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-label font-bold text-on-surface">Target Geo Routing</label>
                  <div className="flex flex-wrap items-center gap-2 p-2 bg-surface-container-low rounded-xl">
                    {draftGeos.map((code) => (
                      <span
                        key={code}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface font-mono text-xs font-bold text-on-surface shadow-xs"
                      >
                        <span>{REGION_LABELS[code] || code}</span>
                        <button
                          onClick={() => {
                            setDraftGeos((prev) => prev.filter((c) => c !== code));
                            setDraftDirty(true);
                          }}
                          className="text-muted-foreground hover:text-error text-xs cursor-pointer"
                          type="button"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                    <button
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 text-xs font-bold font-label transition-colors cursor-pointer"
                      type="button"
                      onClick={() => {
                        const next = Object.keys(REGION_LABELS).find((k) => !draftGeos.includes(k));
                        if (next) {
                          setDraftGeos((prev) => [...prev, next]);
                          setDraftDirty(true);
                        } else {
                          toast({ title: "All tier-1 geos active", description: "All supported institutional regions are included." });
                        }
                      }}
                    >
                      <PortalIcon name="add" className="text-[14px]" />
                      Add Region
                    </button>
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-label font-bold text-on-surface" htmlFor="audience-seg">
                    Target Audience Cohort Segment
                  </label>
                  <input
                    className="w-full h-10 px-3.5 text-xs font-body font-medium rounded-xl bg-surface-container-low border-0 text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                    id="audience-seg"
                    type="text"
                    value={draftAudience}
                    onChange={(e) => {
                      setDraftAudience(e.target.value);
                      setDraftDirty(true);
                    }}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-label font-bold text-on-surface" htmlFor="ingress-url">
                    Ingress Landing Destination URL
                  </label>
                  <div className="relative">
                    <PortalIcon name="link" className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground text-[16px]" />
                    <input
                      className="w-full h-10 ps-9 pe-24 text-xs font-mono rounded-xl bg-surface-container-low border-0 text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all font-medium"
                      id="ingress-url"
                      type="text"
                      value={draftUrl}
                      onChange={(e) => {
                        setDraftUrl(e.target.value);
                        setDraftDirty(true);
                      }}
                    />
                    <button
                      onClick={() => setSo3(true)}
                      className="absolute end-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg bg-surface text-muted-foreground hover:text-primary text-[11px] font-bold font-label transition-colors shadow-xs cursor-pointer"
                      type="button"
                    >
                      Test Route
                    </button>
                  </div>
                </div>
              </div>
            </section>

            <section className="bg-surface-container-lowest p-5 rounded-2xl shadow-sm flex flex-col gap-3">
              <div className="flex items-center justify-between pb-3 border-b border-surface-container">
                <div className="flex items-center gap-2">
                  <PortalIcon name="history_edu" className="text-primary text-[19px]" />
                  <h3 className="text-sm font-headline font-bold text-on-surface">4. Audit &amp; Change Governance</h3>
                </div>
                <span className="text-[10px] font-label font-bold text-error uppercase tracking-wider">Mandatory Log</span>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-label font-bold text-on-surface" htmlFor="change-reason">
                  Reason for Configuration Change <span className="text-error">*</span>
                </label>
                <textarea
                  className="w-full h-24 p-3 text-xs font-body rounded-xl bg-surface-container-low border-0 text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all resize-none leading-relaxed"
                  id="change-reason"
                  value={draftReason}
                  onChange={(e) => {
                    setDraftReason(e.target.value);
                    setDraftDirty(true);
                  }}
                />
                <div className="flex items-center justify-between text-[11px] text-muted-foreground mt-1">
                  <span className="flex items-center gap-1">
                    <PortalIcon name="verified" className="text-[14px] text-primary" />
                    Logged to immutable admin trace #LOG-88914
                  </span>
                  <span>{draftReason.length} / 500 chars</span>
                </div>
              </div>
            </section>
          </div>
          <div className="p-5 bg-surface-container-lowest/95 backdrop-blur-md border-t border-border/30 flex items-center justify-between flex-shrink-0 z-10">
            <button
              className="px-5 py-2.5 rounded-xl text-xs font-label font-bold text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-all cursor-pointer"
              id="btn-cancel"
              type="button"
              onClick={() => (draftDirty ? setSo2(true) : setSo1(false))}
            >
              Cancel
            </button>
            <div className="flex items-center gap-3">
              <button
                className="px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-label font-bold transition-all cursor-pointer"
                id="btn-save-draft"
                type="button"
                onClick={() => commitDraft("paused")}
              >
                Save as Draft
              </button>
              <button
                className="px-6 py-2.5 rounded-xl bg-primary hover:bg-[#3d6749] text-primary-foreground text-xs font-label font-bold shadow-md hover:shadow-lg transition-all flex items-center gap-2 cursor-pointer"
                id="btn-save-campaign"
                type="button"
                onClick={() => commitDraft()}
              >
                <span>Save &amp; Update Campaign</span>
                <PortalIcon name="arrow_forward" className="text-[16px]" />
              </button>
            </div>
          </div>
        </aside>
      )}

      {so2 && (
        <div
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/60 backdrop-blur-sm"
          id="unsaved-changes-modal"
          role="dialog"
        >
          <div className="relative w-full max-w-[540px] bg-white rounded-xl border border-stone-200 p-6 shadow-2xl space-y-5">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200/60 flex items-center justify-center text-amber-700 shrink-0">
                <PortalIcon name="warning" className="text-[24px]" />
              </div>
              <div className="space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700 font-mono">
                  UNSAVED CAMPAIGN CONFIGURATION // LEAVE WORKSPACE
                </div>
                <h3 className="font-headline text-lg font-bold text-on-surface tracking-tight leading-snug">Discard Unsaved Campaign Changes?</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  You have modified parameters for <span className="font-semibold text-on-surface">{draftName}</span> (#CMP-2025-01).
                </p>
              </div>
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-1">
              <button
                className="px-3.5 py-2.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-xs font-semibold text-on-surface transition-colors shadow-sm cursor-pointer"
                type="button"
                onClick={() => setSo2(false)}
              >
                Keep Editing &amp; Return
              </button>
              <button
                className="px-3.5 py-2.5 rounded-lg border border-primary/40 bg-primary/5 hover:bg-primary/10 text-xs font-semibold text-primary transition-colors cursor-pointer"
                type="button"
                onClick={() => commitDraft("paused")}
              >
                Save as Draft &amp; Exit
              </button>
              <button
                className="px-4 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shadow-sm transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                type="button"
                onClick={() => {
                  setDraftDirty(false);
                  setSo2(false);
                  setSo1(false);
                }}
              >
                <PortalIcon name="delete_forever" className="text-[15px]" />
                <span>Discard Changes</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {so3 && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div onClick={() => setSo3(false)} className="fixed inset-0 bg-stone-900/50 backdrop-blur-sm transition-opacity"></div>
          <aside className="relative w-full max-w-xl bg-surface-container-low shadow-2xl flex flex-col h-full z-10 overflow-hidden font-body border-s border-surface-container-high">
            <div className="px-6 py-5 bg-surface-container-lowest border-b border-surface-container-high flex items-start justify-between">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <PortalIcon name="science" className="text-primary text-[20px]" />
                  <h2 className="font-headline text-lg font-bold text-on-surface tracking-tight">Edge Redirect &amp; Attribution Sandbox</h2>
                </div>
                <p className="text-xs text-muted-foreground font-mono leading-normal">CMP-2025-01 · Latency &amp; Ingress Simulation (Fastly + Cloudflare Workers)</p>
              </div>
              <button
                type="button"
                className="p-1.5 rounded-lg text-muted-foreground hover:text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer"
                onClick={() => setSo3(false)}
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <section className="bg-surface-container-lowest rounded-xl p-4 shadow-sm border border-surface-container-high/60">
                <div className="flex items-center justify-between pb-3 mb-3 border-b border-surface-container-high">
                  <div className="flex items-center gap-2">
                    <PortalIcon name="tune" className="text-[16px] text-primary" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface">1. Simulation Parameters</h3>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-primary-fixed text-primary-foreground-fixed-variant font-semibold">LIVE EDGE</span>
                </div>
                <div className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">Ingress Origin Geo / Country</label>
                      <select
                        value={simGeo}
                        onChange={(e) => setSimGeo(e.target.value)}
                        className="w-full bg-surface-container-low px-3 py-2 rounded-lg text-xs font-medium text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                      >
                        <option>Germany (Frankfurt POP - FRA)</option>
                        <option>United States (Ashburn POP - IAD)</option>
                        <option>United Kingdom (London POP - LHR)</option>
                        <option>Singapore (Singapore POP - SIN)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">Client User-Agent / Device</label>
                      <select
                        value={simUa}
                        onChange={(e) => setSimUa(e.target.value)}
                        className="w-full bg-surface-container-low px-3 py-2 rounded-lg text-xs font-medium text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                      >
                        <option>Mobile Safari iOS 17.5 (iPhone 15 Pro)</option>
                        <option>Chrome 125 Desktop (Windows 11)</option>
                        <option>Firefox 126 Desktop (macOS Sonoma)</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">Referrer Header</label>
                    <input
                      className="w-full bg-surface-container-low px-3 py-2 rounded-lg text-xs font-mono text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                      type="text"
                      value={simReferrer}
                      onChange={(e) => setSimReferrer(e.target.value)}
                    />
                  </div>
                </div>
              </section>
              <section className="bg-surface-container-lowest rounded-xl p-4 shadow-sm border border-surface-container-high/60">
                <div className="flex items-center justify-between pb-3 mb-3 border-b border-surface-container-high">
                  <div className="flex items-center gap-2">
                    <PortalIcon name="route" className="text-[16px] text-primary" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface">2. Edge Hop Execution Trace</h3>
                  </div>
                  <span className="text-[11px] font-mono text-primary font-bold">Total Latency: {simLatency}</span>
                </div>
                <div className="space-y-2.5 text-xs">
                  <div className="p-2.5 rounded-lg bg-surface-container-low flex justify-between">
                    <span>1. TLS 1.3 0-RTT Handshake ({simGeo})</span>
                    <span className="font-mono font-bold text-primary">OK</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-surface-container-low flex justify-between">
                    <span>2. WORM Hash ({simHash})</span>
                    <span className="font-mono font-bold text-primary">Verified</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-primary/10 border border-primary/20 font-mono text-[10px] break-all">
                    302 → {ingressUrl}?tid=tr_948210&amp;acm=ALPHACAP
                  </div>
                </div>
              </section>
            </div>
            <div className="p-5 bg-surface-container-lowest border-t border-surface-container-high flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRerunSandbox}
                  className="px-3.5 py-2 rounded-xl border border-border bg-surface hover:bg-surface-container text-xs font-semibold text-on-surface flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer"
                >
                  <span>Re-run Simulation ⚡</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopySandboxReport}
                  className="px-3.5 py-2 rounded-xl border border-border bg-surface hover:bg-surface-container text-xs font-medium text-muted-foreground hover:text-on-surface flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span>Copy Diagnostic Report</span>
                </button>
              </div>
              <button
                type="button"
                className="px-5 py-2 rounded-xl bg-primary hover:opacity-95 text-primary-foreground text-xs font-semibold transition-all shadow-md cursor-pointer"
                onClick={() => setSo3(false)}
              >
                Done &amp; Close
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
