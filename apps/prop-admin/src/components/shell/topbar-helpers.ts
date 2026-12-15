export interface BreadcrumbSegment {
  label: string;
  href?: string;
}

export interface CompactBreadcrumb {
  parent?: BreadcrumbSegment;
  current: string;
}

/**
 * Collapses a breadcrumb trail into at most two clean segments for the single-row topbar.
 */
export function compactBreadcrumbTrail(
  trail: BreadcrumbSegment[],
  fallback = "Overview",
): CompactBreadcrumb {
  if (!trail.length) {
    return { current: fallback };
  }
  if (trail.length === 1) {
    return { current: trail[0].label };
  }
  return {
    parent: trail[trail.length - 2],
    current: trail[trail.length - 1].label,
  };
}

/**
 * Formats an internal role slug (e.g. "firm-admin") into clean title case ("Firm Admin").
 */
export function formatRoleLabel(role?: string): string {
  if (!role) return "Operator";
  return role
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

/**
 * Returns the concise tenant trigger label shown in the topbar context switcher.
 */
export function formatTenantTriggerLabel(tenant: { id: string; name: string }): string {
  if (tenant.id === "platform") return "Platform";
  return tenant.name.trim() || "Workspace";
}
