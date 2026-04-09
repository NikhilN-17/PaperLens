import { useState, useEffect } from "react";
import { Link, useLocation, Redirect } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useAuth, isReturningUser } from "@/hooks/useAuth";
import { AppIcon } from "@/components/app-icon";
import { useGoogleGSI } from "@/hooks/useGoogleGSI";
import { useAppConfig } from "@/hooks/useAppConfig";
import { GoogleConfigStatus } from "@/components/google-setup-guide";
import { Button } from "@/components/ui/button";
import {
  Form, FormControl, FormField, FormItem, FormLabel, FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Loader2, ArrowRight, Eye, EyeOff, AlertTriangle, Smartphone,
} from "lucide-react";
import {
  Card, CardContent, CardFooter, CardHeader, CardTitle, CardDescription,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { motion } from "framer-motion";

const loginSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

// ── Mobile browser detection ──────────────────────────────────────────────────
function isMobileBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent
  ) || (window.innerWidth < 768 && "ontouchstart" in window);
}

// ── Google OAuth redirect URL builder (mobile fallback) ───────────────────────
function buildGoogleRedirectURL(clientId: string, appOrigin?: string): string {
  // Prefer the server-provided appOrigin (reflects the real public domain even
  // behind a proxy). Fall back to window.location.origin for local dev.
  const origin = appOrigin || window.location.origin;
  const redirectUri = origin + "/login";
  const nonce = Math.random().toString(36).slice(2) + Date.now().toString(36);
  try { sessionStorage.setItem("google_redirect_nonce", nonce); } catch { /* ignore */ }
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "id_token",
    scope: "openid email profile",
    nonce,
    prompt: "select_account",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

// ── Google SVG icon ───────────────────────────────────────────────────────────
function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
    </svg>
  );
}

// ── Google button — desktop uses GSI iframe, mobile uses redirect ──────────────
function GoogleButton({
  clientId,
  onSuccess,
  loading,
  appOrigin,
}: {
  clientId: string;
  onSuccess: (credential: string) => void;
  loading: boolean;
  appOrigin: string;
}) {
  const { buttonRef, isLoading, isError, isOriginError, isCapacitor } = useGoogleGSI(clientId, onSuccess);
  const [copied, setCopied] = useState(false);
  const origin = appOrigin || window.location.origin;
  const onMobile = isMobileBrowser();

  function copyOrigin() {
    navigator.clipboard.writeText(origin).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  // Capacitor WebView — can't use GSI at all
  if (isCapacitor) {
    return (
      <div className="flex items-start gap-2.5 p-3.5 rounded-lg border border-blue-500/20 bg-blue-500/5">
        <Smartphone className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
        <div>
          <p className="text-xs font-semibold text-blue-300">Using the mobile app?</p>
          <p className="text-xs text-blue-400/80 mt-0.5 leading-relaxed">
            Sign in with your email and password below, or create a free account. Google Sign-In is available on the web version.
          </p>
        </div>
      </div>
    );
  }

  if (isOriginError) {
    return (
      <div className="rounded-lg border border-amber-500/30 bg-amber-500/8 p-3.5 space-y-2.5">
        <div className="flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-semibold text-amber-300">Google Sign-In: domain not authorized</p>
            <p className="text-xs text-amber-400/80 mt-0.5 leading-relaxed">
              Add this URL to{" "}
              <strong className="text-amber-300">Google Cloud Console → OAuth Client → Authorized JavaScript Origins</strong>:
            </p>
          </div>
        </div>
        <button
          onClick={copyOrigin}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-background/60 border border-border/60 text-xs font-mono text-foreground hover:bg-background transition-colors"
        >
          <span className="truncate">{origin}</span>
          {copied
            ? <span className="text-emerald-400 shrink-0 font-sans">Copied ✓</span>
            : <span className="text-muted-foreground shrink-0 font-sans">Copy</span>}
        </button>
        <p className="text-[11px] text-amber-400/60 leading-relaxed">
          After saving in Google Console, wait 1–2 minutes then refresh this page.
        </p>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex items-center gap-2.5 p-3 rounded-lg border border-red-500/20 bg-red-500/5 text-xs text-red-400">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        Google Sign-In failed to load. Try refreshing, or use email below.
      </div>
    );
  }

  // ── Mobile: use a plain redirect button instead of the iframe-based GSI button
  if (onMobile) {
    return (
      <div className="space-y-2">
        <a
          href={buildGoogleRedirectURL(clientId, appOrigin || undefined)}
          className="w-full flex items-center justify-center gap-3 h-11 bg-white text-gray-700 border border-gray-300 rounded-md font-medium text-sm hover:bg-gray-50 transition-colors no-underline"
        >
          <GoogleIcon />
          Continue with Google
        </a>
        {loading && (
          <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Signing in with Google…
          </div>
        )}
      </div>
    );
  }

  // ── Desktop: use the GSI iframe button
  return (
    <div className="space-y-2">
      <div ref={buttonRef} className="w-full flex justify-center min-h-[44px]" />
      {(isLoading || loading) && (
        <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          {loading ? "Signing in with Google…" : "Loading Google Sign-In…"}
        </div>
      )}
    </div>
  );
}

// ── Main login page ───────────────────────────────────────────────────────────
export default function Login() {
  const { login, googleLogin, continueAsGuest, isLoggingIn, isAuthenticated, isGuest, isLoading } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [showPassword, setShowPassword] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [guestLoading, setGuestLoading] = useState(false);
  const returning = isReturningUser();

  const configState = useAppConfig();
  const googleClientId =
    configState.status === "ready" ? (configState.config.googleClientId ?? "") : "";
  const googleConfigured = !!googleClientId;

  // If the user already has a valid, non-guest session, send them straight to dashboard
  if (!isLoading && isAuthenticated && !isGuest) {
    return <Redirect to="/dashboard" />;
  }

  async function handleGoogleCredential(credential: string) {
    setGoogleLoading(true);
    try {
      await googleLogin(credential);
    } catch {
      toast({
        title: "Google sign-in failed",
        description: "Could not verify your Google account. Please try again.",
        variant: "destructive",
      });
    } finally {
      setGoogleLoading(false);
    }
  }

  // ── Handle mobile OAuth redirect response (id_token in URL hash) ────────────
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash || !hash.includes("id_token=")) return;

    const params = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
    const idToken = params.get("id_token");
    if (!idToken) return;

    // Clean the URL so the token isn't visible / reused on refresh
    window.history.replaceState(null, "", window.location.pathname);

    // Process the token exactly like the GSI desktop button
    handleGoogleCredential(idToken);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const form = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  return (
    <div
      className="min-h-screen bg-sidebar overflow-y-auto flex flex-col"
      style={{
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
    >
      <div className="flex-1 flex items-center justify-center p-4 py-8">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
        className="w-full max-w-md"
      >
        {/* Branding */}
        <div className="flex flex-col items-center mb-8">
          <div className="bg-primary/10 p-3 rounded-2xl mb-4 ring-1 ring-primary/20 shadow-lg shadow-primary/5">
            <AppIcon className="w-10 h-10 text-primary" />
          </div>
          <h1 className="text-3xl font-bold text-sidebar-foreground tracking-tight">PaperLens</h1>
          <p className="text-sidebar-foreground/50 mt-1 text-sm">Question Paper Analyzer</p>
        </div>

        <Card className="border-sidebar-border bg-card/60 backdrop-blur-xl shadow-2xl">
          <CardHeader className="pb-4">
            <CardTitle className="text-xl">
              {returning ? "Welcome back" : "Get started"}
            </CardTitle>
            <CardDescription>
              {returning
                ? "Sign in to your account to continue"
                : "Create a free account or sign in below"}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">

            {/* ── Google Sign-In ───────────────────────────────── */}
            {googleConfigured ? (
              <GoogleButton
                clientId={googleClientId}
                onSuccess={handleGoogleCredential}
                loading={googleLoading}
                appOrigin={configState.status === "ready" ? (configState.config.appOrigin ?? "") : ""}
              />
            ) : (
              <GoogleConfigStatus />
            )}

            <div className="relative">
              <Separator />
              <span className="absolute left-1/2 -translate-x-1/2 -top-2.5 bg-card px-3 text-xs text-muted-foreground">
                {returning ? "or sign in with email" : "or continue with email"}
              </span>
            </div>

            {/* ── Email / Password ─────────────────────────────── */}
            <Form {...form}>
              <form onSubmit={form.handleSubmit((v) => login(v))} className="space-y-4">
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Email address</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="name@university.edu"
                          autoComplete="email"
                          {...field}
                          className="bg-background/50"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Password</FormLabel>
                      <FormControl>
                        <div className="relative">
                          <Input
                            type={showPassword ? "text" : "password"}
                            placeholder="••••••••"
                            autoComplete="current-password"
                            {...field}
                            className="bg-background/50 pr-10"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            aria-label={showPassword ? "Hide password" : "Show password"}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                          >
                            {showPassword
                              ? <EyeOff className="w-4 h-4" />
                              : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <Button type="submit" className="w-full" disabled={isLoggingIn}>
                  {isLoggingIn && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Sign In
                </Button>
              </form>
            </Form>

            <div className="relative">
              <Separator />
              <span className="absolute left-1/2 -translate-x-1/2 -top-2.5 bg-card px-3 text-xs text-muted-foreground">
                or
              </span>
            </div>

            {/* ── Guest access ────────────────────────────────── */}
            <div className="space-y-1.5">
              <Button
                variant="outline"
                className="w-full gap-2 bg-background/40"
                disabled={guestLoading}
                onClick={async () => {
                  setGuestLoading(true);
                  try { await continueAsGuest(); } finally { setGuestLoading(false); }
                }}
              >
                {guestLoading
                  ? <Loader2 className="w-4 h-4 animate-spin" />
                  : <ArrowRight className="w-4 h-4" />}
                Continue as Guest
              </Button>
              <p className="text-xs text-muted-foreground text-center">
                1 free upload session · sign in to unlock unlimited access
              </p>
            </div>
          </CardContent>

          <CardFooter className="flex justify-center border-t border-border/10 pt-4">
            {returning ? (
              <p className="text-sm text-muted-foreground">
                Don't have an account?{" "}
                <Link href="/register" className="text-primary hover:underline font-medium">
                  Create one free
                </Link>
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                New here?{" "}
                <Link href="/register" className="text-primary hover:underline font-medium">
                  Create a free account →
                </Link>
              </p>
            )}
          </CardFooter>
        </Card>
      </motion.div>
      </div>
    </div>
  );
}
