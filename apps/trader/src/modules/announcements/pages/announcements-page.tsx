"use client";

import { Megaphone, Pin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ANNOUNCEMENTS_FEED } from "@/lib/trader-store";
import { PageHeader } from "@/components/trader/shared";

export function AnnouncementsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Firm Announcements & Release Notes"
        description="Bridge upgrades, payout SLA improvements, and market holiday schedule updates."
      />

      <div className="space-y-4">
        {ANNOUNCEMENTS_FEED.map((item) => (
          <Card key={item.id} className={item.pinned ? "border-primary/40" : ""}>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <Badge variant="outline">{item.tag}</Badge>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  {item.pinned ? <Pin className="h-3.5 w-3.5 text-primary" /> : null}
                  <span>{item.date}</span>
                </div>
              </div>
              <CardTitle className="mt-1 flex items-center gap-2 text-base">
                <Megaphone className="h-4 w-4 text-primary" />
                {item.title}
              </CardTitle>
              <CardDescription>{item.summary}</CardDescription>
            </CardHeader>
            <CardContent />
          </Card>
        ))}
      </div>
    </div>
  );
}
