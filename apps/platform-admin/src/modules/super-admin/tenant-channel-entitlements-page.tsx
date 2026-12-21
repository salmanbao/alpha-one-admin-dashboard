"use client";
/** N13 — Tenant Channel Entitlements (depth). Usage vs quota, anomaly flags, cost ceilings, approval workflow. */
import { useEffect, useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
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
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import { Radio, Settings2, AlertTriangle } from "lucide-react";
import { readTenants } from "@/lib/platform/tenant-store";

type Ch = "email"|"sms"|"whatsapp"|"push";
interface Ent { tenantId:string; name:string; channels:Record<Ch,boolean>; caps:Record<Ch,number>; usage:Record<Ch,number>; costCeilings:Record<Ch,number>; costUsed:Record<Ch,number>; delegated:boolean; anomaly?:string; approval?: "pending"|"approved"|"none" }

const STORAGE_KEY = "pfaas:platform-admin:channel-entitlements";

/** Lazy useState initializer — reads persisted entitlements or seeds from live roster. */
function seed(): Ent[] {
  const tenants = readTenants().filter((t) => t.id !== "platform");
  const defaults: Ent[] = tenants.slice(0, 8).map((t, i) => ({
    tenantId: t.id,
    name: t.name || t.slug || t.id,
    delegated: i % 3 === 0,
    channels: { email: true, sms: i % 2 === 0, whatsapp: i % 3 === 0, push: true },
    caps: { email: 50000 - i * 2000, sms: 5000, whatsapp: 2000, push: 100000 },
    usage: { email: 42000 - i * 1500, sms: i % 2 ? 4200 : 0, whatsapp: i % 3 ? 1800 : 0, push: 12000 },
    costCeilings: { email: 500, sms: 300, whatsapp: 250, push: 100 },
    costUsed: { email: 410, sms: i % 2 ? 260 : 0, whatsapp: i % 3 ? 190 : 0, push: 20 },
    anomaly: i === 1 ? "Usage 84% of email cap; cost near ceiling" : "",
    approval: i === 1 ? "pending" : "none",
  }));
  if (typeof window === "undefined") return defaults;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Ent[];
    if (!Array.isArray(parsed) || parsed.length === 0) return defaults;
    const byId = new Map<string, Ent>(defaults.map((r) => [r.tenantId, r]));
    for (const item of parsed) {
      if (item && typeof item.tenantId === "string") {
        byId.set(item.tenantId, item);
      }
    }
    return [...byId.values()];
  } catch {
    return defaults;
  }
}

export function TenantChannelEntitlementsPage() {
  const [rows, setRows] = useState<Ent[]>(seed);
  const [edit, setEdit] = useState<Ent | null>(null);
  const [approveTarget, setApproveTarget] = useState<Ent | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
    } catch {
      /* ignore quota */
    }
  }, [rows]);

  const confirmApprove = () => {
    if (!approveTarget) return;
    setRows((rs) =>
      rs.map((x) =>
        x.tenantId === approveTarget.tenantId ? { ...x, approval: "approved", anomaly: "" } : x,
      ),
    );
    recordAudit({
      actor: "operator",
      action: "entitlement.approve",
      target: approveTarget.tenantId,
      detail: `Approved quota/cost overage request for ${approveTarget.name}`,
      severity: "warning",
    });
    toast({ title: "Approved", description: `Channel quota & cost overage cleared for ${approveTarget.name}.` });
    setApproveTarget(null);
  };

  const cols: Column<Ent>[] = [
    {key:"name",header:"Tenant",cell:r=><span className="font-medium">{r.name}{r.anomaly&&<span className="block text-[10px] text-amber-700 flex items-center gap-1"><AlertTriangle className="h-2.5 w-2.5"/>{r.anomaly}</span>}</span>},
    {key:"ch",header:"Channels",cell:r=><div className="flex flex-wrap gap-1">{(["email","sms","whatsapp","push"] as Ch[]).map(c=><StatusBadge key={c} tone={r.channels[c]?(r.usage[c]/Math.max(1,r.caps[c])>0.85?"warning":"success"):"muted"}>{c} {r.channels[c]?Math.round(r.usage[c]/Math.max(1,r.caps[c])*100)+"%":""}</StatusBadge>)}</div>},
    {key:"caps",header:"Usage/cap (email)",cell:r=><span className="text-xs tabular-nums">{r.usage.email.toLocaleString()} / {r.caps.email.toLocaleString()}</span>},
    {key:"cost",header:"Cost used/ceiling",cell:r=><span className="text-xs">${r.costUsed.email}/${r.costCeilings.email} email</span>},
    {key:"appr",header:"Approval",cell:r=>r.approval==="pending"?<div className="flex gap-1" onClick={(e)=>e.stopPropagation()}><StatusBadge tone="warning">pending</StatusBadge><Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={()=>setApproveTarget(r)}>Approve</Button></div>:<StatusBadge tone="muted">{r.approval||"—"}</StatusBadge>},
    {key:"a",header:"",cell:r=><div onClick={(e)=>e.stopPropagation()}><Button size="sm" variant="outline" className="h-7 text-xs" onClick={()=>setEdit(JSON.parse(JSON.stringify(r)))}><Settings2 className="me-1 h-3 w-3" />Edit</Button></div>},
  ];
  function save(e:Ent){ setRows(rs=>rs.map(r=>r.tenantId===e.tenantId?e:r)); recordAudit({actor:"operator",action:"channel.entitlement",target:e.tenantId,detail:`Updated entitlements for ${e.name}.`,severity:"warning"}); toast({title:"Entitlements updated"}); setEdit(null); }
  return (
    <Page>
      <PageHeader title="Tenant Channel Entitlements" description="Enable channels, usage vs quota, cost ceilings, anomaly flags, and approval workflow. Closes the loop with billing and messaging." icon={Radio} />
      <PageContent>
        <div className="grid gap-3 sm:grid-cols-4"><MetricCard label="Tenants" value={String(rows.length)} /><MetricCard label="Anomalies" value={String(rows.filter(r=>r.anomaly).length)} tone="warning" /><MetricCard label="Pending approvals" value={String(rows.filter(r=>r.approval==="pending").length)} tone="warning" /><MetricCard label="Delegated" value={String(rows.filter(r=>r.delegated).length)} /></div>
        <DataTable columns={cols} data={rows} rowKey={r=>r.tenantId} onRowClick={(r)=>setEdit(JSON.parse(JSON.stringify(r)))} pageSize={10} searchableText={r=>r.name} />
      </PageContent>
      <Sheet open={!!edit} onOpenChange={o=>!o&&setEdit(null)}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
          {edit&&<><SheetHeader><SheetTitle>{edit.name} — entitlements</SheetTitle><SheetDescription>Edit caps/cost ceilings; usage shown for context.</SheetDescription></SheetHeader>
            <div className="mt-4 space-y-3">
              <p className="text-xs font-semibold">Channels, caps & cost ceilings</p>
              {(["email","sms","whatsapp","push"] as Ch[]).map(c=>(
                <div key={c} className="flex flex-col gap-2 rounded border p-2.5 text-sm">
                  <div className="flex items-center gap-2">
                    <Checkbox id={`ch-${c}`} checked={edit.channels[c]} onCheckedChange={v=>setEdit({...edit,channels:{...edit.channels,[c]:!!v}})} />
                    <Label htmlFor={`ch-${c}`} className="font-medium capitalize cursor-pointer">{c}</Label>
                    <span className="text-[10px] text-muted-foreground">used {edit.usage[c].toLocaleString()} (${edit.costUsed[c]})</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Label htmlFor={`cap-${c}`} className="text-xs text-muted-foreground">Daily cap</Label>
                    <Input id={`cap-${c}`} className="h-7 w-24 text-xs" type="number" value={edit.caps[c]} onChange={e=>setEdit({...edit,caps:{...edit.caps,[c]:Number(e.target.value||0)}})} />
                    <Label htmlFor={`ceil-${c}`} className="text-xs text-muted-foreground">$ ceiling</Label>
                    <Input id={`ceil-${c}`} className="h-7 w-20 text-xs" type="number" value={edit.costCeilings[c]} onChange={e=>setEdit({...edit,costCeilings:{...edit.costCeilings,[c]:Number(e.target.value||0)}})} />
                  </div>
                </div>
              ))}
              <div className="flex items-center gap-2 text-sm">
                <Checkbox id="ent-delegated" checked={edit.delegated} onCheckedChange={v=>setEdit({...edit,delegated:!!v})} />
                <Label htmlFor="ent-delegated" className="cursor-pointer font-normal">Delegate to tenant admin</Label>
              </div>
              <Button className="w-full" onClick={()=>save(edit)}>Save entitlements</Button>
            </div></>}
        </SheetContent>
      </Sheet>

      <AlertDialog open={!!approveTarget} onOpenChange={(o) => { if (!o) setApproveTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Approve channel overage for {approveTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Clears the anomaly flag ({approveTarget?.anomaly || "quota overage"}) and permits continued sends up to the configured cost ceiling (${approveTarget?.costCeilings.email}). This approval is audit-logged.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmApprove}>Approve overage</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
