import { Link } from "wouter";
import { Layout } from "@/components/layout";
import { useAuth } from "@/hooks/useAuth";
import {
  useGetDashboardStats, useGetRecentActivity,
  getGetDashboardStatsQueryKey, getGetRecentActivityQueryKey,
} from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import {
  FileText, Copy, Layers, BrainCircuit, Activity, Upload,
  Search, Download, AlertCircle, TrendingUp, ChevronRight, Target, Flame,
  CheckCircle2, Circle, Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { formatDistanceToNow } from "date-fns";
import { motion, AnimatePresence } from "framer-motion";
import { useAnimatedCounter } from "@/hooks/useAnimatedCounter";

const fadeUp = {
  hidden: { opacity: 0, y: 16 },
  visible: (i = 0) => ({ opacity: 1, y: 0, transition: { delay: i * 0.08, duration: 0.4, ease: [0.25, 0.1, 0.25, 1] } }),
};
const stagger = { visible: { transition: { staggerChildren: 0.07 } } };

// ---------------------------------------------------------------------------
// Workflow guide
// ---------------------------------------------------------------------------
function WorkflowGuide({ totalDocuments, exactDuplicates, similarPairs }: {
  totalDocuments: number;
  exactDuplicates: number;
  similarPairs: number;
}) {
  const hasAiResult = typeof window !== "undefined" && !!localStorage.getItem("pl_ai_last_result");

  const hasUpload   = totalDocuments > 0;
  const hasAnalysis = hasUpload && (exactDuplicates > 0 || similarPairs > 0);
  const hasAi       = hasAiResult;

  const steps = [
    {
      label: "Upload Papers",
      sub: "Add your past exam question papers",
      href: "/upload",
      done: hasUpload,
      active: !hasUpload,
      icon: Upload,
      color: "text-blue-400",
      activeBg: "bg-blue-500/10",
    },
    {
      label: "Run Analysis",
      sub: "Detect duplicates and similar questions",
      href: "/analysis",
      done: hasAnalysis,
      active: hasUpload && !hasAnalysis,
      icon: BrainCircuit,
      color: "text-violet-400",
      activeBg: "bg-violet-500/10",
    },
    {
      label: "AI Analysis",
      sub: "Generate study plans and exam insights",
      href: "/ai-analysis",
      done: hasAi,
      active: hasAnalysis && !hasAi,
      icon: Sparkles,
      color: "text-amber-400",
      activeBg: "bg-amber-500/10",
    },
    {
      label: "Export Report",
      sub: "Download as PDF, Text, or JSON",
      href: "/export",
      done: false,
      active: hasAi,
      icon: Download,
      color: "text-emerald-400",
      activeBg: "bg-emerald-500/10",
    },
  ];

  return (
    <Card className="border-border/50 bg-card/60 shadow-sm">
      <CardContent className="p-4">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-4">
          Your Journey — follow these steps
        </p>
        <div className="flex flex-col sm:flex-row gap-0 sm:gap-0 relative">
          {steps.map((step, i) => {
            const Icon = step.icon;
            const isLast = i === steps.length - 1;
            return (
              <div key={step.label} className="flex sm:flex-col flex-row gap-3 sm:gap-0 flex-1 relative">
                {/* Connector line */}
                {!isLast && (
                  <div className="hidden sm:block absolute top-5 left-[calc(50%+20px)] right-[-calc(50%-20px)] h-px bg-border/60 z-0" style={{ left: "calc(50% + 20px)", right: "calc(-50% + 20px)" }} />
                )}
                {!isLast && (
                  <div className="sm:hidden absolute left-5 top-10 w-px h-[calc(100%-16px)] bg-border/60 z-0" />
                )}

                <Link href={step.active || step.done ? step.href : "#"}>
                  <div className={cn(
                    "relative z-10 flex sm:flex-col flex-row sm:items-center items-start gap-3 p-3 rounded-xl transition-all group",
                    step.active ? "cursor-pointer hover:bg-secondary/60" : step.done ? "opacity-80 cursor-pointer hover:opacity-100" : "opacity-40 cursor-default"
                  )}>
                    {/* Icon circle */}
                    <div className={cn(
                      "w-10 h-10 rounded-full flex items-center justify-center shrink-0 border-2 transition-all",
                      step.done
                        ? "bg-emerald-500/15 border-emerald-500/40"
                        : step.active
                        ? cn(step.activeBg, "border-transparent ring-2 ring-primary/30")
                        : "bg-secondary border-border/40"
                    )}>
                      {step.done ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                      ) : (
                        <Icon className={cn("w-4 h-4", step.active ? step.color : "text-muted-foreground/40")} />
                      )}
                    </div>

                    {/* Text */}
                    <div className="sm:text-center text-left mt-0 sm:mt-2">
                      <p className={cn(
                        "text-xs font-semibold",
                        step.done ? "text-foreground/70" : step.active ? "text-foreground" : "text-muted-foreground/40"
                      )}>
                        {step.done ? "✓ " : step.active ? "→ " : ""}{step.label}
                      </p>
                      <p className={cn(
                        "text-xs mt-0.5 leading-tight",
                        step.active ? "text-muted-foreground" : "text-muted-foreground/40"
                      )}>
                        {step.sub}
                      </p>
                      {step.active && (
                        <span className="inline-flex items-center gap-1 text-xs text-primary font-medium mt-1">
                          Go <ChevronRight className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

function examScorePredict(duplicateRate: number, totalQ: number) {
  if (totalQ === 0) return null;
  return Math.min(95, Math.round(55 + Math.min(40, duplicateRate * 200)));
}

export default function Dashboard() {
  const { isAuthenticated } = useAuth();
  const { data: stats, isLoading: statsLoading } = useGetDashboardStats({
    query: { queryKey: getGetDashboardStatsQueryKey(), enabled: isAuthenticated },
  });
  const { data: activities, isLoading: activityLoading } = useGetRecentActivity({
    query: { queryKey: getGetRecentActivityQueryKey(), enabled: isAuthenticated },
  });

  const hasData = !statsLoading && (stats?.totalDocuments ?? 0) > 0;
  const predictedScore = examScorePredict(stats?.duplicateRate ?? 0, stats?.totalQuestions ?? 0);

  const activityIcon = (type: string) => {
    switch (type) {
      case "upload": return <Upload className="w-3.5 h-3.5 text-blue-500" />;
      case "processing": return <Activity className="w-3.5 h-3.5 text-amber-500" />;
      case "analysis": return <BrainCircuit className="w-3.5 h-3.5 text-violet-500" />;
      case "export": return <Download className="w-3.5 h-3.5 text-emerald-500" />;
      default: return <AlertCircle className="w-3.5 h-3.5 text-muted-foreground" />;
    }
  };

  return (
    <Layout>
      <motion.div initial="hidden" animate="visible" variants={stagger} className="space-y-7">

        {/* Hero */}
        <motion.div variants={fadeUp} custom={0} className="relative rounded-2xl overflow-hidden border border-border/50 p-6 md:p-8 bg-card shadow-sm">
          <div className="absolute inset-0 gradient-bg pointer-events-none" />
          <div className="absolute top-0 right-0 w-56 h-56 bg-primary/6 rounded-full blur-3xl pointer-events-none" />
          <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div>
              <p className="text-sm text-muted-foreground mb-1">Welcome back 👋</p>
              <h1 className="text-2xl md:text-3xl font-bold tracking-tight">
                Ready to crack your exams? 🚀
              </h1>
              <p className="text-sm text-muted-foreground mt-1.5">
                {hasData
                  ? `${stats!.totalDocuments} papers analyzed · ${stats!.totalQuestions} questions extracted`
                  : "Upload your first paper to unlock insights."}
              </p>
            </div>
            <div className="flex gap-3 shrink-0">
              <Link href="/upload">
                <Button className="gap-2 shadow-sm">
                  <Upload className="w-4 h-4" /> Upload Papers
                </Button>
              </Link>
              <Link href="/ai-analysis">
                <Button variant="outline" className="gap-2 border-border/50">
                  <BrainCircuit className="w-4 h-4" /> AI Analysis
                </Button>
              </Link>
            </div>
          </div>
        </motion.div>

        {/* Workflow guide */}
        <motion.div variants={fadeUp} custom={0.5}>
          <WorkflowGuide
            totalDocuments={stats?.totalDocuments ?? 0}
            exactDuplicates={stats?.exactDuplicates ?? 0}
            similarPairs={stats?.similarPairs ?? 0}
          />
        </motion.div>

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard icon={FileText} iconColor="text-blue-500" iconBg="bg-blue-500/10" label="Papers Analyzed" value={stats?.totalDocuments} loading={statsLoading} sub={`${stats?.documentsThisMonth ?? 0} this month`} delay={0} />
          <StatCard icon={Search} iconColor="text-violet-500" iconBg="bg-violet-500/10" label="Questions Extracted" value={stats?.totalQuestions} loading={statsLoading} sub="Across all papers" delay={1} />
          <StatCard icon={Copy} iconColor="text-red-500" iconBg="bg-red-500/10" label="Exact Duplicates" value={stats?.exactDuplicates} loading={statsLoading} sub="Identical questions" delay={2} />
          <StatCard icon={Layers} iconColor="text-amber-500" iconBg="bg-amber-500/10" label="Similar Pairs" value={stats?.similarPairs} loading={statsLoading} sub="High similarity" delay={3} />
        </div>

        {/* Insights + Activity */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* Smart Insights */}
          <div className="lg:col-span-2 space-y-3">
            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Smart Insights</h2>

            {statsLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map(i => <Skeleton key={i} className="h-14 rounded-xl" />)}
              </div>
            ) : !hasData ? (
              <EmptyState />
            ) : (
              <div className="space-y-2.5">
                {predictedScore && (
                  <InsightCard
                    icon={<Target className="w-4 h-4 text-emerald-500" />}
                    iconBg="bg-emerald-500/10"
                    title="Exam Score Predictor"
                    sub={`Based on ${stats!.exactDuplicates} repeated questions found across your papers`}
                    right={
                      <div className="text-right shrink-0">
                        <p className="text-xl font-bold text-emerald-500 tabular-nums">{predictedScore}%</p>
                        <p className="text-xs text-muted-foreground">est. boost</p>
                      </div>
                    }
                  />
                )}

                {(stats?.exactDuplicates ?? 0) > 0 && (
                  <InsightCard
                    icon={<Flame className="w-4 h-4 text-red-500" />}
                    iconBg="bg-red-500/10"
                    title={`${stats!.exactDuplicates} question${stats!.exactDuplicates === 1 ? "" : "s"} appear in multiple papers`}
                    sub="These are high-priority topics — study them first before your exam"
                  />
                )}

                <InsightCard
                  icon={<Activity className="w-4 h-4 text-blue-500" />}
                  iconBg="bg-blue-500/10"
                  title={
                    stats!.totalDocuments === stats!.processedDocuments
                      ? "All papers fully processed"
                      : `${(stats!.totalDocuments ?? 0) - (stats!.processedDocuments ?? 0)} paper${(stats!.totalDocuments - stats!.processedDocuments) === 1 ? "" : "s"} still processing`
                  }
                  sub={`${stats!.processedDocuments ?? 0} of ${stats!.totalDocuments ?? 0} documents ready`}
                  right={
                    <div className="w-20 shrink-0">
                      <Progress
                        value={stats!.totalDocuments ? Math.round(((stats!.processedDocuments ?? 0) / stats!.totalDocuments) * 100) : 0}
                        className="h-1.5"
                      />
                    </div>
                  }
                />

                <InsightCard
                  icon={<TrendingUp className="w-4 h-4 text-violet-500" />}
                  iconBg="bg-violet-500/10"
                  title={`Redundancy rate: ${stats!.duplicateRate ? (stats!.duplicateRate * 100).toFixed(1) : 0}%`}
                  sub={
                    (stats?.duplicateRate ?? 0) > 0.3
                      ? "High overlap — these topics appear frequently in past exams"
                      : "Low overlap — diverse question bank across papers"
                  }
                />
              </div>
            )}

            {/* Quick actions */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <Link href="/analysis">
                <QuickAction icon={<BrainCircuit className="w-4 h-4 text-violet-500" />} label="Run Analysis" sub="Find duplicates" />
              </Link>
              <Link href="/export">
                <QuickAction icon={<Download className="w-4 h-4 text-emerald-500" />} label="Export Report" sub="PDF, CSV, JSON" />
              </Link>
            </div>
          </div>

          {/* Recent Activity */}
          <div className="space-y-3">
            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Recent Activity</h2>
            <Card className="border-border/50 shadow-sm">
              <CardContent className="p-3">
                {activityLoading ? (
                  <div className="space-y-2">
                    {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-9 rounded-lg" />)}
                  </div>
                ) : activities && activities.length > 0 ? (
                  <AnimatePresence>
                    {activities.slice(0, 6).map((a, i) => (
                      <motion.div
                        key={a.id}
                        initial={{ opacity: 0, x: 8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: i * 0.05 }}
                        className="flex items-start gap-2.5 p-2 rounded-lg hover:bg-secondary/40 transition-colors"
                      >
                        <div className="p-1.5 rounded-md bg-secondary mt-0.5 shrink-0">
                          {activityIcon(a.type)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-medium line-clamp-1">{a.message}</p>
                          {a.documentName && <p className="text-xs text-muted-foreground truncate">{a.documentName}</p>}
                          <time className="text-xs text-muted-foreground/60">
                            {formatDistanceToNow(new Date(a.createdAt), { addSuffix: true })}
                          </time>
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                ) : (
                  <div className="flex flex-col items-center justify-center py-8 text-center gap-2">
                    <Activity className="w-6 h-6 text-muted-foreground/25" />
                    <p className="text-xs text-muted-foreground">No activity yet</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>

      </motion.div>
    </Layout>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------
function StatCard({ icon: Icon, iconColor, iconBg, label, value, loading, sub, delay }: {
  icon: React.ComponentType<{ className?: string }>; iconColor: string; iconBg: string;
  label: string; value?: number; loading: boolean; sub?: string; delay: number;
}) {
  const count = useAnimatedCounter(value ?? 0, 1000, delay * 120 + 200);
  return (
    <motion.div variants={fadeUp} custom={delay}>
      <Card className="border-border/50 shadow-sm hover:border-border transition-colors">
        <CardContent className="p-4">
          <div className={cn("inline-flex p-2 rounded-lg mb-3", iconBg)}>
            <Icon className={cn("w-4 h-4", iconColor)} />
          </div>
          {loading ? (
            <Skeleton className="h-7 w-14 mb-1" />
          ) : (
            <p className="text-2xl font-bold tracking-tight tabular-nums">{count.toLocaleString()}</p>
          )}
          <p className="text-xs font-medium text-foreground/80 mt-0.5">{label}</p>
          {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
        </CardContent>
      </Card>
    </motion.div>
  );
}

function InsightCard({ icon, iconBg, title, sub, right }: {
  icon: React.ReactNode; iconBg: string; title: string; sub?: string; right?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 p-4 rounded-xl border border-border/50 bg-card hover:border-border hover:shadow-sm transition-all">
      <div className={cn("p-2 rounded-lg shrink-0", iconBg)}>{icon}</div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold leading-snug">{title}</p>
        {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

function QuickAction({ icon, label, sub }: { icon: React.ReactNode; label: string; sub: string }) {
  return (
    <div className="flex items-center gap-3 p-3.5 rounded-xl border border-border/50 bg-card hover:bg-secondary/30 hover:border-border hover:shadow-sm transition-all cursor-pointer group">
      <div className="p-2 rounded-lg bg-secondary shrink-0">{icon}</div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold">{label}</p>
        <p className="text-xs text-muted-foreground">{sub}</p>
      </div>
      <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:translate-x-0.5 group-hover:text-foreground transition-all" />
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-12 rounded-2xl border border-dashed border-border/50 text-center">
      <div className="text-4xl mb-3">🚀</div>
      <h3 className="text-sm font-semibold">Upload your first paper to unlock insights</h3>
      <p className="text-xs text-muted-foreground mt-1.5 max-w-xs">
        PaperLens will find repeated questions, measure overlap, and predict which topics matter most.
      </p>
      <Link href="/upload">
        <Button className="mt-4 gap-2" size="sm">
          <Upload className="w-3.5 h-3.5" /> Upload Now
        </Button>
      </Link>
    </div>
  );
}
