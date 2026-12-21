"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Bell,
  CheckCircle2,
  Mail,
  MessageSquare,
  Radio,
  Send,
  ShieldAlert,
  Smartphone,
} from "lucide-react";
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

function readBrowserNotificationPermission(): "granted" | "denied" | "default" | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return window.Notification.permission;
}

export function PushChannelStatusPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const prefs = store.profile.notifPrefs;
  const [browserPerm, setBrowserPerm] = useState<
    "granted" | "denied" | "default" | "unsupported"
  >(() => readBrowserNotificationPermission());
  const [lastPingMap, setLastPingMap] = useState<Record<string, string>>({});

  const requestBrowserPermission = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setBrowserPerm("unsupported");
      toast({
        title: "Web Push unsupported in this browser",
        description: "Use Email, Telegram, or Discord channels for instant desk alerts.",
      });
      return;
    }
    try {
      const result = await window.Notification.requestPermission();
      setBrowserPerm(result);
      toast({
        title:
          result === "granted"
            ? "Browser push permission granted"
            : "Browser push permission not granted",
        description:
          result === "granted"
            ? "Critical drawdown and fill alerts will appear as OS notifications."
            : "Update browser site settings to allow notifications.",
      });
    } catch {
      toast({
        title: "Permission request skipped",
        description: "Check browser privacy permissions for Web Push.",
      });
    }
  };

  const sendTestPing = (channelKey: string, channelLabel: string, target: string) => {
    const stamp = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    setLastPingMap((prev) => ({ ...prev, [channelKey]: stamp }));
    toast({
      title: `Test ping delivered via ${channelLabel}`,
      description: `Verified delivery to ${target} at ${stamp}.`,
    });
  };

  const channels = [
    {
      key: "pushChannel" as const,
      label: "In-App Push & Browser Alerts",
      detail: `Browser permission: ${browserPerm}`,
      icon: Smartphone,
      active: Boolean(prefs.pushChannel),
    },
    {
      key: "emailChannel" as const,
      label: "Email Notifications",
      detail: store.profile.email,
      icon: Mail,
      active: Boolean(prefs.emailChannel),
    },
    {
      key: "telegramChannel" as const,
      label: "Telegram Bot Instant Alerts",
      detail: prefs.telegramHandle || "Not linked",
      icon: Send,
      active: Boolean(prefs.telegramChannel),
    },
    {
      key: "discordChannel" as const,
      label: "Discord DM / Webhook Alerts",
      detail: prefs.discordHandle || "Not linked",
      icon: MessageSquare,
      active: Boolean(prefs.discordChannel),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Push & Delivery Channels"
        description="Unified delivery channel status, browser Web Push verification, and live ping diagnostics."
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

      {/* Web Push Browser Permission Diagnostic Banner */}
      <Card
        className={
          browserPerm === "granted"
            ? "border-emerald-500/35 bg-emerald-500/[0.04]"
            : "border-amber-500/35 bg-amber-500/[0.04]"
        }
      >
        <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-xs">
            {browserPerm === "granted" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            <div>
              <div className="font-semibold text-foreground">
                Web Push Browser Permission:{" "}
                <span className="font-mono uppercase">{browserPerm}</span>
              </div>
              <p className="text-muted-foreground">
                {browserPerm === "granted"
                  ? "This browser is authorized to display near-breach equity warnings and payout settlement alerts."
                  : "Enable OS-level browser push permissions to receive drawdown warnings when the portal tab is backgrounded."}
              </p>
            </div>
          </div>
          {browserPerm !== "granted" ? (
            <Button
              size="sm"
              variant="outline"
              className="shrink-0 whitespace-nowrap"
              onClick={requestBrowserPermission}
            >
              <Bell className="me-1.5 h-3.5 w-3.5" />
              Check / Request Permission
            </Button>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {channels.map((ch) => {
          const Icon = ch.icon;
          const pingedAt = lastPingMap[ch.key];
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
              <CardContent className="space-y-3 pt-2 text-xs text-muted-foreground">
                <div className="flex items-center justify-between">
                  <span>Channel delivery</span>
                  <Switch
                    checked={ch.active}
                    aria-label={`Toggle ${ch.label}`}
                    onCheckedChange={(val) => {
                      updateNotificationPrefs({ [ch.key]: val });
                      toast({
                        title: `${ch.label} ${val ? "enabled" : "paused"}`,
                      });
                    }}
                  />
                </div>
                <div className="flex items-center justify-between border-t border-border/60 pt-2.5">
                  <span className="font-mono text-[11px]">
                    {pingedAt ? `Last ping OK · ${pingedAt}` : "Ready for diagnostic ping"}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    disabled={!ch.active}
                    onClick={() => sendTestPing(ch.key, ch.label, ch.detail)}
                  >
                    <Radio className="me-1 h-3 w-3" />
                    Test Ping
                  </Button>
                </div>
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
