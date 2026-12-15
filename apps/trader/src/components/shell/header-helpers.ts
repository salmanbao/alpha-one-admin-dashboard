export interface NavRouteGroup {
  label: string;
  items: ReadonlyArray<{
    href: string;
    label: string;
  }>;
}

export interface HeaderBreadcrumb {
  section: string;
  page: string;
}

export function resolveHeaderBreadcrumb(
  pathname: string,
  groups: ReadonlyArray<NavRouteGroup>,
): HeaderBreadcrumb {
  const normalized = pathname === "/" ? "/dashboard" : pathname.replace(/\/+$/, "");

  for (const group of groups) {
    for (const item of group.items) {
      if (
        normalized === item.href ||
        (item.href !== "/dashboard" && normalized.startsWith(`${item.href}/`))
      ) {
        return { section: group.label, page: item.label };
      }
    }
  }

  const slug = normalized.split("/").filter(Boolean).pop();
  if (!slug) {
    return { section: "Overview & Accounts", page: "Dashboard" };
  }

  const fallbackPage = slug
    .split("-")
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ""))
    .join(" ");

  return { section: "Workspace", page: fallbackPage };
}

export function formatAccountTriggerMeta(account: {
  id: string;
  label: string;
}): { primary: string; secondary: string } {
  return {
    primary: account.label.trim(),
    secondary: account.id.trim(),
  };
}
