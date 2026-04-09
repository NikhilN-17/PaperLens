import { Router, type IRouter } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import { eq, and } from "drizzle-orm";
import { db, documentsTable, questionsTable } from "@workspace/db";
import { GetDocumentParams, DeleteDocumentParams, ProcessDocumentParams } from "@workspace/api-zod";
import { requireAuth } from "../middlewares/requireAuth";
import { extractTextFromFile } from "../lib/textExtractor";
import { detectExactDuplicates } from "../lib/similarity";
import { logger } from "../lib/logger";

const UPLOADS_DIR = process.env.UPLOADS_DIR ?? path.join(process.cwd(), "..", "..", "uploads");
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${unique}${path.extname(file.originalname)}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = [".pdf", ".png", ".jpg", ".jpeg", ".tiff", ".bmp"];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error("Only PDF and image files are allowed"));
    }
  },
});

const router: IRouter = Router();

router.get("/documents", requireAuth, async (req, res): Promise<void> => {
  const documents = await db
    .select()
    .from(documentsTable)
    .where(eq(documentsTable.userId, req.userId!))
    .orderBy(documentsTable.createdAt);

  res.json(documents.reverse());
});

router.post("/documents", requireAuth, upload.single("file"), async (req, res): Promise<void> => {
  if (!req.file) {
    res.status(400).json({ error: "No file uploaded" });
    return;
  }

  const name = (req.body.name as string) || req.file.originalname;
  const ext = path.extname(req.file.originalname).toLowerCase().slice(1);

  const [doc] = await db
    .insert(documentsTable)
    .values({
      userId: req.userId!,
      name,
      fileName: req.file.originalname,
      fileType: ext,
      filePath: req.file.path,
      status: "pending",
    })
    .returning();

  processDocumentAsync(doc.id, req.file.path, ext).catch((err) => {
    logger.error({ err, docId: doc.id }, "Background processing failed");
  });

  res.status(201).json(doc);
});

async function processDocumentAsync(docId: number, filePath: string, fileType: string): Promise<void> {
  await db
    .update(documentsTable)
    .set({ status: "processing" })
    .where(eq(documentsTable.id, docId));

  try {
    const extracted = await extractTextFromFile(filePath, fileType);

    const insertedQuestions = (
      await Promise.all(
        extracted.questions.map((q) =>
          db
            .insert(questionsTable)
            .values({
              documentId: docId,
              text: q.text,
              questionNumber: q.questionNumber,
              pageNumber: q.pageNumber,
              marks: q.marks,
            })
            .returning()
        )
      )
    ).flat();

    // Run exact duplicate detection within this document and log results
    const dupeGroups = detectExactDuplicates(
      insertedQuestions.map((q) => ({
        id: q.id,
        documentId: q.documentId,
        text: q.text,
        questionNumber: q.questionNumber,
        pageNumber: q.pageNumber,
      }))
    );

    if (dupeGroups.length > 0) {
      logger.info(
        {
          docId,
          duplicateGroups: dupeGroups.length,
          affectedQuestions: dupeGroups.reduce((s, g) => s + g.count, 0),
          groups: dupeGroups.map((g) => ({ question: g.question.slice(0, 80), count: g.count, hash: g.hash })),
        },
        "Exact duplicates found within document"
      );
    } else {
      logger.info({ docId }, "No exact duplicates found within document");
    }

    await db
      .update(documentsTable)
      .set({
        status: "completed",
        pageCount: extracted.pageCount,
        questionCount: insertedQuestions.length,
        rawText: extracted.text ?? null,
      })
      .where(eq(documentsTable.id, docId));
  } catch (err) {
    logger.error({ err, docId }, "Document processing failed");
    await db
      .update(documentsTable)
      .set({
        status: "failed",
        errorMessage: err instanceof Error ? err.message : "Unknown error",
      })
      .where(eq(documentsTable.id, docId));
  }
}

router.get("/documents/:id", requireAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = GetDocumentParams.safeParse({ id: parseInt(rawId, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [doc] = await db
    .select()
    .from(documentsTable)
    .where(and(eq(documentsTable.id, params.data.id), eq(documentsTable.userId, req.userId!)));

  if (!doc) {
    res.status(404).json({ error: "Document not found" });
    return;
  }

  const questions = await db
    .select()
    .from(questionsTable)
    .where(eq(questionsTable.documentId, doc.id))
    .orderBy(questionsTable.questionNumber);

  res.json({
    ...doc,
    questions: questions.map((q) => ({
      ...q,
      documentName: doc.name,
    })),
  });
});

router.delete("/documents/:id", requireAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = DeleteDocumentParams.safeParse({ id: parseInt(rawId, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [doc] = await db
    .delete(documentsTable)
    .where(and(eq(documentsTable.id, params.data.id), eq(documentsTable.userId, req.userId!)))
    .returning();

  if (!doc) {
    res.status(404).json({ error: "Document not found" });
    return;
  }

  try {
    fs.unlinkSync(doc.filePath);
  } catch {
  }

  res.sendStatus(204);
});

router.post("/documents/:id/process", requireAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = ProcessDocumentParams.safeParse({ id: parseInt(rawId, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [doc] = await db
    .select()
    .from(documentsTable)
    .where(and(eq(documentsTable.id, params.data.id), eq(documentsTable.userId, req.userId!)));

  if (!doc) {
    res.status(404).json({ error: "Document not found" });
    return;
  }

  await db
    .delete(questionsTable)
    .where(eq(questionsTable.documentId, doc.id));

  processDocumentAsync(doc.id, doc.filePath, doc.fileType).catch((err) => {
    logger.error({ err, docId: doc.id }, "Reprocess failed");
  });

  const [updated] = await db
    .select()
    .from(documentsTable)
    .where(eq(documentsTable.id, doc.id));

  res.json(updated);
});

export default router;
