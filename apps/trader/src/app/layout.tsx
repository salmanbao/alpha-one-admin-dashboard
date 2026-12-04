import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/platform/providers";
import { TraderShell } from "@/components/shell/trader-shell";

export const metadata: Metadata = {
  title: "Apex Markets · Trader Portal",
  description:
    "Funded trader command center for evaluations, live drawdown tracking, trading journal, risk calculator, payouts, and challenges.",
  manifest: "/manifest.json",
  openGraph: {
    title: "Apex Markets · Trader Portal",
    description:
      "Funded trader command center for evaluations, drawdown monitoring, analytics, and payouts.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500;600&family=Literata:wght@400;500;600;700&family=Nunito+Sans:wght@300;400;500;600;700&display=swap"
        />
      </head>
      <body className="antialiased bg-background text-foreground">
        <Providers>
          <TraderShell>{children}</TraderShell>
        </Providers>
      </body>
    </html>
  );
}
