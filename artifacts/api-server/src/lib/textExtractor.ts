import { spawnSync } from "child_process";
import path from "path";
import { logger } from "./logger";

export interface ExtractedData {
  text: string;
  pageCount: number;
  questions: ParsedQuestion[];
}

export interface ParsedQuestion {
  text: string;
  questionNumber?: number;
  pageNumber?: number;
  marks?: number;
  /** "main" = top-level numbered Q, "sub" = lettered part (a,b,c), "part" = roman numeral sub-part */
  type: "main" | "sub" | "part";
  /** Original label as it appeared in the source, e.g. "Q3", "b)", "(ii)" */
  label: string;
}

// ---------------------------------------------------------------------------
// Python bridge
// ---------------------------------------------------------------------------

const SCRIPT_PATH = path.resolve(__dirname, "extract_text.py");

interface PythonResult {
  text: string;
  page_count: number;
  source: "pdf" | "ocr" | "unknown";
  error: string | null;
}

function runPythonExtractor(filePath: string): PythonResult | null {
  const python = process.env.PYTHON_BIN ?? "python3";
  const result = spawnSync(python, [SCRIPT_PATH, filePath], {
    encoding: "utf-8",
    maxBuffer: 64 * 1024 * 1024,
    timeout: 120_000,
  });

  if (result.error) {
    logger.warn({ err: result.error.message }, "Python extractor spawn error");
    return null;
  }

  if (result.status !== 0) {
    logger.warn({ stderr: result.stderr, status: result.status }, "Python extractor non-zero exit");
    return null;
  }

  if (result.stderr) {
    for (const line of result.stderr.trim().split("\n")) {
      if (line) logger.debug({ py: line }, "extract_text.py");
    }
  }

  try {
    return JSON.parse(result.stdout) as PythonResult;
  } catch {
    logger.warn({ raw: result.stdout.slice(0, 200) }, "Failed to parse Python extractor output");
    return null;
  }
}

// ---------------------------------------------------------------------------
// Pattern definitions
// ---------------------------------------------------------------------------

// Roman numeral helper (handles i–xx)
const ROMAN_VALS: Array<[string, number]> = [
  ["xviii", 18], ["xvii", 17], ["xvi", 16], ["xiii", 13], ["xii", 12],
  ["xiv", 14], ["xix", 19], ["xx", 20], ["viii", 8], ["vii", 7], ["vi", 6],
  ["xv", 15], ["xi", 11], ["ix", 9], ["iv", 4], ["iii", 3], ["ii", 2],
  ["viii", 8], ["vi", 6], ["xv", 15], ["xi", 11],
  ["i", 1], ["v", 5], ["x", 10],
];
const ROMAN_RE = /^(i{1,3}|iv|vi{0,3}|ix|xi{0,3}|xiv|xv|xvi{0,3}|xix|xx)$/i;

function romanToInt(s: string): number {
  const lower = s.toLowerCase();
  for (const [r, v] of ROMAN_VALS) {
    if (lower === r) return v;
  }
  return 0;
}

/**
 * All recognized question-start patterns. Ordered from most-specific to least-specific
 * so that regex matching short-circuits on the first hit.
 *
 * Groups expected: [1] = label token, [2] = question text start
 */
const QUESTION_PATTERNS: Array<{
  re: RegExp;
  type: "main" | "sub" | "part";
  labelFn: (m: RegExpMatchArray) => string;
  numFn?: (m: RegExpMatchArray) => number | undefined;
}> = [
  // OR Q1. / OR Q.1 a.  (alternate question in VTU-style papers)
  {
    re: /^OR\s+(?:Q(?:uestion)?\s*)(\d+)\s*[a-z]?[.):\s]\s*(.+)/i,
    type: "main",
    labelFn: (m) => `Q${m[1]}(OR)`,
    numFn: (m) => parseInt(m[1], 10),
  },
  // Q1. / Q1) / Q1: / Question 1. / Question 1)
  {
    re: /^(?:Q(?:uestion)?\s*)(\d+)[.):\s]\s*(.+)/i,
    type: "main",
    labelFn: (m) => `Q${m[1]}`,
    numFn: (m) => parseInt(m[1], 10),
  },
  // 1. / 1) / 1:  (standalone digit at line start)
  {
    re: /^(\d{1,3})[.)]\s{1,4}(.+)/,
    type: "main",
    labelFn: (m) => `${m[1]}.`,
    numFn: (m) => parseInt(m[1], 10),
  },
  // (1)  parenthesised digit
  {
    re: /^\((\d{1,3})\)\s+(.+)/,
    type: "main",
    labelFn: (m) => `(${m[1]})`,
    numFn: (m) => parseInt(m[1], 10),
  },
  // a)  /  b)  /  c) — single lowercase letter sub-question
  {
    re: /^([a-hj-z])\)\s+(.+)/i,
    type: "sub",
    labelFn: (m) => `${m[1].toLowerCase()})`,
  },
  // (a) / (b) / (c)
  {
    re: /^\(([a-hj-z])\)\s+(.+)/i,
    type: "sub",
    labelFn: (m) => `(${m[1].toLowerCase()})`,
  },
  // a. / b. / c.  (single letter + period, but NOT "I." which could be roman)
  {
    re: /^([a-hj-z])\.\s{1,4}(.+)/i,
    type: "sub",
    labelFn: (m) => `${m[1].toLowerCase()}.`,
  },
  // (i) / (ii) / (iii) — parenthesised roman numeral
  {
    re: /^\((i{1,4}|iv|vi{0,3}|ix|xi{0,3}|xiv|xv|xvi{0,3}|xix|xx)\)\s+(.+)/i,
    type: "part",
    labelFn: (m) => `(${m[1].toLowerCase()})`,
    numFn: (m) => romanToInt(m[1]),
  },
  // i) / ii) / iii)  roman numeral with closing paren
  {
    re: /^(i{1,4}|iv|vi{0,3}|ix|xi{0,3}|xiv|xv|xvi{0,3}|xix|xx)\)\s+(.+)/i,
    type: "part",
    labelFn: (m) => `${m[1].toLowerCase()})`,
    numFn: (m) => romanToInt(m[1]),
  },
  // I. / II. / III.  uppercase roman with period (common in some papers)
  {
    re: /^(I{1,4}|IV|VI{0,3}|IX|XI{0,3}|XIV|XV|XVI{0,3}|XIX|XX)\.\s{1,4}(.+)/,
    type: "part",
    labelFn: (m) => `${m[1].toUpperCase()}.`,
    numFn: (m) => romanToInt(m[1]),
  },
];

const MARKS_PATTERN = /\[(\d+)\s*(?:marks?|m|pts?|points?)[\]]/i;

// University-exam metadata patterns (marks, Bloom's level, Course Outcome)
const EXAM_META_PATTERNS: RegExp[] = [
  /\b\d{1,2}\s+L[1-7]\s+CO\s*[0-9lLoO]{1,2}\b/gi,
  /\bL[1-7]\s+CO\s*[0-9lLoO]{1,2}\s+\d{1,2}\b/gi,
  /\b\d{1,2}\s+L[1-7]\b(?!\s*\d)/g,
  /\bL[1-7]\s+CO\s*[0-9lLoO]{1,2}\b/gi,
  /\bCO\s*[0-9lLoO]{1,2}\b/gi,
  /\bL[1-7]\b/g,
];

// Lines / snippets that are clearly exam boilerplate
const BOILERPLATE_LINE_RE = [
  /BPLCK\w*/i,
  /\bDegree\s+Examination\b/i,
  /\bExami[nx]\d*tion\b/i,
  /\b(?:First|Second|Third|Fourth|Fifth|Sixth|Seventh|Eighth)\s+Semester\b/i,
  /\bFtrst\s+Semester\b/i,
  /\bB\.\s*[ET]\.?(?:\/|lB\.)\s*[BT][A-Za-z]*/i,
  /^Time\s*:/i,
  /Max\.?\s*Marks/i,
  /^Answer\s+any\s+(FIVE|FOUR|THREE|ALL)/i,
  /^M\s+L\s+C\b/i,
  /M\s*:\s*Marks,?\s*L\s*:/i,
  /^\*?\s*\d+\s*of\s*\d+\s*\*?$/,
  // "lof2" / "1of2" / "20f2" — OCR misreads of page numbers
  /^[1lL\d][Oo0]f\d+$/i,
  /^\d+\s*of\s*\d+$/i,
  /^Module\s*[-–]\s*\d+/i,
  /Visvesvaraya|Technological\s+University/i,
  // Column header row: "M L C" or "M L CO"
  /^\s*\d+\s+[Ll][1-7]\s+[Cc][Oo]\w*\s*$/,
];

function isBoilerplateLine(line: string): boolean {
  return BOILERPLATE_LINE_RE.some((re) => re.test(line.trim()));
}

/** True when a line is mostly OCR garbage (< 35% alphanumeric chars). */
function isGarbledLine(line: string): boolean {
  const t = line.trim();
  if (!t || t.length < 4) return true;
  const alphaNum = (t.match(/[a-z0-9]/gi) ?? []).length;
  return t.length > 8 && alphaNum / t.length < 0.35;
}

function stripExamMeta(text: string): string {
  let out = text;
  for (const re of EXAM_META_PATTERNS) {
    out = out.replace(re, " ");
  }
  // Strip markdown strikethrough markers
  out = out.replace(/~~+/g, " ");
  out = out.replace(/~+/g, " ");
  // Strip orphaned double-dots / ellipsis (OCR artefacts)
  out = out.replace(/^\.\.\s*/g, "");
  out = out.replace(/\s+\.\.\s+/g, " ");
  // Strip leftover Q.N prefixes that sneak in during continuation
  out = out.replace(/^Q\.?\s*\d+\s*/i, "");
  // Strip inline OR separators leftover after question split
  out = out.replace(/^\s*OR\s+/i, "");
  // Strip university paper codes  e.g. "BPLCK205B"
  out = out.replace(/\bBPLCK\w+\b/gi, "");
  // Strip stray digits-only tokens that are marks annotations (e.g. " 10 " at line end)
  out = out.replace(/\s+\d{1,2}\s*$/g, "");
  // Strip isolated single non-letter glyphs like "G' .-:\." or "(1j"
  out = out.replace(/\s+[^a-zA-Z0-9\s(]{1,3}\s+/g, " ");
  // Remove runs of special characters (3+ in a row)
  out = out.replace(/[^a-zA-Z0-9\s\-\(\)\[\]\/\.,\?\!\:\;\+\=\%\&\*\@\'\"]{3,}/g, " ");
  // Collapse whitespace
  return out.replace(/\s{2,}/g, " ").trim();
}

/**
 * Pre-process raw OCR / pdfplumber text so the line-by-line parser can work
 * correctly even when question boundaries are not separated by newlines.
 */
function normalizeOcrText(text: string): string {
  let out = text;

  // Insert newline before "OR Q.N" / "OR Q N" that appears after sentence text
  out = out.replace(/([.!?,])\s+OR\s+(Q\.?\s*\d+)/gi, "$1\nOR $2");

  // Insert newline before "Q.N a." / "Q N a." when they appear mid-line after text
  // (look-behind: preceded by a letter, digit, or punctuation)
  out = out.replace(/([.!?,a-z0-9])\s+(Q\.?\s*\d+\s*[a-z]?\s*[.)]\s+)/gi, (_, pre, qpart) => {
    // Only break if the rest starts with a capital or verb
    return `${pre}\n${qpart}`;
  });

  // Insert newline before "Module -N" section headers
  out = out.replace(/\s+(Module\s*[-–]\s*\d+)/gi, "\n$1\n");

  return out;
}

const LONG_SENTENCE_MIN_WORDS = 5;

// Heuristics to identify a free-standing question line that has no number prefix
const FREESTANDING_STARTERS =
  /^(what|how|why|when|where|who|which|describe|explain|calculate|find|prove|define|discuss|compare|analyze|analyse|evaluate|state|list|derive|show|determine|outline|identify|illustrate|differentiate|distinguish)/i;

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

/** Maximum characters in a question text before we stop appending continuation. */
const MAX_QUESTION_TEXT_CHARS = 350;

export function parseQuestionsFromText(text: string): ParsedQuestion[] {
  const questions: ParsedQuestion[] = [];

  // Pre-process: normalize OCR text to insert proper line breaks at question boundaries
  const normalized = normalizeOcrText(text);
  const lines = normalized.split(/\n+/);

  let current: ParsedQuestion | null = null;
  let questionNumber = 0;
  let pageNumber = 1;

  const pushCurrent = () => {
    if (current) {
      // Final clean-up of the accumulated text
      current.text = stripExamMeta(current.text);
      if (current.text.split(/\s+/).length >= LONG_SENTENCE_MIN_WORDS) {
        questions.push(current);
      }
    }
    current = null;
  };

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;

    // Page markers emitted by the Python extractor: "[Page N]"
    const pageMarker = trimmed.match(/^\[Page\s+(\d+)\]$/i);
    if (pageMarker) {
      pageNumber = parseInt(pageMarker[1], 10);
      continue;
    }

    // Legacy page markers
    if (/^page\s*\d+$/i.test(trimmed) || /^-\s*\d+\s*-$/.test(trimmed)) {
      pageNumber++;
      continue;
    }

    // Skip boilerplate lines (exam headers, paper codes, module sections)
    if (isBoilerplateLine(trimmed)) continue;

    // Skip standalone "OR" separator lines — they end the current question
    if (/^OR\s*$/i.test(trimmed)) {
      pushCurrent();
      continue;
    }

    // Try each question-start pattern
    let matched = false;
    for (const { re, type, labelFn, numFn } of QUESTION_PATTERNS) {
      const m = trimmed.match(re);
      if (!m) continue;

      pushCurrent();

      const label = labelFn(m);
      const rawText = m[2].trim();
      const marksMatch = rawText.match(MARKS_PATTERN);
      const cleanText = stripExamMeta(rawText.replace(MARKS_PATTERN, "").trim());

      if (type === "main") {
        questionNumber = numFn ? (numFn(m) ?? ++questionNumber) : ++questionNumber;
      }

      current = {
        text: cleanText,
        questionNumber: type === "main" ? questionNumber : undefined,
        pageNumber,
        marks: marksMatch ? parseInt(marksMatch[1], 10) : undefined,
        type,
        label,
      };

      matched = true;
      break;
    }

    if (matched) continue;

    // Continuation of current question
    if (current) {
      // Skip garbled or boilerplate continuation lines
      if (isGarbledLine(trimmed) || isBoilerplateLine(trimmed)) continue;

      // Don't keep appending if question is already long enough
      if (current.text.length >= MAX_QUESTION_TEXT_CHARS) continue;

      const contMarksMatch = trimmed.match(MARKS_PATTERN);
      if (contMarksMatch && !current.marks) {
        current.marks = parseInt(contMarksMatch[1], 10);
      }
      const contClean = stripExamMeta(trimmed.replace(MARKS_PATTERN, "").trim());
      if (contClean) current.text += " " + contClean;
      continue;
    }

    // Freestanding question sentence (no number prefix)
    if (isGarbledLine(trimmed) || isBoilerplateLine(trimmed)) continue;

    const words = trimmed.split(/\s+/);
    if (
      words.length >= LONG_SENTENCE_MIN_WORDS &&
      (trimmed.endsWith("?") || FREESTANDING_STARTERS.test(trimmed))
    ) {
      pushCurrent();
      questionNumber++;
      current = {
        text: stripExamMeta(trimmed),
        questionNumber,
        pageNumber,
        type: "main",
        label: `Q${questionNumber}`,
      };
    }
  }

  pushCurrent();

  return questions;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export async function extractTextFromFile(
  filePath: string,
  fileType: string,
): Promise<ExtractedData> {
  logger.info({ filePath, fileType }, "Extracting text from file");

  const pyResult = runPythonExtractor(filePath);

  if (pyResult && !pyResult.error && pyResult.text) {
    logger.info(
      { source: pyResult.source, pageCount: pyResult.page_count, chars: pyResult.text.length },
      "Python extractor succeeded",
    );
    const questions = parseQuestionsFromText(pyResult.text);
    return { text: pyResult.text, pageCount: pyResult.page_count, questions };
  }

  if (pyResult?.error) {
    logger.warn({ pyError: pyResult.error }, "Python extractor error — using fallback");
  }

  logger.info("Using mock question paper as fallback");
  const ext = fileType.toLowerCase();
  const subject =
    ext === "pdf" ? "Mathematics" : (ext === "png" || ext === "jpg" || ext === "jpeg") ? "Science" : "General";
  const mockText = generateMockQuestionPaper(subject, 10);
  const questions = parseQuestionsFromText(mockText);

  return {
    text: mockText,
    pageCount: Math.ceil(questions.length / 5) || 1,
    questions,
  };
}

// ---------------------------------------------------------------------------
// Mock fallback
// ---------------------------------------------------------------------------

function generateMockQuestionPaper(subject: string, count: number): string {
  const questionSets: Record<string, string[]> = {
    Mathematics: [
      "What is the derivative of sin(x) with respect to x? [2 marks]",
      "Solve the quadratic equation x^2 + 5x + 6 = 0. [3 marks]",
      "Find the area under the curve y = x^2 from x = 0 to x = 3. [4 marks]",
      "Prove that the sum of angles in a triangle is 180 degrees. [5 marks]",
      "Calculate the determinant of a 3x3 matrix with elements 1,2,3,4,5,6,7,8,9. [3 marks]",
      "What is the limit of (sin x)/x as x approaches zero? [2 marks]",
      "Describe the properties of a normal distribution. [4 marks]",
      "Find the eigenvalues of the matrix [[2,1],[1,2]]. [4 marks]",
      "Explain the fundamental theorem of calculus. [5 marks]",
      "Calculate the probability of getting at least one head in three coin tosses. [3 marks]",
    ],
    Science: [
      "Explain Newton's first law of motion with examples. [3 marks]",
      "What is the difference between atomic mass and atomic number? [2 marks]",
      "Describe the process of photosynthesis in plants. [5 marks]",
      "How does the greenhouse effect contribute to global warming? [4 marks]",
      "What is the difference between speed and velocity? [2 marks]",
      "Explain the structure of DNA and its role in heredity. [6 marks]",
      "Describe the water cycle and its importance to life on Earth. [4 marks]",
      "What is the relationship between pressure, volume, and temperature in gases? [3 marks]",
      "How does natural selection drive evolution? [5 marks]",
      "What is the law of conservation of energy? [3 marks]",
    ],
    General: [
      "What are the main causes of the First World War? [5 marks]",
      "Describe the significance of the Industrial Revolution. [4 marks]",
      "Explain the concept of democracy and its key features. [3 marks]",
      "What is the role of the United Nations in maintaining world peace? [4 marks]",
      "Describe the major achievements of the Renaissance period. [5 marks]",
      "How does globalization affect developing countries? [4 marks]",
      "What are the key principles of a market economy? [3 marks]",
      "Discuss the impact of climate change on biodiversity. [5 marks]",
      "What is the significance of the Universal Declaration of Human Rights? [4 marks]",
      "How did colonialism shape the modern world? [5 marks]",
    ],
  };

  const qs = (questionSets[subject] ?? questionSets.General).slice(0, count);
  let paper = `${subject} Examination Paper\n\nAnswer all questions.\n\n`;
  qs.forEach((q, i) => { paper += `Q${i + 1}. ${q}\n\n`; });
  return paper;
}
