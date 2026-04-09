import { useNotifications, AppNotification } from "@/hooks/useNotifications";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Bell, CheckCheck, Trash2, X, UploadCloud, AlertCircle, Info, CheckCircle2, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { formatDistanceToNow } from "date-fns";

function typeIcon(type: AppNotification["type"]) {
  const cls = "w-4 h-4 shrink-0 mt-0.5";
  if (type === "success") return <CheckCircle2 className={cn(cls, "text-emerald-500")} />;
  if (type === "error")   return <AlertCircle  className={cn(cls, "text-destructive")} />;
  if (type === "warning") return <AlertCircle  className={cn(cls, "text-amber-500")} />;
  return                         <Info         className={cn(cls, "text-blue-400")} />;
}

function typeDot(type: AppNotification["type"]) {
  if (type === "success") return "bg-emerald-500";
  if (type === "error")   return "bg-destructive";
  if (type === "warning") return "bg-amber-500";
  return "bg-blue-400";
}

function NotifRow({ n, onRemove }: { n: AppNotification; onRemove: (id: string) => void }) {
  const [, setLocation] = useLocation();
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: 24, scale: 0.95 }}
      transition={{ duration: 0.18 }}
      className={cn(
        "group flex items-start gap-3 px-4 py-3 border-b border-border/30 last:border-0 transition-colors",
        !n.read && "bg-primary/[0.03]",
        n.href && "cursor-pointer hover:bg-accent/30"
      )}
      onClick={() => n.href && setLocation(n.href)}
    >
      {/* Type icon */}
      {typeIcon(n.type)}

      {/* Body */}
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <p className={cn("text-sm leading-snug", !n.read ? "font-semibold text-foreground" : "font-medium text-foreground/80")}>
            {n.title}
          </p>
          {!n.read && (
            <span className={cn("w-2 h-2 rounded-full shrink-0 mt-1", typeDot(n.type))} />
          )}
        </div>
        {n.message && (
          <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{n.message}</p>
        )}
        <p className="text-[11px] text-muted-foreground/50 mt-1">
          {formatDistanceToNow(n.timestamp, { addSuffix: true })}
        </p>
      </div>

      {/* Dismiss */}
      <button
        onClick={(e) => { e.stopPropagation(); onRemove(n.id); }}
        aria-label="Dismiss notification"
        className="w-5 h-5 flex items-center justify-center rounded text-muted-foreground/40 hover:text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-all shrink-0 mt-0.5"
      >
        <X className="w-3 h-3" />
      </button>
    </motion.div>
  );
}

export function NotificationBell() {
  const { notifications, unreadCount, markAllRead, clearAll, removeOne } = useNotifications();
  const [open, setOpen] = useState(false);

  function handleOpen(v: boolean) {
    setOpen(v);
    if (v && unreadCount > 0) {
      setTimeout(markAllRead, 600);
    }
  }

  return (
    <Popover open={open} onOpenChange={handleOpen}>
      <PopoverTrigger asChild>
        <button
          aria-label="Notifications"
          className="relative p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent/40 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Bell className={cn("w-4 h-4 transition-transform", open && "scale-90")} />
          <AnimatePresence>
            {unreadCount > 0 && (
              <motion.span
                key="badge"
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                exit={{ scale: 0 }}
                transition={{ type: "spring", stiffness: 400, damping: 20 }}
                className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-destructive text-[10px] font-bold text-white flex items-center justify-center leading-none"
              >
                {unreadCount > 9 ? "9+" : unreadCount}
              </motion.span>
            )}
          </AnimatePresence>
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-80 p-0 overflow-hidden rounded-xl border border-border/50 shadow-xl shadow-black/20"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border/40 bg-card/80">
          <div className="flex items-center gap-2">
            <Bell className="w-3.5 h-3.5 text-muted-foreground" />
            <span className="text-sm font-semibold text-foreground">Notifications</span>
            {unreadCount > 0 && (
              <span className="text-xs px-1.5 py-0.5 rounded-full bg-primary/10 text-primary font-medium">
                {unreadCount} new
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            {unreadCount > 0 && (
              <button
                onClick={markAllRead}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground px-2 py-1 rounded-md hover:bg-accent/40 transition-colors"
                title="Mark all as read"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">All read</span>
              </button>
            )}
            {notifications.length > 0 && (
              <button
                onClick={clearAll}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive px-2 py-1 rounded-md hover:bg-destructive/10 transition-colors"
                title="Clear all"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* List */}
        <div className="max-h-[380px] overflow-y-auto bg-card">
          {notifications.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-10 px-4 text-center">
              <div className="w-10 h-10 rounded-full bg-muted/60 flex items-center justify-center">
                <Bell className="w-5 h-5 text-muted-foreground/50" />
              </div>
              <div>
                <p className="text-sm font-medium text-foreground/70">All caught up</p>
                <p className="text-xs text-muted-foreground/50 mt-0.5">
                  Notifications about uploads, analysis, and more will appear here.
                </p>
              </div>
            </div>
          ) : (
            <AnimatePresence initial={false}>
              {notifications.map((n) => (
                <NotifRow key={n.id} n={n} onRemove={removeOne} />
              ))}
            </AnimatePresence>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
