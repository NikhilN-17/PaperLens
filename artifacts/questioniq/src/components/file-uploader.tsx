import { useCallback, useEffect, useRef, useState } from "react";
import { useDropzone } from "react-dropzone";
import {
  UploadCloud, X, Loader2, FileText, ImageIcon, CheckCircle2,
  AlertCircle, Camera, FolderOpen, Images, Trash2, Video,
  ZoomIn, RotateCcw, FlipHorizontal,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { useUploadDocument, getListDocumentsQueryKey } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { motion, AnimatePresence } from "framer-motion";
import { useNotifications } from "@/hooks/useNotifications";

// ─── Constants ─────────────────────────────────────────────────────────────
const MAX_FILES = 10;
const MAX_SIZE_MB = 10;
const MAX_SIZE_BYTES = MAX_SIZE_MB * 1024 * 1024;
const COMPRESS_MAX_DIM = 1920;
const COMPRESS_QUALITY = 0.82;
const ACCEPTED_MIME = new Set([
  "application/pdf", "image/png", "image/jpeg", "image/jpg",
  "image/tiff", "image/bmp", "image/webp", "text/plain",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

// ─── Types ─────────────────────────────────────────────────────────────────
type EntryStatus = "pending" | "compressing" | "uploading" | "done" | "error";

interface FileEntry {
  id: string;
  file: File;
  status: EntryStatus;
  error?: string;
  preview?: string;
  compressed?: File;
  progress: number;
}

interface FileUploaderProps {
  onUploadComplete?: () => void;
}

// ─── Helpers ───────────────────────────────────────────────────────────────
function entryKey(file: File) {
  return `${file.name}::${file.size}`;
}

async function compressImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size < 200 * 1024) return file;
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const { width, height } = img;
      const scale = Math.min(1, COMPRESS_MAX_DIM / Math.max(width, height));
      const w = Math.round(width * scale);
      const h = Math.round(height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) { resolve(file); return; }
          resolve(new File([blob], file.name, { type: "image/jpeg", lastModified: Date.now() }));
        },
        "image/jpeg",
        COMPRESS_QUALITY
      );
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
}

function useIsMobile() {
  const [mobile, setMobile] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches
  );
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const handler = (e: MediaQueryListEvent) => setMobile(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);
  return mobile;
}

// ─── Camera Scanner ────────────────────────────────────────────────────────
function CameraScanner({ onCapture, onClose }: {
  onCapture: (file: File) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  const [captured, setCaptured] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [error, setError] = useState<string | null>(null);

  async function startCamera(mode: "environment" | "user") {
    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: mode, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadedmetadata = () => { videoRef.current?.play(); setReady(true); };
      }
    } catch (err: any) {
      setError(err?.message ?? "Camera not available");
    }
  }

  useEffect(() => {
    startCamera(facingMode);
    return () => { streamRef.current?.getTracks().forEach((t) => t.stop()); };
  }, []);

  function flipCamera() {
    const next = facingMode === "environment" ? "user" : "environment";
    setFacingMode(next);
    setReady(false);
    setCaptured(null);
    startCamera(next);
  }

  function capture() {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    setCaptured(dataUrl);
  }

  function retake() { setCaptured(null); }

  function useCapture() {
    if (!captured) return;
    const byteString = atob(captured.split(",")[1]);
    const arr = new Uint8Array(byteString.length);
    for (let i = 0; i < byteString.length; i++) arr[i] = byteString.charCodeAt(i);
    const blob = new Blob([arr], { type: "image/jpeg" });
    const file = new File([blob], `scan_${Date.now()}.jpg`, { type: "image/jpeg" });
    onCapture(file);
    onClose();
  }

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="relative w-full max-w-lg bg-background rounded-2xl overflow-hidden shadow-2xl border border-border/50">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border/50 bg-card/50">
          <div className="flex items-center gap-2">
            <Video className="w-4 h-4 text-primary" />
            <span className="text-sm font-semibold">Camera Scanner</span>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent/40 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Viewfinder */}
        <div className="relative bg-black aspect-[4/3] flex items-center justify-center">
          {error ? (
            <div className="text-center p-6 space-y-3">
              <AlertCircle className="w-10 h-10 text-destructive mx-auto" />
              <p className="text-sm text-muted-foreground">{error}</p>
              <p className="text-xs text-muted-foreground/70">Allow camera access in your browser settings</p>
            </div>
          ) : captured ? (
            <img src={captured} alt="Captured" className="w-full h-full object-cover" />
          ) : (
            <>
              <video
                ref={videoRef}
                className="w-full h-full object-cover"
                muted
                playsInline
                autoPlay
              />
              {!ready && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                  <Loader2 className="w-8 h-8 animate-spin text-white" />
                </div>
              )}
              {/* Edge detection overlay */}
              {ready && (
                <div className="absolute inset-6 pointer-events-none">
                  <div className="absolute top-0 left-0 w-8 h-8 border-t-2 border-l-2 border-primary rounded-tl-sm" />
                  <div className="absolute top-0 right-0 w-8 h-8 border-t-2 border-r-2 border-primary rounded-tr-sm" />
                  <div className="absolute bottom-0 left-0 w-8 h-8 border-b-2 border-l-2 border-primary rounded-bl-sm" />
                  <div className="absolute bottom-0 right-0 w-8 h-8 border-b-2 border-r-2 border-primary rounded-br-sm" />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="text-white/50 text-xs bg-black/30 px-2 py-1 rounded-full backdrop-blur-sm">
                      Align paper within frame
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
          <canvas ref={canvasRef} className="hidden" />
        </div>

        {/* Controls */}
        <div className="p-4 bg-card/50 flex items-center justify-between gap-3">
          {captured ? (
            <>
              <Button variant="outline" size="sm" className="gap-2" onClick={retake}>
                <RotateCcw className="w-3.5 h-3.5" /> Retake
              </Button>
              <Button size="sm" className="gap-2 flex-1" onClick={useCapture}>
                <CheckCircle2 className="w-3.5 h-3.5" /> Use This Photo
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="outline"
                size="sm"
                className="gap-2"
                onClick={flipCamera}
                disabled={!ready}
                aria-label="Flip camera"
              >
                <FlipHorizontal className="w-3.5 h-3.5" />
                Flip
              </Button>
              <Button
                size="lg"
                className="flex-1 gap-2"
                onClick={capture}
                disabled={!ready}
              >
                <Camera className="w-4 h-4" /> Capture
              </Button>
            </>
          )}
        </div>
      </div>
    </motion.div>
  );
}

// ─── Sub-components ────────────────────────────────────────────────────────
function FileThumbnail({ entry }: { entry: FileEntry }) {
  if (entry.preview) {
    return (
      <div className="w-12 h-12 rounded-lg overflow-hidden border border-border/40 shrink-0 bg-muted">
        <img src={entry.preview} alt={entry.file.name} className="w-full h-full object-cover" />
      </div>
    );
  }
  if (entry.file.type === "application/pdf") {
    return (
      <div className="w-12 h-12 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0">
        <FileText className="w-6 h-6 text-blue-500" />
      </div>
    );
  }
  return (
    <div className="w-12 h-12 rounded-lg bg-violet-500/10 border border-violet-500/20 flex items-center justify-center shrink-0">
      <ImageIcon className="w-6 h-6 text-violet-500" />
    </div>
  );
}

function StatusIcon({ status }: { status: EntryStatus }) {
  if (status === "done") return <CheckCircle2 className="w-4.5 h-4.5 text-emerald-500" />;
  if (status === "error") return <AlertCircle className="w-4.5 h-4.5 text-destructive" />;
  if (status === "uploading" || status === "compressing")
    return <Loader2 className="w-4.5 h-4.5 animate-spin text-primary" />;
  return null;
}

// ─── Desktop Drop Zone ─────────────────────────────────────────────────────
function DesktopDropZone({ onDrop, disabled }: { onDrop: (files: File[]) => void; disabled: boolean }) {
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop, disabled, multiple: true,
    maxSize: MAX_SIZE_BYTES, maxFiles: MAX_FILES,
    accept: {
      "application/pdf": [".pdf"],
      "image/*": [".png", ".jpg", ".jpeg", ".tiff", ".bmp", ".webp"],
      "text/plain": [".txt"],
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
    },
  });

  return (
    <div
      {...getRootProps()}
      className={cn(
        "relative border-2 border-dashed rounded-xl p-10 text-center cursor-pointer transition-all duration-200 overflow-hidden",
        isDragActive
          ? "border-primary bg-primary/5"
          : "border-border/60 hover:border-primary/40 hover:bg-card/40",
        disabled && "opacity-50 pointer-events-none"
      )}
    >
      <input {...getInputProps()} />

      {/* Animated background gradient on drag */}
      <AnimatePresence>
        {isDragActive && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-primary/5 pointer-events-none"
          />
        )}
      </AnimatePresence>

      <div className="relative flex flex-col items-center gap-4">
        <motion.div
          animate={isDragActive ? { scale: 1.1, y: -4 } : { scale: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 300, damping: 20 }}
          className={cn(
            "p-4 rounded-2xl transition-colors ring-1",
            isDragActive
              ? "bg-primary/15 ring-primary/30 shadow-lg shadow-primary/10"
              : "bg-muted/50 ring-border/30"
          )}
        >
          <UploadCloud className={cn("w-8 h-8 transition-colors", isDragActive ? "text-primary" : "text-muted-foreground")} />
        </motion.div>

        <div>
          {isDragActive ? (
            <p className="text-base font-semibold text-primary">Release to add files</p>
          ) : (
            <>
              <p className="text-sm font-semibold text-foreground">
                Drop files here or{" "}
                <span className="text-primary underline underline-offset-2">browse</span>
              </p>
              <p className="text-xs text-muted-foreground mt-1.5">
                PDF · PNG · JPG · TIFF · TXT · DOCX &nbsp;·&nbsp; max {MAX_SIZE_MB} MB each
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Mobile Upload Panel ───────────────────────────────────────────────────
function MobileUploadPanel({ onFiles, onCameraOpen }: {
  onFiles: (files: File[]) => void;
  onCameraOpen: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) onFiles(Array.from(e.target.files));
    e.target.value = "";
  };

  const options = [
    {
      label: "Choose from Files",
      sub: "PDF documents, images",
      icon: <FolderOpen className="w-5 h-5 text-blue-400" />,
      bg: "bg-blue-500/10",
      border: "border-blue-500/20",
      onClick: () => fileRef.current?.click(),
    },
    {
      label: "Photo Library",
      sub: "Pick photos of question papers",
      icon: <Images className="w-5 h-5 text-violet-400" />,
      bg: "bg-violet-500/10",
      border: "border-violet-500/20",
      onClick: () => galleryRef.current?.click(),
    },
    {
      label: "Scan with Camera",
      sub: "Live camera with edge detection",
      icon: <Camera className="w-5 h-5 text-emerald-400" />,
      bg: "bg-emerald-500/10",
      border: "border-emerald-500/20",
      onClick: onCameraOpen,
    },
  ];

  return (
    <div className="space-y-2.5">
      {options.map((opt, i) => (
        <motion.button
          key={opt.label}
          initial={{ opacity: 0, x: -12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: i * 0.06 }}
          onClick={opt.onClick}
          className={cn(
            "w-full flex items-center gap-3.5 px-4 py-3.5 rounded-xl border-2 text-left",
            "bg-card hover:bg-card/80 active:scale-[0.98] transition-all duration-150",
            "border-border/60 hover:border-primary/30 hover:shadow-sm"
          )}
        >
          <div className={cn("p-2.5 rounded-lg shrink-0", opt.bg, "ring-1", opt.border)}>
            {opt.icon}
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">{opt.label}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{opt.sub}</p>
          </div>
        </motion.button>
      ))}

      <input ref={fileRef} type="file" accept=".pdf,image/*,.txt,.docx" multiple className="hidden" onChange={handleInput} />
      <input ref={galleryRef} type="file" accept="image/*" multiple className="hidden" onChange={handleInput} />
    </div>
  );
}

// ─── Camera button for desktop ─────────────────────────────────────────────
function DesktopCameraButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-accent/40 border border-border/50 hover:border-border transition-all"
    >
      <Camera className="w-4 h-4" />
      <span>Scan with Camera</span>
    </button>
  );
}

// ─── File Row ──────────────────────────────────────────────────────────────
function FileRow({ entry, onRemove, uploading }: {
  entry: FileEntry;
  onRemove: (id: string) => void;
  uploading: boolean;
}) {
  const sizeKB = entry.file.size / 1024;
  const sizeLabel = sizeKB >= 1024 ? `${(sizeKB / 1024).toFixed(1)} MB` : `${sizeKB.toFixed(0)} KB`;
  const compressed = entry.compressed && entry.compressed !== entry.file;
  const compressedKB = compressed ? entry.compressed!.size / 1024 : null;
  const compressedLabel = compressedKB !== null
    ? compressedKB >= 1024 ? `${(compressedKB / 1024).toFixed(1)} MB` : `${compressedKB.toFixed(0)} KB`
    : null;

  const statusColors = {
    pending: "border-border/40 bg-card",
    compressing: "border-amber-500/20 bg-amber-500/5",
    uploading: "border-primary/20 bg-primary/5",
    done: "border-emerald-500/25 bg-emerald-500/5",
    error: "border-destructive/25 bg-destructive/5",
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -8, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: -20, scale: 0.95 }}
      transition={{ duration: 0.2 }}
      className={cn(
        "flex items-center gap-3 p-3 rounded-xl border transition-colors group",
        statusColors[entry.status]
      )}
    >
      <FileThumbnail entry={entry} />

      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate text-foreground">{entry.file.name}</p>
        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
          <span className="text-xs text-muted-foreground">
            {compressed && compressedLabel ? (
              <>
                <span className="line-through opacity-40">{sizeLabel}</span>
                {" → "}
                <span className="text-emerald-500">{compressedLabel}</span>
              </>
            ) : sizeLabel}
          </span>
          {entry.status === "compressing" && (
            <span className="text-xs text-amber-500 font-medium">Compressing…</span>
          )}
          {entry.status === "uploading" && (
            <span className="text-xs text-primary font-medium">Uploading {entry.progress}%</span>
          )}
          {entry.status === "done" && (
            <span className="text-xs text-emerald-500 font-medium">Uploaded</span>
          )}
          {entry.error && (
            <span className="text-xs text-destructive truncate">{entry.error}</span>
          )}
        </div>

        {/* Per-file progress bar */}
        {(entry.status === "uploading" || entry.status === "compressing") && (
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            className="mt-1.5"
          >
            <Progress
              value={entry.status === "compressing" ? 15 : entry.progress}
              className="h-1 bg-muted/60"
            />
          </motion.div>
        )}
      </div>

      <div className="shrink-0 flex items-center gap-1.5">
        <StatusIcon status={entry.status} />
        {!uploading && entry.status !== "done" && (
          <button
            onClick={() => onRemove(entry.id)}
            aria-label={`Remove ${entry.file.name}`}
            className="w-7 h-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-all"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </motion.div>
  );
}

// ─── Main Component ────────────────────────────────────────────────────────
export function FileUploader({ onUploadComplete }: FileUploaderProps) {
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [uploading, setUploading] = useState(false);
  const [overallProgress, setOverallProgress] = useState(0);
  const [cameraOpen, setCameraOpen] = useState(false);
  const seenKeys = useRef<Set<string>>(new Set());

  const isMobile = useIsMobile();
  const uploadDocument = useUploadDocument();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { addNotification } = useNotifications();

  useEffect(() => {
    return () => {
      entries.forEach((e) => { if (e.preview) URL.revokeObjectURL(e.preview); });
    };
  }, []);

  const addFiles = useCallback(
    (rawFiles: File[]) => {
      const remaining = MAX_FILES - entries.length;
      if (remaining <= 0) {
        toast({ title: `Max ${MAX_FILES} files reached`, variant: "destructive" });
        return;
      }
      const toAdd: FileEntry[] = [];
      let skippedType = 0, skippedDupe = 0, skippedSize = 0;
      for (const file of rawFiles) {
        if (toAdd.length >= remaining) break;
        if (!ACCEPTED_MIME.has(file.type) && !file.name.endsWith(".docx")) { skippedType++; continue; }
        if (file.size > MAX_SIZE_BYTES) { skippedSize++; continue; }
        const key = entryKey(file);
        if (seenKeys.current.has(key)) { skippedDupe++; continue; }
        seenKeys.current.add(key);
        const preview = file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined;
        toAdd.push({ id: `${Date.now()}-${Math.random()}`, file, status: "pending", preview, progress: 0 });
      }
      if (toAdd.length > 0) setEntries((prev) => [...prev, ...toAdd]);
      if (skippedType > 0) toast({ title: `${skippedType} file(s) skipped`, description: "Unsupported type.", variant: "destructive" });
      if (skippedSize > 0) toast({ title: `${skippedSize} file(s) too large`, description: `Max ${MAX_SIZE_MB} MB.`, variant: "destructive" });
      if (skippedDupe > 0) toast({ title: `${skippedDupe} duplicate(s) skipped` });
    },
    [entries.length, toast]
  );

  const removeEntry = (id: string) => {
    if (uploading) return;
    setEntries((prev) => {
      const entry = prev.find((e) => e.id === id);
      if (entry) { seenKeys.current.delete(entryKey(entry.file)); if (entry.preview) URL.revokeObjectURL(entry.preview); }
      return prev.filter((e) => e.id !== id);
    });
  };

  const clearAll = () => {
    if (uploading) return;
    entries.forEach((e) => { if (e.preview) URL.revokeObjectURL(e.preview); });
    seenKeys.current.clear();
    setEntries([]);
  };

  const handleUpload = async () => {
    const pending = entries.filter((e) => e.status === "pending");
    if (pending.length === 0) return;
    setUploading(true);
    setOverallProgress(0);
    let done = 0;

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (entry.status !== "pending") { done++; setOverallProgress(Math.round((done / entries.length) * 100)); continue; }

      // Compress
      if (entry.file.type.startsWith("image/") && entry.file.size > 200 * 1024) {
        setEntries((prev) => prev.map((e) => e.id === entry.id ? { ...e, status: "compressing" } : e));
      }
      let fileToUpload = entry.file;
      try {
        if (entry.file.type.startsWith("image/")) fileToUpload = await compressImage(entry.file);
      } catch { /* use original */ }

      setEntries((prev) => prev.map((e) => e.id === entry.id ? { ...e, status: "uploading", compressed: fileToUpload, progress: 0 } : e));

      // Animate per-file progress (simulated increments)
      const progressInterval = setInterval(() => {
        setEntries((prev) => prev.map((e) => e.id === entry.id && e.status === "uploading"
          ? { ...e, progress: Math.min(e.progress + Math.random() * 18, 90) }
          : e
        ));
      }, 200);

      try {
        await uploadDocument.mutateAsync({ data: { file: fileToUpload, name: entry.file.name } });
        clearInterval(progressInterval);
        setEntries((prev) => prev.map((e) => e.id === entry.id ? { ...e, status: "done", progress: 100 } : e));
      } catch (err: any) {
        clearInterval(progressInterval);
        setEntries((prev) => prev.map((e) => e.id === entry.id ? { ...e, status: "error", error: err?.message ?? "Upload failed", progress: 0 } : e));
      }

      done++;
      setOverallProgress(Math.round((done / entries.length) * 100));
    }

    setUploading(false);
    queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey() });

    let finalDone = 0, finalError = 0;
    setEntries((prev) => {
      finalDone = prev.filter((e) => e.status === "done").length;
      finalError = prev.filter((e) => e.status === "error").length;
      return prev;
    });

    setTimeout(() => {
      if (finalDone > 0) {
        toast({ title: "Upload complete", description: `${finalDone} file${finalDone !== 1 ? "s" : ""} uploaded.` });
        addNotification({
          type: "success",
          title: `${finalDone} file${finalDone !== 1 ? "s" : ""} uploaded`,
          message: "Your paper(s) are saved and ready to analyse. Go to Analysis to extract questions.",
          href: "/documents",
        });
        if (onUploadComplete) onUploadComplete();
      }
      if (finalError > 0) {
        toast({ title: "Some uploads failed", description: `${finalError} file(s) could not be uploaded.`, variant: "destructive" });
        addNotification({
          type: "error",
          title: `${finalError} upload${finalError !== 1 ? "s" : ""} failed`,
          message: "Check that each file is under 10 MB and is a supported format (PDF, image, TXT, DOCX).",
        });
      }
    }, 0);
  };

  const pendingCount = entries.filter((e) => e.status === "pending").length;
  const canUpload = pendingCount > 0 && !uploading;
  const remaining = MAX_FILES - entries.length;
  const atMax = remaining <= 0;

  return (
    <>
      {/* Camera scanner modal */}
      <AnimatePresence>
        {cameraOpen && (
          <CameraScanner
            onCapture={(file) => addFiles([file])}
            onClose={() => setCameraOpen(false)}
          />
        )}
      </AnimatePresence>

      <div className="space-y-4">
        {/* Upload area */}
        {!atMax && !uploading && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
            {isMobile ? (
              <MobileUploadPanel onFiles={addFiles} onCameraOpen={() => setCameraOpen(true)} />
            ) : (
              <div className="space-y-3">
                <DesktopDropZone onDrop={addFiles} disabled={uploading || atMax} />
                <div className="flex justify-center">
                  <DesktopCameraButton onClick={() => setCameraOpen(true)} />
                </div>
              </div>
            )}
          </motion.div>
        )}

        {/* Overall progress */}
        <AnimatePresence>
          {uploading && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="space-y-2"
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Uploading {entries.filter((e) => e.status === "done").length} of {entries.length} files…</span>
                <span className="font-semibold text-primary tabular-nums">{overallProgress}%</span>
              </div>
              <Progress value={overallProgress} className="h-1.5" />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Slot counter */}
        {entries.length > 0 && !uploading && (
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{entries.length} / {MAX_FILES} files added</span>
            {!atMax && <Badge variant="outline" className="text-xs">{remaining} slot{remaining !== 1 ? "s" : ""} left</Badge>}
          </div>
        )}

        {/* File list */}
        <AnimatePresence mode="popLayout">
          {entries.map((entry) => (
            <FileRow key={entry.id} entry={entry} onRemove={removeEntry} uploading={uploading} />
          ))}
        </AnimatePresence>

        {/* Action bar */}
        <AnimatePresence>
          {entries.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              className="flex items-center justify-between gap-3 pt-1 border-t border-border/40"
            >
              {!uploading ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={clearAll}
                  className="text-muted-foreground gap-2 hover:text-destructive hover:bg-destructive/10 text-xs"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear all
                </Button>
              ) : <div />}

              <Button
                onClick={handleUpload}
                disabled={!canUpload}
                className="min-w-[160px] gap-2"
                size={isMobile ? "lg" : "default"}
              >
                {uploading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Uploading…
                  </>
                ) : (
                  <>
                    <UploadCloud className="w-4 h-4" />
                    Upload {pendingCount > 0 ? `${pendingCount} ` : ""}Paper{pendingCount !== 1 ? "s" : ""}
                  </>
                )}
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
