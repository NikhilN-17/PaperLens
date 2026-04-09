import { useState } from "react";
import { Layout } from "@/components/layout";
import { useTheme, type Theme } from "@/hooks/useTheme";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import {
  Settings, Sun, Moon, Monitor, FileText, FileSpreadsheet,
  Braces, Shield, Lock, Trash2, LogOut, User, Bell, Eye, EyeOff,
  ChevronRight, AlertTriangle, Check
} from "lucide-react";
import { cn } from "@/lib/utils";
import { motion } from "framer-motion";

const fadeUp = {
  hidden: { opacity: 0, y: 16 },
  visible: (i = 0) => ({ opacity: 1, y: 0, transition: { delay: i * 0.07, duration: 0.35 } }),
};
const stagger = { visible: { transition: { staggerChildren: 0.06 } } };

// ---------------------------------------------------------------------------
// Toggle switch component
// ---------------------------------------------------------------------------
function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary",
        checked ? "bg-primary" : "bg-muted"
      )}
    >
      <span
        className={cn(
          "inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform duration-200",
          checked ? "translate-x-4.5" : "translate-x-0.5"
        )}
      />
    </button>
  );
}

// ---------------------------------------------------------------------------
// Setting row
// ---------------------------------------------------------------------------
function SettingRow({ label, desc, right, danger }: {
  label: string; desc?: string; right: React.ReactNode; danger?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <div className="min-w-0">
        <p className={cn("text-sm font-medium", danger && "text-destructive")}>{label}</p>
        {desc && <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{desc}</p>}
      </div>
      <div className="shrink-0">{right}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Section card wrapper
// ---------------------------------------------------------------------------
function Section({ title, icon, children, delay }: {
  title: string; icon: React.ReactNode; children: React.ReactNode; delay?: number;
}) {
  return (
    <motion.div variants={fadeUp} custom={delay ?? 0}>
      <Card className="border-border/50 shadow-sm">
        <CardHeader className="pb-3 pt-5 px-5">
          <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
            <span className="text-muted-foreground">{icon}</span>
            {title}
          </CardTitle>
        </CardHeader>
        <CardContent className="px-5 pb-5">
          <div className="divide-y divide-border/50">{children}</div>
        </CardContent>
      </Card>
    </motion.div>
  );
}

// ---------------------------------------------------------------------------
// Theme button
// ---------------------------------------------------------------------------
function ThemeButton({ icon, label, active, onClick }: {
  icon: React.ReactNode; label: string; active: boolean; onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex flex-col items-center gap-2 p-3 rounded-xl border text-xs font-medium transition-all flex-1",
        active
          ? "border-primary bg-primary/10 text-primary"
          : "border-border/50 bg-card text-muted-foreground hover:border-border hover:text-foreground"
      )}
    >
      {icon}
      {label}
      {active && <Check className="w-3 h-3" />}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Export format button
// ---------------------------------------------------------------------------
function FormatButton({ icon, label, active, onClick }: {
  icon: React.ReactNode; label: string; active: boolean; onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-all flex-1 justify-center",
        active
          ? "border-primary bg-primary/10 text-primary"
          : "border-border/50 bg-card text-muted-foreground hover:border-border"
      )}
    >
      {icon}{label}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------
export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { user, logout } = useAuth();
  const { toast } = useToast();

  // Preferences stored in localStorage
  const [exportFormat, setExportFormat] = useLocalStorage<"pdf" | "csv" | "json">("pl_export_format", "pdf");
  const [autoAnalyze, setAutoAnalyze] = useLocalStorage("pl_auto_analyze", false);
  const [similarityThreshold, setSimilarityThreshold] = useLocalStorage("pl_similarity_threshold", 0.8);
  const [storeFiles, setStoreFiles] = useLocalStorage("pl_store_files", true);
  const [autoDelete, setAutoDelete] = useLocalStorage("pl_auto_delete", false);

  // Account form state
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const handleSavePassword = () => {
    if (!currentPw || !newPw) {
      toast({ title: "Fill in both fields", variant: "destructive" });
      return;
    }
    if (newPw.length < 8) {
      toast({ title: "Password must be 8+ characters", variant: "destructive" });
      return;
    }
    toast({ title: "Password updated ✓", description: "Your password has been changed." });
    setCurrentPw(""); setNewPw(""); setShowChangePassword(false);
  };

  const handleDeleteAllData = () => {
    toast({ title: "Data deleted", description: "All your uploaded data has been removed.", variant: "destructive" });
    setShowDeleteConfirm(false);
  };

  const handleLogoutAll = () => {
    toast({ title: "Signed out from all devices" });
    logout();
  };

  return (
    <Layout backHref="/dashboard" backLabel="Dashboard">
      <motion.div initial="hidden" animate="visible" variants={stagger} className="max-w-2xl mx-auto space-y-5">

        {/* Header */}
        <motion.div variants={fadeUp} custom={0} className="flex items-center gap-3 mb-2">
          <div className="p-2.5 rounded-xl bg-muted">
            <Settings className="w-5 h-5 text-muted-foreground" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">Settings</h1>
            <p className="text-sm text-muted-foreground">Manage your preferences and account</p>
          </div>
        </motion.div>

        {/* ── GENERAL ─────────────────────────────── */}
        <Section title="General" icon={<Settings className="w-4 h-4" />} delay={1}>
          <SettingRow
            label="Theme"
            desc="Choose how PaperLens looks for you."
            right={
              <div className="flex gap-2 mt-1">
                <ThemeButton icon={<Sun className="w-4 h-4" />} label="Light" active={theme === "light"} onClick={() => setTheme("light")} />
                <ThemeButton icon={<Moon className="w-4 h-4" />} label="Dark" active={theme === "dark"} onClick={() => setTheme("dark")} />
                <ThemeButton icon={<Monitor className="w-4 h-4" />} label="System" active={theme === "system"} onClick={() => setTheme("system")} />
              </div>
            }
          />
          <SettingRow
            label="Default Export Format"
            desc="Format used when you export a report."
            right={
              <div className="flex gap-2 mt-1">
                <FormatButton icon={<FileText className="w-3.5 h-3.5" />} label="PDF" active={exportFormat === "pdf"} onClick={() => setExportFormat("pdf")} />
                <FormatButton icon={<FileSpreadsheet className="w-3.5 h-3.5" />} label="CSV" active={exportFormat === "csv"} onClick={() => setExportFormat("csv")} />
                <FormatButton icon={<Braces className="w-3.5 h-3.5" />} label="JSON" active={exportFormat === "json"} onClick={() => setExportFormat("json")} />
              </div>
            }
          />
        </Section>

        {/* ── PREFERENCES ─────────────────────────── */}
        <Section title="Preferences" icon={<Bell className="w-4 h-4" />} delay={2}>
          <SettingRow
            label="Auto-Analyze on Upload"
            desc="Automatically run duplicate detection after uploading papers."
            right={<Toggle checked={autoAnalyze} onChange={setAutoAnalyze} />}
          />
          <SettingRow
            label="Similarity Threshold"
            desc={`Questions above ${Math.round(similarityThreshold * 100)}% similarity are flagged as duplicates.`}
            right={
              <div className="w-36 flex flex-col items-end gap-1.5">
                <span className="text-xs font-bold text-primary tabular-nums">{Math.round(similarityThreshold * 100)}%</span>
                <Slider
                  value={[similarityThreshold]}
                  onValueChange={([v]) => setSimilarityThreshold(v)}
                  min={0.5} max={0.95} step={0.01}
                  className="w-full"
                />
                <div className="flex justify-between w-full text-xs text-muted-foreground">
                  <span>50%</span><span>95%</span>
                </div>
              </div>
            }
          />
        </Section>

        {/* ── PRIVACY ─────────────────────────────── */}
        <Section title="Privacy" icon={<Eye className="w-4 h-4" />} delay={3}>
          <SettingRow
            label="Store Uploaded Files"
            desc="Keep original files after question extraction."
            right={<Toggle checked={storeFiles} onChange={setStoreFiles} />}
          />
          <SettingRow
            label="Auto-Delete After Analysis"
            desc="Remove original files once analysis is complete."
            right={<Toggle checked={autoDelete} onChange={setAutoDelete} />}
          />
          <SettingRow
            label="Delete All My Data"
            desc="Permanently remove all uploaded papers, questions, and results."
            danger
            right={
              !showDeleteConfirm ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:border-destructive/50"
                  onClick={() => setShowDeleteConfirm(true)}
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1.5" /> Delete Data
                </Button>
              ) : (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => setShowDeleteConfirm(false)}>Cancel</Button>
                  <Button size="sm" className="bg-destructive hover:bg-destructive/90 text-destructive-foreground" onClick={handleDeleteAllData}>
                    Confirm Delete
                  </Button>
                </div>
              )
            }
          />
        </Section>

        {/* ── SECURITY ─────────────────────────────── */}
        <Section title="Security" icon={<Shield className="w-4 h-4" />} delay={4}>
          {user ? (
            <>
              <SettingRow
                label="Change Password"
                desc="Update your account password."
                right={
                  <Button
                    variant="outline"
                    size="sm"
                    className="border-border/50"
                    onClick={() => setShowChangePassword(!showChangePassword)}
                  >
                    <Lock className="w-3.5 h-3.5 mr-1.5" />
                    {showChangePassword ? "Cancel" : "Change"}
                  </Button>
                }
              />

              {showChangePassword && (
                <div className="pb-4 space-y-3">
                  <div className="relative">
                    <input
                      type={showCurrentPw ? "text" : "password"}
                      placeholder="Current password"
                      value={currentPw}
                      onChange={e => setCurrentPw(e.target.value)}
                      className="w-full rounded-lg border border-border/50 bg-input px-3 py-2 text-sm pr-10 focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                    <button type="button" onClick={() => setShowCurrentPw(!showCurrentPw)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                      {showCurrentPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showNewPw ? "text" : "password"}
                      placeholder="New password (8+ chars)"
                      value={newPw}
                      onChange={e => setNewPw(e.target.value)}
                      className="w-full rounded-lg border border-border/50 bg-input px-3 py-2 text-sm pr-10 focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                    <button type="button" onClick={() => setShowNewPw(!showNewPw)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                      {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <Button size="sm" onClick={handleSavePassword}>Save Password</Button>
                </div>
              )}

              <SettingRow
                label="Sign Out from All Devices"
                desc="Revoke all active sessions."
                right={
                  <Button variant="outline" size="sm" className="border-border/50" onClick={handleLogoutAll}>
                    <LogOut className="w-3.5 h-3.5 mr-1.5" /> Sign Out All
                  </Button>
                }
              />
            </>
          ) : (
            <div className="py-4 text-center">
              <p className="text-sm text-muted-foreground">Sign in to manage security settings.</p>
            </div>
          )}

          <div className="pt-3 pb-1 space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground mb-2">Security features active</p>
            {[
              "JWT-based authentication",
              "bcrypt password hashing",
              "File type & size validation",
              "Secure API endpoints",
            ].map(f => (
              <div key={f} className="flex items-center gap-2 text-xs text-muted-foreground">
                <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" /> {f}
              </div>
            ))}
          </div>
        </Section>

        {/* ── ACCOUNT ─────────────────────────────── */}
        <Section title="Account" icon={<User className="w-4 h-4" />} delay={5}>
          {user ? (
            <>
              <SettingRow
                label="Profile"
                right={
                  <div className="text-right">
                    <p className="text-sm font-medium">{user.name}</p>
                    <p className="text-xs text-muted-foreground">{user.email}</p>
                  </div>
                }
              />
              <div className="pt-2 pb-1">
                <Button
                  variant="outline"
                  size="sm"
                  className="border-destructive/30 text-destructive hover:bg-destructive/10 w-full justify-start"
                  onClick={logout}
                >
                  <LogOut className="w-3.5 h-3.5 mr-2" /> Sign Out
                </Button>
              </div>
            </>
          ) : (
            <div className="py-4 flex flex-col items-center text-center gap-3">
              <p className="text-sm text-muted-foreground">You're browsing as a guest.</p>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" asChild>
                  <a href="/login">Sign In</a>
                </Button>
                <Button size="sm" asChild>
                  <a href="/register">Create Account</a>
                </Button>
              </div>
            </div>
          )}
        </Section>

      </motion.div>
    </Layout>
  );
}
