import { useState, useRef, useEffect } from "react";
import { Layout } from "@/components/layout";
import { useListDocuments } from "@workspace/api-client-react";
import { useSearch } from "wouter";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Sparkles,
  Play,
  SquareX,
  FileText,
  CheckSquare,
  AlertTriangle,
  Info,
  ListOrdered,
  BrainCircuit,
  Copy,
  Check,
  RefreshCw,
  Layers,
  Tag,
  GraduationCap,
  BarChart2,
  Target,
  TrendingUp,
  Zap,
  Shield,
  Flame,
  ClipboardList,
  CalendarDays,
  Loader2,
  Download,
} from "lucide-react";
import { getToken } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { Link } from "wouter";
import { useAuth } from "@/hooks/useAuth";
import { UploadCloud, LogIn } from "lucide-react";

// ---------------------------------------------------------------------------
// SSE streaming helper
// ---------------------------------------------------------------------------

function parseSSEStream(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  onChunk: (content: string) => void,
  onDone: () => void,
  onError: (msg: string) => void
) {
  const decoder = new TextDecoder();
  let buffer = "";

  async function pump(): Promise<void> {
    const { done, value } = await reader.read();
    if (done) { onDone(); return; }

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      try {
        const payload = JSON.parse(line.slice(6));
        if (payload.error) { onError(payload.error); return; }
        if (payload.done) { onDone(); return; }
        if (payload.content) onChunk(payload.content);
      } catch {}
    }
    return pump();
  }

  pump().catch((err) => onError(err?.message ?? "Stream error"));
}

async function streamFromEndpoint(
  endpoint: string,
  documentIds: number[],
  onChunk: (c: string) => void,
  onDone: () => void,
  onError: (m: string) => void,
  signal: AbortSignal
) {
  const token = getToken();
  const resp = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ documentIds }),
    signal,
  });

  if (!resp.ok) {
    const body = await resp.json().catch(() => ({ error: resp.statusText }));
    throw new Error(body?.error ?? resp.statusText);
  }

  parseSSEStream(resp.body!.getReader(), onChunk, onDone, onError);
}

// ---------------------------------------------------------------------------
// Markdown renderer (for the Analysis tab)
// ---------------------------------------------------------------------------

function renderInline(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) =>
    part.startsWith("**") && part.endsWith("**")
      ? <strong key={i}>{part.slice(2, -2)}</strong>
      : <span key={i}>{part}</span>
  );
}

function MarkdownRenderer({ text }: { text: string }) {
  if (!text) return null;
  const lines = text.split("\n");
  const elements: React.ReactNode[] = [];

  lines.forEach((line, i) => {
    if (line.startsWith("## ")) {
      elements.push(
        <h2 key={i} className="text-xl font-bold mt-8 mb-3 text-primary flex items-center gap-2">
          <span className="w-1 h-6 bg-primary rounded-full inline-block" />
          {line.slice(3)}
        </h2>
      );
    } else if (line.startsWith("### ")) {
      elements.push(<h3 key={i} className="text-base font-semibold mt-5 mb-2">{line.slice(4)}</h3>);
    } else if (line.startsWith("#### ")) {
      elements.push(<h4 key={i} className="text-sm font-semibold mt-4 mb-1 text-muted-foreground uppercase tracking-wide">{line.slice(5)}</h4>);
    } else if (line.match(/^[-*] /)) {
      elements.push(<li key={i} className="ml-4 mb-1 text-sm leading-relaxed list-disc list-outside text-foreground/90">{renderInline(line.slice(2))}</li>);
    } else if (line.match(/^\d+\. /)) {
      elements.push(<li key={i} className="ml-4 mb-1 text-sm leading-relaxed list-decimal list-outside text-foreground/90">{renderInline(line.replace(/^\d+\. /, ""))}</li>);
    } else if (line.startsWith("---")) {
      elements.push(<Separator key={i} className="my-4" />);
    } else if (line.trim() === "") {
      elements.push(<div key={i} className="h-2" />);
    } else {
      elements.push(<p key={i} className="text-sm leading-relaxed text-foreground/90 mb-1">{renderInline(line)}</p>);
    }
  });

  return <div>{elements}</div>;
}

// ---------------------------------------------------------------------------
// Extraction output renderer
// Parses the ---\n[Paper]\nQ1: ...\n--- block format and renders as cards
// ---------------------------------------------------------------------------

interface PaperBlock {
  name: string;
  questions: Array<{ id: string; text: string }>;
}

function parseExtractionBlocks(raw: string): PaperBlock[] {
  const blocks: PaperBlock[] = [];
  // Split on --- delimiters (may be partial while streaming)
  const sections = raw.split(/^---$/m).map((s) => s.trim()).filter(Boolean);

  for (const section of sections) {
    const lines = section.split("\n").filter((l) => l.trim());
    if (!lines.length) continue;

    // First line is the paper name: [Paper Name / Year]
    const nameMatch = lines[0].match(/^\[(.+)\]$/);
    const name = nameMatch ? nameMatch[1] : lines[0];

    const questions: Array<{ id: string; text: string }> = [];
    let currentId = "";
    let currentText = "";

    for (let i = nameMatch ? 1 : 0; i < lines.length; i++) {
      const qMatch = lines[i].match(/^((?:Paper\d+_)?Q\d+):\s*(.*)/);
      if (qMatch) {
        if (currentId) questions.push({ id: currentId, text: currentText.trim() });
        currentId = qMatch[1];
        currentText = qMatch[2];
      } else if (currentId) {
        currentText += " " + lines[i];
      }
    }
    if (currentId) questions.push({ id: currentId, text: currentText.trim() });

    if (name || questions.length) blocks.push({ name, questions });
  }

  return blocks;
}

function ExtractionRenderer({ text, isStreaming }: { text: string; isStreaming: boolean }) {
  const blocks = parseExtractionBlocks(text);

  if (!blocks.length && !isStreaming) {
    return <p className="text-sm text-muted-foreground italic">Waiting for output…</p>;
  }

  return (
    <div className="space-y-6">
      {blocks.map((block, bi) => (
        <div key={bi}>
          <div className="flex items-center gap-3 mb-3">
            <div className="p-1.5 bg-primary/10 rounded-md">
              <FileText className="w-4 h-4 text-primary" />
            </div>
            <h3 className="font-semibold text-base">{block.name}</h3>
            <Badge variant="secondary" className="text-xs">
              {block.questions.length} question{block.questions.length !== 1 ? "s" : ""}
            </Badge>
          </div>

          <div className="space-y-2 pl-1">
            {block.questions.map((q) => (
              <div
                key={q.id}
                className="flex gap-3 p-3 rounded-lg border border-border/40 bg-secondary/20 hover:bg-secondary/40 transition-colors"
              >
                <span className="shrink-0 text-xs font-mono font-bold text-primary/80 mt-0.5 min-w-[80px]">
                  {q.id}
                </span>
                <p className="text-sm leading-relaxed text-foreground/90">{q.text}</p>
              </div>
            ))}
            {/* Streaming indicator inside the last block */}
            {isStreaming && bi === blocks.length - 1 && (
              <div className="flex gap-3 p-3 rounded-lg border border-dashed border-border/30">
                <span className="text-xs font-mono text-muted-foreground min-w-[80px]">…</span>
                <span className="inline-block w-2 h-4 bg-primary/50 rounded-sm animate-pulse" />
              </div>
            )}
          </div>
        </div>
      ))}

      {/* Top-level streaming indicator when no blocks parsed yet */}
      {isStreaming && blocks.length === 0 && (
        <span className="inline-block w-2 h-5 bg-primary/70 rounded-sm animate-pulse" />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Repeats output renderer
// Parses ---\nREPEATED QUESTION #N\nCanonical:...\nAppeared in:\n...\n--- blocks
// ---------------------------------------------------------------------------

interface RepeatBlock {
  index: number;
  question: string;
  frequency: number;
}

function parseRepeatBlocks(raw: string): RepeatBlock[] {
  const blocks: RepeatBlock[] = [];
  const lines = raw.split("\n").map((l) => l.trim()).filter(Boolean);

  let i = 0;
  let idx = 1;
  while (i < lines.length) {
    // Accept both "Question:" (new format) and "[Question]:" (legacy)
    const qMatch = lines[i].match(/^(?:\[Question\]|Question):\s*(.*)/i);
    if (qMatch && i + 1 < lines.length) {
      const fMatch = lines[i + 1].match(/^(?:\[Frequency\]|Frequency):\s*(\d+)/i);
      if (fMatch) {
        blocks.push({ index: idx++, question: qMatch[1].trim(), frequency: parseInt(fMatch[1]) });
        i += 2;
        continue;
      }
    }
    i++;
  }

  return blocks;
}

function freqBorderColor(freq: number): string {
  if (freq >= 4) return "border-red-500/50";
  if (freq >= 3) return "border-orange-500/40";
  if (freq >= 2) return "border-amber-500/40";
  return "border-border/50";
}

function freqHeaderBg(freq: number): string {
  if (freq >= 4) return "bg-red-500/10";
  if (freq >= 3) return "bg-orange-500/10";
  if (freq >= 2) return "bg-amber-500/10";
  return "bg-muted/30";
}

function freqBadgeClass(freq: number): string {
  if (freq >= 4) return "bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30";
  if (freq >= 3) return "bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30";
  if (freq >= 2) return "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30";
  return "bg-muted text-muted-foreground border-border/40";
}

function freqLabel(freq: number): string {
  if (freq >= 4) return "Must Study";
  if (freq >= 3) return "High Priority";
  return "Moderate";
}

function RepeatsRenderer({ text, isStreaming }: { text: string; isStreaming: boolean }) {
  const blocks = parseRepeatBlocks(text);
  const noRepeats = !isStreaming && text.toLowerCase().includes("no repeated questions found");

  if (noRepeats) {
    return (
      <div className="flex flex-col items-center py-12 text-center">
        <div className="p-4 bg-amber-500/10 rounded-full mb-4">
          <AlertTriangle className="w-8 h-8 text-amber-500" />
        </div>
        <p className="font-semibold text-base">No repeated questions found</p>
        <p className="text-sm text-muted-foreground mt-2 max-w-sm leading-relaxed">
          The AI found no identical or near-identical questions across the selected papers.
        </p>
        <div className="mt-4 rounded-lg border border-border/40 bg-muted/30 px-5 py-3 text-sm text-muted-foreground max-w-md text-left space-y-1">
          <p className="font-medium text-foreground/80">Tips to find repeats:</p>
          <ul className="list-disc list-inside space-y-0.5">
            <li>Upload papers from <strong>multiple years</strong> or different sittings</li>
            <li>Select <strong>2 or more papers</strong> before running</li>
            <li>Make sure each paper is fully processed (green status)</li>
          </ul>
        </div>
      </div>
    );
  }

  if (!blocks.length && isStreaming) {
    return (
      <div className="rounded-xl border border-dashed border-border/30 p-6 flex items-center gap-3">
        <Loader2 className="w-4 h-4 animate-spin text-orange-500" />
        <span className="text-sm text-muted-foreground">Scanning questions for repeats…</span>
      </div>
    );
  }

  if (!blocks.length && !isStreaming) {
    return <p className="text-sm text-muted-foreground italic">Waiting for output…</p>;
  }

  const mustStudy = blocks.filter((b) => b.frequency >= 4).length;
  const highPriority = blocks.filter((b) => b.frequency === 3).length;

  return (
    <div className="space-y-4">
      {/* Summary banner */}
      {blocks.length > 0 && (
        <div className="rounded-xl border border-orange-500/30 bg-orange-500/8 px-5 py-4">
          <div className="flex items-center gap-3 mb-3">
            <Flame className="w-5 h-5 text-orange-500 shrink-0" />
            <p className="font-bold text-base text-orange-600 dark:text-orange-400">
              {blocks.length} Repeated Question{blocks.length !== 1 ? "s" : ""} Found
            </p>
          </div>
          <div className="flex flex-wrap gap-3 text-sm">
            {mustStudy > 0 && (
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/15 border border-red-500/25">
                <Flame className="w-3.5 h-3.5 text-red-500" />
                <span className="font-bold text-red-600 dark:text-red-400">{mustStudy}</span>
                <span className="text-red-600/80 dark:text-red-400/80 text-xs">Must Study (4×+)</span>
              </div>
            )}
            {highPriority > 0 && (
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-500/15 border border-orange-500/25">
                <TrendingUp className="w-3.5 h-3.5 text-orange-500" />
                <span className="font-bold text-orange-600 dark:text-orange-400">{highPriority}</span>
                <span className="text-orange-600/80 dark:text-orange-400/80 text-xs">High Priority (3×)</span>
              </div>
            )}
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/25">
              <RefreshCw className="w-3.5 h-3.5 text-amber-500" />
              <span className="font-bold text-amber-600 dark:text-amber-400">{blocks.length - mustStudy - highPriority}</span>
              <span className="text-amber-600/80 dark:text-amber-400/80 text-xs">Moderate (2×)</span>
            </div>
          </div>
        </div>
      )}

      {/* Question cards */}
      {blocks.map((block) => (
        <div
          key={block.index}
          className={cn("rounded-xl border-2 overflow-hidden shadow-sm", freqBorderColor(block.frequency))}
        >
          {/* Card header */}
          <div className={cn("flex items-center justify-between px-4 py-2.5 border-b border-border/30", freqHeaderBg(block.frequency))}>
            <div className="flex items-center gap-2.5">
              {block.frequency >= 4 ? (
                <Flame className="w-4 h-4 text-red-500 shrink-0" />
              ) : block.frequency >= 3 ? (
                <TrendingUp className="w-4 h-4 text-orange-500 shrink-0" />
              ) : (
                <RefreshCw className="w-4 h-4 text-amber-500 shrink-0" />
              )}
              <span className={cn("text-xs font-bold px-2 py-0.5 rounded-full border", freqBadgeClass(block.frequency))}>
                {freqLabel(block.frequency)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">#{block.index}</span>
              <div className={cn(
                "flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold text-sm",
                block.frequency >= 4
                  ? "bg-red-500 text-white"
                  : block.frequency >= 3
                  ? "bg-orange-500 text-white"
                  : "bg-amber-500 text-white"
              )}>
                ×{block.frequency}
              </div>
            </div>
          </div>

          {/* Question body */}
          <div className="px-5 py-4">
            <p className="text-base leading-relaxed font-medium text-foreground">{block.question}</p>
            <p className="text-xs text-muted-foreground mt-2">
              Appeared <strong>{block.frequency}</strong> time{block.frequency !== 1 ? "s" : ""} across selected papers
              {block.frequency >= 4 && " — extremely likely to appear in your next exam"}
              {block.frequency === 3 && " — very likely to appear again"}
              {block.frequency === 2 && " — seen in multiple papers"}
            </p>
          </div>
        </div>
      ))}

      {/* Streaming cursor */}
      {isStreaming && (
        <div className="rounded-xl border border-dashed border-orange-500/30 p-4 flex items-center gap-3">
          <Loader2 className="w-4 h-4 animate-spin text-orange-500" />
          <span className="text-sm text-muted-foreground">Finding more repeats…</span>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Topics output renderer
// Parses ---\nTOPIC GROUP #N: <Name>\nWhy similar:...\nQuestions in this group:\n  - ...\nCount: N\n--- blocks
// ---------------------------------------------------------------------------

interface TopicGroup {
  index: number;
  topic: string;
  whySimilar: string;
  questions: Array<{ citation: string; text: string }>;
  count: number | null;
}

function parseTopicBlocks(raw: string): TopicGroup[] {
  const blocks: TopicGroup[] = [];
  const sections = raw.split(/^---$/m).map((s) => s.trim()).filter(Boolean);

  for (const section of sections) {
    if (!section.toUpperCase().includes("TOPIC GROUP")) continue;

    const lines = section.split("\n").map((l) => l.trim());
    let index = 0;
    let topic = "";
    let whySimilar = "";
    const questions: Array<{ citation: string; text: string }> = [];
    let count: number | null = null;
    let inQuestions = false;

    for (const line of lines) {
      const groupMatch = line.match(/^TOPIC GROUP #(\d+):\s*(.*)/i);
      if (groupMatch) {
        index = parseInt(groupMatch[1]);
        topic = groupMatch[2].trim();
        inQuestions = false;
        continue;
      }

      const whyMatch = line.match(/^Why similar:\s*(.*)/i);
      if (whyMatch) { whySimilar = whyMatch[1].trim(); inQuestions = false; continue; }

      const questionsHeaderMatch = line.match(/^Questions in this group:/i);
      if (questionsHeaderMatch) { inQuestions = true; continue; }

      const countMatch = line.match(/^Count:\s*(\d+)/i);
      if (countMatch) { count = parseInt(countMatch[1]); inQuestions = false; continue; }

      if (inQuestions && line.startsWith("-")) {
        // Format: - [Citation]: question text
        const qMatch = line.slice(1).trim().match(/^(\[[^\]]+\]):\s*(.*)/);
        if (qMatch) {
          questions.push({ citation: qMatch[1], text: qMatch[2].trim() });
        } else {
          questions.push({ citation: "", text: line.slice(1).trim() });
        }
      }
    }

    if (topic || questions.length) {
      blocks.push({ index: index || blocks.length + 1, topic, whySimilar, questions, count });
    }
  }

  return blocks;
}

// Colour palette for topic group headers (cycles)
const GROUP_COLOURS = [
  "bg-blue-500/10 border-blue-500/30 text-blue-600 dark:text-blue-400",
  "bg-violet-500/10 border-violet-500/30 text-violet-600 dark:text-violet-400",
  "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400",
  "bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400",
  "bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400",
  "bg-cyan-500/10 border-cyan-500/30 text-cyan-600 dark:text-cyan-400",
];

function TopicsRenderer({ text, isStreaming }: { text: string; isStreaming: boolean }) {
  const blocks = parseTopicBlocks(text);

  if (!blocks.length && !isStreaming) {
    return <p className="text-sm text-muted-foreground italic">Waiting for output…</p>;
  }

  return (
    <div className="space-y-5">
      {blocks.map((block, bi) => {
        const colourClass = GROUP_COLOURS[bi % GROUP_COLOURS.length];
        const questionCount = block.count ?? block.questions.length;

        return (
          <div key={block.index} className="rounded-xl border border-border/50 overflow-hidden shadow-sm">
            {/* Header */}
            <div className={cn("flex items-start justify-between px-4 py-3 border-b border-border/40", colourClass.split(" ").slice(0, 2).join(" "))}>
              <div className="flex items-start gap-2.5 min-w-0">
                <Tag className={cn("w-4 h-4 shrink-0 mt-0.5", colourClass.split(" ").slice(2).join(" "))} />
                <div className="min-w-0">
                  <p className={cn("font-semibold text-sm leading-snug", colourClass.split(" ").slice(2).join(" "))}>
                    {block.topic || `Topic Group #${block.index}`}
                  </p>
                  {block.whySimilar && (
                    <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{block.whySimilar}</p>
                  )}
                </div>
              </div>
              <Badge variant="secondary" className="ml-3 shrink-0 text-xs">
                {questionCount} question{questionCount !== 1 ? "s" : ""}
              </Badge>
            </div>

            {/* Questions */}
            <div className="divide-y divide-border/30">
              {block.questions.map((q, qi) => (
                <div key={qi} className="flex gap-3 px-4 py-3 hover:bg-secondary/20 transition-colors">
                  {q.citation && (
                    <span className="shrink-0 text-xs font-mono text-muted-foreground mt-0.5 min-w-[140px] truncate">
                      {q.citation}
                    </span>
                  )}
                  <p className="text-sm leading-relaxed text-foreground/90">{q.text}</p>
                </div>
              ))}
              {isStreaming && bi === blocks.length - 1 && (
                <div className="px-4 py-3 flex items-center gap-2 text-muted-foreground">
                  <span className="inline-block w-2 h-4 bg-primary/50 rounded-sm animate-pulse" />
                  <span className="text-xs">Loading…</span>
                </div>
              )}
            </div>
          </div>
        );
      })}

      {isStreaming && blocks.length === 0 && (
        <span className="inline-block w-2 h-5 bg-primary/70 rounded-sm animate-pulse" />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Study report renderer
// Extends MarkdownRenderer with priority-aware line detection so HIGH/MEDIUM/REVIEW
// items get coloured badges instead of plain text.
// ---------------------------------------------------------------------------

function priorityBadge(line: string): React.ReactNode | null {
  if (/HIGH PRIORITY/i.test(line)) {
    const cleaned = line.replace(/\*\*/g, "").replace(/^[-*\d.)\s]+/, "").replace(/HIGH PRIORITY/i, "").trim();
    return (
      <div className="flex items-start gap-2.5 py-1">
        <span className="shrink-0 mt-0.5 px-2 py-0.5 rounded text-xs font-bold bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/30">
          HIGH
        </span>
        <p className="text-sm leading-relaxed text-foreground/90">{cleaned}</p>
      </div>
    );
  }
  if (/MEDIUM PRIORITY/i.test(line)) {
    const cleaned = line.replace(/\*\*/g, "").replace(/^[-*\d.)\s]+/, "").replace(/MEDIUM PRIORITY/i, "").trim();
    return (
      <div className="flex items-start gap-2.5 py-1">
        <span className="shrink-0 mt-0.5 px-2 py-0.5 rounded text-xs font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
          MEDIUM
        </span>
        <p className="text-sm leading-relaxed text-foreground/90">{cleaned}</p>
      </div>
    );
  }
  if (/\bREVIEW\b/i.test(line) && /^[-*\d]/.test(line.trim())) {
    const cleaned = line.replace(/\*\*/g, "").replace(/^[-*\d.)\s]+/, "").replace(/\bREVIEW\b/i, "").trim();
    return (
      <div className="flex items-start gap-2.5 py-1">
        <span className="shrink-0 mt-0.5 px-2 py-0.5 rounded text-xs font-bold bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30">
          REVIEW
        </span>
        <p className="text-sm leading-relaxed text-foreground/90">{cleaned}</p>
      </div>
    );
  }
  return null;
}

function StudyReportRenderer({ text, isStreaming }: { text: string; isStreaming: boolean }) {
  if (!text) return null;

  const lines = text.split("\n");
  const elements: React.ReactNode[] = [];

  lines.forEach((line, i) => {
    // Section header detection — add visual dividers for the 5 main sections
    const sectionMatch = line.match(/^##\s+(?:SECTION\s+\d+:?\s*)?(.+)/i);
    if (sectionMatch && (line.startsWith("## ") || line.startsWith("### "))) {
      if (line.startsWith("## ")) {
        elements.push(
          <h2 key={i} className="text-xl font-bold mt-10 mb-4 text-primary flex items-center gap-3">
            <span className="w-1 h-7 bg-primary rounded-full inline-block shrink-0" />
            {line.slice(3)}
          </h2>
        );
      } else {
        elements.push(<h3 key={i} className="text-base font-semibold mt-6 mb-2">{line.slice(4)}</h3>);
      }
      return;
    }

    if (line.startsWith("#### ")) {
      elements.push(<h4 key={i} className="text-sm font-semibold mt-4 mb-1 text-muted-foreground uppercase tracking-wide">{line.slice(5)}</h4>);
      return;
    }

    // Priority-tagged list items
    const badge = priorityBadge(line);
    if (badge) { elements.push(<div key={i}>{badge}</div>); return; }

    if (line.match(/^[-*] /)) {
      elements.push(<li key={i} className="ml-4 mb-1 text-sm leading-relaxed list-disc list-outside text-foreground/90">{line.slice(2)}</li>);
      return;
    }
    if (line.match(/^\d+\. /)) {
      elements.push(<li key={i} className="ml-4 mb-1 text-sm leading-relaxed list-decimal list-outside text-foreground/90">{line.replace(/^\d+\. /, "")}</li>);
      return;
    }
    if (line.startsWith("---")) {
      elements.push(<Separator key={i} className="my-5" />);
      return;
    }
    if (line.trim() === "") {
      elements.push(<div key={i} className="h-2" />);
      return;
    }

    // Bold inline
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    elements.push(
      <p key={i} className="text-sm leading-relaxed text-foreground/90 mb-1">
        {parts.map((part, j) =>
          part.startsWith("**") && part.endsWith("**")
            ? <strong key={j}>{part.slice(2, -2)}</strong>
            : <span key={j}>{part}</span>
        )}
      </p>
    );
  });

  return (
    <div>
      {elements}
      {isStreaming && (
        <span className="inline-block w-2 h-5 bg-primary/70 rounded-sm animate-pulse ml-0.5 align-middle" />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Copy button
// ---------------------------------------------------------------------------

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <Button variant="outline" size="sm" onClick={copy}>
      {copied ? <Check className="w-3.5 h-3.5 mr-1.5 text-green-500" /> : <Copy className="w-3.5 h-3.5 mr-1.5" />}
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}

// ---------------------------------------------------------------------------
// Interactive checklist renderer
// Converts "- [ ] task" lines into real clickable checkboxes.
// Also handles ## headings and **bold** day markers from the revise plan.
// ---------------------------------------------------------------------------

function InteractiveChecklistRenderer({ text, isStreaming }: { text: string; isStreaming: boolean }) {
  const [checked, setChecked] = useState<Set<number>>(new Set());

  const lines = text.split("\n");
  const elements: React.ReactNode[] = [];
  let itemIdx = 0;
  let totalItems = 0;

  // Pre-count items for progress bar
  for (const line of lines) {
    if (line.match(/^- \[ \] /)) totalItems++;
  }
  const checkedCount = checked.size;

  lines.forEach((line, i) => {
    if (line.startsWith("## ")) {
      elements.push(
        <h2 key={i} className="text-lg font-bold mt-8 mb-3 text-primary flex items-center gap-2">
          <span className="w-1 h-5 bg-primary rounded-full inline-block shrink-0" />
          {line.slice(3)}
        </h2>
      );
    } else if (line.match(/^\*\*.+\*\*$/)) {
      elements.push(
        <p key={i} className="text-sm font-semibold mt-5 mb-2 text-foreground/80">
          {line.replace(/\*\*/g, "")}
        </p>
      );
    } else if (line.match(/^- \[ \] /)) {
      const idx = itemIdx++;
      const taskText = line.slice(6);
      const isChecked = checked.has(idx);
      elements.push(
        <div
          key={i}
          onClick={() =>
            setChecked((prev) => {
              const next = new Set(prev);
              next.has(idx) ? next.delete(idx) : next.add(idx);
              return next;
            })
          }
          className={cn(
            "flex items-start gap-3 py-2.5 px-3 rounded-lg cursor-pointer transition-all border",
            isChecked
              ? "bg-green-500/8 border-green-500/20 opacity-70"
              : "border-transparent hover:bg-secondary/40 hover:border-border/30"
          )}
        >
          <Checkbox
            checked={isChecked}
            readOnly
            className="mt-0.5 shrink-0"
          />
          <span className={cn("text-sm leading-relaxed", isChecked && "line-through text-muted-foreground")}>
            {taskText}
          </span>
        </div>
      );
    } else if (line.startsWith("---")) {
      elements.push(<Separator key={i} className="my-4" />);
    } else if (line.trim() === "") {
      elements.push(<div key={i} className="h-1" />);
    } else if (line.trim()) {
      elements.push(
        <p key={i} className="text-sm text-muted-foreground leading-relaxed">
          {line}
        </p>
      );
    }
  });

  return (
    <div>
      {/* Progress bar (shown once items exist) */}
      {totalItems > 0 && (
        <div className="mb-6 p-3 rounded-lg bg-secondary/30 border border-border/40">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-muted-foreground">
              Progress: {checkedCount} / {totalItems} tasks
            </span>
            <span className="text-xs font-bold text-primary">
              {Math.round((checkedCount / totalItems) * 100)}%
            </span>
          </div>
          <div className="h-2 bg-secondary rounded-full overflow-hidden">
            <div
              className="h-full bg-primary rounded-full transition-all duration-300"
              style={{ width: `${(checkedCount / totalItems) * 100}%` }}
            />
          </div>
        </div>
      )}
      {elements}
      {isStreaming && (
        <span className="inline-block w-2 h-5 bg-primary/70 rounded-sm animate-pulse ml-0.5 align-middle" />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Document selector panel (shared between tabs)
// ---------------------------------------------------------------------------

function EmptyDocsState() {
  const { isGuest } = useAuth();
  return (
    <div className="py-4 space-y-3 text-center">
      <p className="text-sm text-muted-foreground">No processed documents yet.</p>
      <Link href="/upload">
        <Button size="sm" className="w-full gap-2 text-xs">
          <UploadCloud className="w-3.5 h-3.5" /> Upload Papers
        </Button>
      </Link>
      {isGuest && (
        <Link href="/login">
          <Button variant="ghost" size="sm" className="w-full gap-2 text-xs text-muted-foreground">
            <LogIn className="w-3.5 h-3.5" /> Sign in to see saved papers
          </Button>
        </Link>
      )}
    </div>
  );
}

function DocSelector({
  docs,
  selectedIds,
  onToggle,
  onSelectAll,
  onSelectNone,
}: {
  docs: Array<{ id: number; name: string; questionCount?: number | null }>;
  selectedIds: Set<number>;
  onToggle: (id: number) => void;
  onSelectAll: () => void;
  onSelectNone: () => void;
}) {
  return (
    <Card className="border-border/50 shadow-sm lg:sticky lg:top-4">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <FileText className="w-4 h-4" /> Select Papers
        </CardTitle>
        <CardDescription className="text-xs">Choose which exam papers to include</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {docs.length === 0 ? (
          <EmptyDocsState />
        ) : (
          <>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" className="h-7 text-xs px-2" onClick={onSelectAll}>
                <CheckSquare className="w-3 h-3 mr-1" /> All
              </Button>
              <Button variant="ghost" size="sm" className="h-7 text-xs px-2" onClick={onSelectNone}>
                <SquareX className="w-3 h-3 mr-1" /> None
              </Button>
            </div>
            <ScrollArea className="max-h-72">
              <div className="space-y-2 pr-2">
                {docs.map((doc) => (
                  <div
                    key={doc.id}
                    className={cn(
                      "flex items-start gap-2 p-2.5 rounded-md cursor-pointer transition-colors border",
                      selectedIds.has(doc.id)
                        ? "bg-primary/8 border-primary/30"
                        : "border-transparent hover:bg-secondary/50"
                    )}
                    onClick={() => onToggle(doc.id)}
                  >
                    <Checkbox
                      checked={selectedIds.has(doc.id)}
                      onCheckedChange={() => onToggle(doc.id)}
                      className="mt-0.5 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium leading-tight truncate">{doc.name}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {doc.questionCount ?? 0} questions
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Difficulty renderer
// Parses QUESTION #N blocks with Difficulty: Easy|Medium|Hard and a summary
// ---------------------------------------------------------------------------

interface DiffBlock {
  num: number;
  source: string;
  difficulty: "Easy" | "Medium" | "Hard";
  marks: string;
  question: string;
  reasoning: string;
}

interface DifficultySummary {
  easy: string; medium: string; hard: string;
  hardestTopic: string; easiestTopic: string;
}

function parseDifficultyBlocks(raw: string): { blocks: DiffBlock[]; summary: DifficultySummary | null } {
  const blocks: DiffBlock[] = [];
  let summary: DifficultySummary | null = null;

  const sections = raw.split(/^---$/m).map((s) => s.trim()).filter(Boolean);
  for (const section of sections) {
    if (section.toUpperCase().startsWith("DIFFICULTY SUMMARY")) {
      const easy = section.match(/Easy:\s*(.+)/i)?.[1]?.trim() ?? "";
      const medium = section.match(/Medium:\s*(.+)/i)?.[1]?.trim() ?? "";
      const hard = section.match(/Hard:\s*(.+)/i)?.[1]?.trim() ?? "";
      const hardestTopic = section.match(/Hardest topic:\s*(.+)/i)?.[1]?.trim() ?? "";
      const easiestTopic = section.match(/Easiest topic:\s*(.+)/i)?.[1]?.trim() ?? "";
      summary = { easy, medium, hard, hardestTopic, easiestTopic };
      continue;
    }

    const numMatch = section.match(/QUESTION #(\d+)/i);
    if (!numMatch) continue;
    const num = parseInt(numMatch[1]);
    const source = section.match(/Source:\s*(.+)/i)?.[1]?.trim() ?? "";
    const rawDiff = section.match(/Difficulty:\s*(Easy|Medium|Hard)/i)?.[1]?.trim();
    const difficulty = (rawDiff === "Easy" || rawDiff === "Medium" || rawDiff === "Hard") ? rawDiff : "Medium";
    const marks = section.match(/Marks:\s*(.+)/i)?.[1]?.trim() ?? "";
    const question = section.match(/Question:\s*([\s\S]+?)(?=\nReasoning:|$)/i)?.[1]?.trim() ?? "";
    const reasoning = section.match(/Reasoning:\s*(.+)/i)?.[1]?.trim() ?? "";
    blocks.push({ num, source, difficulty, marks, question, reasoning });
  }

  return { blocks, summary };
}

const DIFF_CONFIG = {
  Easy:   { bg: "bg-emerald-500/10", border: "border-emerald-500/25", badge: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30", icon: <Zap className="w-3.5 h-3.5" /> },
  Medium: { bg: "bg-amber-500/10",   border: "border-amber-500/25",   badge: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30",     icon: <Shield className="w-3.5 h-3.5" /> },
  Hard:   { bg: "bg-red-500/10",     border: "border-red-500/25",     badge: "bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30",             icon: <Flame className="w-3.5 h-3.5" /> },
};

function DifficultyRenderer({ text, isStreaming }: { text: string; isStreaming: boolean }) {
  const { blocks, summary } = parseDifficultyBlocks(text);

  if (!blocks.length && !isStreaming) {
    return <p className="text-sm text-muted-foreground italic">Waiting for output…</p>;
  }

  const easyCount = blocks.filter((b) => b.difficulty === "Easy").length;
  const medCount = blocks.filter((b) => b.difficulty === "Medium").length;
  const hardCount = blocks.filter((b) => b.difficulty === "Hard").length;
  const total = blocks.length || 1;

  return (
    <div className="space-y-5">
      {/* Live distribution bar */}
      {blocks.length > 0 && (
        <div className="rounded-xl border border-border/40 p-4 bg-card/50 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
            <BarChart2 className="w-3.5 h-3.5" /> Difficulty Distribution
          </p>
          <div className="flex rounded-full overflow-hidden h-3 w-full">
            {easyCount > 0 && <div className="bg-emerald-500" style={{ width: `${(easyCount / total) * 100}%` }} />}
            {medCount  > 0 && <div className="bg-amber-500"   style={{ width: `${(medCount  / total) * 100}%` }} />}
            {hardCount > 0 && <div className="bg-red-500"     style={{ width: `${(hardCount / total) * 100}%` }} />}
          </div>
          <div className="flex gap-4 text-xs">
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />Easy {easyCount}</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-500  shrink-0" />Medium {medCount}</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-red-500    shrink-0" />Hard {hardCount}</span>
          </div>
          {summary && (
            <div className="pt-2 border-t border-border/30 grid grid-cols-2 gap-2 text-xs text-muted-foreground">
              <div><span className="text-foreground/70 font-medium">Hardest topic: </span>{summary.hardestTopic}</div>
              <div><span className="text-foreground/70 font-medium">Easiest topic: </span>{summary.easiestTopic}</div>
            </div>
          )}
        </div>
      )}

      {/* Question cards */}
      {blocks.map((block) => {
        const cfg = DIFF_CONFIG[block.difficulty];
        return (
          <div key={block.num} className={cn("rounded-xl border overflow-hidden shadow-sm", cfg.border)}>
            <div className={cn("flex items-center justify-between px-4 py-2.5 border-b border-border/30", cfg.bg)}>
              <span className="text-xs text-muted-foreground font-mono">Q#{block.num} · {block.source}</span>
              <div className="flex items-center gap-2">
                {block.marks && <span className="text-xs text-muted-foreground">{block.marks} marks</span>}
                <span className={cn("flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold border", cfg.badge)}>
                  {cfg.icon} {block.difficulty}
                </span>
              </div>
            </div>
            <div className="px-4 py-3 space-y-2">
              <p className="text-sm leading-relaxed text-foreground/90">{block.question}</p>
              {block.reasoning && (
                <p className="text-xs text-muted-foreground italic border-l-2 border-border/40 pl-3">{block.reasoning}</p>
              )}
            </div>
          </div>
        );
      })}

      {isStreaming && (
        <div className="rounded-xl border border-dashed border-border/30 p-4">
          <span className="inline-block w-2 h-5 bg-primary/70 rounded-sm animate-pulse" />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Prediction renderer
// Parses PREDICTION #N blocks with Confidence: High|Medium|Low and a summary
// ---------------------------------------------------------------------------

interface PredBlock {
  num: number;
  confidence: "High" | "Medium" | "Low";
  topic: string;
  predicted: string;
  reasoning: string;
  basedOn: string[];
}

interface PredSummary {
  high: string; medium: string; low: string;
  topTopic: string; warning: string;
}

function parsePredictionBlocks(raw: string): { blocks: PredBlock[]; summary: PredSummary | null } {
  const blocks: PredBlock[] = [];
  let summary: PredSummary | null = null;

  const sections = raw.split(/^---$/m).map((s) => s.trim()).filter(Boolean);
  for (const section of sections) {
    if (section.toUpperCase().startsWith("PREDICTION SUMMARY")) {
      summary = {
        high: section.match(/High confidence[^:]*:\s*(.+)/i)?.[1]?.trim() ?? "",
        medium: section.match(/Medium confidence[^:]*:\s*(.+)/i)?.[1]?.trim() ?? "",
        low: section.match(/Low confidence[^:]*:\s*(.+)/i)?.[1]?.trim() ?? "",
        topTopic: section.match(/Top topic[^:]*:\s*(.+)/i)?.[1]?.trim() ?? "",
        warning: section.match(/Warning:\s*(.+)/i)?.[1]?.trim() ?? "",
      };
      continue;
    }

    const numMatch = section.match(/PREDICTION #(\d+)/i);
    if (!numMatch) continue;
    const num = parseInt(numMatch[1]);
    const rawConf = section.match(/Confidence:\s*(High|Medium|Low)/i)?.[1]?.trim();
    const confidence = (rawConf === "High" || rawConf === "Medium" || rawConf === "Low") ? rawConf : "Medium";
    const topic = section.match(/Topic:\s*(.+)/i)?.[1]?.trim() ?? "";
    const predicted = section.match(/Predicted Question:\s*([\s\S]+?)(?=\nReasoning:|$)/i)?.[1]?.trim() ?? "";
    const reasoning = section.match(/Reasoning:\s*([\s\S]+?)(?=\nBased on:|$)/i)?.[1]?.trim() ?? "";
    const basedOnRaw = section.match(/Based on:\s*(.+)/i)?.[1] ?? "";
    const basedOn = basedOnRaw.split(",").map((s) => s.trim()).filter(Boolean);
    blocks.push({ num, confidence, topic, predicted, reasoning, basedOn });
  }

  return { blocks, summary };
}

const CONF_CONFIG = {
  High:   { border: "border-primary/30",       badge: "bg-primary/15 text-primary border-primary/30",                       ring: "bg-primary",    label: "HIGH" },
  Medium: { border: "border-amber-500/30",     badge: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30", ring: "bg-amber-500",  label: "MED" },
  Low:    { border: "border-muted-foreground/20", badge: "bg-muted/40 text-muted-foreground border-border",                   ring: "bg-muted-foreground", label: "LOW" },
};

function PredictionRenderer({ text, isStreaming }: { text: string; isStreaming: boolean }) {
  const { blocks, summary } = parsePredictionBlocks(text);

  if (!blocks.length && !isStreaming) {
    return <p className="text-sm text-muted-foreground italic">Waiting for output…</p>;
  }

  return (
    <div className="space-y-5">
      {/* Summary card */}
      {summary && (
        <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5" /> Prediction Summary
          </p>
          <div className="grid grid-cols-3 gap-3 text-center">
            {[
              { label: "High", value: summary.high, color: "text-primary" },
              { label: "Medium", value: summary.medium, color: "text-amber-500" },
              { label: "Low", value: summary.low, color: "text-muted-foreground" },
            ].map((s) => (
              <div key={s.label} className="bg-card/60 rounded-lg p-2.5 border border-border/30">
                <p className={cn("text-lg font-bold", s.color)}>{s.value.replace(/\D.*/, "") || "—"}</p>
                <p className="text-xs text-muted-foreground">{s.label} confidence</p>
              </div>
            ))}
          </div>
          {summary.topTopic && (
            <div className="flex items-center gap-2 text-xs">
              <Target className="w-3.5 h-3.5 text-primary shrink-0" />
              <span className="text-muted-foreground">Top focus: </span>
              <span className="font-semibold text-foreground">{summary.topTopic}</span>
            </div>
          )}
          {summary.warning && (
            <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
              <span className="text-amber-700 dark:text-amber-400">{summary.warning}</span>
            </div>
          )}
        </div>
      )}

      {/* Prediction cards */}
      {blocks.map((block) => {
        const cfg = CONF_CONFIG[block.confidence];
        return (
          <div key={block.num} className={cn("rounded-xl border overflow-hidden shadow-sm", cfg.border)}>
            <div className="flex items-center justify-between px-4 py-2.5 bg-card/50 border-b border-border/30">
              <div className="flex items-center gap-2.5">
                <span className={cn("w-2 h-2 rounded-full shrink-0", cfg.ring)} />
                <span className="text-xs font-mono text-muted-foreground">Prediction #{block.num}</span>
                {block.topic && <span className="text-xs font-semibold text-foreground">{block.topic}</span>}
              </div>
              <span className={cn("text-xs font-bold px-2 py-0.5 rounded border", cfg.badge)}>
                {cfg.label} CONFIDENCE
              </span>
            </div>
            <div className="px-4 py-3 space-y-2.5">
              <p className="text-sm leading-relaxed font-medium text-foreground">{block.predicted}</p>
              {block.reasoning && (
                <p className="text-xs text-muted-foreground leading-relaxed">{block.reasoning}</p>
              )}
              {block.basedOn.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {block.basedOn.map((ref, i) => (
                    <span key={i} className="text-xs px-2 py-0.5 rounded-full bg-secondary border border-border/40 text-muted-foreground font-mono">
                      {ref}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })}

      {isStreaming && (
        <div className="rounded-xl border border-dashed border-border/30 p-4">
          <span className="inline-block w-2 h-5 bg-primary/70 rounded-sm animate-pulse" />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

type Mode = "extract" | "repeats" | "topics" | "studyreport" | "analyse" | "difficulty" | "predict";

const ENDPOINT_MAP: Record<Mode, string> = {
  extract: "/api/analysis/ai-extract",
  repeats: "/api/analysis/ai-repeats",
  topics: "/api/analysis/ai-topics",
  studyreport: "/api/analysis/ai-studyreport",
  analyse: "/api/analysis/ai-report",
  difficulty: "/api/analysis/ai-difficulty",
  predict: "/api/analysis/ai-predict",
};

const RUN_LABEL: Record<Mode, string> = {
  extract: "Extract",
  repeats: "Find Repeats",
  topics: "Group Topics",
  studyreport: "Generate Report",
  analyse: "Analyse",
  difficulty: "Classify Difficulty",
  predict: "Predict Exam",
};

const VALID_MODES: Mode[] = ["extract", "repeats", "topics", "studyreport", "analyse", "difficulty", "predict"];

export default function AiAnalysis() {
  const search = useSearch();
  const { data: documents } = useListDocuments({});
  const completedDocs = (documents ?? []).filter((d) => d.status === "completed");

  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  // Read mode from URL query param (?mode=repeats etc.)
  const urlMode = new URLSearchParams(search).get("mode") as Mode | null;
  const initialMode: Mode = (urlMode && VALID_MODES.includes(urlMode)) ? urlMode : "repeats";
  const [mode, setMode] = useState<Mode>(initialMode);

  const [extractReport, setExtractReport] = useState("");
  const [repeatsReport, setRepeatsReport] = useState("");
  const [topicsReport, setTopicsReport] = useState("");
  const [studyReport, setStudyReport] = useState("");
  const [analyseReport, setAnalyseReport] = useState("");
  const [difficultyReport, setDifficultyReport] = useState("");
  const [predictReport, setPredictReport] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sub-feature states for study report add-ons
  const [checklistReport, setChecklistReport] = useState("");
  const [revisePlanReport, setRevisePlanReport] = useState("");
  const [subMode, setSubMode] = useState<"checklist" | "reviseplan" | null>(null);
  const [isSubStreaming, setIsSubStreaming] = useState(false);
  const subAbortRef = useRef<AbortController | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const currentResultRef = useRef("");

  // Pre-select all docs
  useEffect(() => {
    if (completedDocs.length > 0 && selectedIds.size === 0) {
      setSelectedIds(new Set(completedDocs.map((d) => d.id)));
    }
  }, [completedDocs.length]);

  // Auto-scroll while streaming
  useEffect(() => {
    if (isStreaming) bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [extractReport, repeatsReport, topicsReport, studyReport, analyseReport, isStreaming]);

  const toggleDoc = (id: number) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const selectAll = () => setSelectedIds(new Set(completedDocs.map((d) => d.id)));
  const selectNone = () => setSelectedIds(new Set());

  const reportMap: Record<Mode, string> = {
    extract: extractReport, repeats: repeatsReport, topics: topicsReport,
    studyreport: studyReport, analyse: analyseReport,
    difficulty: difficultyReport, predict: predictReport,
  };
  const setReportMap: Record<Mode, React.Dispatch<React.SetStateAction<string>>> = {
    extract: setExtractReport,
    repeats: setRepeatsReport,
    topics: setTopicsReport,
    studyreport: setStudyReport,
    analyse: setAnalyseReport,
    difficulty: setDifficultyReport,
    predict: setPredictReport,
  };

  const MODE_LABELS: Record<Mode, string> = {
    extract: "Extract Questions",
    repeats: "Find Repeats",
    topics: "Topic Groups",
    studyreport: "Study Report",
    analyse: "Deep Analysis",
    difficulty: "Difficulty Map",
    predict: "Exam Predictor",
  };

  const handleRun = async () => {
    if (selectedIds.size === 0 || isStreaming) return;

    setReportMap[mode]("");
    setError(null);
    setIsStreaming(true);
    currentResultRef.current = "";

    const controller = new AbortController();
    abortRef.current = controller;

    const endpoint = ENDPOINT_MAP[mode];
    const docIds = Array.from(selectedIds);
    const docNames = completedDocs
      .filter((d) => selectedIds.has(d.id))
      .map((d) => (d as any).name || (d as any).fileName || `Doc #${d.id}`);

    try {
      await streamFromEndpoint(
        endpoint,
        docIds,
        (chunk) => {
          currentResultRef.current += chunk;
          setReportMap[mode]((prev) => prev + chunk);
        },
        () => {
          setIsStreaming(false);
          try {
            localStorage.setItem(
              "pl_ai_last_result",
              JSON.stringify({
                mode,
                modeLabel: MODE_LABELS[mode],
                result: currentResultRef.current,
                documentIds: docIds,
                documentNames: docNames,
                timestamp: Date.now(),
              })
            );
          } catch {}
        },
        (msg) => { setError(msg); setIsStreaming(false); },
        controller.signal
      );
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        setError(err?.message ?? "Failed to connect to AI");
      }
      setIsStreaming(false);
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
  };

  const handleSubRun = async (type: "checklist" | "reviseplan") => {
    if (isStreaming || isSubStreaming || selectedIds.size === 0) return;

    if (type === "checklist") setChecklistReport("");
    else setRevisePlanReport("");

    setSubMode(type);
    setIsSubStreaming(true);

    const controller = new AbortController();
    subAbortRef.current = controller;

    const endpoint =
      type === "checklist"
        ? "/api/analysis/ai-checklist"
        : "/api/analysis/ai-reviseplan";

    try {
      await streamFromEndpoint(
        endpoint,
        Array.from(selectedIds),
        (chunk) => {
          if (type === "checklist") setChecklistReport((prev) => prev + chunk);
          else setRevisePlanReport((prev) => prev + chunk);
        },
        () => {
          setIsSubStreaming(false);
          setSubMode(null);
        },
        (msg) => {
          setError(msg);
          setIsSubStreaming(false);
          setSubMode(null);
        },
        controller.signal
      );
    } catch (err: any) {
      if (err?.name !== "AbortError") setError(err?.message ?? "Failed to generate");
      setIsSubStreaming(false);
      setSubMode(null);
    }
  };

  const handleSubStop = () => {
    subAbortRef.current?.abort();
    setIsSubStreaming(false);
    setSubMode(null);
  };

  const selectedCount = selectedIds.size;

  return (
    <Layout>
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2 sm:gap-3">
            <Sparkles className="w-6 h-6 sm:w-8 sm:h-8 text-primary shrink-0" />
            AI Paper Analysis
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Instantly find repeated questions across years — the #1 tool students use to ace exams
          </p>
        </div>

        <div className="flex gap-2">
          {isStreaming ? (
            <Button variant="destructive" onClick={handleStop}>
              <SquareX className="w-4 h-4 mr-2" /> Stop
            </Button>
          ) : (
            <Button
              onClick={handleRun}
              disabled={selectedCount === 0}
              className={cn(
                "shadow-md",
                mode === "repeats" && "bg-orange-500 hover:bg-orange-600 text-white",
                mode === "analyse" && "bg-violet-600 hover:bg-violet-700 text-white"
              )}
            >
              <Play className="w-4 h-4 mr-2" />
              {RUN_LABEL[mode]}{" "}
              {selectedCount > 0 ? `${selectedCount} Paper${selectedCount !== 1 ? "s" : ""}` : ""}
            </Button>
          )}
        </div>
      </div>

      {/* Repeats highlight strip — shown when on repeats or default landing */}
      {(mode === "repeats" || mode === "analyse") && (
        <div className={cn(
          "rounded-xl border px-3 py-3 sm:px-5 sm:py-4 mb-6 flex flex-col sm:flex-row gap-3 sm:items-center justify-between",
          mode === "repeats"
            ? "bg-orange-500/8 border-orange-500/25"
            : "bg-violet-500/8 border-violet-500/25"
        )}>
          <div className="flex items-start gap-3">
            {mode === "repeats" ? (
              <div className="p-2 rounded-lg bg-orange-500/15 shrink-0">
                <Flame className="w-5 h-5 text-orange-500" />
              </div>
            ) : (
              <div className="p-2 rounded-lg bg-violet-500/15 shrink-0">
                <BrainCircuit className="w-5 h-5 text-violet-500" />
              </div>
            )}
            <div>
              <p className={cn(
                "font-semibold text-sm",
                mode === "repeats" ? "text-orange-600 dark:text-orange-400" : "text-violet-600 dark:text-violet-400"
              )}>
                {mode === "repeats"
                  ? "Most-used feature: Find Repeated Questions"
                  : "Deep AI Analysis — full topic & insight breakdown"}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                {mode === "repeats"
                  ? "Upload 2+ papers from different years, select all, and click Find Repeats. Questions that appear multiple times are your exam hot-spots."
                  : "The AI reads every question and produces a structured report: topic clusters, repeated patterns, difficulty levels, and strategic study recommendations."}
              </p>
            </div>
          </div>
          <div className="shrink-0 flex items-center gap-2 flex-wrap">
            {mode === "repeats" ? (
              <>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-background/60 border border-border/40 rounded-full px-3 py-1">
                  <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" /> High (4×+)
                </div>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-background/60 border border-border/40 rounded-full px-3 py-1">
                  <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" /> Moderate (2–3×)
                </div>
              </>
            ) : (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-background/60 border border-border/40 rounded-full px-3 py-1">
                <Sparkles className="w-3 h-3 text-violet-500" /> Powered by OpenAI
              </div>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Left panel: doc selector + info */}
        <div className="lg:col-span-1 space-y-4">
          <DocSelector
            docs={completedDocs}
            selectedIds={selectedIds}
            onToggle={toggleDoc}
            onSelectAll={selectAll}
            onSelectNone={selectNone}
          />
        </div>

        {/* Right panel: tabbed output */}
        <div className="lg:col-span-3">
          {error && (
            <Card className="mb-4 border-destructive/30 bg-destructive/5">
              <CardContent className="p-4 flex items-start gap-3 text-destructive">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-sm">Failed</p>
                  <p className="text-sm mt-1 opacity-80">{error}</p>
                </div>
              </CardContent>
            </Card>
          )}

          <Tabs
            value={mode}
            onValueChange={(v) => { setMode(v as Mode); setError(null); }}
          >
            {/* ── Custom mode selector ── */}
            <div className="mb-5 space-y-3">
              {/* Featured row: Find Repeats + Deep Analysis */}
              <div className="grid grid-cols-2 gap-3">
                {/* Find Repeats */}
                <button
                  onClick={() => { setMode("repeats"); setError(null); }}
                  className={cn(
                    "flex items-center gap-2 sm:gap-3 rounded-xl border-2 px-2.5 sm:px-4 py-2.5 sm:py-3 text-left transition-all",
                    mode === "repeats"
                      ? "border-orange-500 bg-orange-500/12 shadow-md"
                      : "border-border/50 hover:border-orange-500/40 hover:bg-orange-500/5 bg-card"
                  )}
                >
                  <div className={cn(
                    "p-1.5 sm:p-2 rounded-lg shrink-0",
                    mode === "repeats" ? "bg-orange-500/20" : "bg-muted"
                  )}>
                    <Flame className={cn("w-4 h-4 sm:w-5 sm:h-5", mode === "repeats" ? "text-orange-500" : "text-muted-foreground")} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={cn("font-semibold text-xs sm:text-sm", mode === "repeats" ? "text-orange-600 dark:text-orange-400" : "text-foreground")}>
                        Find Repeats
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-orange-500 text-white leading-none shrink-0">
                        HOT
                      </span>
                    </div>
                    <p className="text-[11px] sm:text-xs text-muted-foreground mt-0.5 truncate">Cross-paper repeats</p>
                  </div>
                </button>

                {/* Deep Analysis */}
                <button
                  onClick={() => { setMode("analyse"); setError(null); }}
                  className={cn(
                    "flex items-center gap-2 sm:gap-3 rounded-xl border-2 px-2.5 sm:px-4 py-2.5 sm:py-3 text-left transition-all",
                    mode === "analyse"
                      ? "border-violet-500 bg-violet-500/12 shadow-md"
                      : "border-border/50 hover:border-violet-500/40 hover:bg-violet-500/5 bg-card"
                  )}
                >
                  <div className={cn(
                    "p-1.5 sm:p-2 rounded-lg shrink-0",
                    mode === "analyse" ? "bg-violet-500/20" : "bg-muted"
                  )}>
                    <BrainCircuit className={cn("w-4 h-4 sm:w-5 sm:h-5", mode === "analyse" ? "text-violet-500" : "text-muted-foreground")} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={cn("font-semibold text-xs sm:text-sm", mode === "analyse" ? "text-violet-600 dark:text-violet-400" : "text-foreground")}>
                        Deep Analysis
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-violet-500 text-white leading-none shrink-0">
                        AI
                      </span>
                    </div>
                    <p className="text-[11px] sm:text-xs text-muted-foreground mt-0.5 truncate">Full topic breakdown</p>
                  </div>
                </button>
              </div>

              {/* Secondary tools row */}
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { value: "extract",     icon: <ListOrdered className="w-3.5 h-3.5" />,  label: "Extract Questions" },
                    { value: "topics",      icon: <Layers      className="w-3.5 h-3.5" />,  label: "Topic Groups"      },
                    { value: "studyreport", icon: <GraduationCap className="w-3.5 h-3.5" />,label: "Study Report"      },
                    { value: "difficulty",  icon: <BarChart2   className="w-3.5 h-3.5" />,  label: "Difficulty Map"    },
                    { value: "predict",     icon: <Target      className="w-3.5 h-3.5" />,  label: "Exam Predictor"    },
                  ] as const
                ).map(({ value, icon, label }) => (
                  <button
                    key={value}
                    onClick={() => { setMode(value as Mode); setError(null); }}
                    className={cn(
                      "flex items-center gap-1.5 px-3 py-2 rounded-lg border text-sm font-medium transition-all",
                      mode === value
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border/50 hover:border-primary/40 hover:bg-secondary/60 text-muted-foreground hover:text-foreground bg-card"
                    )}
                  >
                    {icon}
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Hidden TabsList needed for Tabs context */}
            <TabsList className="hidden" />

            {/* ── EXTRACT TAB ── */}
            <TabsContent value="extract">
              {!extractReport && !isStreaming ? (
                <Card className="border-dashed border-2 bg-transparent shadow-none min-h-[400px]">
                  <CardContent className="flex flex-col items-center justify-center py-20 text-center h-full">
                    <div className="p-5 bg-primary/10 rounded-full mb-5">
                      <ListOrdered className="w-10 h-10 text-primary" />
                    </div>
                    <h3 className="text-xl font-semibold mb-2">Structured Question Extraction</h3>
                    <p className="text-muted-foreground max-w-md text-sm leading-relaxed">
                      Select papers and click <strong>Extract</strong>. Every question is pulled out,
                      renumbered as <code className="text-xs bg-secondary px-1 py-0.5 rounded">PaperN_Q1</code>,
                      stripped of instructions and headers, with original wording preserved exactly.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <Card className="border-border/50 shadow-sm">
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        <ListOrdered className="w-4 h-4 text-primary" />
                        Extracted Questions
                      </CardTitle>
                      <CardDescription className="text-xs mt-1">
                        {isStreaming && mode === "extract" ? (
                          <span className="flex items-center gap-1.5">
                            <span className="inline-block w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                            Extracting…
                          </span>
                        ) : (
                          `${selectedCount} paper${selectedCount !== 1 ? "s" : ""} processed`
                        )}
                      </CardDescription>
                    </div>
                    {!isStreaming && extractReport && (
                      <div className="flex items-center gap-2">
                        <CopyButton text={extractReport} />
                        <Link href="/export">
                          <Button size="sm" variant="outline" className="gap-1.5 text-xs h-8 border-primary/40 text-primary hover:bg-primary/10 hover:border-primary/70">
                            <Download className="w-3.5 h-3.5" /> Export
                          </Button>
                        </Link>
                      </div>
                    )}
                  </CardHeader>
                  <Separator />
                  <CardContent className="pt-6 pb-8">
                    <ExtractionRenderer text={extractReport} isStreaming={isStreaming && mode === "extract"} />
                    <div ref={bottomRef} />
                    {!isStreaming && extractReport && (
                      <div className="mt-6 pt-5 border-t border-border/40 flex items-center justify-between gap-3 flex-wrap">
                        <p className="text-xs text-muted-foreground">Save these results as a PDF, text, or JSON file.</p>
                        <Link href="/export">
                          <Button size="sm" className="gap-2">
                            <Download className="w-3.5 h-3.5" /> Export Results
                          </Button>
                        </Link>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            {/* ── REPEATS TAB ── */}
            <TabsContent value="repeats">
              {/* Banner: needs 2+ papers for best results */}
              {selectedCount < 2 && (
                <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/8 px-4 py-3 mb-4 text-sm">
                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-amber-600 dark:text-amber-400">Upload multiple exam papers for best results.</span>{" "}
                    <span className="text-muted-foreground">
                      Find Repeats compares questions <em>across</em> papers from different years.
                      {selectedCount === 0
                        ? " Select at least one paper to continue, or upload more papers to find cross-year repeats."
                        : " Only one paper is selected — the AI will look for similar questions within it, but uploading papers from other years will reveal true cross-paper repeats."}
                    </span>
                  </div>
                </div>
              )}
              {!repeatsReport && !isStreaming ? (
                <Card className="border-2 border-orange-500/30 bg-orange-500/4 shadow-none min-h-[360px]">
                  <CardContent className="flex flex-col items-center justify-center py-14 text-center h-full">
                    <div className="p-5 bg-orange-500/15 rounded-full mb-5">
                      <Flame className="w-11 h-11 text-orange-500" />
                    </div>
                    <h3 className="text-xl font-bold mb-2">Find Your Exam Hot-Spots</h3>
                    <p className="text-muted-foreground max-w-md text-sm leading-relaxed">
                      The AI scans every question across all selected papers and surfaces the ones that
                      appear <strong>multiple times</strong>. Repeated questions are the highest-probability
                      topics — prioritise these in your revision.
                    </p>
                    <div className="mt-6 flex flex-col sm:flex-row gap-3 text-xs">
                      <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 font-medium">
                        <Flame className="w-3.5 h-3.5 shrink-0" /> Must Study (4× repeats)
                      </div>
                      <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-orange-500/10 border border-orange-500/20 text-orange-600 dark:text-orange-400 font-medium">
                        <TrendingUp className="w-3.5 h-3.5 shrink-0" /> High Priority (3× repeats)
                      </div>
                      <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 font-medium">
                        <RefreshCw className="w-3.5 h-3.5 shrink-0" /> Moderate (2× repeats)
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground mt-5">
                      Select <strong>2 or more papers</strong> from the left panel, then click{" "}
                      <strong className="text-orange-500">Find Repeats</strong>
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <Card className="border-border/50 shadow-sm">
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        <RefreshCw className="w-4 h-4 text-primary" />
                        Repeated Questions
                      </CardTitle>
                      <CardDescription className="text-xs mt-1">
                        {isStreaming && mode === "repeats" ? (
                          <span className="flex items-center gap-1.5">
                            <span className="inline-block w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                            Scanning for repeats…
                          </span>
                        ) : (
                          `${selectedCount} paper${selectedCount !== 1 ? "s" : ""} scanned`
                        )}
                      </CardDescription>
                    </div>
                    {!isStreaming && repeatsReport && (
                      <div className="flex items-center gap-2">
                        <CopyButton text={repeatsReport} />
                        <Link href="/export">
                          <Button
                            size="sm"
                            variant="outline"
                            className="gap-1.5 text-xs h-8 border-orange-500/40 text-orange-600 dark:text-orange-400 hover:bg-orange-500/10 hover:border-orange-500/70"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Export
                          </Button>
                        </Link>
                      </div>
                    )}
                  </CardHeader>
                  <Separator />
                  <CardContent className="pt-6 pb-8">
                    <RepeatsRenderer text={repeatsReport} isStreaming={isStreaming && mode === "repeats"} />
                    <div ref={bottomRef} />
                    {!isStreaming && repeatsReport && (
                      <div className="mt-6 pt-5 border-t border-border/40 flex items-center justify-between gap-3 flex-wrap">
                        <p className="text-xs text-muted-foreground">
                          Save these results as a PDF, text, or JSON file.
                        </p>
                        <Link href="/export">
                          <Button
                            size="sm"
                            className="gap-2 bg-orange-500 hover:bg-orange-600 text-white"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Export Results
                          </Button>
                        </Link>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            {/* ── TOPICS TAB ── */}
            <TabsContent value="topics">
              {!topicsReport && !isStreaming ? (
                <Card className="border-dashed border-2 bg-transparent shadow-none min-h-[400px]">
                  <CardContent className="flex flex-col items-center justify-center py-20 text-center h-full">
                    <div className="p-5 bg-primary/10 rounded-full mb-5">
                      <Layers className="w-10 h-10 text-primary" />
                    </div>
                    <h3 className="text-xl font-semibold mb-2">Topic-Based Question Grouping</h3>
                    <p className="text-muted-foreground max-w-md text-sm leading-relaxed">
                      Select papers and click <strong>Group Topics</strong>. The AI clusters every question by
                      the concept it tests — even when wording differs — then ranks the groups largest-first
                      so you can see which topics are examined most often.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <Card className="border-border/50 shadow-sm">
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        <Layers className="w-4 h-4 text-primary" />
                        Topic Groups
                      </CardTitle>
                      <CardDescription className="text-xs mt-1">
                        {isStreaming && mode === "topics" ? (
                          <span className="flex items-center gap-1.5">
                            <span className="inline-block w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                            Grouping by topic…
                          </span>
                        ) : (
                          `${selectedCount} paper${selectedCount !== 1 ? "s" : ""} grouped`
                        )}
                      </CardDescription>
                    </div>
                    {!isStreaming && topicsReport && (
                      <div className="flex items-center gap-2">
                        <CopyButton text={topicsReport} />
                        <Link href="/export">
                          <Button size="sm" variant="outline" className="gap-1.5 text-xs h-8 border-primary/40 text-primary hover:bg-primary/10 hover:border-primary/70">
                            <Download className="w-3.5 h-3.5" /> Export
                          </Button>
                        </Link>
                      </div>
                    )}
                  </CardHeader>
                  <Separator />
                  <CardContent className="pt-6 pb-8">
                    <TopicsRenderer text={topicsReport} isStreaming={isStreaming && mode === "topics"} />
                    <div ref={bottomRef} />
                    {!isStreaming && topicsReport && (
                      <div className="mt-6 pt-5 border-t border-border/40 flex items-center justify-between gap-3 flex-wrap">
                        <p className="text-xs text-muted-foreground">Save these results as a PDF, text, or JSON file.</p>
                        <Link href="/export">
                          <Button size="sm" className="gap-2">
                            <Download className="w-3.5 h-3.5" /> Export Results
                          </Button>
                        </Link>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            {/* ── STUDY REPORT TAB ── */}
            <TabsContent value="studyreport">
              {!studyReport && !isStreaming ? (
                <Card className="border-dashed border-2 bg-transparent shadow-none min-h-[400px]">
                  <CardContent className="flex flex-col items-center justify-center py-20 text-center h-full">
                    <div className="p-5 bg-primary/10 rounded-full mb-5">
                      <GraduationCap className="w-10 h-10 text-primary" />
                    </div>
                    <h3 className="text-xl font-semibold mb-2">Comprehensive Student Study Report</h3>
                    <p className="text-muted-foreground max-w-md text-sm leading-relaxed">
                      Select papers and click <strong>Generate Report</strong>. The AI produces a full
                      student-ready report: executive summary, repeated questions ranked by frequency,
                      topic clusters, a <span className="text-red-500 font-medium">HIGH</span> /
                      <span className="text-amber-500 font-medium mx-1">MEDIUM</span> /
                      <span className="text-blue-500 font-medium">REVIEW</span> priority study list,
                      and a breakdown by paper.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-6">
                  {/* Main study report */}
                  <Card className="border-border/50 shadow-sm">
                    <CardHeader className="pb-3 flex flex-row items-center justify-between">
                      <div>
                        <CardTitle className="text-base flex items-center gap-2">
                          <GraduationCap className="w-4 h-4 text-primary" />
                          Student Study Report
                        </CardTitle>
                        <CardDescription className="text-xs mt-1">
                          {isStreaming && mode === "studyreport" ? (
                            <span className="flex items-center gap-1.5">
                              <span className="inline-block w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                              Generating report…
                            </span>
                          ) : (
                            `${selectedCount} paper${selectedCount !== 1 ? "s" : ""} analysed`
                          )}
                        </CardDescription>
                      </div>
                      {!isStreaming && studyReport && (
                        <div className="flex items-center gap-2">
                          <CopyButton text={studyReport} />
                          <Link href="/export">
                            <Button size="sm" variant="outline" className="gap-1.5 text-xs h-8 border-primary/40 text-primary hover:bg-primary/10 hover:border-primary/70">
                              <Download className="w-3.5 h-3.5" /> Export
                            </Button>
                          </Link>
                        </div>
                      )}
                    </CardHeader>
                    <Separator />
                    <CardContent className="pt-6 pb-8">
                      <StudyReportRenderer text={studyReport} isStreaming={isStreaming && mode === "studyreport"} />
                      <div ref={bottomRef} />
                      {!isStreaming && studyReport && (
                        <div className="mt-6 pt-5 border-t border-border/40 flex items-center justify-between gap-3 flex-wrap">
                          <p className="text-xs text-muted-foreground">Save these results as a PDF, text, or JSON file.</p>
                          <Link href="/export">
                            <Button size="sm" className="gap-2">
                              <Download className="w-3.5 h-3.5" /> Export Results
                            </Button>
                          </Link>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* Action buttons — shown after the study report finishes */}
                  {!isStreaming && studyReport && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Practice Checklist */}
                      <Card
                        className={cn(
                          "border-border/50 cursor-pointer group transition-all hover:shadow-md",
                          isSubStreaming && subMode === "checklist" && "ring-2 ring-primary/30"
                        )}
                      >
                        <CardContent className="p-5">
                          <div className="flex items-center gap-3 mb-3">
                            <div className="p-2 bg-blue-500/10 rounded-lg">
                              <ClipboardList className="w-5 h-5 text-blue-500" />
                            </div>
                            <div>
                              <p className="font-semibold text-sm">Must-Practice Checklist</p>
                              <p className="text-xs text-muted-foreground">
                                Topic-by-topic tasks with tick-off checkboxes
                              </p>
                            </div>
                          </div>
                          <Button
                            size="sm"
                            variant={checklistReport ? "outline" : "default"}
                            className="w-full gap-2"
                            disabled={isSubStreaming || isStreaming}
                            onClick={() => handleSubRun("checklist")}
                          >
                            {isSubStreaming && subMode === "checklist" ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                Generating…
                              </>
                            ) : checklistReport ? (
                              <>
                                <RefreshCw className="w-3.5 h-3.5" />
                                Regenerate Checklist
                              </>
                            ) : (
                              <>
                                <ClipboardList className="w-3.5 h-3.5" />
                                Generate Checklist
                              </>
                            )}
                          </Button>
                        </CardContent>
                      </Card>

                      {/* Revision Plan */}
                      <Card
                        className={cn(
                          "border-border/50 cursor-pointer group transition-all hover:shadow-md",
                          isSubStreaming && subMode === "reviseplan" && "ring-2 ring-primary/30"
                        )}
                      >
                        <CardContent className="p-5">
                          <div className="flex items-center gap-3 mb-3">
                            <div className="p-2 bg-purple-500/10 rounded-lg">
                              <CalendarDays className="w-5 h-5 text-purple-500" />
                            </div>
                            <div>
                              <p className="font-semibold text-sm">Week-by-Week Revision Plan</p>
                              <p className="text-xs text-muted-foreground">
                                Structured schedule with daily tasks you can tick off
                              </p>
                            </div>
                          </div>
                          <Button
                            size="sm"
                            variant={revisePlanReport ? "outline" : "default"}
                            className="w-full gap-2"
                            disabled={isSubStreaming || isStreaming}
                            onClick={() => handleSubRun("reviseplan")}
                          >
                            {isSubStreaming && subMode === "reviseplan" ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                Generating…
                              </>
                            ) : revisePlanReport ? (
                              <>
                                <RefreshCw className="w-3.5 h-3.5" />
                                Regenerate Plan
                              </>
                            ) : (
                              <>
                                <CalendarDays className="w-3.5 h-3.5" />
                                Generate Revision Plan
                              </>
                            )}
                          </Button>
                        </CardContent>
                      </Card>
                    </div>
                  )}

                  {/* Checklist output */}
                  {(checklistReport || (isSubStreaming && subMode === "checklist")) && (
                    <Card className="border-border/50 shadow-sm">
                      <CardHeader className="pb-3 flex flex-row items-center justify-between">
                        <div>
                          <CardTitle className="text-base flex items-center gap-2">
                            <ClipboardList className="w-4 h-4 text-blue-500" />
                            Must-Practice Checklist
                          </CardTitle>
                          <CardDescription className="text-xs mt-1">
                            {isSubStreaming && subMode === "checklist" ? (
                              <span className="flex items-center gap-1.5">
                                <span className="inline-block w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
                                Generating checklist…
                              </span>
                            ) : (
                              "Click tasks to mark them complete"
                            )}
                          </CardDescription>
                        </div>
                        <div className="flex gap-2">
                          {isSubStreaming && subMode === "checklist" && (
                            <Button variant="destructive" size="sm" onClick={handleSubStop}>
                              <SquareX className="w-3.5 h-3.5 mr-1.5" /> Stop
                            </Button>
                          )}
                          {!isSubStreaming && checklistReport && <CopyButton text={checklistReport} />}
                        </div>
                      </CardHeader>
                      <Separator />
                      <CardContent className="pt-5 pb-6">
                        <InteractiveChecklistRenderer
                          text={checklistReport}
                          isStreaming={isSubStreaming && subMode === "checklist"}
                        />
                      </CardContent>
                    </Card>
                  )}

                  {/* Revision plan output */}
                  {(revisePlanReport || (isSubStreaming && subMode === "reviseplan")) && (
                    <Card className="border-border/50 shadow-sm">
                      <CardHeader className="pb-3 flex flex-row items-center justify-between">
                        <div>
                          <CardTitle className="text-base flex items-center gap-2">
                            <CalendarDays className="w-4 h-4 text-purple-500" />
                            Week-by-Week Revision Plan
                          </CardTitle>
                          <CardDescription className="text-xs mt-1">
                            {isSubStreaming && subMode === "reviseplan" ? (
                              <span className="flex items-center gap-1.5">
                                <span className="inline-block w-2 h-2 rounded-full bg-purple-500 animate-pulse" />
                                Building your revision plan…
                              </span>
                            ) : (
                              "Tick off each day's tasks as you complete them"
                            )}
                          </CardDescription>
                        </div>
                        <div className="flex gap-2">
                          {isSubStreaming && subMode === "reviseplan" && (
                            <Button variant="destructive" size="sm" onClick={handleSubStop}>
                              <SquareX className="w-3.5 h-3.5 mr-1.5" /> Stop
                            </Button>
                          )}
                          {!isSubStreaming && revisePlanReport && <CopyButton text={revisePlanReport} />}
                        </div>
                      </CardHeader>
                      <Separator />
                      <CardContent className="pt-5 pb-6">
                        <InteractiveChecklistRenderer
                          text={revisePlanReport}
                          isStreaming={isSubStreaming && subMode === "reviseplan"}
                        />
                      </CardContent>
                    </Card>
                  )}
                </div>
              )}
            </TabsContent>

            {/* ── ANALYSE TAB ── */}
            <TabsContent value="analyse">
              {!analyseReport && !isStreaming ? (
                <Card className="border-dashed border-2 bg-transparent shadow-none min-h-[400px]">
                  <CardContent className="flex flex-col items-center justify-center py-20 text-center h-full">
                    <div className="p-5 bg-primary/10 rounded-full mb-5">
                      <BrainCircuit className="w-10 h-10 text-primary" />
                    </div>
                    <h3 className="text-xl font-semibold mb-2">AI Similarity Analysis</h3>
                    <p className="text-muted-foreground max-w-md text-sm leading-relaxed">
                      Select papers and click <strong>Analyse</strong>. The AI identifies exact repeats,
                      conceptually similar questions, ranks them by frequency, and cites every paper.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <Card className="border-border/50 shadow-sm">
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        <BrainCircuit className="w-4 h-4 text-primary" />
                        Analysis Report
                      </CardTitle>
                      <CardDescription className="text-xs mt-1">
                        {isStreaming && mode === "analyse" ? (
                          <span className="flex items-center gap-1.5">
                            <span className="inline-block w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                            Generating…
                          </span>
                        ) : (
                          `${selectedCount} paper${selectedCount !== 1 ? "s" : ""} analysed`
                        )}
                      </CardDescription>
                    </div>
                    {!isStreaming && analyseReport && (
                      <div className="flex items-center gap-2">
                        <CopyButton text={analyseReport} />
                        <Link href="/export">
                          <Button size="sm" variant="outline" className="gap-1.5 text-xs h-8 border-primary/40 text-primary hover:bg-primary/10 hover:border-primary/70">
                            <Download className="w-3.5 h-3.5" /> Export
                          </Button>
                        </Link>
                      </div>
                    )}
                  </CardHeader>
                  <Separator />
                  <CardContent className="pt-6 pb-8">
                    <MarkdownRenderer text={analyseReport} />
                    {isStreaming && mode === "analyse" && (
                      <span className="inline-block w-2 h-5 bg-primary/70 rounded-sm animate-pulse ml-0.5 align-middle" />
                    )}
                    <div ref={bottomRef} />
                    {!isStreaming && analyseReport && (
                      <div className="mt-6 pt-5 border-t border-border/40 flex items-center justify-between gap-3 flex-wrap">
                        <p className="text-xs text-muted-foreground">Save these results as a PDF, text, or JSON file.</p>
                        <Link href="/export">
                          <Button size="sm" className="gap-2">
                            <Download className="w-3.5 h-3.5" /> Export Results
                          </Button>
                        </Link>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            {/* ── DIFFICULTY MAP TAB ── */}
            <TabsContent value="difficulty">
              {!difficultyReport && !isStreaming ? (
                <Card className="border-dashed border-2 bg-transparent shadow-none min-h-[400px]">
                  <CardContent className="flex flex-col items-center justify-center py-20 text-center h-full">
                    <div className="p-5 bg-primary/10 rounded-full mb-5">
                      <BarChart2 className="w-10 h-10 text-primary" />
                    </div>
                    <h3 className="text-xl font-semibold mb-2">Question Difficulty Map</h3>
                    <p className="text-muted-foreground max-w-md text-sm leading-relaxed">
                      Select papers and click <strong>Classify Difficulty</strong>. Every question is
                      rated <span className="text-emerald-500 font-medium">Easy</span>,{" "}
                      <span className="text-amber-500 font-medium">Medium</span>, or{" "}
                      <span className="text-red-500 font-medium">Hard</span> using Bloom's taxonomy
                      — cognitive demand, concept depth, and marks — with a full distribution summary.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <Card className="border-border/50 shadow-sm">
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        <BarChart2 className="w-4 h-4 text-primary" />
                        Difficulty Classification
                      </CardTitle>
                      <CardDescription className="text-xs mt-1">
                        {isStreaming && mode === "difficulty" ? (
                          <span className="flex items-center gap-1.5">
                            <span className="inline-block w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                            Classifying questions…
                          </span>
                        ) : (
                          `${selectedCount} paper${selectedCount !== 1 ? "s" : ""} classified`
                        )}
                      </CardDescription>
                    </div>
                    {!isStreaming && difficultyReport && (
                      <div className="flex items-center gap-2">
                        <CopyButton text={difficultyReport} />
                        <Link href="/export">
                          <Button size="sm" variant="outline" className="gap-1.5 text-xs h-8 border-primary/40 text-primary hover:bg-primary/10 hover:border-primary/70">
                            <Download className="w-3.5 h-3.5" /> Export
                          </Button>
                        </Link>
                      </div>
                    )}
                  </CardHeader>
                  <Separator />
                  <CardContent className="pt-6 pb-8">
                    <DifficultyRenderer text={difficultyReport} isStreaming={isStreaming && mode === "difficulty"} />
                    <div ref={bottomRef} />
                    {!isStreaming && difficultyReport && (
                      <div className="mt-6 pt-5 border-t border-border/40 flex items-center justify-between gap-3 flex-wrap">
                        <p className="text-xs text-muted-foreground">Save these results as a PDF, text, or JSON file.</p>
                        <Link href="/export">
                          <Button size="sm" className="gap-2">
                            <Download className="w-3.5 h-3.5" /> Export Results
                          </Button>
                        </Link>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            {/* ── EXAM PREDICTOR TAB ── */}
            <TabsContent value="predict">
              {!predictReport && !isStreaming ? (
                <Card className="border-dashed border-2 bg-transparent shadow-none min-h-[400px]">
                  <CardContent className="flex flex-col items-center justify-center py-20 text-center h-full">
                    <div className="p-5 bg-primary/10 rounded-full mb-5">
                      <Target className="w-10 h-10 text-primary" />
                    </div>
                    <h3 className="text-xl font-semibold mb-2">AI Exam Question Predictor</h3>
                    <p className="text-muted-foreground max-w-md text-sm leading-relaxed">
                      Select papers and click <strong>Predict Exam</strong>. The AI analyses repetition
                      frequency, topic gaps, and year-on-year patterns to predict which questions and
                      topics are most likely to appear in your <em>next</em> exam — ranked by{" "}
                      <span className="text-primary font-medium">High</span>,{" "}
                      <span className="text-amber-500 font-medium">Medium</span>, and{" "}
                      <span className="text-muted-foreground font-medium">Low</span> confidence.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <Card className="border-border/50 shadow-sm">
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        <Target className="w-4 h-4 text-primary" />
                        Exam Predictions
                      </CardTitle>
                      <CardDescription className="text-xs mt-1">
                        {isStreaming && mode === "predict" ? (
                          <span className="flex items-center gap-1.5">
                            <span className="inline-block w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                            Analysing patterns…
                          </span>
                        ) : (
                          `${selectedCount} paper${selectedCount !== 1 ? "s" : ""} analysed`
                        )}
                      </CardDescription>
                    </div>
                    {!isStreaming && predictReport && (
                      <div className="flex items-center gap-2">
                        <CopyButton text={predictReport} />
                        <Link href="/export">
                          <Button size="sm" variant="outline" className="gap-1.5 text-xs h-8 border-primary/40 text-primary hover:bg-primary/10 hover:border-primary/70">
                            <Download className="w-3.5 h-3.5" /> Export
                          </Button>
                        </Link>
                      </div>
                    )}
                  </CardHeader>
                  <Separator />
                  <CardContent className="pt-6 pb-8">
                    <PredictionRenderer text={predictReport} isStreaming={isStreaming && mode === "predict"} />
                    <div ref={bottomRef} />
                    {!isStreaming && predictReport && (
                      <div className="mt-6 pt-5 border-t border-border/40 flex items-center justify-between gap-3 flex-wrap">
                        <p className="text-xs text-muted-foreground">Save these results as a PDF, text, or JSON file.</p>
                        <Link href="/export">
                          <Button size="sm" className="gap-2">
                            <Download className="w-3.5 h-3.5" /> Export Results
                          </Button>
                        </Link>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </Layout>
  );
}
