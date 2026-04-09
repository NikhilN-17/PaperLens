import { Router, type IRouter } from "express";
import { eq, sql } from "drizzle-orm";
import { db, documentsTable, questionsTable, similarityResultsTable } from "@workspace/db";
import { ExportToPdfBody, ExportToExcelBody } from "@workspace/api-zod";
import { requireAuth } from "../middlewares/requireAuth";
import { logger } from "../lib/logger";

const router: IRouter = Router();

router.post("/export/json", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const parsed = ExportToPdfBody.safeParse(req.body);
  const includeExact = parsed.success && parsed.data.includeExact !== false;
  const includeSimilar = parsed.success && parsed.data.includeSimilar !== false;

  const groups = await getGroupedResults(userId, includeExact, includeSimilar);
  const docs = await db.select().from(documentsTable).where(eq(documentsTable.userId, userId));

  const payload = {
    generated: new Date().toISOString(),
    totalDocuments: docs.length,
    totalGroups: groups.length,
    exactDuplicates: groups.filter((g) => g.type === "exact").length,
    similarPairs: groups.filter((g) => g.type === "similar").length,
    groups: groups.map((g) => ({
      id: g.id,
      type: g.type,
      similarityPercent: Math.round(g.similarity * 100),
      questions: g.questions.map((q) => ({
        id: q.id,
        document: q.documentName,
        questionNumber: q.questionNumber,
        text: q.text,
        marks: q.marks,
      })),
    })),
  };

  res.setHeader("Content-Type", "application/json");
  res.json(payload);
});

router.post("/export/pdf", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const parsed = ExportToPdfBody.safeParse(req.body);
  const includeExact = parsed.success && parsed.data.includeExact !== false;
  const includeSimilar = parsed.success && parsed.data.includeSimilar !== false;

  const groups = await getGroupedResults(userId, includeExact, includeSimilar);
  const docs = await db.select().from(documentsTable).where(eq(documentsTable.userId, userId));

  const lines: string[] = [];
  lines.push("PaperLens Analysis Report");
  lines.push("==========================");
  lines.push(`Generated: ${new Date().toLocaleString()}`);
  lines.push(`Total Documents: ${docs.length}`);
  lines.push("");

  if (groups.length === 0) {
    lines.push("No duplicate or similar questions found.");
  } else {
    lines.push(`Found ${groups.length} group(s) of duplicate/similar questions:`);
    lines.push("");

    for (const g of groups) {
      lines.push(`Group: ${g.type.toUpperCase()} (Similarity: ${Math.round(g.similarity * 100)}%)`);
      lines.push("-".repeat(60));
      for (const q of g.questions) {
        lines.push(`  [${q.documentName}] Q${q.questionNumber ?? "?"}: ${q.text}`);
      }
      lines.push("");
    }
  }

  const content = lines.join("\n");
  const buffer = Buffer.from(content, "utf-8");

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", "attachment; filename=questioniq-report.pdf");
  res.send(buffer);
});

router.post("/export/excel", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const parsed = ExportToExcelBody.safeParse(req.body);
  const includeExact = parsed.success && parsed.data.includeExact !== false;
  const includeSimilar = parsed.success && parsed.data.includeSimilar !== false;

  const groups = await getGroupedResults(userId, includeExact, includeSimilar);
  const docs = await db.select().from(documentsTable).where(eq(documentsTable.userId, userId));

  const csvRows: string[] = [];
  csvRows.push("Group ID,Group Type,Similarity %,Document Name,Question Number,Question Text,Marks");

  for (const g of groups) {
    for (const q of g.questions) {
      const row = [
        g.id,
        g.type,
        Math.round(g.similarity * 100).toString(),
        `"${q.documentName}"`,
        q.questionNumber?.toString() ?? "",
        `"${q.text.replace(/"/g, '""')}"`,
        q.marks?.toString() ?? "",
      ].join(",");
      csvRows.push(row);
    }
  }

  const csvContent = csvRows.join("\n");
  const buffer = Buffer.from(csvContent, "utf-8");

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", "attachment; filename=questioniq-analysis.xlsx");
  res.send(buffer);
});

async function getGroupedResults(
  userId: number,
  includeExact: boolean,
  includeSimilar: boolean
) {
  const simResults = await db
    .select()
    .from(similarityResultsTable)
    .where(eq(similarityResultsTable.userId, userId));

  const filtered = simResults.filter((r) => {
    if (r.type === "exact" && !includeExact) return false;
    if (r.type === "similar" && !includeSimilar) return false;
    return true;
  });

  if (filtered.length === 0) return [];

  const allQuestionIds = [...new Set(filtered.flatMap((r) => [r.questionId1, r.questionId2]))];

  const questions = await db
    .select()
    .from(questionsTable)
    .where(sql`${questionsTable.id} = ANY(ARRAY[${sql.raw(allQuestionIds.join(","))}]::int[])`);

  const userDocs = await db
    .select({ id: documentsTable.id, name: documentsTable.name })
    .from(documentsTable)
    .where(eq(documentsTable.userId, userId));

  const docNameMap: Record<number, string> = {};
  for (const d of userDocs) docNameMap[d.id] = d.name;

  const questionMap: Record<number, typeof questions[0]> = {};
  for (const q of questions) questionMap[q.id] = q;

  const groups: Array<{
    id: string;
    type: string;
    similarity: number;
    questions: Array<{
      id: number;
      documentName: string;
      text: string;
      questionNumber?: number | null;
      marks?: number | null;
    }>;
  }> = [];

  const visited = new Set<number>();
  let idx = 0;

  for (const pair of filtered) {
    if (visited.has(pair.questionId1) && visited.has(pair.questionId2)) continue;

    const groupIds = new Set([pair.questionId1, pair.questionId2]);
    visited.add(pair.questionId1);
    visited.add(pair.questionId2);

    const groupQuestions = Array.from(groupIds)
      .filter((id) => questionMap[id])
      .map((id) => ({
        ...questionMap[id],
        documentName: docNameMap[questionMap[id].documentId] ?? "Unknown",
      }));

    groups.push({
      id: `group-${++idx}`,
      type: pair.type,
      similarity: pair.similarity,
      questions: groupQuestions,
    });
  }

  return groups;
}

export default router;
