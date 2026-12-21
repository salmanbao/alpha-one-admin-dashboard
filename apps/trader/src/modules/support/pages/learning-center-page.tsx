"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  GraduationCap,
  Lock,
  Sparkles,
  Target,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useToast } from "@/hooks/use-toast";
import {
  getActiveAccount,
  issueAcademyCertificate,
  toggleLearningLesson,
  useTraderStore,
} from "@/lib/trader-store";
import { KpiMetricCard, PageHeader } from "@/components/trader/shared";

interface LearningLesson {
  id: string;
  category: "Risk & Drawdown" | "Execution & News" | "Payouts & Scaling" | "Psychology";
  title: string;
  durationMin: number;
  summary: string;
  sections: Array<{ heading: string; body: string }>;
  quiz: {
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  };
}

const LESSONS: LearningLesson[] = [
  {
    id: "lesson-dd-basics",
    category: "Risk & Drawdown",
    title: "Mastering Daily Equity vs. Static Drawdown Floors",
    durationMin: 6,
    summary:
      "How the 22:00 UTC rollover resets your daily loss floor and how to size positions to survive consecutive stop-outs.",
    sections: [
      {
        heading: "How the Daily Floor Is Anchored",
        body: "At 22:00 UTC rollover, Apex Markets snapshots the higher of your account balance or floating equity. Your 5% daily loss floor is computed directly from that daily start equity—meaning open unrealized profit counts toward your intraday peak if carried across rollover.",
      },
      {
        heading: "Sizing Rule of Thumb",
        body: "Institutional funded traders cap single-trade risk at 0.5% to 0.75% of equity. With a 5% daily cap, risking 0.5% gives you 10 full stop-outs of room—eliminating emotional revenge sizing.",
      },
    ],
    quiz: {
      question:
        "If your $100,000 account starts the day at $102,000 equity with a 5% daily loss rule, where is the hard daily breach floor?",
      options: [
        "$95,000 (5% below initial starting balance)",
        "$96,900 (5% below $102,000 daily start equity)",
        "$97,000 ($5,000 fixed below daily start)",
      ],
      correctIndex: 1,
      explanation:
        "5% of $102,000 is $5,100, placing the daily equity breach floor at $96,900.",
    },
  },
  {
    id: "lesson-consistency",
    category: "Payouts & Scaling",
    title: "The 45% Consistency Rule & Payout Eligibility",
    durationMin: 5,
    summary:
      "Why steady multi-day returns unlock bi-weekly payouts faster than single all-in news bets.",
    sections: [
      {
        heading: "Why Prop Firms Use Consistency Scoring",
        body: "The 45% consistency score verifies that no single trading day accounts for more than 45% of your total realized profit in a funded payout cycle. This filters out one-shot lottery trades and rewards repeatable edge.",
      },
      {
        heading: "Smoothing Out a Big Winning Day",
        body: "If a single day hits +$3,000 and pushes your consistency share above 45%, you are NOT breached—you simply continue trading small, controlled setups until cumulative cycle profit reaches at least $6,667.",
      },
    ],
    quiz: {
      question: "What happens if one winning day exceeds 45% of your funded cycle profit?",
      options: [
        "Your funded account is immediately breached",
        "You keep trading normally to add balanced profit until best-day share drops ≤45%",
        "Your profit split is permanently reduced to 50%",
      ],
      correctIndex: 1,
      explanation: "Exceeding 45% is a payout smoothing guideline, never a hard account breach.",
    },
  },
  {
    id: "lesson-news-blackout",
    category: "Execution & News",
    title: "Navigating ±5-Minute Tier-1 News Blackouts",
    durationMin: 7,
    summary:
      "Understanding NFP, CPI, and FOMC liquidity thinning on Funded accounts and how to protect stops from slippage.",
    sections: [
      {
        heading: "Why Liquidity Thins Around High-Impact Releases",
        body: "In the 5 minutes before and after US CPI, NFP, or FOMC rate decisions, prime liquidity providers pull top-of-book depth. Market orders and resting stops can slip 15–40 pips beyond requested levels.",
      },
      {
        heading: "Evaluation vs. Funded Policy",
        body: "Evaluation phases permit unrestricted news trading, while Funded Live accounts enforce a ±5 minute execution guardrail on affected currencies. Always check the Economic Calendar before opening intraday entries.",
      },
    ],
    quiz: {
      question: "When does the ±5-minute Tier-1 news execution restriction apply?",
      options: [
        "On Funded Live accounts around high-impact releases for that currency",
        "Only during Asian session holidays",
        "Never—market depth is guaranteed fixed during NFP",
      ],
      correctIndex: 0,
      explanation:
        "Funded Live accounts restrict new executions ±5 minutes around Tier-1 red-folder news events.",
    },
  },
  {
    id: "lesson-scaling-ladder",
    category: "Payouts & Scaling",
    title: "Scaling From $100K to $400K Institutional Capital",
    durationMin: 6,
    summary:
      "How cumulative +10% return milestones and verified payouts unlock +25% capital boosts and 90% profit splits.",
    sections: [
      {
        heading: "Milestone Criteria",
        body: "Every time you record +10% cumulative return and complete 2 verified payouts without rule violations, your funded allocation scales by +25% and your trader split steps up toward 90/10.",
      },
      {
        heading: "Compounding Risk Responsibly",
        body: "When capital steps up from $200K to $250K, maintain the exact same percentage risk per setup (e.g., 0.5%) rather than doubling lot sizes abruptly.",
      },
    ],
    quiz: {
      question: "What unlocks the next +25% Capital Scaling upgrade on a Funded account?",
      options: [
        "Opening 100 trades in a single week",
        "Achieving +10% cumulative return and completing 2 verified payouts",
        "Requesting an emergency leverage override",
      ],
      correctIndex: 1,
      explanation:
        "Consistent +10% return milestones paired with 2 completed payouts unlock each +25% scaling tier.",
    },
  },
  {
    id: "lesson-journal-edge",
    category: "Psychology",
    title: "Eliminating Tilt & Early Exits With R-Multiple Journaling",
    durationMin: 5,
    summary:
      "Using mistake tags and 20-bar trade replay to quantify the exact dollar cost of deviating from your trading plan.",
    sections: [
      {
        heading: "Separating Outcome From Execution Quality",
        body: "A losing trade that followed your checklist is a good trade; a winning trade entered on FOMO builds dangerous habits. Tagging every closed trade with Playbook Setup and Mistake Tags exposes hidden leaks.",
      },
      {
        heading: "Weekly Replay Routine",
        body: "Replay your top 3 winning and losing executions each Friday using 20-bar OHLC playback to check whether your stops sat inside normal session MAE noise.",
      },
    ],
    quiz: {
      question: "Why should traders log both MFE/MAE and mistake tags after every session?",
      options: [
        "To measure whether stops are placed too tight and quantify plan-deviation cost",
        "Because brokers require a 500-word essay per trade",
        "To increase trading commissions",
      ],
      correctIndex: 0,
      explanation:
        "Tracking MFE/MAE and mistake tags reveals whether losses stem from stop placement or discipline leaks.",
    },
  },
];

export function LearningCenterPage() {
  const store = useTraderStore();
  const activeAccount = getActiveAccount(store);
  const { toast } = useToast();
  const [catFilter, setCatFilter] = useState<string>("ALL");
  const [activeLesson, setActiveLesson] = useState<LearningLesson | null>(null);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  const completedCount = LESSONS.filter((l) =>
    store.learningCompletedIds.includes(l.id),
  ).length;
  const pct = Math.round((completedCount / LESSONS.length) * 100);
  const allModulesPassed = completedCount === LESSONS.length;
  const existingCert = store.documents.find((d) => d.refCode.startsWith("ACAD-CERT-"));

  // Personalized Recommended Module based on live active account telemetry
  const recommendation = useMemo(() => {
    const hasBreached = store.accounts.some((a) => a.status === "breached");
    const ddUsedPct =
      ((activeAccount.startingBalance - activeAccount.equity) /
        Math.max(1, activeAccount.startingBalance)) *
      100;

    if (
      (hasBreached || ddUsedPct >= 2.5) &&
      !store.learningCompletedIds.includes("lesson-dd-basics")
    ) {
      return {
        lesson: LESSONS[0],
        reason: hasBreached
          ? "Recommended based on a recent drawdown breach on your workspace — master 22:00 UTC daily equity floor math."
          : `Active account ${activeAccount.id} is in ${ddUsedPct.toFixed(1)}% drawdown — review daily floor sizing guardrails.`,
      };
    }
    if (
      activeAccount.phase === "funded" &&
      !store.learningCompletedIds.includes("lesson-scaling-ladder")
    ) {
      return {
        lesson: LESSONS[3],
        reason: `You manage a Funded Live account (${activeAccount.id}) — learn how +10% return & 2 payouts unlock +25% capital scaling.`,
      };
    }
    if (
      activeAccount.phase === "funded" &&
      !store.learningCompletedIds.includes("lesson-news-blackout")
    ) {
      return {
        lesson: LESSONS[2],
        reason: `Active Funded Live account (${activeAccount.id}) enforces ±5m Tier-1 news blackouts — review execution protections.`,
      };
    }
    const nextIncomplete =
      LESSONS.find((l) => !store.learningCompletedIds.includes(l.id)) ?? LESSONS[0];
    return {
      lesson: nextIncomplete,
      reason: "Next priority module to earn +150 loyalty points and unlock your official Prop Desk Certification.",
    };
  }, [store.accounts, store.learningCompletedIds, activeAccount]);

  const visibleLessons = LESSONS.filter((l) =>
    catFilter === "ALL" ? true : l.category === catFilter,
  );

  const openLesson = (lesson: LearningLesson) => {
    setActiveLesson(lesson);
    setSelectedOption(null);
    setQuizSubmitted(false);
  };

  const handleCheckQuiz = () => {
    if (!activeLesson || selectedOption === null) return;
    setQuizSubmitted(true);
    const passed = selectedOption === activeLesson.quiz.correctIndex;
    if (!passed) {
      toast({
        title: "Quiz answer incorrect",
        description: "Review the explanation and select the correct answer to earn +150 pts.",
        variant: "destructive",
      });
      return;
    }
    if (!store.learningCompletedIds.includes(activeLesson.id)) {
      const alreadyAwarded = (store.learningAwardedIds ?? []).includes(activeLesson.id);
      toggleLearningLesson(activeLesson.id);
      toast({
        title: alreadyAwarded
          ? "Quiz Passed! Lesson Completed"
          : "Quiz Passed! Lesson Completed (+150 Loyalty Pts)",
        description: activeLesson.title,
      });
    } else {
      toast({
        title: "Quiz verified",
        description: "You already completed and received points for this module.",
      });
    }
  };

  const handleClaimCertification = () => {
    if (!allModulesPassed) return;
    const cert = issueAcademyCertificate();
    toast({
      title: "Prop Desk Certification Issued!",
      description: `Certificate ${cert.refCode} archived in your Certificates & Document Vault.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Apex Markets Learning Center"
        description="Structured prop-trading curriculum covering drawdown math, news guardrails, scaling plans, and execution psychology. Pass each module quiz to earn +150 pts."
        actions={
          <div className="flex flex-wrap gap-2">
            {existingCert ? (
              <Button size="sm" variant="outline" asChild>
                <Link href="/certificates">
                  <Award className="me-1.5 h-3.5 w-3.5 text-emerald-600" />
                  View Certification
                </Link>
              </Button>
            ) : (
              <Button
                size="sm"
                disabled={!allModulesPassed}
                onClick={handleClaimCertification}
              >
                <Award className="me-1.5 h-3.5 w-3.5" />
                {allModulesPassed
                  ? "Claim Prop Desk Certification"
                  : `Pass ${LESSONS.length - completedCount} More Quiz${LESSONS.length - completedCount === 1 ? "" : "zes"}`}
              </Button>
            )}
            <Button variant="outline" size="sm" asChild>
              <Link href="/help-center">Help Center &amp; FAQs</Link>
            </Button>
          </div>
        }
      />

      {/* Personalized Recommended Module Banner */}
      <Card className="border-primary/35 bg-gradient-to-r from-primary/[0.07] via-card to-card">
        <CardContent className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="secondary" className="text-[10px] font-semibold text-primary">
                <Target className="me-1 h-3 w-3" />
                Recommended For Your Desk ({activeAccount.id})
              </Badge>
              <span className="font-mono text-muted-foreground">
                {recommendation.lesson.category} · {recommendation.lesson.durationMin}m
              </span>
            </div>
            <div className="text-base font-semibold text-foreground">
              {recommendation.lesson.title}
            </div>
            <p className="text-xs text-muted-foreground">{recommendation.reason}</p>
          </div>
          <Button
            size="sm"
            className="shrink-0 whitespace-nowrap"
            onClick={() => openLesson(recommendation.lesson)}
          >
            <BookOpen className="me-1.5 h-3.5 w-3.5" />
            Start Module &amp; Quiz
            <ArrowRight className="ms-1.5 h-3.5 w-3.5" />
          </Button>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label="Curriculum Quizzes Passed"
          value={`${completedCount} / ${LESSONS.length}`}
          hint={`${pct}% completed (quiz required for credit)`}
          tone="positive"
          icon={<GraduationCap className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Loyalty Points Balance"
          value={`${store.loyaltyPoints.toLocaleString()} pts`}
          hint="+150 pts awarded once per passed quiz"
          icon={<Sparkles className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Certification Status"
          value={
            existingCert
              ? "Certified"
              : allModulesPassed
                ? "Ready to Claim"
                : "In Progress"
          }
          hint={
            existingCert
              ? `Ref ${existingCert.refCode} in Vault`
              : `Complete all ${LESSONS.length} quizzes to claim`
          }
          tone={existingCert || allModulesPassed ? "positive" : "default"}
          icon={<Award className="h-4 w-4" />}
        />
      </div>

      {/* Progress & Certification Action Bar */}
      <Card>
        <CardContent className="space-y-3 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-foreground">Overall Curriculum Completion</span>
            <span className="font-mono font-semibold text-primary">
              {completedCount} / {LESSONS.length} quizzes passed ({pct}%)
            </span>
          </div>
          <Progress value={pct} className="h-2" />
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap gap-1.5">
              {["ALL", "Risk & Drawdown", "Execution & News", "Payouts & Scaling", "Psychology"].map(
                (cat) => (
                  <Button
                    key={cat}
                    type="button"
                    size="sm"
                    variant={catFilter === cat ? "default" : "outline"}
                    onClick={() => setCatFilter(cat)}
                  >
                    {cat === "ALL" ? "All Modules" : cat}
                  </Button>
                ),
              )}
            </div>

            {existingCert ? (
              <Button size="sm" variant="secondary" asChild>
                <Link href="/certificates">
                  <CheckCircle2 className="me-1.5 h-3.5 w-3.5 text-emerald-600" />
                  Certificate Issued ({existingCert.refCode})
                </Link>
              </Button>
            ) : allModulesPassed ? (
              <Button size="sm" onClick={handleClaimCertification}>
                <Award className="me-1.5 h-3.5 w-3.5" />
                Claim Prop Desk Certification
              </Button>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <Lock className="h-3.5 w-3.5" />
                Pass all {LESSONS.length} quizzes to unlock certification
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Curriculum Cards (No Direct Mark-Done Bypass — Quiz Required) */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {visibleLessons.map((lesson) => {
          const done = store.learningCompletedIds.includes(lesson.id);
          return (
            <Card
              key={lesson.id}
              className={`flex flex-col justify-between ${done ? "border-emerald-500/35" : ""}`}
            >
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="outline" className="text-[10px]">
                    {lesson.category}
                  </Badge>
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    {lesson.durationMin}m
                  </span>
                </div>
                <CardTitle className="mt-1.5 text-base">{lesson.title}</CardTitle>
                <CardDescription>{lesson.summary}</CardDescription>
              </CardHeader>
              <CardContent className="text-xs">
                {done ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Quiz Passed · +150 pts credited
                  </span>
                ) : (
                  <span className="text-muted-foreground">
                    Pass end-of-lesson quiz to earn <strong className="text-foreground">+150 pts</strong>
                  </span>
                )}
              </CardContent>
              <CardFooter>
                <Button
                  size="sm"
                  variant={done ? "outline" : "default"}
                  className="w-full"
                  onClick={() => openLesson(lesson)}
                >
                  <BookOpen className="me-1.5 h-3.5 w-3.5" />
                  {done ? "Review Module & Quiz" : "Read Lesson & Take Quiz"}
                </Button>
              </CardFooter>
            </Card>
          );
        })}
      </div>

      {/* Slide-Over Lesson Reader Sheet with Mandatory Quiz Checkpoint */}
      <Sheet open={Boolean(activeLesson)} onOpenChange={(open) => !open && setActiveLesson(null)}>
        <SheetContent side="right" className="flex w-full flex-col overflow-y-auto sm:max-w-lg">
          {activeLesson ? (
            <>
              <SheetHeader className="border-b border-border/70 pb-4">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-[10px]">
                    {activeLesson.category}
                  </Badge>
                  <span className="font-mono text-xs text-muted-foreground">
                    {activeLesson.durationMin} min read
                  </span>
                </div>
                <SheetTitle className="text-lg">{activeLesson.title}</SheetTitle>
                <SheetDescription>{activeLesson.summary}</SheetDescription>
              </SheetHeader>

              <div className="flex-1 space-y-5 py-5">
                {activeLesson.sections.map((sec) => (
                  <div key={sec.heading} className="space-y-1.5">
                    <h3 className="text-sm font-semibold text-foreground">{sec.heading}</h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">{sec.body}</p>
                  </div>
                ))}

                <div className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wide text-primary">
                    <span>Mandatory Knowledge Quiz (+150 pts)</span>
                    {store.learningCompletedIds.includes(activeLesson.id) ? (
                      <Badge variant="secondary" className="text-[10px] text-emerald-700 dark:text-emerald-400">
                        Passed
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-sm font-medium text-foreground">
                    {activeLesson.quiz.question}
                  </p>
                  <div className="space-y-2">
                    {activeLesson.quiz.options.map((opt, idx) => {
                      const picked = selectedOption === idx;
                      const isCorrect = idx === activeLesson.quiz.correctIndex;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => {
                            setSelectedOption(idx);
                            setQuizSubmitted(false);
                          }}
                          className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition ${
                            quizSubmitted && isCorrect
                              ? "border-emerald-500 bg-emerald-500/15 font-semibold text-emerald-900 dark:text-emerald-200"
                              : quizSubmitted && picked && !isCorrect
                                ? "border-destructive bg-destructive/10 text-destructive"
                                : picked
                                  ? "border-primary bg-primary/10 font-medium text-foreground"
                                  : "border-border bg-background hover:bg-muted/40"
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                  {quizSubmitted ? (
                    <div className="rounded-lg border border-border bg-background p-2.5 text-xs text-muted-foreground">
                      <strong className="text-foreground">
                        {selectedOption === activeLesson.quiz.correctIndex
                          ? "Correct! "
                          : "Try again: "}
                      </strong>
                      {activeLesson.quiz.explanation}
                    </div>
                  ) : null}
                  <Button
                    size="sm"
                    className="w-full"
                    disabled={selectedOption === null}
                    onClick={handleCheckQuiz}
                  >
                    Submit Quiz Answer &amp; Claim +150 pts
                  </Button>
                </div>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
