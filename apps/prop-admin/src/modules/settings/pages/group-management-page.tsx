"use client";

/**
 * Settings — Group Management Page
 *
 * Organize platform users into groups. A simple list of groups (with
 * checkboxes for bulk selection) sits on the left; clicking a group reveals
 * a detail panel on the right showing its members.
 *
 * Terra palette — emerald/amber/rose accents, no blue/indigo.
 */

import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantTraders, users as authUsers, type Trader } from "@/lib/platform/mock-data";
import type { AuthUser } from "@/lib/platform/types";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { StatusBadge, traderStatusTone } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Textarea,
  triggerTextFileDownload,
} from "@pfaas/ui";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  Users,
  UsersRound,
  Plus,
  Search,
  Filter,
  Crown,
  Shield,
  User,
  Download,
  Trash2,
} from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface Group {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  memberIds: string[];
  color: string;
}

const GROUP_COLORS = ["#4a7c59", "#059669", "#d97706", "#0f766e", "#e11d48"];

function buildGroups(allUsers: (AuthUser | Trader)[]): Group[] {
  const admins = allUsers.filter((u) => "application" in u && (u as AuthUser).application === "prop-admin");
  const traders = allUsers.filter((u) => !("application" in u));

  return [
    {
      id: "grp-admins",
      name: "Firm Super Admins",
      description: "Core leadership with full prop firm configuration access.",
      createdAt: "2025-01-12T10:00:00Z",
      memberIds: admins.map((u) => u.id),
      color: "#4a7c59",
    },
    {
      id: "grp-propadmins",
      name: "Operations & Desk Staff",
      description: "Tenant staff responsible for payout, risk, and trader cohort operations.",
      createdAt: "2025-02-03T11:30:00Z",
      memberIds: admins.map((u) => u.id),
      color: "#059669",
    },
    {
      id: "grp-vip-traders",
      name: "VIP Funded Traders",
      description: "Top-performing funded traders with elevated payout limits.",
      createdAt: "2025-03-15T09:15:00Z",
      memberIds: traders.slice(0, Math.min(5, traders.length)).map((u) => u.id),
      color: "#d97706",
    },
    {
      id: "grp-new-traders",
      name: "Evaluation Cohort",
      description: "Recently onboarded traders currently in Phase 1 / Phase 2.",
      createdAt: "2025-04-22T14:45:00Z",
      memberIds: traders.slice(5, Math.min(15, traders.length)).map((u) => u.id),
      color: "#0f766e",
    },
    {
      id: "grp-risk-watch",
      name: "Risk Watch",
      description: "Traders under active risk monitoring.",
      createdAt: "2025-05-08T16:20:00Z",
      memberIds: traders
        .filter((t) => (t as Trader).status === "breached" || (t as Trader).status === "suspended")
        .slice(0, 6)
        .map((u) => u.id),
      color: "#e11d48",
    },
  ];
}

interface MemberRow {
  id: string;
  name: string;
  email: string;
  initials: string;
  status: string;
  isAdmin: boolean;
}

const GROUPS_SLOT = "group-management";
const groupsStoreSchema = z.object({
  customGroups: z.array(z.any()),
  memberOverrides: z.record(z.string(), z.array(z.string())),
  removedGroupIds: z.array(z.string()),
}) as unknown as z.ZodType<{
  customGroups: Group[];
  memberOverrides: Record<string, string[]>;
  removedGroupIds: string[];
}>;

export function GroupManagementPage() {
  const { runtime } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";

  const tenantTraders = useMemo(() => getTenantTraders(tid), [tid]);
  const scopedAuthUsers = useMemo(
    () => (tid === "platform" ? authUsers : authUsers.filter((u) => u.tenantId === tid)),
    [tid],
  );
  const allUsers = useMemo<(AuthUser | Trader)[]>(() => [...scopedAuthUsers, ...tenantTraders], [scopedAuthUsers, tenantTraders]);

  const seedGroups = useMemo(() => buildGroups(allUsers), [allUsers]);
  const persisted = useMemo(
    () =>
      loadDemoState(GROUPS_SLOT, groupsStoreSchema, {
        customGroups: [],
        memberOverrides: {},
        removedGroupIds: [],
      }),
    [],
  );
  const [customGroups, setCustomGroups] = useState<Group[]>(() => persisted.customGroups);
  const [memberOverrides, setMemberOverrides] = useState<Record<string, string[]>>(
    () => persisted.memberOverrides,
  );
  const [removedGroupIds, setRemovedGroupIds] = useState<Set<string>>(
    () => new Set(persisted.removedGroupIds),
  );

  useEffect(() => {
    saveDemoState(GROUPS_SLOT, {
      customGroups,
      memberOverrides,
      removedGroupIds: Array.from(removedGroupIds),
    });
  }, [customGroups, memberOverrides, removedGroupIds]);

  const groups = useMemo(() => {
    const merged = [...customGroups, ...seedGroups].filter((g) => !removedGroupIds.has(g.id));
    return merged.map((g) =>
      memberOverrides[g.id] ? { ...g, memberIds: memberOverrides[g.id] } : g,
    );
  }, [customGroups, seedGroups, memberOverrides, removedGroupIds]);

  const [search, setSearch] = useState("");
  const [selectedGroupId, setSelectedGroupId] = useState<string>("grp-admins");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Create Group dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newColor, setNewColor] = useState(GROUP_COLORS[0]);

  // Add Member dialog state
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const [pendingMemberIds, setPendingMemberIds] = useState<Set<string>>(new Set());

  // Bulk Action dialog state
  const [bulkOpen, setBulkOpen] = useState(false);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q),
    );
  }, [groups, search]);

  const userMap = useMemo(() => {
    const m = new Map<string, AuthUser | Trader>();
    for (const u of allUsers) m.set(u.id, u);
    return m;
  }, [allUsers]);

  const selectedGroup = groups.find((g) => g.id === selectedGroupId) ?? groups[0];
  const members: MemberRow[] = useMemo(() => {
    if (!selectedGroup) return [];
    const out: MemberRow[] = [];
    for (const id of selectedGroup.memberIds) {
      const u = userMap.get(id);
      if (!u) continue;
      const isAdmin = "application" in u && (u as AuthUser).application === "prop-admin";
      const status =
        "status" in u && typeof (u as Trader).status === "string"
          ? (u as Trader).status
          : "active";
      const initials =
        "initials" in u
          ? (u as AuthUser).initials
          : u.name
              .split(/\s+/)
              .map((s) => s[0])
              .slice(0, 2)
              .join("")
              .toUpperCase();
      out.push({ id: u.id, name: u.name, email: u.email, initials, status, isAdmin });
    }
    return out;
  }, [selectedGroup, userMap]);

  const availableCandidates = useMemo(() => {
    if (!selectedGroup) return [];
    const existing = new Set(selectedGroup.memberIds);
    const q = memberSearch.trim().toLowerCase();
    return allUsers
      .filter((u) => !existing.has(u.id))
      .filter((u) => !q || `${u.name} ${u.email}`.toLowerCase().includes(q))
      .slice(0, 30);
  }, [allUsers, selectedGroup, memberSearch]);

  const totalGroups = groups.length;
  const totalMembers = Array.from(new Set(groups.flatMap((g) => g.memberIds))).length;
  const largestGroup = groups.reduce((a, b) => (a.memberIds.length > b.memberIds.length ? a : b), groups[0]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCreateGroup = () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      toast({ title: "Group name required", description: "Enter a descriptive group name.", variant: "destructive" });
      return;
    }
    const created: Group = {
      id: `grp-${Date.now().toString(36)}`,
      name: trimmed,
      description: newDesc.trim() || "Custom operational cohort",
      createdAt: new Date().toISOString(),
      memberIds: [],
      color: newColor,
    };
    setCustomGroups((prev) => [created, ...prev]);
    setSelectedGroupId(created.id);
    setNewName("");
    setNewDesc("");
    setCreateOpen(false);
    toast({ title: "Group created", description: `"${created.name}" is ready for member assignment.` });
  };

  const openAddMember = () => {
    setMemberSearch("");
    setPendingMemberIds(new Set());
    setAddMemberOpen(true);
  };

  const handleConfirmAddMembers = () => {
    if (!selectedGroup || pendingMemberIds.size === 0) return;
    const nextIds = Array.from(new Set([...selectedGroup.memberIds, ...Array.from(pendingMemberIds)]));
    setMemberOverrides((prev) => ({ ...prev, [selectedGroup.id]: nextIds }));
    toast({
      title: "Members added",
      description: `Added ${pendingMemberIds.size} member(s) to ${selectedGroup.name}.`,
    });
    setAddMemberOpen(false);
  };

  const handleRemoveMember = (memberId: string) => {
    if (!selectedGroup) return;
    const nextIds = selectedGroup.memberIds.filter((id) => id !== memberId);
    setMemberOverrides((prev) => ({ ...prev, [selectedGroup.id]: nextIds }));
    toast({ title: "Member removed", description: `Removed member from ${selectedGroup.name}.` });
  };

  const handleExportMembers = () => {
    if (!selectedGroup) return;
    const rows = [
      "id,name,email,type,status",
      ...members.map((m) => `${m.id},"${m.name.replace(/"/g, '""')}",${m.email},${m.isAdmin ? "staff" : "trader"},${m.status}`),
    ].join("\n");
    const slug = selectedGroup.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    triggerTextFileDownload(`group-${slug}-members.csv`, rows, "text/csv;charset=utf-8");
    toast({ title: "Members exported", description: `Downloaded ${members.length} member(s) from ${selectedGroup.name}.` });
  };

  const handleBulkExport = () => {
    const picked = groups.filter((g) => selectedIds.has(g.id));
    const csv = [
      "group_id,group_name,description,member_count,created_at",
      ...picked.map((g) => `${g.id},"${g.name.replace(/"/g, '""')}","${g.description.replace(/"/g, '""')}",${g.memberIds.length},${g.createdAt}`),
    ].join("\n");
    triggerTextFileDownload(`groups-export-${tid}.csv`, csv, "text/csv;charset=utf-8");
    toast({ title: "Groups exported", description: `Exported ${picked.length} selected group(s) to CSV.` });
    setBulkOpen(false);
  };

  const handleBulkArchive = () => {
    const count = selectedIds.size;
    setRemovedGroupIds((prev) => new Set([...Array.from(prev), ...Array.from(selectedIds)]));
    setSelectedIds(new Set());
    setBulkOpen(false);
    toast({ title: "Groups archived", description: `Archived ${count} selected group(s).` });
  };

  return (
    <Page>
      <PageHeader
        title="Group Management"
        description="Organize users into groups for bulk actions, reporting, and risk monitoring."
        icon={UsersRound}
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="mr-1 h-4 w-4" /> Add Group
          </Button>
        }
      />
      <PageContent>
        {/* KPI row */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <MetricCard label="Total Groups" value={totalGroups} icon={UsersRound} tone="default" />
          <MetricCard label="Total Members" value={totalMembers} icon={Users} tone="default" />
          <MetricCard label="Largest Group" value={largestGroup?.name ?? "—"} icon={Crown} tone="positive" />
        </div>

        <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
          {/* Group list */}
          <div className="rounded-lg border bg-card p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-sm font-medium">
                Groups{" "}
                <span className="ml-1 text-xs text-muted-foreground">
                  ({filteredGroups.length})
                </span>
              </p>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Filter className="h-3.5 w-3.5" />
                {selectedIds.size > 0 ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 px-2 text-xs"
                    onClick={() => setBulkOpen(true)}
                  >
                    Bulk actions ({selectedIds.size})
                  </Button>
                ) : null}
              </div>
            </div>
            <div className="relative mb-3 w-full">
              <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search groups…"
                className="h-8 pl-8 text-xs"
                aria-label="Search groups"
              />
            </div>
            <div className="flex flex-col gap-2">
              {filteredGroups.length === 0 ? (
                <div className="flex flex-col items-center gap-2 p-6 text-muted-foreground">
                  <Search className="h-5 w-5" />
                  <p className="text-sm">No groups match your search.</p>
                </div>
              ) : (
                filteredGroups.map((g) => {
                  const isSelected = g.id === selectedGroup?.id;
                  const isCheckbox = selectedIds.has(g.id);
                  return (
                    <div
                      key={g.id}
                      role="button"
                      tabIndex={0}
                      aria-pressed={isSelected}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedGroupId(g.id);
                        }
                      }}
                      className={cn(
                        "flex items-start gap-2 rounded-md border p-3 transition-colors cursor-pointer",
                        isSelected
                          ? "border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30"
                          : "hover:bg-muted/40",
                      )}
                      onClick={() => setSelectedGroupId(g.id)}
                    >
                      <Checkbox
                        checked={isCheckbox}
                        onCheckedChange={() => toggleSelect(g.id)}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Select group ${g.name}`}
                        className="mt-0.5"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-sm"
                            style={{ background: g.color }}
                          />
                          <span className="font-medium text-foreground">{g.name}</span>
                          <Badge variant="secondary" className="ml-auto h-5 px-1.5 text-[10px]">
                            {g.memberIds.length} members
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">{g.description}</p>
                        <p className="mt-1 text-[10px] text-muted-foreground">
                          Created {new Date(g.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Group detail panel */}
          <div className="rounded-lg border bg-card p-4">
            {selectedGroup ? (
              <div className="flex flex-col gap-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-foreground">{selectedGroup.name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {selectedGroup.description}
                    </p>
                  </div>
                  <Badge variant="outline" className="gap-1">
                    <Users className="h-3 w-3" />
                    {members.length} members
                  </Badge>
                </div>
                <Separator />
                <div className="rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        <TableHead className="h-9 px-3 text-xs uppercase tracking-wide">Member</TableHead>
                        <TableHead className="h-9 px-3 text-xs uppercase tracking-wide">Email</TableHead>
                        <TableHead className="h-9 px-3 text-xs uppercase tracking-wide">Type</TableHead>
                        <TableHead className="h-9 px-3 text-xs uppercase tracking-wide">Status</TableHead>
                        <TableHead className="h-9 px-3 text-xs uppercase tracking-wide text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {members.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={5} className="p-3 text-center text-xs text-muted-foreground">
                            This group has no members yet.
                          </TableCell>
                        </TableRow>
                      ) : (
                        members.map((m) => (
                          <TableRow key={m.id}>
                            <TableCell className="px-3 py-2.5">
                              <div className="flex items-center gap-2">
                                <Avatar className="h-6 w-6">
                                  <AvatarFallback className={cn("text-[10px]", m.isAdmin ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400" : "bg-muted")}>
                                    {m.initials}
                                  </AvatarFallback>
                                </Avatar>
                                <span className="font-medium">{m.name}</span>
                              </div>
                            </TableCell>
                            <TableCell className="px-3 py-2.5 text-xs">{m.email}</TableCell>
                            <TableCell className="px-3 py-2.5">
                              {m.isAdmin ? (
                                <Badge variant="outline" className="gap-1 text-[10px]">
                                  <Shield className="h-3 w-3" /> staff
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="gap-1 text-[10px]">
                                  <User className="h-3 w-3" /> trader
                                </Badge>
                              )}
                            </TableCell>
                            <TableCell className="px-3 py-2.5">
                              <StatusBadge tone={traderStatusTone(m.status)}>
                                {m.status}
                              </StatusBadge>
                            </TableCell>
                            <TableCell className="px-3 py-2.5 text-right">
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-muted-foreground hover:text-destructive"
                                onClick={() => handleRemoveMember(m.id)}
                                aria-label={`Remove ${m.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button size="sm" variant="outline" onClick={handleExportMembers}>
                    <Download className="mr-1 h-3.5 w-3.5" /> Export Members
                  </Button>
                  <Button size="sm" onClick={openAddMember}>
                    <Plus className="mr-1 h-3.5 w-3.5" /> Add Member
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-2 p-8 text-muted-foreground">
                <UsersRound className="h-6 w-6" />
                <p className="text-sm">Select a group to view its members.</p>
              </div>
            )}
          </div>
        </div>

        {/* Create Group Dialog */}
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Create User Group</DialogTitle>
              <DialogDescription>
                Group staff or trader cohorts for targeted announcements, permissions, and risk rules.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="grp-name" className="text-xs">Group name</Label>
                <Input
                  id="grp-name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. MENA Funded Desk"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="grp-desc" className="text-xs">Description</Label>
                <Textarea
                  id="grp-desc"
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Purpose and inclusion criteria for this group…"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Accent badge color</Label>
                <div className="flex items-center gap-2">
                  {GROUP_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setNewColor(hex)}
                      aria-label={`Select color ${hex}`}
                      className={cn(
                        "h-6 w-6 rounded-md border-2 transition-transform",
                        newColor === hex ? "border-foreground scale-110" : "border-transparent",
                      )}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button onClick={handleCreateGroup} disabled={!newName.trim()}>Create Group</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Add Member Dialog */}
        <Dialog open={addMemberOpen} onOpenChange={setAddMemberOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Add Members to {selectedGroup?.name}</DialogTitle>
              <DialogDescription>
                Select staff or traders from your firm directory to add to this group.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search directory by name or email…"
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                {availableCandidates.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">No additional matching users available.</p>
                ) : (
                  availableCandidates.map((u) => {
                    const checked = pendingMemberIds.has(u.id);
                    return (
                      <label
                        key={u.id}
                        className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs cursor-pointer hover:bg-muted/40"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() =>
                              setPendingMemberIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(u.id)) next.delete(u.id);
                                else next.add(u.id);
                                return next;
                              })
                            }
                          />
                          <div className="min-w-0">
                            <p className="font-medium truncate">{u.name}</p>
                            <p className="text-[11px] text-muted-foreground truncate">{u.email}</p>
                          </div>
                        </div>
                        <Badge variant="outline" className="text-[10px]">
                          {"application" in u ? "staff" : "trader"}
                        </Badge>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setAddMemberOpen(false)}>Cancel</Button>
              <Button onClick={handleConfirmAddMembers} disabled={pendingMemberIds.size === 0}>
                Add {pendingMemberIds.size} Member{pendingMemberIds.size === 1 ? "" : "s"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Bulk Actions Dialog */}
        <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Bulk Group Actions ({selectedIds.size} selected)</DialogTitle>
              <DialogDescription>
                Export the selected group roster summary or archive groups no longer in use.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2 text-xs">
              {groups
                .filter((g) => selectedIds.has(g.id))
                .map((g) => (
                  <div key={g.id} className="flex items-center justify-between rounded-md border px-3 py-2">
                    <span className="font-medium">{g.name}</span>
                    <Badge variant="secondary" className="text-[10px]">{g.memberIds.length} members</Badge>
                  </div>
                ))}
            </div>
            <DialogFooter className="flex-wrap gap-2 sm:justify-between">
              <Button size="sm" variant="outline" onClick={handleBulkExport}>
                <Download className="mr-1 h-3.5 w-3.5" /> Export Selected CSV
              </Button>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="ghost" onClick={() => setBulkOpen(false)}>Cancel</Button>
                <Button size="sm" variant="destructive" onClick={handleBulkArchive}>Archive Selected</Button>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}

