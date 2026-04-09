import { Switch, Route, Router as WouterRouter, Redirect } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuth } from "@/hooks/useAuth";
import { NotificationProvider } from "@/hooks/useNotifications";

// Pages
import NotFound from "@/pages/not-found";
import Login from "@/pages/login";
import Register from "@/pages/register";
import Dashboard from "@/pages/dashboard";
import Documents from "@/pages/documents";
import DocumentDetail from "@/pages/document-detail";
import UploadPage from "@/pages/upload";
import Analysis from "@/pages/analysis";
import AiAnalysis from "@/pages/ai-analysis";
import Export from "@/pages/export";
import Settings from "@/pages/settings";
import Analytics from "@/pages/analytics";

import "@/lib/api-setup";
import { REDIRECT_AFTER_LOGIN_KEY } from "@/lib/auth";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});

// Apply saved theme before first render
function initTheme() {
  const saved = localStorage.getItem("paperlens_theme") ?? "dark";
  const resolved =
    saved === "system"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
      : saved;
  document.documentElement.classList.toggle("dark", resolved === "dark");
}
initTheme();

function ProtectedRoute({ component: Component, ...rest }: any) {
  const { isLoading, isAuthenticated } = useAuth();
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-8 h-8 rounded-full border-4 border-primary border-t-transparent animate-spin" />
      </div>
    );
  }
  if (!isAuthenticated) {
    const intended = window.location.pathname + window.location.search;
    if (intended && intended !== "/login" && intended !== "/register") {
      try { sessionStorage.setItem(REDIRECT_AFTER_LOGIN_KEY, intended); } catch { /* ignore */ }
    }
    return <Redirect to="/login" />;
  }
  return <Component {...rest} />;
}

function Router() {
  return (
    <Switch>
      <Route path="/">
        <Redirect to="/login" />
      </Route>
      <Route path="/login" component={Login} />
      <Route path="/register" component={Register} />
      <Route path="/dashboard"><ProtectedRoute component={Dashboard} /></Route>
      <Route path="/documents"><ProtectedRoute component={Documents} /></Route>
      <Route path="/documents/:id"><ProtectedRoute component={DocumentDetail} /></Route>
      <Route path="/upload"><ProtectedRoute component={UploadPage} /></Route>
      <Route path="/analysis"><ProtectedRoute component={Analysis} /></Route>
      <Route path="/ai-analysis"><ProtectedRoute component={AiAnalysis} /></Route>
      <Route path="/export"><ProtectedRoute component={Export} /></Route>
      <Route path="/settings"><ProtectedRoute component={Settings} /></Route>
      <Route path="/analytics"><ProtectedRoute component={Analytics} /></Route>
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <NotificationProvider>
        <TooltipProvider>
          <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
            <Router />
          </WouterRouter>
          <Toaster />
        </TooltipProvider>
      </NotificationProvider>
    </QueryClientProvider>
  );
}

export default App;
