import { Router, type IRouter } from "express";
import { eq, sql, inArray } from "drizzle-orm";
import { db, questionsTable, documentsTable, similarityResultsTable } from "@workspace/db";
import { RunAnalysisBody, GetSimilarityGroupsQueryParams } from "@workspace/api-zod";
import { requireAuth } from "../middlewares/requireAuth";
import { computeSimilarityMatrix } from "../lib/similarity";
import { logger } from "../lib/logger";

const router: IRouter = Router();

router.post("/analysis/run", requireAuth, async (req, res): Promise<void> => {
  const parsed = RunAnalysisBody.safeParse(req.body);
  const threshold = parsed.success && parsed.data.threshold != null ? parsed.data.threshold : 0.60;

  const userDocs = await db
    .select({ id: documentsTable.id, name: documentsTable.name })
    .from(documentsTable)
    .where(eq(documentsTable.userId, req.userId!));

  let targetDocIds = userDocs.map((d) => d.id);
  if (parsed.success && parsed.data.documentIds && parsed.data.documentIds.length > 0) {
    targetDocIds = targetDocIds.filter((id) => parsed.data.documentIds!.includes(id));
  }

  const docNameMap: Record<number, string> = {};
  for (const d of userDocs) docNameMap[d.id] = d.name;

  if (targetDocIds.length === 0) {
    res.json({ totalQuestions: 0, exactDuplicates: 0, similarQuestions: 0, uniqueQuestions: 0, groups: [] });
    return;
  }

  const questions = await db
    .select()
    .from(questionsTable)
    .where(sql`${questionsTable.documentId} = ANY(ARRAY[${sql.raw(targetDocIds.join(","))}]::int[])`);

  if (questions.length === 0) {
    res.json({ totalQuestions: 0, exactDuplicates: 0, similarQuestions: 0, uniqueQuestions: 0, groups: [] });
    return;
  }

  const pairs = computeSimilarityMatrix(
    questions.map((q) => ({ id: q.id, text: q.text })),
    threshold
  );

  await db.delete(similarityResultsTable).where(eq(similarityResultsTable.userId, req.userId!));

  if (pairs.length > 0) {
    await db.insert(similarityResultsTable).values(
      pairs.map((p) => ({
        questionId1: p.questionId1,
        questionId2: p.questionId2,
        similarity: p.similarity,
        type: p.type,
        userId: req.userId!,
      }))
    );
  }

  const groups = buildGroups(pairs, questions, docNameMap);
  const questionIdsInGroups = new Set(groups.flatMap((g) => g.questions.map((q: { id: number }) => q.id)));
  const exactDuplicates = groups.filter((g) => g.type === "exact").length;
  const similarQuestions = groups.filter((g) => g.type === "similar").length;
  const uniqueQuestions = questions.length - questionIdsInGroups.size;

  res.json({
    totalQuestions: questions.length,
    exactDuplicates,
    similarQuestions,
    uniqueQuestions,
    groups,
  });
});

router.get("/analysis/groups", requireAuth, async (req, res): Promise<void> => {
  const params = GetSimilarityGroupsQueryParams.safeParse(req.query);
  const minSimilarity = params.success && params.data.minSimilarity != null ? params.data.minSimilarity : 0.8;
  const typeFilter = params.success ? params.data.type : "all";

  const results = await db
    .select()
    .from(similarityResultsTable)
    .where(eq(similarityResultsTable.userId, req.userId!));

  const filteredResults = results.filter((r) => {
    const simOk = r.similarity >= minSimilarity;
    const typeOk = !typeFilter || typeFilter === "all" || r.type === typeFilter;
    return simOk && typeOk;
  });

  if (filteredResults.length === 0) {
    res.json([]);
    return;
  }

  const allQuestionIds = [
    ...new Set(filteredResults.flatMap((r) => [r.questionId1, r.questionId2])),
  ];

  const questions = await db
    .select()
    .from(questionsTable)
    .where(sql`${questionsTable.id} = ANY(ARRAY[${sql.raw(allQuestionIds.join(","))}]::int[])`);

  const userDocs = await db
    .select({ id: documentsTable.id, name: documentsTable.name })
    .from(documentsTable)
    .where(eq(documentsTable.userId, req.userId!));

  const docNameMap: Record<number, string> = {};
  for (const d of userDocs) docNameMap[d.id] = d.name;

  const questionMap: Record<number, typeof questions[0]> = {};
  for (const q of questions) questionMap[q.id] = q;

  const pairs = filteredResults.map((r) => ({
    questionId1: r.questionId1,
    questionId2: r.questionId2,
    similarity: r.similarity,
    type: r.type as "exact" | "similar",
  }));

  const groups = buildGroups(pairs, questions, docNameMap);

  res.json(groups);
});

function buildGroups(
  pairs: Array<{ questionId1: number; questionId2: number; similarity: number; type: "exact" | "similar" }>,
  questions: Array<{ id: number; documentId: number; text: string; questionNumber?: number | null; pageNumber?: number | null; marks?: number | null; createdAt: Date }>,
  docNameMap: Record<number, string>
): Array<{
  id: string;
  type: "exact" | "similar";
  similarity: number;
  questions: Array<{ id: number; documentId: number; documentName: string; text: string; questionNumber?: number | null; pageNumber?: number | null; marks?: number | null; createdAt: Date }>;
}> {
  const questionMap: Record<number, typeof questions[0]> = {};
  for (const q of questions) questionMap[q.id] = q;

  const adjacency: Record<number, Set<number>> = {};
  const pairMap: Record<string, { similarity: number; type: "exact" | "similar" }> = {};

  for (const pair of pairs) {
    if (!adjacency[pair.questionId1]) adjacency[pair.questionId1] = new Set();
    if (!adjacency[pair.questionId2]) adjacency[pair.questionId2] = new Set();
    adjacency[pair.questionId1].add(pair.questionId2);
    adjacency[pair.questionId2].add(pair.questionId1);
    const key = `${Math.min(pair.questionId1, pair.questionId2)}-${Math.max(pair.questionId1, pair.questionId2)}`;
    pairMap[key] = { similarity: pair.similarity, type: pair.type };
  }

  const visited = new Set<number>();
  const groups: Array<{
    id: string;
    type: "exact" | "similar";
    similarity: number;
    questions: Array<{ id: number; documentId: number; documentName: string; text: string; questionNumber?: number | null; pageNumber?: number | null; marks?: number | null; createdAt: Date }>;
  }> = [];
  let groupIdx = 0;

  for (const pair of pairs) {
    const ids = [pair.questionId1, pair.questionId2].filter((id) => !visited.has(id));
    if (ids.length === 0 && visited.has(pair.questionId1) && visited.has(pair.questionId2)) continue;

    const groupIds = new Set<number>();
    const stack = [pair.questionId1, pair.questionId2];
    while (stack.length > 0) {
      const curr = stack.pop()!;
      if (groupIds.has(curr)) continue;
      groupIds.add(curr);
      visited.add(curr);
      for (const neighbor of adjacency[curr] ?? []) {
        if (!groupIds.has(neighbor)) stack.push(neighbor);
      }
    }

    const groupQuestions = Array.from(groupIds)
      .filter((id) => questionMap[id])
      .map((id) => ({
        ...questionMap[id],
        documentName: docNameMap[questionMap[id].documentId] ?? "Unknown",
      }));

    const groupType = pair.type;
    const groupSim = pair.similarity;

    groups.push({
      id: `group-${++groupIdx}`,
      type: groupType,
      similarity: groupSim,
      questions: groupQuestions,
    });
  }

  return groups;
}

export default router;
