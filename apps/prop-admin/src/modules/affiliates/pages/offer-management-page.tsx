"use client";

/**
 * Offers & Promotions page (UX Constitution §25-27).
 *
 * Operational table of coupon offers with search, status filter,
 * and an inline detail panel (§27 — choose drawer-vs-page by task
 * complexity; offer inspection is a quick-review task → inline
 * panel beneath the table is the right fit, not a separate page).
 */

import { useMemo, useState, useSyncExternalStore } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { useDetailOverlay } from "@/components/platform/detail-overlay";
import { openViewInNewTab } from "@/lib/platform/view-links";
import { getOffers, type Offer } from "@/lib/platform/mock-data";
import { Page, PageHeader, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import {
  Tag,
  Plus,
  Pencil,
  Eye,
  History,
  Filter,
  Globe,
  Users,
  Calendar,
  Ticket,
  ChevronDown,
  ChevronRight,
  Trash2,
  ExternalLink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Shared Offer Persistence (inline pfaas:demo:offers-catalog)         */
/* ------------------------------------------------------------------ */

export interface PersistedOfferSegment {
  name: string;
  active: boolean;
  accountPurchased: "any" | "yes" | "no";
  competitionUser: "any" | "yes" | "no";
  hasApprovedPayout: "any" | "yes" | "no";
  fundAccountsOnly: "any" | "yes" | "no";
  hasFailedAccounts: "any" | "yes" | "no";
  accountSizeMin: string;
  accountSizeMax: string;
}

export interface PersistedOffer extends Offer {
  imageUrl?: string;
  displayOrder?: number;
  isPopup?: boolean;
  offerUrl?: string;
  targetChallenges?: string[];
  segment?: PersistedOfferSegment;
}

interface OffersCatalogPatch {
  upserted: PersistedOffer[];
  deletedIds: string[];
}

const offerListeners = new Set<() => void>();
const SERVER_OFFERS_SNAPSHOT = JSON.stringify(getOffers());

function readOffersPatch(): OffersCatalogPatch {
  if (typeof window === "undefined") return { upserted: [], deletedIds: [] };
  try {
    const raw = window.localStorage.getItem("pfaas:demo:offers-catalog");
    if (!raw) return { upserted: [], deletedIds: [] };
    const parsed = JSON.parse(raw) as Partial<OffersCatalogPatch>;
    return {
      upserted: Array.isArray(parsed.upserted) ? parsed.upserted : [],
      deletedIds: Array.isArray(parsed.deletedIds) ? parsed.deletedIds : [],
    };
  } catch {
    return { upserted: [], deletedIds: [] };
  }
}

function writeOffersPatch(next: OffersCatalogPatch): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem("pfaas:demo:offers-catalog", JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  offerListeners.forEach((cb) => cb());
  window.dispatchEvent(new Event("pfaas:offers-catalog-updated"));
}

export function loadPersistedOffers(): PersistedOffer[] {
  const { upserted, deletedIds } = readOffersPatch();
  const deleted = new Set(deletedIds);
  const upsertedMap = new Map(upserted.map((o) => [o.id, o]));
  const base = getOffers()
    .filter((o) => !deleted.has(o.id))
    .map((o) => upsertedMap.get(o.id) ?? o);
  const baseIds = new Set(base.map((o) => o.id));
  const newlyCreated = upserted.filter((o) => !baseIds.has(o.id) && !deleted.has(o.id));
  return [...newlyCreated, ...base];
}

export function upsertPersistedOffer(offer: PersistedOffer): void {
  const current = readOffersPatch();
  const filteredUpserts = current.upserted.filter((o) => o.id !== offer.id);
  writeOffersPatch({
    upserted: [offer, ...filteredUpserts],
    deletedIds: current.deletedIds.filter((id) => id !== offer.id),
  });
}

export function deletePersistedOffer(id: string): void {
  const current = readOffersPatch();
  writeOffersPatch({
    upserted: current.upserted.filter((o) => o.id !== id),
    deletedIds: current.deletedIds.includes(id)
      ? current.deletedIds
      : [...current.deletedIds, id],
  });
}

export function usePersistedOffers(): PersistedOffer[] {
  const raw = useSyncExternalStore(
    (cb) => {
      offerListeners.add(cb);
      const onUpdate = () => cb();
      const onStorage = (e: StorageEvent) => {
        if (e.key === "pfaas:demo:offers-catalog") cb();
      };
      if (typeof window !== "undefined") {
        window.addEventListener("pfaas:offers-catalog-updated", onUpdate);
        window.addEventListener("storage", onStorage);
      }
      return () => {
        offerListeners.delete(cb);
        if (typeof window !== "undefined") {
          window.removeEventListener("pfaas:offers-catalog-updated", onUpdate);
          window.removeEventListener("storage", onStorage);
        }
      };
    },
    () => JSON.stringify(loadPersistedOffers()),
    () => SERVER_OFFERS_SNAPSHOT,
  );
  return JSON.parse(raw) as PersistedOffer[];
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function offerStatusTone(status: Offer["status"]): "success" | "danger" | "info" {
  if (status === "active") return "success";
  if (status === "expired") return "danger";
  return "info";
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

/* ------------------------------------------------------------------ */
/* Inline detail panel                                                 */
/* ------------------------------------------------------------------ */

function OfferDetailPanel({
  offer,
  onEdit,
  onChangeHistory,
  onPreviewMatchingTraders,
  onRequestDelete,
}: {
  offer: Offer;
  onEdit: (o: Offer) => void;
  onChangeHistory: (o: Offer) => void;
  onPreviewMatchingTraders: (o: Offer) => void;
  onRequestDelete: (o: Offer) => void;
}) {
  return (
    <div className="border-t bg-muted/20 p-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Left column — offer basics */}
        <div className="flex flex-col gap-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Offer
            </p>
            <p className="text-sm font-semibold text-foreground">{offer.name}</p>
            <p className="mt-1 text-xs text-muted-foreground">{offer.description}</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <DetailRow icon={Ticket} label="Coupon" value={offer.couponCode} mono />
            <DetailRow icon={Tag} label="Discount" value={`${offer.discountPct}%`} />
            <DetailRow icon={Calendar} label="Start" value={formatDate(offer.startDate)} />
            <DetailRow icon={Calendar} label="End" value={formatDate(offer.endDate)} />
            <DetailRow icon={Users} label="Matching users" value={String(offer.matchingUsers)} />
            <DetailRow
              icon={Tag}
              label="Status"
              value={<StatusBadge tone={offerStatusTone(offer.status)}>{offer.status}</StatusBadge>}
            />
          </div>
        </div>

        {/* Right column — targeting */}
        <div className="flex flex-col gap-3">
          <div>
            <p className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              <Globe className="h-3 w-3" /> Target Countries
            </p>
            {offer.targetCountries.length === 0 ? (
              <p className="mt-1 text-xs text-muted-foreground">All countries (no geographic restriction)</p>
            ) : (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {offer.targetCountries.map((c) => (
                  <Badge key={c} variant="outline" className="text-[10px]">{c}</Badge>
                ))}
              </div>
            )}
          </div>

          <div>
            <p className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              <Users className="h-3 w-3" /> Target Segments
            </p>
            {offer.targetSegments.length === 0 ? (
              <p className="mt-1 text-xs text-muted-foreground">No segments specified</p>
            ) : (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {offer.targetSegments.map((s) => (
                  <Badge key={s} variant="outline" className="text-[10px]">{s}</Badge>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-md border bg-background/60 p-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{offer.matchingUsers.toLocaleString()}</span>{" "}
            user{offer.matchingUsers === 1 ? "" : "s"} currently match this offer's targeting rules.
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <Button
          size="sm"
          variant="outline"
          className="text-rose-600 hover:text-rose-700"
          onClick={() => onRequestDelete(offer)}
        >
          <Trash2 className="me-1 h-3.5 w-3.5" /> Delete Offer
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => onPreviewMatchingTraders(offer)}
          >
            <Users className="me-1 h-3.5 w-3.5" /> Preview Matching Traders
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => onChangeHistory(offer)}
          >
            <History className="me-1 h-3.5 w-3.5" /> View Change History
          </Button>
          <Button
            size="sm"
            onClick={() => onEdit(offer)}
          >
            <Pencil className="me-1 h-3.5 w-3.5" /> Edit Offer
          </Button>
        </div>
      </div>
    </div>
  );
}

function DetailRow({
  icon: Icon,
  label,
  value,
  mono,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        <Icon className="h-3 w-3" /> {label}
      </span>
      <span className={cn("text-sm text-foreground", mono && "font-mono text-xs")}>{value}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function OfferManagementPage() {
  const { navigate } = usePlatform();
  const { openPanel } = useDetailOverlay();
  const offers = usePersistedOffers();
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Offer | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCode, setNewCode] = useState("");
  const [newDiscount, setNewDiscount] = useState("15");
  const [newStatus, setNewStatus] = useState<Offer["status"]>("active");
  const [newStart, setNewStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [newEnd, setNewEnd] = useState(() => new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  const [newCountries, setNewCountries] = useState("");
  const [newDesc, setNewDesc] = useState("");

  const handleCreateOffer = () => {
    const trimmedName = newName.trim();
    const trimmedCode = newCode.trim().toUpperCase();
    const discountNum = Number(newDiscount);
    if (!trimmedName || !trimmedCode || Number.isNaN(discountNum) || discountNum <= 0 || discountNum > 100) {
      toast({
        title: "Missing or invalid fields",
        description: "Provide an offer name, coupon code, and discount percentage (1–100%).",
        variant: "destructive",
      });
      return;
    }
    const countries = newCountries
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const created: PersistedOffer = {
      id: `ofr-${Date.now()}`,
      name: trimmedName,
      description: newDesc.trim() || `${discountNum}% promotional discount for eligible challenge checkouts.`,
      couponCode: trimmedCode,
      discountPct: discountNum,
      status: newStatus,
      startDate: newStart,
      endDate: newEnd,
      targetCountries: countries,
      targetSegments: ["All Verified Traders"],
      matchingUsers: countries.length === 0 ? 1240 : 320 * countries.length,
      createdAt: new Date().toISOString().split("T")[0],
    };
    upsertPersistedOffer(created);
    setExpandedId(created.id);
    setAddOpen(false);
    setNewName("");
    setNewCode("");
    setNewDiscount("15");
    setNewStatus("active");
    setNewCountries("");
    setNewDesc("");
    toast({
      title: "Offer created",
      description: `${created.name} (${created.couponCode} · ${created.discountPct}% off) saved to offers catalog.`,
    });
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    deletePersistedOffer(deleteTarget.id);
    if (expandedId === deleteTarget.id) setExpandedId(null);
    toast({
      title: "Offer deleted",
      description: `${deleteTarget.name} (${deleteTarget.couponCode}) was removed from the offers catalog.`,
    });
    setDeleteTarget(null);
  };

  // Wire row & detail actions to real navigation targets.
  const handleEdit = (o: Offer) => navigate("offer-edit", { id: o.id });
  const handleViewChangeHistory = (o: Offer) =>
    navigate("offer-change-history", { id: o.id });
  const handlePreviewMatchingTraders = (o: Offer) =>
    navigate("offer-matching-users", { id: o.id });

  const filtered = useMemo(
    () => (statusFilter === "all" ? offers : offers.filter((o) => o.status === statusFilter)),
    [offers, statusFilter],
  );

  const columns: Column<Offer>[] = [
    {
      key: "name",
      header: "Name",
      cell: (o) => <span className="font-medium text-foreground">{o.name}</span>,
      sortValue: (o) => o.name,
    },
    {
      key: "couponCode",
      header: "Coupon",
      cell: (o) => <span className="font-mono text-xs">{o.couponCode}</span>,
      sortValue: (o) => o.couponCode,
    },
    {
      key: "discountPct",
      header: "Discount",
      cell: (o) => `${o.discountPct}%`,
      sortValue: (o) => o.discountPct,
      numeric: true,
    },
    {
      key: "status",
      header: "Status",
      cell: (o) => <StatusBadge tone={offerStatusTone(o.status)}>{o.status}</StatusBadge>,
      sortValue: (o) => o.status,
    },
    {
      key: "startDate",
      header: "Start",
      cell: (o) => <span className="text-xs">{formatDate(o.startDate)}</span>,
      sortValue: (o) => o.startDate,
    },
    {
      key: "endDate",
      header: "End",
      cell: (o) => <span className="text-xs">{formatDate(o.endDate)}</span>,
      sortValue: (o) => o.endDate,
    },
    {
      key: "countries",
      header: "Countries",
      cell: (o) =>
        o.targetCountries.length === 0 ? (
          <span className="text-xs text-muted-foreground">All</span>
        ) : (
          <Badge variant="outline" className="text-[10px]">
            <Globe className="me-1 h-3 w-3" />
            {o.targetCountries.length}
          </Badge>
        ),
      sortValue: (o) => o.targetCountries.length,
      numeric: true,
    },
    {
      key: "matchingUsers",
      header: "Matches",
      cell: (o) => (
        <button
          type="button"
          className="inline-flex items-center gap-1 tabular-nums text-xs font-medium text-emerald-700 underline-offset-2 hover:underline dark:text-emerald-400"
          title="Preview matching traders"
          onClick={(e) => {
            e.stopPropagation();
            handlePreviewMatchingTraders(o);
          }}
        >
          <Users className="h-3 w-3" />
          {o.matchingUsers.toLocaleString()}
        </button>
      ),
      sortValue: (o) => o.matchingUsers,
      numeric: true,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (o) => (
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            onClick={(e) => {
              e.stopPropagation();
              setExpandedId((id) => (id === o.id ? null : o.id));
            }}
          >
            <Eye className="me-1 h-3.5 w-3.5" /> View
          </Button>
          <Button
            size="sm"
            variant="ghost"
            title="Preview matching traders"
            aria-label={`Preview matching traders for ${o.name}`}
            onClick={(e) => {
              e.stopPropagation();
              handlePreviewMatchingTraders(o);
            }}
          >
            <Users className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={(e) => {
              e.stopPropagation();
              handleEdit(o);
            }}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Open offer ${o.id} in a new tab`}
            title="Open in new tab"
            className="h-7 w-7 p-0"
            onClick={(e) => {
              e.stopPropagation();
              openViewInNewTab("offer-edit", { id: o.id });
            }}
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Offers & Promotions"
        description="Manage discount coupons, scheduled promotions, and trader targeting rules."
        icon={Tag}
        actions={
          <Button size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="me-1 h-4 w-4" /> Add Offer
          </Button>
        }
      />
      <PageContent>
        <div className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-medium text-foreground">
            All Offers
            <Badge variant="outline" className="text-[10px]">{filtered.length}</Badge>
          </div>

          <DataTable
            columns={columns}
            data={filtered}
            rowKey={(o) => o.id}
            searchableText={(o) => `${o.name} ${o.couponCode} ${o.description} ${o.targetCountries.join(" ")}`}
            searchPlaceholder="Search by name or coupon…"
            pageSize={10}
            onRowClick={(o) => openPanel("offer-edit", { id: o.id })}
            toolbar={
              <div className="flex items-center gap-2">
                <Filter className="h-3.5 w-3.5 text-muted-foreground" />
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger size="sm" className="h-8 w-40 text-xs">
                    <SelectValue placeholder="All statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All statuses</SelectItem>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="scheduled">Scheduled</SelectItem>
                    <SelectItem value="expired">Expired</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            }
            emptyTitle="No offers"
            emptyDescription="No offers match the current filter or search."
          />

          {/* Inline expansion below the table for the selected offer */}
          {expandedId ? (
            <div className="mt-4 rounded-lg border bg-card">
              <div className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-foreground">
                <ChevronDown className="h-4 w-4" />
                Offer detail
              </div>
              {(() => {
                const o = filtered.find((x) => x.id === expandedId);
                if (!o) return null;
                return (
                  <OfferDetailPanel
                    offer={o}
                    onEdit={handleEdit}
                    onChangeHistory={handleViewChangeHistory}
                    onPreviewMatchingTraders={handlePreviewMatchingTraders}
                    onRequestDelete={setDeleteTarget}
                  />
                );
              })()}
            </div>
          ) : (
            <p className="mt-3 flex items-center gap-1 text-xs text-muted-foreground">
              <ChevronRight className="h-3 w-3" />
              Click any row to inspect full targeting and audience details.
            </p>
          )}
        </div>
      </PageContent>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Create Offer &amp; Promotion</DialogTitle>
            <DialogDescription>
              Configure a coupon code, discount percentage, validity window, and optional country targeting.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="offer-name">Offer name</Label>
                <Input
                  id="offer-name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Q2 Trader Launch"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="offer-code">Coupon code</Label>
                <Input
                  id="offer-code"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder="e.g. LAUNCH20"
                  className="font-mono uppercase"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="offer-discount">Discount (%)</Label>
                <Input
                  id="offer-discount"
                  type="number"
                  min={1}
                  max={100}
                  value={newDiscount}
                  onChange={(e) => setNewDiscount(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="offer-status">Initial status</Label>
                <Select value={newStatus} onValueChange={(v) => setNewStatus(v as Offer["status"])}>
                  <SelectTrigger id="offer-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="scheduled">Scheduled</SelectItem>
                    <SelectItem value="expired">Expired</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="offer-start">Start date</Label>
                <Input id="offer-start" type="date" value={newStart} onChange={(e) => setNewStart(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="offer-end">End date</Label>
                <Input id="offer-end" type="date" value={newEnd} onChange={(e) => setNewEnd(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="offer-countries">Target countries (comma-separated ISO codes, leave blank for all)</Label>
              <Input
                id="offer-countries"
                value={newCountries}
                onChange={(e) => setNewCountries(e.target.value)}
                placeholder="e.g. AE, GB, DE"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="offer-desc">Description</Label>
              <Textarea
                id="offer-desc"
                rows={2}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Campaign terms and eligibility notes…"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button onClick={handleCreateOffer} disabled={!newName.trim() || !newCode.trim()}>
              Create Offer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete offer {deleteTarget?.name ?? ""}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes <span className="font-medium text-foreground">{deleteTarget?.name}</span>{" "}
              (<span className="font-mono">{deleteTarget?.couponCode}</span>) from the offers catalog
              and stops new checkout redemptions. Traders who already redeemed it keep their discount.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 text-white hover:bg-rose-700"
              onClick={handleConfirmDelete}
            >
              Delete offer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
