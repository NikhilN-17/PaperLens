import { useState, useEffect } from "react";
import { Layout } from "@/components/layout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Download, FileText, Sparkles, ChevronDown, ChevronUp, X, FileJson, CheckCircle2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import jsPDF from "jspdf";

interface AiLastResult {
  mode: string;
  modeLabel: string;
  result: string;
  documentIds: number[];
  documentNames: string[];
  timestamp: number;
}

type ExportFormat = "pdf" | "text" | "json";
type FontStyle = "classic" | "modern" | "academic" | "bold";

const FORMAT_OPTIONS: { id: ExportFormat; label: string; ext: string; description: string; icon: React.ReactNode }[] = [
  {
    id: "pdf",
    label: "PDF Report",
    ext: ".pdf",
    description: "Formatted, print-ready document with styled headings.",
    icon: <FileText className="w-5 h-5" />,
  },
  {
    id: "text",
    label: "Plain Text",
    ext: ".txt",
    description: "Simple text file — easy to copy, paste, or open anywhere.",
    icon: <FileText className="w-5 h-5" />,
  },
  {
    id: "json",
    label: "JSON Data",
    ext: ".json",
    description: "Structured data — ideal for developers or further processing.",
    icon: <FileJson className="w-5 h-5" />,
  },
];

interface PdfStyle {
  id: FontStyle;
  label: string;
  tagline: string;
  font: "helvetica" | "times" | "courier";
  accentRgb: [number, number, number];
  headerBgRgb: [number, number, number];
  headerTextRgb: [number, number, number];
  bodyRgb: [number, number, number];
  previewAccent: string;
  previewBg: string;
  previewBar: string;
}

const PDF_STYLES: PdfStyle[] = [
  {
    id: "classic",
    label: "Classic",
    tagline: "Clean & Professional",
    font: "helvetica",
    accentRgb: [99, 102, 241],
    headerBgRgb: [99, 102, 241],
    headerTextRgb: [255, 255, 255],
    bodyRgb: [30, 30, 30],
    previewAccent: "#6366f1",
    previewBg: "#eef2ff",
    previewBar: "#6366f1",
  },
  {
    id: "modern",
    label: "Modern",
    tagline: "Minimal & Sleek",
    font: "helvetica",
    accentRgb: [15, 23, 42],
    headerBgRgb: [15, 23, 42],
    headerTextRgb: [248, 250, 252],
    bodyRgb: [51, 65, 85],
    previewAccent: "#0f172a",
    previewBg: "#f8fafc",
    previewBar: "#0f172a",
  },
  {
    id: "academic",
    label: "Academic",
    tagline: "Formal & Scholarly",
    font: "times",
    accentRgb: [185, 28, 28],
    headerBgRgb: [185, 28, 28],
    headerTextRgb: [255, 255, 255],
    bodyRgb: [20, 20, 20],
    previewAccent: "#b91c1c",
    previewBg: "#fff7f7",
    previewBar: "#b91c1c",
  },
  {
    id: "bold",
    label: "Bold",
    tagline: "Strong & High-Contrast",
    font: "helvetica",
    accentRgb: [5, 150, 105],
    headerBgRgb: [6, 78, 59],
    headerTextRgb: [236, 253, 245],
    bodyRgb: [17, 24, 39],
    previewAccent: "#059669",
    previewBg: "#ecfdf5",
    previewBar: "#064e3b",
  },
];

function StylePreviewCard({ style, selected, onSelect }: { style: PdfStyle; selected: boolean; onSelect: () => void }) {
  return (
    <button
      onClick={onSelect}
      className={cn(
        "relative text-left rounded-xl border-2 transition-all focus:outline-none overflow-hidden",
        selected
          ? "border-primary bg-primary/8 shadow-md"
          : "border-border/50 bg-card hover:border-border hover:shadow-sm"
      )}
    >
      {selected && (
        <CheckCircle2 className="absolute top-2.5 right-2.5 w-4 h-4 text-primary z-10" />
      )}

      {/* Mini PDF preview */}
      <div className="mx-3 mt-3 rounded-lg overflow-hidden border border-border/20 shadow-sm"
           style={{ background: "#fff" }}>
        {/* Header bar */}
        <div className="h-3 flex items-center px-2 gap-1" style={{ background: style.previewBar }}>
          <div className="w-8 h-1 rounded-full" style={{ background: "rgba(255,255,255,0.7)" }} />
        </div>
        {/* Content lines */}
        <div className="px-2 py-1.5 space-y-1" style={{ background: style.previewBg }}>
          <div className="h-1.5 rounded-full w-3/4" style={{ background: style.previewAccent, opacity: 0.85 }} />
          <div className="h-1 rounded-full w-full bg-gray-300" />
          <div className="h-1 rounded-full w-5/6 bg-gray-300" />
          <div className="h-1 rounded-full w-2/3 bg-gray-300" />
          <div className="h-1.5 rounded-full w-1/2 mt-1" style={{ background: style.previewAccent, opacity: 0.6 }} />
          <div className="h-1 rounded-full w-full bg-gray-300" />
          <div className="h-1 rounded-full w-3/4 bg-gray-300" />
        </div>
      </div>

      {/* Label */}
      <div className="px-3 py-2.5">
        <p className="text-sm font-semibold">{style.label}</p>
        <p className="text-xs text-muted-foreground mt-0.5">{style.tagline}</p>
        <p className="text-[10px] font-mono text-muted-foreground/50 mt-1">
          {style.font === "times" ? "Times Roman" : style.font === "courier" ? "Courier" : "Helvetica"}
        </p>
      </div>
    </button>
  );
}

export default function Export() {
  const [aiResult, setAiResult] = useState<AiLastResult | null>(null);
  const [aiExpanded, setAiExpanded] = useState(true);
  const [selectedFormat, setSelectedFormat] = useState<ExportFormat | null>(null);
  const [selectedStyle, setSelectedStyle] = useState<FontStyle>("classic");
  const { toast } = useToast();

  useEffect(() => {
    try {
      const raw = localStorage.getItem("pl_ai_last_result");
      if (raw) setAiResult(JSON.parse(raw));
    } catch {}
  }, []);

  const dismissAiResult = () => {
    setAiResult(null);
    setSelectedFormat(null);
    try { localStorage.removeItem("pl_ai_last_result"); } catch {}
  };

  const handleDownload = () => {
    if (!aiResult || !selectedFormat) return;
    switch (selectedFormat) {
      case "pdf":  return handleDownloadAiPdf();
      case "text": return handleDownloadText();
      case "json": return handleDownloadAiJson();
    }
  };

  const handleDownloadText = () => {
    if (!aiResult) return;
    // Build a clean, readable text format
    const lines: string[] = [
      "═══════════════════════════════════════════════════",
      `  PaperLens – ${aiResult.modeLabel}`,
      "═══════════════════════════════════════════════════",
      "",
      aiResult.documentNames.length > 0
        ? `Documents: ${aiResult.documentNames.join(", ")}`
        : "",
      `Generated: ${new Date(aiResult.timestamp).toLocaleString()}`,
      "",
      "───────────────────────────────────────────────────",
      "",
      aiResult.result,
      "",
      "───────────────────────────────────────────────────",
      "Generated by PaperLens – Question Paper Analyzer",
    ].filter((l) => l !== undefined);

    const blob = new Blob([lines.join("\n")], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `paperlens-${aiResult.mode}-${new Date(aiResult.timestamp).toISOString().split("T")[0]}.txt`;
    document.body.appendChild(a);
    a.click();
    URL.revokeObjectURL(url);
    document.body.removeChild(a);
    toast({ title: "Downloaded", description: "AI analysis result saved as text file." });
  };

  const handleDownloadAiJson = () => {
    if (!aiResult) return;
    const payload = {
      exportedBy: "PaperLens",
      exportedAt: new Date().toISOString(),
      analysis: {
        mode: aiResult.mode,
        modeLabel: aiResult.modeLabel,
        generatedAt: new Date(aiResult.timestamp).toISOString(),
        documents: aiResult.documentNames,
        documentIds: aiResult.documentIds,
        result: aiResult.result,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `paperlens-${aiResult.mode}-${new Date(aiResult.timestamp).toISOString().split("T")[0]}.json`;
    document.body.appendChild(a);
    a.click();
    URL.revokeObjectURL(url);
    document.body.removeChild(a);
    toast({ title: "Downloaded", description: "AI analysis result saved as JSON file." });
  };

  const handleDownloadAiPdf = () => {
    if (!aiResult) return;
    const style = PDF_STYLES.find((s) => s.id === selectedStyle) ?? PDF_STYLES[0];

    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 18;
    const maxLineW = pageW - margin * 2;
    let y = margin;

    const addPage = () => { doc.addPage(); y = margin; };
    const checkY = (needed: number) => { if (y + needed > pageH - margin) addPage(); };

    // ── Header bar ────────────────────────────────────────────────────────────
    doc.setFillColor(...style.headerBgRgb);
    doc.rect(0, 0, pageW, 14, "F");
    doc.setTextColor(...style.headerTextRgb);
    doc.setFontSize(9);
    doc.setFont(style.font, "bold");
    doc.text("PaperLens  ·  AI Analysis Report", margin, 9.5);
    y = 22;

    // ── Title ─────────────────────────────────────────────────────────────────
    doc.setTextColor(...style.bodyRgb);
    doc.setFontSize(18);
    doc.setFont(style.font, "bold");
    doc.text(aiResult.modeLabel, margin, y);
    y += 8;

    // ── Metadata ──────────────────────────────────────────────────────────────
    doc.setFontSize(9);
    doc.setFont(style.font, "normal");
    doc.setTextColor(120, 120, 120);
    if (aiResult.documentNames.length > 0) {
      const docLine = `Documents: ${aiResult.documentNames.join(", ")}`;
      const wrapped = doc.splitTextToSize(docLine, maxLineW);
      doc.text(wrapped, margin, y);
      y += wrapped.length * 5;
    }
    doc.text(`Generated: ${new Date(aiResult.timestamp).toLocaleString()}`, margin, y);
    y += 4;

    // ── Divider ───────────────────────────────────────────────────────────────
    doc.setDrawColor(...style.accentRgb);
    doc.setLineWidth(0.5);
    doc.line(margin, y, pageW - margin, y);
    y += 8;

    // ── Body text ─────────────────────────────────────────────────────────────
    const lines = aiResult.result.split("\n");
    for (const line of lines) {
      const trimmed = line.trim();

      if (!trimmed) { y += 3; continue; }

      if (trimmed.startsWith("---") || trimmed.startsWith("═══") || trimmed.startsWith("───")) {
        checkY(6);
        doc.setDrawColor(200, 200, 200);
        doc.setLineWidth(0.3);
        doc.line(margin, y, pageW - margin, y);
        y += 5;
        continue;
      }

      // Detect headings: lines starting with ##, [SECTION], or ending with :
      const isHeading =
        /^##\s+/.test(trimmed) ||
        /^\[.+\]$/.test(trimmed) ||
        /^(?:TOPIC|PREDICTION|REPEATED|DIFFICULTY|GROUP|SUMMARY|QUESTION|FREQUENCY)/i.test(trimmed) ||
        (/^[A-Z ]{4,}$/.test(trimmed) && trimmed.length < 60);

      const isBullet = trimmed.startsWith("•") || trimmed.startsWith("-") || trimmed.startsWith("*");
      const isNumbered = /^\d+[\.\)]/.test(trimmed);

      const cleanLine = trimmed
        .replace(/^##\s*/, "")
        .replace(/^\*\*(.*)\*\*$/, "$1");

      if (isHeading) {
        checkY(10);
        doc.setFontSize(10.5);
        doc.setFont(style.font, "bold");
        doc.setTextColor(...style.accentRgb);
        const wrapped = doc.splitTextToSize(cleanLine, maxLineW);
        checkY(wrapped.length * 6);
        doc.text(wrapped, margin, y);
        y += wrapped.length * 6;
      } else if (isBullet || isNumbered) {
        checkY(6);
        doc.setFontSize(9.5);
        doc.setFont(style.font, "normal");
        doc.setTextColor(...style.bodyRgb);
        const indent = margin + 4;
        const wrapped = doc.splitTextToSize(cleanLine, maxLineW - 4);
        checkY(wrapped.length * 5.2);
        doc.text(wrapped, indent, y);
        y += wrapped.length * 5.2;
      } else {
        checkY(6);
        doc.setFontSize(9.5);
        doc.setFont(style.font, "normal");
        doc.setTextColor(...style.bodyRgb);
        const wrapped = doc.splitTextToSize(cleanLine, maxLineW);
        checkY(wrapped.length * 5.2);
        doc.text(wrapped, margin, y);
        y += wrapped.length * 5.2;
      }
    }

    // ── Footer on every page ──────────────────────────────────────────────────
    const totalPages = doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setFillColor(...style.headerBgRgb);
      doc.rect(0, pageH - 10, pageW, 10, "F");
      doc.setFontSize(7.5);
      doc.setFont(style.font, "normal");
      doc.setTextColor(...style.headerTextRgb);
      doc.text(
        `PaperLens  ·  ${aiResult.modeLabel}  ·  Page ${i} of ${totalPages}`,
        margin,
        pageH - 3.5
      );
    }

    const filename = `paperlens-${aiResult.mode}-${new Date(aiResult.timestamp).toISOString().split("T")[0]}.pdf`;
    doc.save(filename);
    toast({ title: "PDF downloaded", description: `Saved with the "${style.label}" style.` });
  };

  return (
    <Layout backHref="/dashboard" backLabel="Dashboard">
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="mb-6">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2 sm:gap-3">
            <Download className="w-6 h-6 sm:w-8 sm:h-8 text-primary shrink-0" />
            Export Report
          </h1>
          <p className="text-muted-foreground mt-1">Choose a format and download your AI analysis</p>
        </div>

        {aiResult ? (
          <>
            {/* ── Preview card ──────────────────────────────────────────────── */}
            <Card className="border-primary/30 bg-primary/5 shadow-sm">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Sparkles className="w-4 h-4 text-primary shrink-0" />
                    <div className="min-w-0">
                      <CardTitle className="text-base">AI Analysis Results</CardTitle>
                      <CardDescription className="text-xs mt-0.5">
                        <span className="font-medium text-primary">{aiResult.modeLabel}</span>
                        {aiResult.documentNames.length > 0 && <> · {aiResult.documentNames.join(", ")}</>}
                        {" · "}{new Date(aiResult.timestamp).toLocaleString()}
                      </CardDescription>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button variant="ghost" size="sm" className="h-7 px-2 text-muted-foreground"
                      onClick={() => setAiExpanded((e) => !e)}>
                      {aiExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </Button>
                    <Button variant="ghost" size="sm" className="h-7 px-2 text-muted-foreground hover:text-destructive"
                      onClick={dismissAiResult}>
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </CardHeader>

              {aiExpanded && (
                <CardContent className="pt-0 pb-4">
                  <ScrollArea className="h-[200px] w-full rounded-lg border border-border/30 bg-background/60 p-3">
                    <pre className="text-xs leading-relaxed whitespace-pre-wrap font-mono text-foreground/80">
                      {aiResult.result}
                    </pre>
                  </ScrollArea>
                </CardContent>
              )}
            </Card>

            {/* ── Step 1: Format ────────────────────────────────────────────── */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                Step 1 — Choose export format
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {FORMAT_OPTIONS.map((fmt) => (
                  <button
                    key={fmt.id}
                    onClick={() => setSelectedFormat(fmt.id)}
                    className={cn(
                      "relative text-left p-4 rounded-xl border-2 transition-all focus:outline-none",
                      selectedFormat === fmt.id
                        ? "border-primary bg-primary/8 shadow-sm"
                        : "border-border/50 bg-card hover:border-border hover:shadow-sm"
                    )}
                  >
                    {selectedFormat === fmt.id && (
                      <CheckCircle2 className="absolute top-3 right-3 w-4 h-4 text-primary" />
                    )}
                    <div className={cn(
                      "inline-flex p-2 rounded-lg mb-3",
                      selectedFormat === fmt.id ? "bg-primary/15 text-primary" : "bg-secondary text-muted-foreground"
                    )}>
                      {fmt.icon}
                    </div>
                    <p className="text-sm font-semibold">{fmt.label}</p>
                    <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{fmt.description}</p>
                    <p className="text-xs font-mono text-muted-foreground/60 mt-1.5">{fmt.ext}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* ── Step 2: Font style (PDF only) ─────────────────────────────── */}
            {selectedFormat === "pdf" && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                  Step 2 — Choose PDF style
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {PDF_STYLES.map((style) => (
                    <StylePreviewCard
                      key={style.id}
                      style={style}
                      selected={selectedStyle === style.id}
                      onSelect={() => setSelectedStyle(style.id)}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* ── Final step: Download ──────────────────────────────────────── */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                {selectedFormat === "pdf" ? "Step 3" : "Step 2"} — Download
              </p>
              <Button
                size="lg"
                className="gap-2 w-full sm:w-auto"
                disabled={!selectedFormat}
                onClick={handleDownload}
              >
                <Download className="w-4 h-4" />
                {selectedFormat
                  ? `Download as ${FORMAT_OPTIONS.find(f => f.id === selectedFormat)?.label}`
                  : "Select a format above"}
              </Button>
              {!selectedFormat && (
                <p className="text-xs text-muted-foreground mt-2">
                  Select a format above to enable the download button.
                </p>
              )}
            </div>
          </>
        ) : (
          <Card className="border-dashed border-2 bg-transparent shadow-none min-h-[300px]">
            <CardContent className="flex flex-col items-center justify-center py-20 text-center h-full">
              <div className="p-5 bg-primary/10 rounded-full mb-5">
                <Sparkles className="w-10 h-10 text-primary" />
              </div>
              <h3 className="text-xl font-semibold mb-2">No AI Analysis Yet</h3>
              <p className="text-muted-foreground max-w-md text-sm leading-relaxed">
                Run any analysis from the <strong>AI Analysis</strong> page first.
                Your results will appear here automatically for download.
              </p>
            </CardContent>
          </Card>
        )}
      </div>
    </Layout>
  );
}
