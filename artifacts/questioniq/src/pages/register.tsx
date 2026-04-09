import { useState } from "react";
import { Link } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Loader2, Eye, EyeOff, AlertTriangle } from "lucide-react";
import { AppIcon } from "@/components/app-icon";
import { useAuth } from "@/hooks/useAuth";
import { useGoogleGSI } from "@/hooks/useGoogleGSI";
import { useAppConfig } from "@/hooks/useAppConfig";
import { GoogleConfigStatus } from "@/components/google-setup-guide";
import { Button } from "@/components/ui/button";
import {
  Form, FormControl, FormField, FormItem, FormLabel, FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle,
} from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { motion } from "framer-motion";

function isMobileBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
    (window.innerWidth < 768 && "ontouchstart" in window);
}

function buildGoogleRedirectURL(clientId: string, appOrigin?: string): string {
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

const registerSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  email: z.string().email("Invalid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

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
  appOrigin?: string;
}) {
  const { buttonRef, isLoading, isError } = useGoogleGSI(clientId, onSuccess);
  const onMobile = isMobileBrowser();

  if (isError) {
    return (
      <div className="flex items-center gap-2.5 p-3 rounded-lg border border-red-500/20 bg-red-500/5 text-xs text-red-400">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        Google Sign-In failed to load. Use email below instead.
      </div>
    );
  }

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

  return (
    <div className="space-y-2">
      <div ref={buttonRef} className="w-full flex justify-center min-h-[44px]" />
      {(isLoading || loading) && (
        <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          {loading ? "Signing up with Google…" : "Loading Google Sign-In…"}
        </div>
      )}
    </div>
  );
}

// ── Main register page ────────────────────────────────────────────────────────
export default function Register() {
  const { register, isRegistering, googleLogin } = useAuth();
  const { toast } = useToast();
  const [showPassword, setShowPassword] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const configState = useAppConfig();
  const googleClientId =
    configState.status === "ready" ? (configState.config.googleClientId ?? "") : "";
  const googleConfigured = !!googleClientId;
  const appOrigin = configState.status === "ready" ? (configState.config.appOrigin ?? "") : "";

  async function handleGoogleCredential(credential: string) {
    setGoogleLoading(true);
    try {
      await googleLogin(credential);
    } catch {
      toast({
        title: "Google sign-up failed",
        description: "Could not verify your Google account. Please try again.",
        variant: "destructive",
      });
    } finally {
      setGoogleLoading(false);
    }
  }

  const form = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: "", email: "", password: "" },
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
            <CardTitle className="text-xl">Create your account</CardTitle>
            <CardDescription>Free forever · No credit card required</CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">

            {/* ── Google Sign-Up ───────────────────────────────── */}
            {googleConfigured ? (
              <GoogleButton
                clientId={googleClientId}
                onSuccess={handleGoogleCredential}
                loading={googleLoading}
                appOrigin={appOrigin}
              />
            ) : (
              <GoogleConfigStatus />
            )}

            <div className="relative">
              <Separator />
              <span className="absolute left-1/2 -translate-x-1/2 -top-2.5 bg-card px-3 text-xs text-muted-foreground">
                or register with email
              </span>
            </div>

            {/* ── Email form ───────────────────────────────────── */}
            <Form {...form}>
              <form onSubmit={form.handleSubmit((v) => register(v))} className="space-y-4">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Full name</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Dr. Jane Smith"
                          autoComplete="name"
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
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Email address</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="name@institution.edu"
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
                            autoComplete="new-password"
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
                <Button type="submit" className="w-full" disabled={isRegistering}>
                  {isRegistering && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Create Account
                </Button>
              </form>
            </Form>
          </CardContent>

          <CardFooter className="flex justify-center border-t border-border/10 pt-4">
            <p className="text-sm text-muted-foreground">
              Already have an account?{" "}
              <Link href="/login" className="text-primary hover:underline font-medium">
                Sign in
              </Link>
            </p>
          </CardFooter>
        </Card>
      </motion.div>
      </div>
    </div>
  );
}
