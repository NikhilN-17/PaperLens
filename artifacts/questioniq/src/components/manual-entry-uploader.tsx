import { useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, Trash2, GripVertical, CheckCircle2, Loader2, FileText, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useUploadDocument, getListDocumentsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useNotifications } from "@/hooks/useNotifications";

interface Question {
  id: string;
  text: string;
}

interface ManualEntryUploaderProps {
  onUploadComplete?: () => void;
}

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function ManualEntryUploader({ onUploadComplete }: ManualEntryUploaderProps) {
  const [paperName, setPaperName] = useState("");
  const [questions, setQuestions] = useState<Question[]>([{ id: makeId(), text: "" }]);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const uploadDocument = useUploadDocument();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { addNotification } = useNotifications();
  const bottomRef = useRef<HTMLDivElement>(null);

  const addQuestion = () => {
    setQuestions((prev) => [...prev, { id: makeId(), text: "" }]);
    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 60);
  };

  const removeQuestion = (id: string) => {
    if (questions.length === 1) return;
    setQuestions((prev) => prev.filter((q) => q.id !== id));
  };

  const updateQuestion = (id: string, text: string) => {
    setQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, text } : q)));
  };

  const validQuestions = questions.filter((q) => q.text.trim().length > 0);
  const canSubmit = validQuestions.length > 0 && !submitting;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);

    const title = paperName.trim() || `Question Paper ${new Date().toLocaleDateString()}`;
    const lines = validQuestions.map((q, i) => `Q${i + 1}. ${q.text.trim()}`);
    const content = `${title}\n${"─".repeat(title.length)}\n\n${lines.join("\n\n")}`;
    const blob = new Blob([content], { type: "text/plain" });
    const fileName = `${title.replace(/[^a-z0-9]/gi, "_").toLowerCase()}.txt`;
    const file = new File([blob], fileName, { type: "text/plain" });

    try {
      await uploadDocument.mutateAsync({ data: { file, name: title } });
      queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey() });
      setDone(true);
      toast({ title: "Paper submitted", description: `${validQuestions.length} question(s) saved.` });
      addNotification({
        type: "success",
        title: "Questions saved",
        message: `"${title}" — ${validQuestions.length} question${validQuestions.length !== 1 ? "s" : ""} added and ready to analyse.`,
        href: "/documents",
      });
      onUploadComplete?.();
    } catch (err: any) {
      toast({
        title: "Upload failed",
        description: err?.message ?? "Something went wrong.",
        variant: "destructive",
      });
      addNotification({
        type: "error",
        title: "Failed to save questions",
        message: err?.message ?? "Something went wrong. Please try again.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        className="flex flex-col items-center gap-4 py-12 text-center"
      >
        <div className="w-14 h-14 rounded-full bg-emerald-500/10 ring-1 ring-emerald-500/20 flex items-center justify-center">
          <CheckCircle2 className="w-7 h-7 text-emerald-500" />
        </div>
        <div>
          <p className="text-base font-semibold text-foreground">Questions submitted!</p>
          <p className="text-sm text-muted-foreground mt-1">{validQuestions.length} question(s) saved to your documents.</p>
        </div>
      </motion.div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Paper title */}
      <div className="space-y-1.5">
        <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
          <FileText className="w-3.5 h-3.5" />
          Paper Title
        </label>
        <input
          type="text"
          value={paperName}
          onChange={(e) => setPaperName(e.target.value)}
          placeholder="e.g. Physics Exam 2024 — Set A"
          className={cn(
            "w-full px-3.5 py-2.5 rounded-lg text-sm bg-muted/40 border border-border/50",
            "text-foreground placeholder:text-muted-foreground/50",
            "focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary/40 transition"
          )}
        />
      </div>

      {/* Divider */}
      <div className="h-px bg-border/40" />

      {/* Questions list */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Questions · {validQuestions.length}/{questions.length}
          </label>
          <span className="text-xs text-muted-foreground/60">One question per field</span>
        </div>

        <AnimatePresence initial={false}>
          {questions.map((q, index) => (
            <motion.div
              key={q.id}
              layout
              initial={{ opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.97 }}
              transition={{ duration: 0.18 }}
              className="group flex items-start gap-2.5"
            >
              {/* Number badge */}
              <div className="mt-2.5 w-6 h-6 rounded-md bg-muted/60 border border-border/40 text-muted-foreground text-xs flex items-center justify-center shrink-0 font-medium select-none">
                {index + 1}
              </div>

              {/* Textarea */}
              <textarea
                value={q.text}
                onChange={(e) => updateQuestion(q.id, e.target.value)}
                placeholder={`Type question ${index + 1} here…`}
                rows={2}
                className={cn(
                  "flex-1 px-3.5 py-2.5 rounded-lg text-sm bg-muted/40 border border-border/50 resize-none",
                  "text-foreground placeholder:text-muted-foreground/50",
                  "focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary/40 transition",
                  "min-h-[72px] leading-relaxed"
                )}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    addQuestion();
                  }
                }}
              />

              {/* Delete button */}
              <button
                onClick={() => removeQuestion(q.id)}
                disabled={questions.length === 1}
                aria-label="Remove question"
                className={cn(
                  "mt-2.5 w-7 h-7 rounded-md flex items-center justify-center transition-all shrink-0",
                  questions.length === 1
                    ? "text-muted-foreground/20 cursor-not-allowed"
                    : "text-muted-foreground hover:text-destructive hover:bg-destructive/10 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                )}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>

        <div ref={bottomRef} />
      </div>

      {/* Add question row */}
      <button
        onClick={addQuestion}
        className={cn(
          "w-full py-2.5 rounded-lg border-2 border-dashed border-border/50 text-sm text-muted-foreground",
          "flex items-center justify-center gap-2 hover:border-primary/40 hover:text-primary hover:bg-primary/5 transition-all"
        )}
      >
        <Plus className="w-4 h-4" />
        Add another question
        <span className="text-xs opacity-50 ml-1">⌘ Enter</span>
      </button>

      {/* Footer */}
      <div className="flex items-center justify-between pt-1">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          Empty fields are skipped automatically
        </div>

        <Button
          onClick={handleSubmit}
          disabled={!canSubmit}
          className="gap-2 min-w-[140px]"
        >
          {submitting ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Saving…
            </>
          ) : (
            <>
              <CheckCircle2 className="w-3.5 h-3.5" />
              Save {validQuestions.length > 0 ? `${validQuestions.length} Question${validQuestions.length > 1 ? "s" : ""}` : "Questions"}
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
