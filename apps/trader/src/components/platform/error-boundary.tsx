"use client";

import React, { Component, type ErrorInfo, type ReactNode } from "react";
import Link from "next/link";
import { AlertCircle, Check, HelpCircle, Loader2, RefreshCw } from "lucide-react";
import { ErrorAlert } from "@/components/platform/error-alert";
import { Button } from "@/components/ui/button";

export class ErrorBoundary extends Component<
  { fallback?: ReactNode; onReset?: () => void; children?: ReactNode; context?: string },
  { hasError: boolean; error?: Error; errorInfo?: ErrorInfo; retrying: boolean; copied: boolean }
> {
  constructor(props: {
    fallback?: ReactNode;
    onReset?: () => void;
    children?: ReactNode;
    context?: string;
  }) {
    super(props);
    this.state = {
      hasError: false,
      error: undefined,
      errorInfo: undefined,
      retrying: false,
      copied: false,
    };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    this.setState({ errorInfo });
    console.error("Error caught by ErrorBoundary:", error, errorInfo);
  }

  handleRetry = async () => {
    this.setState({ retrying: true });
    await new Promise((r) => setTimeout(r, 120));
    this.setState({
      hasError: false,
      error: undefined,
      errorInfo: undefined,
      retrying: false,
      copied: false,
    });
  };

  handleReload = () => {
    if (this.props.onReset) {
      this.props.onReset();
    } else if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  handleCopyDetails = async () => {
    const { error, errorInfo } = this.state;
    const report = [
      "Trader Portal Diagnostic Report",
      `Context: ${this.props.context ?? "unspecified"}`,
      `Message: ${error?.message ?? "Unknown error"}`,
      `URL: ${typeof window !== "undefined" ? window.location.href : "ssr"}`,
      `Time: ${new Date().toISOString()}`,
      `Stack: ${error?.stack ?? ""}`,
      `Component stack: ${errorInfo?.componentStack ?? ""}`,
    ].join("\n");

    try {
      await navigator.clipboard.writeText(report);
      this.setState({ copied: true });
      setTimeout(() => {
        this.setState({ copied: false });
      }, 2500);
    } catch {
      /* ignore clipboard denial */
    }
  };

  render() {
    if (this.state.hasError) {
      const { error } = this.state;
      const isNetwork =
        error?.message?.includes("Network") || error?.message?.includes("fetch");
      const isHydration =
        error?.message?.includes("hydrat") || error?.message?.includes("Hydration");
      const isChunkLoad =
        error?.message?.includes("ChunkLoad") || error?.message?.includes("Loading chunk");

      let title = "Something went wrong";
      let desc =
        "An unexpected rendering error occurred. You can retry safely or contact support with the diagnostic snapshot.";
      let helpHref = "/help-center";
      let helpLabel = "Help Center";

      if (isNetwork) {
        title = "Connection interrupted";
        desc =
          "We could not reach the trading data stream. Retry in a moment or reload the workspace.";
        helpHref = "/support";
        helpLabel = "Contact Support";
      } else if (isHydration) {
        title = "Workspace view mismatch";
        desc =
          "The browser view fell out of sync after an update. Reloading the page resolves this.";
      } else if (isChunkLoad) {
        title = "Application update available";
        desc = "A newer build was loaded. Reload the page to refresh workspace assets.";
      }

      return (
        this.props.fallback ?? (
          <div className="mx-auto my-8 max-w-xl">
            <ErrorAlert title={title} description={desc} tone="danger">
              <div className="mt-3 flex w-full flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  onClick={this.handleRetry}
                  disabled={this.state.retrying}
                  className="gap-1.5"
                >
                  {this.state.retrying ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Try again
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={this.handleReload}
                  className="gap-1.5"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reload page
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={this.handleCopyDetails}
                  className="gap-1.5"
                >
                  {this.state.copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {this.state.copied ? "Details copied" : "Copy error details"}
                </Button>
                <Button size="sm" variant="ghost" asChild>
                  <Link href={helpHref} className="gap-1.5">
                    <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    {helpLabel}
                  </Link>
                </Button>
              </div>
            </ErrorAlert>
          </div>
        )
      );
    }

    return this.props.children;
  }
}