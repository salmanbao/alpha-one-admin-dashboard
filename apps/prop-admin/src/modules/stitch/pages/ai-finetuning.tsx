"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

type JobStatus = "Running" | "Completed" | "Queued" | "Failed" | "Cancelled";

interface FineTuneJob {
  id: string;
  alias: string;
  baseModel: string;
  pairsLabel: string;
  status: JobStatus;
  epochs: string;
  finalLoss: string;
  cost: string;
  timeline: string;
  duration: string;
  deployed?: boolean;
  logs: string[];
}

const INITIAL_JOBS: FineTuneJob[] = [
  {
    id: "#FT-94021",
    alias: "Llama 3.1 70B Desk Risk Reasoner",
    baseModel: "Llama-3.1-70B-Inst",
    pairsLabel: "150k pairs",
    status: "Running",
    epochs: "2/4",
    finalLoss: "0.284",
    cost: "$584.20",
    timeline: "2h ago",
    duration: "2h 18m elapsed",
    logs: [
      "[13:30:12] Allocated 8x NVIDIA H100 SXM5 on LD4 Cl-04.",
      "[14:15:44] Epoch 1/4 complete - eval_loss: 0.412, tok/sec: 9,180",
      "[15:02:18] Saved intermediate checkpoint Step-500 (loss: 0.312) to WORM Vault.",
      "[15:18:04] [Step 680/1000] current_loss: 0.284, lr: 1.68e-5",
    ],
  },
  {
    id: "#FT-93884",
    alias: "Terra-Risk-Scorer-v2",
    baseModel: "Llama-3.1-8B",
    pairsLabel: "85k pairs",
    status: "Completed",
    epochs: "3",
    finalLoss: "0.194",
    cost: "$342.10",
    timeline: "May 19",
    duration: "3h 18m",
    logs: [
      "[03:14:10] Epoch 3/3 - Evaluating risk validation shard 4...",
      "[03:17:42] [Step 1000/1000] eval_loss: 0.1941, ppl: 1.214, lr: 1.12e-7",
      "[03:17:55] Saving optimizer states and model checkpoint...",
      "[03:18:02] WORM ledger commit: sha256:7f8a9e01... signed",
      "[03:18:12] Model weights sealed to hf_weights/epoch-3-final.safetensors",
    ],
  },
  {
    id: "#FT-92710",
    alias: "GPT-4o Mini Compliance Triage",
    baseModel: "GPT-4o-mini-0718",
    pairsLabel: "220k pairs",
    status: "Completed",
    epochs: "3",
    finalLoss: "0.218",
    cost: "$890.00",
    timeline: "May 18",
    duration: "5h 04m",
    logs: [
      "[09:42:00] Validated 220k KYC triage pairs.",
      "[14:46:11] Checkpoint converged at eval_loss 0.218. Weights sealed.",
    ],
  },
  {
    id: "#FT-91044",
    alias: "Mistral Large Macro Sentinel",
    baseModel: "Mistral-Large-2407",
    pairsLabel: "45k pairs",
    status: "Failed",
    epochs: "1/5",
    finalLoss: "OOM St-120",
    cost: "$64.50",
    timeline: "May 15",
    duration: "41m",
    logs: [
      "[11:02:18] Initiated context window 128k pack on A100 node.",
      "[11:43:09] ERROR CUDA out of memory at Step 120 (batch_size=8 exceeded 80GB VRAM).",
      "[11:43:10] Released cluster allocation and dumped core telemetry.",
    ],
  },
  {
    id: "#FT-89921",
    alias: "Llama 3.1 8B Payout Classifier",
    baseModel: "Llama-3.1-8B",
    pairsLabel: "92k pairs",
    status: "Completed",
    epochs: "4",
    finalLoss: "0.302",
    cost: "$380.00",
    timeline: "May 12",
    duration: "3h 40m",
    logs: [
      "[16:10:02] Final epoch 4/4 converged at 0.302 loss.",
      "[16:10:30] Signed weights manifest archived to SEC Rule 17a-4 store.",
    ],
  },
  {
    id: "#FT-89412",
    alias: "DeepSeek R1 Drawdown Reviewer",
    baseModel: "Llama-3.1-70B-Inst",
    pairsLabel: "110k pairs",
    status: "Queued",
    epochs: "0/4",
    finalLoss: "Pending",
    cost: "$0.00",
    timeline: "Queued",
    duration: "Pending",
    logs: ["[15:20:00] Waiting for LD4 H100 slot availability."],
  },
];

function downloadJsonFile(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function AiFinetuningStitchPage() {
  const { navigate } = usePlatform();
  const [jobs, setJobs] = React.useState<FineTuneJob[]>(INITIAL_JOBS);
  const [selectedJobId, setSelectedJobId] = React.useState<string>("#FT-93884");
  const [detailTab, setDetailTab] = React.useState<"metrics" | "logs" | "artifacts">("metrics");
  const [detailOpen, setDetailOpen] = React.useState(true);
  const [tensorBoardOpen, setTensorBoardOpen] = React.useState(false);

  const [search, setSearch] = React.useState("");
  const [baseModelFilter, setBaseModelFilter] = React.useState("All Base Models");
  const [statusFilter, setStatusFilter] = React.useState("All Statuses");
  const [rangeFilter, setRangeFilter] = React.useState("Last 30 Days");
  const [page, setPage] = React.useState(1);

  const [so0, setSo0] = React.useState(false);
  const [cancelTargetId, setCancelTargetId] = React.useState("#FT-94021");
  const [retentionDecision, setRetentionDecision] = React.useState<"preserve" | "purge">("preserve");
  const [auditMemo, setAuditMemo] = React.useState(
    "Stopping job due to revised loss tolerance criteria and upstream training dataset update (v2.4 refresh). Will re-queue with updated dataset.",
  );
  const [abortAttested, setAbortAttested] = React.useState(true);

  const [so1, setSo1] = React.useState(false);
  const [newFoundation, setNewFoundation] = React.useState("Meta Llama 3.1 70B Instruct (fp16 base weights)");
  const [newAlias, setNewAlias] = React.useState("Llama 3.1 70B News Arbitrage Reasoner v2");
  const [newTask, setNewTask] = React.useState("Risk & Anomaly Reasoner");
  const [newDataset, setNewDataset] = React.useState(
    "DS-2025-05-ORD-SURGE (Alpha Capital Media · 150k curated pairs · Validated)",
  );
  const [splitPct, setSplitPct] = React.useState(90);
  const [computeTarget, setComputeTarget] = React.useState<"h100" | "a100">("h100");
  const [updateStrategy, setUpdateStrategy] = React.useState<"lora" | "full">("lora");
  const [epochs, setEpochs] = React.useState("4");
  const [learningRate, setLearningRate] = React.useState("2.0e-5");
  const [batchSize, setBatchSize] = React.useState("4");
  const [retentionFreq, setRetentionFreq] = React.useState("Every 250 steps (Save top 3 loss checkpoints)");
  const [autoPublish, setAutoPublish] = React.useState(true);
  const [newJobAttested, setNewJobAttested] = React.useState(true);

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));

  const filteredJobs = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs.filter((job) => {
      if (baseModelFilter !== "All Base Models") {
        const norm = baseModelFilter.toLowerCase().replace(/\s+/g, "-");
        if (!job.baseModel.toLowerCase().includes(norm) && !job.baseModel.toLowerCase().includes(baseModelFilter.toLowerCase())) {
          return false;
        }
      }
      if (statusFilter !== "All Statuses" && job.status !== statusFilter) return false;
      if (!q) return true;
      return `${job.id} ${job.alias} ${job.baseModel} ${job.pairsLabel}`.toLowerCase().includes(q);
    });
  }, [jobs, search, baseModelFilter, statusFilter]);

  const pageSize = 5;
  const totalPages = Math.max(1, Math.ceil(filteredJobs.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visibleJobs = filteredJobs.slice((safePage - 1) * pageSize, safePage * pageSize);

  const selectedJob = jobs.find((j) => j.id === selectedJobId) ?? jobs[0];
  const runningJob = jobs.find((j) => j.status === "Running");
  const cancelTarget = jobs.find((j) => j.id === cancelTargetId) ?? runningJob ?? jobs[0];

  const handleDownloadWeights = (job: FineTuneJob) => {
    downloadJsonFile(`${job.id.replace("#", "").toLowerCase()}-weights-manifest.json`, {
      jobId: job.id,
      alias: job.alias,
      baseModel: job.baseModel,
      finalLoss: job.finalLoss,
      artifact: `hf_weights/${job.id.replace("#", "").toLowerCase()}-final.safetensors`,
      sizeBytes: 14800000000,
      wormSha256: "7f8a9e01c2d4889a1149b2189c0e11c4",
    });
    recordAudit({
      action: `Downloaded weights manifest ${job.id}`,
      entity: "ai-model",
      entityId: job.id,
      summary: `Exported .safetensors weight manifest for ${job.alias}.`,
    });
    toast({ title: "Weights manifest downloaded", description: `Saved ${job.id} safetensors package descriptor.` });
  };

  const handleDeployGateway = (job: FineTuneJob) => {
    setJobs((prev) => prev.map((j) => (j.id === job.id ? { ...j, deployed: true } : j)));
    recordAudit({
      action: `Deployed model ${job.id} to inference gateway`,
      entity: "ai-model",
      entityId: job.id,
      summary: `Promoted ${job.alias} (${job.baseModel}) to LD4 Sandbox Gateway.`,
    });
    toast({ title: "Deployed to Gateway", description: `${job.alias} (${job.id}) is now serving inference traffic.` });
  };

  const handleConfirmAbort = () => {
    if (!abortAttested || !auditMemo.trim()) {
      toast({
        title: "Attestation & memo required",
        description: "Provide an audit justification memo and confirm operator attestation.",
        variant: "destructive",
      });
      return;
    }
    setJobs((prev) =>
      prev.map((j) =>
        j.id === cancelTarget.id
          ? {
              ...j,
              status: "Cancelled",
              finalLoss: retentionDecision === "preserve" ? "Saved S500" : "Purged",
              logs: [
                ...j.logs,
                `[NOW] Manually aborted (${retentionDecision}) — ${auditMemo.slice(0, 80)}`,
              ],
            }
          : j,
      ),
    );
    recordAudit({
      action: `Aborted fine-tune job ${cancelTarget.id}`,
      entity: "ai-job",
      entityId: cancelTarget.id,
      summary: `Cancelled ${cancelTarget.alias} (${retentionDecision} artifacts): ${auditMemo}`,
    });
    toast({
      title: `Job ${cancelTarget.id} aborted`,
      description:
        retentionDecision === "preserve"
          ? "GPUs released; Step-500 checkpoint preserved."
          : "GPUs released and partial weights purged.",
    });
    setSo0(false);
  };

  const handleDispatchNewJob = () => {
    if (!newAlias.trim() || !newJobAttested) {
      toast({
        title: "Job alias & attestation required",
        description: "Enter an execution alias and confirm SEC 17a-4 attestation.",
        variant: "destructive",
      });
      return;
    }
    const newId = `#FT-${94025 + jobs.length}`;
    const shortModel = newFoundation.includes("70B")
      ? "Llama-3.1-70B-Inst"
      : newFoundation.includes("Mistral")
        ? "Mistral-Large-2407"
        : "Llama-3.1-8B";
    const created: FineTuneJob = {
      id: newId,
      alias: newAlias.trim(),
      baseModel: shortModel,
      pairsLabel: "150k pairs",
      status: "Queued",
      epochs: `0/${epochs}`,
      finalLoss: "Pending",
      cost: computeTarget === "h100" ? "$465.00 est" : "$404.00 est",
      timeline: "Just now",
      duration: "Queued",
      logs: [
        `[NOW] Queued ${newAlias.trim()} (${newTask}) on ${computeTarget.toUpperCase()} (${updateStrategy.toUpperCase()}).`,
        `[NOW] Dataset: ${newDataset.split(" ")[0]} · Split ${splitPct}%/${100 - splitPct}%.`,
      ],
    };
    setJobs((prev) => [created, ...prev]);
    setSelectedJobId(newId);
    setDetailOpen(true);
    setPage(1);
    setSo1(false);
    recordAudit({
      action: `Dispatched fine-tune job ${newId}`,
      entity: "ai-job",
      entityId: newId,
      summary: `Queued ${created.alias} on ${shortModel} (${updateStrategy}, ${epochs} epochs).`,
    });
    toast({ title: `Training job ${newId} dispatched`, description: `${created.alias} added to cluster queue.` });
  };

  const trainSamples = Math.round((150000 * splitPct) / 100).toLocaleString();
  const valSamples = Math.round((150000 * (100 - splitPct)) / 100).toLocaleString();

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto w-full">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-surface-container-low/70 px-4 py-2.5 rounded-xl shadow-sm">
            <div className="flex items-center flex-wrap gap-2 text-xs">
              <button
                type="button"
                onClick={() => navigate("overview")}
                className="font-bold tracking-wider uppercase text-outline hover:text-primary transition-colors"
              >
                OPERATIONS
              </button>
              <span className="text-muted-foreground/60 text-[10px]">/</span>
              <button
                type="button"
                onClick={() => navigate("ai")}
                className="font-bold tracking-wider uppercase text-outline hover:text-primary transition-colors"
              >
                AI &amp; INTELLIGENCE
              </button>
              <span className="text-muted-foreground/60 text-[10px]">/</span>
              <span className="font-extrabold tracking-wider uppercase text-primary">FINE-TUNING</span>
            </div>
            <div className="flex items-center flex-wrap gap-2.5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface-container text-[11px] font-medium text-on-surface-variant">
                <span className="w-2 h-2 rounded-full bg-primary animate-ping"></span>
                <span className="font-semibold text-on-surface">H100 CLUSTER: ONLINE</span>
                <span className="text-muted-foreground/60">·</span>
                <span>vLLM &amp; PyTorch Engine</span>
                <span className="text-muted-foreground/60">·</span>
                <span className="font-mono text-[10px]">LD4 Cl-04</span>
                <span className="text-muted-foreground/60">·</span>
                <span className="text-primary font-bold">WORM Audit: ACTIVE</span>
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container text-xs font-semibold">
                <PortalIcon name="corporate_fare" className="text-[14px]" />
                <span>Alpha Capital Media</span>
                <span className="font-mono text-[10px] text-muted-foreground font-normal">(#TNT-104)</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6 pb-2">
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-2xl bg-surface-container-high flex items-center justify-center text-primary shadow-sm flex-shrink-0">
                <PortalIcon name="science" className="text-3xl" fill />
              </div>
              <div className="space-y-1">
                <h1 className="text-3xl font-headline font-bold text-on-surface tracking-tight leading-none">
                  Fine-tuning
                </h1>
                <p className="text-sm text-on-surface-variant max-w-2xl leading-relaxed">
                  Train custom frontier models on proprietary order flow, desk risk telemetry, and compliance
                  histories. Real-time cluster loss tracking and instant inference checkpoint publication.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 flex-shrink-0">
              <button
                type="button"
                onClick={() => navigate("ai-training-export")}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface transition-all shadow-sm"
              >
                <PortalIcon name="folder_data" className="text-[16px]" />
                <span>Training Datasets (14)</span>
                <span className="text-[10px] text-outline">↗</span>
              </button>
              <button
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-on-primary-fixed-variant text-primary-foreground text-xs font-semibold transition-all shadow-sm hover:shadow"
                type="button"
                onClick={() => setSo1(true)}
              >
                <PortalIcon name="add_circle" className="text-[18px]" />
                <span>+ New Fine-tune</span>
                <span className="px-1.5 py-0.5 rounded bg-surface-container-lowest/20 text-[9px] font-mono tracking-wider text-primary-foreground uppercase font-bold">
                  ai.configure
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface-container rounded-xl p-5 shadow-sm space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-outline">Active Jobs</span>
                <span className="w-2.5 h-2.5 rounded-full bg-primary animate-pulse"></span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-headline font-bold text-on-surface">
                  {jobs.filter((j) => j.status === "Running").length} Running
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-on-surface-variant font-medium">
                <PortalIcon name="hourglass_top" className="text-[15px] text-tertiary" />
                <span>{jobs.filter((j) => j.status === "Queued").length} Queued in pipeline</span>
              </div>
            </div>
            <div className="bg-surface-container rounded-xl p-5 shadow-sm space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-outline">Completed Jobs</span>
                <PortalIcon name="task_alt" className="text-[18px] text-primary" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-headline font-bold text-on-surface">
                  {21 + jobs.filter((j) => j.status === "Completed").length}
                </span>
                <span className="text-xs font-semibold text-primary">+3 this month</span>
              </div>
              <div className="text-xs text-on-surface-variant font-medium">98.2% convergence rate</div>
            </div>
            <div className="bg-surface-container rounded-xl p-5 shadow-sm space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-outline">
                  Failed / Cancelled
                </span>
                <PortalIcon name="warning" className="text-[18px] text-error" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-headline font-bold text-on-surface">
                  {jobs.filter((j) => j.status === "Failed" || j.status === "Cancelled").length + 1}
                </span>
                <span className="text-xs text-outline">total historical</span>
              </div>
              <div className="text-xs text-on-surface-variant truncate font-medium">
                1 OOM killed · {jobs.filter((j) => j.status === "Cancelled").length} manually aborted
              </div>
            </div>
            <div className="bg-surface-container rounded-xl p-5 shadow-sm space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-outline">Avg Cost / Job</span>
                <PortalIcon name="payments" className="text-[18px] text-tertiary" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-headline font-bold text-on-surface">$412.50</span>
                <span className="text-xs font-semibold text-primary">-14.2%</span>
              </div>
              <div className="text-xs text-on-surface-variant truncate font-medium">
                4.2h avg duration on A100-SXM4
              </div>
            </div>
          </div>

          {runningJob && (
            <div className="bg-surface-container-high rounded-xl p-6 shadow-sm relative overflow-hidden">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary text-primary-foreground text-[10px] font-bold uppercase tracking-wider">
                      <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping"></span>
                      RUNNING · Epoch {runningJob.epochs}
                    </span>
                    <span className="font-mono text-xs font-semibold text-outline">{runningJob.id}</span>
                  </div>
                  <h2 className="text-xl font-headline font-bold text-on-surface">{runningJob.alias}</h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTensorBoardOpen((v) => !v);
                      setSelectedJobId(runningJob.id);
                      setDetailOpen(true);
                      setDetailTab("metrics");
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container text-xs font-semibold text-on-surface hover:bg-surface-container-highest transition-colors shadow-sm"
                  >
                    <PortalIcon name="monitoring" className="text-[16px] text-primary" />
                    <span>{tensorBoardOpen ? "Hide TensorBoard" : "Live TensorBoard"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCancelTargetId(runningJob.id);
                      setSo0(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-error-container text-destructive-foreground-container text-xs font-semibold hover:bg-error/20 transition-colors shadow-sm"
                  >
                    <PortalIcon name="cancel" className="text-[16px]" />
                    <span>Cancel Job</span>
                  </button>
                </div>
              </div>
              <div className="space-y-2 py-2">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-on-surface">
                    Step 680 / 1000 · Current Loss:{" "}
                    <span className="font-mono text-primary font-bold">{runningJob.finalLoss}</span>{" "}
                    <span className="text-[11px] text-outline font-normal">(↓ 1.412 initial)</span>
                  </span>
                  <span className="font-mono text-primary font-bold">68.0%</span>
                </div>
                <div className="w-full h-3 bg-surface-container rounded-full overflow-hidden p-0.5">
                  <div className="h-full bg-primary rounded-full transition-all duration-500 ease-out" style={{ width: "68%" }}></div>
                </div>
              </div>
              {tensorBoardOpen && (
                <div className="mt-4 p-4 rounded-xl bg-inverse-surface text-inverse-on-surface font-mono text-[11px] space-y-1">
                  <div className="text-primary-fixed font-bold">
                    TensorBoard Stream :: LD4-Cl-04 :: grad_norm=0.142 :: gpu_util=99.1% :: mem=71.4GB/80GB
                  </div>
                  <div>step=678 train_loss=0.289 lr=1.69e-5 | step=679 train_loss=0.286 | step=680 train_loss=0.284</div>
                </div>
              )}
            </div>
          )}

          <div className="bg-surface-container-low rounded-xl p-4 shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            <div className="flex-1 flex flex-col md:flex-row items-stretch md:items-center gap-3">
              <div className="relative flex-1">
                <PortalIcon name="search" className="text-[18px] text-outline absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  className="w-full bg-surface-container rounded-xl ps-9 pe-3 py-2 text-xs text-on-surface placeholder:text-outline focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                  placeholder="Filter jobs by ID, base model, dataset..."
                  type="text"
                />
              </div>
              <div className="w-full md:w-48">
                <select
                  value={baseModelFilter}
                  onChange={(e) => {
                    setBaseModelFilter(e.target.value);
                    setPage(1);
                  }}
                  className="w-full bg-surface-container rounded-xl px-3 py-2 text-xs font-medium text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm cursor-pointer"
                >
                  <option>All Base Models</option>
                  <option>Llama-3.1-70B</option>
                  <option>Llama-3.1-8B</option>
                  <option>GPT-4o-mini</option>
                  <option>Mistral-Large</option>
                </select>
              </div>
              <div className="w-full md:w-40">
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  className="w-full bg-surface-container rounded-xl px-3 py-2 text-xs font-medium text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm cursor-pointer"
                >
                  <option>All Statuses</option>
                  <option>Running</option>
                  <option>Completed</option>
                  <option>Queued</option>
                  <option>Failed</option>
                  <option>Cancelled</option>
                </select>
              </div>
              <div className="w-full md:w-36">
                <select
                  value={rangeFilter}
                  onChange={(e) => setRangeFilter(e.target.value)}
                  className="w-full bg-surface-container rounded-xl px-3 py-2 text-xs font-medium text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm cursor-pointer"
                >
                  <option>Last 30 Days</option>
                  <option>Last 7 Days</option>
                  <option>Last 90 Days</option>
                  <option>Year to Date</option>
                </select>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setBaseModelFilter("All Base Models");
                setStatusFilter("All Statuses");
                setRangeFilter("Last 30 Days");
                setPage(1);
              }}
              className="text-xs font-bold text-muted-foreground hover:text-on-surface px-2 py-1 text-center transition-colors"
            >
              Reset Filters
            </button>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div
              className={`${
                detailOpen ? "xl:col-span-7" : "xl:col-span-12"
              } bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden`}
            >
              <div className="p-5 flex items-center justify-between bg-surface-container-low/50">
                <div>
                  <h3 className="font-headline font-bold text-base text-on-surface">Fine-tune Runs</h3>
                  <span className="text-xs text-outline font-medium">
                    {filteredJobs.length} matching runs across Alpha Capital media partition ({rangeFilter})
                  </span>
                </div>
                <span className="text-[11px] font-bold text-primary px-2.5 py-1 rounded-full bg-primary-fixed">
                  Page {safePage} of {totalPages}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="bg-surface-container text-on-surface-variant font-bold text-[10px] uppercase tracking-wider">
                    <tr>
                      <th className="px-4 py-3">Job ID</th>
                      <th className="px-4 py-3">Base Model</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-3 py-3 text-center">Epochs</th>
                      <th className="px-3 py-3">Final Loss</th>
                      <th className="px-3 py-3">Cost</th>
                      <th className="px-3 py-3">Timeline</th>
                      <th className="px-4 py-3 text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-container">
                    {visibleJobs.map((job) => {
                      const isActive = selectedJob?.id === job.id && detailOpen;
                      return (
                        <tr
                          key={job.id}
                          onClick={() => {
                            setSelectedJobId(job.id);
                            setDetailOpen(true);
                          }}
                          className={`hover:bg-surface-container-low/60 transition-colors cursor-pointer ${
                            isActive ? "bg-secondary-container/40" : ""
                          }`}
                        >
                          <td className="px-4 py-3.5 font-mono font-bold text-on-surface">{job.id}</td>
                          <td className="px-4 py-3.5">
                            <div className="font-semibold text-on-surface">{job.baseModel}</div>
                            <div className="text-[10px] text-outline font-mono">{job.pairsLabel}</div>
                          </td>
                          <td className="px-3 py-3.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                job.status === "Running"
                                  ? "bg-primary text-primary-foreground"
                                  : job.status === "Completed"
                                    ? "bg-surface-container-high text-primary"
                                    : job.status === "Failed" || job.status === "Cancelled"
                                      ? "bg-error-container text-destructive-foreground-container"
                                      : "bg-secondary-container text-on-secondary-container"
                              }`}
                            >
                              {job.status}
                            </span>
                          </td>
                          <td className="px-3 py-3.5 text-center font-mono font-medium">{job.epochs}</td>
                          <td className="px-3 py-3.5 font-mono text-primary font-bold">{job.finalLoss}</td>
                          <td className="px-3 py-3.5 font-mono font-medium text-on-surface">{job.cost}</td>
                          <td className="px-3 py-3.5 text-outline text-[11px] whitespace-nowrap">{job.timeline}</td>
                          <td
                            className="px-4 py-3.5 text-end whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {job.status === "Running" ? (
                              <button
                                className="text-error hover:underline font-semibold text-[11px]"
                                type="button"
                                onClick={() => {
                                  setCancelTargetId(job.id);
                                  setSo0(true);
                                }}
                              >
                                Cancel
                              </button>
                            ) : job.status === "Failed" ? (
                              <button
                                className="text-muted-foreground hover:underline font-semibold text-[11px]"
                                type="button"
                                onClick={() => {
                                  setSelectedJobId(job.id);
                                  setDetailTab("logs");
                                  setDetailOpen(true);
                                }}
                              >
                                Crash Logs
                              </button>
                            ) : job.status === "Completed" ? (
                              <button
                                className="text-primary hover:underline font-semibold text-[11px]"
                                type="button"
                                onClick={() => handleDownloadWeights(job)}
                              >
                                Weights (.st)
                              </button>
                            ) : (
                              <button
                                className="text-on-surface-variant hover:underline font-semibold text-[11px]"
                                type="button"
                                onClick={() => {
                                  setSelectedJobId(job.id);
                                  setDetailOpen(true);
                                }}
                              >
                                Inspect
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="p-4 bg-surface-container-low/40 flex items-center justify-between text-xs text-on-surface-variant font-medium">
                <span>
                  Showing {visibleJobs.length} of {filteredJobs.length} matching jobs
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded-md bg-surface-container text-on-surface text-xs disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-2.5 py-1 rounded-md bg-surface-container text-on-surface font-semibold hover:bg-surface-container-high text-xs disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>

            {detailOpen && selectedJob && (
              <div className="xl:col-span-5 bg-surface-container rounded-xl shadow-sm p-6 space-y-5">
                <div className="flex items-start justify-between gap-4 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed font-bold text-[10px] tracking-wide uppercase">
                        <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                        {selectedJob.status.toUpperCase()}
                      </span>
                      <span className="font-mono text-xs font-bold text-outline">{selectedJob.id}</span>
                      {selectedJob.deployed && (
                        <span className="px-2 py-0.5 rounded-full bg-primary text-primary-foreground text-[10px] font-bold">
                          DEPLOYED
                        </span>
                      )}
                    </div>
                    <h3 className="text-lg font-headline font-bold text-on-surface mt-1">{selectedJob.alias}</h3>
                    <p className="text-xs text-on-surface-variant font-medium">
                      Base: {selectedJob.baseModel} · Duration: {selectedJob.duration} · Loss: {selectedJob.finalLoss}
                    </p>
                  </div>
                  <button
                    aria-label="Close inspector"
                    onClick={() => setDetailOpen(false)}
                    className="w-8 h-8 rounded-full bg-surface-container-high flex items-center justify-center text-outline hover:text-on-surface transition-colors"
                    type="button"
                  >
                    <PortalIcon name="close" className="text-[18px]" />
                  </button>
                </div>

                <div className="flex items-center gap-1 bg-surface-container-low p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setDetailTab("metrics")}
                    className={`flex-1 py-1.5 text-xs rounded-lg transition-colors ${
                      detailTab === "metrics"
                        ? "font-bold text-primary-foreground bg-primary shadow-sm"
                        : "font-semibold text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    Metrics &amp; Loss Curve
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailTab("logs")}
                    className={`flex-1 py-1.5 text-xs rounded-lg transition-colors ${
                      detailTab === "logs"
                        ? "font-bold text-primary-foreground bg-primary shadow-sm"
                        : "font-semibold text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    Streaming Logs
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailTab("artifacts")}
                    className={`flex-1 py-1.5 text-xs rounded-lg transition-colors ${
                      detailTab === "artifacts"
                        ? "font-bold text-primary-foreground bg-primary shadow-sm"
                        : "font-semibold text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    Artifacts
                  </button>
                </div>

                {detailTab === "metrics" && (
                  <div className="bg-surface-container-lowest rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-4">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-primary"></span>
                          <span className="font-bold text-on-surface">Train Loss</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-tertiary"></span>
                          <span className="font-bold text-on-surface">Val Loss</span>
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-outline">1,000 steps</span>
                    </div>
                    <div className="w-full h-36 relative">
                      <svg className="w-full h-full" preserveAspectRatio="none" viewBox="0 0 400 120">
                        <path
                          d="M 0 115 Q 60 55, 120 42 T 240 32 T 340 26 T 400 23"
                          fill="none"
                          stroke="#705c30"
                          strokeLinecap="round"
                          strokeWidth={2}
                        ></path>
                        <path
                          d="M 0 110 Q 50 40, 100 32 T 200 24 T 300 19 T 400 16"
                          fill="none"
                          stroke="#4a7c59"
                          strokeLinecap="round"
                          strokeWidth={2.5}
                        ></path>
                      </svg>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-outline font-mono">
                      <span>Step 0 (1.34)</span>
                      <span>Step 500 (0.42)</span>
                      <span className="text-primary font-bold">Final ({selectedJob.finalLoss})</span>
                    </div>
                  </div>
                )}

                {detailTab === "logs" && (
                  <div className="bg-inverse-surface text-inverse-on-surface rounded-xl p-3.5 font-mono text-[11px] leading-relaxed space-y-1.5 max-h-60 overflow-y-auto">
                    {selectedJob.logs.map((line, idx) => (
                      <p key={idx}>{line}</p>
                    ))}
                  </div>
                )}

                {detailTab === "artifacts" && (
                  <div className="space-y-2 text-xs">
                    <div className="p-3 rounded-xl bg-surface-container-lowest flex items-center justify-between">
                      <span className="font-mono">epoch-final.safetensors</span>
                      <span className="text-outline font-mono">14.8 GB · SHA256 Sealed</span>
                    </div>
                    <div className="p-3 rounded-xl bg-surface-container-lowest flex items-center justify-between">
                      <span className="font-mono">adapter_config.json</span>
                      <span className="text-outline font-mono">LoRA r=64 · alpha=128</span>
                    </div>
                    <div className="p-3 rounded-xl bg-surface-container-lowest flex items-center justify-between">
                      <span className="font-mono">worm_attestation.sig</span>
                      <span className="text-primary font-mono font-bold">SEC 17a-4 Validated</span>
                    </div>
                  </div>
                )}

                <div className="pt-2 flex flex-col sm:flex-row items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleDownloadWeights(selectedJob)}
                    className="w-full sm:flex-1 inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-xs font-semibold text-on-surface transition-colors shadow-sm"
                  >
                    <PortalIcon name="download" className="text-[16px] text-primary" />
                    <span>Download Weights (.safetensors)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeployGateway(selectedJob)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-on-primary-fixed-variant transition-colors shadow-sm"
                  >
                    <span>{selectedJob.deployed ? "Deployed ✓" : "Deploy to Gateway"}</span>
                    <PortalIcon name="arrow_outward" className="text-[15px]" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {so0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/55 backdrop-blur-sm"
          id="cancel-dialog-container"
        >
          <div
            aria-labelledby="dialog-title-abort"
            aria-modal="true"
            className="w-full max-w-[620px] bg-surface-container-lowest rounded-2xl shadow-2xl p-7 flex flex-col"
            role="alertdialog"
          >
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 shrink-0 rounded-2xl bg-error/10 text-error flex items-center justify-center">
                <PortalIcon name="crisis_alert" className="text-[24px]" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-[10px] font-bold tracking-widest text-error uppercase bg-error/10 px-2 py-0.5 rounded-md">
                    Cluster Governance // Irreversible Action
                  </span>
                  <span className="text-[11px] font-mono text-outline font-semibold">JOB {cancelTarget.id}</span>
                </div>
                <h2 className="font-headline text-2xl font-bold text-on-surface leading-tight" id="dialog-title-abort">
                  Abort Active Fine-tune Job?
                </h2>
                <p className="text-xs text-on-surface-variant font-medium mt-1.5 leading-relaxed">
                  Aborting {cancelTarget.alias} immediately releases 8x NVIDIA H100 nodes.
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-outline block">
                Artifact Retention Decision
              </label>
              <label className="flex items-start gap-3 p-3 rounded-xl bg-surface-container cursor-pointer">
                <input
                  checked={retentionDecision === "preserve"}
                  onChange={() => setRetentionDecision("preserve")}
                  className="mt-1 accent-[#4a7c59] w-4 h-4 cursor-pointer"
                  name="checkpoint_action"
                  type="radio"
                />
                <div className="text-xs">
                  <span className="font-bold text-on-surface">
                    Preserve Last Valid Checkpoint (Step 500) &amp; Release GPUs
                  </span>
                  <p className="text-on-surface-variant text-[11px] mt-0.5">
                    Frees 8x H100 nodes instantly and keeps Step-500 weights in WORM storage.
                  </p>
                </div>
              </label>
              <label className="flex items-start gap-3 p-3 rounded-xl bg-surface-container cursor-pointer">
                <input
                  checked={retentionDecision === "purge"}
                  onChange={() => setRetentionDecision("purge")}
                  className="mt-1 accent-[#b83230] w-4 h-4 cursor-pointer"
                  name="checkpoint_action"
                  type="radio"
                />
                <div className="text-xs">
                  <span className="font-bold text-on-surface">
                    Purge All Artifacts &amp; Evacuate Cluster Immediately
                  </span>
                  <p className="text-on-surface-variant text-[11px] mt-0.5">
                    Permanently wipes all partial weights and training logs.
                  </p>
                </div>
              </label>
            </div>

            <div className="mt-4 space-y-1.5">
              <label className="text-xs font-bold text-on-surface" htmlFor="audit-memo">
                Desk Justification &amp; Audit Memo <span className="text-error">*</span>
              </label>
              <textarea
                className="w-full bg-surface-container rounded-xl p-3 text-xs text-on-surface resize-none"
                id="audit-memo"
                rows={2}
                value={auditMemo}
                onChange={(e) => setAuditMemo(e.target.value)}
              />
            </div>

            <label className="mt-3.5 bg-surface-container-low p-2.5 rounded-xl flex items-start gap-2.5 cursor-pointer">
              <input
                checked={abortAttested}
                onChange={(e) => setAbortAttested(e.target.checked)}
                className="mt-0.5 accent-[#4a7c59] w-4 h-4 rounded cursor-pointer shrink-0"
                id="attestation-checkbox"
                type="checkbox"
              />
              <span className="text-[11px] text-on-surface-variant leading-tight">
                <strong className="text-on-surface">Operator Attestation:</strong> I confirm Level-4 ML
                Infrastructure authority and WORM audit logging.
              </span>
            </label>

            <div className="flex items-center justify-end gap-3 pt-5 mt-4">
              <button
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-on-surface-variant hover:bg-surface-container"
                id="btn-keep-job"
                type="button"
                onClick={() => setSo0(false)}
              >
                Keep Job Running
              </button>
              <button
                className="px-5 py-2.5 rounded-xl text-xs font-bold bg-[#c25e38] hover:bg-[#ad4e2b] text-white shadow-sm flex items-center gap-2"
                id="btn-confirm-abort"
                type="button"
                onClick={handleConfirmAbort}
              >
                <PortalIcon name="stop_circle" className="text-[16px]" />
                <span>Confirm &amp; Abort Training Job</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {so1 && (
        <aside
          className="fixed top-16 end-0 bottom-0 w-full max-w-[660px] bg-surface-container-lowest z-50 flex flex-col shadow-2xl"
          id="sheetDrawer"
        >
          <div className="px-8 pt-7 pb-5 bg-surface-container-lowest flex flex-col gap-3 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant text-[11px] font-semibold tracking-wide uppercase">
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                Cluster Governance // Training Pipeline
              </span>
              <button
                type="button"
                aria-label="Close drawer"
                className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface-variant flex items-center justify-center"
                id="closeDrawerBtn"
                onClick={() => setSo1(false)}
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div>
              <h2 className="font-headline text-2xl font-bold text-on-surface tracking-tight">
                Configure Custom Model Fine-tune Job
              </h2>
              <p className="text-xs text-muted-foreground leading-relaxed mt-1">
                Tune frontier LLM weights on proprietary orderbook tick logs, dealer desk interventions, and SEC 17a-4
                compliance histories.
              </p>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-8 py-6 space-y-6">
            <section className="space-y-4">
              <h3 className="font-headline text-base font-bold text-on-surface">
                1. Base Model &amp; Target Objective
              </h3>
              <div className="bg-surface-container-low rounded-xl p-5 space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                    Foundation Checkpoint Architecture
                  </label>
                  <select
                    value={newFoundation}
                    onChange={(e) => setNewFoundation(e.target.value)}
                    className="w-full bg-surface-container-lowest text-on-surface text-xs font-semibold rounded-xl px-4 py-3 shadow-sm"
                  >
                    <option>Meta Llama 3.1 70B Instruct (fp16 base weights)</option>
                    <option>Meta Llama 3.1 8B Instruct (fp16 base weights)</option>
                    <option>Mistral Large 2 (123B - 128k context)</option>
                    <option>DeepSeek R1 Distill Llama 70B (Reasoning optimized)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                    Job Execution Alias
                  </label>
                  <input
                    value={newAlias}
                    onChange={(e) => setNewAlias(e.target.value)}
                    className="w-full bg-surface-container-lowest text-on-surface text-xs font-semibold rounded-xl px-4 py-3 shadow-sm"
                    placeholder="Enter run identifier..."
                    type="text"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
                    Target Downstream Task Specialization
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    {[
                      "Risk & Anomaly Reasoner",
                      "Order Flow Classifier",
                      "Trader Behavior Predictor",
                      "Automated Support Agent",
                    ].map((task) => {
                      const active = newTask === task;
                      return (
                        <button
                          key={task}
                          type="button"
                          onClick={() => setNewTask(task)}
                          className={`px-3 py-2.5 rounded-xl text-xs font-semibold text-left flex items-center justify-between transition-all ${
                            active
                              ? "bg-primary text-primary-foreground shadow-sm"
                              : "bg-surface-container-high hover:bg-surface-container-highest text-on-surface"
                          }`}
                        >
                          <span>{task}</span>
                          <PortalIcon name="check_circle" className={`text-[16px] ${active ? "" : "opacity-25"}`} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>

            <section className="space-y-4">
              <h3 className="font-headline text-base font-bold text-on-surface">
                2. Training Dataset &amp; Ingestion
              </h3>
              <div className="bg-surface-container-low rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Tokenized Target Dataset
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setSo1(false);
                      navigate("ai-training-export");
                    }}
                    className="text-[11px] font-semibold text-primary hover:underline flex items-center gap-1"
                  >
                    View in Data Export
                    <PortalIcon name="arrow_outward" className="text-[14px]" />
                  </button>
                </div>
                <select
                  value={newDataset}
                  onChange={(e) => setNewDataset(e.target.value)}
                  className="w-full bg-surface-container-lowest text-on-surface text-xs font-semibold rounded-xl px-4 py-3 shadow-sm"
                >
                  <option>DS-2025-05-ORD-SURGE (Alpha Capital Media · 150k curated pairs · Validated)</option>
                  <option>DS-2025-04-INTERVENE-LOGS (Institutional Desks · 88k pairs)</option>
                  <option>DS-SEC-17A4-COMPLIANCE-2024 (Regulatory Inquiries · 210k pairs)</option>
                </select>
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-muted-foreground uppercase tracking-wider">Partition Split Allocation</span>
                    <span className="font-bold text-on-surface bg-surface-container px-2.5 py-0.5 rounded-md">
                      {splitPct}% Train / {100 - splitPct}% Eval
                    </span>
                  </div>
                  <input
                    className="w-full h-2 bg-surface-container rounded-lg cursor-pointer accent-primary"
                    max={95}
                    min={70}
                    type="range"
                    value={splitPct}
                    onChange={(e) => setSplitPct(Number(e.target.value))}
                  />
                  <div className="flex justify-between text-[11px] text-outline font-medium">
                    <span>{trainSamples} Training Samples</span>
                    <span>{valSamples} Validation Samples</span>
                  </div>
                </div>
              </div>
            </section>

            <section className="space-y-4">
              <h3 className="font-headline text-base font-bold text-on-surface">
                3. Compute Cluster &amp; Hyperparameters
              </h3>
              <div className="bg-surface-container-low rounded-xl p-5 space-y-4">
                <label className="flex items-center justify-between p-3.5 rounded-xl bg-surface-container-lowest shadow-sm cursor-pointer">
                  <div className="flex items-center gap-3.5">
                    <input
                      checked={computeTarget === "h100"}
                      onChange={() => setComputeTarget("h100")}
                      className="w-4 h-4 accent-primary"
                      name="computeTarget"
                      type="radio"
                    />
                    <div>
                      <span className="text-xs font-bold text-on-surface block">
                        Dedicated 8x NVIDIA H100 SXM5 (80GB VRAM)
                      </span>
                      <span className="text-[11px] text-muted-foreground">LD4 EU Central Pod · Est. Execution: ~3h 45m</span>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-primary font-mono">$124.00/hr</span>
                </label>
                <label className="flex items-center justify-between p-3.5 rounded-xl bg-surface-container-lowest/60 shadow-sm cursor-pointer">
                  <div className="flex items-center gap-3.5">
                    <input
                      checked={computeTarget === "a100"}
                      onChange={() => setComputeTarget("a100")}
                      className="w-4 h-4 accent-primary"
                      name="computeTarget"
                      type="radio"
                    />
                    <div>
                      <span className="text-xs font-bold text-on-surface block">
                        Spot 4x NVIDIA A100 SXM4 (80GB VRAM)
                      </span>
                      <span className="text-[11px] text-outline">US East Node · Est. Execution: ~8h 20m</span>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-muted-foreground font-mono">$48.50/hr</span>
                </label>

                <div className="grid grid-cols-2 p-1 bg-surface-container rounded-xl gap-1">
                  <button
                    type="button"
                    onClick={() => setUpdateStrategy("lora")}
                    className={`py-2 text-xs rounded-lg ${
                      updateStrategy === "lora"
                        ? "font-bold bg-surface-container-lowest text-on-surface shadow-sm"
                        : "font-semibold text-muted-foreground"
                    }`}
                  >
                    LoRA / QLoRA (Rank 64)
                  </button>
                  <button
                    type="button"
                    onClick={() => setUpdateStrategy("full")}
                    className={`py-2 text-xs rounded-lg ${
                      updateStrategy === "full"
                        ? "font-bold bg-surface-container-lowest text-on-surface shadow-sm"
                        : "font-semibold text-muted-foreground"
                    }`}
                  >
                    Full Parameter Fine-Tune
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-surface-container-lowest p-3 rounded-xl">
                    <span className="text-[10px] font-bold uppercase text-outline block">Epochs</span>
                    <input
                      value={epochs}
                      onChange={(e) => setEpochs(e.target.value)}
                      className="w-full text-sm font-bold text-on-surface bg-transparent mt-1"
                      max={15}
                      min={1}
                      type="number"
                    />
                  </div>
                  <div className="bg-surface-container-lowest p-3 rounded-xl">
                    <span className="text-[10px] font-bold uppercase text-outline block">Learning Rate</span>
                    <input
                      value={learningRate}
                      onChange={(e) => setLearningRate(e.target.value)}
                      className="w-full text-sm font-bold text-on-surface font-mono bg-transparent mt-1"
                      type="text"
                    />
                  </div>
                  <div className="bg-surface-container-lowest p-3 rounded-xl">
                    <span className="text-[10px] font-bold uppercase text-outline block">Batch Size</span>
                    <input
                      value={batchSize}
                      onChange={(e) => setBatchSize(e.target.value)}
                      className="w-full text-sm font-bold text-on-surface bg-transparent mt-1"
                      type="number"
                    />
                  </div>
                </div>
              </div>
            </section>

            <section className="space-y-4">
              <h3 className="font-headline text-base font-bold text-on-surface">
                4. Output Checkpoints &amp; Regulatory Ledger
              </h3>
              <div className="bg-surface-container-low rounded-xl p-5 space-y-4">
                <select
                  value={retentionFreq}
                  onChange={(e) => setRetentionFreq(e.target.value)}
                  className="w-full bg-surface-container-lowest text-on-surface text-xs font-semibold rounded-xl px-4 py-3 shadow-sm"
                >
                  <option>Every 250 steps (Save top 3 loss checkpoints)</option>
                  <option>Every 500 steps (Save top 5 loss checkpoints)</option>
                  <option>End of Epoch only (Saves final adapter bundle)</option>
                </select>
                <label className="flex items-center justify-between p-3.5 bg-surface-container-lowest rounded-xl cursor-pointer">
                  <span className="text-xs font-bold text-on-surface">Auto-Publish to Inference Gateway</span>
                  <input
                    checked={autoPublish}
                    onChange={(e) => setAutoPublish(e.target.checked)}
                    className="w-4 h-4 accent-primary"
                    type="checkbox"
                  />
                </label>
                <label className="flex items-start gap-2.5 p-3.5 bg-secondary-container/40 rounded-xl cursor-pointer">
                  <input
                    checked={newJobAttested}
                    onChange={(e) => setNewJobAttested(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-primary"
                    type="checkbox"
                  />
                  <span className="text-xs text-on-surface">
                    <strong>Operator Attestation:</strong> Pin weights hash to immutable WORM ledger (SEC 17a-4).
                  </span>
                </label>
              </div>
            </section>
          </div>

          <div className="p-6 bg-surface-container-lowest shadow-inner flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-outline block">
                ESTIMATED RUN EXPENDITURE
              </span>
              <span className="font-headline text-2xl font-bold text-on-surface">
                {computeTarget === "h100" ? "$465.00" : "$404.16"}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                className="px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-bold text-on-surface"
                id="cancelDrawerBtn"
                onClick={() => setSo1(false)}
              >
                Cancel &amp; Discard
              </button>
              <button
                type="button"
                className="px-5 py-2.5 rounded-xl bg-primary hover:bg-[#3d6749] text-white text-xs font-bold shadow-md flex items-center gap-2"
                id="dispatchJobBtn"
                onClick={handleDispatchNewJob}
              >
                <span>Dispatch Training Job</span>
                <PortalIcon name="rocket_launch" className="text-[15px]" />
              </button>
            </div>
          </div>
        </aside>
      )}
    </>
  );
}
