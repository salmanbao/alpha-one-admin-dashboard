"use client";

/**
 * Contextual Page Guide Sheet — opens a slide-over right drawer with the
 * exact user guide documentation, RBAC permission requirement, 2FA/Maker-Checker
 * guardrails, tabs/actions, and live screenshot for the currently active view.
 */

import {
  getLocaleDirection,
  getUiPreferencesVersion,
  readUiPreferences,
  subscribeUiPreferences,
} from "@pfaas/platform-core";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  ArrowRight,
  BookOpen,
  Compass,
  Expand,
  ListChecks,
  Lock,
  ShieldAlert,
} from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  getUserGuideEntry,
  getUserGuideSiblings,
} from "@/lib/platform/user-guide-data";
import { getUserFlowsForView } from "@/lib/platform/user-guide-flows";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DrawerCopyButton } from "@/components/platform/drawer-parts";

const PAGE_GUIDE_EVENT = "pfaas:open-page-guide";

/** Open the contextual Page User Guide drawer from anywhere in Platform Admin. */
export function openPageGuideSheet(viewId?: string) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(PAGE_GUIDE_EVENT, { detail: { viewId } }));
  }
}

export function PageGuideSheetHost() {
  const { router, navigate } = usePlatform();
  const [open, setOpen] = useState(false);
  const [overrideViewId, setOverrideViewId] = useState<string | null>(null);
  const [zoomShot, setZoomShot] = useState<{ src: string; alt: string } | null>(null);
  const uiPrefsVersion = useSyncExternalStore(
    subscribeUiPreferences,
    getUiPreferencesVersion,
    () => 0,
  );
  const uiDir = useMemo(() => {
    void uiPrefsVersion;
    return getLocaleDirection(readUiPreferences().locale);
  }, [uiPrefsVersion]);

  useEffect(() => {
    const onOpen = (evt: Event) => {
      const detail = (evt as CustomEvent<{ viewId?: string }>).detail;
      setOverrideViewId(detail?.viewId ?? null);
      setOpen(true);
    };
    window.addEventListener(PAGE_GUIDE_EVENT, onOpen);
    return () => window.removeEventListener(PAGE_GUIDE_EVENT, onOpen);
  }, []);

  const activeViewId = (overrideViewId ?? router.view ?? "super-overview").split("?")[0];
  const entry = getUserGuideEntry(activeViewId) ?? getUserGuideEntry("super-overview");
  const siblings = entry ? getUserGuideSiblings(entry.viewId, 6) : [];
  const matchingFlows = entry ? getUserFlowsForView(entry.viewId) : [];

  const handleOpenFlow = (flowId: string) => {
    setOpen(false);
    navigate("user-guide", { flow: flowId });
  };

  const handleOpenFullGuide = () => {
    setOpen(false);
    navigate("user-guide", entry ? { section: entry.viewId } : undefined);
  };

  const handleJumpSibling = (viewId: string, queryParams: Record<string, string>) => {
    setOverrideViewId(null);
    navigate(viewId, queryParams);
  };

  return (
    <>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side={uiDir === "rtl" ? "left" : "right"}
          size="xl"
          data-readonly-allow
        >
          <SheetHeader>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <BookOpen className="h-3.5 w-3.5 text-primary" />
              <span>Page User Guide</span>
              {entry ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{entry.group}</span>
                </>
              ) : null}
            </div>
            <SheetTitle className="text-lg">
              {entry?.title ?? "Operator Guide"}
            </SheetTitle>
            <SheetDescription>
              {entry?.purpose ?? "No specific entry found for this route."}
            </SheetDescription>
          </SheetHeader>

          {entry ? (
            <SheetBody className="space-y-5">
              {/* Screenshot */}
              {entry.screenshots[0] ? (
                <button
                  type="button"
                  onClick={() =>
                    setZoomShot({
                      src: entry.screenshots[0].src,
                      alt: `${entry.title} screenshot`,
                    })
                  }
                  className="group relative block aspect-[16/10] w-full overflow-hidden rounded-lg border border-border bg-muted/30 text-start"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={entry.screenshots[0].src}
                    alt={entry.screenshots[0].alt}
                    className="h-full w-full object-cover object-top transition-transform duration-200 group-hover:scale-[1.02]"
                  />
                  <span className="absolute end-2.5 top-2.5 inline-flex items-center gap-1 rounded-md bg-background/90 px-2 py-1 text-[11px] font-medium text-foreground shadow-sm">
                    <Expand className="h-3 w-3" />
                    Zoom
                  </span>
                </button>
              ) : null}

              {/* Step-by-step user flows using this page */}
              {matchingFlows.length > 0 ? (
                <div className="space-y-2 rounded-lg border border-primary/25 bg-primary/5 p-3.5">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <ListChecks className="h-3.5 w-3.5 text-primary" />
                    Step-by-Step Flows Using This Page
                  </h3>
                  <div className="space-y-1.5">
                    {matchingFlows.map(({ flow, stepNumbers }) => (
                      <button
                        key={flow.id}
                        type="button"
                        onClick={() => handleOpenFlow(flow.id)}
                        className="group flex w-full items-center justify-between gap-2 rounded-md border border-border/80 bg-background px-3 py-2 text-start transition-colors hover:border-primary/50 hover:bg-muted/40"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-foreground group-hover:text-primary">
                            {flow.title}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Step{stepNumbers.length > 1 ? "s" : ""} {stepNumbers.join(", ")} · {flow.estimatedTime}
                          </p>
                        </div>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground group-hover:text-primary" />
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Safety Guardrail */}
              {entry.safety ? (
                <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3.5 py-2.5 text-xs text-foreground">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div>
                    <p className="font-semibold">Safety Guardrail</p>
                    <p className="mt-0.5 leading-relaxed text-muted-foreground">{entry.safety}</p>
                  </div>
                </div>
              ) : null}

              {/* Route metadata */}
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div className="rounded-lg border border-border/80 bg-muted/30 p-3">
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-foreground">
                    <Lock className="h-3 w-3 text-muted-foreground" />
                    RBAC Guard
                  </p>
                  <p className="mt-1 break-all font-mono text-[11px] text-muted-foreground">
                    {entry.rbac}
                  </p>
                </div>
                <div className="rounded-lg border border-border/80 bg-muted/30 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-[11px] font-medium text-foreground">
                      <Compass className="h-3 w-3 text-muted-foreground" />
                      Route / Deep Link
                    </p>
                    <DrawerCopyButton
                      value={entry.url}
                      label="Copy"
                      toastTitle="Deep link copied"
                      variant="ghost"
                      className="h-6 px-1.5 text-[10px]"
                    />
                  </div>
                  <p className="mt-1 break-all font-mono text-[11px] text-muted-foreground">
                    {entry.url}
                  </p>
                </div>
              </div>

              {/* Tabs & Actions */}
              {entry.tabs.length > 0 ? (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-foreground">Tabs in this View</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {entry.tabs.map((tab) => (
                      <Badge key={tab} variant="outline" className="text-[11px] font-normal">
                        {tab}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : null}

              {entry.actions.length > 0 ? (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-foreground">Key Actions</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {entry.actions.map((action) => (
                      <Badge key={action} variant="secondary" className="text-[11px] font-normal">
                        {action}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : null}

              {entry.storeNote ? (
                <p className="rounded-lg border border-border/70 bg-card px-3 py-2 text-xs text-muted-foreground">
                  <strong className="font-medium text-foreground">State / Note:</strong> {entry.storeNote}
                </p>
              ) : null}

              {/* Related views in same group */}
              {siblings.length > 0 ? (
                <div className="space-y-2 border-t border-border/60 pt-4">
                  <h3 className="text-xs font-semibold text-foreground">
                    More in {entry.group}
                  </h3>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {siblings.map((sib) => (
                      <button
                        key={sib.viewId}
                        type="button"
                        onClick={() => handleJumpSibling(sib.viewId, sib.queryParams)}
                        className="group flex items-center justify-between gap-2 rounded-md border border-border/70 bg-card px-3 py-2 text-start text-xs transition-colors hover:border-primary/40 hover:bg-muted/40"
                      >
                        <span className="truncate font-medium text-foreground group-hover:text-primary">
                          {sib.title}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </SheetBody>
          ) : null}

          <SheetFooter className="sm:justify-between">
            <Button size="sm" onClick={handleOpenFullGuide}>
              <BookOpen className="me-1.5 h-3.5 w-3.5" />
              Open Full 147-View User Guide
            </Button>
            <Button size="sm" variant="outline" onClick={() => setOpen(false)}>
              Close
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Dialog open={Boolean(zoomShot)} onOpenChange={(o) => !o && setZoomShot(null)}>
        <DialogContent className="max-w-5xl p-4 sm:p-5">
          <DialogHeader>
            <DialogTitle className="text-base">{zoomShot?.alt}</DialogTitle>
            <DialogDescription className="text-xs">{entry?.url}</DialogDescription>
          </DialogHeader>
          {zoomShot ? (
            <div className="overflow-hidden rounded-lg border border-border bg-muted/30">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={zoomShot.src}
                alt={zoomShot.alt}
                className="max-h-[75vh] w-full object-contain"
              />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
