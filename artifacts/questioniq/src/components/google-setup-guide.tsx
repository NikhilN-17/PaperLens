/**
 * In-app step-by-step guide for setting up Google OAuth.
 * Shows the exact URLs the user needs to enter in Google Cloud Console.
 */
import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ChevronDown, ChevronUp, Copy, Check, ExternalLink,
  Loader2, AlertCircle, CheckCircle2, Settings2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppConfig } from "@/hooks/useAppConfig";

function CopyButton({ value, label }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  function copy() {
    navigator.clipboard.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <button
      onClick={copy}
      title="Copy to clipboard"
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-background/60 border border-border/60
                 text-xs font-mono text-foreground hover:bg-background hover:border-border transition-colors"
    >
      <span className="max-w-[280px] truncate">{label ?? value}</span>
      {copied
        ? <Check className="w-3 h-3 text-emerald-400 shrink-0" />
        : <Copy className="w-3 h-3 text-muted-foreground shrink-0" />}
    </button>
  );
}

const STEPS = [
  {
    n: 1,
    title: "Open Google Cloud Console",
    description: "Click the link below to go to the Credentials page.",
    action: (
      <a
        href="https://console.cloud.google.com/apis/credentials"
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 text-xs text-primary hover:text-primary/80 font-medium underline underline-offset-2"
      >
        <ExternalLink className="w-3.5 h-3.5" />
        console.cloud.google.com/apis/credentials
      </a>
    ),
  },
  {
    n: 2,
    title: "Create OAuth 2.0 Client ID",
    description: 'Click "+ CREATE CREDENTIALS" → "OAuth 2.0 Client ID" → Application type: Web application.',
  },
  {
    n: 3,
    title: "Add Authorized JavaScript Origins",
    description: "Under Authorized JavaScript origins, add your app URL exactly as shown:",
    hasOrigin: true,
  },
  {
    n: 4,
    title: "Copy your Client ID",
    description: 'Click Create → copy the Client ID (looks like 1234567-abc.apps.googleusercontent.com).',
  },
  {
    n: 5,
    title: "Add to Replit Secrets",
    description: "Open the Secrets panel (padlock icon in sidebar) and add:",
    hasSecret: true,
  },
];

interface Props {
  appOrigin: string;
  /** If true, render as a compact toggle-able panel */
  collapsible?: boolean;
}

export function GoogleSetupGuide({ appOrigin, collapsible = false }: Props) {
  const [open, setOpen] = useState(!collapsible);
  const origin = appOrigin || window.location.origin;

  const content = (
    <div className="space-y-4 text-sm">
      {STEPS.map((step) => (
        <div key={step.n} className="flex gap-3">
          {/* Step number */}
          <div className="flex-shrink-0 w-6 h-6 rounded-full bg-primary/10 ring-1 ring-primary/20
                          flex items-center justify-center text-xs font-bold text-primary mt-0.5">
            {step.n}
          </div>

          <div className="flex-1 space-y-1.5 min-w-0">
            <p className="font-semibold text-foreground text-xs">{step.title}</p>
            <p className="text-xs text-muted-foreground leading-relaxed">{step.description}</p>

            {"action" in step && step.action}

            {step.hasOrigin && (
              <div className="mt-1">
                <p className="text-xs text-muted-foreground mb-1">
                  Copy and paste this exact URL:
                </p>
                <CopyButton value={origin} />
              </div>
            )}

            {step.hasSecret && (
              <div className="mt-1 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground w-32 shrink-0">Secret name</span>
                  <span className="text-xs text-muted-foreground">Value</span>
                </div>
                <div className="flex items-center gap-2">
                  <code className="text-xs font-mono bg-background/60 border border-border/60 px-2 py-1 rounded text-foreground w-32 shrink-0">
                    GOOGLE_CLIENT_ID
                  </code>
                  <span className="text-xs text-muted-foreground">← paste your Client ID here</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  That's it — just <strong className="text-foreground">one secret</strong>. Restart the server after adding it.
                </p>
              </div>
            )}
          </div>
        </div>
      ))}

      <div className="mt-3 pt-3 border-t border-border/30">
        <p className="text-xs text-muted-foreground flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          The Google button will appear automatically once the secret is added.
        </p>
      </div>
    </div>
  );

  if (!collapsible) return content;

  return (
    <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between p-3.5 text-left hover:bg-amber-500/5 transition-colors"
      >
        <div className="flex items-center gap-2">
          <Settings2 className="w-4 h-4 text-amber-400 shrink-0" />
          <div>
            <p className="text-xs font-semibold text-amber-300">Google Sign-In not configured</p>
            <p className="text-xs text-amber-400/70 mt-0.5">
              {open ? "Click to collapse setup guide" : "Click to see step-by-step setup"}
            </p>
          </div>
        </div>
        {open
          ? <ChevronUp className="w-4 h-4 text-amber-400 shrink-0" />
          : <ChevronDown className="w-4 h-4 text-amber-400 shrink-0" />}
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 border-t border-amber-500/10">
              <div className="pt-4">{content}</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Compact status banner used inside the auth card ──────────────────────────
export function GoogleConfigStatus() {
  const configState = useAppConfig();
  const [showGuide, setShowGuide] = useState(false);

  if (configState.status === "loading") {
    return (
      <div className="flex items-center justify-center gap-2 py-3 text-xs text-muted-foreground">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        Checking configuration…
      </div>
    );
  }

  if (configState.status === "error") {
    return (
      <div className="flex items-center gap-2 p-3 rounded-lg border border-red-500/20 bg-red-500/5 text-xs text-red-400">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        Could not load app configuration. Check the server is running.
      </div>
    );
  }

  const { googleConfigured, appOrigin } = configState.config;

  if (googleConfigured) return null; // Nothing to show — the Google button renders instead

  return (
    <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 overflow-hidden">
      {/* Collapsed header */}
      <button
        onClick={() => setShowGuide(!showGuide)}
        className="w-full flex items-center justify-between p-3.5 text-left hover:bg-amber-500/5 transition-colors"
      >
        <div className="flex items-center gap-2">
          <Settings2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <div>
            <p className="text-xs font-semibold text-amber-300">Google Sign-In not configured</p>
            <p className="text-xs text-amber-400/70 mt-0.5">
              {showGuide ? "Hide setup guide" : "Click to set up in 2 minutes →"}
            </p>
          </div>
        </div>
        {showGuide
          ? <ChevronUp className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          : <ChevronDown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
      </button>

      {/* Expandable guide */}
      <AnimatePresence initial={false}>
        {showGuide && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 border-t border-amber-500/10">
              <div className="pt-4">
                <GoogleSetupGuide appOrigin={appOrigin} />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
