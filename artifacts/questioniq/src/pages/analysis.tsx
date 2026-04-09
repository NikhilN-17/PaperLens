import { useEffect, useState } from "react";
import { Layout } from "@/components/layout";
import { useAuth } from "@/hooks/useAuth";
import {
  useGetSimilarityGroups, getGetSimilarityGroupsQueryKey,
  useRunAnalysis, useListDocuments, getListDocumentsQueryKey,
} from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { BrainCircuit, RefreshCw, Copy, Layers, ChevronRight, AlertTriangle, UploadCloud } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";
import { useLocation } from "wouter";

const THRESHOLD = 0.60;

const stagger = { visible: { transition: { staggerChildren: 0.06 } } };
const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.35 } },
};

function groupMeta(type: string, similarity: number) {
  if (type === "exact") {
    return {
      bar: "border-l-red-500",
      bg: "bg-red-500/5",
      icon: <Copy className="w-4 h-4 text-red-400" />,
      badge: "bg-red-500/15 text-red-400 border-red-500/30",
      label: "Exact repeat",
      tip: "This question appeared word-for-word in multiple papers.",
    };
  }
  if (similarity >= 0.80) {
    return {
      bar: "border-l-amber-500",
      bg: "bg-amber-500/5",
      icon: <Layers className="w-4 h-4 text-amber-400" />,
      badge: "bg-amber-500/15 text-amber-400 border-amber-500/30",
      label: "Very similar",
      tip: "Same question asked with slightly different wording.",
    };
  }
  return {
    bar: "border-l-green-500",
    bg: "bg-green-500/5",
    icon: <Layers className="w-4 h-4 text-green-400" />,
    badge: "bg-green-500/15 text-green-400 border-green-500/30",
    label: "Similar topic",
    tip: "Same concept tested with different phrasing.",
  };
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export default function Analysis() {
  const [hasScanned, setHasScanned] = useState(false);
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { isAuthenticated } = useAuth();

  const { data: documents } = useListDocuments({
    query: { queryKey: getListDocumentsQueryKey(), enabled: isAuthenticated },
  });

  const { data: groups, isLoading } = useGetSimilarityGroups(
    { minSimilarity: THRESHOLD, type: "all" },
    { query: { queryKey: getGetSimilarityGroupsQueryKey({ minSimilarity: THRESHOLD, type: "all" }), enabled: isAuthenticated } }
  );

  const runAnalysis = useRunAnalysis();

  const processedDocsCount = documents?.filter((d) => d.status === "completed").length || 0;
  const hasEnoughDocs = processedDocsCount >= 1;

  // Auto-scan when page loads and user has documents
  useEffect(() => {
    if (hasEnoughDocs && !hasScanned && !runAnalysis.isPending && isAuthenticated) {
      handleScan();
    }
  }, [hasEnoughDocs, isAuthenticated]);

  const handleScan = async () => {
    try {
      await runAnalysis.mutateAsync({ data: { threshold: THRESHOLD } });
      setHasScanned(true);
      queryClient.invalidateQueries({
        queryKey: getGetSimilarityGroupsQueryKey({ minSimilarity: THRESHOLD, type: "all" }),
      });
    } catch (error: any) {
      toast({ title: "Scan failed", description: error?.message, variant: "destructive" });
    }
  };

  const isScanning = runAnalysis.isPending || isLoading;
  const exactCount = groups?.filter((g) => g.type === "exact").length ?? 0;
  const similarCount = groups?.filter((g) => g.type !== "exact").length ?? 0;

  return (
    <Layout backHref="/dashboard" backLabel="Dashboard">
      <motion.div initial="hidden" animate="visible" variants={stagger} className="space-y-6">

        {/* Header */}
        <motion.div variants={fadeUp} className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-violet-500/15">
              <BrainCircuit className="w-6 h-6 text-violet-400" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Repeated Questions</h1>
              <p className="text-sm text-muted-foreground">Questions that appeared across multiple exam papers</p>
            </div>
          </div>
          {hasEnoughDocs && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleScan}
              disabled={isScanning}
              className="gap-2 text-xs"
            >
              <RefreshCw className={cn("w-3.5 h-3.5", isScanning && "animate-spin")} />
              {isScanning ? "Scanning…" : "Refresh"}
            </Button>
          )}
        </motion.div>

        {/* No documents yet */}
        {!hasEnoughDocs && !isLoading && (
          <motion.div variants={fadeUp}>
            <Card className="border-amber-500/20 bg-amber-500/5">
              <CardContent className="p-5 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
                <div className="flex-1 space-y-1">
                  <p className="text-sm font-medium text-foreground">No papers uploaded yet</p>
                  <p className="text-xs text-muted-foreground">Upload your past exam papers and we'll automatically find repeated questions.</p>
                </div>
                <Button size="sm" className="gap-2 shrink-0" onClick={() => setLocation("/upload")}>
                  <UploadCloud className="w-3.5 h-3.5" />
                  Upload Papers
                </Button>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* Summary pills — only when there are results */}
        {(groups?.length ?? 0) > 0 && (
          <motion.div variants={fadeUp} className="flex flex-wrap gap-2">
            <div className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-secondary/60 text-foreground/80 font-medium">
              <span className="w-2 h-2 rounded-full bg-muted-foreground/40 inline-block" />
              {groups!.length} question group{groups!.length !== 1 ? "s" : ""} found
            </div>
            {exactCount > 0 && (
              <div className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-red-500/10 text-red-400 font-medium border border-red-500/20">
                🔴 {exactCount} exact repeat{exactCount !== 1 ? "s" : ""}
              </div>
            )}
            {similarCount > 0 && (
              <div className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-amber-500/10 text-amber-400 font-medium border border-amber-500/20">
                🟡 {similarCount} similar pair{similarCount !== 1 ? "s" : ""}
              </div>
            )}
          </motion.div>
        )}

        {/* Results */}
        <motion.div variants={fadeUp}>
          {isScanning ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <Card key={i} className="border-border/50">
                  <CardContent className="p-4 space-y-2">
                    <Skeleton className="h-4 w-1/4" />
                    <Skeleton className="h-3 w-3/4" />
                    <Skeleton className="h-3 w-1/2" />
                  </CardContent>
                </Card>
              ))}
              <p className="text-xs text-muted-foreground text-center pt-2 animate-pulse">
                Scanning your papers for repeated questions…
              </p>
            </div>
          ) : groups && groups.length > 0 ? (
            <AnimatePresence>
              <motion.div
                initial="hidden"
                animate="visible"
                variants={{ visible: { transition: { staggerChildren: 0.05 } } }}
                className="space-y-3"
              >
                {groups.map((group, idx) => (
                  <motion.div key={group.id ?? idx} variants={fadeUp}>
                    <GroupCard group={group} />
                  </motion.div>
                ))}
              </motion.div>
            </AnimatePresence>
          ) : hasScanned ? (
            <div className="flex flex-col items-center justify-center py-20 text-center rounded-2xl border border-dashed border-border/50">
              <div className="text-5xl mb-4">🎉</div>
              <h3 className="text-base font-semibold">No repeated questions found</h3>
              <p className="text-sm text-muted-foreground mt-1.5 max-w-xs">
                All questions across your papers appear to be unique. Upload more years of papers to compare.
              </p>
            </div>
          ) : hasEnoughDocs ? (
            <div className="flex flex-col items-center justify-center py-20 text-center rounded-2xl border border-dashed border-border/50">
              <div className="text-5xl mb-4">🔍</div>
              <h3 className="text-base font-semibold">Getting your results…</h3>
              <p className="text-sm text-muted-foreground mt-1.5 max-w-xs">
                Hold on while we scan your papers.
              </p>
            </div>
          ) : null}
        </motion.div>

      </motion.div>
    </Layout>
  );
}

// ---------------------------------------------------------------------------
// Group card — simplified
// ---------------------------------------------------------------------------
function GroupCard({ group }: { group: any }) {
  const [open, setOpen] = useState(false);
  const count = group.questions?.length ?? 0;
  const meta = groupMeta(group.type, group.similarity ?? 0);

  return (
    <Card className={cn("border-border/50 shadow-sm overflow-hidden border-l-4", meta.bar)}>
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger asChild>
          <div className="p-4 flex items-center justify-between cursor-pointer hover:bg-secondary/20 transition-colors gap-3">
            <div className={cn("p-2 rounded-lg shrink-0", meta.bg)}>
              {meta.icon}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap mb-0.5">
                <span className={cn("text-xs px-2 py-0.5 rounded-full border font-medium", meta.badge)}>
                  {meta.label}
                </span>
                <Badge variant="secondary" className="text-xs">
                  appeared in {count} paper{count !== 1 ? "s" : ""}
                </Badge>
              </div>
              <p className="text-sm text-foreground/80 line-clamp-2 leading-snug">
                {group.questions?.[0]?.text}
              </p>
            </div>
            <motion.div animate={{ rotate: open ? 90 : 0 }} transition={{ duration: 0.2 }} className="shrink-0">
              <ChevronRight className="w-4 h-4 text-muted-foreground" />
            </motion.div>
          </div>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.2 }}
            className="px-4 pb-4 border-t border-border/30"
          >
            <p className="text-xs text-muted-foreground mt-3 mb-3">{meta.tip}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {group.questions?.map((q: any) => (
                <div key={q.id} className={cn("bg-background/80 border rounded-xl p-4 shadow-sm border-l-2", meta.bar)}>
                  <div className="flex justify-between items-center mb-2 gap-2">
                    <Badge variant="outline" className="bg-primary/5 text-primary border-primary/15 text-xs">
                      {q.documentName}
                    </Badge>
                    {q.questionNumber && (
                      <Badge variant="secondary" className="text-xs shrink-0">Q{q.questionNumber}</Badge>
                    )}
                  </div>
                  <p className="text-sm leading-relaxed">{q.text}</p>
                </div>
              ))}
            </div>
          </motion.div>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
