"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useTraderStore } from "@/lib/trader-store";

export function ForgotPasswordPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [email, setEmail] = useState(store.profile.email);
  const [resetToken, setResetToken] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = email.trim().toLowerCase();
    const accepted =
      clean === store.profile.email.toLowerCase() ||
      clean === "alex.rivera@apexmarkets.io" ||
      clean.includes("@");
    if (!accepted) {
      toast({
        title: "Enter a valid email address",
        description: `Try ${store.profile.email} to test password recovery.`,
        variant: "destructive",
      });
      return;
    }
    const token = `apx-rst-${Date.now().toString(36)}`;
    setResetToken(token);
    toast({
      title: "Password recovery link ready",
      description: `Single-use recovery token issued for ${clean}.`,
    });
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-primary font-serif text-lg font-bold text-primary-foreground">
            A
          </div>
          <CardTitle className="text-2xl">Reset Your Password</CardTitle>
          <CardDescription>
            Enter your Apex Markets trader email to receive a single-use password reset link.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {resetToken ? (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="space-y-1">
                  <div className="font-semibold">Recovery link dispatched to {email.trim()}</div>
                  <p className="text-muted-foreground">
                    Token <span className="font-mono">{resetToken}</span> is valid for 30 minutes.
                  </p>
                </div>
              </div>
              <Button className="w-full" asChild>
                <Link
                  href={`/reset-password?email=${encodeURIComponent(email.trim())}&token=${encodeURIComponent(resetToken)}`}
                >
                  Open Password Reset Link
                </Link>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full"
                onClick={() => setResetToken(null)}
              >
                Use a different email address
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="fp-email">Registered Email Address</Label>
                <Input
                  id="fp-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={store.profile.email}
                  required
                />
                <p className="text-[11px] text-muted-foreground">
                  Demo profile email: <span className="font-mono">{store.profile.email}</span>
                </p>
              </div>
              <Button type="submit" className="w-full">
                <Mail className="mr-1.5 h-4 w-4" />
                Send Recovery Link
              </Button>
            </form>
          )}

          <div className="text-center">
            <Link
              href="/login"
              className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Sign In
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
