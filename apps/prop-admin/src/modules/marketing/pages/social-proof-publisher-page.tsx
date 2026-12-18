"use client";

import {
  Award,
  CheckCircle2,
  Globe,
  Megaphone,
  Send,
  Star,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  publishSocialProof,
  useTraderDeskStore,
} from "@/lib/platform/trader-desk-store";

export function SocialProofPublisherPage() {
  const { tenant } = usePlatform();
  const store = useTraderDeskStore();

  const discordCount = store.socialProofItems.filter((i) => i.discordPublished).length;
  const tickerCount = store.socialProofItems.filter((i) => i.tickerPublished).length;
  const reviewCount = store.socialProofItems.filter((i) => i.reviewInviteSent).length;
  const totalVerifiedUsd = store.socialProofItems.reduce((s, i) => s + i.payoutAmountUsd, 0);

  return (
    <Page>
      <PageHeader
        title="Verified Payout Proof, Discord Feed & Trustpilot Publisher"
        description="Turn every paid disbursement into verified social proof — generate anonymized payout certificates, push live to Discord #payouts and storefront ticker, and dispatch timed Trustpilot/Google review invites."
        icon={Megaphone}
      />
      <PageContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Verified Payout Pool"
            value={formatCurrency(totalVerifiedUsd, tenant.currency)}
            deltaLabel={`${store.socialProofItems.length} paid certificates ready`}
            tone="positive"
            icon={Award}
          />
          <MetricCard
            label="Published to Discord #payouts"
            value={discordCount}
            deltaLabel="Webhook bot verified"
            tone="positive"
            icon={Send}
          />
          <MetricCard
            label="Live Storefront Ticker"
            value={tickerCount}
            deltaLabel="Anonymized social proof feed"
            tone="default"
            icon={Globe}
          />
          <MetricCard
            label="Review Invites Dispatched"
            value={reviewCount}
            deltaLabel="Trustpilot & Google Reviews"
            tone="positive"
            icon={Star}
          />
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {store.socialProofItems.map((item) => (
            <Card key={item.id} className="flex flex-col justify-between overflow-hidden">
              <div className="border-b bg-muted/40 p-4">
                <div className="flex items-center justify-between">
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {item.certificateId}
                  </Badge>
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    {item.countryFlag} · VERIFIED PAID
                  </Badge>
                </div>
                <div className="mt-3">
                  <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    {tenant.branding.name} Verified Disbursement
                  </p>
                  <p className="mt-0.5 font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(item.payoutAmountUsd, tenant.currency)}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-foreground">{item.traderAlias}</p>
                  <p className="text-[11px] text-muted-foreground">{item.programName}</p>
                </div>
              </div>
              <CardContent className="space-y-3 pt-4 text-xs">
                <div className="flex flex-wrap gap-1.5">
                  <Badge
                    variant={item.discordPublished ? "default" : "outline"}
                    className="text-[10px]"
                  >
                    {item.discordPublished ? "Discord Live" : "Discord Pending"}
                  </Badge>
                  <Badge
                    variant={item.tickerPublished ? "default" : "outline"}
                    className="text-[10px]"
                  >
                    {item.tickerPublished ? "Ticker Live" : "Ticker Pending"}
                  </Badge>
                  <Badge
                    variant={item.reviewInviteSent ? "default" : "outline"}
                    className="text-[10px]"
                  >
                    {item.reviewInviteSent ? `${item.reviewChannel} Sent` : `${item.reviewChannel} Ready`}
                  </Badge>
                </div>

                <div className="space-y-1.5 pt-1">
                  <Button
                    size="sm"
                    variant={item.discordPublished ? "outline" : "default"}
                    disabled={item.discordPublished}
                    className="h-8 w-full justify-start gap-2 text-xs"
                    onClick={() => {
                      publishSocialProof(item.id, "discord");
                      toast({
                        title: `Posted to Discord #payouts (${item.traderAlias})`,
                        description: `Anonymized certificate ${item.certificateId} published via webhook.`,
                      });
                    }}
                  >
                    {item.discordPublished ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <Send className="h-3.5 w-3.5" />}
                    {item.discordPublished ? "Published to Discord #payouts" : "Push to Discord #payouts"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={item.tickerPublished}
                    className="h-8 w-full justify-start gap-2 text-xs"
                    onClick={() => {
                      publishSocialProof(item.id, "ticker");
                      toast({
                        title: "Added to Storefront Ticker",
                        description: `${item.traderAlias} (${formatCurrency(item.payoutAmountUsd, tenant.currency)}) is now live on public ticker.`,
                      });
                    }}
                  >
                    {item.tickerPublished ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <Globe className="h-3.5 w-3.5" />}
                    {item.tickerPublished ? "Live on Storefront Ticker" : "Publish to Storefront Ticker"}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={item.reviewInviteSent}
                    className="h-8 w-full justify-start gap-2 text-xs"
                    onClick={() => {
                      publishSocialProof(item.id, "review_invite");
                      toast({
                        title: `${item.reviewChannel} Review Invite Sent`,
                        description: `Timed post-payout invitation dispatched for ${item.certificateId}.`,
                      });
                    }}
                  >
                    {item.reviewInviteSent ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <Star className="h-3.5 w-3.5" />}
                    {item.reviewInviteSent
                      ? `${item.reviewChannel} Invite Dispatched`
                      : `Send ${item.reviewChannel} Review Invite`}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </PageContent>
    </Page>
  );
}
