"use client";

/**
 * M6.4 — API Token Scoping (spec §10.4, upgraded in place).
 * Permission-engine-aligned scopes, expiry/IP allowlisting, usage
 * telemetry, Active/Revoked lifecycle tabs, non-mutating Edit Scopes
 * modal, and strict rotation. Never-expiry requires explicit checkbox
 * acknowledgement.
 */

import { useMemo, useState } from "react";
import { z } from "zod";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { Page, PageHeader, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { EmptyState } from "@/components/platform/guards";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "@/hooks/use-toast";
import { relativeTime, absoluteTime } from "@/modules/integrations/format";
import { recordAudit } from "@/lib/audit";
import { KeyRound, Plus, Copy, RotateCcw, ShieldAlert, Trash2, Pencil, Eye, Code2 } from "lucide-react";
import { HeadlessApiPortalPanel } from "./headless-api-portal-panel";

type Call = { id: string; ts: string; endpoint: string; status: number; note?: string };
interface Token {
  id: string;
  name: string;
  preview: string;
  full: string;
  scopes: string[];
  expiresAt?: string;
  never: boolean;
  lastUsed?: string;
  usage: number[];
  calls: Call[];
  audit: Array<{ ts: string; actor: string; change: string }>;
  status: "active" | "revoked";
  revokedAt?: string;
  allowIps: string[];
}

const SCOPE_GROUPS: Array<{ module: string; scopes: Array<{ id: string; label: string; write?: boolean }> }> = [
  { module: "Trading", scopes: [{ id: "trading.read", label: "Read trades & positions" }, { id: "trading.write", label: "Write trades", write: true }] },
  { module: "Marketing", scopes: [{ id: "marketing.read", label: "Read campaigns & segments" }, { id: "marketing.write", label: "Write campaigns & segments", write: true }] },
  { module: "Segments", scopes: [{ id: "segments.read", label: "Read segments" }, { id: "segments.write", label: "Write segments", write: true }] },
  { module: "Payouts", scopes: [{ id: "payouts.read", label: "Read payouts" }, { id: "payouts.write", label: "Approve/issue payouts", write: true }] },
  { module: "Risk", scopes: [{ id: "risk.read", label: "Read risk signals" }, { id: "risk.write", label: "Configure risk", write: true }] },
  { module: "Analytics", scopes: [{ id: "analytics.read", label: "Read analytics" }] },
  { module: "Audit", scopes: [{ id: "audit.read", label: "Read audit log" }] },
  { module: "Settings", scopes: [{ id: "settings.read", label: "Read settings" }, { id: "settings.write", label: "Manage settings", write: true }] },
];

const CIDR_RE = /^(\d{1,3}\.){3}\d{1,3}\/(\d|[12]\d|3[0-2])$/;
const ago = (d: number) => new Date(Date.now() - d * 86400000).toISOString();
const spark = (seed: number) =>
  Array.from({ length: 30 }, (_, i) => Math.max(0, Math.round((Math.sin(i * 0.6 + seed) * 20 + 30) * (1 + (seed % 3) * 0.2))));

const TOKENS: Token[] = [
  {
    id: "tok-1",
    name: "Marketing read-only bot",
    preview: "pfaas_mr9f…k2a1",
    full: "pfaas_mr9f8a11bb22cc33dd44k2a1",
    scopes: ["marketing.read", "segments.read", "analytics.read"],
    expiresAt: ago(-60),
    never: false,
    lastUsed: ago(0),
    usage: spark(1),
    calls: [
      { id: "c1", ts: ago(0), endpoint: "GET /marketing/campaigns", status: 200 },
      { id: "c2", ts: ago(0), endpoint: "POST /marketing/segments", status: 403, note: "missing scope segments.write" },
      { id: "c3", ts: ago(1), endpoint: "GET /segments", status: 200 },
    ],
    audit: [{ ts: ago(30), actor: "S. Malik", change: "Created with marketing.read, segments.read, analytics.read" }],
    status: "active",
    allowIps: [],
  },
  {
    id: "tok-2",
    name: "Finance payout integration",
    preview: "pfaas_fn4c…p9x0",
    full: "pfaas_fn4c55dd66ee77ff88p9x0",
    scopes: ["payouts.read", "payouts.write", "audit.read"],
    expiresAt: ago(-5),
    never: false,
    lastUsed: ago(2),
    usage: spark(2),
    calls: [{ id: "c4", ts: ago(2), endpoint: "POST /payouts/approve", status: 200 }],
    audit: [{ ts: ago(90), actor: "A. Khan", change: "Created" }],
    status: "active",
    allowIps: ["203.0.113.0/24"],
  },
  {
    id: "tok-3",
    name: "Legacy CI (indefinite)",
    preview: "pfaas_ci0z…old1",
    full: "pfaas_ci0zlegacyold1token",
    scopes: ["settings.read", "trading.read"],
    never: true,
    lastUsed: ago(14),
    usage: spark(3),
    calls: [{ id: "c5", ts: ago(14), endpoint: "GET /settings", status: 200 }],
    audit: [{ ts: ago(200), actor: "R. Idris", change: "Created with never-expiry (warning acknowledged)" }],
    status: "active",
    allowIps: [],
  },
  {
    id: "tok-4",
    name: "Deprecated Risk Sync (Q2)",
    preview: "pfaas_rk8a…09f4",
    full: "pfaas_rk8arevoked09f4token",
    scopes: ["risk.read", "trading.read"],
    expiresAt: ago(18),
    never: false,
    lastUsed: ago(21),
    usage: Array(30).fill(0),
    calls: [{ id: "c6", ts: ago(21), endpoint: "GET /risk/signals", status: 200 }],
    audit: [
      { ts: ago(19), actor: "Security Admin", change: "Revoked during quarterly credential rotation" },
      { ts: ago(120), actor: "R. Idris", change: "Created with risk.read, trading.read" },
    ],
    status: "revoked",
    revokedAt: ago(19),
    allowIps: ["198.51.100.0/24"],
  },
];

const gen = () => `pfaas_${Math.random().toString(36).slice(2, 14)}${Math.random().toString(36).slice(2, 10)}`;

function Spark({ data }: { data: number[] }) {
  const m = Math.max(...data, 1);
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * 80},${18 - (v / m) * 16}`).join(" ");
  return (
    <svg viewBox="0 0 80 20" className="h-5 w-20">
      <polyline points={pts} fill="none" stroke="hsl(var(--primary))" strokeWidth="1.5" />
    </svg>
  );
}

const TOKENS_SLOT = "api-tokens";
const tokensSchema = z.array(z.any()) as unknown as z.ZodType<Token[]>;

export function TokenManagementPage() {
  const [rows, setRows] = useState<Token[]>(() => loadDemoState(TOKENS_SLOT, tokensSchema, TOKENS));
  const [statusTab, setStatusTab] = useState<"active" | "revoked" | "headless">("active");
  const [detail, setDetail] = useState<Token | null>(null);
  const [editScopesTarget, setEditScopesTarget] = useState<Token | null>(null);
  const [draftScopes, setDraftScopes] = useState<string[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [reveal, setReveal] = useState<{ name: string; val: string; never: boolean } | null>(null);
  const [rotate, setRotate] = useState<Token | null>(null);
  const [strict, setStrict] = useState(true);
  const [revoke, setRevoke] = useState<Token | null>(null);

  // Create form state
  const [cName, setCName] = useState("");
  const [cScopes, setCScopes] = useState<string[]>(SCOPE_GROUPS.flatMap((g) => g.scopes.filter((s) => !s.write).map((s) => s.id)));
  const [cExpiry, setCExpiry] = useState<"30" | "90" | "365" | "never">("90");
  const [cNeverAck, setCNeverAck] = useState(false);
  const [cIps, setCIps] = useState("");
  const [cIpErr, setCIpErr] = useState("");

  const commit = (n: Token[]) => {
    saveDemoState(TOKENS_SLOT, n);
    setRows(n);
  };
  const patch = (id: string, p: Partial<Token>) => commit(rows.map((t) => (t.id === id ? { ...t, ...p } : t)));
  const tok = (id: string) => rows.find((t) => t.id === id);

  const activeTokens = useMemo(() => rows.filter((t) => t.status === "active"), [rows]);
  const revokedTokens = useMemo(() => rows.filter((t) => t.status === "revoked"), [rows]);

  const validateIps = (raw: string) => {
    const parts = raw.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
    const bad = parts.filter((p) => !CIDR_RE.test(p));
    return { parts, bad };
  };

  function createToken() {
    if (cExpiry === "never" && !cNeverAck) {
      toast({
        title: "Acknowledgement required",
        description: "You must acknowledge the indefinite token security warning before creating a non-expiring token.",
        variant: "destructive",
      });
      return;
    }
    const { parts, bad } = validateIps(cIps);
    if (bad.length) {
      setCIpErr(`Invalid CIDR: ${bad.join(", ")}`);
      return;
    }
    const full = gen();
    const never = cExpiry === "never";
    const days = cExpiry === "never" ? 0 : Number(cExpiry);
    const rec: Token = {
      id: `tok-${Date.now()}`,
      name: cName.trim() || "Untitled token",
      preview: full.slice(0, 10) + "…" + full.slice(-4),
      full,
      scopes: [...cScopes],
      expiresAt: never ? undefined : ago(-days),
      never,
      lastUsed: undefined,
      usage: Array(30).fill(0),
      calls: [],
      audit: [
        {
          ts: new Date().toISOString(),
          actor: "You",
          change: `Created (${cScopes.length} scopes${never ? ", never-expiry risk acknowledged" : ""})`,
        },
      ],
      status: "active",
      allowIps: parts,
    };
    commit([rec, ...rows]);
    setCreateOpen(false);
    setReveal({ name: rec.name, val: full, never });
    setCName("");
    setCIps("");
    setCIpErr("");
    setCNeverAck(false);
    setCExpiry("90");
    recordAudit({
      action: "token.create",
      entity: "api-token",
      entityId: rec.id,
      summary: `Created token ${rec.name} (${rec.scopes.length} scopes${never ? ", indefinite expiry acknowledged" : `, ${days}d expiry`}).`,
      severity: never ? "warning" : "info",
      module: "settings",
    });
  }

  const openEditScopesModal = (t: Token) => {
    setEditScopesTarget(t);
    setDraftScopes([...t.scopes]);
  };

  const scopeDiff = useMemo(() => {
    if (!editScopesTarget) return { added: [] as string[], removed: [] as string[], changed: false };
    const added = draftScopes.filter((s) => !editScopesTarget.scopes.includes(s));
    const removed = editScopesTarget.scopes.filter((s) => !draftScopes.includes(s));
    return { added, removed, changed: added.length > 0 || removed.length > 0 };
  }, [editScopesTarget, draftScopes]);

  const handleSaveScopes = () => {
    if (!editScopesTarget) return;
    if (draftScopes.length === 0) {
      toast({
        title: "At least one scope required",
        description: "Select at least one permission scope or revoke the token instead.",
        variant: "destructive",
      });
      return;
    }
    const { added, removed, changed } = scopeDiff;
    if (!changed) {
      setEditScopesTarget(null);
      return;
    }
    const changeSummaryParts: string[] = [];
    if (added.length > 0) changeSummaryParts.push(`Granted ${added.join(", ")}`);
    if (removed.length > 0) changeSummaryParts.push(`Revoked ${removed.join(", ")}`);
    const changeText = changeSummaryParts.join("; ");

    const live = tok(editScopesTarget.id) ?? editScopesTarget;
    patch(live.id, {
      scopes: [...draftScopes],
      audit: [{ ts: new Date().toISOString(), actor: "You", change: changeText }, ...live.audit],
    });
    recordAudit({
      action: "token.scopes",
      entity: "api-token",
      entityId: live.id,
      summary: `Updated scopes for ${live.name}: ${changeText}.`,
      severity: added.some((s) => s.endsWith(".write")) ? "warning" : "info",
      module: "settings",
    });
    toast({
      title: "Scopes updated",
      description: `${changeText}. Takes effect on next API request.`,
    });
    setEditScopesTarget(null);
  };

  const baseCols: Column<Token>[] = [
    {
      key: "name",
      header: "Token",
      sortValue: (t) => t.name,
      cell: (t) => (
        <button type="button" className="text-start" onClick={() => setDetail(t)}>
          <span className="block text-sm font-medium">{t.name}</span>
          <span className="font-mono text-[10px] text-muted-foreground">{t.preview}</span>
        </button>
      ),
    },
    {
      key: "scopes",
      header: "Scopes",
      cell: (t) => (
        <Popover>
          <PopoverTrigger type="button" className="flex flex-wrap gap-1">
            {t.scopes.slice(0, 2).map((s) => (
              <Badge key={s} variant="outline" className="font-mono text-[9px]">{s}</Badge>
            ))}
            {t.scopes.length > 2 && <Badge variant="outline" className="text-[9px]">+{t.scopes.length - 2}</Badge>}
          </PopoverTrigger>
          <PopoverContent className="w-64 space-y-0.5 p-2">
            {t.scopes.map((s) => <div key={s} className="font-mono text-[10px]">{s}</div>)}
          </PopoverContent>
        </Popover>
      ),
    },
    {
      key: "exp",
      header: statusTab === "revoked" ? "Status" : "Expiry",
      sortValue: (t) => (t.status === "revoked" ? (t.revokedAt ?? "") : (t.expiresAt ?? "9999")),
      cell: (t) => {
        if (t.status === "revoked") {
          return (
            <StatusBadge tone="danger">
              Revoked {t.revokedAt ? `· ${relativeTime(t.revokedAt)}` : ""}
            </StatusBadge>
          );
        }
        if (t.never) return <Badge variant="secondary" className="text-[9px]">indefinite</Badge>;
        const daysLeft = t.expiresAt ? Math.round((new Date(t.expiresAt).getTime() - Date.now()) / 86400000) : 99;
        return (
          <StatusBadge tone={daysLeft < 7 ? "danger" : daysLeft < 30 ? "warning" : "muted"}>
            {t.expiresAt ? new Date(t.expiresAt).toLocaleDateString() : "—"}{daysLeft < 7 ? " (<7d)" : ""}
          </StatusBadge>
        );
      },
    },
    {
      key: "last",
      header: "Last used",
      sortValue: (t) => t.lastUsed ?? "",
      cell: (t) => <span className="text-xs">{t.lastUsed ? relativeTime(t.lastUsed) : "Never"}</span>,
    },
    {
      key: "use",
      header: "Usage (30d)",
      cell: (t) => <Spark data={t.usage} />,
    },
    {
      key: "a",
      header: "",
      cell: (t) =>
        t.status === "active" ? (
          <div className="flex justify-end gap-1">
            <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[10px]" onClick={() => openEditScopesModal(t)}>
              <Pencil className="me-1 h-3 w-3" />Scopes
            </Button>
            <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[10px]" onClick={() => setRotate(t)} aria-label={`Rotate ${t.name}`}>
              <RotateCcw className="h-3 w-3" />
            </Button>
            <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[10px] text-destructive" onClick={() => setRevoke(t)} aria-label={`Revoke ${t.name}`}>
              <Trash2 className="h-3 w-3" />
            </Button>
          </div>
        ) : (
          <div className="flex justify-end">
            <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[10px]" onClick={() => setDetail(t)}>
              <Eye className="me-1 h-3 w-3" />Audit Trail
            </Button>
          </div>
        ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="API Tokens"
        description="Scoped tokens aligned to the permission engine — least privilege by default."
        icon={KeyRound}
        actions={
          <Button
            size="sm"
            onClick={() => {
              setCNeverAck(false);
              setCreateOpen(true);
            }}
          >
            <Plus className="me-1 h-4 w-4" />New Token
          </Button>
        }
      />
      <PageContent>
        <Tabs value={statusTab} onValueChange={(v) => setStatusTab(v as "active" | "revoked" | "headless")} className="w-full">
          <TabsList>
            <TabsTrigger value="active">Active ({activeTokens.length})</TabsTrigger>
            <TabsTrigger value="revoked">Revoked ({revokedTokens.length})</TabsTrigger>
            <TabsTrigger value="headless" className="gap-1.5">
              <Code2 className="h-3.5 w-3.5" /> Headless &amp; CRM Endpoints
            </TabsTrigger>
          </TabsList>

          <TabsContent value="active" className="mt-3">
            {activeTokens.length === 0 ? (
              <EmptyState
                title="No active API tokens"
                description="Create a scoped token (read by default, write opt-in) instead of an all-powerful key."
                icon={KeyRound}
                action={<Button size="sm" onClick={() => setCreateOpen(true)}>New Token</Button>}
              />
            ) : (
              <DataTable
                columns={baseCols}
                data={activeTokens}
                rowKey={(t) => t.id}
                searchableText={(t) => `${t.name} ${t.scopes.join(" ")}`}
                pageSize={10}
                emptyTitle="No active tokens"
              />
            )}
          </TabsContent>

          <TabsContent value="revoked" className="mt-3">
            {revokedTokens.length === 0 ? (
              <EmptyState
                title="No revoked tokens"
                description="Revoked tokens are retained here for compliance auditing and forensic review."
                icon={KeyRound}
              />
            ) : (
              <DataTable
                columns={baseCols}
                data={revokedTokens}
                rowKey={(t) => t.id}
                searchableText={(t) => `${t.name} ${t.scopes.join(" ")}`}
                pageSize={10}
                emptyTitle="No revoked tokens"
              />
            )}
          </TabsContent>

          <TabsContent value="headless" className="mt-3">
            <HeadlessApiPortalPanel />
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* New token Sheet */}
      <Sheet
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) setCNeverAck(false);
        }}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>New API token</SheetTitle>
            <SheetDescription>Read scopes are preselected; write scopes are opt-in. The token is shown once.</SheetDescription>
          </SheetHeader>
          <div className="mt-4 space-y-4">
            <div>
              <Label className="text-xs">Name</Label>
              <Input value={cName} onChange={(e) => setCName(e.target.value)} placeholder="e.g. Marketing read-only bot" className="mt-1" />
            </div>
            <div>
              <p className="mb-1 text-xs font-semibold">Scopes (permission-engine IDs)</p>
              <div className="max-h-52 space-y-2 overflow-auto rounded border p-2">
                {SCOPE_GROUPS.map((g) => (
                  <div key={g.module}>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{g.module}</p>
                    {g.scopes.map((s) => (
                      <label key={s.id} className="flex items-center gap-2 text-xs">
                        <Checkbox
                          checked={cScopes.includes(s.id)}
                          onCheckedChange={(v) => setCScopes(v ? [...cScopes, s.id] : cScopes.filter((x) => x !== s.id))}
                        />
                        <span className="font-mono text-[10px]">{s.id}</span>
                        <span className="text-muted-foreground">— {s.label}</span>
                        {s.write && <Badge variant="secondary" className="text-[9px]">write</Badge>}
                      </label>
                    ))}
                  </div>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1 text-xs font-semibold">Expiry</p>
              <RadioGroup
                value={cExpiry}
                onValueChange={(v) => {
                  const next = v as "30" | "90" | "365" | "never";
                  setCExpiry(next);
                  if (next !== "never") setCNeverAck(false);
                }}
                className="grid grid-cols-2 gap-1 text-xs"
              >
                {[
                  { v: "30", l: "30 days" },
                  { v: "90", l: "90 days" },
                  { v: "365", l: "365 days" },
                  { v: "never", l: "Never" },
                ].map((o) => (
                  <label key={o.v} className="flex items-center gap-2 rounded border p-2">
                    <RadioGroupItem value={o.v} />
                    {o.l}
                  </label>
                ))}
              </RadioGroup>
              {cExpiry === "never" && (
                <div className="mt-2 space-y-2 rounded-lg border border-amber-400/60 bg-amber-50 p-2.5 text-xs dark:bg-amber-950/30">
                  <div className="flex items-start gap-2">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <span>
                      <strong>Never-expiry warning:</strong> indefinite tokens are a long-lived credential risk. Prefer a 90- or 365-day expiry with scheduled rotation.
                    </span>
                  </div>
                  <label className="flex cursor-pointer items-start gap-2 rounded border border-amber-300/70 bg-background/80 p-2">
                    <Checkbox
                      checked={cNeverAck}
                      onCheckedChange={(v) => setCNeverAck(Boolean(v))}
                      aria-label="Acknowledge never-expiry token risk"
                    />
                    <span className="text-[11px] leading-snug text-foreground">
                      I acknowledge the security risk of creating a non-expiring API token and accept responsibility for manual rotation and IP allowlisting.
                    </span>
                  </label>
                </div>
              )}
            </div>
            <div>
              <Label className="text-xs">IP allowlist (optional, CIDR per line/comma)</Label>
              <Input
                value={cIps}
                onChange={(e) => {
                  setCIps(e.target.value);
                  const { bad } = validateIps(e.target.value);
                  setCIpErr(bad.length ? `Invalid CIDR: ${bad.join(", ")}` : "");
                }}
                placeholder="203.0.113.0/24"
                className="mt-1 font-mono text-xs"
              />
              {cIpErr && <p className="mt-1 text-[11px] text-destructive">{cIpErr}</p>}
            </div>
            <Button
              className="w-full"
              disabled={!cName.trim() || cScopes.length === 0 || !!cIpErr || (cExpiry === "never" && !cNeverAck)}
              onClick={createToken}
            >
              Create token
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* One-time reveal */}
      <Dialog open={!!reveal} onOpenChange={(o) => !o && setReveal(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Token created — {reveal?.name}</DialogTitle>
            <DialogDescription>Copy it now. It will not be shown again.</DialogDescription>
          </DialogHeader>
          {reveal && (
            <div className="space-y-2">
              <code className="block break-all rounded bg-muted p-2 text-xs">{reveal.val}</code>
              {reveal.never && <Badge variant="secondary">indefinite</Badge>}
              <Button variant="outline" size="sm" onClick={() => { void navigator.clipboard?.writeText(reveal.val); toast({ title: "Copied" }); }}>
                <Copy className="me-1 h-3.5 w-3.5" />Copy
              </Button>
            </div>
          )}
          <DialogFooter><Button onClick={() => setReveal(null)}>Done</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Detail */}
      <Sheet open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          {detail && (() => {
            const t = tok(detail.id) ?? detail;
            return (
              <>
                <SheetHeader>
                  <SheetTitle className="flex items-center gap-2">
                    {t.name}
                    <StatusBadge tone={t.status === "active" ? "success" : "danger"}>{t.status}</StatusBadge>
                  </SheetTitle>
                  <SheetDescription>
                    <span className="font-mono text-[10px]">{t.preview}</span> ·{" "}
                    {t.status === "revoked"
                      ? `revoked ${t.revokedAt ? absoluteTime(t.revokedAt) : ""}`
                      : t.never
                        ? "indefinite"
                        : t.expiresAt
                          ? `expires ${new Date(t.expiresAt).toLocaleDateString()}`
                          : ""}
                  </SheetDescription>
                </SheetHeader>
                <div className="mt-4 space-y-4">
                  <div>
                    <p className="mb-1 text-xs font-semibold">Usage (30 days)</p>
                    <svg viewBox="0 0 300 60" className="h-16 w-full rounded border bg-muted/20">
                      {t.usage.map((v, i) => {
                        const m = Math.max(...t.usage, 1);
                        const h = (v / m) * 50;
                        return <rect key={i} x={i * 10 + 1} y={55 - h} width="8" height={h} fill="hsl(var(--primary))" opacity="0.7" rx="1" />;
                      })}
                    </svg>
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-semibold">Scopes &amp; effective permissions</p>
                    <div className="space-y-1">
                      {t.scopes.map((s) => (
                        <div key={s} className="rounded border px-2 py-1 text-[10px]">
                          <span className="font-mono font-medium">{s}</span>
                          <span className="text-muted-foreground"> — grants {s.endsWith(".write") ? "read+write" : "read-only"} access to the {s.split(".")[0]} resource.</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-semibold">Recent calls</p>
                    <DataTable
                      columns={[
                        { key: "ts", header: "Time", cell: (c: Call) => <span className="text-[10px]">{relativeTime(c.ts)}</span> },
                        { key: "ep", header: "Endpoint", cell: (c: Call) => <span className="font-mono text-[10px]">{c.endpoint}</span> },
                        { key: "st", header: "Status", cell: (c: Call) => <StatusBadge tone={c.status < 400 ? "success" : "danger"}>{String(c.status)}</StatusBadge> },
                        { key: "n", header: "Note", cell: (c: Call) => <span className="text-[10px] text-muted-foreground">{c.note ?? "—"}</span> },
                      ]}
                      data={t.calls}
                      rowKey={(c: Call) => c.id}
                      pageSize={5}
                      emptyTitle="No calls yet"
                    />
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-semibold">Scope &amp; lifecycle audit</p>
                    <ul className="space-y-1 text-[11px] text-muted-foreground">
                      {t.audit.map((a, i) => (
                        <li key={i}>
                          <span className="font-mono text-[10px]">{absoluteTime(a.ts)}</span> — {a.change} <span className="text-foreground">({a.actor})</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </>
            );
          })()}
        </SheetContent>
      </Sheet>

      {/* Non-mutating Edit Scopes Modal */}
      <Dialog open={!!editScopesTarget} onOpenChange={(o) => !o && setEditScopesTarget(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit scopes — {editScopesTarget?.name}</DialogTitle>
            <DialogDescription>
              Changes are staged locally until you click Save Scopes. Cancelling discards all edits with zero live impact.
            </DialogDescription>
          </DialogHeader>
          {editScopesTarget && (
            <div className="space-y-3">
              <div className="max-h-72 space-y-2 overflow-auto rounded border p-2.5">
                {SCOPE_GROUPS.map((g) => (
                  <div key={g.module} className="space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{g.module}</p>
                    {g.scopes.map((s) => (
                      <label key={s.id} className="flex cursor-pointer items-center gap-2 text-xs">
                        <Checkbox
                          checked={draftScopes.includes(s.id)}
                          onCheckedChange={(v) =>
                            setDraftScopes((prev) => (v ? Array.from(new Set([...prev, s.id])) : prev.filter((x) => x !== s.id)))
                          }
                        />
                        <span className="font-mono text-[10px]">{s.id}</span>
                        <span className="text-muted-foreground">— {s.label}</span>
                        {s.write && <Badge variant="secondary" className="text-[9px]">write</Badge>}
                      </label>
                    ))}
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/30 px-2.5 py-1.5 text-[11px]">
                <span>Selected: <strong>{draftScopes.length}</strong> scope(s)</span>
                {scopeDiff.changed ? (
                  <span className="font-mono text-[10px]">
                    {scopeDiff.added.length > 0 ? <span className="text-emerald-700 dark:text-emerald-400">+{scopeDiff.added.length} granted </span> : null}
                    {scopeDiff.removed.length > 0 ? <span className="text-rose-600 dark:text-rose-400">-{scopeDiff.removed.length} revoked</span> : null}
                  </span>
                ) : (
                  <span className="text-muted-foreground">No pending changes</span>
                )}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditScopesTarget(null)}>Cancel</Button>
            <Button disabled={!scopeDiff.changed || draftScopes.length === 0} onClick={handleSaveScopes}>
              Save Scopes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rotate */}
      <Dialog open={!!rotate} onOpenChange={(o) => !o && setRotate(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rotate token — {rotate?.name}</DialogTitle>
            <DialogDescription>Generate a new secret. Choose strict (immediate invalidation) or a 24-hour overlap.</DialogDescription>
          </DialogHeader>
          <label className="flex items-center justify-between rounded border p-2 text-sm">
            <span>Strict mode <span className="block text-xs text-muted-foreground">Old secret invalidates immediately</span></span>
            <Switch checked={strict} onCheckedChange={setStrict} />
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRotate(null)}>Cancel</Button>
            <Button
              onClick={() => {
                if (!rotate) return;
                const full = gen();
                patch(rotate.id, {
                  full,
                  preview: full.slice(0, 10) + "…" + full.slice(-4),
                  audit: [{ ts: new Date().toISOString(), actor: "You", change: `Rotated (${strict ? "strict, old invalidated" : "24h overlap"})` }, ...rotate.audit],
                });
                recordAudit({
                  action: "token.rotate",
                  entity: "api-token",
                  entityId: rotate.id,
                  summary: `Rotated ${rotate.name} (${strict ? "strict" : "24h overlap"}).`,
                  severity: "warning",
                  module: "settings",
                });
                setReveal({ name: rotate.name, val: full, never: rotate.never });
                setRotate(null);
                toast({ title: "Token rotated", description: strict ? "Old secret invalidated." : "Old secret valid for 24 hours." });
              }}
            >
              Rotate &amp; reveal
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Revoke */}
      <Dialog open={!!revoke} onOpenChange={(o) => !o && setRevoke(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Revoke {revoke?.name}?</DialogTitle>
            <DialogDescription>The token stops working immediately and moves to the Revoked audit tab.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRevoke(null)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (revoke) {
                  const now = new Date().toISOString();
                  patch(revoke.id, {
                    status: "revoked",
                    revokedAt: now,
                    audit: [{ ts: now, actor: "You", change: "Revoked token immediately" }, ...revoke.audit],
                  });
                  recordAudit({
                    action: "token.revoke",
                    entity: "api-token",
                    entityId: revoke.id,
                    summary: `Revoked ${revoke.name}.`,
                    severity: "warning",
                    module: "settings",
                  });
                  toast({ title: "Token revoked", description: `${revoke.name} moved to the Revoked tab.` });
                }
                setRevoke(null);
              }}
            >
              Revoke
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
