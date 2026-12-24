#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, "..");
const REPO_UI = path.resolve(APP_ROOT, "../..");
const DOCS_DIR = path.join(REPO_UI, "docs", "platform-admin-user-guide");
const SRC_SHOTS = path.join(DOCS_DIR, "screenshots");
const DEST_SHOTS = path.join(APP_ROOT, "public", "user-guide", "screenshots");
const OUT_TS = path.join(APP_ROOT, "src", "lib", "platform", "user-guide-data.ts");

const CHAPTER_FILES = [
  {
    id: "ch1",
    number: 1,
    file: "01-command-center-and-tenants.md",
    title: "Command Center & Tenants / Channels",
    subtitle: "Executive command center, approvals, emergency controls, tenant lifecycle, deal desk & blueprints.",
  },
  {
    id: "ch2",
    number: 2,
    file: "02-fleet-risk-and-compliance.md",
    title: "Fleet Risk & Compliance",
    subtitle: "Systemic radar, fraud consortium, geo-fencing, DSAR legal holds, KYT governance & View-As audit.",
  },
  {
    id: "ch3",
    number: 3,
    file: "03-treasury-billing-and-infra.md",
    title: "Treasury, Billing, Payouts & Trading Infra",
    subtitle: "SaaS billing, dunning, rev-share margin, payout rails, MPC treasury, sharding, sandboxes & release rings.",
  },
  {
    id: "ch4",
    number: 4,
    file: "04-config-ecosystem-analytics-docs.md",
    title: "Platform Config, Ecosystem, Analytics & Docs",
    subtitle: "Service catalog, Bynix Battles, 35-category provider registry, RBAC, analytics & operator docs.",
  },
];

function stripMd(text) {
  return text
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .trim();
}

function toWebShot(rel) {
  const cleaned = rel.replace(/^\.\/screenshots\//, "").replace(/^\/+/, "");
  return `/user-guide/screenshots/${cleaned}`;
}

function parseQueryParams(urlStr) {
  const qIdx = urlStr.indexOf("?");
  if (qIdx === -1) return {};
  const sp = new URLSearchParams(urlStr.slice(qIdx + 1));
  const out = {};
  for (const [k, v] of sp.entries()) {
    if (k !== "view") out[k] = v;
  }
  return out;
}

function copyDirRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  let count = 0;
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const dstPath = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      count += copyDirRecursive(srcPath, dstPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
      count += 1;
    }
  }
  return count;
}

// 1. Copy screenshots into public/user-guide/screenshots/
if (!fs.existsSync(SRC_SHOTS)) {
  throw new Error(`Screenshots source directory not found: ${SRC_SHOTS}`);
}
if (fs.existsSync(DEST_SHOTS)) {
  fs.rmSync(DEST_SHOTS, { recursive: true, force: true });
}
const copiedCount = copyDirRecursive(SRC_SHOTS, DEST_SHOTS);

// 2. Parse README.md for group map (exact viewId -> sidebar group), auth/onboarding/shell/interactive flows, and hardening status
const readme = fs.readFileSync(path.join(DOCS_DIR, "README.md"), "utf8");

const viewGroupMap = new Map();
const newViewsSet = new Set();
let currentGroup = "Command Center";
for (const line of readme.split(/\r?\n/)) {
  const gMatch = line.match(/^###\s+Group\s+\d+\s+—\s+([^(·]+)/);
  if (gMatch) {
    currentGroup = gMatch[1].trim();
    continue;
  }
  if (/^###\s+Parameterized Detail Views/.test(line)) {
    currentGroup = "Detail & Aliases";
    continue;
  }
  if (line.startsWith("## 5.")) {
    currentGroup = "";
    continue;
  }
  if (currentGroup && line.startsWith("|")) {
    const cells = line.split("|").map((c) => c.trim());
    const idMatch = cells[2]?.match(/`([a-z0-9-]+)`/i);
    if (idMatch) {
      viewGroupMap.set(idMatch[1], currentGroup);
      if (cells[2].includes("*(new)*")) {
        newViewsSet.add(idMatch[1]);
      }
    }
  }
}

function parseTableImages(sectionText) {
  const items = [];
  for (const line of sectionText.split(/\r?\n/)) {
    if (!line.startsWith("|")) continue;
    const imgMatch = line.match(/!\[([^\]]*)\]\((\.\/screenshots\/[^)]+)\)/);
    if (!imgMatch) continue;
    const cells = line.split("|").map((c) => c.trim()).filter(Boolean);
    const label = stripMd(cells[0] ?? imgMatch[1]);
    const description = cells.length >= 3 ? stripMd(cells[1]) : "";
    items.push({
      label,
      description,
      alt: imgMatch[1] || label,
      src: toWebShot(imgMatch[2]),
    });
  }
  return items;
}

function extractSection(text, startHeadingRe, endHeadingRe) {
  const mStart = startHeadingRe.exec(text);
  if (!mStart) return "";
  const rest = text.slice(mStart.index + mStart[0].length);
  const mEnd = endHeadingRe ? endHeadingRe.exec(rest) : null;
  return mEnd ? rest.slice(0, mEnd.index) : rest;
}

const authFlows = parseTableImages(
  extractSection(readme, /^###\s+2\.1\s+[^\n]+/m, /^###\s+2\.2\s+/m),
);
const onboardingFlows = parseTableImages(
  extractSection(readme, /^###\s+2\.2\s+[^\n]+/m, /^###\s+2\.3\s+/m),
);
const shellControls = parseTableImages(
  extractSection(readme, /^###\s+2\.3\s+[^\n]+/m, /^---\s*$/m),
);

const INTERACTIVE_VIEW_TARGETS = {
  "Compliance Hold Case Drawer": { viewId: "payout-compliance-hold" },
  "Billing Dunning & Dispute Drawer": { viewId: "invoice-detail", queryParams: { id: "inv-2" } },
  "DNS & SSL Verification Wizard": { viewId: "tenant-branding" },
  "Emergency Kill-Switch Dialog": { viewId: "emergency-controls" },
  "Bynix Battles Global Pause (2FA)": { viewId: "battle-arena" },
  "KYB Review Decision Dialog": { viewId: "platform-kyb-status" },
  "Tenant Offboarding Wizard": { viewId: "tenant-offboarding", queryParams: { tenant: "tenant-alpha" } },
  "Plan Transition Proration Simulator": { viewId: "plan-transition", queryParams: { tenant: "tenant-alpha", target: "scale" } },
  "Tenant View-As 2FA Dialog": { viewId: "tenant-view-as", queryParams: { tenant: "tenant-alpha" } },
  "Active Impersonation Banner": { viewId: "tenant-view-as", queryParams: { tenant: "tenant-alpha" } },
  "Create Tenant Wizard Step 2": { viewId: "create-tenant" },
};

const interactiveRaw = parseTableImages(
  extractSection(readme, /^##\s+3\.\s+[^\n]+/m, /^---\s*$/m),
);
const interactiveFlows = interactiveRaw.map((item) => {
  const target = INTERACTIVE_VIEW_TARGETS[item.label];
  return {
    ...item,
    targetViewId: target?.viewId ?? "super-overview",
    targetParams: target?.queryParams ?? {},
  };
});

// Hardening section 5.1 table + 5.2 bullets
const sec51 = extractSection(readme, /^###\s+5\.1\s+[^\n]+/m, /^###\s+5\.2\s+/m);
const hardeningResolved = [];
for (const line of sec51.split(/\r?\n/)) {
  if (!line.startsWith("|") || line.includes("|---|") || line.includes("| Area |")) continue;
  const cells = line.split("|").map((c) => c.trim()).filter(Boolean);
  if (cells.length >= 3) {
    hardeningResolved.push({
      area: stripMd(cells[0]),
      detail: stripMd(cells[1]),
      status: stripMd(cells[2]),
    });
  }
}

const sec52 = extractSection(readme, /^###\s+5\.2\s+[^\n]+/m, /^##\s+/m);
const upstreamObservations = [];
for (const line of sec52.split(/\r?\n/)) {
  const bm = line.match(/^-\s+\*\*([^*]+)\*\*\s*(.+)$/);
  if (bm) {
    upstreamObservations.push({
      title: bm[1].replace(/:$/, "").trim(),
      detail: stripMd(bm[2]),
    });
  }
}

// 3. Parse all 147 view sections from Chapters 01–04
const allViews = [];
const chaptersMeta = [];
const seenIds = new Set();

for (const ch of CHAPTER_FILES) {
  const md = fs.readFileSync(path.join(DOCS_DIR, ch.file), "utf8");
  const headingMatches = [...md.matchAll(/^###\s+`([a-z0-9-]+)`([^\n]*)$/gm)];
  const chViewIds = [];
  const chGroups = new Set();

  for (let i = 0; i < headingMatches.length; i++) {
    const m = headingMatches[i];
    const viewId = m[1];
    const restTitle = m[2] ?? "";
    const isNew = restTitle.includes("*(new)*") || newViewsSet.has(viewId);
    const cleanedTitle = stripMd(
      restTitle
        .replace(/\*\(new\)\*/gi, "")
        .replace(/\*\(Rebranded\)\*/gi, "")
        .replace(/\*\(35 Categories[^)]*\)\*/gi, "")
        .replace(/^\s*—\s*/, "")
        .trim(),
    );

    const start = m.index + m[0].length;
    const end = i + 1 < headingMatches.length ? headingMatches[i + 1].index : md.length;
    const block = md.slice(start, end);

    const urlMatch = block.match(/\*\*URL:\*\*\s*`([^`]+)`/);
    const url = urlMatch ? urlMatch[1] : `/?view=${viewId}`;
    const queryParams = parseQueryParams(url);

    const rbacMatch = block.match(/\*\*RBAC:\*\*\s*([^\n·]+)/);
    const rbac = rbacMatch ? stripMd(rbacMatch[1]).replace(/\s*\(mutations.*$/, "").trim() : "Open (authenticated)";

    const tabsMatch = block.match(/\*\*Tabs(?:\s*\(\d+\))?:\*\*\s*([^\n]+)/);
    const tabs = tabsMatch
      ? tabsMatch[1]
          .split(",")
          .map((t) => stripMd(t).trim())
          .filter(Boolean)
      : [];

    const actionsMatch = block.match(/\*\*Actions:\*\*\s*([^\n·]+)/);
    const actions = actionsMatch
      ? actionsMatch[1]
          .split(",")
          .map((a) => stripMd(a).replace(/\*\([^)]*\)\*/g, "").trim())
          .filter(Boolean)
      : [];

    const safetyMatch = block.match(/\*\*Safety:\*\*\s*([^\n]+)/);
    const safety = safetyMatch ? stripMd(safetyMatch[1]) : "";

    const storeMatch = block.match(/\*\*Store:\*\*\s*([^\n·]+)/);
    const dataMatch = block.match(/\*\*Data:\*\*\s*([^\n]+)/);
    const storeNote = storeMatch ? stripMd(storeMatch[1]) : dataMatch ? stripMd(dataMatch[1]) : "";

    const purposeMatch = block.match(/\*\*Purpose:\*\*\s*([^\n]+)/);
    const purpose = purposeMatch ? stripMd(purposeMatch[1]) : "";

    const screenshots = [];
    for (const im of block.matchAll(/!\[([^\]]*)\]\((\.\/screenshots\/[^)]+)\)/g)) {
      screenshots.push({
        alt: im[1] || cleanedTitle,
        src: toWebShot(im[2]),
      });
    }

    const group = viewGroupMap.get(viewId) ?? "Detail & Aliases";
    chGroups.add(group);
    chViewIds.push(viewId);

    if (!seenIds.has(viewId)) {
      seenIds.add(viewId);
      allViews.push({
        viewId,
        title: cleanedTitle || viewId,
        chapterId: ch.id,
        group,
        url,
        queryParams,
        rbac,
        tabs,
        actions,
        safety,
        storeNote,
        purpose: purpose || safety || `${cleanedTitle || viewId} operational console.`,
        isNew,
        hasTwoFactorOrMC:
          /2fa|maker-checker|two-operator|twooperator|sensitiveactiondialog|twofactordialog|initiateapproval/i.test(
            `${safety} ${purpose}`,
          ),
        screenshots,
      });
    }
  }

  chaptersMeta.push({
    id: ch.id,
    number: ch.number,
    title: ch.title,
    subtitle: ch.subtitle,
    groups: [...chGroups],
    viewIds: chViewIds,
  });
}

// Add the 3 exact route aliases documented inline under their primary views
const ALIAS_ENTRIES = [
  {
    viewId: "platform-overview",
    primaryId: "super-overview",
    title: "Platform Overview (Alias)",
    url: "/?view=platform-overview",
    screenshot: "/user-guide/screenshots/08-detail-and-aliases/platform-overview.png",
  },
  {
    viewId: "whats-new",
    primaryId: "changelog",
    title: "What's New (Alias)",
    url: "/?view=whats-new",
    screenshot: "/user-guide/screenshots/08-detail-and-aliases/whats-new.png",
  },
  {
    viewId: "export-platform-report",
    primaryId: "platform-analytics",
    title: "Export Platform Report (Alias)",
    url: "/?view=export-platform-report",
    screenshot: "/user-guide/screenshots/08-detail-and-aliases/export-platform-report.png",
  },
];
for (const alias of ALIAS_ENTRIES) {
  if (!seenIds.has(alias.viewId)) {
    const primary = allViews.find((v) => v.viewId === alias.primaryId);
    seenIds.add(alias.viewId);
    allViews.push({
      viewId: alias.viewId,
      title: alias.title,
      chapterId: primary?.chapterId ?? "ch1",
      group: "Detail & Aliases",
      url: alias.url,
      queryParams: {},
      rbac: primary?.rbac ?? "Open (authenticated)",
      tabs: primary?.tabs ?? [],
      actions: primary?.actions ?? [],
      safety: primary?.safety ?? "",
      storeNote: `Route alias of ${alias.primaryId}`,
      purpose: `Exact route alias resolving to ${alias.primaryId}. ${primary?.purpose ?? ""}`.trim(),
      isNew: false,
      hasTwoFactorOrMC: primary?.hasTwoFactorOrMC ?? false,
      screenshots: [{ alt: alias.title, src: alias.screenshot }],
    });
  }
}

// Verify all 147 views captured
if (allViews.length !== 147) {
  console.warn(`WARNING: Expected 147 views, parsed ${allViews.length}`);
}

const fileContent = `/**
 * Auto-generated by scripts/sync-user-guide.mjs from docs/platform-admin-user-guide/.
 * Run \`node scripts/sync-user-guide.mjs\` inside apps/platform-admin after updating docs.
 */

export interface UserGuideScreenshot {
  alt: string;
  src: string;
}

export interface UserGuideViewEntry {
  viewId: string;
  title: string;
  chapterId: string;
  group: string;
  url: string;
  queryParams: Record<string, string>;
  rbac: string;
  tabs: string[];
  actions: string[];
  safety: string;
  storeNote: string;
  purpose: string;
  isNew: boolean;
  hasTwoFactorOrMC: boolean;
  screenshots: UserGuideScreenshot[];
}

export interface UserGuideChapter {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  groups: string[];
  viewIds: string[];
}

export interface UserGuideGalleryItem {
  label: string;
  description: string;
  alt: string;
  src: string;
  targetViewId?: string;
  targetParams?: Record<string, string>;
}

export interface UserGuideHardeningItem {
  area: string;
  detail: string;
  status: string;
}

export interface UserGuideObservation {
  title: string;
  detail: string;
}

export const USER_GUIDE_META = {
  totalViews: ${allViews.length},
  totalScreenshots: ${copiedCount},
  totalGroups: 7,
  newViewsCount: ${allViews.filter((v) => v.isNew).length},
  baselineCommit: "8328f483",
  guideSourcePath: "ui/docs/platform-admin-user-guide/",
} as const;

export const USER_GUIDE_CHAPTERS: UserGuideChapter[] = ${JSON.stringify(chaptersMeta, null, 2)};

export const USER_GUIDE_VIEWS: UserGuideViewEntry[] = ${JSON.stringify(allViews, null, 2)};

export const USER_GUIDE_AUTH_FLOWS: UserGuideGalleryItem[] = ${JSON.stringify(authFlows, null, 2)};

export const USER_GUIDE_ONBOARDING_FLOWS: UserGuideGalleryItem[] = ${JSON.stringify(onboardingFlows, null, 2)};

export const USER_GUIDE_SHELL_CONTROLS: UserGuideGalleryItem[] = ${JSON.stringify(shellControls, null, 2)};

export const USER_GUIDE_INTERACTIVE_FLOWS: UserGuideGalleryItem[] = ${JSON.stringify(interactiveFlows, null, 2)};

export const USER_GUIDE_HARDENING_RESOLVED: UserGuideHardeningItem[] = ${JSON.stringify(hardeningResolved, null, 2)};

export const USER_GUIDE_UPSTREAM_OBSERVATIONS: UserGuideObservation[] = ${JSON.stringify(upstreamObservations, null, 2)};

const SELF_GUIDE_ENTRY: UserGuideViewEntry = {
  viewId: "user-guide",
  title: "Operator User Guide",
  chapterId: "ch4",
  group: "Analytics, Content & Docs",
  url: "/?view=user-guide",
  queryParams: {},
  rbac: "Open (authenticated)",
  tabs: ["All 147 Views", "Auth, Onboarding & Shell", "Critical Interactive Flows", "Playbooks & Hardening"],
  actions: ["Search", "Filter by Group", "Zoom Screenshot", "Jump to View"],
  safety: "",
  storeNote: "Generated from ui/docs/platform-admin-user-guide/ via scripts/sync-user-guide.mjs",
  purpose: "Interactive in-app manual covering all 147 Platform Super-Admin views, live screenshots, RBAC permissions, 2FA/Maker-Checker guardrails, and operational playbooks.",
  isNew: true,
  hasTwoFactorOrMC: false,
  screenshots: [{ alt: "Platform Overview", src: "/user-guide/screenshots/00-shell/super-overview-full.png" }],
};

const VIEW_MAP = new Map<string, UserGuideViewEntry>(
  USER_GUIDE_VIEWS.map((v) => [v.viewId, v]),
);

export function getUserGuideEntry(viewId: string): UserGuideViewEntry | undefined {
  const cleanId = (viewId ?? "").split("?")[0] || "super-overview";
  if (cleanId === "user-guide") return SELF_GUIDE_ENTRY;
  return VIEW_MAP.get(cleanId);
}

export function getUserGuideSiblings(viewId: string, limit = 6): UserGuideViewEntry[] {
  const current = getUserGuideEntry(viewId);
  if (!current) return [];
  return USER_GUIDE_VIEWS.filter((v) => v.group === current.group && v.viewId !== current.viewId).slice(0, limit);
}
`;

fs.mkdirSync(path.dirname(OUT_TS), { recursive: true });
fs.writeFileSync(OUT_TS, fileContent, "utf8");

console.log(
  `Synced ${copiedCount} screenshots -> public/user-guide/screenshots/\n` +
    `Generated ${allViews.length} view entries (${allViews.filter((v) => v.isNew).length} new, ` +
    `${allViews.filter((v) => v.hasTwoFactorOrMC).length} 2FA/MC), ` +
    `${authFlows.length} auth, ${onboardingFlows.length} onboarding, ` +
    `${shellControls.length} shell, ${interactiveFlows.length} interactive flows -> src/lib/platform/user-guide-data.ts`,
);
