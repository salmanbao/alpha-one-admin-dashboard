"use client";

/**
 * CRM Module — pages.
 *
 *   1. CrmOverviewPage  — KPIs + pipeline bar chart
 *   2. CrmContactsPage  — DataTable of contacts with Stage/Owner filters + Create Contact dialog
 *   3. CrmPipelinePage  — Kanban board (5 columns, drag-and-drop, Lead Score badges,
 *                         KPI row, Lead Scoring Methodology card)
 *
 * The CrmContactSheet drawer (§27 — quick inspection + contextual actions) is
 * shared between CrmContactsPage and CrmPipelinePage. Both views store only
 * `selectedContactId` and derive the live contact from the reactive contact
 * store so edits (stage moves, Convert, Save Notes, Delete) never go stale.
 */

import { useEffect, useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { makeTermResolver } from "@/lib/platform/terminology";
import { hashStr, type CrmContact } from "@/lib/platform/mock-data";
import { updateCrmContact, deleteCrmContact, useCrmContacts } from "@/modules/crm/crm-store";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { formatCurrency } from "@/components/platform/status";
import { BarSeries } from "@/components/platform/charts";
import { LabelWithHelp } from "@/components/platform/contextual-help";
import {
  Users,
  UserPlus,
  CheckCircle2,
  Crown,
  UserMinus,
  Contact,
  GitBranch,
  Download,
  DollarSign,
  Activity,
  Briefcase,
  Trash2,
  Plus,
  UserCheck,
  Mail,
  Phone,
  MoreHorizontal,
  ArrowRight,
  TrendingUp,
  Award,
  Zap,
  X,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/hooks/use-toast";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

const STAGE_COLOR: Record<CrmContact["stage"], string> = {
  lead: "#94a3b8",
  qualified: "#0f766e",
  opportunity: "#f59e0b",
  customer: "#059669",
  churned: "#dc2626",
};

const KANBAN_STAGES: CrmContact["stage"][] = [
  "lead",
  "qualified",
  "opportunity",
  "customer",
  "churned",
];

const CONTACT_SOURCES = [
  "Organic",
  "Paid Search",
  "Affiliate",
  "Referral",
  "Discord",
  "Outbound",
] as const;

/* ------------------------------------------------------------------ */
/* Persisted follow-up tasks & newly created contacts (inline keys)    */
/* ------------------------------------------------------------------ */

interface ContactTask {
  id: string;
  title: string;
  dueDate: string;
  priority: "low" | "medium" | "high";
  done: boolean;
}

function loadTasksMap(): Record<string, ContactTask[]> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem("pfaas:demo:crm-contact-tasks");
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, ContactTask[]>)
      : {};
  } catch {
    return {};
  }
}

function saveContactTasks(tenantId: string, contactId: string, tasks: ContactTask[]): void {
  if (typeof window === "undefined") return;
  try {
    const map = loadTasksMap();
    map[`${tenantId}:${contactId}`] = tasks;
    window.localStorage.setItem("pfaas:demo:crm-contact-tasks", JSON.stringify(map));
  } catch {
    /* ignore storage quota errors */
  }
}

function readContactTasks(tenantId: string, contactId: string): ContactTask[] {
  const map = loadTasksMap();
  const list = map[`${tenantId}:${contactId}`];
  return Array.isArray(list) ? list : [];
}

// Reactive local layer for operator-created contacts (merged with useCrmContacts)
const createdListeners = new Set<() => void>();

function loadCreatedContacts(): CrmContact[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem("pfaas:demo:crm-created-contacts");
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as CrmContact[]) : [];
  } catch {
    return [];
  }
}

function saveCreatedContacts(list: CrmContact[]): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem("pfaas:demo:crm-created-contacts", JSON.stringify(list));
    } catch {
      /* ignore */
    }
  }
  createdListeners.forEach((l) => l());
}

function addCreatedContact(contact: CrmContact): void {
  const current = loadCreatedContacts();
  saveCreatedContacts([contact, ...current]);
}

function patchEffectiveContact(
  tenantId: string,
  contactId: string,
  patch: Partial<CrmContact>,
): void {
  const created = loadCreatedContacts();
  const idx = created.findIndex((c) => c.id === contactId && c.tenantId === tenantId);
  if (idx >= 0) {
    const next = created.map((c, i) => (i === idx ? { ...c, ...patch } : c));
    saveCreatedContacts(next);
    return;
  }
  updateCrmContact(tenantId, contactId, patch);
}

function removeEffectiveContact(tenantId: string, contactId: string): void {
  const created = loadCreatedContacts();
  if (created.some((c) => c.id === contactId && c.tenantId === tenantId)) {
    saveCreatedContacts(created.filter((c) => !(c.id === contactId && c.tenantId === tenantId)));
    return;
  }
  deleteCrmContact(tenantId, contactId);
}

function useEffectiveCrmContacts(tenantId: string): CrmContact[] {
  const baseContacts = useCrmContacts(tenantId);
  const [createdTick, setCreatedTick] = useState(0);

  useEffect(() => {
    const listener = () => setCreatedTick((v) => v + 1);
    createdListeners.add(listener);
    return () => {
      createdListeners.delete(listener);
    };
  }, []);

  return useMemo(() => {
    void createdTick;
    const custom = loadCreatedContacts().filter(
      (c) => tenantId === "platform" || c.tenantId === tenantId,
    );
    return [...custom, ...baseContacts];
  }, [baseContacts, tenantId, createdTick]);
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const hours = Math.floor(diff / (1000 * 60 * 60));
  if (hours < 1) return "just now";
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}

interface ActivityEntry {
  label: string;
  detail: string;
  timestamp: string;
  icon: "join" | "email" | "click" | "demo" | "deal";
}

const ACTIVITY_TEMPLATES: Omit<ActivityEntry, "timestamp">[] = [
  { label: "Joined via landing page", detail: "Organic search — 'prop firm challenge' campaign", icon: "join" },
  { label: "Opened email campaign", detail: "Challenge promotion — opened 3 times", icon: "email" },
  { label: "Clicked affiliate link", detail: "Affiliate code 'BONUS50' applied at checkout", icon: "click" },
  { label: "Requested demo", detail: "Booked a 15-minute onboarding call with Sarah", icon: "demo" },
  { label: "Deal moved to opportunity", detail: "100k challenge — awaiting first deposit", icon: "deal" },
];

function activityFor(c: CrmContact): ActivityEntry[] {
  const seed = hashStr(c.id);
  const count = 3 + (seed % 3);
  const created = new Date(c.lastInteraction).getTime();
  const out: ActivityEntry[] = [];
  for (let i = 0; i < count; i++) {
    const tpl = ACTIVITY_TEMPLATES[(seed + i) % ACTIVITY_TEMPLATES.length];
    const ts = new Date(created - i * 86_400_000).toISOString();
    out.push({ ...tpl, timestamp: ts });
  }
  return out;
}

interface MockDeal {
  id: string;
  name: string;
  amount: number;
  stage: "qualified" | "negotiation" | "closed-won" | "closed-lost";
}

const DEAL_NAMES = ["100k Challenge", "50k Reset Bundle", "Affiliate Boost Pack", "Annual Pro Tier"];

function dealsFor(c: CrmContact): MockDeal[] {
  const seed = hashStr(c.id);
  if (c.stage === "lead" || c.stage === "churned") return [];
  const count = (seed % 3) + 1;
  const out: MockDeal[] = [];
  for (let i = 0; i < count; i++) {
    const stages: MockDeal["stage"][] = ["qualified", "negotiation", "closed-won", "closed-lost"];
    out.push({
      id: `deal-${c.id}-${i}`,
      name: DEAL_NAMES[(seed + i) % DEAL_NAMES.length],
      amount: 500 + ((seed >>> (i + 1)) % 8) * 500,
      stage: c.stage === "customer" ? "closed-won" : stages[(seed >>> (i + 2)) % stages.length],
    });
  }
  return out;
}

const DEAL_STAGE_COLOR: Record<MockDeal["stage"], string> = {
  qualified: "#94a3b8",
  negotiation: "#f59e0b",
  "closed-won": "#059669",
  "closed-lost": "#dc2626",
};

const ACTIVITY_ICON = {
  join: UserPlus,
  email: Mail,
  click: Activity,
  demo: Phone,
  deal: Briefcase,
} as const;

function computeLeadScore(contact: CrmContact): number {
  let score = 50;
  if (contact.value && contact.value > 5000) score += 20;
  if (contact.value && contact.value > 15000) score += 10;
  const src = (contact.source ?? "").toLowerCase();
  if (src === "referral" || src === "affiliate") score += 15;
  if (contact.lastInteraction) {
    const daysSince =
      (Date.now() - new Date(contact.lastInteraction).getTime()) /
      (1000 * 60 * 60 * 24);
    if (daysSince < 3) score += 15;
    else if (daysSince < 7) score += 8;
    else if (daysSince > 30) score -= 10;
  }
  if (dealsFor(contact).length > 0) score += 12;
  return Math.max(0, Math.min(100, score));
}

type LeadScoreTone = "hot" | "warm" | "cold";

function leadScoreTone(score: number): LeadScoreTone {
  if (score >= 80) return "hot";
  if (score >= 50) return "warm";
  return "cold";
}

const LEAD_SCORE_TONE_CLASS: Record<LeadScoreTone, string> = {
  hot: "text-emerald-700 dark:text-emerald-400",
  warm: "text-amber-700 dark:text-amber-400",
  cold: "text-rose-700 dark:text-rose-400",
};

const LEAD_SCORE_TONE_LABEL: Record<LeadScoreTone, string> = {
  hot: "Hot",
  warm: "Warm",
  cold: "Cold",
};

function LeadScoreCard({
  contact,
  className,
}: {
  contact: CrmContact;
  className?: string;
}) {
  const score = computeLeadScore(contact);
  const tone = leadScoreTone(score);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-medium",
        LEAD_SCORE_TONE_CLASS[tone],
        className,
      )}
      title={`Lead score ${score}/100 — ${LEAD_SCORE_TONE_LABEL[tone]}`}
    >
      <Zap className="h-3 w-3 shrink-0" />
      <span className="font-mono font-semibold tabular-nums">{score}</span>
      <span className="opacity-85">· {LEAD_SCORE_TONE_LABEL[tone]}</span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Create Contact Dialog                                               */
/* ------------------------------------------------------------------ */

function CreateContactDialog({
  open,
  onOpenChange,
  tenantId,
  defaultOwner,
  owners,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  tenantId: string;
  defaultOwner: string;
  owners: string[];
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [source, setSource] = useState<string>("Organic");
  const [stage, setStage] = useState<CrmContact["stage"]>("lead");
  const [owner, setOwner] = useState(defaultOwner);
  const [value, setValue] = useState("549");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  const ownerOptions = useMemo(() => {
    const set = new Set<string>([...owners, defaultOwner].filter(Boolean));
    return [...set];
  }, [owners, defaultOwner]);

  const reset = () => {
    setName("");
    setEmail("");
    setPhone("");
    setSource("Organic");
    setStage("lead");
    setOwner(defaultOwner);
    setValue("549");
    setNotes("");
    setError(null);
  };

  const handleSubmit = () => {
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (!trimmedName) {
      setError("Full name is required.");
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setError("A valid email address is required.");
      return;
    }
    const numValue = Number(value);
    if (!Number.isFinite(numValue) || numValue < 0) {
      setError("Pipeline value must be 0 or greater.");
      return;
    }

    const created: CrmContact = {
      id: `cnt-${Date.now().toString(36)}`,
      tenantId,
      name: trimmedName,
      email: trimmedEmail,
      phone: phone.trim() || undefined,
      source,
      stage,
      owner: owner.trim() || defaultOwner,
      value: Math.round(numValue),
      lastInteraction: new Date().toISOString(),
      notes: notes.trim(),
    };

    addCreatedContact(created);
    recordAudit({
      action: "crm.contact.create",
      entity: "crm-contact",
      entityId: created.id,
      summary: `Created CRM contact ${created.name} (${created.email}) in stage ${created.stage}.`,
      module: "crm",
      severity: "info",
      tenantId,
    });
    toast({
      title: "Contact created",
      description: `${created.name} added to ${created.stage} (${created.owner}).`,
    });
    reset();
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-primary" /> New CRM Contact
          </DialogTitle>
          <DialogDescription>
            Add a trader lead or partner contact directly into the CRM pipeline.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-1">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="crm-new-name" className="text-xs">
                Full name <span className="text-destructive">*</span>
              </Label>
              <Input
                id="crm-new-name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. Nadia Al-Mansoor"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="crm-new-email" className="text-xs">
                Email <span className="text-destructive">*</span>
              </Label>
              <Input
                id="crm-new-email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError(null);
                }}
                placeholder="nadia@trader.io"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="crm-new-phone" className="text-xs">
                Phone / WhatsApp
              </Label>
              <Input
                id="crm-new-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+971 50 123 4567"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="crm-new-value" className="text-xs">
                Pipeline value
              </Label>
              <Input
                id="crm-new-value"
                type="number"
                min={0}
                value={value}
                onChange={(e) => {
                  setValue(e.target.value);
                  setError(null);
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="crm-new-stage" className="text-xs">
                Stage
              </Label>
              <Select
                value={stage}
                onValueChange={(v) => setStage(v as CrmContact["stage"])}
              >
                <SelectTrigger id="crm-new-stage">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {KANBAN_STAGES.map((s) => (
                    <SelectItem key={s} value={s} className="capitalize">
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="crm-new-source" className="text-xs">
                Source
              </Label>
              <Select value={source} onValueChange={setSource}>
                <SelectTrigger id="crm-new-source">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CONTACT_SOURCES.map((src) => (
                    <SelectItem key={src} value={src}>
                      {src}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="crm-new-owner" className="text-xs">
                Owner
              </Label>
              <Select value={owner} onValueChange={setOwner}>
                <SelectTrigger id="crm-new-owner">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ownerOptions.map((o) => (
                    <SelectItem key={o} value={o}>
                      {o}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="crm-new-notes" className="text-xs">
              Initial notes
            </Label>
            <Textarea
              id="crm-new-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Interested in $100K 2-Step Pro evaluation"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive"
            >
              {error}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSubmit}>
            <Plus className="me-1 h-3.5 w-3.5" /> Create Contact
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Shared Contact Sheet drawer (§27)                                  */
/* ------------------------------------------------------------------ */

function CrmContactSheet({
  contact,
  onClose,
}: {
  contact: CrmContact | null;
  onClose: () => void;
}) {
  const { runtime } = usePlatform();
  const currency = runtime.tenant?.currency ?? "USD";

  return (
    <Sheet
      open={!!contact}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent className="sm:max-w-[600px] overflow-y-auto" side="right">
        {contact && (
          <CrmContactSheetBody
            key={contact.id}
            contact={contact}
            currency={currency}
            onClose={onClose}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function CrmContactSheetBody({
  contact,
  currency,
  onClose,
}: {
  contact: CrmContact;
  currency: string;
  onClose: () => void;
}) {
  const { runtime, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const canUpdateCrm = hasPermission(user, "crm.update");
  const [notes, setNotes] = useState(contact.notes ?? "");

  const activity = useMemo(() => activityFor(contact), [contact]);
  const deals = useMemo(() => dealsFor(contact), [contact]);

  // Persisted follow-up tasks per tenant + contact
  const [tasks, setTasks] = useState<ContactTask[]>(() =>
    readContactTasks(tid, contact.id),
  );
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDue, setTaskDue] = useState(() =>
    new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10),
  );
  const [taskPriority, setTaskPriority] = useState<"low" | "medium" | "high">("medium");

  const updateTasks = (updater: (prev: ContactTask[]) => ContactTask[]) => {
    setTasks((prev) => {
      const next = updater(prev);
      saveContactTasks(tid, contact.id, next);
      return next;
    });
  };

  const handleAddTask = () => {
    const trimmed = taskTitle.trim();
    if (!trimmed) return;
    updateTasks((prev) => [
      {
        id: `tsk-${Date.now()}`,
        title: trimmed,
        dueDate: taskDue,
        priority: taskPriority,
        done: false,
      },
      ...prev,
    ]);
    setTaskTitle("");
    setTaskPriority("medium");
    setTaskDialogOpen(false);
    recordAudit({
      action: "crm.task.create",
      entity: "crm-contact",
      entityId: contact.id,
      summary: `Scheduled follow-up task "${trimmed}" for ${contact.name} (due ${taskDue}).`,
      module: "crm",
      severity: "info",
      tenantId: tid,
    });
    toast({
      title: "Follow-up task created",
      description: `Scheduled "${trimmed}" for ${contact.name} (due ${taskDue}).`,
    });
  };

  const openTaskCount = tasks.filter((t) => !t.done).length;

  return (
    <div className="flex h-full flex-col">
      <SheetHeader>
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar className="h-10 w-10 shrink-0">
              <AvatarFallback className="bg-muted text-foreground text-xs">
                {contact.name
                  .split(" ")
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join("")
                  .toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <SheetTitle className="text-lg truncate">{contact.name}</SheetTitle>
              <SheetDescription className="mt-1 truncate">
                {contact.email}
              </SheetDescription>
            </div>
          </div>
          <Badge
            variant="outline"
            className="capitalize shrink-0"
            style={{
              color: STAGE_COLOR[contact.stage],
              borderColor: STAGE_COLOR[contact.stage],
            }}
          >
            {contact.stage}
          </Badge>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
          <span>
            Source: <span className="font-medium text-foreground">{contact.source}</span>
          </span>
          <span>
            Owner: <span className="font-medium text-foreground">{contact.owner}</span>
          </span>
          {contact.phone && (
            <span>
              Phone: <span className="font-medium text-foreground tabular-nums">{contact.phone}</span>
            </span>
          )}
        </div>
      </SheetHeader>

      {/* KPI strip */}
      <div className="grid grid-cols-3 gap-2 px-4 py-3">
        <div className="rounded-lg border p-2 text-center">
          <DollarSign className="h-3 w-3 mx-auto text-emerald-600 mb-1" />
          <div className="text-[10px] text-muted-foreground">Pipeline Value</div>
          <div className="text-xs font-semibold tabular-nums truncate">
            {formatCurrency(contact.value, currency)}
          </div>
        </div>
        <div className="rounded-lg border p-2 text-center">
          <Activity className="h-3 w-3 mx-auto text-amber-600 mb-1" />
          <div className="text-[10px] text-muted-foreground">Last Contact</div>
          <div className="text-xs font-medium">{relativeTime(contact.lastInteraction)}</div>
        </div>
        <div className="rounded-lg border p-2 text-center">
          <Briefcase className="h-3 w-3 mx-auto text-rose-600 mb-1" />
          <div className="text-[10px] text-muted-foreground">Deals</div>
          <div className="text-xs font-medium">{deals.length}</div>
        </div>
      </div>

      {/* Lead score row */}
      <div className="flex items-center justify-between gap-2 px-4 pb-2">
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
          Lead Score
        </span>
        <LeadScoreCard contact={contact} />
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-4">
        {/* Activity timeline */}
        <div>
          <h4 className="text-sm font-medium mb-2">Activity Timeline</h4>
          <ol className="space-y-3 border-s border-border ps-4">
            {activity.map((e, i) => {
              const Icon = ACTIVITY_ICON[e.icon];
              return (
                <li key={i} className="relative">
                  <span className="absolute -start-[21px] top-0.5 flex h-3 w-3 items-center justify-center rounded-full border border-border bg-background">
                    <Icon className="h-2 w-2 text-muted-foreground" />
                  </span>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground">{e.label}</span>
                    <span className="text-[10px] text-muted-foreground shrink-0">
                      {relativeTime(e.timestamp)}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">{e.detail}</p>
                </li>
              );
            })}
          </ol>
        </div>

        <Separator />

        {/* Deal list */}
        <div>
          <h4 className="text-sm font-medium mb-2">Deals ({deals.length})</h4>
          {deals.length === 0 ? (
            <div className="rounded-md border border-dashed bg-muted/20 p-3 text-center">
              <p className="text-xs text-muted-foreground">
                No deals yet — convert this contact to start a challenge.
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {deals.map((d) => (
                <li
                  key={d.id}
                  className="flex items-center justify-between rounded-md border p-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-foreground truncate">{d.name}</p>
                    <p className="text-[10px] text-muted-foreground font-mono">{d.id}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-semibold">
                      {formatCurrency(d.amount, currency)}
                    </span>
                    <Badge
                      variant="outline"
                      className="text-[10px] capitalize"
                      style={{
                        color: DEAL_STAGE_COLOR[d.stage],
                        borderColor: DEAL_STAGE_COLOR[d.stage],
                      }}
                    >
                      {d.stage.replace("-", " ")}
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <Separator />

        {/* Notes */}
        <div>
          <h4 className="text-sm font-medium mb-2">Notes</h4>
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            readOnly={!canUpdateCrm}
            placeholder={canUpdateCrm ? "Add notes about this contact..." : "No notes recorded."}
            className="min-h-[80px]"
            aria-label="Contact notes"
          />
          {canUpdateCrm ? (
            <div className="flex justify-end mt-2">
              <Button
                size="sm"
                variant="outline"
                className="whitespace-nowrap"
                disabled={notes === (contact.notes ?? "")}
                onClick={() => {
                  patchEffectiveContact(tid, contact.id, { notes });
                  toast({
                    title: "Notes saved",
                    description: `Notes updated for ${contact.name}.`,
                  });
                }}
              >
                Save Notes
              </Button>
            </div>
          ) : null}
        </div>

        {/* Persisted Follow-up Tasks */}
        <Separator />
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h4 className="text-sm font-medium tabular-nums">
              Follow-up Tasks ({openTaskCount} open / {tasks.length} total)
            </h4>
            {canUpdateCrm ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-6 whitespace-nowrap px-2 text-xs"
                onClick={() => setTaskDialogOpen(true)}
              >
                <Plus className="me-1 h-3 w-3" /> Add
              </Button>
            ) : null}
          </div>
          {tasks.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No follow-up tasks scheduled for this contact.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {tasks.map((t) => (
                <li
                  key={t.id}
                  className="flex items-center justify-between gap-2 rounded-md border p-2 text-xs"
                >
                  <label className={cn("flex items-center gap-2 min-w-0", canUpdateCrm && "cursor-pointer")}>
                    <input
                      type="checkbox"
                      checked={t.done}
                      disabled={!canUpdateCrm}
                      onChange={() =>
                        updateTasks((prev) =>
                          prev.map((item) =>
                            item.id === t.id ? { ...item, done: !item.done } : item,
                          ),
                        )
                      }
                    />
                    <span
                      className={
                        t.done
                          ? "line-through text-muted-foreground truncate"
                          : "font-medium truncate"
                      }
                    >
                      {t.title}
                    </span>
                  </label>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-medium capitalize text-muted-foreground">
                      {t.priority}
                    </span>
                    <span className="text-[10px] text-muted-foreground tabular-nums">
                      {t.dueDate}
                    </span>
                    {canUpdateCrm ? (
                      <button
                        type="button"
                        aria-label={`Delete task ${t.title}`}
                        className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                        onClick={() =>
                          updateTasks((prev) => prev.filter((item) => item.id !== t.id))
                        }
                      >
                        <X className="h-3 w-3" />
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {canUpdateCrm ? (
        <SheetFooter className="mt-auto flex-row gap-2 border-t pt-4">
          <Button
            variant="default"
            size="sm"
            className="whitespace-nowrap"
            disabled={contact.stage === "customer"}
            onClick={() => {
              patchEffectiveContact(tid, contact.id, {
                stage: "customer",
                lastInteraction: new Date().toISOString(),
              });
              recordAudit({
                action: "crm.contact.convert",
                entity: "crm-contact",
                entityId: contact.id,
                summary: `Converted ${contact.name} to customer stage.`,
                module: "crm",
                severity: "info",
                tenantId: tid,
              });
              toast({
                title: "Converted to Customer",
                description: `${contact.name} moved to the customer stage.`,
              });
            }}
          >
            <UserCheck className="h-3 w-3" />{" "}
            {contact.stage === "customer" ? "Converted" : "Convert to Customer"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="whitespace-nowrap"
            onClick={() => setTaskDialogOpen(true)}
          >
            <Plus className="h-3 w-3" /> Add Task
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="whitespace-nowrap text-rose-600 hover:text-rose-700"
              >
                <Trash2 className="h-3 w-3" /> Delete
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this contact?</AlertDialogTitle>
                <AlertDialogDescription>
                  You are about to permanently delete {contact.name} ({contact.email}).
                </AlertDialogDescription>
                <div className="rounded-md border border-rose-500/20 bg-rose-50 p-2 text-xs text-rose-700 dark:bg-rose-950/30 dark:text-rose-400">
                  <span className="font-medium">Consequence:</span> The contact record, notes,
                  and deal associations will be removed. This action is irreversible and will
                  be logged in the audit trail.
                </div>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => {
                    removeEffectiveContact(tid, contact.id);
                    recordAudit({
                      action: "crm.contact.delete",
                      entity: "crm-contact",
                      entityId: contact.id,
                      summary: `Deleted CRM contact ${contact.name} (${contact.email}).`,
                      module: "crm",
                      severity: "warning",
                      tenantId: tid,
                    });
                    toast({
                      title: "Contact deleted",
                      description: `${contact.name} has been removed.`,
                      variant: "destructive",
                    });
                    onClose();
                  }}
                  className="bg-rose-600 text-white hover:bg-rose-700"
                >
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </SheetFooter>
      ) : null}

      <Dialog open={taskDialogOpen} onOpenChange={setTaskDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Follow-Up Task</DialogTitle>
            <DialogDescription>
              Schedule a persisted follow-up action for {contact.name}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="crm-task-title">Task description</Label>
              <Input
                id="crm-task-title"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="e.g. Send 100K challenge discount code"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="crm-task-due">Due date</Label>
                <Input
                  id="crm-task-due"
                  type="date"
                  value={taskDue}
                  onChange={(e) => setTaskDue(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="crm-task-priority">Priority</Label>
                <Select
                  value={taskPriority}
                  onValueChange={(v) => setTaskPriority(v as "low" | "medium" | "high")}
                >
                  <SelectTrigger id="crm-task-priority">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTaskDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAddTask} disabled={!taskTitle.trim()}>
              Create Task
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Pages                                                               */
/* ------------------------------------------------------------------ */

export function CrmOverviewPage() {
  const { runtime, tenant, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canUpdateCrm = hasPermission(user, "crm.update");
  const contacts = useEffectiveCrmContacts(tid);
  const [createOpen, setCreateOpen] = useState(false);

  const totalCount = contacts.length;
  const leads = contacts.filter((c) => c.stage === "lead").length;
  const qualified = contacts.filter((c) => c.stage === "qualified").length;
  const customers = contacts.filter((c) => c.stage === "customer").length;
  const churned = contacts.filter((c) => c.stage === "churned").length;
  const pipelineValue = contacts
    .filter((c) => c.stage !== "churned")
    .reduce((s, c) => s + c.value, 0);

  const pct = (n: number) => (totalCount > 0 ? `${Math.round((n / totalCount) * 100)}%` : "0%");
  const distinctOwners = useMemo(
    () => [...new Set(contacts.map((c) => c.owner).filter(Boolean))],
    [contacts],
  );

  const stages = ["lead", "qualified", "opportunity", "customer", "churned"] as const;
  const pipelineData = stages.map((stage) => ({
    name: stage,
    value: contacts.filter((c) => c.stage === stage).length,
  }));

  const handleExport = () => {
    exportToCsv(
      contacts,
      [
        { key: "name", header: "Name", value: (c) => c.name },
        { key: "email", header: "Email", value: (c) => c.email },
        { key: "phone", header: "Phone", value: (c) => c.phone ?? "" },
        { key: "source", header: "Source", value: (c) => c.source },
        { key: "stage", header: "Stage", value: (c) => c.stage },
        { key: "owner", header: "Owner", value: (c) => c.owner },
        { key: "value", header: "Value", value: (c) => c.value },
        { key: "lastInteraction", header: "Last Interaction", value: (c) => c.lastInteraction },
      ],
      `crm-contacts-${Date.now()}.csv`,
    );
  };

  return (
    <Page>
      <PageHeader
        title="CRM"
        description={`Contacts, leads, and pipeline for ${tenant.branding.name}.`}
        icon={Contact}
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={handleExport}>
              <Download className="me-1 h-4 w-4" /> Export
            </Button>
            {canUpdateCrm ? (
              <Button size="sm" className="whitespace-nowrap" onClick={() => setCreateOpen(true)}>
                <Plus className="me-1 h-4 w-4" /> New Contact
              </Button>
            ) : null}
          </div>
        }
      />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard
            label="Total Contacts"
            value={totalCount}
            deltaLabel={`${distinctOwners.length} owners`}
            icon={Users}
            tone="positive"
          />
          <MetricCard
            label="Leads"
            value={leads}
            deltaLabel={`${pct(leads)} of total`}
            icon={UserPlus}
          />
          <MetricCard
            label="Qualified"
            value={qualified}
            deltaLabel={`${pct(qualified)} of total`}
            icon={CheckCircle2}
            tone="positive"
          />
          <MetricCard
            label="Customers"
            value={customers}
            deltaLabel={`${pct(customers)} conversion`}
            icon={Crown}
            tone="positive"
          />
          <MetricCard
            label="Churned"
            value={churned}
            deltaLabel={`${pct(churned)} of total`}
            icon={UserMinus}
            tone={churned > 0 ? "negative" : "default"}
          />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-lg border bg-card p-4">
            <p className="mb-2 text-sm font-medium">Pipeline by Stage</p>
            <BarSeries data={pipelineData} xKey="name" yKey="value" color="#0f766e" />
          </div>
          <div className="rounded-lg border bg-card p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-sm font-medium">Pipeline Value</p>
              <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
                {formatCurrency(pipelineValue, currency)}
              </span>
            </div>
            <div className="flex flex-col gap-3 pt-2">
              {stages.map((stage) => {
                const count = contacts.filter((c) => c.stage === stage).length;
                const value = contacts
                  .filter((c) => c.stage === stage)
                  .reduce((s, c) => s + c.value, 0);
                const total = contacts.length || 1;
                return (
                  <div key={stage} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="capitalize text-muted-foreground">{stage}</span>
                      <span className="font-medium text-foreground tabular-nums">
                        {count} · {formatCurrency(value, currency)}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${(count / total) * 100}%`,
                          background: STAGE_COLOR[stage],
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </PageContent>

      <CreateContactDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        tenantId={tid}
        defaultOwner={user?.name ?? "Sarah Chen"}
        owners={distinctOwners}
      />
    </Page>
  );
}

export function CrmContactsPage() {
  const { runtime, tenant, user, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canUpdateCrm = hasPermission(user, "crm.update");
  const canImportTraders = hasPermission(user, "account.write");
  const contacts = useEffectiveCrmContacts(tid);

  // Store ID only — derive live contact from store so drawer never displays stale snapshots
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [stageFilter, setStageFilter] = useState<"all" | CrmContact["stage"]>("all");
  const [ownerFilter, setOwnerFilter] = useState<string>("all");
  const [createOpen, setCreateOpen] = useState(false);

  const selectedContact = useMemo(
    () => (selectedContactId ? contacts.find((c) => c.id === selectedContactId) ?? null : null),
    [contacts, selectedContactId],
  );

  const owners = useMemo(
    () => [...new Set(contacts.map((c) => c.owner).filter(Boolean))].sort(),
    [contacts],
  );

  const filteredContacts = useMemo(() => {
    return contacts.filter((c) => {
      if (stageFilter !== "all" && c.stage !== stageFilter) return false;
      if (ownerFilter !== "all" && c.owner !== ownerFilter) return false;
      return true;
    });
  }, [contacts, stageFilter, ownerFilter]);

  const hasFilters = stageFilter !== "all" || ownerFilter !== "all";

  const columns: Column<CrmContact>[] = [
    {
      key: "name",
      header: "Name",
      cell: (c) => <span className="font-medium">{c.name}</span>,
      sortValue: (c) => c.name,
    },
    {
      key: "email",
      header: "Email",
      cell: (c) => <span className="text-xs text-muted-foreground">{c.email}</span>,
      sortValue: (c) => c.email,
    },
    { key: "source", header: "Source", cell: (c) => c.source, sortValue: (c) => c.source },
    {
      key: "stage",
      header: "Stage",
      cell: (c) => (
        <Badge
          variant="outline"
          className="capitalize"
          style={{ color: STAGE_COLOR[c.stage], borderColor: STAGE_COLOR[c.stage] }}
        >
          {c.stage}
        </Badge>
      ),
      sortValue: (c) => c.stage,
    },
    { key: "owner", header: "Owner", cell: (c) => c.owner, sortValue: (c) => c.owner },
    {
      key: "value",
      header: "Value",
      cell: (c) => <span className="font-semibold tabular-nums">{formatCurrency(c.value, currency)}</span>,
      sortValue: (c) => c.value,
    },
    {
      key: "lastInteraction",
      header: "Last Interaction",
      cell: (c) => (
        <span className="text-xs text-muted-foreground tabular-nums">
          {new Date(c.lastInteraction).toLocaleDateString()}
        </span>
      ),
      sortValue: (c) => c.lastInteraction,
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Contacts"
        description={`All CRM contacts for ${tenant.branding.name}.`}
        icon={Users}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canImportTraders ? (
              <Button
                size="sm"
                variant="outline"
                className="whitespace-nowrap"
                onClick={() => navigate("tenant-migration-center")}
              >
                <Upload className="me-1 h-4 w-4" /> Import Traders
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              className="whitespace-nowrap"
              onClick={() =>
                exportToCsv(
                  filteredContacts,
                  [
                    { key: "name", header: "Name", value: (c) => c.name },
                    { key: "email", header: "Email", value: (c) => c.email },
                    { key: "source", header: "Source", value: (c) => c.source },
                    { key: "stage", header: "Stage", value: (c) => c.stage },
                    { key: "owner", header: "Owner", value: (c) => c.owner },
                    { key: "value", header: "Value", value: (c) => c.value },
                    { key: "lastInteraction", header: "Last Interaction", value: (c) => c.lastInteraction },
                  ],
                  `crm-contacts-${new Date().toISOString().slice(0, 10)}.csv`,
                  { auditModule: "crm", auditSummary: `Exported ${filteredContacts.length} CRM contacts` },
                )
              }
            >
              <Download className="me-1 h-4 w-4" /> Export CSV
            </Button>
            {canUpdateCrm ? (
              <Button size="sm" className="whitespace-nowrap" onClick={() => setCreateOpen(true)}>
                <Plus className="me-1 h-4 w-4" /> New Contact
              </Button>
            ) : null}
          </div>
        }
      />
      <PageContent>
        <div className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium tabular-nums">
              Contacts ({filteredContacts.length}
              {hasFilters ? ` of ${contacts.length}` : ""})
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={stageFilter}
                onValueChange={(v) => setStageFilter(v as "all" | CrmContact["stage"])}
              >
                <SelectTrigger className="h-8 w-36 text-xs" aria-label="Filter by stage">
                  <SelectValue placeholder="All stages" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All stages</SelectItem>
                  {KANBAN_STAGES.map((s) => (
                    <SelectItem key={s} value={s} className="capitalize">
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={ownerFilter} onValueChange={setOwnerFilter}>
                <SelectTrigger className="h-8 w-40 text-xs" aria-label="Filter by owner">
                  <SelectValue placeholder="All owners" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All owners</SelectItem>
                  {owners.map((o) => (
                    <SelectItem key={o} value={o}>
                      {o}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {hasFilters && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 px-2 text-xs"
                  onClick={() => {
                    setStageFilter("all");
                    setOwnerFilter("all");
                  }}
                >
                  <X className="me-1 h-3.5 w-3.5" /> Clear
                </Button>
              )}
            </div>
          </div>
          <DataTable
            columns={columns}
            data={filteredContacts}
            rowKey={(c) => c.id}
            searchableText={(c) => `${c.name} ${c.email} ${c.source} ${c.stage} ${c.owner}`}
            searchPlaceholder="Search contacts…"
            emptyTitle="No contacts match"
            emptyDescription={
              hasFilters
                ? "Clear stage or owner filters to see all contacts."
                : "Add your first contact or import a trader cohort from the Migration Center."
            }
            emptyAction={
              !hasFilters && canImportTraders ? (
                <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={() => navigate("tenant-migration-center")}>
                  <Upload className="me-1 h-3.5 w-3.5" /> Import Traders
                </Button>
              ) : undefined
            }
            onRowClick={(c) => setSelectedContactId(c.id)}
          />
        </div>
      </PageContent>

      {/* Contact detail drawer (§27 — live contact derived from store by ID) */}
      <CrmContactSheet
        contact={selectedContact}
        onClose={() => setSelectedContactId(null)}
      />

      <CreateContactDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        tenantId={tid}
        defaultOwner={user?.name ?? "Sarah Chen"}
        owners={owners}
      />
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* Kanban helpers                                                      */
/* ------------------------------------------------------------------ */

function ContactKanbanCard({
  contact,
  currency,
  canUpdate,
  onOpen,
  onDragStart,
  onDragEnd,
  onMove,
}: {
  contact: CrmContact;
  currency: string;
  canUpdate: boolean;
  onOpen: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onMove: (stage: CrmContact["stage"]) => void;
}) {
  const initials = contact.name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div
      draggable={canUpdate}
      onDragStart={(e) => {
        if (!canUpdate) return;
        onDragStart();
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", contact.id);
      }}
      onDragEnd={onDragEnd}
      onClick={onOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      className="group cursor-pointer rounded-md border bg-card p-2.5 shadow-sm transition-all hover:shadow-md hover:border-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
      aria-label={`Open contact ${contact.name}`}
    >
      <div className="flex items-start gap-2">
        <Avatar className="h-7 w-7 shrink-0">
          <AvatarFallback className="bg-muted text-[10px] font-medium text-foreground">
            {initials}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-foreground truncate">{contact.name}</p>
          <p className="text-[10px] text-muted-foreground truncate">{contact.email}</p>
        </div>
        {canUpdate ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Move ${contact.name} to another stage`}
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                className="rounded-md p-1 text-muted-foreground opacity-0 transition hover:bg-muted hover:text-foreground focus:opacity-100 group-hover:opacity-100"
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
              <DropdownMenuLabel className="text-[11px] font-medium text-muted-foreground">
                Move to…
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {KANBAN_STAGES.filter((s) => s !== contact.stage).map((s) => (
                <DropdownMenuItem
                  key={s}
                  onClick={() => onMove(s)}
                  className="text-xs capitalize"
                >
                  <ArrowRight className="h-3 w-3" />
                  <span className="ms-1.5 flex items-center gap-1.5">
                    <span
                      className="h-1.5 w-1.5 rounded-sm"
                      style={{ background: STAGE_COLOR[s] }}
                    />
                    {s}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>

      <div className="mt-2 flex items-center justify-between gap-1">
        <span className="text-sm font-semibold tabular-nums text-foreground">
          {formatCurrency(contact.value, currency)}
        </span>
        <LeadScoreCard contact={contact} />
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span className="truncate">{contact.source}</span>
        <span className="inline-flex shrink-0 items-center gap-1 tabular-nums">
          <Activity className="h-2.5 w-2.5" />
          {relativeTime(contact.lastInteraction)}
        </span>
      </div>
    </div>
  );
}

function KanbanColumn({
  stage,
  contacts,
  currency,
  canUpdate,
  draggedOverStage,
  onDragOver,
  onDragLeave,
  onDrop,
  onCardOpen,
  onCardDragStart,
  onCardDragEnd,
  onCardMove,
}: {
  stage: CrmContact["stage"];
  contacts: CrmContact[];
  currency: string;
  canUpdate: boolean;
  draggedOverStage: CrmContact["stage"] | null;
  onDragOver: () => void;
  onDragLeave: () => void;
  onDrop: () => void;
  onCardOpen: (c: CrmContact) => void;
  onCardDragStart: (c: CrmContact) => void;
  onCardDragEnd: () => void;
  onCardMove: (c: CrmContact, stage: CrmContact["stage"]) => void;
}) {
  const stageValue = contacts.reduce((s, c) => s + c.value, 0);
  const isDropTarget = canUpdate && draggedOverStage === stage;

  return (
    <div
      onDragOver={(e) => {
        if (!canUpdate) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        onDragOver();
      }}
      onDragLeave={onDragLeave}
      onDrop={(e) => {
        if (!canUpdate) return;
        e.preventDefault();
        onDrop();
      }}
      className={cn(
        "flex w-[280px] shrink-0 flex-col rounded-lg border bg-muted/30 transition-colors",
        isDropTarget &&
          "border-emerald-500/60 bg-emerald-50 ring-2 ring-emerald-500/40 dark:bg-emerald-950/30",
      )}
      aria-label={`${stage} stage column with ${contacts.length} contacts`}
    >
      <div className="flex items-center justify-between gap-2 border-b px-3 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="h-2 w-2 rounded-sm shrink-0"
            style={{ background: STAGE_COLOR[stage] }}
            aria-hidden
          />
          <span className="text-xs font-semibold capitalize text-foreground truncate">
            {stage}
          </span>
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            ({contacts.length})
          </span>
        </div>
        <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
          {formatCurrency(stageValue, currency)}
        </span>
      </div>

      <div className="scrollbar-thin flex-1 max-h-[600px] min-h-[120px] overflow-y-auto p-2 space-y-2">
        {contacts.length === 0 ? (
          <div className="flex min-h-[80px] items-center justify-center rounded-md border border-dashed bg-muted/20 p-3 text-center">
            <p className="text-xs text-muted-foreground">
              {isDropTarget ? "Drop contact here" : "No contacts in this stage"}
            </p>
          </div>
        ) : (
          contacts.map((c) => (
            <ContactKanbanCard
              key={c.id}
              contact={c}
              currency={currency}
              canUpdate={canUpdate}
              onOpen={() => onCardOpen(c)}
              onDragStart={() => onCardDragStart(c)}
              onDragEnd={onCardDragEnd}
              onMove={(s) => onCardMove(c, s)}
            />
          ))
        )}
      </div>
    </div>
  );
}

const SCORING_FACTORS: ReadonlyArray<{
  label: string;
  detail: string;
  weight: string;
  tone: string;
}> = [
  {
    label: "Base score",
    detail: "Starting point for every contact.",
    weight: "+50",
    tone: "text-slate-600 dark:text-slate-400",
  },
  {
    label: "Pipeline value > $5,000",
    detail: "Mid-tier deal size.",
    weight: "+20",
    tone: "text-emerald-600 dark:text-emerald-400",
  },
  {
    label: "Pipeline value > $15,000",
    detail: "High-value deal (stacks with the +20).",
    weight: "+10",
    tone: "text-emerald-600 dark:text-emerald-400",
  },
  {
    label: "Referral / affiliate source",
    detail: "Higher intent than cold outbound.",
    weight: "+15",
    tone: "text-emerald-600 dark:text-emerald-400",
  },
  {
    label: "Recent interaction (< 3 days)",
    detail: "Active in the last 72 hours.",
    weight: "+15",
    tone: "text-emerald-600 dark:text-emerald-400",
  },
  {
    label: "Recent interaction (< 7 days)",
    detail: "Active in the last week (mutually exclusive).",
    weight: "+8",
    tone: "text-amber-600 dark:text-amber-400",
  },
  {
    label: "Stale interaction (> 30 days)",
    detail: "No activity for over a month.",
    weight: "−10",
    tone: "text-rose-600 dark:text-rose-400",
  },
  {
    label: "Has associated deals",
    detail: "At least one deal linked to the contact.",
    weight: "+12",
    tone: "text-emerald-600 dark:text-emerald-400",
  },
];

/* ------------------------------------------------------------------ */
/* CrmPipelinePage — Kanban                                            */
/* ------------------------------------------------------------------ */

export function CrmPipelinePage() {
  const { runtime, tenant, navigate, user } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canUpdateCrm = hasPermission(user, "crm.update");
  const contacts = useEffectiveCrmContacts(tid);

  // Store ID only — derive live contact from store so drawer never displays stale snapshots
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [ownerFilter, setOwnerFilter] = useState<string>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [draggedContact, setDraggedContact] = useState<CrmContact | null>(null);
  const [draggedOverStage, setDraggedOverStage] = useState<CrmContact["stage"] | null>(
    null,
  );

  const selectedContact = useMemo(
    () => (selectedContactId ? contacts.find((c) => c.id === selectedContactId) ?? null : null),
    [contacts, selectedContactId],
  );

  const owners = useMemo(
    () => [...new Set(contacts.map((c) => c.owner).filter(Boolean))].sort(),
    [contacts],
  );

  const visibleContacts = useMemo(
    () => (ownerFilter === "all" ? contacts : contacts.filter((c) => c.owner === ownerFilter)),
    [contacts, ownerFilter],
  );

  /* KPI computations ------------------------------------------------ */
  const totalPipelineValue = useMemo(
    () => visibleContacts.reduce((s, c) => s + c.value, 0),
    [visibleContacts],
  );
  const openDealsCount = useMemo(
    () =>
      visibleContacts.filter(
        (c) =>
          c.stage === "lead" || c.stage === "qualified" || c.stage === "opportunity",
      ).length,
    [visibleContacts],
  );
  const avgDealSize =
    visibleContacts.length > 0 ? totalPipelineValue / visibleContacts.length : 0;
  const wonCount = useMemo(
    () => visibleContacts.filter((c) => c.stage === "customer").length,
    [visibleContacts],
  );
  const lostCount = useMemo(
    () => visibleContacts.filter((c) => c.stage === "churned").length,
    [visibleContacts],
  );
  const winRate =
    wonCount + lostCount > 0 ? (wonCount / (wonCount + lostCount)) * 100 : 0;

  /* Mutations ------------------------------------------------------- */
  const moveContact = (contact: CrmContact, newStage: CrmContact["stage"]) => {
    if (!canUpdateCrm || contact.stage === newStage) return;
    patchEffectiveContact(tid, contact.id, { stage: newStage });
    toast({
      title: "Moved",
      description: `${contact.name} → ${newStage}`,
    });
  };

  const handleColumnDrop = (stage: CrmContact["stage"]) => {
    if (draggedContact && canUpdateCrm) {
      moveContact(draggedContact, stage);
      setDraggedContact(null);
      setDraggedOverStage(null);
    }
  };

  return (
    <Page>
      <PageHeader
        title="Pipeline"
        description={`Kanban view of the lead-to-${term("challenge").toLowerCase()} journey for ${tenant.branding.name}.`}
        icon={GitBranch}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground tabular-nums whitespace-nowrap">
              {visibleContacts.length} contacts
            </span>
            <Button
              size="sm"
              variant="outline"
              className="whitespace-nowrap"
              onClick={() => navigate("abandoned-checkouts")}
            >
              <ArrowRight className="me-1 h-3.5 w-3.5" /> Abandoned Checkouts
            </Button>
            {canUpdateCrm ? (
              <Button size="sm" className="whitespace-nowrap" onClick={() => setCreateOpen(true)}>
                <Plus className="me-1 h-3.5 w-3.5" /> New Contact
              </Button>
            ) : null}
          </div>
        }
      />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Total Pipeline Value"
            value={formatCurrency(totalPipelineValue, currency)}
            icon={DollarSign}
            tone="positive"
            deltaLabel="all stages"
          />
          <MetricCard
            label="Open Deals"
            value={openDealsCount}
            icon={Briefcase}
            deltaLabel="lead → opportunity"
          />
          <MetricCard
            label="Avg Deal Size"
            value={formatCurrency(avgDealSize, currency)}
            icon={TrendingUp}
            deltaLabel="per contact"
          />
          <MetricCard
            label="Win Rate"
            value={`${winRate.toFixed(1)}%`}
            icon={Award}
            tone="positive"
            deltaLabel={`${wonCount} won / ${lostCount} lost`}
          />
        </div>

        <div
          className="rounded-lg border bg-card p-3"
          aria-label="Pipeline kanban board"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <p className="text-sm font-medium">Pipeline Stages</p>
              <Select value={ownerFilter} onValueChange={setOwnerFilter}>
                <SelectTrigger className="h-7 w-36 text-xs" aria-label="Filter pipeline by owner">
                  <SelectValue placeholder="All owners" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All owners</SelectItem>
                  {owners.map((o) => (
                    <SelectItem key={o} value={o}>
                      {o}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {canUpdateCrm
                ? "Drag a card to a column, or use the ⋯ menu on each card."
                : "Click any contact card to inspect details."}
            </p>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {KANBAN_STAGES.map((stage) => {
              const stageContacts = visibleContacts.filter((c) => c.stage === stage);
              return (
                <KanbanColumn
                  key={stage}
                  stage={stage}
                  contacts={stageContacts}
                  currency={currency}
                  canUpdate={canUpdateCrm}
                  draggedOverStage={draggedOverStage}
                  onDragOver={() => setDraggedOverStage(stage)}
                  onDragLeave={() =>
                    setDraggedOverStage((current) =>
                      current === stage ? null : current,
                    )
                  }
                  onDrop={() => handleColumnDrop(stage)}
                  onCardOpen={(c) => setSelectedContactId(c.id)}
                  onCardDragStart={(c) => setDraggedContact(c)}
                  onCardDragEnd={() => {
                    setDraggedContact(null);
                    setDraggedOverStage(null);
                  }}
                  onCardMove={(c, s) => moveContact(c, s)}
                />
              );
            })}
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Award className="h-4 w-4 text-amber-600" />
              <LabelWithHelp
                help={
                  <>
                    Lead scores are computed deterministically from each
                    contact&apos;s attributes — they do not change between
                    renders. The score is the sum of a 50-point base plus the
                    weighted factors below, clamped to 0–100.
                  </>
                }
              >
                How lead scores are calculated
              </LabelWithHelp>
            </CardTitle>
            <CardDescription>
              Each contact card shows a Lead Score indicator:
              <span className="font-medium text-emerald-600 dark:text-emerald-400">
                {" "}
                Hot ≥ 80
              </span>
              ,
              <span className="font-medium text-amber-600 dark:text-amber-400">
                {" "}
                Warm 50–79
              </span>
              ,
              <span className="font-medium text-rose-600 dark:text-rose-400">
                {" "}
                Cold &lt; 50
              </span>
              .
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {SCORING_FACTORS.map((f) => (
                <div
                  key={f.label}
                  className="flex items-center justify-between gap-2 rounded-md border p-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-foreground truncate">
                      {f.label}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {f.detail}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 font-mono text-xs font-semibold tabular-nums",
                      f.tone,
                    )}
                  >
                    {f.weight}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </PageContent>

      <CrmContactSheet
        contact={selectedContact}
        onClose={() => setSelectedContactId(null)}
      />

      <CreateContactDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        tenantId={tid}
        defaultOwner={user?.name ?? "Sarah Chen"}
        owners={owners}
      />
    </Page>
  );
}
