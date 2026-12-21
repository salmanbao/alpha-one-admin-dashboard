"use client";

/**
 * PFaaS — Stitch Design System Primitives
 *
 * Shared component vocabulary extracted from the Stitch screen set
 * (stitch_screens/**). Every prop-admin screen converted to the Stitch
 * design language composes these primitives — this keeps the 250+ base
 * screens and their 500+ state screens visually and interactively
 * consistent (UX Constitution §37, §38, §76).
 *
 * Tokens live in globals.css (`--sfc-*`, `--terra-*` layers, exposed as
 * Tailwind colors sfc-lowest … sfc-highest, tp, tp-container, tp-fixed,
 * tt, tt-container, tsc, tsc-container, terr, terr-container, ink,
 * ink-variant, ink-soft, ink-muted, outline-variant).
 */

import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Award,
  Ban,
  Banknote,
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Code2,
  Copy,
  CreditCard,
  Database,
  DollarSign,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileCheck2,
  FileText,
  Filter,
  Flag,
  Folder,
  Globe,
  HelpCircle,
  History,
  Info,
  KeyRound,
  Layers,
  LayoutDashboard,
  LineChart,
  Link2,
  Lock,
  Mail,
  Megaphone,
  MessageSquare,
  Monitor,
  Pause,
  Percent,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Server,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Tag,
  Target,
  Terminal,
  Trash2,
  TrendingDown,
  TrendingUp,
  Unlock,
  Upload,
  User,
  UserCheck,
  Users,
  Wallet,
  Webhook,
  X,
  XCircle,
  Zap,
  type LucideIcon,
} from "lucide-react";

/* ──────────────────────────────────────────────────────────────── */
/* Icons — Unified Lucide mapper (replaces legacy Material Symbols) */
/* ──────────────────────────────────────────────────────────────── */

const STITCH_ICON_MAP: Record<string, LucideIcon> = {
  account_balance: Building2,
  account_balance_wallet: Wallet,
  account_circle: User,
  add: Plus,
  add_circle: Plus,
  analytics: BarChart3,
  api: Code2,
  arrow_back: ArrowLeft,
  arrow_downward: ArrowDown,
  arrow_forward: ArrowRight,
  arrow_right_alt: ArrowRight,
  arrow_upward: ArrowUp,
  assessment: BarChart3,
  assignment: FileText,
  attach_money: DollarSign,
  auto_awesome: Sparkles,
  bar_chart: BarChart3,
  block: Ban,
  bolt: Zap,
  bookmark: Tag,
  business: Building2,
  calendar_month: Calendar,
  calendar_today: Calendar,
  campaign: Megaphone,
  cancel: XCircle,
  candlestick_chart: LineChart,
  check: Check,
  check_circle: CheckCircle2,
  chevron_left: ChevronLeft,
  chevron_right: ChevronRight,
  close: X,
  code: Code2,
  compare_arrows: RefreshCw,
  content_copy: Copy,
  credit_card: CreditCard,
  dashboard: LayoutDashboard,
  database: Database,
  delete: Trash2,
  description: FileText,
  devices: Monitor,
  dns: Server,
  download: Download,
  edit: Edit3,
  email: Mail,
  error: AlertCircle,
  expand_more: ChevronDown,
  fact_check: FileCheck2,
  filter_list: Filter,
  flag: Flag,
  folder: Folder,
  gavel: ShieldAlert,
  globe: Globe,
  group: Users,
  groups: Users,
  help: HelpCircle,
  history: History,
  hub: Webhook,
  info: Info,
  insights: LineChart,
  key: KeyRound,
  language: Globe,
  layers: Layers,
  leaderboard: Award,
  link: Link2,
  list_alt: FileText,
  lock: Lock,
  lock_open: Unlock,
  mail: Mail,
  manage_accounts: UserCheck,
  monitoring: Activity,
  notifications: Bell,
  open_in_new: ExternalLink,
  paid: Banknote,
  pause: Pause,
  payments: Banknote,
  pending: Clock,
  percent: Percent,
  person: User,
  play_arrow: Play,
  public: Globe,
  query_stats: LineChart,
  receipt_long: FileText,
  refresh: RefreshCw,
  report: AlertTriangle,
  rule: SlidersHorizontal,
  schedule: Clock,
  search: Search,
  security: Shield,
  send: Send,
  settings: Settings,
  shield: Shield,
  show_chart: LineChart,
  speed: Activity,
  star: Star,
  storage: Database,
  support_agent: MessageSquare,
  swap_horiz: RefreshCw,
  sync: RefreshCw,
  target: Target,
  terminal: Terminal,
  timeline: Activity,
  trending_down: TrendingDown,
  trending_up: TrendingUp,
  tune: SlidersHorizontal,
  upload: Upload,
  verified: ShieldCheck,
  verified_user: ShieldCheck,
  visibility: Eye,
  vpn_key: KeyRound,
  wallet: Wallet,
  warning: AlertTriangle,
  webhook: Webhook,
  work: Briefcase,
  workspace_premium: Award,
};

/** Unified icon wrapper — maps legacy Material Symbol names to crisp Lucide icons. */
export function PortalIcon({
  name,
  className,
}: {
  name: string;
  className?: string;
  fill?: boolean;
  weight?: 100 | 200 | 300 | 400 | 500 | 600 | 700;
}) {
  const Icon = STITCH_ICON_MAP[name.toLowerCase().trim()] ?? Layers;
  const sizeClass = className?.includes("text-[28px]")
    ? "h-6 w-6"
    : className?.includes("text-[20px]")
      ? "h-4.5 w-4.5"
      : className?.includes("text-[13px]")
        ? "h-3.5 w-3.5"
        : "h-4 w-4";
  return (
    <Icon
      aria-hidden="true"
      className={cn("inline-block shrink-0", sizeClass, className)}
    />
  );
}

/* ──────────────────────────────────────────────────────────────── */
/* Surfaces — Unified with shadcn semantic design tokens             */
/* ──────────────────────────────────────────────────────────────── */

/** Stitch card — unified shadcn card surface with crisp border and depth. */
export function StitchCard({
  className,
  children,
  as: As = "div",
  interactive = false,
  ...rest
}: React.HTMLAttributes<HTMLElement> & { as?: React.ElementType; interactive?: boolean }) {
  return (
    <As
      className={cn(
        "rounded-xl border border-border/80 bg-card p-5 text-card-foreground shadow-sm",
        interactive && "cursor-pointer transition-all hover:border-primary/30 hover:shadow-md",
        className,
      )}
      {...rest}
    >
      {children}
    </As>
  );
}

/** Section header inside a stitch card: icon + title + optional right slot. */
export function StitchCardHeader({
  icon,
  title,
  description,
  right,
  className,
}: {
  icon?: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-3 pb-4", className)}>
      <div className="flex min-w-0 items-center gap-2.5">
        {icon ? (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <PortalIcon name={icon} className="h-4 w-4" />
          </span>
        ) : null}
        <div className="min-w-0 text-start">
          <h2 className="truncate text-base font-semibold tracking-tight text-foreground">{title}</h2>
          {description ? (
            <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{description}</p>
          ) : null}
        </div>
      </div>
      {right ? <div className="flex shrink-0 items-center gap-2">{right}</div> : null}
    </div>
  );
}

/** Page header block — unified icon tile + crisp title + subtitle. */
export function StitchPageHeader({
  icon,
  title,
  subtitle,
  chip,
  actions,
  className,
}: {
  icon: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  chip?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("flex flex-col justify-between gap-5 lg:flex-row lg:items-center", className)}>
      <div className="flex min-w-0 items-start gap-4">
        <div className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-primary/15 bg-primary/10 text-primary">
          <PortalIcon name={icon} className="h-5 w-5" />
        </div>
        <div className="min-w-0 text-start">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
              {title}
            </h1>
            {chip}
          </div>
          {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2.5">{actions}</div> : null}
    </section>
  );
}

/* ──────────────────────────────────────────────────────────────── */
/* KPI metric card — unified shadcn semantic tokens + tabular-nums   */
/* ──────────────────────────────────────────────────────────────── */

export function StitchKpi({
  label,
  value,
  delta,
  deltaLabel,
  hint,
  icon,
  tone = "default",
  href,
  onClick,
  className,
}: {
  label: string;
  value: React.ReactNode;
  delta?: string;
  deltaLabel?: string;
  hint?: React.ReactNode;
  icon?: string;
  tone?: "default" | "positive" | "negative" | "warning" | "info";
  href?: string;
  onClick?: () => void;
  className?: string;
}) {
  const deltaTone =
    tone === "positive" || delta?.startsWith("+")
      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
      : delta?.startsWith("-") || tone === "negative"
        ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
        : tone === "warning"
          ? "bg-amber-500/15 text-amber-800 dark:text-amber-300"
          : tone === "info"
            ? "bg-sky-500/15 text-sky-700 dark:text-sky-300"
            : "bg-muted text-muted-foreground";
  const Comp: React.ElementType = href ? "a" : onClick ? "button" : "div";
  return (
    <Comp
      href={href}
      onClick={onClick}
      className={cn(
        "group flex flex-col justify-between rounded-xl border border-border/80 bg-card p-5 text-start shadow-sm transition-all",
        (href || onClick) && "cursor-pointer hover:border-primary/30 hover:shadow-md",
        className,
      )}
      {...(onClick && Comp === "button" ? { type: "button" } : {})}
    >
      <div className="flex items-center justify-between gap-2 pb-3">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
        {delta || icon ? (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums",
              deltaTone,
            )}
          >
            {icon ? <PortalIcon name={icon} className="h-3 w-3" /> : null}
            {delta}
          </span>
        ) : null}
      </div>
      <div>
        <div className="text-2xl font-bold tracking-tight tabular-nums text-foreground transition-colors group-hover:text-primary lg:text-3xl">
          {value}
        </div>
        {hint ? (
          <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="truncate">{hint}</span>
            {href || onClick ? (
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-primary opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100 rtl:rotate-180" />
            ) : null}
          </div>
        ) : null}
      </div>
      {deltaLabel ? <span className="sr-only">{deltaLabel}</span> : null}
    </Comp>
  );
}

/** Small stat cell used inside detail pages (label + value + foot). */
export function StitchStat({
  label,
  value,
  foot,
  icon,
  valueClass,
  className,
}: {
  label: string;
  value: React.ReactNode;
  foot?: React.ReactNode;
  icon?: string;
  valueClass?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start shadow-sm",
        className,
      )}
    >
      <div className="mb-2 flex items-center justify-between text-muted-foreground">
        <span className="text-[10px] font-semibold uppercase tracking-wider">{label}</span>
        {icon ? <PortalIcon name={icon} className="h-4 w-4 text-primary/80" /> : null}
      </div>
      <div>
        <p className={cn("text-sm font-bold tabular-nums text-foreground", valueClass)}>{value}</p>
        {foot ? <p className="mt-1.5 text-[11px] font-medium text-primary">{foot}</p> : null}
      </div>
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────── */
/* Badges & pills                                                    */
/* ──────────────────────────────────────────────────────────────── */

export type StitchTone = "default" | "positive" | "negative" | "warning" | "info" | "muted";

const pillTone: Record<StitchTone, string> = {
  default: "bg-muted text-muted-foreground",
  positive: "bg-primary/10 text-primary",
  negative: "bg-destructive/15 text-destructive",
  warning: "bg-tt-fixed text-amber-700",
  info: "bg-muted text-muted-foreground",
  muted: "bg-muted/60 text-muted-foreground",
};

/** Semantic pill badge — maps UX tones onto stitch container colors. */
export function StitchPill({
  tone = "default",
  icon,
  children,
  className,
}: {
  tone?: StitchTone;
  icon?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      role="status"
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold",
        pillTone[tone],
        className,
      )}
    >
      {icon ? <PortalIcon name={icon} className="text-[13px]" /> : null}
      {children}
    </span>
  );
}

/** Mono chip — for IDs / hashes / machine values. */
export function StitchMonoChip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-semibold text-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Filter chip row — the platform-filter pattern from trading_overview. */
export function StitchFilterChips<T extends string>({
  options,
  value,
  onChange,
  className,
}: {
  options: { value: T; label: string; count?: number; dotClass?: string }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={cn("no-scrollbar flex items-center gap-2 overflow-x-auto pb-1", className)}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs shadow-sm transition-colors",
              active
                ? "bg-primary font-semibold text-primary-foreground"
                : "bg-muted/60 font-medium text-foreground hover:bg-muted",
            )}
          >
            {opt.dotClass ? <span className={cn("h-1.5 w-1.5 rounded-full", opt.dotClass)} /> : null}
            <span>{opt.label}</span>
            {opt.count !== undefined ? (
              <span className={cn("rounded-full px-1.5 text-[10px]", active ? "bg-black/10" : "text-muted-foreground")}>
                {opt.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────── */
/* Buttons — stitch surface buttons                                  */
/* ──────────────────────────────────────────────────────────────── */

export function StitchButton({
  children,
  icon,
  variant = "surface",
  className,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: string;
  variant?: "surface" | "primary" | "ghost" | "destructive" | "outline";
}) {
  const styles: Record<string, string> = {
    surface:
      "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground",
    primary:
      "bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm",
    ghost: "text-primary hover:bg-muted/60",
    destructive:
      "bg-destructive/40 text-destructive hover:bg-destructive/15",
    outline:
      "border border-border bg-card text-muted-foreground hover:bg-muted/60",
  };
  return (
    <Button
      className={cn(
        "h-9 gap-1.5 rounded-xl px-3.5 text-xs font-semibold",
        styles[variant],
        className,
      )}
      {...rest}
    >
      {icon ? <PortalIcon name={icon} className="text-[16px]" /> : null}
      {children}
    </Button>
  );
}

/* ──────────────────────────────────────────────────────────────── */
/* Timeline — vertical activity / audit / lifecycle pattern          */
/* ──────────────────────────────────────────────────────────────── */

export function StitchTimeline({
  items,
  className,
}: {
  items: {
    icon?: React.ReactNode;
    dotClass?: string;
    title: React.ReactNode;
    time?: React.ReactNode;
    body?: React.ReactNode;
    meta?: React.ReactNode;
  }[];
  className?: string;
}) {
  return (
    <div className={cn("relative flex flex-col", className)}>
      <div className="absolute bottom-3 start-3 top-3 z-0 w-0.5 bg-muted" />
      <div className="z-10 flex flex-col gap-5">
        {items.map((item, i) => (
          <div key={i} className="group flex items-start gap-3">
            <span
              className={cn(
                "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-card",
              )}
            >
              {item.icon ?? (
                <span className={cn("h-2.5 w-2.5 rounded-full", item.dotClass ?? "bg-primary")} />
              )}
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-xs font-bold text-foreground group-hover:text-primary transition-colors">
                  {item.title}
                </span>
                {item.time ? (
                  <span className="shrink-0 text-[11px] font-medium text-muted-foreground">{item.time}</span>
                ) : null}
              </div>
              {item.body ? (
                <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{item.body}</p>
              ) : null}
              {item.meta ? <div className="mt-1.5 flex items-center gap-2">{item.meta}</div> : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────── */
/* Stepper — lifecycle / wizard pattern                              */
/* ──────────────────────────────────────────────────────────────── */

export function StitchStepper({
  steps,
  className,
}: {
  steps: {
    label: string;
    time?: string;
    body?: React.ReactNode;
    state: "done" | "active" | "pending";
    badge?: React.ReactNode;
  }[];
  className?: string;
}) {
  return (
    <div className={cn("relative space-y-7 ps-6 before:absolute before:bottom-3 before:start-2.5 before:top-2 before:w-0.5 before:bg-primary/40", className)}>
      {steps.map((s, i) => (
        <div key={i} className="group relative">
          <div
            className={cn(
              "absolute -start-6 top-0 flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold shadow-sm",
              s.state === "done"
                ? "bg-primary text-primary-foreground"
                : s.state === "active"
                  ? "bg-amber-600 text-white"
                  : "bg-muted text-muted-foreground",
            )}
          >
            {s.state === "done" ? <Check className="h-3 w-3" /> : i + 1}
          </div>
          <div
            className={cn(
              "ms-2 rounded-xl p-4",
              s.state === "pending" ? "bg-muted/60" : "bg-muted/40 shadow-sm",
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={cn(
                  "text-xs font-bold uppercase tracking-wide",
                  s.state === "done" ? "text-foreground" : s.state === "active" ? "text-amber-700" : "text-muted-foreground",
                )}
              >
                {i + 1}. {s.label}
              </span>
              {s.time ? <span className="font-mono text-[11px] text-muted-foreground">{s.time}</span> : null}
            </div>
            {s.body ? <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{s.body}</p> : null}
            {s.badge ? <div className="mt-2.5 flex flex-wrap gap-2">{s.badge}</div> : null}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────── */
/* Attention strip — Action Required / Warnings / Info               */
/* ──────────────────────────────────────────────────────────────── */

export function StitchAttentionStrip({
  items,
  className,
}: {
  items: {
    tone: StitchTone;
    icon: string;
    label: string;
    detail: string;
    onClick?: () => void;
  }[];
  className?: string;
}) {
  const toneIcon: Record<StitchTone, string> = {
    positive: "bg-primary/10 text-primary",
    negative: "bg-destructive/15 text-destructive",
    warning: "bg-tt-fixed text-amber-700",
    info: "bg-muted text-muted-foreground",
    default: "bg-muted text-muted-foreground",
    muted: "bg-muted/60 text-muted-foreground",
  };
  return (
    <div className={cn("flex flex-wrap items-center gap-2 rounded-xl bg-muted/40 p-2.5 shadow-sm", className)}>
      <span className="px-1 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Needs attention</span>
      {items.length === 0 ? (
        <span className="px-1 text-xs text-muted-foreground">All clear — nothing requires action.</span>
      ) : (
        items.map((it, i) => (
          <button
            key={i}
            type="button"
            onClick={it.onClick}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition-shadow hover:shadow-sm",
              toneIcon[it.tone],
            )}
          >
            <PortalIcon name={it.icon} className="text-[14px]" />
            {it.label}
            <span className="font-mono text-[10px] opacity-70">{it.detail}</span>
          </button>
        ))
      )}
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────── */
/* Table — warm stitch table with uppercase micro headers            */
/* ──────────────────────────────────────────────────────────────── */

export function StitchTable<T>({
  columns,
  rows,
  onRowClick,
  emptyState,
  keyOf,
  className,
  pageSize,
}: {
  columns: {
    header: React.ReactNode;
    cell: (row: T) => React.ReactNode;
    className?: string;
    numeric?: boolean;
  }[];
  rows: T[];
  onRowClick?: (row: T) => void;
  emptyState?: React.ReactNode;
  keyOf: (row: T) => React.Key;
  className?: string;
  /** PRD §4.8.1 — when set, the table pages with Previous/Next controls. */
  pageSize?: number;
}) {
  // Pagination (PRD trader list "Previous/Next"). Optional so existing
  // call sites keep their unpaged behavior.
  const totalPages = pageSize ? Math.max(1, Math.ceil(rows.length / pageSize)) : 1;
  const [page, setPage] = React.useState(1);
  const pageSafe = Math.min(page, totalPages);
  const paged = pageSize ? rows.slice((pageSafe - 1) * pageSize, pageSafe * pageSize) : rows;

  return (
    <div className={cn("overflow-x-auto rounded-xl bg-muted/40", className)}>
      {rows.length === 0 && emptyState ? (
        <div className="p-8">{emptyState}</div>
      ) : (
        <>
          {/* Desktop table (>= 768px) */}
          <div className="hidden md:block">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="bg-muted/60 text-[11px] font-semibold uppercase tracking-wider text-foreground">
                  {columns.map((c, i) => (
                    <th
                      key={i}
                      className={cn(
                        "whitespace-nowrap px-3.5 py-3",
                        c.numeric && "text-end tabular-nums",
                        c.className,
                      )}
                    >
                      {c.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60 text-muted-foreground">
                {paged.map((row) => (
                  <tr
                    key={keyOf(row)}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={cn(
                      "transition-colors hover:bg-muted/30",
                      onRowClick && "cursor-pointer",
                    )}
                  >
                    {columns.map((c, i) => (
                      <td
                        key={i}
                        className={cn("px-3.5 py-3", c.numeric && "text-end tabular-nums", c.className)}
                      >
                        {c.cell(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile stacked card fallback (< 768px) */}
          <div className="flex flex-col gap-2.5 p-2.5 md:hidden">
            {paged.map((row) => (
              <div
                key={keyOf(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  "rounded-xl border border-border/80 bg-card p-3 shadow-xs transition-colors",
                  onRowClick && "cursor-pointer active:bg-muted/30",
                )}
              >
                <dl className="divide-y divide-border/40 text-xs">
                  {columns.map((c, i) => {
                    const hasLabel =
                      c.header !== null &&
                      c.header !== undefined &&
                      (typeof c.header !== "string" || c.header.trim().length > 0);
                    return (
                      <div
                        key={i}
                        className="flex items-center justify-between gap-3 py-1.5 first:pt-0 last:pb-0"
                      >
                        {hasLabel ? (
                          <dt className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            {c.header}
                          </dt>
                        ) : (
                          <dt className="sr-only">Action</dt>
                        )}
                        <dd
                          className={cn(
                            "min-w-0 text-end text-muted-foreground",
                            c.numeric && "tabular-nums font-medium",
                            !hasLabel && "ms-auto",
                          )}
                        >
                          {c.cell(row)}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
            ))}
          </div>
        </>
      )}
      {pageSize && rows.length > 0 && totalPages > 1 ? (
        <div className="flex items-center justify-between border-t border-border/60 px-3.5 py-2.5 text-xs text-muted-foreground">
          <span>
            Showing {(pageSafe - 1) * pageSize + 1}–{Math.min(pageSafe * pageSize, rows.length)} of {rows.length}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pageSafe <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-border px-2.5 py-1 font-semibold text-foreground transition-colors hover:bg-muted/60 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>
            <span className="font-medium text-foreground">
              {pageSafe} / {totalPages}
            </span>
            <button
              type="button"
              disabled={pageSafe >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-border px-2.5 py-1 font-semibold text-foreground transition-colors hover:bg-muted/60 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────── */
/* Sheets / dialogs — stitch-state wrappers                          */
/* ──────────────────────────────────────────────────────────────── */

export function StitchSheet({
  open,
  onOpenChange,
  title,
  description,
  icon,
  children,
  footer,
  wide = false,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  icon?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "max-h-[85vh] gap-0 overflow-hidden rounded-2xl bg-muted/40 p-0 sm:max-w-lg",
          wide && "sm:max-w-2xl",
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border bg-muted/40 px-6 py-4">
          <div className="flex items-center gap-3 min-w-0">
            {icon ? (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <PortalIcon name={icon} className="text-[18px]" />
              </span>
            ) : null}
            <div className="min-w-0">
              <h3 className="font-serif text-base font-bold text-foreground truncate">{title}</h3>
              {description ? (
                <p className="mt-0.5 truncate text-xs text-muted-foreground">{description}</p>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-[60vh] overflow-y-auto px-6 py-4">{children}</div>
        {footer ? (
          <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/40 px-6 py-3.5">
            {footer}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** Destructive confirmation — stitch AlertDialog pattern (UX §24). */
export function StitchConfirm({
  open,
  onOpenChange,
  icon = "warning",
  title,
  body,
  confirmLabel,
  onConfirm,
  destructive = true,
  children,
  requireReason = false,
  reasonPlaceholder = "Why is this action necessary? Recorded in the audit trail.",
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  icon?: string;
  title: string;
  body: React.ReactNode;
  confirmLabel: string;
  onConfirm: (reason: string) => void;
  destructive?: boolean;
  children?: React.ReactNode;
  /**
   * Require a typed reason before confirming (audit finding #1 — every
   * destructive action records why). The reason is passed to `onConfirm`
   * and is empty when `requireReason` is false.
   */
  requireReason?: boolean;
  reasonPlaceholder?: string;
}) {
  const [reason, setReason] = React.useState("");
  React.useEffect(() => {
    if (open) setReason("");
  }, [open]);
  const reasonOk = !requireReason || reason.trim().length >= 8;

  return (
    <StitchSheet
      open={open}
      onOpenChange={onOpenChange}
      icon={icon}
      title={title}
      footer={
        <>
          <StitchButton variant="surface" onClick={() => onOpenChange(false)}>
            Cancel
          </StitchButton>
          <StitchButton
            variant={destructive ? "destructive" : "primary"}
            disabled={!reasonOk}
            onClick={() => {
              if (!reasonOk) return;
              onConfirm(reason.trim());
              onOpenChange(false);
            }}
          >
            {confirmLabel}
          </StitchButton>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
        {requireReason ? (
          <label className="block space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
              Reason (required)
            </span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={reasonPlaceholder}
              aria-required="true"
              aria-invalid={reason.trim().length > 0 && reason.trim().length < 8}
              className="min-h-[72px] w-full rounded-xl border border-foreground/15 bg-muted/40 px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
            />
            {reason.trim().length > 0 && reason.trim().length < 8 ? (
              <span role="alert" className="block text-[11px] font-semibold text-destructive">
                Give a meaningful reason (at least 8 characters).
              </span>
            ) : (
              <span className="block text-[11px] text-muted-foreground">
                {reason.trim().length} characters — flows into the audit detail.
              </span>
            )}
          </label>
        ) : null}
        {children}
      </div>
    </StitchSheet>
  );
}

/* ──────────────────────────────────────────────────────────────── */
/* Empty states — explanatory (UX §30)                               */
/* ──────────────────────────────────────────────────────────────── */

export function StitchEmpty({
  icon = "inbox",
  title,
  body,
  action,
  className,
}: {
  icon?: string;
  title: string;
  body: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2 py-14 text-center", className)}>
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted/60 text-muted-foreground">
        <PortalIcon name={icon} className="text-[28px]" />
      </span>
      <h3 className="font-serif text-base font-bold text-foreground">{title}</h3>
      <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">{body}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────── */
/* Progress + meters                                                 */
/* ──────────────────────────────────────────────────────────────── */

export function StitchProgress({
  value,
  tone = "positive",
  className,
}: {
  value: number;
  tone?: StitchTone;
  className?: string;
}) {
  const bar: Record<StitchTone, string> = {
    positive: "bg-primary",
    negative: "bg-destructive",
    warning: "bg-amber-600",
    info: "bg-muted-foreground",
    default: "bg-primary",
    muted: "bg-muted-foreground",
  };
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)}>
      <div
        className={cn("h-full rounded-full transition-all", bar[tone])}
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  );
}

/** Segmented control — 7d/30d/90d style pill toggle. */
export function StitchSegmented<T extends string>({
  options,
  value,
  onChange,
  className,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={cn("inline-flex rounded-xl bg-muted/40 p-1 text-xs font-semibold text-muted-foreground", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-lg px-3 py-1.5 transition-colors",
            o.value === value ? "bg-primary text-primary-foreground shadow-sm" : "hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Info hint — contextual help popover (UX §33). */
export function StitchInfoHint({ text, className }: { text: string; className?: string }) {
  return (
    <span className={cn("group relative inline-flex", className)} tabIndex={0}>
      <Info className="h-3.5 w-3.5 cursor-help text-muted-foreground transition-colors hover:text-foreground" />
      <span className="pointer-events-none absolute bottom-full start-1/2 z-50 mb-1.5 w-56 -translate-x-1/2 rounded-lg bg-foreground px-3 py-2 text-[11px] font-medium leading-snug text-cream opacity-0 shadow-xl transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        {text}
      </span>
    </span>
  );
}

/** Detail row — label/value row used across detail pages. */
export function StitchDetailRow({
  label,
  value,
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 rounded-lg bg-muted/40 px-3 py-2 text-xs",
        className,
      )}
    >
      <span className="font-medium text-muted-foreground">{label}</span>
      <span className="truncate text-end font-semibold text-foreground">{value}</span>
    </div>
  );
}

/** Collapsible section card (Account Configuration pattern). */
export function StitchSection({
  icon,
  title,
  description,
  defaultOpen = false,
  children,
  className,
}: {
  icon?: string;
  title: string;
  description?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  return (
    <StitchCard className={cn("p-0", className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-start"
        aria-expanded={open}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          {icon ? (
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <PortalIcon name={icon} className="text-[18px]" />
            </span>
          ) : null}
          <span className="min-w-0">
            <span className="block font-serif text-sm font-bold text-foreground">{title}</span>
            {description ? (
              <span className="block text-xs text-muted-foreground">{description}</span>
            ) : null}
          </span>
        </span>
        <ChevronDown
          className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
        />
      </button>
      {open ? <div className="border-t border-border px-5 py-4">{children}</div> : null}
    </StitchCard>
  );
}

/** Breadcrumb sub-header — detail-page pattern (back link + trail). */
export function StitchSubHeader({
  back,
  trail,
  right,
}: {
  back?: { label: string; onClick?: () => void; href?: string };
  trail?: string[];
  right?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-muted/40 px-5 py-3 shadow-sm">
      <div className="flex flex-wrap items-center gap-3">
        {back ? (
          <a
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-primary transition-colors hover:bg-muted/60"
            href={back.href ?? "#"}
            onClick={(e) => {
              if (!back.href) e.preventDefault();
              back.onClick?.();
            }}
          >
            <PortalIcon name="arrow_back" className="text-[16px]" />
            {back.label}
          </a>
        ) : null}
        {back && trail ? <div className="h-4 w-px bg-border/60" /> : null}
        {trail ? (
          <nav className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            {trail.map((t, i) => (
              <React.Fragment key={i}>
                {i > 0 ? <span className="text-muted-foreground/60">/</span> : null}
                <span className={i === trail.length - 1 ? "text-foreground" : ""}>{t}</span>
              </React.Fragment>
            ))}
          </nav>
        ) : null}
      </div>
      {right ? <div className="flex flex-wrap items-center gap-3">{right}</div> : null}
    </div>
  );
}

/** Sticky bottom action bar — entity detail pattern. */
export function StitchActionBar({
  left,
  right,
  className,
}: {
  left?: React.ReactNode;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "sticky bottom-0 z-30 -mx-4 mt-2 flex flex-wrap items-center justify-between gap-4 border-t border-border bg-card/95 px-4 py-3 backdrop-blur-md md:-mx-6 md:px-6",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-3">{left}</div>
      <div className="flex flex-wrap items-center gap-2.5">{right}</div>
    </div>
  );
}

/** Explainable state badge — stitch wrapper with meaning (UX §17/§18). */
export function StitchStateBadge({
  state,
  meaning,
  tone = "default",
  className,
}: {
  state: string;
  meaning?: string;
  tone?: StitchTone;
  className?: string;
}) {
  return (
    <span title={meaning} className={cn("inline-flex", className)}>
      <StitchPill tone={tone} icon={tone === "negative" ? "error" : undefined}>
        {state}
      </StitchPill>
    </span>
  );
}

export { Badge };
