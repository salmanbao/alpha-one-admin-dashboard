"use client";

import { useMemo, useState } from "react";
import {
  Globe2,
  Lock,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
import { toast } from "@/hooks/use-toast";
import {
  updateJurisdictionPolicy,
  useEnterpriseFleet,
  type JurisdictionPolicy,
} from "@/lib/platform/enterprise-fleet-store";

type ProductStatus = JurisdictionPolicy["cfdStatus"];

function statusTone(s: ProductStatus) {
  if (s === "geo_blocked") return "danger" as const;
  if (s === "disclaimer_required") return "warning" as const;
  return "success" as const;
}

export function JurisdictionMatrixPage() {
  const { user } = usePlatform();
  const { jurisdictions } = useEnterpriseFleet();

  const [editing, setEditing] = useState<JurisdictionPolicy | null>(null);
  const [cfdStatus, setCfdStatus] = useState<ProductStatus>("geo_blocked");
  const [futuresStatus, setFuturesStatus] = useState<ProductStatus>("allowed");
  const [equitiesOptionsStatus, setEquitiesOptionsStatus] = useState<ProductStatus>("disclaimer_required");
  const [cryptoStatus, setCryptoStatus] = useState<ProductStatus>("allowed");
  const [nonOverridable, setNonOverridable] = useState(true);
  const [disclaimer, setDisclaimer] = useState("");

  const stats = useMemo(() => {
    const hardLocked = jurisdictions.filter((j) => j.nonOverridableCheckoutBlock).length;
    const cfdBlocked = jurisdictions.filter((j) => j.cfdStatus === "geo_blocked").length;
    const cryptoBlocked = jurisdictions.filter((j) => j.cryptoStatus === "geo_blocked").length;
    return { hardLocked, cfdBlocked, cryptoBlocked };
  }, [jurisdictions]);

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
    if (!editing) return;
    updateJurisdictionPolicy(
      editing.id,
      {
        cfdStatus,
        futuresStatus,
        equitiesOptionsStatus,
        cryptoStatus,
        nonOverridableCheckoutBlock: nonOverridable,
        mandatoryDisclaimer: disclaimer.trim() || editing.mandatoryDisclaimer,
      },
      user.name,
    );
    toast({
      title: "Jurisdiction policy versioned",
      description: `Updated ${editing.regionName} geo-fence rules and incremented legal acceptance version.`,
    });
    setEditing(null);
  };

  return (
    <Page>
      <PageHeader
        title="Global Regulatory & Jurisdiction Geo-Fence Matrix"
        description="Platform-wide legality matrix across CFD, Futures, Equities & Options, and Crypto per jurisdiction with non-overridable checkout enforcement."
        icon={Scale}
      />

      <PageContent>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Governed Jurisdictions"
            value={jurisdictions.length}
            deltaLabel="Active legal rule sets"
            icon={Globe2}
          />
          <MetricCard
            label="Non-Overridable Locks"
            value={stats.hardLocked}
            deltaLabel="Tenants cannot bypass at checkout"
            icon={Lock}
            tone="warning"
          />
          <MetricCard
            label="CFD Geo-Blocked Regions"
            value={stats.cfdBlocked}
            deltaLabel="IP + BIN + KYC enforcement"
            icon={Scale}
          />
          <MetricCard
            label="Crypto Geo-Blocked"
            value={stats.cryptoBlocked}
            deltaLabel="FCA / FEMA / OFAC compliant"
            icon={ShieldCheck}
            tone="positive"
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Product-Class Legality & Checkout Geo-Fence Policy Grid</CardTitle>
            <CardDescription>
              Non-overridable locks prevent individual prop firms from accidentally selling prohibited CFD or crypto-derivative challenges into restricted jurisdictions.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Jurisdiction & Regulator</TableHead>
                  <TableHead>CFD / FX</TableHead>
                  <TableHead>CME Futures</TableHead>
                  <TableHead>Equities & Options</TableHead>
                  <TableHead>Crypto</TableHead>
                  <TableHead>Checkout Lock</TableHead>
                  <TableHead>Legal Version</TableHead>
                  <TableHead className="text-right">Policy</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {jurisdictions.map((j) => (
                  <TableRow key={j.id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold">{j.regionCode}</span>
                        <span className="font-medium">{j.regionName}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {j.regulator} · {j.mandatoryDisclaimer}
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={statusTone(j.cfdStatus)}>
                        {j.cfdStatus.replace(/_/g, " ")}
                      </StatusBadge>
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={statusTone(j.futuresStatus)}>
                        {j.futuresStatus.replace(/_/g, " ")}
                      </StatusBadge>
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={statusTone(j.equitiesOptionsStatus ?? "disclaimer_required")}>
                        {(j.equitiesOptionsStatus ?? "disclaimer_required").replace(/_/g, " ")}
                      </StatusBadge>
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={statusTone(j.cryptoStatus)}>
                        {j.cryptoStatus.replace(/_/g, " ")}
                      </StatusBadge>
                    </TableCell>
                    <TableCell>
                      <Switch
                        checked={j.nonOverridableCheckoutBlock}
                        onCheckedChange={(checked) => {
                          updateJurisdictionPolicy(
                            j.id,
                            { nonOverridableCheckoutBlock: checked },
                            user.name,
                          );
                          toast({
                            title: checked ? "Hard checkout lock enabled" : "Tenant override permitted",
                            description: `${j.regionName} enforcement updated and logged.`,
                          });
                        }}
                      />
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      <div>{j.legalVersion}</div>
                      <div className="text-muted-foreground">{j.lastUpdatedAt}</div>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="outline" size="sm" onClick={() => openEditor(j)}>
                        <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" />
                        Edit
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </PageContent>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Jurisdiction Policy — {editing?.regionName}</DialogTitle>
            <DialogDescription>
              Updates increment the versioned legal acceptance log required at Trader Portal checkout.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>CFD / FX</Label>
                <Select value={cfdStatus} onValueChange={(v) => setCfdStatus(v as ProductStatus)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="allowed">Allowed</SelectItem>
                    <SelectItem value="disclaimer_required">Disclaimer Req.</SelectItem>
                    <SelectItem value="geo_blocked">Geo-Blocked</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Futures</Label>
                <Select value={futuresStatus} onValueChange={(v) => setFuturesStatus(v as ProductStatus)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="allowed">Allowed</SelectItem>
                    <SelectItem value="disclaimer_required">Disclaimer Req.</SelectItem>
                    <SelectItem value="geo_blocked">Geo-Blocked</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Equities & Options</Label>
                <Select value={equitiesOptionsStatus} onValueChange={(v) => setEquitiesOptionsStatus(v as ProductStatus)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="allowed">Allowed</SelectItem>
                    <SelectItem value="disclaimer_required">Disclaimer Req.</SelectItem>
                    <SelectItem value="geo_blocked">Geo-Blocked</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Crypto</Label>
                <Select value={cryptoStatus} onValueChange={(v) => setCryptoStatus(v as ProductStatus)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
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
                <p className="text-xs text-muted-foreground">Prevent tenants from loosening this region&apos;s block</p>
              </div>
              <Switch checked={nonOverridable} onCheckedChange={setNonOverridable} />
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
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={handleSave}>Publish Policy Version</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
