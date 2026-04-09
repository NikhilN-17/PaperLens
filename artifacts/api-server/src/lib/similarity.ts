import { createHash } from "crypto";
import natural from "natural";
const { PorterStemmer, AggressiveTokenizer } = natural;
import stopwordPkg from "stopword";
const { removeStopwords, eng, fra, deu, spa, por, ita, nld, tur, ara, hin, zho } = stopwordPkg as any;
import { franc } from "franc-min";

// ---------------------------------------------------------------------------
// Tokenizer instance (handles punctuation, numbers, special chars)
// ---------------------------------------------------------------------------
const tokenizer = new AggressiveTokenizer();

// ---------------------------------------------------------------------------
// Language detection → stopword list mapping
// ---------------------------------------------------------------------------
const LANG_STOPWORDS: Record<string, string[]> = {
  eng, fra, deu, spa, por, ita, nld, tur,
};

function detectLanguage(text: string): string {
  const lang = franc(text, { minLength: 10 });
  return lang === "und" ? "eng" : lang;
}

function getStopwords(lang: string): string[] {
  return LANG_STOPWORDS[lang] ?? eng;
}

// ---------------------------------------------------------------------------
// Supplemental academic stopwords (exam question noise words)
// NOTE: Python keywords (while, for, if, elif) are intentionally NOT here —
// they carry topic meaning in programming exam questions.
// ---------------------------------------------------------------------------
const ACADEMIC_STOP_WORDS = new Set([
  "the", "a", "an", "and", "or", "but", "in", "on", "at", "to",
  "of", "with", "by", "from", "is", "are", "was", "were", "be", "been",
  "being", "have", "has", "had", "do", "does", "did", "will", "would",
  "could", "should", "may", "might", "shall", "can", "its", "it", "this",
  "that", "these", "those", "what", "which", "who", "how", "why", "when",
  "where", "each", "all", "any", "both", "few", "more", "most", "other",
  "such", "than", "too", "very", "not", "no", "as", "so", "up",
  "out", "about", "into", "through", "during", "before", "after", "above",
  "between", "among", "against", "across", "behind",
  "beyond", "plus", "including", "without", "within", "along",
  "further", "regarding", "also", "hence", "thus", "therefore",
  "however", "although", "whether", "unless", "until", "since",
  "because", "i", "ii", "iii", "iv", "vi", "vii", "viii", "ix", "x",
  "question", "answer", "marks", "mark", "part", "section", "problem",
  "briefly", "clearly", "neatly", "your",
  "using", "use", "used", "based", "consider", "given", "let",
  "respectively", "appropriate", "suitable",
  "program", "develop", "write", "implement", "design", "create", "build",
  "python", "code", "script",
]);

// ---------------------------------------------------------------------------
// Python programming concept taxonomy (stems → concept label)
// Used to detect topical similarity between questions that share concepts
// but use different wording.
// ---------------------------------------------------------------------------
// All entries are the ACTUAL output of PorterStemmer.stem() — verified.
const PYTHON_CONCEPTS: Record<string, string[]> = {
  CONTROL_FLOW:  ["control", "flow", "if", "els", "elif", "while", "loop", "break", "continu", "condit", "iter", "branch"],
  LISTS:         ["list", "append", "insert", "remov", "sort", "revers", "index", "slice", "neg", "pop", "count", "extend", "deepcopi", "copi"],
  DICTIONARIES:  ["dictionari", "dict"],
  TUPLES:        ["tupl", "immut", "mutabl"],
  STRINGS:       ["string", "str", "strip", "split", "join", "isalpha", "isalnum", "isdecim", "rjust", "partit", "startswith", "pyperclip"],
  FUNCTIONS:     ["function", "paramet", "argument", "call", "factorial", "fibonacci", "recurs", "lambda", "pure", "modifi", "binomi"],
  OOP:           ["class", "object", "inherit", "polymorph", "overload", "instanc", "constructor", "abstract"],
  EXCEPTIONS:    ["except", "error", "rais", "assert"],
  FILE_IO:       ["file", "shelv", "shutil", "zipfil", "folder", "extract", "delet", "restor"],
  SCOPE:         ["scope", "global", "local", "closur"],
  MODULES:       ["modul", "import", "random", "math"],
};

// Build reverse lookup: stem → concept (built once at module load)
const STEM_TO_CONCEPT = new Map<string, string>();
for (const [concept, stems] of Object.entries(PYTHON_CONCEPTS)) {
  for (const stem of stems) STEM_TO_CONCEPT.set(stem, concept);
}

function extractConcepts(tokens: string[]): Set<string> {
  const concepts = new Set<string>();
  for (const t of tokens) {
    const c = STEM_TO_CONCEPT.get(t);
    if (c) concepts.add(c);
  }
  return concepts;
}

function conceptJaccard(tokensA: string[], tokensB: string[]): number {
  const ca = extractConcepts(tokensA);
  const cb = extractConcepts(tokensB);
  if (ca.size === 0 && cb.size === 0) return 0;
  return jaccardSimilarity(ca, cb);
}

// ---------------------------------------------------------------------------
// Domain synonym map: maps variants → canonical academic verb/noun
// Captures exam-specific language where meaning is equivalent
// ---------------------------------------------------------------------------
const SYNONYM_MAP: Record<string, string> = {
  // Calculation / finding a value
  calculate:     "compute",
  derive:        "compute",
  evaluate:      "compute",
  estimate:      "compute",
  determine:     "compute",
  find:          "compute",
  obtain:        "compute",
  solve:         "compute",
  compute:       "compute",
  figure:        "compute",

  // Explanation / description
  describe:      "explain",
  discuss:       "explain",
  outline:       "explain",
  elaborate:     "explain",
  explain:       "explain",
  comment:       "explain",
  summarise:     "explain",
  summarize:     "explain",
  review:        "explain",
  examine:       "explain",
  analyse:       "explain",
  analyze:       "explain",
  interpret:     "explain",
  present:       "explain",

  // State / enumerate (general academic verbs — not mapped to "list"
  // to avoid collision with Python's list data type)
  state:         "enumerate",
  enumerate:     "enumerate",
  mention:       "enumerate",
  identify:      "enumerate",

  // Definition
  define:        "define",
  meaning:       "define",
  term:          "define",

  // Proof / verification
  show:          "prove",
  prove:         "prove",
  demonstrate:   "prove",
  verify:        "prove",
  justify:       "prove",
  establish:     "prove",
  confirm:       "prove",
  check:         "prove",

  // Comparison
  compare:       "compare",
  contrast:      "compare",
  differentiate: "compare",
  distinguish:   "compare",
  difference:    "compare",
  similarities:  "compare",
  similarity:    "compare",

  // "list" the verb (e.g. "list the features") stays as enumerate
  // NOTE: Do NOT map "name" or "sort" to "list" — "name" is also a noun
  // (e.g. "Name field") and "sort" is a Python list method.
  list:          "enumerate",

  // Drawing / plotting
  draw:          "draw",
  sketch:        "draw",
  plot:          "draw",
  illustrate:    "draw",
  construct:     "draw",
  label:         "draw",

  // Writing / formulating
  write:         "formulate",
  express:       "formulate",
  formulate:     "formulate",
  represent:     "formulate",

  // Application
  apply:         "apply",
  use:           "apply",
  utilize:       "apply",
  employ:        "apply",
  implement:     "apply",

  // Classification (NOTE: "sort" intentionally excluded — it is a Python
  // list method and must not be remapped to "classify")
  classify:      "classify",
  categorize:    "classify",
  categorise:    "classify",
  group:         "classify",
  arrange:       "classify",

  // Quantity
  amount:        "amount",
  sum:           "total",
  total:         "total",

  // Change direction synonyms
  increases:     "increase",
  rise:          "increase",
  rises:         "increase",
  grows:         "increase",
  grow:          "increase",
  expands:       "increase",
  decrease:      "decrease",
  falls:         "decrease",
  fall:          "decrease",
  reduces:       "decrease",
  reduce:        "decrease",
  drops:         "decrease",

  // Physics / Engineering
  load:          "force",
  stress:        "stress",
  strain:        "strain",
  speed:         "velocity",
  potential:     "voltage",
  impedance:     "resistance",
  heat:          "temperature",

  // Math
  formula:       "equation",
  relation:      "function",
  max:           "maximum",
  min:           "minimum",
  surface:       "area",
  distance:      "length",
  degree:        "angle",
};

// ---------------------------------------------------------------------------
// Core text preprocessing pipeline
// ---------------------------------------------------------------------------
export function preprocessText(text: string, lang?: string): string[] {
  const detectedLang = lang ?? detectLanguage(text);
  const stopwords = getStopwords(detectedLang);

  // 1. Lowercase + strip LaTeX/formula noise + strip OCR exam metadata
  let cleaned = text
    .toLowerCase()
    // Strip LaTeX
    .replace(/\$[^$]*\$/g, " formula ")
    .replace(/\\[a-z]+/g, " ")
    // Strip Bloom's taxonomy levels (L1-L6) and Course Outcomes (CO1-CO6, COl, COI)
    .replace(/\bl[1-6]\b/g, " ")
    .replace(/\bco[1-9l|i]\b/gi, " ")
    // Strip common exam paper codes (e.g. BPLCK205B, BPLCKB205)
    .replace(/\b[a-z]{2,6}\d{3,6}[a-z]?\b/g, " ")
    // Strip standalone numbers (marks, page numbers, question numbering artifacts)
    .replace(/\b\d{1,3}\b/g, " ")
    // Split common OCR-concatenated words
    .replace(/\bforloop\b/g, "for loop")
    .replace(/\bwhileloop\b/g, "while loop")
    .replace(/\binpython\b/g, "in python")
    .replace(/\bindetail\b/g, "in detail")
    .replace(/\bwith example\b/g, "example")
    // Strip remaining non-alpha chars
    .replace(/[^a-z\s'-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // 2. Tokenize
  const rawTokens: string[] = tokenizer.tokenize(cleaned) ?? [];

  // 3. Remove stopwords (lang-specific + academic)
  const deStopworded = removeStopwords(rawTokens, stopwords).filter(
    (w) => !ACADEMIC_STOP_WORDS.has(w) && w.length > 1
  );

  // 4. Synonym expansion
  const synonymsApplied = deStopworded.map((w) => SYNONYM_MAP[w] ?? w);

  // 5. Porter stemming
  const stemmed = synonymsApplied.map((w) => PorterStemmer.stem(w));

  // 6. Deduplicate while preserving order (avoids term inflation)
  return stemmed.filter((w) => w.length > 1);
}

// ---------------------------------------------------------------------------
// Character n-gram Jaccard similarity (handles minor wording differences)
// ---------------------------------------------------------------------------
function charNgrams(text: string, n: number): Set<string> {
  const s = text.replace(/\s+/g, "");
  const grams = new Set<string>();
  for (let i = 0; i <= s.length - n; i++) {
    grams.add(s.slice(i, i + n));
  }
  return grams;
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let intersection = 0;
  for (const x of a) {
    if (b.has(x)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

// ---------------------------------------------------------------------------
// TF-IDF weighted vectorization (upgrade from plain term-frequency)
// ---------------------------------------------------------------------------
function buildIdfMap(tokenizedDocs: string[][]): Map<string, number> {
  const docCount = tokenizedDocs.length;
  const docFreq = new Map<string, number>();
  for (const tokens of tokenizedDocs) {
    for (const t of new Set(tokens)) {
      docFreq.set(t, (docFreq.get(t) ?? 0) + 1);
    }
  }
  const idf = new Map<string, number>();
  for (const [term, df] of docFreq) {
    idf.set(term, Math.log((docCount + 1) / (df + 1)) + 1);
  }
  return idf;
}

function textToTfIdfVector(tokens: string[], vocabulary: string[], idf: Map<string, number>): number[] {
  const tf = new Map<string, number>();
  for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
  const len = tokens.length || 1;
  return vocabulary.map((v) => {
    const freq = (tf.get(v) ?? 0) / len;
    return freq * (idf.get(v) ?? 1);
  });
}

function buildVocabularyFromTokens(tokenizedDocs: string[][]): string[] {
  const vocab = new Set<string>();
  for (const tokens of tokenizedDocs) {
    for (const t of tokens) vocab.add(t);
  }
  return Array.from(vocab);
}

// ---------------------------------------------------------------------------
// Cosine similarity
// ---------------------------------------------------------------------------
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

// ---------------------------------------------------------------------------
// Hybrid similarity score
// Adaptive weights:
//   - When BOTH questions have zero concept taxonomy matches (i.e. non-Python
//     or general-domain papers), fall back to a purely domain-agnostic formula:
//     65% TF-IDF cosine + 35% char-trigram Jaccard.
//   - When at least one question has concept taxonomy matches (Python domain),
//     use concept-aware weights: 60% cosine + 15% trigram + 25% concept Jaccard.
//     Concept Jaccard is gated: only applied when cosine >= 0.20 (questions
//     must share actual word content before getting a topical boost). This
//     prevents two questions about the same broad topic but completely different
//     wording from being falsely inflated into the similar range.
// Trigrams are computed from TOKENS (not raw text) so stopwords
// like "program", "python", "write" don't inflate structural similarity.
// ---------------------------------------------------------------------------
function hybridSimilarity(
  tokensA: string[],
  tokensB: string[],
  vecA: number[],
  vecB: number[],
  _rawA: string,
  _rawB: string
): number {
  const cosine = cosineSimilarity(vecA, vecB);
  const ngramsA = charNgrams(tokensA.join(" "), 3);
  const ngramsB = charNgrams(tokensB.join(" "), 3);
  const jaccard = jaccardSimilarity(ngramsA, ngramsB);

  // Detect whether either question maps to any concept in the taxonomy
  const ca = extractConcepts(tokensA);
  const cb = extractConcepts(tokensB);

  if (ca.size === 0 && cb.size === 0) {
    // Domain-agnostic fallback: no concept taxonomy matches → give full weight
    // to cosine + trigram so the algorithm works for any subject (Math, Physics,
    // History, etc.) without being penalised by a dead-weight concept slot.
    return 0.65 * cosine + 0.35 * jaccard;
  }

  // Cosine gate: if questions share very few actual words, skip the concept
  // boost entirely. This stops broad-topic matches (both happen to be about
  // CONTROL_FLOW) from pushing unrelated questions above the threshold.
  if (cosine < 0.20) {
    return 0.65 * cosine + 0.35 * jaccard;
  }

  // Concept-aware formula: cosine is the dominant signal (60%), concept
  // Jaccard is a supporting signal (25%) not the driver. This ensures
  // only questions that share real word content AND the same concept score high.
  const concept = jaccardSimilarity(ca, cb);
  return 0.60 * cosine + 0.15 * jaccard + 0.25 * concept;
}

// ---------------------------------------------------------------------------
// Exact duplicate detection (legacy compat + improved with stem hash)
// ---------------------------------------------------------------------------

export interface DuplicateGroup {
  hash: string;
  question: string;
  count: number;
  occurrences: Array<{
    id: number;
    documentId: number;
    originalText: string;
    questionNumber?: number | null;
    pageNumber?: number | null;
  }>;
}

export function normalizeForDuplication(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function hashText(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex").slice(0, 16);
}

export function detectExactDuplicates(
  questions: Array<{
    id: number;
    documentId: number;
    text: string;
    questionNumber?: number | null;
    pageNumber?: number | null;
  }>
): DuplicateGroup[] {
  const buckets = new Map<
    string,
    { normalized: string; canonical: string; occurrences: DuplicateGroup["occurrences"] }
  >();

  for (const q of questions) {
    // Use stemmed tokens for near-exact matching (catches plurals/tenses)
    const tokens = preprocessText(q.text);
    const normalized = tokens.join(" ");
    if (!normalized) continue;

    const hash = hashText(normalized);
    if (!buckets.has(hash)) {
      buckets.set(hash, { normalized, canonical: q.text, occurrences: [] });
    }
    buckets.get(hash)!.occurrences.push({
      id: q.id,
      documentId: q.documentId,
      originalText: q.text,
      questionNumber: q.questionNumber,
      pageNumber: q.pageNumber,
    });
  }

  return Array.from(buckets.entries())
    .filter(([, b]) => b.occurrences.length >= 2)
    .map(([hash, b]) => ({
      hash,
      question: b.canonical,
      count: b.occurrences.length,
      occurrences: b.occurrences,
    }))
    .sort((a, b) => b.count - a.count);
}

// ---------------------------------------------------------------------------
// Legacy helpers (kept for backward compat with routes that import them)
// ---------------------------------------------------------------------------
export function normalizeText(text: string): string {
  return preprocessText(text).join(" ");
}

export function buildVocabulary(texts: string[]): string[] {
  const tokenized = texts.map((t) => preprocessText(t));
  return buildVocabularyFromTokens(tokenized);
}

export function textToVector(text: string, vocabulary: string[]): number[] {
  const tokens = preprocessText(text);
  const freq: Record<string, number> = {};
  for (const w of tokens) freq[w] = (freq[w] ?? 0) + 1;
  return vocabulary.map((v) => freq[v] ?? 0);
}

// ---------------------------------------------------------------------------
// Main similarity computation (upgraded)
// ---------------------------------------------------------------------------
export interface SimilarPair {
  questionId1: number;
  questionId2: number;
  similarity: number;
  type: "exact" | "similar";
}

export function computeSimilarityMatrix(
  questions: Array<{ id: number; text: string }>,
  threshold = 0.8
): SimilarPair[] {
  if (questions.length < 2) return [];

  // Preprocess all questions through the NLP pipeline
  const tokenizedDocs = questions.map((q) => preprocessText(q.text));

  // Build TF-IDF vocabulary and IDF map
  const vocabulary = buildVocabularyFromTokens(tokenizedDocs);
  const idf = buildIdfMap(tokenizedDocs);

  // Build TF-IDF vectors
  const vectors = tokenizedDocs.map((tokens) =>
    textToTfIdfVector(tokens, vocabulary, idf)
  );

  // Normalised raw strings for Jaccard
  const rawNormalized = questions.map((q) =>
    q.text.toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim()
  );

  // Stemmed canonical strings for exact-after-stem detection
  const stemmedStrings = tokenizedDocs.map((t) => t.join(" "));

  const pairs: SimilarPair[] = [];

  for (let i = 0; i < questions.length; i++) {
    for (let j = i + 1; j < questions.length; j++) {

      // Exact match on stemmed representation → strong duplicate
      if (stemmedStrings[i] === stemmedStrings[j] && stemmedStrings[i].length > 0) {
        pairs.push({
          questionId1: questions[i].id,
          questionId2: questions[j].id,
          similarity: 1.0,
          type: "exact",
        });
        continue;
      }

      const sim = hybridSimilarity(
        tokenizedDocs[i],
        tokenizedDocs[j],
        vectors[i],
        vectors[j],
        rawNormalized[i],
        rawNormalized[j]
      );

      if (sim >= threshold) {
        pairs.push({
          questionId1: questions[i].id,
          questionId2: questions[j].id,
          similarity: parseFloat(sim.toFixed(4)),
          type: "similar",
        });
      }
    }
  }

  return pairs;
}
