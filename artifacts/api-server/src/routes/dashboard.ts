import { Router, type IRouter } from "express";
import { eq, sql, and, gte } from "drizzle-orm";
import { db, documentsTable, questionsTable, similarityResultsTable } from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";

const router: IRouter = Router();

router.get("/dashboard/stats", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;

  const docs = await db
    .select()
    .from(documentsTable)
    .where(eq(documentsTable.userId, userId));

  const totalDocuments = docs.length;
  const processedDocuments = docs.filter((d) => d.status === "completed").length;

  const monthAgo = new Date();
  monthAgo.setMonth(monthAgo.getMonth() - 1);
  const documentsThisMonth = docs.filter((d) => d.createdAt >= monthAgo).length;

  const userDocIds = docs.map((d) => d.id);
  let totalQuestions = 0;
  if (userDocIds.length > 0) {
    const qResult = await db
      .select({ count: sql<string>`count(*)` })
      .from(questionsTable)
      .where(sql`${questionsTable.documentId} = ANY(ARRAY[${sql.raw(userDocIds.join(","))}]::int[])`);
    totalQuestions = parseInt(qResult[0]?.count ?? "0", 10);
  }

  const simResults = await db
    .select()
    .from(similarityResultsTable)
    .where(eq(similarityResultsTable.userId, userId));

  const exactDuplicates = simResults.filter((r) => r.type === "exact").length;
  const similarPairs = simResults.filter((r) => r.type === "similar").length;

  const inGroupIds = new Set(simResults.flatMap((r) => [r.questionId1, r.questionId2]));
  const uniqueQuestions = Math.max(0, totalQuestions - inGroupIds.size);
  const duplicateRate = totalQuestions > 0 ? parseFloat(((inGroupIds.size / totalQuestions) * 100).toFixed(1)) : 0;

  res.json({
    totalDocuments,
    processedDocuments,
    totalQuestions,
    exactDuplicates,
    similarPairs,
    uniqueQuestions,
    documentsThisMonth,
    duplicateRate,
  });
});

router.get("/dashboard/activity", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;

  const docs = await db
    .select()
    .from(documentsTable)
    .where(eq(documentsTable.userId, userId))
    .orderBy(documentsTable.updatedAt);

  const activities = docs
    .slice(-20)
    .reverse()
    .flatMap((doc) => {
      const items: Array<{
        id: string;
        type: string;
        message: string;
        documentName: string | null;
        createdAt: Date;
      }> = [
        {
          id: `upload-${doc.id}`,
          type: "upload",
          message: `Uploaded "${doc.name}"`,
          documentName: doc.name,
          createdAt: doc.createdAt,
        },
      ];

      if (doc.status === "completed") {
        items.push({
          id: `processed-${doc.id}`,
          type: "processing",
          message: `Processed "${doc.name}" — ${doc.questionCount ?? 0} questions extracted`,
          documentName: doc.name,
          createdAt: doc.updatedAt,
        });
      } else if (doc.status === "failed") {
        items.push({
          id: `failed-${doc.id}`,
          type: "processing",
          message: `Processing failed for "${doc.name}"`,
          documentName: doc.name,
          createdAt: doc.updatedAt,
        });
      }

      return items;
    });

  const simResults = await db
    .select()
    .from(similarityResultsTable)
    .where(eq(similarityResultsTable.userId, userId))
    .orderBy(similarityResultsTable.createdAt);

  if (simResults.length > 0) {
    const lastSim = simResults[simResults.length - 1];
    activities.push({
      id: `analysis-${lastSim.id}`,
      type: "analysis",
      message: `Analysis complete — ${simResults.filter((r) => r.type === "exact").length} exact duplicates and ${simResults.filter((r) => r.type === "similar").length} similar pairs found`,
      documentName: null,
      createdAt: lastSim.createdAt,
    });
  }

  const sorted = activities.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 20);

  res.json(sorted);
});

export default router;
