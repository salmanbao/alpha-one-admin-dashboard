import type { Metadata } from "next";
import { Geist_Mono, Literata, Nunito_Sans } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { TraderPlatformProvider } from "@/lib/platform/platform-context";
import { TraderShell } from "@/components/shell/trader-shell";

const literata = Literata({
  variable: "--font-literata",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const nunitoSans = Nunito_Sans({
  variable: "--font-nunito-sans",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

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
      <body
        className={`${literata.variable} ${nunitoSans.variable} ${geistMono.variable} antialiased bg-background text-foreground`}
      >
        <TraderPlatformProvider>
          <TraderShell>{children}</TraderShell>
          <Toaster />
        </TraderPlatformProvider>
      </body>
    </html>
  );
}
