"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Download,
  Globe2,
  Lock,
  Plus,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  addJurisdictionPolicy,
  updateJurisdictionPolicy,
  useEnterpriseFleet,
  type JurisdictionPolicy,
} from "@/lib/platform/enterprise-fleet-store";

type ProductStatus = JurisdictionPolicy["cfdStatus"];
type ProductClassKey = "cfd" | "futures" | "equitiesOptions" | "crypto";

function statusTone(s: ProductStatus) {
  if (s === "geo_blocked") return "danger" as const;
  if (s === "disclaimer_required") return "warning" as const;
  return "success" as const;
}

function isLoosening(
  prev: ProductStatus,
  next: ProductStatus,
): boolean {
  const rank: Record<ProductStatus, number> = {
    geo_blocked: 0,
    disclaimer_required: 1,
    allowed: 2,
  };
  return rank[next] > rank[prev];
}

export function JurisdictionMatrixPage() {
  const { user, navigate } = usePlatform();
  const { jurisdictions } = useEnterpriseFleet();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.security.manage", "platform.config.manage"], user);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [lockFilter, setLockFilter] = useState<string>("all");

  // Edit dialog state
  const [editing, setEditing] = useState<JurisdictionPolicy | null>(null);
  const [cfdStatus, setCfdStatus] = useState<ProductStatus>("geo_blocked");
  const [futuresStatus, setFuturesStatus] = useState<ProductStatus>("allowed");
  const [equitiesOptionsStatus, setEquitiesOptionsStatus] =
    useState<ProductStatus>("disclaimer_required");
  const [cryptoStatus, setCryptoStatus] = useState<ProductStatus>("allowed");
  const [nonOverridable, setNonOverridable] = useState(true);
  const [disclaimer, setDisclaimer] = useState("");

  // Add Jurisdiction dialog state
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newRegulator, setNewRegulator] = useState("");
  const [newCfd, setNewCfd] = useState<ProductStatus>("disclaimer_required");
  const [newFutures, setNewFutures] = useState<ProductStatus>("allowed");
  const [newEqOpt, setNewEqOpt] = useState<ProductStatus>("disclaimer_required");
  const [newCrypto, setNewCrypto] = useState<ProductStatus>("disclaimer_required");
  const [newHardLock, setNewHardLock] = useState(false);
  const [newDisclaimer, setNewDisclaimer] = useState("");

  // Sensitive override confirmation (for loosening hard lock or OFAC/geo_blocked)
  const [overrideConfirm, setOverrideConfirm] = useState<{
    jurisdiction: JurisdictionPolicy;
    patch: Partial<
      Pick<
        JurisdictionPolicy,
        | "cfdStatus"
        | "futuresStatus"
        | "equitiesOptionsStatus"
        | "cryptoStatus"
        | "nonOverridableCheckoutBlock"
        | "mandatoryDisclaimer"
      >
    >;
    reasonSummary: string;
  } | null>(null);

  // Checkout Geo-Fence Simulator state
  const [simRegionCode, setSimRegionCode] = useState<string>(
    jurisdictions[0]?.regionCode ?? "",
  );
  const [simProduct, setSimProduct] = useState<ProductClassKey>("cfd");

  const stats = useMemo(() => {
    const hardLocked = jurisdictions.filter((j) => j.nonOverridableCheckoutBlock).length;
    const cfdBlocked = jurisdictions.filter((j) => j.cfdStatus === "geo_blocked").length;
    const cryptoBlocked = jurisdictions.filter((j) => j.cryptoStatus === "geo_blocked").length;
    return { hardLocked, cfdBlocked, cryptoBlocked };
  }, [jurisdictions]);

  const filteredJurisdictions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return jurisdictions.filter((j) => {
      if (lockFilter === "locked" && !j.nonOverridableCheckoutBlock) return false;
      if (lockFilter === "overridable" && j.nonOverridableCheckoutBlock) return false;
      if (lockFilter === "cfd_blocked" && j.cfdStatus !== "geo_blocked") return false;
      if (lockFilter === "crypto_blocked" && j.cryptoStatus !== "geo_blocked") return false;
      if (q) {
        const hay = `${j.regionCode} ${j.regionName} ${j.regulator} ${j.mandatoryDisclaimer}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [jurisdictions, searchQuery, lockFilter]);

  const simResult = useMemo(() => {
    const target =
      jurisdictions.find((j) => j.regionCode === simRegionCode) ?? jurisdictions[0];
    if (!target) return null;
    const status: ProductStatus =
      simProduct === "cfd"
        ? target.cfdStatus
        : simProduct === "futures"
          ? target.futuresStatus
          : simProduct === "equitiesOptions"
            ? (target.equitiesOptionsStatus ?? "disclaimer_required")
            : target.cryptoStatus;
    return { target, status };
  }, [jurisdictions, simRegionCode, simProduct]);

  const openEditor = (j: JurisdictionPolicy) => {
    setEditing(j);
    setCfdStatus(j.cfdStatus);
    setFuturesStatus(j.futuresStatus);
    setEquitiesOptionsStatus(j.equitiesOptionsStatus ?? "disclaimer_required");
    setCryptoStatus(j.cryptoStatus);
    setNonOverridable(j.nonOverridableCheckoutBlock);
    setDisclaimer(j.mandatoryDisclaimer);
  };

  const handleSave = () => {
    if (!editing || !canManage) return;
    const patch = {
      cfdStatus,
      futuresStatus,
      equitiesOptionsStatus,
      cryptoStatus,
      nonOverridableCheckoutBlock: nonOverridable,
      mandatoryDisclaimer: disclaimer.trim() || editing.mandatoryDisclaimer,
    };

    const isOfac = /ofac|sanction/i.test(`${editing.regulator} ${editing.mandatoryDisclaimer}`);
    const looseningLock = editing.nonOverridableCheckoutBlock && !nonOverridable;
    const looseningAnyGeoBlock =
      (editing.cfdStatus === "geo_blocked" && isLoosening(editing.cfdStatus, cfdStatus)) ||
      (editing.futuresStatus === "geo_blocked" && isLoosening(editing.futuresStatus, futuresStatus)) ||
      ((editing.equitiesOptionsStatus ?? "disclaimer_required") === "geo_blocked" &&
        isLoosening(editing.equitiesOptionsStatus ?? "disclaimer_required", equitiesOptionsStatus)) ||
      (editing.cryptoStatus === "geo_blocked" && isLoosening(editing.cryptoStatus, cryptoStatus));

    if (looseningLock || looseningAnyGeoBlock || (isOfac && looseningAnyGeoBlock)) {
      const reasons: string[] = [];
      if (looseningLock) reasons.push("Disabling non-overridable checkout hard lock");
      if (looseningAnyGeoBlock) reasons.push("Loosening a geo-blocked product restriction");
      if (isOfac) reasons.push("OFAC/sanctions-governed jurisdiction");
      setOverrideConfirm({
        jurisdiction: editing,
        patch,
        reasonSummary: reasons.join(" · "),
      });
      return;
    }

    updateJurisdictionPolicy(editing.id, patch, user.name);
    toast({
      title: "Jurisdiction policy versioned",
      description: `Updated ${editing.regionName} geo-fence rules and incremented legal acceptance version.`,
    });
    setEditing(null);
  };

  const handleAddJurisdiction = () => {
    if (!canManage) return;
    if (!newCode.trim() || !newName.trim() || !newRegulator.trim()) {
      toast({
        title: "Missing required fields",
        description: "Provide an ISO region code, jurisdiction name, and regulator.",
        variant: "destructive",
      });
      return;
    }
    const created = addJurisdictionPolicy(
      {
        regionCode: newCode.trim().toUpperCase(),
        regionName: newName.trim(),
        regulator: newRegulator.trim(),
        cfdStatus: newCfd,
        futuresStatus: newFutures,
        equitiesOptionsStatus: newEqOpt,
        cryptoStatus: newCrypto,
        nonOverridableCheckoutBlock: newHardLock,
        legalVersion: "v1.0",
        mandatoryDisclaimer:
          newDisclaimer.trim() ||
          `Standard regulatory risk disclosure for ${newName.trim()} (${newRegulator.trim()}).`,
      },
      user.name,
    );
    toast({
      title: `Added ${created.regionName} (${created.regionCode})`,
      description: "New jurisdiction policy is live in the geo-fence matrix.",
    });
    setNewCode("");
    setNewName("");
    setNewRegulator("");
    setNewDisclaimer("");
    setNewHardLock(false);
    setAddDialogOpen(false);
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredJurisdictions,
      [
        { key: "code", header: "Region Code", value: (j) => j.regionCode },
        { key: "name", header: "Region Name", value: (j) => j.regionName },
        { key: "regulator", header: "Regulator", value: (j) => j.regulator },
        { key: "cfd", header: "CFD / FX", value: (j) => j.cfdStatus },
        { key: "futures", header: "CME Futures", value: (j) => j.futuresStatus },
        {
          key: "equitiesOptions",
          header: "Equities & Options",
          value: (j) => j.equitiesOptionsStatus ?? "disclaimer_required",
        },
        { key: "crypto", header: "Crypto", value: (j) => j.cryptoStatus },
        {
          key: "hardLock",
          header: "Non-Overridable Lock",
          value: (j) => (j.nonOverridableCheckoutBlock ? "ON" : "OFF"),
        },
        { key: "version", header: "Legal Version", value: (j) => j.legalVersion },
        { key: "updatedBy", header: "Updated By", value: (j) => j.updatedBy },
        { key: "updatedAt", header: "Last Updated", value: (j) => j.lastUpdatedAt },
        { key: "disclaimer", header: "Mandatory Disclaimer", value: (j) => j.mandatoryDisclaimer },
      ],
      `jurisdiction-matrix-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-600/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400"
                />
                {stats.hardLocked} hard-locked jurisdiction{stats.hardLocked === 1 ? "" : "s"}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Global Regulatory &amp; Jurisdiction Matrix
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Platform-wide legality matrix across CFD, Futures, Equities &amp; Options, and Crypto per jurisdiction with non-overridable checkout enforcement.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            {canManage ? (
              <Button
                size="sm"
                onClick={() => setAddDialogOpen(true)}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Jurisdiction
              </Button>
            ) : null}
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Jurisdiction compliance metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Governed Jurisdictions
              </span>
              <Globe2 className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {jurisdictions.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Active legal rule sets</p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Non-Overridable Locks
              </span>
              <Lock className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {stats.hardLocked}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Tenants cannot bypass at checkout
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                CFD Geo-Blocked Regions
              </span>
              <Scale className="h-4 w-4 shrink-0 text-rose-700 dark:text-rose-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {stats.cfdBlocked}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">IP + BIN + KYC enforcement</p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Crypto Geo-Blocked
              </span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {stats.cryptoBlocked}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              FCA / FEMA / OFAC compliant
            </p>
          </div>
        </section>

        {/* ══ ZONE 3: Checkout Geo-Fence Simulator ══ */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldAlert className="h-4 w-4 text-primary" />
              Checkout Geo-Fence Simulator
            </CardTitle>
            <CardDescription>
              Preview what Trader Portal checkout enforces for any country and product class combination.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 md:flex-row md:items-end">
            <div className="space-y-1 md:w-64">
              <Label className="text-xs">Country / Jurisdiction</Label>
              <Select
                value={simResult?.target.regionCode ?? ""}
                onValueChange={setSimRegionCode}
              >
                <SelectTrigger className="h-9 text-xs" aria-label="Simulate country">
                  <SelectValue placeholder="Select jurisdiction" />
                </SelectTrigger>
                <SelectContent>
                  {jurisdictions.map((j) => (
                    <SelectItem key={j.id} value={j.regionCode}>
                      {j.regionCode} — {j.regionName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1 md:w-52">
              <Label className="text-xs">Product Class</Label>
              <Select
                value={simProduct}
                onValueChange={(v) => setSimProduct(v as ProductClassKey)}
              >
                <SelectTrigger className="h-9 text-xs" aria-label="Simulate product class">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cfd">CFD / FX</SelectItem>
                  <SelectItem value="futures">CME Futures</SelectItem>
                  <SelectItem value="equitiesOptions">Equities &amp; Options</SelectItem>
                  <SelectItem value="crypto">Crypto Derivatives</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {simResult ? (
              <div
                className={cn(
                  "flex min-w-0 flex-1 items-start gap-2.5 rounded-lg border p-3 text-xs",
                  simResult.status === "geo_blocked"
                    ? "border-rose-600/35 bg-rose-500/10 text-rose-800 dark:text-rose-300"
                    : simResult.status === "disclaimer_required"
                      ? "border-amber-600/35 bg-amber-500/10 text-amber-900 dark:text-amber-300"
                      : "border-emerald-600/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
                )}
              >
                {simResult.status === "allowed" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 font-semibold">
                    <span>
                      {simResult.status === "geo_blocked"
                        ? "CHECKOUT BLOCKED"
                        : simResult.status === "disclaimer_required"
                          ? "DISCLAIMER ACCEPTANCE REQUIRED"
                          : "CHECKOUT ALLOWED"}
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      {simResult.target.nonOverridableCheckoutBlock
                        ? "Hard-Locked (Non-Overridable)"
                        : "Tenant-Overridable"}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[11px] opacity-90">
                    {simResult.target.regulator} · {simResult.target.legalVersion} —{" "}
                    {simResult.target.mandatoryDisclaimer}
                  </p>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* ══ ZONE 4: Jurisdiction Matrix Table ══ */}
        <Card>
          <CardHeader className="gap-3">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">
                  Product-Class Legality &amp; Checkout Geo-Fence Policy Grid
                </CardTitle>
                <CardDescription>
                  Loosening a non-overridable lock or geo-blocked restriction requires 2FA verification and a recorded compliance reason.
                </CardDescription>
              </div>
              <Badge variant="outline" className="w-fit font-mono text-[10.5px] tabular-nums">
                {filteredJurisdictions.length} of {jurisdictions.length} regions
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search country, code, or regulator…"
                  className="h-8 ps-8 text-xs"
                />
              </div>
              <Select value={lockFilter} onValueChange={setLockFilter}>
                <SelectTrigger className="h-8 w-44 text-xs" aria-label="Filter by enforcement">
                  <SelectValue placeholder="All Policies" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Policies</SelectItem>
                  <SelectItem value="locked">Hard-Locked Only</SelectItem>
                  <SelectItem value="overridable">Overridable Only</SelectItem>
                  <SelectItem value="cfd_blocked">CFD Geo-Blocked</SelectItem>
                  <SelectItem value="crypto_blocked">Crypto Geo-Blocked</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent className="min-w-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="px-2.5">Jurisdiction &amp; Regulator</TableHead>
                  <TableHead className="px-2">CFD / FX</TableHead>
                  <TableHead className="px-2">Futures</TableHead>
                  <TableHead className="px-2">Eq / Opt</TableHead>
                  <TableHead className="px-2">Crypto</TableHead>
                  <TableHead className="px-2">Lock</TableHead>
                  <TableHead className="px-2">Version</TableHead>
                  <TableHead className="px-2.5 text-end">Policy</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredJurisdictions.map((j) => (
                  <TableRow key={j.id}>
                    <TableCell className="max-w-[230px] whitespace-normal px-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-semibold">{j.regionCode}</span>
                        <span className="font-medium text-foreground">{j.regionName}</span>
                      </div>
                      <p
                        className="mt-0.5 line-clamp-2 max-w-[220px] whitespace-normal text-xs text-muted-foreground"
                        title={`${j.regulator} · ${j.mandatoryDisclaimer}`}
                      >
                        {j.regulator} · {j.mandatoryDisclaimer}
                      </p>
                    </TableCell>
                    <TableCell className="px-2">
                      <StatusBadge tone={statusTone(j.cfdStatus)}>
                        {j.cfdStatus === "disclaimer_required" ? "disclaimer" : j.cfdStatus.replace(/_/g, " ")}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="px-2">
                      <StatusBadge tone={statusTone(j.futuresStatus)}>
                        {j.futuresStatus === "disclaimer_required" ? "disclaimer" : j.futuresStatus.replace(/_/g, " ")}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="px-2">
                      <StatusBadge
                        tone={statusTone(j.equitiesOptionsStatus ?? "disclaimer_required")}
                      >
                        {(j.equitiesOptionsStatus ?? "disclaimer_required") === "disclaimer_required"
                          ? "disclaimer"
                          : (j.equitiesOptionsStatus ?? "disclaimer_required").replace(/_/g, " ")}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="px-2">
                      <StatusBadge tone={statusTone(j.cryptoStatus)}>
                        {j.cryptoStatus === "disclaimer_required" ? "disclaimer" : j.cryptoStatus.replace(/_/g, " ")}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="px-2">
                      <Switch
                        checked={j.nonOverridableCheckoutBlock}
                        disabled={!canManage}
                        aria-label={`Toggle non-overridable checkout lock for ${j.regionName}`}
                        onCheckedChange={(checked) => {
                          if (!checked) {
                            setOverrideConfirm({
                              jurisdiction: j,
                              patch: { nonOverridableCheckoutBlock: false },
                              reasonSummary: "Disabling non-overridable checkout hard lock",
                            });
                            return;
                          }
                          updateJurisdictionPolicy(
                            j.id,
                            { nonOverridableCheckoutBlock: true },
                            user.name,
                          );
                          toast({
                            title: "Hard checkout lock enabled",
                            description: `${j.regionName} enforcement tightened and logged.`,
                          });
                        }}
                      />
                    </TableCell>
                    <TableCell className="px-2 font-mono text-xs">
                      <div>{j.legalVersion}</div>
                      <div className="text-[10.5px] text-muted-foreground">
                        {j.lastUpdatedAt}
                      </div>
                      <div className="font-sans text-[10.5px] text-muted-foreground">
                        by {j.updatedBy}
                      </div>
                    </TableCell>
                    <TableCell className="px-2.5 text-end">
                      {canManage ? (
                        <Button variant="outline" size="sm" onClick={() => openEditor(j)}>
                          <SlidersHorizontal className="me-1.5 h-3.5 w-3.5" />
                          Edit
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">Read-only</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </PageContent>

      {/* Edit Jurisdiction Dialog */}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Jurisdiction Policy — {editing?.regionName}</DialogTitle>
            <DialogDescription>
              Updates increment the versioned legal acceptance log required at Trader Portal checkout.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>CFD / FX</Label>
                <Select value={cfdStatus} onValueChange={(v) => setCfdStatus(v as ProductStatus)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="allowed">Allowed</SelectItem>
                    <SelectItem value="disclaimer_required">Disclaimer Req.</SelectItem>
                    <SelectItem value="geo_blocked">Geo-Blocked</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Futures</Label>
                <Select
                  value={futuresStatus}
                  onValueChange={(v) => setFuturesStatus(v as ProductStatus)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="allowed">Allowed</SelectItem>
                    <SelectItem value="disclaimer_required">Disclaimer Req.</SelectItem>
                    <SelectItem value="geo_blocked">Geo-Blocked</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Equities &amp; Options</Label>
                <Select
                  value={equitiesOptionsStatus}
                  onValueChange={(v) => setEquitiesOptionsStatus(v as ProductStatus)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="allowed">Allowed</SelectItem>
                    <SelectItem value="disclaimer_required">Disclaimer Req.</SelectItem>
                    <SelectItem value="geo_blocked">Geo-Blocked</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Crypto</Label>
                <Select
                  value={cryptoStatus}
                  onValueChange={(v) => setCryptoStatus(v as ProductStatus)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="allowed">Allowed</SelectItem>
                    <SelectItem value="disclaimer_required">Disclaimer Req.</SelectItem>
                    <SelectItem value="geo_blocked">Geo-Blocked</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <p className="text-sm font-medium">Non-Overridable Checkout Geo-Fence</p>
                <p className="text-xs text-muted-foreground">
                  Prevent tenants from loosening this region&apos;s block
                </p>
              </div>
              <Switch
                checked={nonOverridable}
                onCheckedChange={setNonOverridable}
                aria-label="Toggle non-overridable checkout geo-fence"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="jur-disc">Mandatory Checkout Legal Disclaimer</Label>
              <Textarea
                id="jur-disc"
                rows={3}
                value={disclaimer}
                onChange={(e) => setDisclaimer(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button onClick={handleSave}>Publish Policy Version</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Jurisdiction Dialog */}
      <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Jurisdiction Policy</DialogTitle>
            <DialogDescription>
              Create a new regulatory geo-fence rule enforced at Trader Portal checkout.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="new-jur-code">Region Code</Label>
                <Input
                  id="new-jur-code"
                  placeholder="e.g. SG"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  className="font-mono uppercase"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="new-jur-name">Jurisdiction Name</Label>
                <Input
                  id="new-jur-name"
                  placeholder="e.g. Singapore"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-jur-reg">Regulator</Label>
              <Input
                id="new-jur-reg"
                placeholder="e.g. MAS (Monetary Authority of Singapore)"
                value={newRegulator}
                onChange={(e) => setNewRegulator(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>CFD / FX</Label>
                <Select value={newCfd} onValueChange={(v) => setNewCfd(v as ProductStatus)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="allowed">Allowed</SelectItem>
                    <SelectItem value="disclaimer_required">Disclaimer Req.</SelectItem>
                    <SelectItem value="geo_blocked">Geo-Blocked</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Futures</Label>
                <Select
                  value={newFutures}
                  onValueChange={(v) => setNewFutures(v as ProductStatus)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="allowed">Allowed</SelectItem>
                    <SelectItem value="disclaimer_required">Disclaimer Req.</SelectItem>
                    <SelectItem value="geo_blocked">Geo-Blocked</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Equities &amp; Options</Label>
                <Select value={newEqOpt} onValueChange={(v) => setNewEqOpt(v as ProductStatus)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="allowed">Allowed</SelectItem>
                    <SelectItem value="disclaimer_required">Disclaimer Req.</SelectItem>
                    <SelectItem value="geo_blocked">Geo-Blocked</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Crypto</Label>
                <Select
                  value={newCrypto}
                  onValueChange={(v) => setNewCrypto(v as ProductStatus)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="allowed">Allowed</SelectItem>
                    <SelectItem value="disclaimer_required">Disclaimer Req.</SelectItem>
                    <SelectItem value="geo_blocked">Geo-Blocked</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <p className="text-sm font-medium">Non-Overridable Checkout Lock</p>
                <p className="text-xs text-muted-foreground">
                  Prevent prop firms from overriding this restriction
                </p>
              </div>
              <Switch
                checked={newHardLock}
                onCheckedChange={setNewHardLock}
                aria-label="Enable non-overridable lock for new jurisdiction"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-jur-disc">Mandatory Disclaimer</Label>
              <Textarea
                id="new-jur-disc"
                rows={2}
                value={newDisclaimer}
                onChange={(e) => setNewDisclaimer(e.target.value)}
                placeholder="Displayed and logged at checkout acceptance…"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAddJurisdiction}>Add Jurisdiction</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* SensitiveActionDialog for loosening hard lock / OFAC / geo_blocked */}
      <SensitiveActionDialog
        open={overrideConfirm !== null}
        onOpenChange={(open) => !open && setOverrideConfirm(null)}
        actionKey="jurisdiction.policy_override"
        title={`Loosen Geo-Fence — ${overrideConfirm?.jurisdiction.regionName ?? ""}`}
        consequence="Weakening a non-overridable checkout block or geo-blocked product rule exposes the platform and its tenants to regulatory enforcement risk."
        blastRadius={[
          `Region: ${overrideConfirm?.jurisdiction.regionCode ?? ""} (${overrideConfirm?.jurisdiction.regulator ?? ""})`,
          `Change: ${overrideConfirm?.reasonSummary ?? ""}`,
          "Policy version incremented and emitted to cross-app audit bus",
        ]}
        confirmPhrase={overrideConfirm?.jurisdiction.regionCode}
        requireReason
        onExecute={(reason) => {
          if (!overrideConfirm) return;
          updateJurisdictionPolicy(
            overrideConfirm.jurisdiction.id,
            overrideConfirm.patch,
            user.name,
          );
          toast({
            title: "Geo-fence override published",
            description: `${overrideConfirm.jurisdiction.regionName} policy updated with audit reason: ${reason}`,
          });
          setOverrideConfirm(null);
          setEditing(null);
        }}
      />
    </Page>
  );
}
