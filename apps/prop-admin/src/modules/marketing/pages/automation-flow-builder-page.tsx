"use client";

/**
 * M4.2 — Automation Flow Builder (spec §8.2).
 *
 * Node-based lifecycle canvas: palette (triggers / conditions / actions /
 * flow control — including prop-firm abandoned checkout, challenge failed,
 * WhatsApp dispatch, and single-use coupon issuance), pannable-zoomable grid
 * with Yes/No condition branch ports & labels, right inspector, validation
 * drawer that blocks publish, and a test-run stepper.
 */

import { useEffect, useRef, useState } from "react";
import { Page, PageHeader, PageContent } from "@/components/platform/page";
import { EmptyState } from "@/components/platform/guards";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { emitLifecycle } from "@pfaas/lifecycle";
import { upsertSharedPromoCoupon } from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  Activity,
  AlertTriangle,
  BadgeCheck,
  Bell,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Circle,
  Clock,
  Copy,
  Download,
  FileText,
  GitBranch,
  Layers,
  MessageCircle,
  MoreHorizontal,
  Play,
  Plus,
  Rocket,
  Save,
  Send,
  Shield,
  ShoppingBag,
  Square,
  Tag,
  Ticket,
  Trash2,
  Trophy,
  UserPlus,
  Wallet,
  Webhook,
  XCircle,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { listSegments } from "../segments-store";
import { relativeTime } from "@/modules/integrations/format";
import {
  NODE_GROUPS,
  createFlow,
  deleteFlow,
  duplicateFlow,
  getFlow,
  isTrigger,
  listFlows,
  listStudioTemplates,
  newNode,
  nodeMeta,
  publishFlow,
  saveFlow,
  validateFlow,
  type Flow,
  type FlowEdge,
  type FlowNodeType,
  type FlowNode,
  type ValidationIssue,
} from "../campaign-studio-store";

/* ------------------------------------------------------------------ */
/* Extended prop-firm palette & node metadata                          */
/* ------------------------------------------------------------------ */

type PropFirmNodeType =
  | FlowNodeType
  | "trigger.abandoned_checkout"
  | "trigger.challenge_failed"
  | "action.send_whatsapp"
  | "action.issue_single_use_coupon";

interface PaletteNodeDef {
  type: PropFirmNodeType;
  title: string;
  hint: string;
  iconKey: string;
}

const EXTRA_TRIGGERS: PaletteNodeDef[] = [
  {
    type: "trigger.abandoned_checkout",
    title: "Abandoned checkout",
    hint: "Trader drops off before completing payment",
    iconKey: "shopping-bag",
  },
  {
    type: "trigger.challenge_failed",
    title: "Challenge failed",
    hint: "Evaluation hits daily or max drawdown",
    iconKey: "alert-triangle",
  },
];

const EXTRA_ACTIONS: PaletteNodeDef[] = [
  {
    type: "action.send_whatsapp",
    title: "Send WhatsApp",
    hint: "Meta WhatsApp Cloud template message",
    iconKey: "message-circle",
  },
  {
    type: "action.issue_single_use_coupon",
    title: "Issue single-use coupon",
    hint: "Mint unique recovery or reset promo code",
    iconKey: "ticket",
  },
];

const EXTENDED_NODE_GROUPS: Array<{
  group: "Triggers" | "Conditions" | "Actions" | "Flow control";
  nodes: PaletteNodeDef[];
}> = NODE_GROUPS.map((g) => {
  if (g.group === "Triggers") {
    return { group: g.group, nodes: [...g.nodes, ...EXTRA_TRIGGERS] };
  }
  if (g.group === "Actions") {
    return { group: g.group, nodes: [...g.nodes, ...EXTRA_ACTIONS] };
  }
  return { group: g.group, nodes: [...g.nodes] };
});

function resolveNodeMeta(type: string): PaletteNodeDef {
  for (const g of EXTENDED_NODE_GROUPS) {
    const found = g.nodes.find((n) => n.type === type);
    if (found) return found;
  }
  const fallback = nodeMeta(type as FlowNodeType);
  return { ...fallback, type: fallback.type as PropFirmNodeType };
}

function buildExtendedNode(type: PropFirmNodeType, x = 120, y = 120): FlowNode {
  const extra = [...EXTRA_TRIGGERS, ...EXTRA_ACTIONS].find((n) => n.type === type);
  if (!extra) {
    return newNode(type as FlowNodeType, x, y);
  }
  const config: FlowNode["config"] = {};
  if (type === "action.send_whatsapp") {
    config.template = "";
    config.overridePolicy = false;
  }
  if (type === "action.issue_single_use_coupon") {
    config.prefix = "RECOVER";
    config.discountPct = 15;
    config.expiryHours = 48;
  }
  return {
    id: `n-${Math.random().toString(36).slice(2, 9)}`,
    type: type as FlowNodeType,
    title: extra.title,
    x,
    y,
    config,
  };
}

function isConditionNode(node: FlowNode): boolean {
  return node.type.startsWith("cond.");
}

function resolveEdgeBranch(
  fromNode: FlowNode,
  edge: FlowEdge,
  allEdges: FlowEdge[],
): "yes" | "no" | null {
  if (!isConditionNode(fromNode)) return null;
  if (fromNode.config.yesEdgeId === edge.id) return "yes";
  if (fromNode.config.noEdgeId === edge.id) return "no";
  const outgoing = allEdges.filter((e) => e.from === fromNode.id);
  const idx = outgoing.findIndex((e) => e.id === edge.id);
  if (idx === 0) return "yes";
  if (idx === 1) return "no";
  return idx % 2 === 0 ? "yes" : "no";
}

function validateExtendedFlow(flow: Flow): ValidationIssue[] {
  const base = validateFlow(flow);
  const extra: ValidationIssue[] = [];
  for (const n of flow.nodes) {
    const t = n.type as string;
    if (t === "action.send_whatsapp" && !n.config.template) {
      extra.push({
        nodeId: n.id,
        nodeName: n.title,
        severity: "error",
        message: `“${n.title}” has no WhatsApp template selected.`,
      });
    }
    if (t === "action.issue_single_use_coupon") {
      const pct = Number(n.config.discountPct);
      if (!Number.isFinite(pct) || pct < 1 || pct > 90) {
        extra.push({
          nodeId: n.id,
          nodeName: n.title,
          severity: "error",
          message: `“${n.title}” needs a discount percentage between 1% and 90%.`,
        });
      }
    }
  }
  return [...base, ...extra];
}

/* ------------------------------------------------------------------ */
/* Icons per node type                                                 */
/* ------------------------------------------------------------------ */

const TYPE_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  "trigger.form_submitted": FileText,
  "trigger.challenge_passed": Trophy,
  "trigger.challenge_failed": AlertTriangle,
  "trigger.abandoned_checkout": ShoppingBag,
  "trigger.payout_requested": Wallet,
  "trigger.payout_approved": BadgeCheck,
  "trigger.kyc_expiring": Shield,
  "trigger.dormant_30": Clock,
  "trigger.manual": UserPlus,
  "cond.attribute": GitBranch,
  "cond.segment": Layers,
  "cond.consent": Shield,
  "action.send_email": Send,
  "action.send_sms": Send,
  "action.send_whatsapp": MessageCircle,
  "action.send_push": Bell,
  "action.issue_single_use_coupon": Ticket,
  "action.wait_duration": Clock,
  "action.wait_window": CalendarClock,
  "action.update_tag": Tag,
  "action.update_crm": GitBranch,
  "action.webhook": Webhook,
  "control.end": Square,
  "control.goto": ChevronRight,
};

const NODE_W = 192;
const NODE_H = 66;

/** Ordered execution path for a test run — plain helper (no hooks). */
function computeTestPath(flow: Flow): FlowNode[] {
  if (flow.nodes.length === 0) return [];
  const trigger = flow.nodes.find((n) => isTrigger(n.type)) ?? flow.nodes[0];
  const order: FlowNode[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined = trigger.id;
  while (cursor && !seen.has(cursor) && order.length < 12) {
    seen.add(cursor);
    const node = flow.nodes.find((n) => n.id === cursor);
    if (!node) break;
    order.push(node);
    const outgoing = flow.edges.filter((e) => e.from === cursor);
    const yesEdge = isConditionNode(node)
      ? outgoing.find((e) => resolveEdgeBranch(node, e, flow.edges) === "yes") ?? outgoing[0]
      : outgoing[0];
    cursor = yesEdge?.to;
  }
  return order;
}

export function AutomationFlowBuilderPage() {
  const { router, navigate } = usePlatform();
  const paramFlow = router.params.flow;

  const [flowOrNull, setFlow] = useState<Flow | null>(() =>
    paramFlow ? (getFlow(paramFlow) ?? null) : null,
  );
  const [dirty, setDirty] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pendingFrom, setPendingFrom] = useState<{
    nodeId: string;
    branch?: "yes" | "no";
  } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<FlowNode | null>(null);
  const [confirmDeleteFlow, setConfirmDeleteFlow] = useState(false);
  const [undoBuffer, setUndoBuffer] = useState<{ label: string; restore: () => void } | null>(
    null,
  );
  const [newFlowOpen, setNewFlowOpen] = useState(false);
  const [newFlowName, setNewFlowName] = useState("");
  const [status, setStatus] = useState<Flow["status"]>("draft");

  /* Test run */
  const [testOpen, setTestOpen] = useState(false);
  const [testContact, setTestContact] = useState("an***@mail.com");
  const [runStep, setRunStep] = useState(-1);
  const [runLog, setRunLog] = useState<string[]>([]);
  const canvasRef = useRef<HTMLDivElement>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (flowOrNull) setStatus(flowOrNull.status);
  }, [flowOrNull?.id]);

  // Clean up pending undo timeout on unmount
  useEffect(() => {
    return () => {
      if (undoTimerRef.current) {
        clearTimeout(undoTimerRef.current);
        undoTimerRef.current = null;
      }
    };
  }, []);

  const handleCreateNewFlow = (name: string, trigger: PropFirmNodeType) => {
    const isCustomTrigger =
      trigger === "trigger.abandoned_checkout" || trigger === "trigger.challenge_failed";
    let f = createFlow(name, isCustomTrigger ? undefined : (trigger as FlowNodeType));
    if (isCustomTrigger) {
      const triggerNode = buildExtendedNode(trigger, 60, 80);
      f = saveFlow(f.id, { nodes: [triggerNode] }) ?? { ...f, nodes: [triggerNode] };
    }
    setNewFlowName("");
    setNewFlowOpen(false);
    setFlow(f);
    navigate("automation-flows", { flow: f.id });
  };

  /* ── Flow picker ── */
  if (!flowOrNull) {
    return (
      <Page>
        <PageHeader
          title="Automation Flows"
          description="Lifecycle automation: triggers → conditions → actions. Build once, run forever."
          icon={Activity}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const code = "FLOWBACK15";
                  upsertSharedPromoCoupon({
                    code,
                    discountPct: 15,
                    source: "winback",
                    description:
                      "15% Automation Flow Win-Back Batch offer — live in Trader Checkout",
                    active: true,
                    maxRedemptions: 200,
                  });
                  emitLifecycle({
                    entity: { kind: "comms", id: `flow-winback-${Date.now().toString(36)}` },
                    name: "comms.message-sent",
                    actor: "prop-admin",
                    key: `flow-winback:${code}:${Date.now()}`,
                    payload: {
                      channel: "email",
                      subject: `15% Dormant Trader Win-Back (${code})`,
                      body: `Your win-back automation batch dispatched promo code ${code} (15% off) to eligible dormant traders.`,
                      couponCode: code,
                    },
                  });
                  toast({
                    title: "Win-Back Batch Executed",
                    description: `Registered ${code} (15% off) in Trader Checkout & dispatched lifecycle campaign message.`,
                  });
                }}
              >
                <Send className="mr-1 h-3.5 w-3.5" /> Execute Win-Back Batch
              </Button>
              <Button size="sm" onClick={() => setNewFlowOpen(true)}>
                <Plus className="mr-1 h-4 w-4" /> New flow
              </Button>
            </div>
          }
        />
        <PageContent>
          {listFlows().length === 0 ? (
            <EmptyState
              title="No flows yet"
              description="Create your first automation or start from a template."
              action={
                <Button size="sm" onClick={() => setNewFlowOpen(true)}>
                  New flow
                </Button>
              }
              hint="Templates: Marketing → Template Library"
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {listFlows().map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFlow(f)}
                  className="rounded-lg border bg-card p-4 text-left transition-shadow hover:shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <span className="truncate text-sm font-semibold">{f.name}</span>
                    <Badge
                      variant={
                        f.status === "active"
                          ? "default"
                          : f.status === "paused"
                            ? "secondary"
                            : "outline"
                      }
                    >
                      {f.status === "active"
                        ? "Active"
                        : f.status === "paused"
                          ? "Paused"
                          : "Draft"}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {f.nodes.length} nodes · v{f.version} · {f.enrolled.toLocaleString()} enrolled
                  </p>
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Updated {relativeTime(f.updatedAt)}
                  </p>
                </button>
              ))}
            </div>
          )}
        </PageContent>
        <NewFlowDialog
          open={newFlowOpen}
          onOpenChange={setNewFlowOpen}
          name={newFlowName}
          onNameChange={setNewFlowName}
          onCreate={handleCreateNewFlow}
        />
      </Page>
    );
  }

  /* ── Derived ── */
  const flow: Flow = flowOrNull;
  const selected = flow.nodes.find((n) => n.id === selectedId) ?? null;
  const triggerChooser = flow.nodes.length === 0;

  const patch = (p: Partial<Flow>) => {
    setFlow((f) => (f ? { ...f, ...p } : f));
    setDirty(true);
  };

  const patchNode = (id: string, p: Partial<FlowNode>) => {
    setFlow((f) =>
      f ? { ...f, nodes: f.nodes.map((n) => (n.id === id ? { ...n, ...p } : n)) } : f,
    );
    setDirty(true);
  };

  const patchNodeConfig = (id: string, key: string, value: string | boolean | number) => {
    setFlow((f) =>
      f
        ? {
            ...f,
            nodes: f.nodes.map((n) =>
              n.id === id ? { ...n, config: { ...n.config, [key]: value } } : n,
            ),
          }
        : f,
    );
    setDirty(true);
  };

  function addNode(type: PropFirmNodeType, x?: number, y?: number) {
    const offset = flow.nodes.length * 24;
    const node = buildExtendedNode(type, x ?? 80 + (offset % 600), y ?? 80 + (offset % 300));
    patch({ nodes: [...flow.nodes, node] });
    setSelectedId(node.id);
    toast({ title: "Node added", description: `“${node.title}” placed on the canvas.` });
  }

  function connectPorts(fromId: string, toId: string, branch?: "yes" | "no") {
    if (fromId === toId) return;
    if (flow.edges.some((e) => e.from === fromId && e.to === toId)) {
      toast({ title: "Already connected", description: "These nodes already share an edge." });
      setPendingFrom(null);
      return;
    }
    const edgeId = `e-${Date.now()}`;
    const nextEdges: FlowEdge[] = [...flow.edges, { id: edgeId, from: fromId, to: toId }];

    // If connecting from a condition node's Yes/No port, record the branch edge id on node.config
    let nextNodes = flow.nodes;
    const sourceNode = flow.nodes.find((n) => n.id === fromId);
    if (sourceNode && isConditionNode(sourceNode) && branch) {
      const configKey = branch === "yes" ? "yesEdgeId" : "noEdgeId";
      nextNodes = flow.nodes.map((n) =>
        n.id === fromId ? { ...n, config: { ...n.config, [configKey]: edgeId } } : n,
      );
    }

    patch({ nodes: nextNodes, edges: nextEdges });
    setPendingFrom(null);
    toast({
      title: "Connected",
      description: branch
        ? `Connected ${branch === "yes" ? "Yes" : "No"} branch.`
        : "Edge created.",
    });
  }

  function deleteNode(node: FlowNode) {
    // Capture exact immutable pre-delete snapshot so undo never duplicates nodes or edges
    const snapshotNodes = flow.nodes.map((n) => ({ ...n, config: { ...n.config } }));
    const snapshotEdges = flow.edges.map((e) => ({ ...e }));

    patch({
      nodes: flow.nodes.filter((n) => n.id !== node.id),
      edges: flow.edges.filter((e) => e.from !== node.id && e.to !== node.id),
    });
    setSelectedId(null);
    setConfirmDelete(null);

    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
    }

    setUndoBuffer({
      label: `Deleted “${node.title}”`,
      restore: () => {
        if (undoTimerRef.current) {
          clearTimeout(undoTimerRef.current);
          undoTimerRef.current = null;
        }
        patch({ nodes: snapshotNodes, edges: snapshotEdges });
        setSelectedId(node.id);
        setUndoBuffer(null);
      },
    });

    undoTimerRef.current = setTimeout(() => {
      setUndoBuffer(null);
      undoTimerRef.current = null;
    }, 6000);
  }

  function duplicateNode(node: FlowNode) {
    const copy: FlowNode = {
      ...node,
      id: `n-${Math.random().toString(36).slice(2, 9)}`,
      x: node.x + 32,
      y: node.y + 32,
      config: { ...node.config },
    };
    patch({ nodes: [...flow.nodes, copy] });
    setSelectedId(copy.id);
    toast({ title: "Node duplicated" });
  }

  function handleSave() {
    saveFlow(flow.id, { name: flow.name, nodes: flow.nodes, edges: flow.edges, status });
    setDirty(false);
    setIssues(validateExtendedFlow(flow));
    toast({ title: "Flow saved", description: `${flow.name} — draft graph persisted.` });
  }

  function handleValidate() {
    const found = validateExtendedFlow(flow);
    setIssues(found);
    setDrawerOpen(true);
    if (found.length === 0) {
      toast({ title: "Validation passed", description: "No errors or warnings." });
    }
  }

  function handlePublish() {
    saveFlow(flow.id, { name: flow.name, nodes: flow.nodes, edges: flow.edges, status });
    const allIssues = validateExtendedFlow(flow);
    if (allIssues.some((i) => i.severity === "error")) {
      setIssues(allIssues);
      setDrawerOpen(true);
      toast({
        title: "Publish blocked",
        description: `${allIssues.filter((i) => i.severity === "error").length} error(s) must be fixed first.`,
      });
      return;
    }
    const result = publishFlow(flow.id);
    setIssues(result.issues);
    if (!result.ok) {
      setDrawerOpen(true);
      toast({
        title: "Publish blocked",
        description: `${result.issues.filter((i) => i.severity === "error").length} error(s) must be fixed first.`,
      });
      return;
    }
    if (result.flow) setFlow(result.flow);
    setStatus("active");
    setDirty(false);
    toast({ title: "Published", description: `${flow.name} is now live as an immutable version.` });
  }

  function jumpToIssue(issue: ValidationIssue) {
    if (!issue.nodeId) return;
    setSelectedId(issue.nodeId);
    const node = flow.nodes.find((n) => n.id === issue.nodeId);
    if (node && canvasRef.current) {
      canvasRef.current.scrollTo({
        left: Math.max(0, node.x - 120),
        top: Math.max(0, node.y - 120),
        behavior: "smooth",
      });
    }
  }

  /* ── Test run ── */
  const testPath = computeTestPath(flow);

  function startRun() {
    setTestOpen(true);
    setRunStep(-1);
    setRunLog([`Test run started for ${testContact}`]);
  }

  function stepRun() {
    const next = runStep + 1;
    if (next >= testPath.length) {
      setRunLog((l) => [...l, "Run complete — path exhausted."]);
      return;
    }
    const node = testPath[next];
    setRunStep(next);
    const suffix = node.type.startsWith("action.send")
      ? " (dispatched)"
      : isConditionNode(node)
        ? " → evaluated Yes branch"
        : (node.type as string) === "action.issue_single_use_coupon"
          ? ` → minted ${String(node.config.prefix || "RECOVER")}-${String(node.config.discountPct || 15)} (${node.config.discountPct || 15}% off)`
          : "";
    setRunLog((l) => [...l, `${next + 1}. ${node.title} [${node.type}] → ok${suffix}`]);
  }

  function exportJson() {
    const blob = new Blob(
      [JSON.stringify({ name: flow.name, nodes: flow.nodes, edges: flow.edges }, null, 2)],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${flow.name.replace(/\s+/g, "-").toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Exported", description: `${flow.name}.json downloaded.` });
  }

  const nodeFill = (n: FlowNode) => {
    if (selectedId === n.id) return "border-primary ring-1 ring-primary";
    if (runStep >= 0 && testPath.findIndex((t) => t.id === n.id) === runStep) {
      return "border-emerald-500 ring-2 ring-emerald-400/60";
    }
    if (
      runStep >= 0 &&
      testPath.some((t) => t.id === n.id) &&
      testPath.findIndex((t) => t.id === n.id) < runStep
    ) {
      return "border-emerald-400/60 bg-emerald-50/50 dark:bg-emerald-950/20";
    }
    return "bg-card hover:border-primary/40";
  };

  return (
    <Page>
      <PageHeader
        title={flow.name}
        description={`${flow.nodes.length} nodes · ${flow.edges.length} edges · v${flow.version}${dirty ? " · unsaved changes" : ""}`}
        icon={Activity}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={status}
              onValueChange={(v) => {
                setStatus(v as Flow["status"]);
                setDirty(true);
              }}
            >
              <SelectTrigger className="h-8 w-[110px] text-xs" aria-label="Flow status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="draft">Draft</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="paused">Paused</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={`v${flow.version}`}
              onValueChange={(v) =>
                toast({
                  title: `${v} is immutable`,
                  description: "Restore older versions from Flow Detail → Versions.",
                })
              }
            >
              <SelectTrigger className="h-8 w-[80px] text-xs" aria-label="Version">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(flow.versions.length
                  ? flow.versions
                  : [{ version: 0, author: "—", publishedAt: "", summary: "Draft" }]
                ).map((v) => (
                  <SelectItem key={v.version} value={`v${v.version}`}>
                    v{v.version}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" onClick={handleValidate}>
              <CheckCircle2 className="mr-1 h-4 w-4" /> Validate
            </Button>
            <Button variant="outline" size="sm" onClick={handleSave} disabled={!dirty}>
              <Save className="mr-1 h-4 w-4" /> Save
            </Button>
            <Button size="sm" onClick={handlePublish}>
              <Rocket className="mr-1 h-4 w-4" /> Publish
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" aria-label="More actions">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onClick={() => {
                    const copy = duplicateFlow(flow.id);
                    if (copy) {
                      setFlow(copy);
                      navigate("automation-flows", { flow: copy.id });
                      toast({ title: "Flow duplicated", description: copy.name });
                    }
                  }}
                >
                  <Copy className="mr-2 h-4 w-4" /> Duplicate
                </DropdownMenuItem>
                <DropdownMenuItem onClick={exportJson}>
                  <Download className="mr-2 h-4 w-4" /> Export JSON
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive"
                  onClick={() => setConfirmDeleteFlow(true)}
                >
                  <Trash2 className="mr-2 h-4 w-4" /> Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setFlow(null);
                navigate("automation-flows");
              }}
            >
              All flows
            </Button>
          </div>
        }
      />

      <PageContent>
        {router.params.restored && (
          <div className="rounded-lg border border-amber-400/60 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
            Restored from v{router.params.restored} — you are editing a new draft. Live traffic
            continues on v{flow.version} until you publish.
          </div>
        )}

        {/* Undo strip */}
        {undoBuffer && (
          <div className="flex items-center justify-between rounded-lg border bg-muted px-3 py-2 text-xs">
            <span>{undoBuffer.label}</span>
            <Button
              variant="outline"
              size="sm"
              className="h-6 px-2 text-[10px]"
              onClick={undoBuffer.restore}
            >
              Undo
            </Button>
          </div>
        )}

        {/* Trigger chooser for empty flows */}
        {triggerChooser && <TriggerChooser onPick={(t) => addNode(t, 80, 80)} />}

        <div className="grid gap-4 xl:grid-cols-[225px_1fr_300px]">
          {/* ── Palette ── */}
          <Card className="xl:sticky xl:top-4 xl:self-start">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Node palette</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {EXTENDED_NODE_GROUPS.map((g) => (
                <div key={g.group}>
                  <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {g.group}
                  </p>
                  <div className="space-y-1">
                    {g.nodes.map((n) => {
                      const Icon = TYPE_ICON[n.type] ?? Circle;
                      return (
                        <button
                          key={n.type}
                          type="button"
                          draggable
                          onDragStart={(e) => e.dataTransfer.setData("text/node-type", n.type)}
                          onClick={() => addNode(n.type)}
                          title={n.hint}
                          className="flex w-full items-center gap-2 rounded-md border bg-background px-2 py-1.5 text-left text-xs transition-colors hover:border-primary/50 hover:bg-primary/5"
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0 text-primary" />
                          <span className="truncate">{n.title}</span>
                          <Plus className="ml-auto h-3 w-3 shrink-0 text-muted-foreground" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* ── Canvas ── */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                {pendingFrom ? (
                  <>
                    <span className="h-2 w-2 animate-pulse rounded-full bg-primary" />
                    Click an input port to connect{" "}
                    {pendingFrom.branch ? (
                      <strong className="uppercase">{pendingFrom.branch}</strong>
                    ) : null}{" "}
                    from “{flow.nodes.find((n) => n.id === pendingFrom.nodeId)?.title}”
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-5 px-1 text-[10px]"
                      onClick={() => setPendingFrom(null)}
                    >
                      Cancel
                    </Button>
                  </>
                ) : (
                  "Drag nodes from palette · click right port (or Yes/No port on conditions) then left port to connect"
                )}
              </span>
              <span className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 w-6 p-0"
                  aria-label="Zoom out"
                  onClick={() => setZoom((z) => Math.max(0.5, z - 0.1))}
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </Button>
                <span className="w-9 text-center">{Math.round(zoom * 100)}%</span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 w-6 p-0"
                  aria-label="Zoom in"
                  onClick={() => setZoom((z) => Math.min(1.5, z + 0.1))}
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </Button>
              </span>
            </div>

            <div
              ref={canvasRef}
              className="relative h-[500px] overflow-auto rounded-lg border bg-muted/30"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setSelectedId(null);
                  setPendingFrom(null);
                }
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const type = e.dataTransfer.getData("text/node-type") as PropFirmNodeType;
                if (!type) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const x = (e.clientX - rect.left + e.currentTarget.scrollLeft) / zoom;
                const y = (e.clientY - rect.top + e.currentTarget.scrollTop) / zoom;
                addNode(type, Math.round(x - NODE_W / 2), Math.round(y - NODE_H / 2));
              }}
            >
              <div
                className="relative"
                style={{
                  width: 2200,
                  height: 1100,
                  transform: `scale(${zoom})`,
                  transformOrigin: "top left",
                  backgroundImage:
                    "linear-gradient(to right, rgba(120,120,120,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(120,120,120,0.12) 1px, transparent 1px)",
                  backgroundSize: "24px 24px",
                }}
              >
                {/* Edges */}
                <svg className="pointer-events-none absolute inset-0 h-full w-full">
                  {flow.edges.map((e) => {
                    const from = flow.nodes.find((n) => n.id === e.from);
                    const to = flow.nodes.find((n) => n.id === e.to);
                    if (!from || !to) return null;
                    const branch = resolveEdgeBranch(from, e, flow.edges);
                    const x1 = from.x + NODE_W;
                    const y1 =
                      branch === "yes"
                        ? from.y + Math.round(NODE_H * 0.28)
                        : branch === "no"
                          ? from.y + Math.round(NODE_H * 0.72)
                          : from.y + NODE_H / 2;
                    const x2 = to.x;
                    const y2 = to.y + NODE_H / 2;
                    const midX = (x1 + x2) / 2;
                    const midY = (y1 + y2) / 2;
                    const strokeColor =
                      branch === "yes"
                        ? "#10b981"
                        : branch === "no"
                          ? "#e11d48"
                          : "hsl(var(--primary))";
                    const markerId =
                      branch === "yes"
                        ? "url(#arrow-yes)"
                        : branch === "no"
                          ? "url(#arrow-no)"
                          : "url(#arrow)";
                    const labelX = x1 + (x2 - x1) * 0.28;
                    const labelY = y1 + (y2 - y1) * 0.28;

                    return (
                      <g key={e.id}>
                        <path
                          d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
                          stroke={strokeColor}
                          strokeWidth={1.75}
                          fill="none"
                          markerEnd={markerId}
                        />
                        {branch && (
                          <g transform={`translate(${labelX}, ${labelY})`}>
                            <rect
                              x={-16}
                              y={-9}
                              width={32}
                              height={18}
                              rx={9}
                              fill={branch === "yes" ? "#ecfdf5" : "#fff1f2"}
                              stroke={strokeColor}
                              strokeWidth={1}
                            />
                            <text
                              x={0}
                              y={3.5}
                              textAnchor="middle"
                              fontSize={9}
                              fontWeight={700}
                              fill={branch === "yes" ? "#047857" : "#be123c"}
                            >
                              {branch === "yes" ? "Yes" : "No"}
                            </text>
                          </g>
                        )}
                        <circle
                          cx={midX}
                          cy={midY}
                          r={7}
                          fill="hsl(var(--card))"
                          stroke={strokeColor}
                          strokeWidth={1}
                          className="pointer-events-auto cursor-pointer"
                          onClick={() => {
                            patch({ edges: flow.edges.filter((x) => x.id !== e.id) });
                            toast({ title: "Edge removed" });
                          }}
                        >
                          <title>Remove connection</title>
                        </circle>
                      </g>
                    );
                  })}
                  <defs>
                    <marker
                      id="arrow"
                      viewBox="0 0 10 10"
                      refX={8}
                      refY={5}
                      markerWidth={6}
                      markerHeight={6}
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 0 L 10 5 L 0 10 z" fill="hsl(var(--primary))" />
                    </marker>
                    <marker
                      id="arrow-yes"
                      viewBox="0 0 10 10"
                      refX={8}
                      refY={5}
                      markerWidth={6}
                      markerHeight={6}
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 0 L 10 5 L 0 10 z" fill="#10b981" />
                    </marker>
                    <marker
                      id="arrow-no"
                      viewBox="0 0 10 10"
                      refX={8}
                      refY={5}
                      markerWidth={6}
                      markerHeight={6}
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 0 L 10 5 L 0 10 z" fill="#e11d48" />
                    </marker>
                  </defs>
                </svg>

                {/* Nodes */}
                {flow.nodes.map((n) => {
                  const meta = resolveNodeMeta(n.type);
                  const Icon = TYPE_ICON[n.type] ?? Circle;
                  const condNode = isConditionNode(n);
                  const unconfigured =
                    (n.type.startsWith("action.send") && !n.config.template) ||
                    (n.type === "cond.segment" && !n.config.segmentId);
                  return (
                    <div
                      key={n.id}
                      className={`absolute rounded-lg border-2 bg-card p-2 shadow-sm transition-colors ${nodeFill(n)}`}
                      style={{ left: n.x, top: n.y, width: NODE_W, minHeight: NODE_H }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedId(n.id);
                      }}
                    >
                      <div className="flex items-center gap-1.5">
                        <Icon className="h-3.5 w-3.5 shrink-0 text-primary" />
                        <span className="truncate text-xs font-medium">{n.title}</span>
                        <span
                          className={`ml-auto h-2 w-2 shrink-0 rounded-full ${
                            unconfigured
                              ? "bg-destructive"
                              : n.type.startsWith("trigger")
                                ? "bg-emerald-500"
                                : "bg-primary/60"
                          }`}
                          title={unconfigured ? "Not configured" : "Configured"}
                        />
                      </div>
                      <p className="mt-0.5 truncate pr-5 text-[10px] text-muted-foreground">
                        {meta.hint}
                      </p>

                      {/* Selected affordances */}
                      {selectedId === n.id && (
                        <div className="absolute -top-7 right-0 flex gap-1">
                          <button
                            type="button"
                            className="rounded border bg-background p-1 text-muted-foreground hover:text-foreground"
                            aria-label="Duplicate node"
                            onClick={(e) => {
                              e.stopPropagation();
                              duplicateNode(n);
                            }}
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            className="rounded border bg-background p-1 text-muted-foreground hover:text-destructive"
                            aria-label="Delete node"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDelete(n);
                            }}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      )}

                      {/* Output port(s): Yes/No branch ports for condition nodes */}
                      {condNode ? (
                        <>
                          <button
                            type="button"
                            aria-label={`Yes branch output port for ${n.title}`}
                            title="Connect Yes branch"
                            className={`absolute -right-2.5 top-[28%] flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded-full border-2 bg-emerald-50 text-[8px] font-bold text-emerald-700 transition-transform hover:scale-125 dark:bg-emerald-950 dark:text-emerald-300 ${
                              pendingFrom?.nodeId === n.id && pendingFrom.branch === "yes"
                                ? "border-emerald-600 ring-2 ring-emerald-400/50"
                                : "border-emerald-500"
                            }`}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (pendingFrom) {
                                connectPorts(pendingFrom.nodeId, n.id, pendingFrom.branch);
                              } else {
                                setPendingFrom({ nodeId: n.id, branch: "yes" });
                              }
                            }}
                          >
                            Y
                          </button>
                          <button
                            type="button"
                            aria-label={`No branch output port for ${n.title}`}
                            title="Connect No branch"
                            className={`absolute -right-2.5 top-[72%] flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded-full border-2 bg-rose-50 text-[8px] font-bold text-rose-700 transition-transform hover:scale-125 dark:bg-rose-950 dark:text-rose-300 ${
                              pendingFrom?.nodeId === n.id && pendingFrom.branch === "no"
                                ? "border-rose-600 ring-2 ring-rose-400/50"
                                : "border-rose-500"
                            }`}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (pendingFrom) {
                                connectPorts(pendingFrom.nodeId, n.id, pendingFrom.branch);
                              } else {
                                setPendingFrom({ nodeId: n.id, branch: "no" });
                              }
                            }}
                          >
                            N
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          aria-label="Output port"
                          className={`absolute -right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full border-2 bg-background transition-transform hover:scale-125 ${
                            pendingFrom?.nodeId === n.id
                              ? "border-primary bg-primary/30"
                              : "border-primary/60"
                          }`}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (pendingFrom) {
                              connectPorts(pendingFrom.nodeId, n.id, pendingFrom.branch);
                            } else {
                              setPendingFrom({ nodeId: n.id });
                            }
                          }}
                        />
                      )}

                      {/* Input port */}
                      <button
                        type="button"
                        aria-label="Input port"
                        className={`absolute -left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full border-2 bg-background transition-transform hover:scale-125 ${
                          pendingFrom && pendingFrom.nodeId !== n.id
                            ? "border-emerald-500"
                            : "border-primary/60"
                        }`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (pendingFrom) {
                            connectPorts(pendingFrom.nodeId, n.id, pendingFrom.branch);
                          }
                        }}
                      />
                    </div>
                  );
                })}
              </div>

              {/* Minimap */}
              <div className="pointer-events-none absolute bottom-3 right-3 h-24 w-40 rounded-md border bg-background/90 p-1">
                {flow.nodes.map((n) => (
                  <span
                    key={n.id}
                    className={`absolute h-1.5 w-3 rounded-sm ${
                      n.id === selectedId ? "bg-primary" : "bg-muted-foreground/50"
                    }`}
                    style={{ left: `${(n.x / 2200) * 100}%`, top: `${(n.y / 1100) * 100}%` }}
                  />
                ))}
              </div>
            </div>

            {/* Test run controls */}
            <div className="flex flex-wrap items-center gap-2">
              {!testOpen ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={startRun}
                  disabled={flow.nodes.length === 0}
                >
                  <Play className="mr-1 h-4 w-4" /> Test run
                </Button>
              ) : (
                <>
                  <Select value={testContact} onValueChange={setTestContact}>
                    <SelectTrigger className="h-8 w-[180px] text-xs" aria-label="Sample contact">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {[
                        "an***@mail.com",
                        "rk***@proton.me",
                        "+49 •••• 4821",
                        "ps***@gmail.com",
                      ].map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    size="sm"
                    onClick={stepRun}
                    disabled={runStep >= testPath.length - 1 && runStep >= 0}
                  >
                    Step {Math.max(runStep + 1, 0)}/{testPath.length || 1}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setTestOpen(false);
                      setRunStep(-1);
                      setRunLog([]);
                    }}
                  >
                    Exit test run
                  </Button>
                </>
              )}
              {runLog.length > 0 && (
                <div className="max-h-16 flex-1 overflow-auto rounded-md border bg-muted/50 px-3 py-1.5 font-mono text-[10px] leading-relaxed text-muted-foreground">
                  {runLog.map((l, i) => (
                    <div key={i}>{l}</div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* ── Inspector ── */}
          <Card className="xl:sticky xl:top-4 xl:self-start">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Inspector</CardTitle>
            </CardHeader>
            <CardContent>
              {!selected ? (
                <p className="text-xs text-muted-foreground">
                  Select a node on the canvas to configure it. Send nodes need a template; segment
                  splits need an audience — unconfigured nodes block publish.
                </p>
              ) : (
                <NodeInspector
                  node={selected}
                  onTitle={(t) => patchNode(selected.id, { title: t })}
                  onConfig={(k, v) => patchNodeConfig(selected.id, k, v)}
                />
              )}
            </CardContent>
          </Card>
        </div>

        {/* ── Validation drawer ── */}
        {drawerOpen && (
          <Card className="border-t-4">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm">
                  Validation{" "}
                  <span className="ml-1 text-muted-foreground">
                    ({issues.filter((i) => i.severity === "error").length} errors,{" "}
                    {issues.filter((i) => i.severity === "warning").length} warnings)
                  </span>
                </CardTitle>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => setDrawerOpen(false)}>
                    Close
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {issues.length === 0 ? (
                <p className="text-xs text-emerald-600">No issues — ready to publish.</p>
              ) : (
                issues.map((issue, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => jumpToIssue(issue)}
                    className={`flex w-full items-center gap-2 rounded-md border p-2 text-left text-xs transition-colors hover:bg-muted/50 ${
                      issue.severity === "error"
                        ? "border-destructive/40"
                        : "border-amber-400/50"
                    }`}
                  >
                    {issue.severity === "error" ? (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-destructive" />
                    ) : (
                      <AlertTriangleIcon />
                    )}
                    <span className="flex-1">{issue.message}</span>
                    {issue.nodeId && (
                      <Badge variant="outline" className="text-[10px]">
                        Jump to node
                      </Badge>
                    )}
                  </button>
                ))
              )}
            </CardContent>
          </Card>
        )}
      </PageContent>

      {/* Delete node confirm */}
      <AlertDialog open={!!confirmDelete} onOpenChange={(o) => !o && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete node “{confirmDelete?.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              The node and its connections are removed. You can undo from the strip above for a few
              seconds.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirmDelete && deleteNode(confirmDelete)}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete flow confirm */}
      <AlertDialog open={confirmDeleteFlow} onOpenChange={setConfirmDeleteFlow}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete flow “{flow.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the draft graph and version history. Active enrollments exit the flow.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                deleteFlow(flow.id);
                setFlow(null);
                navigate("automation-flows");
                toast({ title: "Flow deleted", description: flow.name });
              }}
            >
              Delete flow
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* New flow dialog */}
      <NewFlowDialog
        open={newFlowOpen}
        onOpenChange={setNewFlowOpen}
        name={newFlowName}
        onNameChange={setNewFlowName}
        onCreate={handleCreateNewFlow}
      />
    </Page>
  );
}

/* ──────────────────────────────────────────────────────────────────── */
/* Sub-components                                                       */
/* ──────────────────────────────────────────────────────────────────── */

function AlertTriangleIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-3.5 w-3.5 shrink-0 text-amber-600"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
    </svg>
  );
}

function TriggerChooser({ onPick }: { onPick: (t: PropFirmNodeType) => void }) {
  const triggers = EXTENDED_NODE_GROUPS.find((g) => g.group === "Triggers")!.nodes;
  return (
    <Card className="border-dashed">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Choose the entry event</CardTitle>
        <p className="text-xs text-muted-foreground">
          Every flow starts with one trigger — the platform event that enrolls contacts.
        </p>
      </CardHeader>
      <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {triggers.map((t) => {
          const Icon = TYPE_ICON[t.type] ?? Circle;
          return (
            <button
              key={t.type}
              type="button"
              onClick={() => onPick(t.type)}
              className="flex items-start gap-2 rounded-lg border p-3 text-left transition-colors hover:border-primary/50 hover:bg-primary/5"
            >
              <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>
                <span className="block text-sm font-medium">{t.title}</span>
                <span className="block text-[11px] text-muted-foreground">{t.hint}</span>
              </span>
            </button>
          );
        })}
      </CardContent>
    </Card>
  );
}

function NewFlowDialog({
  open,
  onOpenChange,
  name,
  onNameChange,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  name: string;
  onNameChange: (v: string) => void;
  onCreate: (name: string, trigger: PropFirmNodeType) => void;
}) {
  const [trigger, setTrigger] = useState<PropFirmNodeType>("trigger.challenge_passed");
  const triggers = EXTENDED_NODE_GROUPS.find((g) => g.group === "Triggers")!.nodes;
  if (!open) return null;
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>New automation flow</AlertDialogTitle>
          <AlertDialogDescription>
            Name it and pick the entry trigger — you can change everything later.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-3">
          <div>
            <Label htmlFor="flow-name" className="text-xs">
              Flow name
            </Label>
            <Input
              id="flow-name"
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="e.g. Abandoned checkout WhatsApp recovery"
              className="mt-1"
            />
          </div>
          <div>
            <Label className="text-xs">Entry trigger</Label>
            <Select value={trigger} onValueChange={(v) => setTrigger(v as PropFirmNodeType)}>
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {triggers.map((t) => (
                  <SelectItem key={t.type} value={t.type}>
                    {t.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={!name.trim()}
            onClick={() => onCreate(name.trim(), trigger)}
          >
            Create flow
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function NodeInspector({
  node,
  onTitle,
  onConfig,
}: {
  node: FlowNode;
  onTitle: (t: string) => void;
  onConfig: (key: string, value: string | boolean | number) => void;
}) {
  const nodeType = node.type as string;
  const isSend = nodeType.startsWith("action.send");
  const isCoupon = nodeType === "action.issue_single_use_coupon";

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        {(() => {
          const Icon = TYPE_ICON[nodeType] ?? Circle;
          return <Icon className="h-4 w-4 text-primary" />;
        })()}
        <Badge variant="outline" className="text-[10px]">
          {nodeType}
        </Badge>
      </div>

      <div>
        <Label htmlFor="node-title" className="text-xs">
          Node label
        </Label>
        <Input
          id="node-title"
          value={node.title}
          onChange={(e) => onTitle(e.target.value)}
          className="mt-1 h-8"
        />
      </div>

      {isSend && (
        <>
          <div>
            <Label className="text-xs">
              {nodeType === "action.send_whatsapp" ? "WhatsApp Template" : "Template"}
            </Label>
            <Select
              value={(node.config.template as string) || ""}
              onValueChange={(v) => onConfig("template", v)}
            >
              <SelectTrigger className="mt-1 h-8">
                <SelectValue placeholder="Select a template…" />
              </SelectTrigger>
              <SelectContent>
                {listStudioTemplates().map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!node.config.template && (
              <p className="mt-1 text-[11px] text-destructive">
                Required — publish is blocked until set.
              </p>
            )}
          </div>
          <div className="flex items-center justify-between">
            <div>
              <Label htmlFor="override-policy" className="text-xs">
                Override quiet-hours policy
              </Label>
              <p className="text-[10px] text-muted-foreground">
                Off = M2.4 quiet-hours policy always wins.
              </p>
            </div>
            <Switch
              id="override-policy"
              checked={node.config.overridePolicy === true}
              onCheckedChange={(v) => onConfig("overridePolicy", v)}
            />
          </div>
        </>
      )}

      {isCoupon && (
        <div className="space-y-2.5">
          <div>
            <Label htmlFor="coupon-prefix" className="text-xs">
              Code prefix
            </Label>
            <Input
              id="coupon-prefix"
              value={(node.config.prefix as string) || "RECOVER"}
              onChange={(e) => onConfig("prefix", e.target.value.toUpperCase())}
              className="mt-1 h-8 font-mono text-xs"
              placeholder="RECOVER"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label htmlFor="coupon-pct" className="text-xs">
                Discount (%)
              </Label>
              <Input
                id="coupon-pct"
                type="number"
                min={1}
                max={90}
                value={Number(node.config.discountPct ?? 15)}
                onChange={(e) => onConfig("discountPct", Number(e.target.value))}
                className="mt-1 h-8 text-xs"
              />
            </div>
            <div>
              <Label htmlFor="coupon-exp" className="text-xs">
                Expires (hours)
              </Label>
              <Input
                id="coupon-exp"
                type="number"
                min={1}
                max={720}
                value={Number(node.config.expiryHours ?? 48)}
                onChange={(e) => onConfig("expiryHours", Number(e.target.value))}
                className="mt-1 h-8 text-xs"
              />
            </div>
          </div>
          <p className="text-[10px] text-muted-foreground">
            Mints a single-use code (maxRedemptions = 1) per enrolled trader and registers it in
            Trader Checkout.
          </p>
        </div>
      )}

      {nodeType === "cond.segment" && (
        <div>
          <Label className="text-xs">Segment</Label>
          <Select
            value={(node.config.segmentId as string) || ""}
            onValueChange={(v) => onConfig("segmentId", v)}
          >
            <SelectTrigger className="mt-1 h-8">
              <SelectValue placeholder="Select a segment…" />
            </SelectTrigger>
            <SelectContent>
              {listSegments().map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name} ({s.size.toLocaleString()})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {!node.config.segmentId && (
            <p className="mt-1 text-[11px] text-destructive">
              Required — publish is blocked until set.
            </p>
          )}
          <p className="mt-1 text-[10px] text-muted-foreground">
            Member → Yes branch (green), Non-member → No branch (rose).
          </p>
        </div>
      )}

      {nodeType === "cond.consent" && (
        <div>
          <Label className="text-xs">Consent channel</Label>
          <Select
            value={(node.config.channel as string) || "email"}
            onValueChange={(v) => onConfig("channel", v)}
          >
            <SelectTrigger className="mt-1 h-8">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["email", "sms", "whatsapp", "push", "in-app"].map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="mt-1 text-[10px] text-muted-foreground">
            Granted → Yes branch (green), Withdrawn → No branch (rose).
          </p>
        </div>
      )}

      {nodeType === "cond.attribute" && (
        <div className="space-y-2">
          <div>
            <Label className="text-xs">Attribute</Label>
            <Select
              value={(node.config.attribute as string) || ""}
              onValueChange={(v) => onConfig("attribute", v)}
            >
              <SelectTrigger className="mt-1 h-8">
                <SelectValue placeholder="Choose attribute…" />
              </SelectTrigger>
              <SelectContent>
                {[
                  "kyc_status",
                  "challenge_phase",
                  "account_type",
                  "country",
                  "ltv_band",
                  "risk_score",
                  "failed_challenges_count",
                  "days_since_breach",
                  "abandoned_checkout_24h",
                  "total_fees_spent",
                ].map((a) => (
                  <SelectItem key={a} value={a}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Value</Label>
            <Input
              value={(node.config.value as string) || ""}
              onChange={(e) => onConfig("value", e.target.value)}
              className="mt-1 h-8"
              placeholder="e.g. Approved"
            />
          </div>
          <p className="text-[10px] text-muted-foreground">
            Match → Yes branch (green), Otherwise → No branch (rose).
          </p>
        </div>
      )}

      {nodeType === "action.wait_duration" && (
        <div>
          <Label htmlFor="wait-days" className="text-xs">
            Wait (days)
          </Label>
          <Input
            id="wait-days"
            type="number"
            min={1}
            value={(node.config.amount as number) || 1}
            onChange={(e) => onConfig("amount", Number(e.target.value))}
            className="mt-1 h-8"
          />
        </div>
      )}

      {nodeType === "action.wait_window" && (
        <div>
          <Label htmlFor="wait-window" className="text-xs">
            Resume window
          </Label>
          <Input
            id="wait-window"
            value={(node.config.window as string) || ""}
            onChange={(e) => onConfig("window", e.target.value)}
            className="mt-1 h-8"
            placeholder="09:00–17:00"
          />
        </div>
      )}

      {nodeType === "action.update_tag" && (
        <div>
          <Label htmlFor="tag" className="text-xs">
            Tag
          </Label>
          <Input
            id="tag"
            value={(node.config.tag as string) || ""}
            onChange={(e) => onConfig("tag", e.target.value)}
            className="mt-1 h-8"
            placeholder="upsell-sent"
          />
        </div>
      )}

      {nodeType === "action.update_crm" && (
        <div>
          <Label className="text-xs">CRM stage</Label>
          <Select
            value={(node.config.stage as string) || ""}
            onValueChange={(v) => onConfig("stage", v)}
          >
            <SelectTrigger className="mt-1 h-8">
              <SelectValue placeholder="Choose stage…" />
            </SelectTrigger>
            <SelectContent>
              {["Lead", "Trialing", "Funded", "At risk", "Churned"].map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {nodeType === "action.webhook" && (
        <div>
          <Label htmlFor="hook-url" className="text-xs">
            Endpoint URL
          </Label>
          <Input
            id="hook-url"
            value={(node.config.url as string) || ""}
            onChange={(e) => onConfig("url", e.target.value)}
            className="mt-1 h-8"
            placeholder="https://hooks.example.com/…"
          />
        </div>
      )}

      {nodeType.startsWith("trigger.") && (
        <p className="text-[11px] text-muted-foreground">
          Enrolls contacts when this platform event fires. Event payloads flow automatically into
          downstream nodes.
        </p>
      )}

      {nodeType === "control.end" && (
        <p className="text-[11px] text-muted-foreground">
          Terminates this branch. Every branch should end here.
        </p>
      )}
    </div>
  );
}
