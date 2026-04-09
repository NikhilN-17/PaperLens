import { Router, type IRouter } from "express";
import { eq, sql } from "drizzle-orm";
import { db, documentsTable, questionsTable, similarityResultsTable } from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";

const router: IRouter = Router();

router.get("/analytics", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;

  // All documents for this user
  const docs = await db
    .select()
    .from(documentsTable)
    .where(eq(documentsTable.userId, userId))
    .orderBy(documentsTable.createdAt);

  const userDocIds = docs.map((d) => d.id);

  // All questions
  let questions: Array<{ id: number; documentId: number; text: string; createdAt: Date }> = [];
  if (userDocIds.length > 0) {
    questions = await db
      .select({ id: questionsTable.id, documentId: questionsTable.documentId, text: questionsTable.text, createdAt: questionsTable.createdAt })
      .from(questionsTable)
      .where(sql`${questionsTable.documentId} = ANY(ARRAY[${sql.raw(userDocIds.join(","))}]::int[])`);
  }

  // Similarity results
  const simResults = await db
    .select()
    .from(similarityResultsTable)
    .where(eq(similarityResultsTable.userId, userId));

  // ── Upload activity over time (last 30 days, by day) ─────────────────────
  const now = new Date();
  const thirtyDaysAgo = new Date(now);
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 29);

  const uploadsByDay: Record<string, number> = {};
  for (let i = 0; i < 30; i++) {
    const d = new Date(thirtyDaysAgo);
    d.setDate(d.getDate() + i);
    const key = d.toISOString().slice(0, 10); // YYYY-MM-DD
    uploadsByDay[key] = 0;
  }
  for (const doc of docs) {
    const key = doc.createdAt.toISOString().slice(0, 10);
    if (key in uploadsByDay) uploadsByDay[key]++;
  }
  const uploadActivity = Object.entries(uploadsByDay).map(([date, count]) => ({
    date,
    label: new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    uploads: count,
  }));

  // ── Frequency distribution ────────────────────────────────────────────────
  const inGroupIds = new Set(simResults.flatMap((r) => [r.questionId1, r.questionId2]));
  const exactIds = new Set(
    simResults.filter((r) => r.type === "exact").flatMap((r) => [r.questionId1, r.questionId2])
  );
  const highCount = exactIds.size;
  const mediumCount = inGroupIds.size - highCount;
  const lowCount = Math.max(0, questions.length - inGroupIds.size);

  const frequencyDistribution = [
    { name: "High Repeat", value: highCount, color: "#f87171" },
    { name: "Medium", value: mediumCount, color: "#fbbf24" },
    { name: "Unique / Low", value: lowCount, color: "#34d399" },
  ].filter((d) => d.value > 0);

  // ── Top repeated question groups (bar chart) ──────────────────────────────
  // Build group adjacency
  const adjacency: Record<number, Set<number>> = {};
  for (const r of simResults) {
    if (!adjacency[r.questionId1]) adjacency[r.questionId1] = new Set();
    if (!adjacency[r.questionId2]) adjacency[r.questionId2] = new Set();
    adjacency[r.questionId1].add(r.questionId2);
    adjacency[r.questionId2].add(r.questionId1);
  }

  const visited = new Set<number>();
  const questionGroups: Array<{ ids: number[]; type: string; size: number }> = [];

  for (const r of simResults) {
    if (visited.has(r.questionId1) && visited.has(r.questionId2)) continue;
    const groupIds = new Set<number>();
    const stack = [r.questionId1, r.questionId2];
    while (stack.length > 0) {
      const curr = stack.pop()!;
      if (groupIds.has(curr)) continue;
      groupIds.add(curr);
      visited.add(curr);
      for (const nb of adjacency[curr] ?? []) {
        if (!groupIds.has(nb)) stack.push(nb);
      }
    }
    questionGroups.push({ ids: Array.from(groupIds), type: r.type, size: groupIds.size });
  }

  const questionMap: Record<number, { text: string; documentId: number }> = {};
  for (const q of questions) questionMap[q.id] = { text: q.text, documentId: q.documentId };

  const docNameMap: Record<number, string> = {};
  for (const d of docs) docNameMap[d.id] = d.name;

  const topRepeated = questionGroups
    .sort((a, b) => b.size - a.size)
    .slice(0, 8)
    .map((g, i) => {
      const q = questionMap[g.ids[0]];
      const label = q ? q.text.slice(0, 55) + (q.text.length > 55 ? "…" : "") : `Group ${i + 1}`;
      return {
        id: i + 1,
        label,
        count: g.size,
        type: g.type,
      };
    });

  // ── Questions per document ────────────────────────────────────────────────
  const qPerDoc = docs.map((d) => ({
    name: d.name.length > 30 ? d.name.slice(0, 30) + "…" : d.name,
    questions: questions.filter((q) => q.documentId === d.id).length,
    status: d.status,
  }));

  // ── Insights ──────────────────────────────────────────────────────────────
  const highProbTopics = topRepeated
    .filter((g) => g.type === "exact")
    .slice(0, 3)
    .map((g) => g.label);

  const rareTopics = questions
    .filter((q) => !inGroupIds.has(q.id))
    .slice(0, 3)
    .map((q) => q.text.slice(0, 80));

  // Find the document that contributes the most questions to similarity groups
  // (i.e., the paper with the highest repetition overlap across all papers)
  const mostFrequentDoc = docs
    .map((d) => {
      const docQIds = new Set(questions.filter((q) => q.documentId === d.id).map((q) => q.id));
      const repeatedInDoc = Array.from(docQIds).filter((id) => inGroupIds.has(id)).length;
      return { name: d.name, count: repeatedInDoc };
    })
    .filter((d) => d.count > 0)
    .sort((a, b) => b.count - a.count)[0] ?? null;

  res.json({
    uploadActivity,
    frequencyDistribution,
    topRepeated,
    qPerDoc,
    insights: {
      highProbTopics,
      rareTopics,
      mostFrequentDoc: mostFrequentDoc ?? null,
    },
    summary: {
      totalDocuments: docs.length,
      totalQuestions: questions.length,
      uniqueQuestions: lowCount,
      repeatedQuestions: inGroupIds.size,
      exactDuplicates: exactIds.size / 2,
    },
  });
});

export default router;
