"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, MailX } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { updateNotificationPrefs, useTraderStore } from "@/lib/trader-store";

function UnsubscribeInner() {
  const store = useTraderStore();
  const sp = useSearchParams();
  const token = sp.get("token") || "";
  const valid = token.length >= 6;
  const [confirmed, setConfirmed] = useState(!store.profile.notifPrefs.marketingDigest);

  const handleConfirmUnsubscribe = () => {
    updateNotificationPrefs({ marketingDigest: false });
    setConfirmed(true);
  };

  if (!valid && !confirmed) {
    return (
      <Card className="w-full max-w-md text-center">
        <CardHeader>
          <AlertTriangle className="mx-auto mb-2 h-8 w-8 text-amber-600" />
          <CardTitle className="text-xl">Confirm Marketing Opt-Out</CardTitle>
          <CardDescription>
            Unsubscribe <span className="font-mono">{store.profile.email}</span> from promotional digests and campaign announcements.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button className="w-full" onClick={handleConfirmUnsubscribe}>
            <MailX className="me-1.5 h-4 w-4" />
            Unsubscribe from Marketing Emails
          </Button>
          <Button variant="outline" className="w-full" asChild>
            <Link href="/marketing-preferences">Manage Granular Preferences</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-md text-center">
      <CardHeader>
        <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <CardTitle className="text-xl">You&apos;re Unsubscribed</CardTitle>
        <CardDescription>
          Promotional and marketing digests for <span className="font-mono">{store.profile.email}</span> are turned off.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-xs text-muted-foreground">
        <p>
          Transactional security, drawdown breach, and payout settlement notifications remain active to protect your trading accounts.
        </p>
        {valid ? (
          <p className="font-mono text-[11px]">Token verified: {token}</p>
        ) : null}
        <div className="flex flex-wrap justify-center gap-2 pt-1">
          <Button variant="outline" size="sm" asChild>
            <Link href="/marketing-preferences">Manage Preferences</Link>
          </Button>
          <Button size="sm" asChild>
            <Link href="/dashboard">Return to Portal</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default function UnsubscribePage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4">
      <div className="mb-4 flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary font-serif text-sm font-bold text-primary-foreground">
          A
        </div>
        <span className="font-serif text-base font-semibold">Apex Markets</span>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading preferences…</p>}>
        <UnsubscribeInner />
      </Suspense>
    </div>
  );
}
