import { Router, type IRouter } from "express";
import { eq, sql } from "drizzle-orm";
import { db, documentsTable, questionsTable } from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";
import { openai } from "@workspace/integrations-openai-ai-server";
import { logger } from "../lib/logger";

const router: IRouter = Router();

// ---------------------------------------------------------------------------
// Shared helper: build paper content for all AI endpoints.
// Uses rawText (full extracted text) as primary source. Falls back to the
// stored questions table only if rawText is missing.
// ---------------------------------------------------------------------------

interface PaperContent {
  targetDocs: (typeof documentsTable.$inferSelect)[];
  paperSections: string[];  // one formatted section per document
  totalChars: number;
}

async function buildPaperContent(
  userId: number,
  documentIds: number[] | undefined,
): Promise<PaperContent | { error: string }> {
  const userDocs = await db.select().from(documentsTable).where(eq(documentsTable.userId, userId));
  const completedDocs = userDocs.filter((d) => d.status === "completed");
  const targetDocs = documentIds
    ? completedDocs.filter((d) => documentIds!.includes(d.id))
    : completedDocs;

  if (targetDocs.length === 0) {
    return { error: "No processed documents found. Upload and process at least one document first." };
  }

  // Fetch questions for docs that have no rawText as fallback
  const docsWithoutText = targetDocs.filter((d) => !d.rawText);
  const fallbackQuestions: Map<number, (typeof questionsTable.$inferSelect)[]> = new Map();
  if (docsWithoutText.length > 0) {
    const ids = docsWithoutText.map((d) => d.id);
    const qs = await db
      .select()
      .from(questionsTable)
      .where(sql`${questionsTable.documentId} = ANY(ARRAY[${sql.raw(ids.join(","))}]::int[])`);
    for (const q of qs) {
      if (!fallbackQuestions.has(q.documentId)) fallbackQuestions.set(q.documentId, []);
      fallbackQuestions.get(q.documentId)!.push(q);
    }
  }

  const paperSections: string[] = [];
  let totalChars = 0;

  for (let i = 0; i < targetDocs.length; i++) {
    const doc = targetDocs[i];
    let content = "";

    if (doc.rawText) {
      content = doc.rawText.slice(0, 60000); // cap per-doc to avoid token overflow
      totalChars += content.length;
    } else {
      const qs = (fallbackQuestions.get(doc.id) ?? [])
        .sort((a, b) => (a.questionNumber ?? 0) - (b.questionNumber ?? 0));
      if (qs.length === 0) continue;
      content = qs
        .map((q, qi) => {
          const marks = q.marks ? ` [${q.marks} marks]` : "";
          return `Q${qi + 1}. ${q.text}${marks}`;
        })
        .join("\n");
      totalChars += content.length;
    }

    paperSections.push(`=== PAPER ${i + 1}: "${doc.name}" ===\n${content}`);
  }

  if (paperSections.length === 0) {
    return { error: "No text or questions found in the selected documents. Try re-uploading." };
  }

  return { targetDocs, paperSections, totalChars };
}

// ---------------------------------------------------------------------------

const SYSTEM_PROMPT = `You are an intelligent question paper analysis assistant. Your job is to help students identify repeated questions and conceptually similar questions across multiple past exam papers.

You will receive multiple question papers (as extracted text or raw content). Your analysis must:
1. Extract all individual questions from each paper, clearly labeled with the paper name/year.
2. Identify EXACT or near-exact repeated questions (same wording or very minor differences).
3. Identify SIMILAR questions (different wording but same concept, topic, or intent).
4. Group and rank questions by frequency of repetition.
5. Output results in a clean, structured, student-friendly format.

Rules:
- Never hallucinate questions. Only work with content from the uploaded papers.
- When grouping similar questions, briefly explain WHY they are similar (shared concept/topic).
- Always cite which paper(s) and year(s) each question appeared in.
- Be precise with numbering and formatting.

Format your response using clean Markdown with clear sections:
## Exact/Near-Exact Repeats
## Conceptually Similar Questions
## Question Frequency Ranking
## Study Recommendations`;

router.post("/analysis/ai-report", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  let documentIds: number[] | undefined;
  if (Array.isArray(req.body?.documentIds) && req.body.documentIds.length > 0) {
    documentIds = req.body.documentIds.map(Number).filter((n: number) => !isNaN(n));
  }

  const built = await buildPaperContent(userId, documentIds);
  if ("error" in built) { res.status(400).json({ error: built.error }); return; }
  const { targetDocs, paperSections } = built;

  const userContent = `Please analyze the following ${targetDocs.length} exam paper(s):\n\n${paperSections.join("\n\n")}`;
  logger.info({ userId, docCount: targetDocs.length }, "Starting AI analysis stream");

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  try {
    const stream = await openai.chat.completions.create({
      model: "gpt-5.2",
      max_completion_tokens: 8192,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userContent },
      ],
      stream: true,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        res.write(`data: ${JSON.stringify({ content })}\n\n`);
      }
    }

    logger.info({ userId }, "AI analysis stream complete");
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    logger.error({ err, userId }, "AI analysis stream failed");
    res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
  }

  res.end();
});

// ---------------------------------------------------------------------------
// POST /api/analysis/ai-extract
// Structured extraction: renumbers every question per paper and strips
// headers/boilerplate. Returns a clean, citable list per the prompt below.
// ---------------------------------------------------------------------------

const EXTRACT_SYSTEM_PROMPT = `You are a precise question extraction assistant. You will receive one or more exam papers presented as structured question lists.

Your task:
1. Extract every question from each paper.
2. Number each question sequentially per paper (e.g., Paper1_Q1, Paper1_Q2, ..., Paper2_Q1, ...).
3. Remove any instructions, headers, or boilerplate text — extract ONLY the questions.
4. If a question has sub-parts (a, b, c), keep them together as one item.
5. Preserve the original wording exactly. Do not rephrase.

Output format (use exactly this):
---
[Paper Name / Year]
Q1: <question text>
Q2: <question text>
...
---

Repeat the block for each paper. Only output the formatted blocks — no extra commentary.`;

router.post("/analysis/ai-extract", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  let documentIds: number[] | undefined;
  if (Array.isArray(req.body?.documentIds) && req.body.documentIds.length > 0) {
    documentIds = req.body.documentIds.map(Number).filter((n: number) => !isNaN(n));
  }

  const built = await buildPaperContent(userId, documentIds);
  if ("error" in built) { res.status(400).json({ error: built.error }); return; }
  const { targetDocs, paperSections } = built;

  const userContent = `You have received the following question paper(s). Extract every question from each paper.\n\n${paperSections.join("\n\n")}`;
  logger.info({ userId, docCount: targetDocs.length }, "Starting AI extraction stream");

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  try {
    const stream = await openai.chat.completions.create({
      model: "gpt-5.2",
      max_completion_tokens: 8192,
      messages: [
        { role: "system", content: EXTRACT_SYSTEM_PROMPT },
        { role: "user", content: userContent },
      ],
      stream: true,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        res.write(`data: ${JSON.stringify({ content })}\n\n`);
      }
    }

    logger.info({ userId }, "AI extraction stream complete");
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    logger.error({ err, userId }, "AI extraction stream failed");
    res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
  }

  res.end();
});

// ---------------------------------------------------------------------------
// POST /api/analysis/ai-repeats
// Finds identical / near-identical questions across papers, cites occurrences,
// and shows variant wordings — using the structured REPEATED QUESTION format.
// ---------------------------------------------------------------------------

const REPEATS_SYSTEM_PROMPT = `You are an expert exam question analyst.

First check the text provided:
- If the text appears to be garbled, contains only symbols, or is clearly unreadable (from a scanned image without OCR), return exactly: "Unable to extract text from the PDF."
- Otherwise proceed with the analysis below.

Then:
1. Extract all questions from the text.
2. Clean and normalize questions — fix typos, remove numbering, standardize phrasing.
3. Group similar questions (even if wording differs slightly).
   Example: "Define photosynthesis" and "What is photosynthesis?" → SAME question.
4. Count the frequency of each question across all papers.
5. Output ONLY repeated questions (frequency >= 2), sorted by frequency descending.

Output format — use EXACTLY this format for each repeated question:

Question: <standardized question>
Frequency: <count>

Rules:
- One blank line between each entry.
- Do NOT include questions that appear only once.
- Do NOT add any commentary, headers, intro text, or extra formatting.
- If no repeated questions exist, output exactly: No repeated questions found.
- Be strict and accurate. Avoid duplicates.`;

router.post("/analysis/ai-repeats", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  let documentIds: number[] | undefined;
  if (Array.isArray(req.body?.documentIds) && req.body.documentIds.length > 0) {
    documentIds = req.body.documentIds.map(Number).filter((n: number) => !isNaN(n));
  }

  const built = await buildPaperContent(userId, documentIds);
  if ("error" in built) { res.status(400).json({ error: built.error }); return; }
  const { targetDocs, paperSections } = built;

  const userContent = `You are given the following ${targetDocs.length} question paper(s). Find all repeated or near-identical questions.\n\n${paperSections.join("\n\n")}`;
  logger.info({ userId, docCount: targetDocs.length }, "Starting AI repeats stream");

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  try {
    const stream = await openai.chat.completions.create({
      model: "gpt-5.2",
      max_completion_tokens: 8192,
      messages: [
        { role: "system", content: REPEATS_SYSTEM_PROMPT },
        { role: "user", content: userContent },
      ],
      stream: true,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        res.write(`data: ${JSON.stringify({ content })}\n\n`);
      }
    }

    logger.info({ userId }, "AI repeats stream complete");
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    logger.error({ err, userId }, "AI repeats stream failed");
    res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
  }

  res.end();
});

// ---------------------------------------------------------------------------
// POST /api/analysis/ai-topics
// Groups questions by shared concept/topic, sorted by group size (largest
// first), using the TOPIC GROUP block format.
// ---------------------------------------------------------------------------

const TOPICS_SYSTEM_PROMPT = `You are an expert exam question analyst. You will receive questions extracted from multiple past exam papers.

Your task is to group SIMILAR questions — questions that are NOT identical but:
- Cover the same concept or topic
- Would require the same or overlapping knowledge to answer
- Are variations of the same core idea (e.g., one asks to "explain", another asks to "compare")

For each group:
1. Assign a topic/concept label (e.g., "Newton's Laws of Motion", "Binary Search Algorithm").
2. List all questions in that group with their source paper and year.
3. Give a 1-line explanation of why these questions are similar.
4. Sort groups by size (most questions in a group first) — this tells students what topics are most important.

Output format (use EXACTLY this — one block per group):
---
TOPIC GROUP #1: <Topic Name>
Why similar: <1-line reason>
Questions in this group:
  - [Paper Name, Year, Question Number]: <question text>
Count: <number>
---

Rules:
- Every question must appear in exactly one group.
- If a question is unique with no related questions, place it in a group of its own labelled with its topic.
- Do not output any commentary or explanation outside the blocks.
- Sort all groups by Count descending (largest groups first).`;

router.post("/analysis/ai-topics", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  let documentIds: number[] | undefined;
  if (Array.isArray(req.body?.documentIds) && req.body.documentIds.length > 0) {
    documentIds = req.body.documentIds.map(Number).filter((n: number) => !isNaN(n));
  }

  const built = await buildPaperContent(userId, documentIds);
  if ("error" in built) { res.status(400).json({ error: built.error }); return; }
  const { targetDocs, paperSections } = built;

  const userContent = `You are given the following ${targetDocs.length} question paper(s). Group all questions by topic/concept.\n\n${paperSections.join("\n\n")}`;
  logger.info({ userId, docCount: targetDocs.length }, "Starting AI topics stream");

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  try {
    const stream = await openai.chat.completions.create({
      model: "gpt-5.2",
      max_completion_tokens: 8192,
      messages: [
        { role: "system", content: TOPICS_SYSTEM_PROMPT },
        { role: "user", content: userContent },
      ],
      stream: true,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        res.write(`data: ${JSON.stringify({ content })}\n\n`);
      }
    }

    logger.info({ userId }, "AI topics stream complete");
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    logger.error({ err, userId }, "AI topics stream failed");
    res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
  }

  res.end();
});

// ---------------------------------------------------------------------------
// POST /api/analysis/ai-studyreport
// Generates a comprehensive student study report combining repeated questions,
// topic groups, priority ranking, and paper-wise breakdown.
// ---------------------------------------------------------------------------

const STUDY_REPORT_SYSTEM_PROMPT = `You are an expert exam analyst generating a comprehensive student study report. You will receive questions extracted from multiple past exam papers.

Your task: analyse the questions, then generate a full student study report that includes ALL of the following sections.

---

## SECTION 1: EXECUTIVE SUMMARY
- Total papers analyzed
- Total questions extracted
- Number of repeated questions found (identical or near-identical)
- Number of topic clusters identified
- Top 5 most frequently tested topics (with counts)

## SECTION 2: MOST REPEATED QUESTIONS
Sorted by frequency (highest first).
For each repeated question:
- The canonical question text
- How many times it appeared
- Which papers/years it appeared in

## SECTION 3: TOPIC-WISE SIMILAR QUESTION GROUPS
Sorted by group size (largest first).
For each group:
- Topic/concept name
- All questions in the group with their source paper
- A one-line explanation of what connects them

## SECTION 4: PRIORITY STUDY LIST
A ranked list of topics the student should focus on:
- Mark HIGH PRIORITY (topic appeared/was tested 3+ times across papers)
- Mark MEDIUM PRIORITY (topic appeared 2 times)
- Mark REVIEW (topic appeared 1 time but is conceptually related to other topics)

## SECTION 5: PAPER-WISE BREAKDOWN
For each paper:
- List which of its questions were repeated in other papers
- List which of its questions are similar (same topic) to questions in other papers

---

Rules:
- Use clean Markdown with ## for section headers and ### for sub-headers.
- Be specific — cite paper names and question numbers throughout.
- Write for a student: use plain English, be encouraging, highlight what matters most.
- Never hallucinate. Only work with the questions provided.
- Do NOT add any closing offer, follow-up prompt, or "If you want I can also…" text. End the response immediately after Section 5.`;

router.post("/analysis/ai-studyreport", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;

  let documentIds: number[] | undefined;
  if (Array.isArray(req.body?.documentIds) && req.body.documentIds.length > 0) {
    documentIds = req.body.documentIds.map(Number).filter((n: number) => !isNaN(n));
  }

  const built = await buildPaperContent(userId, documentIds);
  if ("error" in built) { res.status(400).json({ error: built.error }); return; }
  const { targetDocs, paperSections } = built;

  const userContent = `Generate a comprehensive student study report based on the following ${targetDocs.length} question paper(s).\n\n${paperSections.join("\n\n")}`;
  logger.info({ userId, docCount: targetDocs.length }, "Starting AI study report stream");

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  try {
    const stream = await openai.chat.completions.create({
      model: "gpt-5.2",
      max_completion_tokens: 8192,
      messages: [
        { role: "system", content: STUDY_REPORT_SYSTEM_PROMPT },
        { role: "user", content: userContent },
      ],
      stream: true,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        res.write(`data: ${JSON.stringify({ content })}\n\n`);
      }
    }

    logger.info({ userId }, "AI study report stream complete");
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    logger.error({ err, userId }, "AI study report stream failed");
    res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
  }

  res.end();
});

// ---------------------------------------------------------------------------
// POST /api/analysis/ai-difficulty
// Classifies every question by difficulty (Easy / Medium / Hard) with brief
// reasoning, estimated marks if not already present, and a summary distribution.
// ---------------------------------------------------------------------------

const DIFFICULTY_SYSTEM_PROMPT = `You are an expert exam question analyst. You will receive questions from past exam papers.

Your task: classify each question as Easy, Medium, or Hard based on:
- Cognitive demand (recall vs apply vs evaluate vs create — Bloom's taxonomy)
- Conceptual complexity (how many ideas must be combined)
- Typical marks allocated (higher marks → likely harder)

Output one block per question using EXACTLY this format:
---
QUESTION #<sequential number>
Source: [Paper Name, Question ID]
Difficulty: Easy | Medium | Hard
Marks: <marks if given, else estimate as "~N (estimated)">
Question: <full question text>
Reasoning: <one line — why this difficulty level>
---

After ALL question blocks output a summary section:
---
DIFFICULTY SUMMARY
Easy: <count> questions (<percentage>%)
Medium: <count> questions (<percentage>%)
Hard: <count> questions (<percentage>%)
Hardest topic: <topic name>
Easiest topic: <topic name>
---

Rules:
- Classify EVERY question — do not skip any.
- Use the exact block format above — no other commentary outside blocks.
- If marks are given use them as a signal but not the sole factor.`;

router.post("/analysis/ai-difficulty", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  let documentIds: number[] | undefined;
  if (Array.isArray(req.body?.documentIds) && req.body.documentIds.length > 0) {
    documentIds = req.body.documentIds.map(Number).filter((n: number) => !isNaN(n));
  }

  const built = await buildPaperContent(userId, documentIds);
  if ("error" in built) { res.status(400).json({ error: built.error }); return; }
  const { targetDocs, paperSections } = built;

  const userContent = `Classify the difficulty of every question in the following ${targetDocs.length} paper(s).\n\n${paperSections.join("\n\n")}`;

  logger.info({ userId, docCount: targetDocs.length }, "Starting AI difficulty stream");

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  try {
    const stream = await openai.chat.completions.create({
      model: "gpt-5.2",
      max_completion_tokens: 8192,
      messages: [
        { role: "system", content: DIFFICULTY_SYSTEM_PROMPT },
        { role: "user", content: userContent },
      ],
      stream: true,
    });
    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) res.write(`data: ${JSON.stringify({ content })}\n\n`);
    }
    logger.info({ userId }, "AI difficulty stream complete");
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    logger.error({ err, userId }, "AI difficulty stream failed");
    res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
  }
  res.end();
});

// ---------------------------------------------------------------------------
// POST /api/analysis/ai-predict
// Predicts which questions / topics are most likely to appear in the next
// exam, ranked by confidence, with trend reasoning.
// ---------------------------------------------------------------------------

const PREDICT_SYSTEM_PROMPT = `You are an expert exam question predictor. You will receive questions from multiple past exam papers across different years.

Your task: predict which questions or topics are MOST LIKELY to appear in the NEXT exam sitting, based on:
- Repetition frequency (questions asked many times → high probability)
- Gaps in coverage (topic not tested recently → may be due)
- Pattern detection (every 2nd year, alternating topics, etc.)
- Conceptual importance (foundational topics always appear)

Output one prediction block per predicted question/topic using EXACTLY this format:
---
PREDICTION #<sequential number>
Confidence: High | Medium | Low
Topic: <concept or topic name>
Predicted Question: <a specific likely question or question type>
Reasoning: <2-3 sentences explaining why this is likely — cite paper names and years>
Based on: [Paper Name, Q Number], [Paper Name, Q Number]
---

After all predictions, output:
---
PREDICTION SUMMARY
High confidence predictions: <count>
Medium confidence predictions: <count>
Low confidence predictions: <count>
Top topic to focus on: <topic name>
Warning: <any important pattern the student must know>
---

Rules:
- Output at least 5 and at most 15 predictions.
- Sort by Confidence descending (High first, then Medium, then Low).
- Predictions must be specific — not just "study chapter X".
- Do not output any commentary outside the blocks.`;

router.post("/analysis/ai-predict", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  let documentIds: number[] | undefined;
  if (Array.isArray(req.body?.documentIds) && req.body.documentIds.length > 0) {
    documentIds = req.body.documentIds.map(Number).filter((n: number) => !isNaN(n));
  }

  const built = await buildPaperContent(userId, documentIds);
  if ("error" in built) { res.status(400).json({ error: built.error }); return; }
  const { targetDocs, paperSections } = built;

  const paperList = targetDocs.map((d, i) => `  Paper${i + 1}: "${d.name}"`).join("\n");
  const userContent = `Based on the following ${targetDocs.length} past paper(s), predict what will appear in the NEXT exam.\n\nPapers:\n${paperList}\n\n${paperSections.join("\n\n")}`;

  logger.info({ userId, docCount: targetDocs.length }, "Starting AI predict stream");

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  try {
    const stream = await openai.chat.completions.create({
      model: "gpt-5.2",
      max_completion_tokens: 8192,
      messages: [
        { role: "system", content: PREDICT_SYSTEM_PROMPT },
        { role: "user", content: userContent },
      ],
      stream: true,
    });
    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) res.write(`data: ${JSON.stringify({ content })}\n\n`);
    }
    logger.info({ userId }, "AI predict stream complete");
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    logger.error({ err, userId }, "AI predict stream failed");
    res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
  }
  res.end();
});

// ---------------------------------------------------------------------------
// POST /api/analysis/ai-checklist
// Generates a "Must-Practice" checklist from the exam papers.
// Domain-agnostic: works for any subject (Math, Physics, History, CS, etc.)
// Each item is formatted as "- [ ] <task>" for interactive checkbox rendering.
// ---------------------------------------------------------------------------

const CHECKLIST_SYSTEM_PROMPT = `You are an expert study coach. You will receive questions extracted from past exam papers.

Your task: create a comprehensive "Must-Practice" checklist strictly based on the questions provided.

Steps:
1. Identify all key topics and concepts tested in the questions.
2. Group related questions by topic.
3. For each topic, generate 3-5 specific, actionable practice tasks a student should complete.

Rules:
- Every task MUST start with exactly "- [ ] " (dash, space, open bracket, space, close bracket, space).
- Tasks must be specific and concrete, not vague (e.g. "Solve 5 past questions on integration by parts" NOT "Study integration").
- Base tasks ONLY on what the questions reveal — do not invent topics that are not in the papers.
- Order topics from most-tested (highest priority) to least-tested.
- Do NOT add any commentary, preamble, or conclusion outside the formatted output.

Output format (use EXACTLY this structure):
## [Topic Name]
- [ ] Specific practice task 1
- [ ] Specific practice task 2
- [ ] Specific practice task 3

Repeat the ## Topic and task block for each identified topic.`;

router.post("/analysis/ai-checklist", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  let documentIds: number[] | undefined;
  if (Array.isArray(req.body?.documentIds) && req.body.documentIds.length > 0) {
    documentIds = req.body.documentIds.map(Number).filter((n: number) => !isNaN(n));
  }

  const built = await buildPaperContent(userId, documentIds);
  if ("error" in built) { res.status(400).json({ error: built.error }); return; }
  const { targetDocs, paperSections } = built;

  const userContent = `Generate a must-practice checklist based on these ${targetDocs.length} exam paper(s):\n\n${paperSections.join("\n\n")}`;
  logger.info({ userId, docCount: targetDocs.length }, "Starting AI checklist stream");

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  try {
    const stream = await openai.chat.completions.create({
      model: "gpt-5.2",
      max_completion_tokens: 4096,
      messages: [
        { role: "system", content: CHECKLIST_SYSTEM_PROMPT },
        { role: "user", content: userContent },
      ],
      stream: true,
    });
    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) res.write(`data: ${JSON.stringify({ content })}\n\n`);
    }
    logger.info({ userId }, "AI checklist stream complete");
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    logger.error({ err, userId }, "AI checklist stream failed");
    res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
  }
  res.end();
});

// ---------------------------------------------------------------------------
// POST /api/analysis/ai-reviseplan
// Generates a week-by-week revision plan from the exam papers.
// Domain-agnostic: works for any subject.
// Tasks are formatted as "- [ ] <task>" for interactive checkbox rendering.
// ---------------------------------------------------------------------------

const REVISE_PLAN_SYSTEM_PROMPT = `You are an expert study planner. You will receive questions extracted from past exam papers.

Your task: create a structured week-by-week revision plan based on topics identified in the questions.

Steps:
1. Identify all topics tested in the questions, ranked by frequency (most tested = highest priority).
2. Build a 2–4 week plan (use more weeks if there are many topics).
3. Schedule high-priority topics in Week 1, medium-priority in Week 2, lower-priority in later weeks.
4. Each day must have 3–5 specific, actionable tasks.

Rules:
- Every task MUST start with exactly "- [ ] " (dash, space, open bracket, space, close bracket, space).
- Tasks must be specific: "Solve 5 problems on Newton's 2nd Law" NOT "Study physics".
- Based ONLY on topics from the provided papers — do not add topics that are not there.
- Do NOT add any commentary, preamble, or conclusion outside the formatted plan.

Output format (use EXACTLY this structure):
## Week 1: [Focus Theme]

**Day 1 — [Topic]**
- [ ] Task 1
- [ ] Task 2
- [ ] Task 3

**Day 2 — [Topic]**
- [ ] Task 1
- [ ] Task 2

[Continue for each day of each week]`;

router.post("/analysis/ai-reviseplan", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  let documentIds: number[] | undefined;
  if (Array.isArray(req.body?.documentIds) && req.body.documentIds.length > 0) {
    documentIds = req.body.documentIds.map(Number).filter((n: number) => !isNaN(n));
  }

  const built = await buildPaperContent(userId, documentIds);
  if ("error" in built) { res.status(400).json({ error: built.error }); return; }
  const { targetDocs, paperSections } = built;

  const userContent = `Generate a structured revision plan based on these ${targetDocs.length} exam paper(s):\n\n${paperSections.join("\n\n")}`;
  logger.info({ userId, docCount: targetDocs.length }, "Starting AI revise plan stream");

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  try {
    const stream = await openai.chat.completions.create({
      model: "gpt-5.2",
      max_completion_tokens: 4096,
      messages: [
        { role: "system", content: REVISE_PLAN_SYSTEM_PROMPT },
        { role: "user", content: userContent },
      ],
      stream: true,
    });
    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) res.write(`data: ${JSON.stringify({ content })}\n\n`);
    }
    logger.info({ userId }, "AI revise plan stream complete");
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    logger.error({ err, userId }, "AI revise plan stream failed");
    res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
  }
  res.end();
});

export default router;
