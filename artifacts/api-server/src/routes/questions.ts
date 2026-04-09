import { Router, type IRouter } from "express";
import { eq, and, ilike, sql } from "drizzle-orm";
import { db, questionsTable, documentsTable } from "@workspace/db";
import { ListQuestionsQueryParams } from "@workspace/api-zod";
import { requireAuth } from "../middlewares/requireAuth";

const router: IRouter = Router();

router.get("/questions", requireAuth, async (req, res): Promise<void> => {
  const params = ListQuestionsQueryParams.safeParse(req.query);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const userDocs = await db
    .select({ id: documentsTable.id, name: documentsTable.name })
    .from(documentsTable)
    .where(eq(documentsTable.userId, req.userId!));

  const userDocIds = userDocs.map((d) => d.id);
  const docNameMap: Record<number, string> = {};
  for (const d of userDocs) docNameMap[d.id] = d.name;

  if (userDocIds.length === 0) {
    res.json([]);
    return;
  }

  let query = db
    .select()
    .from(questionsTable)
    .where(
      params.data.documentId
        ? and(
            eq(questionsTable.documentId, params.data.documentId),
            sql`${questionsTable.documentId} = ANY(ARRAY[${sql.raw(userDocIds.join(","))}]::int[])`
          )
        : sql`${questionsTable.documentId} = ANY(ARRAY[${sql.raw(userDocIds.join(","))}]::int[])`
    )
    .orderBy(questionsTable.createdAt);

  let questions = await query;

  if (params.data.documentId) {
    questions = questions.filter((q) => q.documentId === params.data.documentId);
  }

  if (params.data.search) {
    const searchLower = params.data.search.toLowerCase();
    questions = questions.filter((q) => q.text.toLowerCase().includes(searchLower));
  }

  const result = questions.map((q) => ({
    ...q,
    documentName: docNameMap[q.documentId] ?? "Unknown",
  }));

  res.json(result);
});

export default router;
