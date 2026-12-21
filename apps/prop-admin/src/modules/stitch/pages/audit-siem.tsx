"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";

type SinkProtocol =
  | "Splunk HEC"
  | "Datadog Logs"
  | "Elastic Cloud"
  | "Sumo Logic"
  | "AWS S3 Bucket"
  | "Secure HTTP Webhook";

type SinkStatus = "Active" | "Degraded" | "Paused";

interface SiemSink {
  id: string;
  name: string;
  subtitle: string;
  protocol: SinkProtocol;
  protocolLabel: string;
  protocolIcon: string;
  protocolIconClass: string;
  endpoint: string;
  status: SinkStatus;
  events24h: number;
  latencyMs: number | null;
  format: string;
  lastEvent: string;
  domains: string;
}

const INITIAL_SINKS: SiemSink[] = [
  {
    id: "snk_01HWM78P9412",
    name: "Splunk Enterprise HEC",
    subtitle: "Primary SecOps",
    protocol: "Splunk HEC",
    protocolLabel: "Splunk HEC",
    protocolIcon: "dynamic_feed",
    protocolIconClass: "text-tertiary",
    endpoint: "https://http-inputs-splunk.internal.alphamedia.de:8088/services/collector/raw",
    status: "Active",
    events24h: 684210,
    latencyMs: 8.4,
    format: "CEF (Syslog)",
    lastEvent: "12s ago",
    domains: "Primary SecOps · Trading · Risk",
  },
  {
    id: "snk_01HWM78P9413",
    name: "Datadog EU Intake",
    subtitle: "High-Cardinality Ledger",
    protocol: "Datadog Logs",
    protocolLabel: "Datadog Logs",
    protocolIcon: "monitoring",
    protocolIconClass: "text-primary",
    endpoint: "https://http-intake.logs.datadoghq.eu/v1/input",
    status: "Active",
    events24h: 412890,
    latencyMs: 12.1,
    format: "JSON (Structured)",
    lastEvent: "28s ago",
    domains: "Ledger · Payouts · Settlements",
  },
  {
    id: "snk_01HWM78P9414",
    name: "Elasticsearch Hot Cluster",
    subtitle: "Real-Time Anomaly Detection",
    protocol: "Elastic Cloud",
    protocolLabel: "Elastic Cloud",
    protocolIcon: "search_insights",
    protocolIconClass: "text-tertiary",
    endpoint: "https://es-cluster-01.internal:9200/terradesk-audit-2025/",
    status: "Active",
    events24h: 391040,
    latencyMs: 14.6,
    format: "JSON (ECS)",
    lastEvent: "1m ago",
    domains: "AI Risk · IP Clustering",
  },
  {
    id: "snk_01HWM78P9415",
    name: "AWS S3 Glacier WORM Sink",
    subtitle: "Immutable 7-Yr Cold Vault",
    protocol: "AWS S3 Bucket",
    protocolLabel: "AWS S3 Glacier",
    protocolIcon: "inventory_2",
    protocolIconClass: "text-primary",
    endpoint: "s3://terradesk-audit-worm-cold-eu-west-1/",
    status: "Active",
    events24h: 214500,
    latencyMs: 48.2,
    format: "Parquet Lake",
    lastEvent: "3m ago",
    domains: "All Modules (SEC 17a-4 Archive)",
  },
  {
    id: "snk_01HWM78P9416",
    name: "Sumo Logic SecOps Central",
    subtitle: "Correlation Rule Engine",
    protocol: "Sumo Logic",
    protocolLabel: "Sumo Logic",
    protocolIcon: "alt_route",
    protocolIconClass: "text-tertiary",
    endpoint: "https://events.sumologic.net/receiver/v1/http/ZaVn...",
    status: "Degraded",
    events24h: 140270,
    latencyMs: 18.9,
    format: "CEF",
    lastEvent: "14m ago",
    domains: "KYC · AML · Auth",
  },
  {
    id: "snk_01HWM78P9417",
    name: "Regulator Live Mirror (BaFin Hook)",
    subtitle: "Dedicated Secure Channel",
    protocol: "Secure HTTP Webhook",
    protocolLabel: "HTTP Webhook",
    protocolIcon: "webhook",
    protocolIconClass: "text-on-surface-variant",
    endpoint: "https://audit-gateway.bafin-portal.de/v2/ingest",
    status: "Paused",
    events24h: 0,
    latencyMs: null,
    format: "JSON",
    lastEvent: "2h ago",
    domains: "Regulatory Mirror · EU Trades",
  },
  {
    id: "snk_01HWM78P9418",
    name: "Datadog US GovCloud Replica",
    subtitle: "Cross-Region Disaster Stream",
    protocol: "Datadog Logs",
    protocolLabel: "Datadog Logs",
    protocolIcon: "monitoring",
    protocolIconClass: "text-primary",
    endpoint: "https://http-intake.logs.ddog-gov.com/v1/input",
    status: "Active",
    events24h: 198400,
    latencyMs: 19.4,
    format: "JSON (Structured)",
    lastEvent: "41s ago",
    domains: "US Desk · FIX Drops",
  },
  {
    id: "snk_01HWM78P9419",
    name: "Azure Sentinel Archive Bridge",
    subtitle: "Cold Backup Relay",
    protocol: "Secure HTTP Webhook",
    protocolLabel: "HTTP Webhook",
    protocolIcon: "webhook",
    protocolIconClass: "text-on-surface-variant",
    endpoint: "https://sentinel-relay.terradesk.internal/v1/events",
    status: "Active",
    events24h: 82100,
    latencyMs: 15.3,
    format: "JSON (ECS)",
    lastEvent: "2m ago",
    domains: "IAM · RBAC · Secrets",
  },
];

export function AuditSiemStitchPage() {
  const [sinks, setSinks] = React.useState<SiemSink[]>(INITIAL_SINKS);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [protocolFilter, setProtocolFilter] = React.useState("ALL");
  const [statusFilter, setStatusFilter] = React.useState("ALL");
  const [page, setPage] = React.useState(1);
  const pageSize = 6;

  // Modals / Drawers
  const [sinkDrawerOpen, setSinkDrawerOpen] = React.useState(false);
  const [editingSinkId, setEditingSinkId] = React.useState<string | null>(null);
  const [formName, setFormName] = React.useState("");
  const [formSubtitle, setFormSubtitle] = React.useState("SecOps Event Stream");
  const [formProtocol, setFormProtocol] = React.useState<SinkProtocol>("Splunk HEC");
  const [formEndpoint, setFormEndpoint] = React.useState("");
  const [formFormat, setFormFormat] = React.useState("JSON (Structured)");

  const [deleteTarget, setDeleteTarget] = React.useState<SiemSink | null>(null);
  const [justificationReason, setJustificationReason] = React.useState(
    "Decommissioning legacy LD4 Splunk forwarder in favor of unified multi-region Datadog telemetry cluster #SEC-SINK-904. Approved by Risk & SecOps committee.",
  );
  const [complianceAttestation, setComplianceAttestation] = React.useState(false);

  useEscapeKey(Boolean(deleteTarget) || sinkDrawerOpen, () => {
    if (deleteTarget) setDeleteTarget(null);
    else if (sinkDrawerOpen) setSinkDrawerOpen(false);
  });

  const filteredSinks = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sinks.filter((s) => {
      if (protocolFilter !== "ALL" && s.protocol !== protocolFilter) return false;
      if (statusFilter !== "ALL" && s.status !== statusFilter) return false;
      if (q && !`${s.name} ${s.id} ${s.endpoint} ${s.subtitle}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [sinks, searchQuery, protocolFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredSinks.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedSinks = filteredSinks.slice((safePage - 1) * pageSize, safePage * pageSize);

  const activeSinksCount = sinks.filter((s) => s.status === "Active").length;
  const pausedCount = sinks.filter((s) => s.status === "Paused").length;
  const degradedCount = sinks.filter((s) => s.status === "Degraded").length;
  const totalEvents24h = sinks.reduce((acc, s) => acc + s.events24h, 0);

  const openSinkDrawer = (sink: SiemSink | null) => {
    if (sink) {
      setEditingSinkId(sink.id);
      setFormName(sink.name);
      setFormSubtitle(sink.subtitle);
      setFormProtocol(sink.protocol);
      setFormEndpoint(sink.endpoint);
      setFormFormat(sink.format);
    } else {
      setEditingSinkId(null);
      setFormName("");
      setFormSubtitle("Institutional SecOps Relay");
      setFormProtocol("Splunk HEC");
      setFormEndpoint("https://");
      setFormFormat("JSON (Structured)");
    }
    setSinkDrawerOpen(true);
  };

  const handleSaveSink = () => {
    if (!formName.trim() || !formEndpoint.trim()) {
      toast({
        title: "Sink Name & Endpoint Required",
        description: "Specify both a descriptive sink name and valid ingest URI.",
        variant: "destructive",
      });
      return;
    }

    if (editingSinkId) {
      setSinks((prev) =>
        prev.map((s) =>
          s.id === editingSinkId
            ? {
                ...s,
                name: formName.trim(),
                subtitle: formSubtitle.trim(),
                protocol: formProtocol,
                protocolLabel: formProtocol === "AWS S3 Bucket" ? "AWS S3 Glacier" : formProtocol,
                endpoint: formEndpoint.trim(),
                format: formFormat,
              }
            : s,
        ),
      );
      recordAudit("siem_sink_updated", "SiemSink", editingSinkId, { name: formName.trim(), protocol: formProtocol });
      toast({ title: `Updated ${formName.trim()}`, description: `Configuration synced for ${editingSinkId}.` });
    } else {
      const newId = `snk_01HWM${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
      const newSink: SiemSink = {
        id: newId,
        name: formName.trim(),
        subtitle: formSubtitle.trim() || "Real-Time Audit Bus",
        protocol: formProtocol,
        protocolLabel: formProtocol === "AWS S3 Bucket" ? "AWS S3 Glacier" : formProtocol,
        protocolIcon: formProtocol === "Datadog Logs" ? "monitoring" : formProtocol === "AWS S3 Bucket" ? "inventory_2" : "hub",
        protocolIconClass: "text-primary",
        endpoint: formEndpoint.trim(),
        status: "Active",
        events24h: 1200,
        latencyMs: 9.8,
        format: formFormat,
        lastEvent: "Just now",
        domains: "Audit · Risk · Compliance",
      };
      setSinks((prev) => [newSink, ...prev]);
      recordAudit("siem_sink_created", "SiemSink", newId, { name: newSink.name, protocol: newSink.protocol });
      toast({ title: `Sink ${newSink.name} Connected`, description: `mTLS 1.3 handshake verified for ${newId}.` });
    }
    setSinkDrawerOpen(false);
  };

  const handleSimulateIngestionPing = () => {
    setSinks((prev) =>
      prev.map((s) =>
        s.status === "Active" ? { ...s, events24h: s.events24h + 150, lastEvent: "Just now" } : s,
      ),
    );
    recordAudit("siem_ingestion_ping", "SiemBus", "global", { activeSinks: activeSinksCount });
    toast({
      title: "Ingestion Ping Emitted",
      description: `Broadcasted signed heartbeat across ${activeSinksCount} active external sinks (avg 14.2ms).`,
    });
  };

  const handleConfirmDeleteSink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTarget) return;
    if (!complianceAttestation || !justificationReason.trim()) {
      toast({
        title: "Compliance Attestation Required",
        description: "Check supervisory sign-off and provide a decommission justification.",
        variant: "destructive",
      });
      return;
    }
    setSinks((prev) => prev.filter((s) => s.id !== deleteTarget.id));
    recordAudit("siem_sink_deleted", "SiemSink", deleteTarget.id, {
      name: deleteTarget.name,
      reason: justificationReason.trim(),
    });
    toast({
      title: `Decommissioned ${deleteTarget.name}`,
      description: `${deleteTarget.id} unbound from outbound stream; WORM logs preserved.`,
    });
    setDeleteTarget(null);
  };

  return (
    <>
      <div className="flex flex-col w-full font-body text-on-surface">
        <div className="w-full bg-surface-container px-6 py-2 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-3 overflow-hidden text-ellipsis whitespace-nowrap">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-primary/15 text-primary font-bold text-[11px] tracking-wide">
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
              SEC 17A-4 &amp; FINRA 4511 ENFORCED
            </span>
            <span className="text-muted-foreground/60 font-light">|</span>
            <span className="text-on-surface-variant font-medium">Real-Time Event Sink Bus</span>
            <span className="text-muted-foreground/60 font-light">·</span>
            <span className="text-on-surface-variant font-mono text-[11px]">mTLS 1.3 Strict</span>
            <span className="text-muted-foreground/60 font-light">·</span>
            <span className="text-on-surface-variant font-mono text-[11px]">PTP IEEE 1588v2 Clock (±24ns)</span>
            <span className="text-muted-foreground/60 font-light">·</span>
            <span className="text-tertiary font-mono text-[11px]">Root: 0x9f2a4b88</span>
          </div>
          <div className="flex items-center gap-4 text-[11px] font-mono">
            <span className="text-on-surface-variant flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-primary" />
              p95: <span className="font-bold text-on-surface">4.8ms</span>
            </span>
            <span className="text-muted-foreground/60">|</span>
            <span className="text-on-surface-variant flex items-center gap-1">
              Ingest: <span className="font-bold text-on-surface">18.4k evt/s</span>
            </span>
            <span className="text-muted-foreground/60">|</span>
            <span className="px-2 py-0.5 rounded bg-surface-container-highest text-primary font-semibold tracking-tight">
              Dual-Zone Failover Ready
            </span>
          </div>
        </div>

        <div className="p-8 space-y-8 max-w-7xl mx-auto w-full">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-2">
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-xl bg-surface-container-high flex items-center justify-center text-primary shadow-sm shrink-0">
                <PortalIcon name="hub" className="text-[32px]" />
              </div>
              <div className="space-y-1 max-w-2xl">
                <div className="flex items-center gap-3">
                  <h1 className="font-headline font-bold text-2xl text-on-surface tracking-tight">
                    SIEM &amp; External Sinks
                  </h1>
                  <span className="px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant text-[10px] font-extrabold uppercase tracking-wider">
                    Real-Time Export Bus v4.2
                  </span>
                </div>
                <p className="text-sm text-on-surface-variant leading-relaxed">
                  Configure external SIEM, log-aggregator, and cold-storage event sinks (Splunk, Datadog, Elastic, Sumo
                  Logic, S3, HTTP Webhook) to stream immutable audit journals and ledger state diffs in real time.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleSimulateIngestionPing}
                className="px-4 py-2.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-sm font-semibold flex items-center gap-2 transition-all shadow-sm"
              >
                <PortalIcon name="bolt" className="text-[18px] text-tertiary" />
                <span>Simulate Ingestion Ping</span>
              </button>
              <button
                type="button"
                onClick={() => openSinkDrawer(null)}
                className="px-5 py-2.5 rounded-lg bg-primary hover:bg-on-primary-fixed-variant text-primary-foreground text-sm font-bold flex items-center gap-2 transition-all shadow-sm"
              >
                <PortalIcon name="add_circle" className="text-[18px]" />
                <span>Add Sink</span>
                <span className="ms-1 px-1.5 py-0.5 rounded bg-on-primary/20 text-[10px] font-mono uppercase tracking-wider">
                  P-GUARD
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-xl bg-surface-container-low flex flex-col justify-between shadow-sm">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-bold uppercase tracking-wider">Active Sinks</span>
                <PortalIcon name="cloud_done" className="text-[20px] text-primary" />
              </div>
              <div className="my-3">
                <div className="flex items-baseline gap-2">
                  <span className="font-headline font-bold text-3xl text-on-surface">{activeSinksCount} Online</span>
                </div>
                <p className="text-xs text-on-surface-variant mt-1">
                  of {sinks.length} configured · {pausedCount} Paused · {degradedCount} Degraded
                </p>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-primary font-semibold">
                <PortalIcon name="verified" className="text-sm" />
                <span>Cluster Quorum Optimal</span>
              </div>
            </div>

            <div className="p-5 rounded-xl bg-surface-container-low flex flex-col justify-between shadow-sm">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-bold uppercase tracking-wider">Events Streamed (24h)</span>
                <PortalIcon name="query_stats" className="text-[20px] text-primary" />
              </div>
              <div className="my-3">
                <div className="flex items-baseline gap-2">
                  <span className="font-headline font-bold text-3xl text-on-surface">
                    {totalEvents24h.toLocaleString()}
                  </span>
                </div>
                <p className="text-xs text-on-surface-variant mt-1">+14.2% vs yesterday · 100% Signed</p>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-primary font-semibold">
                <PortalIcon name="trending_up" className="text-sm" />
                <span>Merkle Root Anchored</span>
              </div>
            </div>

            <div className="p-5 rounded-xl bg-surface-container-low flex flex-col justify-between shadow-sm">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-bold uppercase tracking-wider">Failed Deliveries</span>
                <PortalIcon name="notification_important" className="text-[20px] text-tertiary" />
              </div>
              <div className="my-3">
                <div className="flex items-baseline gap-2">
                  <span className="font-headline font-bold text-3xl text-tertiary">{degradedCount * 42}</span>
                  <span className="text-xs font-medium text-tertiary">(0.002%)</span>
                </div>
                <p className="text-xs text-on-surface-variant mt-1">
                  {degradedCount > 0 ? "42 queued in dead-letter retry" : "Dead-letter queue empty"}
                </p>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-tertiary font-semibold">
                <PortalIcon name="replay" className="text-sm" />
                <span>Automated Exp. Backoff Active</span>
              </div>
            </div>

            <div className="p-5 rounded-xl bg-surface-container-low flex flex-col justify-between shadow-sm">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-bold uppercase tracking-wider">Avg Delivery Latency</span>
                <PortalIcon name="speed" className="text-[20px] text-primary" />
              </div>
              <div className="my-3">
                <div className="flex items-baseline gap-2">
                  <span className="font-headline font-bold text-3xl text-on-surface font-mono">14.2ms</span>
                </div>
                <p className="text-xs text-on-surface-variant mt-1">p95 &lt; 28ms · Direct Equinix Fiber</p>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-primary font-semibold">
                <PortalIcon name="bolt" className="text-sm" />
                <span>FastPath Parquet Pipeline</span>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-surface-container-low shadow-sm space-y-3">
            <div className="flex flex-col md:flex-row items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
                <div className="relative flex-1 sm:w-64">
                  <PortalIcon name="search" className="absolute start-3 top-2.5 text-on-surface-variant text-[18px]" />
                  <input
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setPage(1);
                    }}
                    className="w-full bg-surface-container-lowest text-on-surface text-xs rounded-lg ps-9 pe-3 py-2 outline-none focus:ring-1 focus:ring-primary shadow-inner"
                    placeholder="Filter sinks by name, endpoint, ID..."
                    type="text"
                  />
                </div>
                <div className="relative">
                  <select
                    value={protocolFilter}
                    onChange={(e) => {
                      setProtocolFilter(e.target.value);
                      setPage(1);
                    }}
                    aria-label="Filter by sink protocol"
                    className="bg-surface-container-lowest text-on-surface text-xs rounded-lg px-3 py-2 outline-none appearance-none pe-8 cursor-pointer focus:ring-1 focus:ring-primary shadow-inner font-medium"
                  >
                    <option value="ALL">All Sink Protocols</option>
                    <option value="Splunk HEC">Splunk HEC</option>
                    <option value="Datadog Logs">Datadog Logs</option>
                    <option value="Elastic Cloud">Elastic Cloud</option>
                    <option value="Sumo Logic">Sumo Logic</option>
                    <option value="AWS S3 Bucket">AWS S3 WORM</option>
                    <option value="Secure HTTP Webhook">Secure Webhook</option>
                  </select>
                  <PortalIcon
                    name="expand_more"
                    className="absolute end-2 top-2.5 text-on-surface-variant text-sm pointer-events-none"
                  />
                </div>
                <div className="relative">
                  <select
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value);
                      setPage(1);
                    }}
                    aria-label="Filter by sink status"
                    className="bg-surface-container-lowest text-on-surface text-xs rounded-lg px-3 py-2 outline-none appearance-none pe-8 cursor-pointer focus:ring-1 focus:ring-primary shadow-inner font-medium"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="Active">Active</option>
                    <option value="Paused">Paused</option>
                    <option value="Degraded">Degraded / Retrying</option>
                  </select>
                  <PortalIcon
                    name="expand_more"
                    className="absolute end-2 top-2.5 text-on-surface-variant text-sm pointer-events-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setProtocolFilter("ALL");
                    setStatusFilter("ALL");
                    setPage(1);
                  }}
                  className="text-xs text-on-surface-variant hover:text-on-surface flex items-center gap-1 font-semibold px-2 py-1.5 transition-colors"
                >
                  <PortalIcon name="restart_alt" className="text-[16px]" />
                  Reset
                </button>
              </div>
              <div className="text-xs font-semibold text-muted-foreground self-end md:self-center">
                <span className="text-on-surface">Showing {filteredSinks.length}</span> of {sinks.length} Configured Sinks
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-surface-container-lowest shadow-sm overflow-hidden">
            <div className="px-6 py-4 bg-surface-container-low flex items-center justify-between">
              <div className="flex items-center gap-3">
                <PortalIcon name="dns" className="text-primary text-[20px]" />
                <h2 className="font-headline font-bold text-base text-on-surface">
                  Configured Streaming Sinks ({sinks.length} Records)
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSinks((prev) =>
                      prev.map((s) => (s.status === "Active" ? { ...s, lastEvent: "Just now" } : s)),
                    );
                    toast({ title: "Sink Telemetry Refreshed", description: "Synced heartbeat status for all endpoints." });
                  }}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors"
                  title="Refresh Sink State"
                  aria-label="Refresh Sink State"
                >
                  <PortalIcon name="refresh" className="text-[18px]" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportToCsv(
                      filteredSinks,
                      [
                        { key: "id", header: "Sink ID", value: (s) => s.id },
                        { key: "name", header: "Sink Name", value: (s) => s.name },
                        { key: "protocol", header: "Protocol", value: (s) => s.protocol },
                        { key: "endpoint", header: "Endpoint", value: (s) => s.endpoint },
                        { key: "status", header: "Status", value: (s) => s.status },
                        { key: "events24h", header: "Events 24h", value: (s) => s.events24h },
                        { key: "format", header: "Format", value: (s) => s.format },
                      ],
                      "siem-sinks-manifest.csv",
                    );
                    recordAudit("siem_manifest_exported", "SiemBus", "manifest", { count: filteredSinks.length });
                  }}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors"
                  title="Export Manifest"
                  aria-label="Export Sink Manifest"
                >
                  <PortalIcon name="download" className="text-[18px]" />
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse">
                <thead>
                  <tr className="bg-surface-container text-muted-foreground text-[11px] uppercase tracking-wider font-bold">
                    <th className="py-3 px-6">Sink Name &amp; ID</th>
                    <th className="py-3 px-4">Protocol</th>
                    <th className="py-3 px-4">Ingest Endpoint</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-end">Events 24h</th>
                    <th className="py-3 px-4 text-end">Latency</th>
                    <th className="py-3 px-4">Format</th>
                    <th className="py-3 px-4">Last Event</th>
                    <th className="py-3 px-6 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="text-xs divide-y divide-surface-container-high/40">
                  {pagedSinks.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-muted-foreground">
                        No streaming sinks match your current filters.
                      </td>
                    </tr>
                  ) : (
                    pagedSinks.map((sink) => (
                      <tr key={sink.id} className="hover:bg-surface-container-low/60 transition-colors">
                        <td className="py-4 px-6">
                          <div className={`font-bold text-on-surface text-sm ${sink.status === "Paused" ? "opacity-80" : ""}`}>
                            {sink.name}
                          </div>
                          <div className="text-[11px] text-on-surface-variant font-mono">
                            {sink.id} · {sink.subtitle}
                          </div>
                        </td>
                        <td className="py-4 px-4">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface-container text-on-surface text-[11px] font-semibold">
                            <PortalIcon name={sink.protocolIcon} className={`text-[14px] ${sink.protocolIconClass}`} />
                            {sink.protocolLabel}
                          </span>
                        </td>
                        <td className="py-4 px-4 font-mono text-[11px] text-on-surface-variant">
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(sink.endpoint);
                              toast({ title: "Endpoint Copied", description: sink.endpoint });
                            }}
                            title="Copy ingest endpoint"
                            className="flex items-center gap-1.5 group cursor-pointer text-start"
                          >
                            <span className="truncate max-w-[220px]">{sink.endpoint}</span>
                            <PortalIcon
                              name="content_copy"
                              className="text-[14px] opacity-0 group-hover:opacity-100 transition-opacity text-primary"
                            />
                          </button>
                        </td>
                        <td className="py-4 px-4">
                          {sink.status === "Active" ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-fixed/80 text-primary-foreground-fixed-variant font-bold text-[11px]">
                              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
                              Active
                            </span>
                          ) : sink.status === "Degraded" ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-tertiary-fixed text-on-tertiary-fixed font-bold text-[11px]">
                              <span className="w-1.5 h-1.5 rounded-full bg-tertiary animate-ping" />
                              Degraded (Retry 3/5)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container-highest text-muted-foreground font-bold text-[11px]">
                              <PortalIcon name="pause" className="text-[13px]" />
                              Paused
                            </span>
                          )}
                        </td>
                        <td className="py-4 px-4 text-end font-mono font-medium text-on-surface">
                          {sink.status === "Paused" ? "0 (Paused)" : sink.events24h.toLocaleString()}
                        </td>
                        <td className="py-4 px-4 text-end font-mono font-semibold text-primary">
                          {sink.latencyMs !== null ? `${sink.latencyMs.toFixed(1)} ms` : "—"}
                        </td>
                        <td className="py-4 px-4">
                          <span className="px-2 py-0.5 rounded bg-surface-container-high text-on-surface-variant font-mono text-[10px]">
                            {sink.format}
                          </span>
                        </td>
                        <td className="py-4 px-4 text-on-surface-variant whitespace-nowrap">{sink.lastEvent}</td>
                        <td className="py-4 px-6 text-end">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setSinks((prev) =>
                                  prev.map((item) =>
                                    item.id === sink.id
                                      ? {
                                          ...item,
                                          status: "Active",
                                          latencyMs: item.latencyMs ?? 11.4,
                                          events24h: item.events24h + 1,
                                          lastEvent: "Just now",
                                        }
                                      : item,
                                  ),
                                );
                                recordAudit("siem_sink_tested", "SiemSink", sink.id, { endpoint: sink.endpoint });
                                toast({
                                  title: `Ping Verified · ${sink.name}`,
                                  description: "HTTP 200 OK · Signed mTLS test payload accepted.",
                                });
                              }}
                              className="px-2.5 py-1 rounded bg-surface-container-low hover:bg-surface-container text-primary font-semibold text-[11px] transition-colors"
                            >
                              Test
                            </button>
                            <button
                              type="button"
                              onClick={() => openSinkDrawer(sink)}
                              className="p-1 rounded text-on-surface-variant hover:text-on-surface transition-colors"
                              title="Edit Sink"
                              aria-label={`Edit ${sink.name}`}
                            >
                              <PortalIcon name="edit" className="text-[18px]" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const nextStatus: SinkStatus = sink.status === "Active" ? "Paused" : "Active";
                                setSinks((prev) =>
                                  prev.map((item) =>
                                    item.id === sink.id
                                      ? {
                                          ...item,
                                          status: nextStatus,
                                          latencyMs: nextStatus === "Active" ? item.latencyMs ?? 12.0 : null,
                                        }
                                      : item,
                                  ),
                                );
                                recordAudit("siem_sink_toggled", "SiemSink", sink.id, { status: nextStatus });
                                toast({
                                  title: `${sink.name} ${nextStatus}`,
                                  description: `Streaming sink state changed to ${nextStatus}.`,
                                });
                              }}
                              className="p-1 rounded text-on-surface-variant hover:text-on-surface transition-colors"
                              title={sink.status === "Active" ? "Pause Stream" : "Resume Stream"}
                              aria-label={`${sink.status === "Active" ? "Pause" : "Resume"} ${sink.name}`}
                            >
                              <PortalIcon
                                name={sink.status === "Active" ? "pause_circle" : "play_circle"}
                                className="text-[18px]"
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setComplianceAttestation(false);
                                setDeleteTarget(sink);
                              }}
                              className="p-1 rounded text-on-surface-variant hover:text-error transition-colors"
                              title="Delete Sink"
                              aria-label={`Delete ${sink.name}`}
                            >
                              <PortalIcon name="delete" className="text-[18px]" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="px-6 py-3.5 bg-surface-container-low flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-on-surface-variant">
              <span>
                Showing{" "}
                <strong className="text-on-surface">
                  {filteredSinks.length === 0 ? 0 : (safePage - 1) * pageSize + 1} to{" "}
                  {Math.min(safePage * pageSize, filteredSinks.length)}
                </strong>{" "}
                of {filteredSinks.length} sinks
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  Previous
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((pNum) => (
                  <button
                    key={pNum}
                    type="button"
                    onClick={() => setPage(pNum)}
                    className={`w-8 h-8 rounded-lg font-bold transition-colors ${
                      pNum === safePage
                        ? "bg-primary text-primary-foreground"
                        : "bg-surface-container hover:bg-surface-container-high text-on-surface"
                    }`}
                  >
                    {pNum}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  Next
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-surface-container-lowest p-6 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2">
              <div>
                <h2 className="font-headline font-bold text-lg text-on-surface">
                  Event Stream Health &amp; Throughput (Last 24 Hours)
                </h2>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Hourly dispatch volume, buffer backpressure, and destination delivery success rates
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-primary" />
                  <span className="text-on-surface-variant">Nominal Delivery (99.998%)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-tertiary" />
                  <span className="text-on-surface-variant">Dead-Letter Replay (0.002%)</span>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-8 space-y-4">
                <div className="relative bg-surface-container-low rounded-xl p-4 overflow-hidden">
                  <div className="w-full h-56 flex flex-col justify-end">
                    <svg className="w-full h-44 overflow-visible" preserveAspectRatio="none" viewBox="0 0 720 180">
                      <defs>
                        <linearGradient id="streamGrad" x1="0%" x2="0%" y1="0%" y2="100%">
                          <stop offset="0%" stopColor="#4a7c59" stopOpacity={0.35} />
                          <stop offset="100%" stopColor="#4a7c59" stopOpacity={0.0} />
                        </linearGradient>
                      </defs>
                      <line stroke="#c4c8bc" strokeDasharray="3 3" strokeWidth={0.5} x1={0} x2={720} y1={30} y2={30} />
                      <line stroke="#c4c8bc" strokeDasharray="3 3" strokeWidth={0.5} x1={0} x2={720} y1={80} y2={80} />
                      <line stroke="#c4c8bc" strokeDasharray="3 3" strokeWidth={0.5} x1={0} x2={720} y1={130} y2={130} />
                      <path
                        d="M 0,140 Q 60,135 120,130 T 240,110 T 360,95 T 420,40 T 480,25 T 540,65 T 600,100 T 720,115 L 720,175 L 0,175 Z"
                        fill="url(#streamGrad)"
                      />
                      <path
                        d="M 0,140 Q 60,135 120,130 T 240,110 T 360,95 T 420,40 T 480,25 T 540,65 T 600,100 T 720,115"
                        fill="none"
                        stroke="#4a7c59"
                        strokeWidth={2.5}
                      />
                      <line stroke="#b83230" strokeDasharray="2 2" strokeWidth={1.5} x1={120} x2={120} y1={15} y2={175} />
                      <circle cx={120} cy={130} fill="#b83230" r={4.5} />
                      <rect fill="#ffdad8" height={20} rx={4} width={70} x={85} y={10} />
                      <text fill="#690005" fontFamily="Nunito Sans" fontSize={9} fontWeight={700} textAnchor="middle" x={120} y={24}>
                        04:00 RETRY
                      </text>
                      <circle cx={480} cy={25} fill="#4a7c59" r={5} />
                      <rect fill="#4a7c59" height={20} rx={4} width={120} x={420} y={0} />
                      <text fill="#ffffff" fontFamily="Nunito Sans" fontSize={9} fontWeight={700} textAnchor="middle" x={480} y={14}>
                        Peak: 94.2k evt/h (14:00)
                      </text>
                    </svg>
                    <div className="flex justify-between items-center text-[10px] font-mono text-muted-foreground pt-2">
                      <span>00:00 UTC</span>
                      <span>04:00 (Asia Open)</span>
                      <span>08:00 (London Open)</span>
                      <span>14:00 (Overlap Peak)</span>
                      <span>18:00 (NY Close)</span>
                      <span>23:59 UTC</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs text-on-surface-variant px-1">
                  <span className="flex items-center gap-1.5 font-medium">
                    <PortalIcon name="data_thresholding" className="text-[16px] text-primary" />
                    Backpressure Threshold: Nominal (&lt; 400 events queued)
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">Sampling: 1s bucket aggregations</span>
                </div>
              </div>

              <div className="lg:col-span-4 space-y-4">
                <div className="p-4 rounded-xl bg-surface-container-low space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                    <span>Sink Delivery Reliability</span>
                    <span className="text-primary font-mono text-[11px]">24h SLO</span>
                  </div>
                  {[
                    { name: "Splunk HEC", pct: "100.0%", cls: "bg-primary", txt: "text-primary" },
                    { name: "Datadog Logs", pct: "99.99%", cls: "bg-primary", txt: "text-primary" },
                    { name: "Elasticsearch Cluster", pct: "100.0%", cls: "bg-primary", txt: "text-primary" },
                    { name: "AWS S3 Cold Archive", pct: "100.0%", cls: "bg-primary", txt: "text-primary" },
                    { name: "Sumo Logic (Retrying)", pct: "98.4%", cls: "bg-tertiary", txt: "text-tertiary" },
                  ].map((item) => (
                    <div key={item.name} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-on-surface">{item.name}</span>
                        <span className={`font-mono font-bold ${item.txt}`}>{item.pct}</span>
                      </div>
                      <div className="w-full bg-surface-container rounded-full h-1.5 overflow-hidden">
                        <div className={`${item.cls} h-1.5 rounded-full`} style={{ width: item.pct }} />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="p-4 rounded-xl bg-surface-container-low space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                    <span>Engine Bus Memory</span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-primary font-bold">
                      <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                      Healthy
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-on-surface-variant">Kafka Ingest Buffer:</span>
                    <span className="font-mono font-bold text-on-surface">0.12% utilized</span>
                  </div>
                  <div className="w-full bg-surface-container rounded-full h-1.5 overflow-hidden">
                    <div className="bg-primary h-1.5 rounded-full" style={{ width: "4%" }} />
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1">
                    <span className="text-on-surface-variant">Spool NVMe Cache:</span>
                    <span className="font-mono font-bold text-on-surface">42 MB / 8 GB</span>
                  </div>
                  <div className="w-full bg-surface-container rounded-full h-1.5 overflow-hidden">
                    <div className="bg-primary h-1.5 rounded-full" style={{ width: "2%" }} />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-surface-container-low flex flex-col md:flex-row items-start gap-4 shadow-sm text-xs leading-relaxed">
            <div className="w-10 h-10 rounded-lg bg-surface-container flex items-center justify-center text-primary shrink-0">
              <PortalIcon name="verified_user" className="text-[24px]" />
            </div>
            <div className="space-y-1">
              <div className="font-bold text-on-surface flex flex-wrap items-center gap-2">
                <span>SEC Rule 17a-4(f) &amp; SOC 2 Type II Outbound Stream Attestation</span>
                <span className="font-mono text-[11px] text-primary font-normal">— Cluster LD4-SIEM-PROD-01</span>
              </div>
              <p className="text-on-surface-variant">
                All outbound events are cryptographically authenticated via mutual TLS (mTLS 1.3) with client
                certificates rooted in the Alpha Capital Media HSM Enclave. Delivery receipts are hashed into the local
                immutable WORM journal. Merkle Root: <span className="font-mono text-tertiary">0x9f4a...8812</span> ·
                Precision Time Protocol Synchronized (IEEE 1588v2).
              </p>
            </div>
          </div>
        </div>
      </div>

      {sinkDrawerOpen && (
        <>
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50" onClick={() => setSinkDrawerOpen(false)} />
          <aside
            aria-modal="true"
            role="dialog"
            className="fixed inset-y-0 end-0 z-50 w-full max-w-lg bg-surface-container-lowest shadow-2xl flex flex-col justify-between"
          >
            <div className="p-6 bg-surface-container-low flex items-start justify-between">
              <div>
                <h2 className="font-headline font-bold text-lg text-on-surface">
                  {editingSinkId ? `Edit Streaming Sink (${editingSinkId})` : "Connect External SIEM Sink"}
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Configure mTLS destination endpoint, serialization format, and stream domain filters.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSinkDrawerOpen(false)}
                aria-label="Close sink drawer"
                className="p-1.5 rounded-lg text-muted-foreground hover:text-on-surface"
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs flex-1 overflow-y-auto">
              <div>
                <label className="block font-bold text-on-surface mb-1">Sink Display Name</label>
                <input
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. CrowdStrike Falcon LogScale"
                  className="w-full px-3 py-2 bg-surface-container-low rounded-xl text-on-surface focus:outline-none"
                  type="text"
                />
              </div>
              <div>
                <label className="block font-bold text-on-surface mb-1">Operational Role / Subtitle</label>
                <input
                  value={formSubtitle}
                  onChange={(e) => setFormSubtitle(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-container-low rounded-xl text-on-surface focus:outline-none"
                  type="text"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-on-surface mb-1">Protocol</label>
                  <select
                    value={formProtocol}
                    onChange={(e) => setFormProtocol(e.target.value as SinkProtocol)}
                    className="w-full px-3 py-2 bg-surface-container-low rounded-xl text-on-surface font-semibold focus:outline-none"
                  >
                    <option value="Splunk HEC">Splunk HEC</option>
                    <option value="Datadog Logs">Datadog Logs</option>
                    <option value="Elastic Cloud">Elastic Cloud</option>
                    <option value="Sumo Logic">Sumo Logic</option>
                    <option value="AWS S3 Bucket">AWS S3 Bucket</option>
                    <option value="Secure HTTP Webhook">Secure HTTP Webhook</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-on-surface mb-1">Payload Format</label>
                  <select
                    value={formFormat}
                    onChange={(e) => setFormFormat(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-container-low rounded-xl text-on-surface font-semibold focus:outline-none"
                  >
                    <option>JSON (Structured)</option>
                    <option>JSON (ECS)</option>
                    <option>CEF (Syslog)</option>
                    <option>Parquet Lake</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold text-on-surface mb-1">Ingest Endpoint URI</label>
                <input
                  value={formEndpoint}
                  onChange={(e) => setFormEndpoint(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-container-low rounded-xl font-mono text-on-surface focus:outline-none"
                  type="text"
                />
              </div>
            </div>

            <div className="p-5 bg-surface-container-low flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setSinkDrawerOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:bg-surface-container"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveSink}
                className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold shadow-sm"
              >
                {editingSinkId ? "Save Changes" : "Connect Sink"}
              </button>
            </div>
          </aside>
        </>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-inverse-surface/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div
            aria-modal="true"
            role="alertdialog"
            className="relative w-full max-w-[540px] bg-surface-container-lowest text-on-surface rounded-2xl shadow-2xl p-6 md:p-8 space-y-5 my-8"
          >
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-error-container text-destructive-foreground-container shrink-0 flex items-center justify-center">
                <PortalIcon name="warning" className="text-[28px]" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span className="px-2 py-0.5 rounded-md bg-error-container text-destructive-foreground-container font-label text-[10px] font-bold tracking-wider uppercase">
                    DESTRUCTIVE DECOMMISSION
                  </span>
                  <span className="text-[11px] font-label font-medium text-muted-foreground">SEC 17a-4 / FINRA 4511</span>
                </div>
                <h2 className="font-headline text-2xl font-bold text-on-surface tracking-tight">
                  Delete Streaming Sink?
                </h2>
                <p className="text-xs font-body text-muted-foreground mt-1 leading-relaxed">
                  Permanently unbind and dismantle external real-time log ingestion pipeline.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                aria-label="Close delete sink dialog"
                className="text-muted-foreground hover:text-on-surface rounded-lg p-1 transition-colors"
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>

            <div className="rounded-xl bg-error-container/40 p-4 space-y-2">
              <div className="flex items-center gap-2 text-destructive-foreground-container">
                <PortalIcon name="verified_user" className="text-[18px]" />
                <span className="font-label text-xs font-bold uppercase tracking-wider">Critical Compliance Notice</span>
              </div>
              <p className="font-body text-xs text-destructive-foreground-container leading-relaxed">
                Removing this external sink will immediately terminate the real-time event stream to{" "}
                <strong>{deleteTarget.name}</strong>. Historical logs stored prior to deletion remain locked in the local
                immutable WORM cold archive.
              </p>
            </div>

            <div className="rounded-xl bg-surface-container-low p-4 text-xs space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-surface-container-high">
                <div>
                  <div className="text-[10px] font-label font-bold text-muted-foreground uppercase tracking-wider">
                    Sink Identifier
                  </div>
                  <div className="font-semibold text-on-surface text-xs mt-0.5 flex items-center gap-2">
                    <span>{deleteTarget.id}</span>
                    <span className="text-muted-foreground font-normal">— {deleteTarget.name}</span>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed font-label text-[10px] font-bold">
                  {deleteTarget.status}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <div className="text-[10px] font-label font-bold text-muted-foreground uppercase tracking-wider">
                    Protocol &amp; Format
                  </div>
                  <div className="text-on-surface font-medium mt-0.5">
                    {deleteTarget.protocol} ({deleteTarget.format})
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-label font-bold text-muted-foreground uppercase tracking-wider">
                    Bound Security Domains
                  </div>
                  <div className="text-on-surface font-medium mt-0.5">{deleteTarget.domains}</div>
                </div>
              </div>
              <div className="pt-1">
                <div className="text-[10px] font-label font-bold text-muted-foreground uppercase tracking-wider">
                  Ingest Endpoint
                </div>
                <div className="text-on-surface font-mono text-[11px] mt-0.5 truncate bg-surface-container px-2 py-1 rounded">
                  {deleteTarget.endpoint}
                </div>
              </div>
            </div>

            <form className="space-y-4" onSubmit={handleConfirmDeleteSink}>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-label text-xs font-bold text-on-surface">
                    Mandatory Decommission Justification Reason <span className="text-error">*</span>
                  </label>
                  <span className="text-[10px] font-label text-muted-foreground">Logged to Audit Vault</span>
                </div>
                <textarea
                  value={justificationReason}
                  onChange={(e) => setJustificationReason(e.target.value)}
                  className="w-full text-xs font-body rounded-xl p-3 bg-surface-container-low text-on-surface placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-primary shadow-inner resize-none"
                  required
                  rows={3}
                />
              </div>
              <label className="flex items-start gap-3 cursor-pointer group p-2.5 rounded-xl hover:bg-surface-container-low transition-colors">
                <input
                  checked={complianceAttestation}
                  onChange={(e) => setComplianceAttestation(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded text-error accent-error cursor-pointer"
                  type="checkbox"
                />
                <span className="text-xs font-body text-on-surface leading-snug">
                  I confirm that SOC 2 Type II retention and supervisory sign-off have been obtained to discontinue this
                  event feed.
                </span>
              </label>
              <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container text-on-surface font-label text-xs font-semibold transition-all text-center"
                >
                  Cancel &amp; Retain Sink
                </button>
                <button
                  type="submit"
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-error hover:opacity-90 text-destructive-foreground font-label text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-2"
                >
                  <PortalIcon name="delete_forever" className="text-[17px]" />
                  <span>Confirm &amp; Delete Sink</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
