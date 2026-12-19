/**
 * Pure formatting and context helpers for the Trader AI Task Assistant.
 */

export function formatCopilotCount(
  count: number,
  singular: string,
  plural = `${singular}s`,
): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

const KNOWN_STATUS_LABELS: Record<string, string> = {
  approved: "Approved",
  verified: "Verified",
  pending: "Pending",
  pending_review: "Pending Review",
  in_review: "In Review",
  not_started: "Not Started",
  rejected: "Rejected",
  action_required: "Action Required",
  phase_1: "Phase 1",
  phase_2: "Phase 2",
  funded: "Funded Live",
  competition: "Competition",
  breached: "Breached",
  locked: "Locked",
  provisioning: "Provisioning",
  healthy: "Healthy",
  safe: "Safe",
  normal: "Normal",
  caution: "Caution",
  warning: "Warning",
  critical: "Critical",
  low: "Low",
  medium: "Medium",
  moderate: "Moderate",
  high: "High",
  urgent: "Urgent",
  elevated: "Elevated",
};

export function formatCopilotStatus(raw: string | undefined | null): string {
  if (!raw) return "Unknown";
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  const known = KNOWN_STATUS_LABELS[key];
  if (known) return known;
  return key
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function buildCopilotContextFingerprint(ctx: {
  activeAccountId?: string;
  tenantId?: string;
  defaultSymbol?: string;
  selectedTimeframe?: string;
}): string {
  return [
    ctx.tenantId ?? "",
    ctx.activeAccountId ?? "",
    ctx.defaultSymbol ?? "",
    ctx.selectedTimeframe ?? "",
  ].join("|");
}
