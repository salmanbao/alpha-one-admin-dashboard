"use client";

import Link from "next/link";
import { Bell, Mail, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { updateNotificationPrefs, useTraderStore } from "@/lib/trader-store";
import { PageHeader } from "@/components/trader/shared";

export function MarketingPreferencesPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const prefs = store.profile.notifPrefs;

  const togglePref = (key: keyof typeof prefs, value: boolean, label: string) => {
    updateNotificationPrefs({ [key]: value });
    toast({
      title: `${label} ${value ? "enabled" : "disabled"}`,
      description: `Synced to ${store.profile.email}.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Marketing & Communication Preferences"
        description="Control promotional digests, macro briefings, and delivery channels unified with your notification settings."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/push-channels">Push &amp; Delivery Channels</Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/notification-preferences">All Alert Preferences</Link>
            </Button>
          </div>
        }
      />

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Mail className="h-4 w-4 text-primary" />
            Subscription Controls · {store.profile.email}
          </CardTitle>
          <CardDescription>
            Transactional security, margin, and payout receipts remain active regardless of marketing settings.
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y pt-0">
          {[
            {
              key: "marketingDigest" as const,
              label: "Promotional Campaigns & Promo Drops",
              desc: "Flash sales, seasonal coupon drops, and competition announcements",
            },
            {
              key: "highImpactNews" as const,
              label: "High-Impact Economic News Blackout Alerts",
              desc: "Tier-1 USD/EUR/GBP event reminders and weekly macro recaps",
            },
            {
              key: "emailChannel" as const,
              label: "Email Notifications",
              desc: `Deliver subscribed digests and advisories to ${store.profile.email}`,
            },
            {
              key: "pushChannel" as const,
              label: "In-App Push & Browser Alerts",
              desc: "Show live notifications inside the Apex Markets Trader Portal",
            },
          ].map((item) => (
            <div key={item.key} className="flex items-center justify-between gap-4 py-4">
              <div>
                <div className="text-sm font-medium text-foreground">{item.label}</div>
                <div className="text-xs text-muted-foreground">{item.desc}</div>
              </div>
              <Switch
                checked={Boolean(prefs[item.key])}
                onCheckedChange={(v) => togglePref(item.key, v, item.label)}
                aria-label={item.label}
              />
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="flex max-w-2xl items-center justify-between rounded-xl border border-border bg-muted/25 px-4 py-3 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          Need a one-click global marketing opt-out?
        </span>
        <Button variant="link" size="sm" className="h-auto p-0 text-xs" asChild>
          <Link href="/unsubscribe?token=apex-optout-demo">
            <Bell className="me-1 h-3 w-3" />
            One-Click Unsubscribe
          </Link>
        </Button>
      </div>
    </div>
  );
}
