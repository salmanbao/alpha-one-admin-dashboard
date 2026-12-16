"use client";

import Link from "next/link";
import { Bell, Mail, MessageSquare, Send, Smartphone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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

export function PushChannelStatusPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const prefs = store.profile.notifPrefs;

  const channels = [
    {
      key: "pushChannel" as const,
      label: "In-App Push & Browser Alerts",
      detail: "Real-time workspace toasts, breach warnings, and fill notifications",
      icon: Smartphone,
      active: Boolean(prefs.pushChannel),
    },
    {
      key: "emailChannel" as const,
      label: "Email Delivery",
      detail: store.profile.email,
      icon: Mail,
      active: Boolean(prefs.emailChannel),
    },
    {
      key: "telegramChannel" as const,
      label: "Telegram Instant Bot",
      detail: prefs.telegramHandle || "Not linked",
      icon: Send,
      active: Boolean(prefs.telegramChannel),
    },
    {
      key: "discordChannel" as const,
      label: "Discord DM / Webhook",
      detail: prefs.discordHandle || "Not linked",
      icon: MessageSquare,
      active: Boolean(prefs.discordChannel),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Push & Delivery Channels"
        description="Unified delivery channel status backed by your Apex Markets notification preferences."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/marketing-preferences">Marketing Preferences</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/notification-preferences">Configure Handles</Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 md:grid-cols-2">
        {channels.map((ch) => {
          const Icon = ch.icon;
          return (
            <Card key={ch.key}>
              <CardHeader className="flex flex-row items-start justify-between gap-3 pb-2">
                <div className="flex items-start gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <CardTitle className="text-base">{ch.label}</CardTitle>
                    <CardDescription>{ch.detail}</CardDescription>
                  </div>
                </div>
                <Badge variant={ch.active ? "default" : "secondary"}>
                  {ch.active ? "Active" : "Paused"}
                </Badge>
              </CardHeader>
              <CardContent className="flex items-center justify-between pt-2 text-xs text-muted-foreground">
                <span>Toggle channel delivery</span>
                <Switch
                  checked={ch.active}
                  onCheckedChange={(val) => {
                    updateNotificationPrefs({ [ch.key]: val });
                    toast({
                      title: `${ch.label} ${val ? "enabled" : "paused"}`,
                    });
                  }}
                />
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Bell className="h-4 w-4 text-primary" />
            Near-breach alert trigger is currently configured at{" "}
            <strong className="font-mono text-foreground">
              {prefs.nearBreachThresholdPct ?? 75}%
            </strong>{" "}
            of daily loss limit.
          </span>
          <Button variant="outline" size="sm" asChild>
            <Link href="/notification-preferences">Edit Risk Threshold</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
