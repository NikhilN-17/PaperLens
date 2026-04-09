import { Link, useLocation } from "wouter";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/hooks/useTheme";
import {
  LayoutDashboard, Files, Upload, BrainCircuit, Download,
  LogOut, Sparkles, ChevronLeft, Menu, User, Settings,
  Sun, Moon, Monitor, BarChart3, Search, ChevronRight,
} from "lucide-react";
import { AppIcon } from "@/components/app-icon";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { motion, AnimatePresence } from "framer-motion";
import { NotificationBell } from "@/components/notification-bell";

interface LayoutProps {
  children: React.ReactNode;
  backHref?: string;
  backLabel?: string;
  title?: string;
  subtitle?: string;
}

const navGroups = [
  {
    label: "Main",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/documents", label: "Documents", icon: Files },
      { href: "/upload", label: "Upload", icon: Upload },
    ],
  },
  {
    label: "Tools",
    items: [
      { href: "/analysis", label: "Analysis", icon: BrainCircuit },
      { href: "/analytics", label: "Analytics", icon: BarChart3 },
      { href: "/ai-analysis", label: "AI Analysis", icon: Sparkles },
      { href: "/export", label: "Export", icon: Download },
    ],
  },
  {
    label: "Account",
    items: [
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

const pageNames: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/documents": "Documents",
  "/upload": "Upload Papers",
  "/analysis": "Analysis",
  "/analytics": "Analytics",
  "/ai-analysis": "AI Analysis",
  "/export": "Export",
  "/settings": "Settings",
};

function ThemeCycleButton({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const next = theme === "dark" ? "light" : theme === "light" ? "system" : "dark";
  const icons: Record<string, React.ReactNode> = {
    dark: <Moon className="w-4 h-4" />,
    light: <Sun className="w-4 h-4" />,
    system: <Monitor className="w-4 h-4" />,
  };
  const labels: Record<string, string> = { dark: "Dark", light: "Light", system: "System" };

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          aria-label={`Theme: ${labels[theme]}`}
          onClick={() => setTheme(next)}
          className={cn(
            "p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent/40 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            className
          )}
        >
          {icons[theme]}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="text-xs">
        {labels[theme]} theme
      </TooltipContent>
    </Tooltip>
  );
}

function NavItem({
  href,
  label,
  icon: Icon,
  active,
  onClick,
}: {
  href: string;
  label: string;
  icon: React.ElementType;
  active: boolean;
  onClick?: () => void;
}) {
  return (
    <Link href={href} onClick={onClick}>
      <div
        role="link"
        aria-current={active ? "page" : undefined}
        className={cn(
          "relative flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-150 cursor-pointer group select-none",
          active
            ? "bg-primary/10 text-primary"
            : "text-sidebar-foreground/55 hover:bg-sidebar-accent hover:text-sidebar-foreground"
        )}
      >
        {active && (
          <motion.div
            layoutId="nav-indicator"
            className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 bg-primary rounded-full"
            transition={{ type: "spring", stiffness: 400, damping: 30 }}
          />
        )}
        <Icon
          className={cn(
            "w-4 h-4 shrink-0 transition-colors",
            active ? "text-primary" : "text-sidebar-foreground/35 group-hover:text-sidebar-foreground/80"
          )}
        />
        <span className="truncate">{label}</span>
      </div>
    </Link>
  );
}

export function Layout({ children, backHref, backLabel, title, subtitle }: LayoutProps) {
  const [location] = useLocation();
  const { user, logout, isGuest } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const currentPage = pageNames[location] ?? title ?? "PaperLens";

  const SidebarContent = () => (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div className="h-14 flex items-center justify-between px-4 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 bg-primary/10 rounded-lg flex items-center justify-center ring-1 ring-primary/20">
            <AppIcon className="w-4 h-4 text-primary" />
          </div>
          <div>
            <span className="font-semibold text-sm tracking-tight text-sidebar-foreground">PaperLens</span>
          </div>
        </div>
        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-primary/10 text-primary/80 tracking-wide">v2</span>
      </div>

      {/* Divider */}
      <div className="mx-3 h-px bg-sidebar-border/50" />

      {/* Nav */}
      <nav className="flex-1 py-3 px-2.5 overflow-y-auto space-y-4" aria-label="Main navigation">
        {navGroups.map((group) => (
          <div key={group.label}>
            <p className="px-3 mb-1 text-[10px] font-semibold uppercase tracking-widest text-sidebar-foreground/30 select-none">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const isActive =
                  location === item.href ||
                  (item.href !== "/dashboard" && location.startsWith(`${item.href}/`));
                return (
                  <NavItem
                    key={item.href}
                    href={item.href}
                    label={item.label}
                    icon={item.icon}
                    active={isActive}
                    onClick={() => setMobileOpen(false)}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* User footer */}
      <div className="mx-3 h-px bg-sidebar-border/50" />
      <div className="p-3 shrink-0">
        {isGuest ? (
          <div className="space-y-2">
            <div className="flex items-center gap-2.5 px-1 py-1">
              <div className="w-7 h-7 rounded-full bg-muted/80 flex items-center justify-center shrink-0 ring-1 ring-border/50">
                <User className="w-3.5 h-3.5 text-muted-foreground" />
              </div>
              <div>
                <p className="text-xs font-medium text-sidebar-foreground">Guest Mode</p>
                <p className="text-[11px] text-sidebar-foreground/40 leading-none mt-0.5">No account required</p>
              </div>
            </div>
            <Link href="/login">
              <Button
                variant="outline"
                size="sm"
                className="w-full justify-start text-xs gap-2 bg-transparent border-sidebar-border text-sidebar-foreground hover:bg-sidebar-accent hover:border-sidebar-border/80"
              >
                <LogOut className="w-3.5 h-3.5" /> Sign In
              </Button>
            </Link>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 px-1 py-1 group">
            {(user as any)?.profilePicture ? (
              <img
                src={(user as any).profilePicture}
                alt={user?.name ?? "User"}
                className="w-7 h-7 rounded-full object-cover shrink-0 ring-1 ring-primary/20"
              />
            ) : (
              <div className="w-7 h-7 rounded-full bg-primary/15 flex items-center justify-center shrink-0 ring-1 ring-primary/20">
                <span className="text-xs font-bold text-primary">{user?.name?.charAt(0)?.toUpperCase() ?? "U"}</span>
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-sidebar-foreground truncate">{user?.name}</p>
              <p className="text-[11px] text-sidebar-foreground/40 truncate leading-none mt-0.5">{user?.email}</p>
            </div>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={logout}
                  aria-label="Sign out"
                  className="w-6 h-6 flex items-center justify-center rounded-md text-sidebar-foreground/30 hover:text-destructive hover:bg-destructive/10 opacity-0 group-hover:opacity-100 transition-all"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right" className="text-xs">Sign out</TooltipContent>
            </Tooltip>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside
        className="hidden md:flex w-[220px] bg-sidebar border-r border-sidebar-border flex-col shrink-0 sticky top-0 h-screen"
        aria-label="Sidebar"
      >
        <SidebarContent />
      </aside>

      {/* Mobile Overlay */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 md:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
              onClick={() => setMobileOpen(false)}
            />
            <motion.aside
              initial={{ x: -240 }}
              animate={{ x: 0 }}
              exit={{ x: -240 }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              className="absolute left-0 top-0 h-full w-[220px] bg-sidebar border-r border-sidebar-border flex flex-col z-10"
              aria-label="Mobile sidebar"
            >
              <SidebarContent />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navbar — padding-top accounts for phone status bar (safe-area-inset-top) */}
        <header
          className="border-b border-border/50 bg-background/80 backdrop-blur-md sticky top-0 z-30 flex items-center px-4 md:px-6 gap-3 shrink-0"
          style={{ paddingTop: "env(safe-area-inset-top)", minHeight: "calc(3.5rem + env(safe-area-inset-top))" }}
        >
          {/* Mobile menu */}
          <button
            className="md:hidden p-2 -ml-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent/40 transition-colors"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* Breadcrumb / page title */}
          <div className="flex items-center gap-2 flex-1 min-w-0">
            {backHref ? (
              <div className="flex items-center gap-1 text-sm">
                <Link href={backHref}>
                  <span className="text-muted-foreground hover:text-foreground transition-colors cursor-pointer">
                    {backLabel ?? "Back"}
                  </span>
                </Link>
                <ChevronRight className="w-3.5 h-3.5 text-muted-foreground/50" />
                <span className="font-medium text-foreground truncate">{currentPage}</span>
              </div>
            ) : (
              <div>
                <h1 className="text-sm font-semibold text-foreground truncate">{currentPage}</h1>
                {subtitle && <p className="text-xs text-muted-foreground hidden sm:block truncate">{subtitle}</p>}
              </div>
            )}
          </div>

          {/* Right controls */}
          <div className="flex items-center gap-1 shrink-0">
            <ThemeCycleButton />
            <NotificationBell />

            {/* Avatar in top bar */}
            <div className="ml-1 pl-1 border-l border-border/50">
              {isGuest ? (
                <Link href="/login">
                  <button className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors">
                    Sign In
                  </button>
                </Link>
              ) : (user as any)?.profilePicture ? (
                <img
                  src={(user as any).profilePicture}
                  alt={user?.name ?? "User"}
                  className="w-7 h-7 rounded-full object-cover ring-1 ring-border"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-primary/15 flex items-center justify-center ring-1 ring-primary/20">
                  <span className="text-xs font-bold text-primary">{user?.name?.charAt(0)?.toUpperCase() ?? "?"}</span>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-auto">
          <motion.div
            key={location}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="p-4 md:p-6 max-w-6xl mx-auto"
            style={{ paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))" }}
          >
            {children}
          </motion.div>
        </main>
      </div>
    </div>
  );
}
