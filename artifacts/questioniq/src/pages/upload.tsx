import { useState } from "react";
import { Layout } from "@/components/layout";
import { FileUploader } from "@/components/file-uploader";
import { ManualEntryUploader } from "@/components/manual-entry-uploader";
import { Card, CardContent } from "@/components/ui/card";
import { Info, FileText, ImageIcon, FileCode, Lock, LogIn, Sparkles, Loader2, AlertTriangle, UploadCloud, PenLine, CheckCircle2, BrainCircuit } from "lucide-react";
import { useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/hooks/useAuth";
import { hasGuestUploaded, markGuestUploaded } from "@/hooks/useGuestUploadLimit";
import { useAppConfig } from "@/hooks/useAppConfig";
import { Button } from "@/components/ui/button";
import { useGoogleGSI } from "@/hooks/useGoogleGSI";
import { cn } from "@/lib/utils";

const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: (i = 0) => ({ opacity: 1, y: 0, transition: { delay: i * 0.08, duration: 0.3, ease: "easeOut" } }),
};

const formats = [
  {
    icon: <FileText className="w-4 h-4 text-blue-500" />,
    iconBg: "bg-blue-500/10 ring-1 ring-blue-500/20",
    label: "PDF",
    desc: "Native text extraction with OCR fallback for scanned pages",
  },
  {
    icon: <ImageIcon className="w-4 h-4 text-violet-500" />,
    iconBg: "bg-violet-500/10 ring-1 ring-violet-500/20",
    label: "PNG / JPG / TIFF",
    desc: "Auto OCR + auto-compress. Best with high-resolution scans",
  },
  {
    icon: <FileCode className="w-4 h-4 text-emerald-500" />,
    iconBg: "bg-emerald-500/10 ring-1 ring-emerald-500/20",
    label: "TXT / DOCX",
    desc: "Plain text parsed directly — no OCR needed",
  },
];

// ─── Sign-in gate shown to returning guests ──────────────────────────────────
function UploadSignInGate() {
  const [, setLocation] = useLocation();
  const { googleLogin } = useAuth();
  const [googleLoading, setGoogleLoading] = useState(false);

  const configState = useAppConfig();
  const googleClientId =
    configState.status === "ready" ? (configState.config.googleClientId ?? "") : "";

  async function handleGoogleCredential(credential: string) {
    setGoogleLoading(true);
    try {
      await googleLogin(credential);
    } finally {
      setGoogleLoading(false);
    }
  }

  const { buttonRef, isLoading: gsiLoading, isError: gsiError } =
    useGoogleGSI(googleClientId, handleGoogleCredential);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.3 }}
      className="max-w-md mx-auto"
    >
      <Card className="border-primary/20 bg-card shadow-xl shadow-black/10 overflow-hidden">
        {/* Top accent strip */}
        <div className="h-1 bg-gradient-to-r from-primary via-violet-500 to-pink-500" />

        <CardContent className="p-8 space-y-6 text-center">
          {/* Icon */}
          <div className="flex justify-center">
            <div className="relative">
              <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center ring-1 ring-primary/20">
                <Lock className="w-7 h-7 text-primary" />
              </div>
              <div className="absolute -bottom-1 -right-1 w-6 h-6 bg-amber-500/10 rounded-full flex items-center justify-center ring-1 ring-amber-500/20">
                <Sparkles className="w-3 h-3 text-amber-400" />
              </div>
            </div>
          </div>

          {/* Headline */}
          <div className="space-y-2">
            <h2 className="text-xl font-bold text-foreground tracking-tight">
              Sign in to upload more
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              You've used your free guest upload. Create a free account or sign in to get unlimited uploads, AI analysis, and access to your papers across devices.
            </p>
          </div>

          {/* Benefits */}
          <div className="grid grid-cols-1 gap-2 text-left">
            {[
              { icon: "📄", text: "Unlimited paper uploads" },
              { icon: "🧠", text: "AI-powered question analysis" },
              { icon: "📊", text: "Analytics & frequency insights" },
              { icon: "☁️", text: "Access from any device" },
            ].map((b) => (
              <div key={b.text} className="flex items-center gap-2.5 text-sm">
                <span className="text-base w-6 text-center">{b.icon}</span>
                <span className="text-foreground/80">{b.text}</span>
              </div>
            ))}
          </div>

          {/* Google button */}
          {googleClientId && !gsiError ? (
            <div className="space-y-2">
              <div ref={buttonRef} className="flex justify-center min-h-[44px] w-full" />
              {(gsiLoading || googleLoading) && (
                <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {googleLoading ? "Signing in…" : "Loading Google Sign-In…"}
                </div>
              )}
            </div>
          ) : gsiError ? (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-red-500/5 border border-red-500/20 text-xs text-red-400">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              Google Sign-In failed to load. Use email instead.
            </div>
          ) : null}

          {/* CTA buttons */}
          <div className="flex flex-col gap-2">
            <Button
              className="w-full gap-2"
              onClick={() => setLocation("/register")}
            >
              <Sparkles className="w-4 h-4" />
              Create Free Account
            </Button>
            <Button
              variant="outline"
              className="w-full gap-2"
              onClick={() => setLocation("/login")}
            >
              <LogIn className="w-4 h-4" />
              Sign In
            </Button>
          </div>

          <p className="text-xs text-muted-foreground">
            No credit card required &nbsp;·&nbsp; Free forever plan available
          </p>
        </CardContent>
      </Card>
    </motion.div>
  );
}

// ─── Post-upload sign-in prompt ───────────────────────────────────────────────
function PostUploadSignInPrompt({ onDismiss }: { onDismiss: () => void }) {
  const [, setLocation] = useLocation();
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      className="rounded-xl border border-primary/20 bg-primary/5 p-5 flex flex-col sm:flex-row items-start sm:items-center gap-4"
    >
      <div className="flex-1 space-y-1">
        <p className="text-sm font-semibold text-foreground flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-primary" />
          Papers uploaded! Sign in to unlock more
        </p>
        <p className="text-xs text-muted-foreground">
          Create a free account to get unlimited uploads, AI analysis, and analytics across all your papers.
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <Button variant="ghost" size="sm" className="text-xs" onClick={onDismiss}>
          Maybe later
        </Button>
        <Button size="sm" className="gap-1.5" onClick={() => setLocation("/register")}>
          <LogIn className="w-3.5 h-3.5" />
          Sign up free
        </Button>
      </div>
    </motion.div>
  );
}

type UploadTab = "file" | "manual";

const tabs: { id: UploadTab; label: string; icon: React.ReactNode; sub: string }[] = [
  {
    id: "file",
    label: "Upload Files",
    icon: <UploadCloud className="w-4 h-4" />,
    sub: "PDF, image, or document",
  },
  {
    id: "manual",
    label: "Type Questions",
    icon: <PenLine className="w-4 h-4" />,
    sub: "Enter questions one by one",
  },
];

// ─── Post-upload success panel (logged-in users) ──────────────────────────────
const AI_OPTIONS = [
  {
    mode: "repeats",
    emoji: "🔁",
    title: "Find repeated questions",
    desc: "See which questions appeared across multiple years",
    color: "border-orange-500/30 hover:border-orange-500/60 hover:bg-orange-500/5",
    badge: "bg-orange-500/10 text-orange-400",
  },
  {
    mode: "predict",
    emoji: "🎯",
    title: "Predict exam questions",
    desc: "AI guesses what's most likely to come in the next paper",
    color: "border-violet-500/30 hover:border-violet-500/60 hover:bg-violet-500/5",
    badge: "bg-violet-500/10 text-violet-400",
  },
  {
    mode: "topics",
    emoji: "📚",
    title: "Group by topic",
    desc: "Organise all questions under subject topics",
    color: "border-blue-500/30 hover:border-blue-500/60 hover:bg-blue-500/5",
    badge: "bg-blue-500/10 text-blue-400",
  },
  {
    mode: "studyreport",
    emoji: "📝",
    title: "Generate study report",
    desc: "Full analysis with priorities and a revision plan",
    color: "border-green-500/30 hover:border-green-500/60 hover:bg-green-500/5",
    badge: "bg-green-500/10 text-green-400",
  },
];

function UploadSuccessPanel({ onUploadMore }: { onUploadMore: () => void }) {
  const [, setLocation] = useLocation();
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.3 }}
      className="rounded-xl border border-green-500/30 bg-green-500/5 p-6 text-center space-y-5"
    >
      <div className="flex justify-center">
        <div className="w-14 h-14 rounded-full bg-green-500/10 flex items-center justify-center ring-1 ring-green-500/20">
          <CheckCircle2 className="w-7 h-7 text-green-500" />
        </div>
      </div>

      <div className="space-y-1">
        <p className="text-base font-bold text-foreground">Upload complete!</p>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Your paper is ready. Start AI analysis to find repeated questions, predict topics, and more.
        </p>
      </div>

      <Button
        className="w-full gap-2 text-sm"
        size="lg"
        onClick={() => setLocation("/ai-analysis")}
      >
        <Sparkles className="w-4 h-4" />
        Start AI Analysis
      </Button>

      <div className="flex items-center justify-center gap-4">
        <Button variant="ghost" size="sm" className="text-xs text-muted-foreground gap-1.5" onClick={() => setLocation("/documents")}>
          <FileText className="w-3.5 h-3.5" />
          View Documents
        </Button>
        <Button variant="ghost" size="sm" className="text-xs text-muted-foreground" onClick={onUploadMore}>
          Upload more
        </Button>
      </div>
    </motion.div>
  );
}

// ─── Main upload page ─────────────────────────────────────────────────────────
export default function UploadPage() {
  const [, setLocation] = useLocation();
  const { user } = useAuth();
  const isGuest = !user;

  const [activeTab, setActiveTab] = useState<UploadTab>("file");
  const [showPrompt, setShowPrompt] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [guestBlocked, setGuestBlocked] = useState(() => isGuest && hasGuestUploaded());

  function handleUploadComplete() {
    if (isGuest) {
      markGuestUploaded();
      setShowPrompt(true);
    } else {
      setShowSuccess(true);
    }
  }

  return (
    <Layout
      backHref="/documents"
      backLabel="Documents"
      subtitle="Upload files or enter questions manually"
    >
      <motion.div
        initial="hidden"
        animate="visible"
        className="max-w-3xl mx-auto space-y-5"
      >
        {/* ── Guest returning upload gate ─────────────────────── */}
        {guestBlocked ? (
          <motion.div variants={fadeUp} custom={0}>
            <UploadSignInGate />
          </motion.div>
        ) : (
          <>
            {/* ── Post-upload sign-in prompt (guests) ─────────── */}
            <AnimatePresence>
              {showPrompt && (
                <motion.div variants={fadeUp} custom={0}>
                  <PostUploadSignInPrompt onDismiss={() => {
                    setShowPrompt(false);
                    setLocation("/documents");
                  }} />
                </motion.div>
              )}
            </AnimatePresence>

            {/* ── Upload success (logged-in users) ────────────── */}
            <AnimatePresence>
              {showSuccess && (
                <motion.div variants={fadeUp} custom={0}>
                  <UploadSuccessPanel onUploadMore={() => setShowSuccess(false)} />
                </motion.div>
              )}
            </AnimatePresence>

            {!showPrompt && !showSuccess && (
              <>
                {/* ── Tab switcher ───────────────────────────────── */}
                <motion.div variants={fadeUp} custom={0}>
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-muted/40 border border-border/40">
                    {tabs.map((tab) => (
                      <button
                        key={tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        className={cn(
                          "flex items-center gap-2.5 px-4 py-3 rounded-lg text-sm font-medium transition-all text-left",
                          activeTab === tab.id
                            ? "bg-card text-foreground shadow-sm border border-border/50"
                            : "text-muted-foreground hover:text-foreground hover:bg-card/40"
                        )}
                      >
                        <span className={cn("shrink-0 transition-colors", activeTab === tab.id ? "text-primary" : "")}>
                          {tab.icon}
                        </span>
                        <div>
                          <div>{tab.label}</div>
                          <div className="text-xs font-normal text-muted-foreground mt-0.5">{tab.sub}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </motion.div>

                {/* ── Tab content card ────────────────────────────── */}
                <motion.div variants={fadeUp} custom={1}>
                  <Card className="border-border/40 shadow-sm bg-card">
                    <CardContent className="p-6">
                      <AnimatePresence mode="wait">
                        {activeTab === "file" ? (
                          <motion.div
                            key="file"
                            initial={{ opacity: 0, x: -8 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: 8 }}
                            transition={{ duration: 0.18 }}
                          >
                            <FileUploader onUploadComplete={handleUploadComplete} />
                          </motion.div>
                        ) : (
                          <motion.div
                            key="manual"
                            initial={{ opacity: 0, x: 8 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -8 }}
                            transition={{ duration: 0.18 }}
                          >
                            <ManualEntryUploader onUploadComplete={handleUploadComplete} />
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </CardContent>
                  </Card>
                </motion.div>

                {/* ── Guest one-upload notice ────────────────────── */}
                {isGuest && (
                  <motion.div variants={fadeUp} custom={2}>
                    <div className="flex items-center gap-3 p-3.5 rounded-xl border border-amber-500/20 bg-amber-500/5">
                      <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-amber-300">Guest upload limit: 1 session</p>
                        <p className="text-xs text-amber-400/70 mt-0.5">
                          <button
                            onClick={() => setLocation("/register")}
                            className="underline underline-offset-2 hover:text-amber-300 transition-colors"
                          >
                            Create a free account
                          </button>{" "}
                          or{" "}
                          <button
                            onClick={() => setLocation("/login")}
                            className="underline underline-offset-2 hover:text-amber-300 transition-colors"
                          >
                            sign in
                          </button>{" "}
                          for unlimited uploads.
                        </p>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* ── Format info (file tab only) ─────────────────── */}
                {activeTab === "file" && (
                  <motion.div variants={fadeUp} custom={3}>
                    <Card className="border-border/40 bg-card/60 shadow-sm">
                      <CardContent className="p-5">
                        <div className="flex items-center gap-2 mb-4">
                          <Info className="w-3.5 h-3.5 text-muted-foreground" />
                          <p className="text-xs font-semibold text-foreground uppercase tracking-wide">
                            Supported Formats & Tips
                          </p>
                        </div>

                        <div className="grid sm:grid-cols-3 gap-5">
                          {formats.map((f) => (
                            <div key={f.label} className="flex flex-col gap-2">
                              <div className={`inline-flex p-2 rounded-lg w-fit ${f.iconBg}`}>{f.icon}</div>
                              <p className="text-xs font-semibold text-foreground">{f.label}</p>
                              <p className="text-xs text-muted-foreground leading-relaxed">{f.desc}</p>
                            </div>
                          ))}
                        </div>

                        <div className="mt-5 pt-4 border-t border-border/40">
                          <ul className="space-y-1.5 text-xs text-muted-foreground">
                            {[
                              <>Upload up to <strong className="text-foreground font-medium">10 papers</strong> at once · max 10 MB per file</>,
                              <>Images are <strong className="text-foreground font-medium">auto-compressed</strong> before upload</>,
                              <><strong className="text-foreground font-medium">Camera scanner</strong> available — align paper in frame for best results</>,
                              <>Duplicate files are detected and skipped automatically</>,
                            ].map((item, i) => (
                              <li key={i} className="flex items-center gap-2">
                                <span className="w-1 h-1 rounded-full bg-muted-foreground/50 shrink-0" />
                                {item}
                              </li>
                            ))}
                          </ul>
                        </div>
                      </CardContent>
                    </Card>
                  </motion.div>
                )}
              </>
            )}
          </>
        )}
      </motion.div>
    </Layout>
  );
}
