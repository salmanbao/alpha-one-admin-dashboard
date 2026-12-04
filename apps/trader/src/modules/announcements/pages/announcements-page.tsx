"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Megaphone, Pin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ANNOUNCEMENTS_FEED } from "@/lib/trader-store";
import { PageHeader } from "@/components/trader/shared";

const TAG_LINKS: Record<string, { label: string; href: string }> = {
  "Platform Upgrade": { label: "Open Web Terminal", href: "/web-terminal" },
  "Payout Operations": { label: "Review Payout Rails", href: "/withdrawal-methods" },
  "Risk Policy": { label: "Inspect Economic Calendar", href: "/economic-calendar" },
};

export function AnnouncementsPage() {
  const [filter, setFilter] = useState<string>("ALL");
  const categories = ["ALL", "Platform Upgrade", "Payout Operations", "Risk Policy"];
  const visible = ANNOUNCEMENTS_FEED.filter((item) =>
    filter === "ALL" ? true : item.tag === filter,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Firm Announcements & Release Notes"
        description="Bridge upgrades, payout SLA improvements, and market holiday schedule updates."
      />

      <div className="flex flex-wrap gap-2">
        {categories.map((cat) => (
          <Button
            key={cat}
            type="button"
            size="sm"
            variant={filter === cat ? "default" : "outline"}
            onClick={() => setFilter(cat)}
          >
            {cat === "ALL" ? "All Updates" : cat}
          </Button>
        ))}
      </div>

      <div className="space-y-4">
        {visible.map((item) => {
          const action = TAG_LINKS[item.tag];
          return (
            <Card key={item.id} className={item.pinned ? "border-primary/40" : ""}>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-foreground">{item.tag}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{item.date}</span>
                  </div>
                  {item.pinned ? (
                    <span className="inline-flex items-center gap-1 font-medium text-primary">
                      <Pin className="h-3 w-3" />
                      Pinned Notice
                    </span>
                  ) : null}
                </div>
                <CardTitle className="mt-1 flex items-center gap-2 text-base">
                  <Megaphone className="h-4 w-4 text-primary" />
                  {item.title}
                </CardTitle>
                <CardDescription>{item.summary}</CardDescription>
              </CardHeader>
              {action ? (
                <CardContent className="pt-0">
                  <Link
                    href={action.href}
                    className="inline-flex items-center text-xs font-semibold text-primary hover:underline"
                  >
                    {action.label}
                    <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                  </Link>
                </CardContent>
              ) : null}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
