"use client";
/**
 * R2-12 — Marketing API Gateway Console — Terra Operations Control Plane.
 *
 * Uses `marketing-api-console-store.ts` as the single source of truth for
 * keys, playground runs, and rate-limit breaches (eliminating local state
 * and seed resurrection bugs). Default playground endpoint matches the
 * default key's granted scopes (`events:write` -> 201 Created).
 *
 * Key rotation and revocation route through two-operator
 * `SensitiveActionDialog` approvals via `pillar6-approvals.ts`.
 */
import { useMemo, useState } from "react";
import { useTenants } from "@/lib/platform/tenant-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { AreaSeries } from "@/components/platform/charts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  Code2,
  Key,
  Play,
  GitBranch,
  AlertTriangle,
  Plus,
  RefreshCw,
  Download,
  Lock,
  Sparkles,
  CheckCircle2,
  ShieldAlert,
} from "lucide-react";
import {
  listMarketingKeys,
  issueMarketingKey,
  recordRun,
  recordBreach,
  listRuns,
  listBreaches,
  useApiConsoleVersion,
  type MarketingApiKey,
} from "./marketing-api-console-store";

const ALL_SCOPES = [
  "events:write",
  "segments:read",
  "segments:write",
  "contacts:read",
  "contacts:write",
  "webhooks:manage",
] as const;

interface PlaygroundEndpoint {
  id: string;
  method: "POST" | "GET";
  path: string;
  requiredScope: string;
  sampleBody: string;
  successNote: string;
}

const PLAYGROUND_ENDPOINTS: PlaygroundEndpoint[] = [
  {
    id: "events-write",
    method: "POST",
    path: "/v2/marketing/events",
    requiredScope: "events:write",
    sampleBody: '{\n  "event": "challenge.purchased",\n  "contact": "playground@example.com",\n  "properties": { "plan": "100k_pro", "country": "DE" }\n}',
    successNote: "ingested server-side marketing event (AC-1)",
  },
  {
    id: "segments-read",
    method: "GET",
    path: "/v2/marketing/segments",
    requiredScope: "segments:read",
    sampleBody: '{\n  "filter": { "country": ["DE", "FR"] },\n  "limit": 25\n}',
    successNote: "listed matching segments (AC-1)",
  },
  {
    id: "segments-write",
    method: "POST",
    path: "/v2/marketing/segments",
    requiredScope: "segments:write",
    sampleBody: '{\n  "name": "High-intent EU",\n  "filter": { "country": ["DE", "FR"] }\n}',
    successNote: "created segment + enrolled contact (AC-1)",
  },
  {
    id: "contacts-write",
    method: "POST",
    path: "/v2/marketing/contacts",
    requiredScope: "contacts:write",
    sampleBody: '{\n  "email": "trader@example.com",\n  "consent": true,\n  "source": "api_playground"\n}',
    successNote: "upserted contact record (AC-1)",
  },
];

const PRODUCTS = [
  { name: "Segments API", scopes: "segments:read, segments:write", desc: "Query & create audience segments" },
  { name: "Contacts API", scopes: "contacts:read, contacts:write", desc: "Sync trader contact records" },
  { name: "Events / CAPI relay", scopes: "events:write", desc: "Server-side event forwarding" },
  { name: "Webhooks API", scopes: "webhooks:manage", desc: "Programmatic event subscriptions" },
];

const CHANGES = [
  { v: "2026-11-01", note: "Segments API: `filter.nested` deprecated — migrate to `filter.groups` (breaks 2027-01).", sev: "breaking" },
  { v: "2026-10-15", note: "Consent API: added `receipt.channel` field (non-breaking).", sev: "minor" },
];

function buildUsageSeries(key: MarketingApiKey, runCount: number): Array<{ day: string; calls: number }> {
  const base = key.tier === "premium" ? 900 : key.tier === "standard" ? 420 : 60;
  const seed = key.id.split("").reduce((s, ch) => s + ch.charCodeAt(0), 0);
  return Array.from({ length: 30 }, (_, i) => ({
    day: `D${i + 1}`,
    calls: Math.max(0, Math.round(base + Math.sin((i + seed) / 3.5) * (base * 0.35) + (i === 29 ? runCount * 12 : 0))),
  }));
}

type KeySensitiveAction =
  | { kind: "rotate"; key: MarketingApiKey }
  | { kind: "revoke"; key: MarketingApiKey }
  | null;

export function MarketingApiConsolePage() {
  const { pushNotification, user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const actorName = user?.name ?? "Console operator";

  const liveTenants = useTenants();
  const tenantNames = useMemo(
    () => liveTenants.filter((t) => t.id !== "platform").map((t) => t.name),
    [liveTenants],
  );

  const version = useApiConsoleVersion();
  const { keys, runs, breaches } = useMemo(() => {
    void version;
    return {
      keys: listMarketingKeys(),
      runs: listRuns(),
      breaches: listBreaches(),
    };
  }, [version]);

  const [sel, setSel] = useState<string>("");
  const key = useMemo(
    () => keys.find((k) => k.id === sel) ?? keys[0] ?? null,
    [keys, sel],
  );

  const [endpointId, setEndpointId] = useState<string>(PLAYGROUND_ENDPOINTS[0].id);
  const activeEndpoint = PLAYGROUND_ENDPOINTS.find((e) => e.id === endpointId) ?? PLAYGROUND_ENDPOINTS[0];
  const [playTenant, setPlayTenant] = useState<string>("");
  const effectivePlayTenant = playTenant || tenantNames[0] || "Alpha Capital";
  const [body, setBody] = useState<string>(PLAYGROUND_ENDPOINTS[0].sampleBody);
  const [resp, setResp] = useState("");

  const [sensitiveAction, setSensitiveAction] = useState<KeySensitiveAction>(null);
  const [newKeyOpen, setNewKeyOpen] = useState(false);
  const [newTenant, setNewTenant] = useState("");
  const [newName, setNewName] = useState("");
  const [newTier, setNewTier] = useState<"sandbox" | "standard" | "premium">("sandbox");
  const [newScopes, setNewScopes] = useState<string[]>(["events:write", "segments:read"]);

  const breachCountByKey = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of breaches) {
      map.set(b.keyId, (map.get(b.keyId) ?? 0) + b.count);
    }
    return map;
  }, [breaches]);

  const activeKeys = keys.filter((k) => k.status === "active");
  const sandboxKeys = activeKeys.filter((k) => k.tier === "sandbox");
  const breachTotal = breaches.reduce((s, b) => s + b.count, 0);

  const selectedUsage = useMemo(() => {
    if (!key) return [];
    const keyRuns = runs.filter((r) => r.keyId === key.id).length;
    return buildUsageSeries(key, keyRuns);
  }, [key, runs]);

  const selectedHasScope = Boolean(
    key && key.status === "active" && key.scopes.includes(activeEndpoint.requiredScope),
  );

  const resolveTenantId = (tenantName: string): string | undefined =>
    liveTenants.find((t) => t.name === tenantName)?.id;

  const createKey = () => {
    if (isReadOnly) return;
    const trimmed = newName.trim();
    if (!trimmed) return;
    const tenant = newTenant || tenantNames[0] || "Alpha Capital";
    const created = issueMarketingKey(
      {
        name: trimmed,
        tenant,
        scopes: newScopes.length ? newScopes : ["events:write"],
        tier: newTier,
      },
      actorName,
    );
    setSel(created.id);
    toast({
      title: "API key issued",
      description: `${created.name} (${created.tier}) created for ${created.tenant}.`,
    });
    setNewName("");
    setNewKeyOpen(false);
  };

  const handleExportCsv = () => {
    recordAudit({
      actor: actorName,
      action: "marketing_api.exported",
      target: "marketing-api-console",
      severity: "info",
      detail: `Exported ${keys.length} marketing API key(s) as CSV.`,
    });
    exportToCsv(
      keys,
      [
        { key: "id", header: "ID", value: (k) => k.id },
        { key: "name", header: "Name", value: (k) => k.name },
        { key: "tenant", header: "Tenant", value: (k) => k.tenant },
        { key: "prefix", header: "Prefix", value: (k) => k.prefix },
        { key: "tier", header: "Tier", value: (k) => k.tier },
        { key: "rateLimit", header: "Rate Limit", value: (k) => k.rateLimit },
        { key: "status", header: "Status", value: (k) => k.status },
        { key: "scopes", header: "Scopes", value: (k) => k.scopes.join("; ") },
        { key: "breaches", header: "Breaches", value: (k) => breachCountByKey.get(k.id) ?? 0 },
      ],
      `marketing-api-keys-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const run = () => {
    if (!key) {
      toast({
        title: "No key selected",
        description: "Issue or select an API key before executing playground requests.",
        variant: "destructive",
      });
      return;
    }

    if (key.status !== "active") {
      const respText = `HTTP/1.1 403 Forbidden\n{\n  "error": "key_revoked",\n  "key_id": "${key.id}",\n  "endpoint": "${activeEndpoint.method} ${activeEndpoint.path}"\n}`;
      setResp(respText);
      recordRun(
        {
          tenant: effectivePlayTenant,
          keyId: key.id,
          keyName: key.name,
          tier: key.tier,
          request: `${activeEndpoint.method} ${activeEndpoint.path}\n${body}`,
          status: 403,
          response: respText,
          note: "key is revoked",
        },
        actorName,
      );
      toast({ title: "403 Forbidden", description: `${key.name} is revoked.`, variant: "destructive" });
      return;
    }

    if (key.scopes.includes(activeEndpoint.requiredScope)) {
      const resourceId = `res_${Math.random().toString(36).slice(2, 9)}`;
      const respText = `HTTP/1.1 201 Created\n{\n  "id": "${resourceId}",\n  "endpoint": "${activeEndpoint.method} ${activeEndpoint.path}",\n  "scope_verified": "${activeEndpoint.requiredScope}",\n  "tenant": "${effectivePlayTenant}",\n  "note": "${activeEndpoint.successNote}"\n}`;
      setResp(respText);
      // Store recordRun() already records the `api.playground` audit event — do not duplicate it here!
      recordRun(
        {
          tenant: effectivePlayTenant,
          keyId: key.id,
          keyName: key.name,
          tier: key.tier,
          request: `${activeEndpoint.method} ${activeEndpoint.path}\n${body}`,
          status: 201,
          response: respText,
          note: activeEndpoint.successNote,
        },
        actorName,
      );
      toast({
        title: "201 Created",
        description: `${activeEndpoint.method} ${activeEndpoint.path} authorized via ${activeEndpoint.requiredScope}.`,
      });
    } else {
      const respText = `HTTP/1.1 403 Forbidden\n{\n  "error": "insufficient_scope",\n  "required": "${activeEndpoint.requiredScope}",\n  "granted": ${JSON.stringify(key.scopes)},\n  "key_tier": "${key.tier}"\n}`;
      setResp(respText);
      recordRun(
        {
          tenant: effectivePlayTenant,
          keyId: key.id,
          keyName: key.name,
          tier: key.tier,
          request: `${activeEndpoint.method} ${activeEndpoint.path}\n${body}`,
          status: 403,
          response: respText,
          note: `missing scope ${activeEndpoint.requiredScope}`,
        },
        actorName,
      );
      toast({
        title: "403 Forbidden",
        description: `Missing required scope "${activeEndpoint.requiredScope}".`,
        variant: "destructive",
      });
    }
  };

  const cols: Column<MarketingApiKey>[] = [
    {
      key: "name",
      header: "Key",
      sortValue: (r) => r.name,
      cell: (r) => (
        <button
          type="button"
          className="text-start font-medium text-primary hover:underline"
          onClick={() => setSel(r.id)}
        >
          {r.name}
          <span className="block font-mono text-[10px] font-normal text-muted-foreground">
            {r.tenant} · {r.prefix}
          </span>
        </button>
      ),
    },
    {
      key: "tier",
      header: "Tier",
      sortValue: (r) => r.tier,
      cell: (r) => (
        <StatusBadge tone={r.tier === "premium" ? "success" : r.tier === "sandbox" ? "muted" : "info"}>
          {r.tier}
        </StatusBadge>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (r) => r.status,
      cell: (r) => <StatusBadge tone={r.status === "active" ? "success" : "danger"}>{r.status}</StatusBadge>,
    },
    {
      key: "scopes",
      header: "Scopes",
      sortValue: (r) => r.scopes.length,
      cell: (r) => <span className="block max-w-[220px] whitespace-normal break-words font-mono text-[10px] leading-snug">{r.scopes.join(", ")}</span>,
    },
    {
      key: "breaches",
      header: "Breaches",
      numeric: true,
      sortValue: (r) => breachCountByKey.get(r.id) ?? 0,
      cell: (r) => {
        const count = breachCountByKey.get(r.id) ?? 0;
        return (
          <span className={cn("font-mono text-xs tabular-nums", count > 0 && "font-semibold text-destructive")}>
            {count}
          </span>
        );
      },
    },
    {
      key: "lastUsed",
      header: "Last used",
      sortValue: (r) => r.lastUsed,
      cell: (r) => <span className="text-xs text-muted-foreground">{r.lastUsed}</span>,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-end",
      cell: (r) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {!isReadOnly && r.status === "active" ? (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-6 text-[10px]"
                onClick={() => setSensitiveAction({ kind: "rotate", key: r })}
              >
                <RefreshCw className="me-1 h-3 w-3" />Rotate
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-6 text-[10px] text-destructive"
                onClick={() => setSensitiveAction({ kind: "revoke", key: r })}
              >
                Revoke
              </Button>
            </>
          ) : (
            <span className="text-[10px] text-muted-foreground">{r.status === "revoked" ? "Revoked" : "View only"}</span>
          )}
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageContent>
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  breachTotal > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    breachTotal > 0 ? "bg-amber-600 dark:bg-amber-400" : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {activeKeys.length} active keys · {breachTotal} breach event{breachTotal === 1 ? "" : "s"}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Marketing API Gateway Console
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Marketing-scoped API products, store-backed keys, live scope-checked playground, rate-limit breaches, and breaking changes.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExportCsv}
              disabled={keys.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("api-keys")}
            >
              <Key className="h-3.5 w-3.5" aria-hidden="true" /> Core API Keys
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> Ask Copilot
            </Button>
            {!isReadOnly ? (
              <Button
                size="sm"
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                onClick={() => setNewKeyOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Issue API Key
              </Button>
            ) : null}
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Marketing API metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">API Products</span>
              <Code2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {PRODUCTS.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {ALL_SCOPES.length} supported scopes
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Keys</span>
              <CheckCircle2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-emerald-700 dark:text-emerald-400">
              {activeKeys.length}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              {keys.length - activeKeys.length} revoked
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Rate-Limit Breaches</span>
              <ShieldAlert className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p
              className={cn(
                "mt-2 text-2xl font-semibold tracking-tight tabular-nums",
                breachTotal > 0 ? "text-rose-700 dark:text-rose-400" : "text-emerald-700 dark:text-emerald-400",
              )}
            >
              {breachTotal}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              Across {breaches.length} recorded incident{breaches.length === 1 ? "" : "s"}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Sandbox Keys</span>
              <Key className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {sandboxKeys.length}
            </p>
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              {runs.length} playground run{runs.length === 1 ? "" : "s"} logged
            </p>
          </div>
        </section>

        <Tabs defaultValue="keys">
          <TabsList className="flex flex-wrap justify-start">
            <TabsTrigger value="keys">Keys &amp; usage</TabsTrigger>
            <TabsTrigger value="playground">Playground</TabsTrigger>
            <TabsTrigger value="runs">Runs &amp; breaches</TabsTrigger>
            <TabsTrigger value="changes">Breaking changes</TabsTrigger>
          </TabsList>

          <TabsContent value="keys" className="mt-3 space-y-3">
            <Card>
              <CardContent className="grid gap-2 p-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                {PRODUCTS.map((p) => (
                  <div key={p.name} className="rounded border p-2">
                    <p className="font-semibold">{p.name}</p>
                    <p className="text-muted-foreground">{p.desc}</p>
                    <code className="text-[10px]">{p.scopes}</code>
                  </div>
                ))}
              </CardContent>
            </Card>
            <div className="grid gap-3">
              <DataTable
                columns={cols}
                data={keys}
                rowKey={(r) => r.id}
                onRowClick={(r) => setSel(r.id)}
                pageSize={6}
                searchableText={(r) => `${r.name} ${r.tenant} ${r.tier} ${r.status} ${r.scopes.join(" ")}`}
              />
              {key ? (
                <Card>
                  <CardContent className="space-y-3 p-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold">30d usage — {key.name}</p>
                        <p className="text-[11px] text-muted-foreground">{key.rateLimit} · {key.tier}</p>
                      </div>
                      <StatusBadge tone={key.status === "active" ? "success" : "danger"}>{key.status}</StatusBadge>
                    </div>
                    <AreaSeries
                      data={selectedUsage}
                      xKey="day"
                      yKey="calls"
                      height={140}
                      color="var(--brand-primary)"
                      label={`30-day usage trend for ${key.name}`}
                    />
                    {(breachCountByKey.get(key.id) ?? 0) > 0 && (
                      <p className="flex items-center gap-1.5 text-destructive">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {breachCountByKey.get(key.id)} rate-limit breach hit(s) recorded.
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1">
                      {key.scopes.map((s) => (
                        <Badge key={s} variant="outline" className="font-mono text-[10px]">
                          {s}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <Card>
                  <CardContent className="p-3 text-xs text-muted-foreground">
                    No marketing API keys found. Issue a key to inspect usage.
                  </CardContent>
                </Card>
              )}
            </div>
          </TabsContent>

          <TabsContent value="playground" className="mt-3 space-y-3">
            <Card>
              <CardContent className="space-y-3 p-4 text-xs">
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Sandbox tenant</Label>
                    <Select value={effectivePlayTenant} onValueChange={setPlayTenant}>
                      <SelectTrigger className="h-8" aria-label="Sandbox tenant">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(tenantNames.length ? tenantNames : ["Alpha Capital"]).map((t) => (
                          <SelectItem key={t} value={t}>{t}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">API Key</Label>
                    <Select value={key?.id ?? ""} onValueChange={setSel}>
                      <SelectTrigger className="h-8" aria-label="API Key">
                        <SelectValue placeholder="Select key" />
                      </SelectTrigger>
                      <SelectContent>
                        {keys.map((k) => (
                          <SelectItem key={k.id} value={k.id}>
                            {k.name} ({k.tier}{k.status === "revoked" ? ", revoked" : ""})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Endpoint</Label>
                    <Select
                      value={endpointId}
                      onValueChange={(nextId) => {
                        setEndpointId(nextId);
                        const nextEp = PLAYGROUND_ENDPOINTS.find((e) => e.id === nextId);
                        if (nextEp) setBody(nextEp.sampleBody);
                        setResp("");
                      }}
                    >
                      <SelectTrigger className="h-8 font-mono text-[11px]" aria-label="Endpoint">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PLAYGROUND_ENDPOINTS.map((ep) => (
                          <SelectItem key={ep.id} value={ep.id} className="font-mono text-[11px]">
                            {ep.method} {ep.path}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 px-3 py-2">
                  <code className="font-mono text-[11px]">
                    {activeEndpoint.method} https://api.alpha.one{activeEndpoint.path}
                  </code>
                  <span className="text-muted-foreground">·</span>
                  <span>
                    Requires scope <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">{activeEndpoint.requiredScope}</code>
                  </span>
                  {key ? (
                    <Badge
                      variant="outline"
                      className={cn(
                        "ms-auto text-[10px]",
                        selectedHasScope
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300",
                      )}
                    >
                      {selectedHasScope ? "Authorized" : key.status === "revoked" ? "Key revoked" : "Missing scope"}
                    </Badge>
                  ) : null}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="mk-api-body" className="text-xs">Request JSON payload</Label>
                  <Textarea
                    id="mk-api-body"
                    rows={6}
                    className="font-mono text-xs"
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" onClick={run} disabled={!key}>
                    <Play className="me-1 h-3 w-3" /> Run request
                  </Button>
                  <span className="text-muted-foreground">
                    Executions persist to the Runs &amp; breaches tab and record a single audit entry via the store.
                  </span>
                </div>
                {resp && (
                  <pre className="whitespace-pre-wrap rounded border bg-muted p-3 font-mono text-[11px]">
                    {resp}
                  </pre>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="runs" className="mt-3 space-y-3">
            <Card>
              <CardContent className="space-y-2 p-3 text-xs">
                <div className="flex items-center justify-between">
                  <p className="font-semibold">Recent playground runs ({runs.length})</p>
                  {!isReadOnly ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[10px]"
                      disabled={!key}
                      onClick={() => {
                        if (!key) return;
                        recordBreach({
                          keyId: key.id,
                          keyName: key.name,
                          tenant: key.tenant,
                          count: 1,
                          severity: "warning",
                        });
                        pushNotification({
                          title: "Rate-limit breach",
                          message: `${key.name} (${key.tenant}) hit the rate limit — recorded in the gateway console.`,
                          severity: "warning",
                          module: "marketing",
                        });
                        toast({
                          title: "Breach recorded",
                          description: "Pushed to the tenant alert subscription (AC-2).",
                        });
                      }}
                    >
                      <AlertTriangle className="me-1 h-3 w-3" /> Simulate breach
                    </Button>
                  ) : null}
                </div>
                {runs.length === 0 && (
                  <p className="text-muted-foreground">No runs yet — execute a request in the Playground tab.</p>
                )}
                {runs.slice(0, 8).map((r) => (
                  <div key={r.id} className="rounded border p-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">
                        {r.keyName} <span className="text-muted-foreground">· {r.tenant} · {r.tier}</span>
                      </span>
                      <StatusBadge tone={r.status === 201 ? "success" : "danger"}>{r.status}</StatusBadge>
                    </div>
                    <p className="mt-0.5 text-muted-foreground">
                      {r.note} · {new Date(r.at).toLocaleString()}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>
            <Card>
              <CardContent className="space-y-2 p-3 text-xs">
                <p className="font-semibold">Rate-limit breaches ({breaches.length})</p>
                {breaches.length === 0 && (
                  <p className="text-muted-foreground">
                    No breaches recorded. Use &quot;Simulate breach&quot; or wait for real traffic.
                  </p>
                )}
                {breaches.slice(0, 8).map((b) => (
                  <div key={b.id} className="rounded border p-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">
                        {b.keyName} <span className="text-muted-foreground">· {b.tenant}</span>
                      </span>
                      <StatusBadge tone={b.severity === "critical" ? "danger" : "warning"}>{b.severity}</StatusBadge>
                    </div>
                    <p className="mt-0.5 tabular-nums text-muted-foreground">
                      {b.count} hit(s) · {new Date(b.at).toLocaleString()}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="changes" className="mt-3">
            <Card>
              <CardContent className="space-y-2 p-3 text-xs">
                {CHANGES.map((c) => (
                  <div key={c.v} className="flex items-start gap-2 rounded border p-2">
                    <GitBranch className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <div>
                      <p className="font-mono text-[10px]">
                        {c.v} · <StatusBadge tone={c.sev === "breaking" ? "danger" : "muted"}>{c.sev}</StatusBadge>
                      </p>
                      <p>{c.note}</p>
                    </div>
                  </div>
                ))}
                <p className="text-muted-foreground">Feed ties to the platform changelog page.</p>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* Maker-checker: Rotate / Revoke */}
      {sensitiveAction ? (
        <SensitiveActionDialog
          open
          onOpenChange={(open) => {
            if (!open) setSensitiveAction(null);
          }}
          actionKey={
            sensitiveAction.kind === "rotate"
              ? "marketing_api.rotate"
              : "marketing_api.revoke"
          }
          title={
            sensitiveAction.kind === "rotate"
              ? `Rotate marketing key "${sensitiveAction.key.name}"`
              : `Revoke marketing key "${sensitiveAction.key.name}"`
          }
          consequence={
            sensitiveAction.kind === "rotate"
              ? "Issues a new key prefix immediately upon approval; the previous credential stops working."
              : `All Marketing API calls for ${sensitiveAction.key.tenant} using this key will fail with 401/403 immediately.`
          }
          blastRadius={[
            `Scopes: ${sensitiveAction.key.scopes.join(", ")}`,
            `Tier: ${sensitiveAction.key.tier} (${sensitiveAction.key.rateLimit})`,
            "Two-operator approval required — request expires in 10 minutes",
          ]}
          detail={`Marketing API key ${sensitiveAction.kind} · ${sensitiveAction.key.id}`}
          tenantId={resolveTenantId(sensitiveAction.key.tenant)}
          twoOperator
          requireReason
          beforeState={{
            id: sensitiveAction.key.id,
            status: sensitiveAction.key.status,
            prefix: sensitiveAction.key.prefix,
            tier: sensitiveAction.key.tier,
          }}
          afterState={
            sensitiveAction.kind === "rotate"
              ? {
                  id: sensitiveAction.key.id,
                  status: "active",
                  prefix: "mk_*** (rotated on approval)",
                  tier: sensitiveAction.key.tier,
                }
              : {
                  id: sensitiveAction.key.id,
                  status: "revoked",
                  prefix: sensitiveAction.key.prefix,
                  tier: sensitiveAction.key.tier,
                }
          }
          approvalPayload={{ keyId: sensitiveAction.key.id }}
          onExecute={() => undefined}
          onApprovalInitiated={() =>
            toast({
              title:
                sensitiveAction.kind === "rotate"
                  ? "Key rotation pending approval"
                  : "Key revocation pending approval",
              description: "A peer Super Admin must approve within 10 minutes in the Approval Center.",
            })
          }
        />
      ) : null}

      {/* Issue New Marketing API Key Dialog */}
      <Dialog open={newKeyOpen} onOpenChange={setNewKeyOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Issue Marketing API Key</DialogTitle>
            <DialogDescription>
              Create a tenant-scoped key persisted in the Marketing API console store.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="mk-key-name" className="text-xs">Key name</Label>
              <Input
                id="mk-key-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. segment-sync-worker"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Tenant</Label>
                <Select value={newTenant || tenantNames[0] || "Alpha Capital"} onValueChange={setNewTenant}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(tenantNames.length ? tenantNames : ["Alpha Capital"]).map((t) => (
                      <SelectItem key={t} value={t}>{t}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Rate-limit tier</Label>
                <Select value={newTier} onValueChange={(v) => setNewTier(v as "sandbox" | "standard" | "premium")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sandbox">sandbox</SelectItem>
                    <SelectItem value="standard">standard</SelectItem>
                    <SelectItem value="premium">premium</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Scopes</Label>
              <div className="grid grid-cols-2 gap-1.5 rounded-md border p-2.5 text-xs">
                {ALL_SCOPES.map((sc) => {
                  const checked = newScopes.includes(sc);
                  return (
                    <div key={sc} className="flex items-center gap-2">
                      <Checkbox
                        id={`new-scope-${sc}`}
                        checked={checked}
                        onCheckedChange={(v) =>
                          setNewScopes((prev) => (v ? [...prev, sc] : prev.filter((x) => x !== sc)))
                        }
                      />
                      <Label htmlFor={`new-scope-${sc}`} className="cursor-pointer font-mono text-[11px] font-normal">
                        {sc}
                      </Label>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewKeyOpen(false)}>Cancel</Button>
            <Button onClick={createKey} disabled={!newName.trim()}>Issue Key</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
