import { lazy, Suspense, useState, useMemo } from "react";
import { Layout } from "@/components/layout";
import { useAuth } from "@/hooks/useAuth";
import { getToken, getApiBaseUrl } from "@/lib/auth";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend, LineChart, Line,
} from "recharts";
import {
  BarChart3, TrendingUp, Layers, Star, AlertTriangle, BookOpen,
  Repeat, Loader2, RefreshCw, Filter, FileText,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { motion } from "framer-motion";

// ─── Types ────────────────────────────────────────────────────────────────────
interface AnalyticsData {
  uploadActivity: Array<{ date: string; label: string; uploads: number }>;
  frequencyDistribution: Array<{ name: string; value: number; color: string }>;
  topRepeated: Array<{ id: number; label: string; count: number; type: string }>;
  qPerDoc: Array<{ name: string; questions: number; status: string }>;
  insights: {
    highProbTopics: string[];
    rareTopics: string[];
    mostFrequentDoc: { name: string; count: number } | null;
  };
  summary: {
    totalDocuments: number;
    totalQuestions: number;
    uniqueQuestions: number;
    repeatedQuestions: number;
    exactDuplicates: number;
  };
}

// ─── Fetch analytics ──────────────────────────────────────────────────────────
async function fetchAnalytics(): Promise<AnalyticsData> {
  const base = getApiBaseUrl();
  const token = getToken();
  const resp = await fetch(`${base}/api/analytics`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!resp.ok) throw new Error("Failed to load analytics");
  return resp.json();
}

// ─── Custom tooltip ───────────────────────────────────────────────────────────
function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-card border border-border rounded-lg px-3 py-2 shadow-lg text-xs">
      <p className="font-semibold text-foreground mb-1">{label}</p>
      {payload.map((p: any, i: number) => (
        <p key={i} style={{ color: p.color ?? p.fill }} className="capitalize">
          {p.name}: <span className="font-bold">{p.value}</span>
        </p>
      ))}
    </div>
  );
}

// ─── Stat card ────────────────────────────────────────────────────────────────
function StatCard({
  label, value, icon: Icon, color, sub,
}: {
  label: string;
  value: number | string;
  icon: React.ElementType;
  color: string;
  sub?: string;
}) {
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
      <Card className="border-border/40 bg-card/60 backdrop-blur-sm hover:shadow-lg transition-shadow">
        <CardContent className="p-5">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">{label}</p>
              <p className="text-3xl font-bold text-foreground mt-1">{value}</p>
              {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
            </div>
            <div className={cn("p-2.5 rounded-xl", color)}>
              <Icon className="w-5 h-5" />
            </div>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
}

// ─── Empty state ──────────────────────────────────────────────────────────────
function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <div className="bg-primary/10 p-5 rounded-2xl mb-5">
        <BarChart3 className="w-10 h-10 text-primary" />
      </div>
      <h3 className="text-xl font-semibold text-foreground mb-2">No data yet</h3>
      <p className="text-muted-foreground text-sm max-w-sm">
        Upload and analyze question papers to see rich analytics, frequency charts, and AI insights here.
      </p>
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function Analytics() {
  const { isAuthenticated } = useAuth();
  const [frequencyFilter, setFrequencyFilter] = useState<"all" | "exact" | "similar">("all");
  const [dateRange, setDateRange] = useState<"7" | "14" | "30">("30");

  const { data, isLoading, isError, refetch, isFetching } = useQuery<AnalyticsData>({
    queryKey: ["analytics"],
    queryFn: fetchAnalytics,
    enabled: isAuthenticated,
    staleTime: 60_000,
  });

  const isEmpty = !data || data.summary.totalDocuments === 0;

  // Filtered upload activity
  const filteredActivity = useMemo(() => {
    if (!data) return [];
    const days = parseInt(dateRange);
    return data.uploadActivity.slice(-days);
  }, [data, dateRange]);

  // Filtered top repeated
  const filteredTopRepeated = useMemo(() => {
    if (!data) return [];
    if (frequencyFilter === "all") return data.topRepeated;
    return data.topRepeated.filter((r) => r.type === frequencyFilter);
  }, [data, frequencyFilter]);

  return (
    <Layout>
      <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2.5">
              <BarChart3 className="w-6 h-6 text-primary" />
              Analytics
            </h1>
            <p className="text-muted-foreground text-sm mt-1">
              Deep insights from your analyzed question papers
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="gap-2 self-start sm:self-auto"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={cn("w-4 h-4", isFetching && "animate-spin")} />
            Refresh
          </Button>
        </div>

        {!isAuthenticated ? (
          <Card className="border-primary/20 bg-primary/5">
            <CardContent className="p-8 flex flex-col items-center text-center gap-4">
              <div className="bg-primary/10 p-4 rounded-2xl">
                <BarChart3 className="w-10 h-10 text-primary" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-foreground">Sign in to view Analytics</h3>
                <p className="text-sm text-muted-foreground mt-1 max-w-sm">
                  Analytics require an account to track your upload history, question frequency, and paper insights.
                </p>
              </div>
              <Button asChild className="gap-2">
                <a href="/login">Sign in or create a free account</a>
              </Button>
            </CardContent>
          </Card>
        ) : isLoading ? (
          <div className="flex items-center justify-center py-32">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : isError ? (
          <Card className="border-red-500/20 bg-red-500/5">
            <CardContent className="p-6 flex items-center gap-3">
              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
              <p className="text-sm text-red-300">Failed to load analytics. Please try again.</p>
              <Button size="sm" variant="outline" className="ml-auto" onClick={() => refetch()}>Retry</Button>
            </CardContent>
          </Card>
        ) : isEmpty ? (
          <EmptyState />
        ) : (
          <>
            {/* ── Stat Cards ───────────────────────────────────── */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <StatCard
                label="Papers Uploaded"
                value={data.summary.totalDocuments}
                icon={FileText}
                color="bg-blue-500/10 text-blue-400"
              />
              <StatCard
                label="Total Questions"
                value={data.summary.totalQuestions}
                icon={BookOpen}
                color="bg-purple-500/10 text-purple-400"
              />
              <StatCard
                label="Unique Questions"
                value={data.summary.uniqueQuestions}
                icon={Star}
                color="bg-emerald-500/10 text-emerald-400"
                sub={`${data.summary.totalQuestions > 0 ? Math.round((data.summary.uniqueQuestions / data.summary.totalQuestions) * 100) : 0}% of total`}
              />
              <StatCard
                label="Repeated Questions"
                value={data.summary.repeatedQuestions}
                icon={Repeat}
                color="bg-amber-500/10 text-amber-400"
                sub={`${data.summary.totalQuestions > 0 ? Math.round((data.summary.repeatedQuestions / data.summary.totalQuestions) * 100) : 0}% repetition rate`}
              />
            </div>

            {/* ── Charts Row 1: Line + Pie ──────────────────────── */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Upload Activity Line Chart */}
              <Card className="lg:col-span-2 border-border/40 bg-card/60 backdrop-blur-sm">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-sm font-semibold flex items-center gap-2">
                        <TrendingUp className="w-4 h-4 text-primary" />
                        Upload Activity
                      </CardTitle>
                      <CardDescription className="text-xs mt-0.5">Papers uploaded over time</CardDescription>
                    </div>
                    <Select value={dateRange} onValueChange={(v: any) => setDateRange(v)}>
                      <SelectTrigger className="h-7 w-20 text-xs border-border/40">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="7">7 days</SelectItem>
                        <SelectItem value="14">14 days</SelectItem>
                        <SelectItem value="30">30 days</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  <Suspense fallback={<div className="h-[200px] flex items-center justify-center"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div>}>
                    <ResponsiveContainer width="100%" height={200}>
                      <LineChart data={filteredActivity} margin={{ top: 8, right: 8, left: -28, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" strokeOpacity={0.4} />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                          tickLine={false}
                          axisLine={false}
                          interval={Math.floor(filteredActivity.length / 5)}
                        />
                        <YAxis
                          tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                          tickLine={false}
                          axisLine={false}
                          allowDecimals={false}
                        />
                        <Tooltip content={<ChartTooltip />} />
                        <Line
                          type="monotone"
                          dataKey="uploads"
                          stroke="hsl(var(--primary))"
                          strokeWidth={2.5}
                          dot={{ r: 3, fill: "hsl(var(--primary))", strokeWidth: 0 }}
                          activeDot={{ r: 5 }}
                          name="Uploads"
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </Suspense>
                </CardContent>
              </Card>

              {/* Frequency Distribution Pie */}
              <Card className="border-border/40 bg-card/60 backdrop-blur-sm">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <Layers className="w-4 h-4 text-primary" />
                    Frequency Distribution
                  </CardTitle>
                  <CardDescription className="text-xs mt-0.5">High / Medium / Unique split</CardDescription>
                </CardHeader>
                <CardContent className="pt-0">
                  {data.frequencyDistribution.length === 0 ? (
                    <div className="h-[200px] flex items-center justify-center text-xs text-muted-foreground">
                      Run analysis to see distribution
                    </div>
                  ) : (
                    <Suspense fallback={<div className="h-[200px] flex items-center justify-center"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div>}>
                      <ResponsiveContainer width="100%" height={200}>
                        <PieChart>
                          <Pie
                            data={data.frequencyDistribution}
                            cx="50%"
                            cy="45%"
                            innerRadius={50}
                            outerRadius={75}
                            paddingAngle={4}
                            dataKey="value"
                          >
                            {data.frequencyDistribution.map((entry, index) => (
                              <Cell key={index} fill={entry.color} stroke="transparent" />
                            ))}
                          </Pie>
                          <Tooltip content={<ChartTooltip />} />
                          <Legend
                            iconType="circle"
                            iconSize={8}
                            wrapperStyle={{ fontSize: "11px", paddingTop: "8px" }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </Suspense>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* ── Charts Row 2: Bar chart ───────────────────────── */}
            <Card className="border-border/40 bg-card/60 backdrop-blur-sm">
              <CardHeader className="pb-2">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                      <BarChart3 className="w-4 h-4 text-primary" />
                      Top Repeated Questions
                    </CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      Most frequently appearing question groups across papers
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Filter className="w-3.5 h-3.5 text-muted-foreground" />
                    <Select value={frequencyFilter} onValueChange={(v: any) => setFrequencyFilter(v)}>
                      <SelectTrigger className="h-7 w-28 text-xs border-border/40">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All types</SelectItem>
                        <SelectItem value="exact">Exact match</SelectItem>
                        <SelectItem value="similar">Similar</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-0">
                {filteredTopRepeated.length === 0 ? (
                  <div className="h-[220px] flex items-center justify-center text-xs text-muted-foreground">
                    {data.topRepeated.length === 0
                      ? "No repeated questions detected yet — run analysis first"
                      : "No results for selected filter"}
                  </div>
                ) : (
                  <Suspense fallback={<div className="h-[220px] flex items-center justify-center"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div>}>
                    <ResponsiveContainer width="100%" height={220}>
                      <BarChart
                        data={filteredTopRepeated}
                        layout="vertical"
                        margin={{ top: 0, right: 12, left: 8, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" strokeOpacity={0.4} />
                        <XAxis
                          type="number"
                          tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                          tickLine={false}
                          axisLine={false}
                          allowDecimals={false}
                        />
                        <YAxis
                          type="category"
                          dataKey="label"
                          width={180}
                          tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip content={<ChartTooltip />} />
                        <Bar dataKey="count" name="Occurrences" radius={[0, 4, 4, 0]}>
                          {filteredTopRepeated.map((entry, index) => (
                            <Cell
                              key={index}
                              fill={entry.type === "exact" ? "#f87171" : "#818cf8"}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </Suspense>
                )}
                <div className="flex items-center gap-4 mt-3 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-red-400 inline-block" />
                    Exact match
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-indigo-400 inline-block" />
                    Similar
                  </span>
                </div>
              </CardContent>
            </Card>

            {/* ── Questions per Document ────────────────────────── */}
            {data.qPerDoc.length > 0 && (
              <Card className="border-border/40 bg-card/60 backdrop-blur-sm">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <FileText className="w-4 h-4 text-primary" />
                    Questions per Paper
                  </CardTitle>
                  <CardDescription className="text-xs">Extraction count by uploaded document</CardDescription>
                </CardHeader>
                <CardContent className="pt-0">
                  <Suspense fallback={<div className="h-[160px] flex items-center justify-center"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div>}>
                    <ResponsiveContainer width="100%" height={160}>
                      <BarChart data={data.qPerDoc} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" strokeOpacity={0.4} />
                        <XAxis
                          dataKey="name"
                          tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <YAxis
                          tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                          tickLine={false}
                          axisLine={false}
                          allowDecimals={false}
                        />
                        <Tooltip content={<ChartTooltip />} />
                        <Bar dataKey="questions" name="Questions" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </Suspense>
                </CardContent>
              </Card>
            )}

            {/* ── Insights Panel ────────────────────────────────── */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* High Probability */}
              <Card className="border-amber-500/20 bg-amber-500/5">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2 text-amber-400">
                    <Star className="w-4 h-4" />
                    High Probability Questions
                  </CardTitle>
                  <CardDescription className="text-xs">Most likely to appear in exams</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 pt-0">
                  {data.insights.highProbTopics.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Run analysis to detect high-probability questions</p>
                  ) : (
                    data.insights.highProbTopics.map((topic, i) => (
                      <div key={i} className="flex gap-2 text-xs">
                        <span className="font-bold text-amber-400 shrink-0">#{i + 1}</span>
                        <span className="text-foreground/80 leading-relaxed">{topic}</span>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              {/* Most Frequent Source */}
              <Card className="border-primary/20 bg-primary/5">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2 text-primary">
                    <BookOpen className="w-4 h-4" />
                    Most Frequent Source
                  </CardTitle>
                  <CardDescription className="text-xs">Paper with the most repeated questions</CardDescription>
                </CardHeader>
                <CardContent className="pt-0">
                  {data.insights.mostFrequentDoc ? (
                    <div className="space-y-2">
                      <p className="text-sm font-medium text-foreground leading-snug">{data.insights.mostFrequentDoc.name}</p>
                      <Badge variant="secondary" className="text-xs">
                        {data.insights.mostFrequentDoc.count} repeated questions
                      </Badge>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">No papers processed yet</p>
                  )}
                </CardContent>
              </Card>

              {/* Rare Topics */}
              <Card className="border-emerald-500/20 bg-emerald-500/5">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2 text-emerald-400">
                    <AlertTriangle className="w-4 h-4" />
                    Rare / Unique Topics
                  </CardTitle>
                  <CardDescription className="text-xs">Questions that appeared only once</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 pt-0">
                  {data.insights.rareTopics.length === 0 ? (
                    <p className="text-xs text-muted-foreground">All questions have duplicates</p>
                  ) : (
                    data.insights.rareTopics.map((topic, i) => (
                      <div key={i} className="flex gap-2 text-xs">
                        <span className="text-emerald-400 shrink-0">✦</span>
                        <span className="text-foreground/80 leading-relaxed">{topic}</span>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}
