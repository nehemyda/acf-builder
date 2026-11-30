"use client";

import { BuildProgress } from "@/components/build-progress";
import { PROGRESS_STATES, type BuildProgressInfo } from "@/lib/build-progress-types";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle, Camera, Check, ChevronRight, PanelRightClose, PanelRightOpen, CheckCircle2, ChevronLeft, Circle, Copy, Eraser, FileText, Flag, Hammer, Highlighter, Link2, Loader2, Monitor, MessageSquarePlus, Paperclip, Pencil, PenLine, RefreshCw, Send, Smile, Trash2, Undo, X,
  EllipsisVertical, History, Smartphone, Sparkles, Tablet, Undo2, UserRound, Wand2,
} from "lucide-react";
import { DEVICE_LABELS, deviceForViewport, isAdmin, isStaff, STATUS_LABELS, type Device, type ProjectStatus, type Role } from "@acfb/shared";
import type { AiUsage, CommentAttachment, CommentDrawing, DesignIssue } from "@acfb/db/schema";
import { Badge, Button, StatusBadge, Textarea } from "@/components/ui";
import { cn, timeAgo } from "@/lib/utils";
import type { CommentOp } from "@/lib/comment-ops";
import type { AppliedChange } from "@/lib/preview-data";
import { guestAddComment, guestApproveDesign, guestApprovePage, guestChangeComment, guestRequestChanges, startGuestReview } from "../../r/actions";
import { addComment, approveAndBuild, approveDesign, approvePage, changeComment, grantExtraRound, requestDesignChanges, resolveComment, staffDesignAction } from "../actions";
import { createReviewLink, revokeReviewLink } from "../link-actions";

export interface PreviewComment {
  id: string;
  pageSlug: string;
  sectionId: string | null;
  anchor: { xPct: number; yPct: number; viewport: number } | null;
  body: string;
  author: string;
  createdAt: string;
  resolved: boolean;
  markedDoneBy?: string | null;
  priority: "none" | "low" | "medium" | "high";
  edited: boolean;
  attachments: CommentAttachment[];
  drawing: CommentDrawing | null;
  /** The pinned spot, captured by the worker a few seconds after the comment (null until then). */
  screenshot: { assetId: string; width: number; height: number; pin: { x: number; y: number } | null } | null;
  /** The viewer may edit / move / delete it (their own, or Admin; current round only). */
  canChange: boolean;
  /** Set when the last AI revision couldn't apply this comment (it stayed open): the reason. */
  aiOutcome: { done: boolean; change: string } | null;
}

interface Props {
  project: { id: string; name: string; status: ProjectStatus; revisionRound: number; revisionLimit: number; isCurrent: boolean };
  viewer: { role: Role; name: string };
  design: {
    id: string;
    version: number;
    source: string;
    status: string;
    pages: { slug: string; title: string }[];
    issues: DesignIssue[];
    selfReview: { loops: number; fixed: string[]; remaining: string[] } | null;
    aiUsage: AiUsage | null;
    hasScreenshots: boolean;
  } | null;
  versions: { id: string; version: number; status: string; source: string; createdAt: string; error: string | null }[];
  comments: PreviewComment[];
  /** Comments the AI applied to make this version, with its one-line summary for each. */
  appliedChanges?: AppliedChange[];
  approvedPages: string[];
  /** Guest on a public review link (/r/<token>): acts as the client, no login. */
  /** name is null until the guest says who they are (asked on their first comment or approval). */
  guest?: { token: string; renderKey: string; name: string | null };
  /** Staff only: is the client's approval needed before WordPress is built? */
  approvalRequired?: boolean;
  /** Staff only: the project's active public review link (null = none). */
  reviewLink?: ReviewLinkInfo | null;
  /** After approval: build / QA / launch progress (null before approval). */
  progress?: BuildProgressInfo | null;
}

export interface ReviewLinkInfo {
  id: string;
  url: string;
  expiresAt: string;
  lastUsedAt: string | null;
}

type ActionResult = Promise<{ ok: boolean; error?: string }>;

/** Client-side decisions go through the review link for guests, through the session otherwise. */
interface ReviewApi {
  addComment: (i: Parameters<typeof addComment>[0]) => ActionResult;
  approvePage: (projectId: string, designId: string, slug: string) => ActionResult;
  approveDesign: (projectId: string, designId: string) => ActionResult;
  requestDesignChanges: (projectId: string, designId: string) => ActionResult;
  /** Edit, move the pin, delete or undo-delete (own comments; Admins: any). */
  changeComment: (projectId: string, commentId: string, op: CommentOp) => ActionResult;
}

function reviewApi(guest: Props["guest"]): ReviewApi {
  if (!guest) return { addComment, approvePage, approveDesign, requestDesignChanges: (p, d) => requestDesignChanges(p, d), changeComment };
  return {
    changeComment: (_p, id, op) => guestChangeComment(guest.token, id, op),
    addComment: ({ projectId: _p, ...rest }) => guestAddComment(guest.token, rest),
    approvePage: (_p, d, slug) => guestApprovePage(guest.token, d, slug),
    approveDesign: (_p, d) => guestApproveDesign(guest.token, d),
    requestDesignChanges: (_p, d) => guestRequestChanges(guest.token, d),
  };
}

const DEVICES = [
  { key: "desktop", label: "Desktop", width: 1440, Icon: Monitor },
  { key: "tablet", label: "Tablet", width: 768, Icon: Tablet },
  { key: "mobile", label: "Mobile", width: 375, Icon: Smartphone },
] as const;

const DEVICE_ICON: Record<Device, typeof Monitor> = { desktop: Monitor, tablet: Tablet, mobile: Smartphone };

type Priority = PreviewComment["priority"];
const PRIORITY_META: Record<Priority, { label: string; color: string }> = {
  none: { label: "No priority", color: "#2b4eff" },
  low: { label: "Low", color: "#30a46c" },
  medium: { label: "Medium", color: "#f59e0b" },
  high: { label: "High", color: "#e5484d" },
};
const PRIORITY_ORDER: Priority[] = ["none", "low", "medium", "high"];
const EMOJIS = ["👍", "👎", "❤️", "🎉", "😀", "🤔", "😕", "👀", "🔥", "✅", "❌", "⚠️", "💡", "✏️", "📷", "🎨", "📱", "🖥️", "⬆️", "⬇️", "⬅️", "➡️", "➕", "➖"];

/** markup.io-style priority chip: shows the priority and lets the author change it. */
function PriorityChip({ value, onChange, disabled }: { value: Priority; onChange?: (p: Priority) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const meta = PRIORITY_META[value];
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        disabled={disabled || !onChange}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        title={onChange ? "Set priority" : meta.label}
        className={cn(
          "inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-muted",
          onChange && !disabled && "cursor-pointer hover:text-foreground",
        )}
      >
        <span className="size-2 rounded-full" style={{ background: value === "none" ? "transparent" : meta.color, border: value === "none" ? "1px solid currentColor" : 0 }} />
        {meta.label}
      </button>
      {open && onChange && (
        <span className="absolute right-0 top-full z-30 mt-1 w-36 rounded-lg border border-border bg-surface p-1 shadow-lg" onClick={(e) => e.stopPropagation()}>
          {PRIORITY_ORDER.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                onChange(p);
                setOpen(false);
              }}
              className={cn("flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-background", p === value && "font-semibold")}
            >
              <Flag size={12} style={{ color: p === "none" ? undefined : PRIORITY_META[p].color }} /> {PRIORITY_META[p].label}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

function EmojiButton({ onPick }: { onPick: (e: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex">
      <button type="button" title="Add emoji" onClick={() => setOpen((v) => !v)} className="cursor-pointer rounded-md p-1.5 text-muted hover:bg-background hover:text-foreground">
        <Smile size={18} />
      </button>
      {open && (
        <span className="absolute bottom-full right-0 z-30 mb-1 grid w-56 grid-cols-8 gap-0.5 rounded-lg border border-border bg-surface p-1.5 shadow-lg">
          {EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => {
                onPick(em);
                setOpen(false);
              }}
              className="cursor-pointer rounded p-1 text-base hover:bg-background"
            >
              {em}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

/**
 * Places the comment box next to the pin: to its right (left near the edge), kept inside the frame.
 * `at` is the pin's position inside the design frame (CSS px of the unscaled design).
 */
function composerPosition(wrap: HTMLElement, at: { x: number; y: number }, scale: number): React.CSSProperties {
  const W = Math.min(400, wrap.offsetWidth - 16);
  const L = wrap.offsetLeft;
  const R = L + wrap.offsetWidth;
  const x = L + at.x * scale;
  const y = wrap.offsetTop + at.y * scale;
  const maxTop = wrap.offsetTop + wrap.offsetHeight - 150;
  // Beside the pin when there's room (right first, then left)…
  if (x + 22 + W <= R - 8) return { left: x + 22, top: Math.min(Math.max(wrap.offsetTop + 8, y - 22), maxTop) };
  if (x - 22 - W >= L + 8) return { left: x - 22 - W, top: Math.min(Math.max(wrap.offsetTop + 8, y - 22), maxTop) };
  // …otherwise just below it (above it near the bottom), centred on the pin.
  const left = Math.min(Math.max(L + 8, x - W / 2), R - W - 8);
  const below = y + 22;
  return { left, top: below <= maxTop ? below : Math.max(wrap.offsetTop + 8, y - 22 - 110) };
}

type SpotShot =
  | null
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; dataUrl: string; width: number; height: number; pin: { x: number; y: number } };

type Stroke = CommentDrawing["strokes"][number];
type Tool = Stroke["tool"];
const TOOL_COLOR: Record<Tool, string> = { pen: "#e5484d", highlighter: "#facc15" };
const MAX_FILES = 5;

/** The comment box that opens right next to a new pin (markup.io style): text, emoji, ✏️ draw, 📎 files, priority. */
function PinComposer({
  n,
  device,
  busy,
  style,
  upload,
  assetUrl,
  strokes,
  drawing,
  tool,
  onDraw,
  onTool,
  onUndoStroke,
  onClearStrokes,
  onSave,
  onCancel,
  shot,
  onEnlarge,
}: {
  n: number;
  device: Device;
  busy: boolean;
  style: React.CSSProperties;
  upload: (f: File) => Promise<CommentAttachment>;
  assetUrl: (id: string) => string;
  strokes: Stroke[];
  drawing: boolean;
  tool: Tool;
  onDraw: (on: boolean) => void;
  onTool: (t: Tool) => void;
  onUndoStroke: () => void;
  onClearStrokes: () => void;
  onSave: (body: string, priority: Priority, files: CommentAttachment[]) => void;
  onCancel: () => void;
  /** Instant screenshot of the spot (taken in the browser when the pin is placed). */
  shot: SpotShot;
  onEnlarge: (url: string) => void;
}) {
  const [body, setBody] = useState("");
  const [priority, setPriority] = useState<Priority>("none");
  const [files, setFiles] = useState<CommentAttachment[]>([]);
  const [uploading, setUploading] = useState(0);
  const [fileError, setFileError] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  // A drawing alone is a valid comment only with some words: ask for at least a short note.
  const save = () => body.trim() && !busy && !uploading && onSave(body.trim(), priority, files);
  const addFiles = async (list: FileList | null) => {
    if (!list) return;
    setFileError(null);
    const picked = [...list].slice(0, MAX_FILES - files.length);
    if (list.length > picked.length) setFileError(`Up to ${MAX_FILES} files per comment.`);
    for (const f of picked) {
      setUploading((u) => u + 1);
      try {
        const a = await upload(f);
        setFiles((fs) => [...fs, a]);
      } catch (e) {
        setFileError((e as Error).message);
      } finally {
        setUploading((u) => u - 1);
      }
    }
  };
  return (
    <div
      style={style}
      className="absolute z-20 w-[min(400px,calc(100%-16px))] rounded-xl border border-border bg-surface p-2 shadow-xl"
      onClick={(e) => e.stopPropagation()}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void addFiles(e.dataTransfer.files);
      }}
    >
      {shot && shot.status !== "failed" && (
        <div className="mb-1.5 overflow-hidden rounded-lg border border-border bg-background">
          {shot.status === "ready" ? (
            <button type="button" title="Screenshot of this spot — saved with your comment (click to enlarge)" onClick={() => onEnlarge(shot.dataUrl)} className="relative block w-full cursor-zoom-in">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={shot.dataUrl}
                alt="Screenshot of this spot"
                className="h-24 w-full object-cover"
                style={{ objectPosition: `${(shot.pin.x / shot.width) * 100}% ${(shot.pin.y / shot.height) * 100}%` }}
              />
              <span className="absolute bottom-1 left-1 flex items-center gap-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white">
                <Camera size={10} /> Saved with your comment
              </span>
            </button>
          ) : (
            <span className="flex h-24 items-center justify-center gap-1.5 text-[11px] text-muted">
              <Loader2 size={12} className="animate-spin" /> Taking screenshot…
            </span>
          )}
        </div>
      )}
      <div className="flex items-start gap-0.5">
        <textarea
          ref={ref}
          rows={Math.min(5, Math.max(1, body.split("\n").length))}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              save();
            } else if (e.key === "Escape") onCancel();
          }}
          onPaste={(e) => {
            if (e.clipboardData.files.length) {
              e.preventDefault();
              void addFiles(e.clipboardData.files);
            }
          }}
          placeholder="Add comment here"
          aria-label={`Comment ${n}`}
          className="min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none placeholder:text-muted"
        />
        <EmojiButton onPick={(em) => setBody((b) => `${b}${b && !b.endsWith(" ") ? " " : ""}${em}`)} />
        <button
          type="button"
          title={drawing ? "Stop drawing" : "Draw on the design"}
          aria-pressed={drawing}
          onClick={() => onDraw(!drawing)}
          className={cn("cursor-pointer rounded-md p-1.5", drawing ? "bg-primary-soft text-primary" : "text-muted hover:bg-background hover:text-foreground")}
        >
          <PenLine size={18} />
        </button>
        <button
          type="button"
          title="Attach images or PDFs (or paste / drop them here)"
          disabled={files.length >= MAX_FILES}
          onClick={() => fileInput.current?.click()}
          className="cursor-pointer rounded-md p-1.5 text-muted hover:bg-background hover:text-foreground disabled:opacity-40"
        >
          <Paperclip size={18} />
        </button>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
          className="hidden"
          onChange={(e) => {
            void addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <PriorityChip value={priority} onChange={setPriority} />
      </div>

      {drawing && (
        <div className="mt-1 flex items-center gap-1 rounded-lg bg-background px-1.5 py-1 text-xs">
          <span className="mr-1 text-muted">Draw on the design:</span>
          {(["pen", "highlighter"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => onTool(t)}
              className={cn("flex cursor-pointer items-center gap-1 rounded-md px-2 py-1", tool === t ? "bg-surface font-medium shadow-sm" : "text-muted hover:text-foreground")}
            >
              {t === "pen" ? <PenLine size={13} style={{ color: TOOL_COLOR.pen }} /> : <Highlighter size={13} style={{ color: "#ca8a04" }} />}
              {t === "pen" ? "Pen" : "Highlighter"}
            </button>
          ))}
          <span className="ml-auto flex gap-0.5">
            <button type="button" title="Undo last stroke" disabled={!strokes.length} onClick={onUndoStroke} className="cursor-pointer rounded-md p-1 text-muted hover:text-foreground disabled:opacity-40">
              <Undo size={14} />
            </button>
            <button type="button" title="Clear drawing" disabled={!strokes.length} onClick={onClearStrokes} className="cursor-pointer rounded-md p-1 text-muted hover:text-foreground disabled:opacity-40">
              <Eraser size={14} />
            </button>
          </span>
        </div>
      )}

      {(files.length > 0 || uploading > 0) && (
        <div className="mt-1.5 flex flex-wrap gap-1.5 px-1">
          {files.map((f) => (
            <AttachmentThumb key={f.assetId} a={f} url={assetUrl(f.assetId)} onRemove={() => setFiles((fs) => fs.filter((x) => x.assetId !== f.assetId))} />
          ))}
          {uploading > 0 && (
            <span className="grid h-12 w-12 place-items-center rounded-md border border-dashed border-border text-muted">
              <Loader2 size={16} className="animate-spin" />
            </span>
          )}
        </div>
      )}
      {fileError && <p className="px-2 pt-1 text-xs text-danger">{fileError}</p>}

      <div className="mt-1 flex items-center justify-between border-t border-border px-1 pt-1.5">
        <span className="flex items-center gap-2 text-[11px] text-muted">
          <DeviceTag device={device} active />
          {strokes.length > 0 ? `${strokes.length} mark${strokes.length === 1 ? "" : "s"} drawn` : "Enter to save · Esc to cancel"}
        </span>
        <span className="flex gap-1">
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button size="sm" disabled={busy || uploading > 0 || !body.trim()} onClick={save}>
            <Send size={14} /> Save
          </Button>
        </span>
      </div>
    </div>
  );
}

/** An attached file: image thumbnail (opens full size) or a PDF chip. */
function AttachmentThumb({ a, url, onRemove }: { a: CommentAttachment; url: string; onRemove?: () => void }) {
  const isImage = a.mime.startsWith("image/");
  return (
    <span className="group relative inline-flex">
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        title={a.name}
        onClick={(e) => e.stopPropagation()}
        className={cn("block overflow-hidden rounded-md border border-border bg-background", isImage ? "h-12 w-12" : "flex h-12 max-w-40 items-center gap-1.5 px-2 text-xs")}
      >
        {isImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={a.name} className="h-full w-full object-cover" />
        ) : (
          <>
            <FileText size={16} className="shrink-0 text-danger" />
            <span className="truncate">{a.name}</span>
          </>
        )}
      </a>
      {onRemove && (
        <button
          type="button"
          title="Remove"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="absolute -right-1.5 -top-1.5 grid h-4 w-4 cursor-pointer place-items-center rounded-full bg-foreground text-background"
        >
          <X size={10} />
        </button>
      )}
    </span>
  );
}

/** The view (desktop / tablet / mobile) a comment was made on: pins are placed on that layout. */
const commentDevice = (c: { anchor: PreviewComment["anchor"] }): Device => deviceForViewport(c.anchor?.viewport);

function DeviceTag({ device, active }: { device: Device; active?: boolean }) {
  const Icon = DEVICE_ICON[device];
  return (
    <span
      title={`Made on the ${DEVICE_LABELS[device].toLowerCase()} view`}
      className={cn("inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium", active ? "border-primary/30 bg-primary-soft text-primary" : "border-border bg-background text-muted")}
    >
      <Icon size={11} /> {DEVICE_LABELS[device]}
    </span>
  );
}

const SOURCE_LABEL: Record<string, string> = {
  ai_generate: "AI design",
  ai_revision: "AI revision",
  starter: "Starter design",
  manual_edit: "WordPress edits",
  agent_edit: "Agent edit",
};

export function PreviewShell({ project, viewer, design, versions, comments, appliedChanges = [], approvedPages, guest, approvalRequired = true, reviewLink, progress = null }: Props) {
  const router = useRouter();
  const staff = !guest && isStaff(viewer.role);
  const api = useMemo(() => reviewApi(guest), [guest]);
  // Guests can look right away; we ask their name once, the first time they comment or decide.
  const [guestName, setGuestName] = useState(guest?.name ?? null);
  const [identify, setIdentify] = useState<null | (() => void)>(null);
  const gate = useCallback(
    (fn: () => void) => {
      if (guest && !guestName) setIdentify(() => fn);
      else fn();
    },
    [guest, guestName],
  );
  const [slug, setSlug] = useState(design?.pages[0]?.slug ?? "home");
  const [device, setDevice] = useState<(typeof DEVICES)[number]["key"]>("desktop");
  // Like markup.io: clients and guests land in comment mode — clicking the design drops a pin.
  // "Browse" switches it off to click links inside the design. Staff start in browse mode.
  const [commentMode, setCommentMode] = useState(!staff && project.isCurrent && project.status === "design_client_review");
  const [pending, setPending] = useState<{ sectionId: string | null; xPct: number; yPct: number; viewport: number } | null>(null);
  // Where the new pin is on screen (inside the frame), so its comment box sits next to it.
  const [anchorPt, setAnchorPt] = useState<{ x: number; y: number } | null>(null);
  const frameWrap = useRef<HTMLDivElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  useEffect(() => {
    composingRef.current = Boolean(pending) || editingId !== null;
  });
  const [undo, setUndo] = useState<{ id: string; n: number } | null>(null);
  // Keep the review in step with the project: the team may send a new version or close comments
  // while this page is open. Refresh every 20 s and when the tab is back in front — but never while
  // someone is writing a comment.
  const composingRef = useRef(false);
  useEffect(() => {
    const refresh = () => {
      if (!composingRef.current && document.visibilityState === "visible") router.refresh();
    };
    const t = setInterval(refresh, 20_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);

  // Screenshots arrive a few seconds after a comment (or a moved pin): refresh until they're in.
  const [lightbox, setLightbox] = useState<{ url: string; alt: string } | null>(null);
  const waitingShots = comments.some((c) => c.anchor && !c.screenshot && Date.now() - new Date(c.createdAt).getTime() < 3 * 60_000);
  const [shotPolls, setShotPolls] = useState(0);
  useEffect(() => {
    if (!waitingShots || shotPolls > 40) return;
    const t = setTimeout(() => {
      setShotPolls((n) => n + 1);
      router.refresh();
    }, 3000);
    return () => clearTimeout(t);
  }, [waitingShots, shotPolls, router]);
  // An unsaved pin belongs to the layout and page it was placed on.
  useEffect(() => setPending(null), [device, slug]);
  // Drawing on the new comment (✏️): strokes in % of the pin's section.
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [drawOn, setDrawOn] = useState(false);
  const [tool, setTool] = useState<Tool>("pen");
  useEffect(() => {
    if (!pending) {
      setStrokes([]);
      setDrawOn(false);
    }
  }, [pending]);
  // Instant screenshot of the new pin's spot, captured inside the design frame (bridge.tsx).
  const [spotShot, setSpotShot] = useState<SpotShot>(null);
  const captures = useRef(new Map<string, (r: SpotShot) => void>());
  const capture = useCallback(
    (place: { sectionId: string | null; xPct: number; yPct: number }, n: number) =>
      new Promise<SpotShot>((resolve) => {
        const reqId = Math.random().toString(36).slice(2);
        const timer = setTimeout(() => {
          captures.current.delete(reqId);
          resolve({ status: "failed" });
        }, 8000);
        captures.current.set(reqId, (r) => {
          clearTimeout(timer);
          resolve(r);
        });
        iframeRef.current?.contentWindow?.postMessage({ type: "acfb:capture", reqId, ...place, n }, window.location.origin);
      }),
    [],
  );
  useEffect(() => {
    if (!pending) {
      setSpotShot(null);
      return;
    }
    let alive = true;
    setSpotShot({ status: "loading" });
    void capture(pending, comments.length + 1).then((r) => alive && setSpotShot(r));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);
  const assetUrl = useCallback((id: string) => `/api/assets/${id}${guest ? `?k=${encodeURIComponent(guest.renderKey)}` : ""}`, [guest]);
  const upload = useCallback(
    async (f: File): Promise<CommentAttachment> => {
      const fd = new FormData();
      fd.set("file", f);
      if (!guest) fd.set("projectId", project.id);
      // Guests upload under their link, where their name cookie applies.
      const res = await fetch(guest ? `/r/${guest.token}/files` : "/api/comment-files", { method: "POST", body: fd });
      const json = (await res.json().catch(() => ({}))) as Partial<CommentAttachment> & { error?: string };
      if (res.status === 409) {
        // Comments closed meanwhile (e.g. the team is making a new version): show the current stage.
        setPending(null);
        router.refresh();
      }
      if (!res.ok || !json.assetId) throw new Error(json.error ?? "Upload failed");
      return json as CommentAttachment;
    },
    [guest, project.id, router],
  );
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 6000);
    return () => clearTimeout(t);
  }, [undo]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [tab, setTab] = useState<"comments" | "review" | "notes" | "versions">("comments");
  // Wider sidebar on demand (comments with screenshots read better wide).
  const [wide, setWide] = useState(false);
  const [menu, setMenu] = useState(false); // ⋯ menu next to the tabs (Versions, sidebar width)
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menu]);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const frameBox = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(1200);

  const generating = project.status === "design_generating";
  const dev = DEVICES.find((d) => d.key === device)!;
  const scale = Math.min(1, (boxW - 32) / dev.width);
  const approved = new Set(approvedPages);
  const pageComments = comments.filter((c) => c.pageSlug === slug);
  // One numbered list for the whole design (all pages, all devices), so no comment is missed.
  const [listScope, setListScope] = useState<"all" | "page">("all");
  const listComments = listScope === "all" ? comments : pageComments;
  const pageTitle = (s2: string) => design?.pages.find((p) => p.slug === s2)?.title ?? s2;
  const openOn = (s2: string) => comments.filter((c) => c.pageSlug === s2 && !c.resolved).length;
  // Where to scroll once another page has loaded (set when a comment on another page is clicked).
  const focusAfterLoad = useRef<{ slug: string; sectionId: string | null; xPct?: number; yPct?: number } | null>(null);
  const openCount = comments.filter((c) => !c.resolved).length;
  const canComment =
    project.isCurrent &&
    (staff ? ["design_internal_review", "design_client_review", "design_revision"].includes(project.status) : project.status === "design_client_review");
  const clientCanDecide = project.isCurrent && project.status === "design_client_review" && (Boolean(guest) || viewer.role === "client" || isAdmin(viewer.role));

  // Keep generating pages fresh.
  useEffect(() => {
    if (!generating) return;
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [generating, router]);

  useEffect(() => {
    const el = frameBox.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBoxW(e!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const post = useCallback((msg: unknown) => iframeRef.current?.contentWindow?.postMessage(msg, window.location.origin), []);
  const pins = useMemo(
    () =>
      // Pins sit on the layout they were made on: show only this view's pins.
      pageComments
        .filter((c) => c.anchor && commentDevice(c) === device)
        .map((c) => ({
          id: c.id,
          n: comments.indexOf(c) + 1,
          sectionId: c.sectionId,
          xPct: c.anchor!.xPct,
          yPct: c.anchor!.yPct,
          resolved: c.resolved,
          active: c.id === activeId,
          priority: c.priority,
          canMove: c.canChange && canComment,
        })),
    [pageComments, comments, activeId, device, canComment],
  );
  const syncFrame = useCallback(() => {
    post({ type: "acfb:mode", comment: commentMode && canComment });
    // Drawings: the new comment's marks, and the selected comment's (on the layout it was made on).
    const active = pageComments.find((c) => c.id === activeId && c.drawing && commentDevice(c) === device);
    post({
      type: "acfb:drawings",
      drawings: [
        ...(active?.drawing ? [{ key: active.id, sectionId: active.drawing.sectionId, strokes: active.drawing.strokes }] : []),
        ...(pending && strokes.length ? [{ key: "new", sectionId: pending.sectionId, strokes }] : []),
      ],
    });
    post({ type: "acfb:draw", on: Boolean(pending) && drawOn, sectionId: pending?.sectionId ?? null, tool, color: TOOL_COLOR[tool] });
    post({ type: "acfb:pins", pins: pending ? [...pins, { id: "new", n: comments.length + 1, sectionId: pending.sectionId, xPct: pending.xPct, yPct: pending.yPct, resolved: false, active: true }] : pins });
  }, [post, commentMode, canComment, pins, pending, comments.length, pageComments, activeId, device, strokes, drawOn, tool]);

  useEffect(() => syncFrame(), [syncFrame]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== iframeRef.current?.contentWindow) return;
      const m = e.data as { type: string; slug?: string; id?: string; sectionId?: string | null; xPct?: number; yPct?: number; viewport?: number; clientX?: number; clientY?: number; x?: number; y?: number };
      if (m.type === "acfb:page" && m.slug) {
        setSlug(m.slug);
        syncFrame();
        const f = focusAfterLoad.current;
        if (f && f.slug === m.slug) {
          focusAfterLoad.current = null;
          if (f.sectionId) setTimeout(() => post({ type: "acfb:focus", sectionId: f.sectionId, xPct: f.xPct, yPct: f.yPct }), 400);
        }
      } else if (m.type === "acfb:place") {
        // A guest who hasn't said who they are yet is asked on their first pin.
        const place = { sectionId: m.sectionId ?? null, xPct: m.xPct!, yPct: m.yPct!, viewport: m.viewport! };
        const at = { x: m.clientX ?? 0, y: m.clientY ?? 0 };
        gate(() => {
          setPending(place);
          setAnchorPt(at);
        });
        setTab("comments");
      } else if (m.type === "acfb:captured") {
        const r = m as unknown as { reqId: string; dataUrl?: string; width?: number; height?: number; pin?: { x: number; y: number }; error?: string };
        const done = captures.current.get(r.reqId);
        captures.current.delete(r.reqId);
        done?.(r.dataUrl && r.width && r.height && r.pin ? { status: "ready", dataUrl: r.dataUrl, width: r.width, height: r.height, pin: r.pin } : { status: "failed" });
      } else if (m.type === "acfb:stroke" && Array.isArray((m as { points?: unknown }).points)) {
        const st = m as unknown as Stroke;
        setStrokes((list) => (list.length >= 40 ? list : [...list, { tool: st.tool, color: st.color, points: st.points }]));
      } else if (m.type === "acfb:anchor" && typeof m.x === "number" && typeof m.y === "number") {
        setAnchorPt({ x: m.x, y: m.y });
      } else if (m.type === "acfb:pin-move" && m.id) {
        const id = m.id;
        setActiveId(id);
        run(() => api.changeComment(project.id, id, { kind: "move", sectionId: m.sectionId ?? null, xPct: m.xPct ?? 0, yPct: m.yPct ?? 0 }));
      } else if (m.type === "acfb:pin-click" && m.id) {
        setActiveId(m.id);
        setTab("comments");
        document.getElementById(`comment-${m.id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncFrame, gate, api, project.id]);

  // Like markup.io: "C" starts commenting, Esc stops (not while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      // Esc closes an enlarged screenshot first (and only that).
      if (e.key === "Escape" && lightbox) {
        setLightbox(null);
        return;
      }
      if (e.key === "Escape" && commentMode) {
        setCommentMode(false);
        setPending(null);
      } else if ((e.key === "c" || e.key === "C") && !e.metaKey && !e.ctrlKey && !e.altKey && canComment && !commentMode) {
        e.preventDefault();
        gate(() => {
          setCommentMode(true);
          setPending(null);
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canComment, commentMode, gate, lightbox]);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const res = await fn();
      if (!res.ok) {
        setError(res.error ?? "Something went wrong");
        // The stage may have changed while this page was open (e.g. a new version is being made).
        if (/closed|shared with you|new version|stage/i.test(res.error ?? "")) {
          setPending(null);
          router.refresh();
        }
        return;
      }
      after?.();
      router.refresh();
    });

  const nextStepText = (() => {
    const s2 = project.status;
    if (!project.isCurrent) return "Viewing an older version";
    if (s2 === "design_generating") return "Generating a new version…";
    if (s2 === "design_client_review" && staff && openCount > 0 && project.revisionRound >= project.revisionLimit)
      return `Client review · no revision rounds left — grant one so the AI can apply ${openCount} comment${openCount === 1 ? "" : "s"}`;
    if (s2 === "design_client_review") return clientCanDecide ? `Approve the design or request changes (${openCount} open comment${openCount === 1 ? "" : "s"})` : "Waiting for the client to approve or request changes";
    if (s2 === "design_internal_review") return staff ? "Internal review · send to the client or regenerate" : "The team is preparing the next version";
    if (s2 === "design_revision") return staff ? `Client asked for changes · apply ${openCount} comment${openCount === 1 ? "" : "s"} with AI` : "Your comments are being worked on";
    if (s2 === "design_failed") return "Design generation failed";
    return STATUS_LABELS[s2];
  })();

  const backHref = staff ? `/admin/projects/${project.id}` : `/portal/projects/${project.id}`;
  const frameSrc = design ? `/render/${design.id}/${slug}?bridge=1${guest ? `&k=${encodeURIComponent(guest.renderKey)}` : ""}` : "about:blank";

  return (
    <div className="flex h-screen flex-col bg-background">
      {/* Top bar */}
      <header className="flex flex-wrap items-center gap-3 border-b border-border bg-surface px-4 py-2">
        {guest ? (
          <button
            type="button"
            onClick={() => setIdentify(() => () => undefined)}
            className="flex cursor-pointer items-center gap-1.5 rounded-full bg-background px-2.5 py-1 text-xs text-muted hover:text-foreground"
            title={guestName ? "Not you? Change the name shown on your comments" : "Say who you are"}
          >
            <UserRound size={14} /> {guestName ?? "Guest"}
            {guestName && <span className="text-[10px] underline">change</span>}
          </button>
        ) : (
          <Link href={backHref} className="flex items-center gap-1 text-sm text-muted hover:text-foreground">
            <ChevronLeft size={16} /> Back
          </Link>
        )}
        <div className="min-w-0">
          <div className="truncate font-semibold leading-tight">{project.name}</div>
          <div className="flex items-center gap-2 text-xs text-muted">
            {design ? `Version ${design.version} · ${SOURCE_LABEL[design.source] ?? design.source}` : "No design yet"}
            {!project.isCurrent && <Badge tone="warning">Older version</Badge>}
          </div>
        </div>
        <StatusBadge status={project.status} />

        {design && (
          <select
            aria-label="Page"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            className="ml-auto h-9 rounded-lg border border-border bg-surface px-2 text-sm"
          >
            {design.pages.map((pg) => (
              <option key={pg.slug} value={pg.slug}>
                {approved.has(pg.slug) ? "✓ " : ""}
                {pg.title}
                {openOn(pg.slug) ? ` (${openOn(pg.slug)} comment${openOn(pg.slug) === 1 ? "" : "s"})` : ""}
              </option>
            ))}
          </select>
        )}
        <div className="flex rounded-lg border border-border bg-surface p-0.5">
          {DEVICES.map(({ key, label, Icon }) => {
            const n = pageComments.filter((c) => c.anchor && !c.resolved && commentDevice(c) === key).length;
            return (
              <button
                key={key}
                onClick={() => setDevice(key)}
                title={n ? `${label} — ${n} open comment${n === 1 ? "" : "s"} on this page` : label}
                aria-label={n ? `${label}, ${n} comments` : label}
                className={cn("relative cursor-pointer rounded-md p-1.5", device === key ? "bg-primary-soft text-primary" : "text-muted hover:text-foreground")}
              >
                <Icon size={16} />
                {n > 0 && (
                  <span className="absolute -right-1 -top-1 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-primary px-0.5 text-[9px] font-semibold leading-none text-white">{n}</span>
                )}
              </button>
            );
          })}
        </div>
        {canComment && (
          // Comment = click the design to drop a pin; Browse = use the design normally (links, menus).
          <div role="radiogroup" aria-label="Mode" className="flex rounded-lg border border-border bg-surface p-0.5 text-sm">
            <button
              role="radio"
              aria-checked={commentMode}
              title="Click anywhere on the design to leave a comment (C)"
              onClick={() => gate(() => setCommentMode(true))}
              className={cn("flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 font-medium", commentMode ? "bg-primary text-white" : "text-muted hover:text-foreground")}
            >
              <MessageSquarePlus size={15} /> Comment
            </button>
            <button
              role="radio"
              aria-checked={!commentMode}
              title="Click links and menus inside the design (Esc)"
              onClick={() => {
                setCommentMode(false);
                setPending(null);
              }}
              className={cn("cursor-pointer rounded-md px-3 py-1.5 font-medium", !commentMode ? "bg-primary-soft text-primary" : "text-muted hover:text-foreground")}
            >
              Browse
            </button>
          </div>
        )}
      </header>
      {guest && design && !canComment && (
        <div className="border-b border-border bg-background px-4 py-2 text-center text-xs text-muted">
          {CLOSED_NOTE[project.status] ?? "Comments are closed for this design."}
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {/* Frame */}
        <div ref={frameBox} className="relative min-w-0 flex-1 overflow-auto p-4">
          {generating && (
            <div className="absolute inset-0 z-10 grid place-items-center bg-background/80 backdrop-blur-sm">
              <div className="flex max-w-sm flex-col items-center gap-3 text-center">
                <Loader2 className="animate-spin text-primary" size={32} />
                <div className="font-semibold">Designing your site…</div>
                <p className="text-sm text-muted">The AI is planning pages, writing content, and reviewing its own screenshots. This usually takes 1–3 minutes.</p>
              </div>
            </div>
          )}
          {design ? (
            <div ref={frameWrap} className="mx-auto overflow-hidden rounded-lg border border-border bg-white shadow-sm" style={{ width: dev.width * scale, height: "calc(100vh - 100px)" }}>
              <iframe
                key={design.id}
                ref={iframeRef}
                src={frameSrc}
                title="Site preview"
                onLoad={syncFrame}
                style={{ width: dev.width, height: `calc((100vh - 100px) / ${scale})`, transform: `scale(${scale})`, transformOrigin: "0 0", border: 0 }}
              />
            </div>
          ) : (
            <div className="grid h-full place-items-center text-sm text-muted">{generating ? "" : "No design has been generated yet."}</div>
          )}
          {pending && design && anchorPt && frameWrap.current && (
            <PinComposer
              key={`${pending.sectionId}-${pending.xPct}-${pending.yPct}`}
              n={comments.length + 1}
              device={deviceForViewport(pending.viewport)}
              busy={busy}
              style={composerPosition(frameWrap.current, anchorPt, scale)}
              upload={upload}
              assetUrl={assetUrl}
              strokes={strokes}
              drawing={drawOn}
              tool={tool}
              onDraw={setDrawOn}
              onTool={setTool}
              onUndoStroke={() => setStrokes((l) => l.slice(0, -1))}
              onClearStrokes={() => setStrokes([])}
              onCancel={() => setPending(null)}
              shot={spotShot}
              onEnlarge={(url) => setLightbox({ url, alt: "Screenshot of this spot" })}
              onSave={(body, priority, files) =>
                run(
                  async () => {
                    // Save the instant screenshot with the comment (re-taken if marks were drawn).
                    let screenshot: { assetId: string; width: number; height: number; pin: { x: number; y: number } } | null = null;
                    try {
                      const shot = strokes.length ? await capture(pending, comments.length + 1) : spotShot;
                      if (shot?.status === "ready") {
                        const blob = await (await fetch(shot.dataUrl)).blob();
                        const up = await upload(new File([blob], `comment-${comments.length + 1}-${slug}.jpg`, { type: "image/jpeg" }));
                        screenshot = { assetId: up.assetId, width: shot.width, height: shot.height, pin: shot.pin };
                      }
                    } catch {
                      /* no browser screenshot: the server takes one */
                    }
                    return api.addComment({
                      projectId: project.id,
                      designId: design.id,
                      pageSlug: slug,
                      sectionId: pending.sectionId,
                      anchor: { xPct: pending.xPct, yPct: pending.yPct, viewport: pending.viewport },
                      body,
                      priority,
                      attachmentIds: files.map((f) => f.assetId),
                      drawing: strokes.length ? { sectionId: pending.sectionId, strokes } : null,
                      screenshot,
                    });
                  },
                  () => setPending(null),
                )
              }
            />
          )}
        </div>

        {/* Side panel */}
        <aside className={cn("flex shrink-0 flex-col border-l border-border bg-surface transition-[width]", wide ? "w-[560px]" : "w-[380px]")}>
          {/* Next step: always visible, opens the Review tab (approve / request changes / send). */}
          <button
            type="button"
            onClick={() => setTab("review")}
            className="flex items-center justify-between gap-2 border-b border-border bg-background px-4 py-2.5 text-left text-sm hover:bg-primary-soft/40"
          >
            <span className="line-clamp-2 min-w-0">{nextStepText}</span>
            <span className="flex shrink-0 items-center gap-0.5 text-xs font-medium text-primary">
              {tab === "review" ? "" : "Review"} <ChevronRight size={14} />
            </span>
          </button>
          {error && (
            <p role="alert" className="flex items-start justify-between gap-2 border-b border-danger/30 bg-danger/5 px-4 py-2 text-sm text-danger">
              {error}
              <button type="button" aria-label="Dismiss" onClick={() => setError(null)} className="cursor-pointer">
                <X size={14} />
              </button>
            </p>
          )}

          <div className="flex items-center border-b border-border text-sm">
            {(["comments", "review", ...(staff ? (["notes"] as const) : [])] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={cn("flex-1 cursor-pointer whitespace-nowrap px-2 py-2.5", tab === t ? "border-b-2 border-primary font-medium text-primary" : "border-b-2 border-transparent text-muted hover:text-foreground")}
              >
                {t === "comments" ? (
                  <>
                    Comments <span className="tabular-nums opacity-70">({comments.length})</span>
                  </>
                ) : t === "review" ? (
                  "Review"
                ) : (
                  "AI notes"
                )}
              </button>
            ))}
            {tab === "versions" && <span className="whitespace-nowrap border-b-2 border-primary px-2 py-2.5 font-medium text-primary">Versions</span>}
            <div ref={menuRef} className="relative">
              <button
                type="button"
                aria-label="More"
                aria-haspopup="menu"
                aria-expanded={menu}
                onClick={() => setMenu((m) => !m)}
                className={cn("cursor-pointer rounded-md px-3 py-2.5 text-muted hover:text-foreground", menu && "text-foreground")}
              >
                <EllipsisVertical size={16} />
              </button>
              {menu && (
                <div role="menu" className="absolute right-1 top-full z-30 mt-1 w-52 rounded-lg border border-border bg-surface p-1 text-sm shadow-lg">
                  {staff && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setTab("versions");
                        setMenu(false);
                      }}
                      className={cn("flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left hover:bg-background", tab === "versions" && "font-medium text-primary")}
                    >
                      <History size={14} /> Versions
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setWide((w) => !w);
                      setMenu(false);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left hover:bg-background"
                  >
                    {wide ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />} {wide ? "Narrower sidebar" : "Wider sidebar"}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {tab === "review" && (
              <div className="space-y-4">
                <Actions
                  project={project}
                  design={design}
                  staff={staff}
                  admin={isAdmin(viewer.role)}
                  clientCanDecide={clientCanDecide}
                  slug={slug}
                  pageTitle={design?.pages.find((p) => p.slug === slug)?.title ?? slug}
                  approved={approved}
                  openCount={openCount}
                  busy={busy}
                  run={run}
                  api={api}
                  approvalRequired={approvalRequired}
                  gate={gate}
                  progress={progress}
                />
                {staff && design && reviewLink !== undefined && (
                  <div className="-mx-4 border-t border-border">
                    <ReviewLinkBox projectId={project.id} link={reviewLink} status={project.status} />
                  </div>
                )}
              </div>
            )}
            {tab === "comments" && (
              <div className="space-y-3">
                {appliedChanges.length > 0 && (
                  <details open className="rounded-lg border border-success/30 bg-success/5 p-3 text-sm">
                    <summary className="flex cursor-pointer list-none items-center gap-2 font-medium">
                      <CheckCircle2 size={15} className="text-success" />
                      What changed from your last comments ({appliedChanges.length})
                    </summary>
                    <ul className="mt-2 space-y-2.5">
                      {appliedChanges.map((a) => (
                        <li key={a.id} className="rounded-md bg-surface p-2.5">
                          <p className="flex gap-1.5 font-medium text-foreground">
                            <Check size={14} className="mt-0.5 shrink-0 text-success" /> {a.change}
                          </p>
                          <p className="mt-1 text-xs text-muted">
                            “{a.body.length > 140 ? `${a.body.slice(0, 140)}…` : a.body}” — {a.author}
                            {a.device ? ` · ${DEVICE_LABELS[deviceForViewport(a.device)]}` : ""}
                          </p>
                          {a.screenshot && (
                            <button
                              type="button"
                              title="Before: where this comment was (click to enlarge)"
                              onClick={() => setLightbox({ url: assetUrl(a.screenshot!.assetId), alt: "Before" })}
                              className="relative mt-1.5 block w-full cursor-zoom-in overflow-hidden rounded border border-border"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={assetUrl(a.screenshot.assetId)}
                                alt="Before"
                                className="h-20 w-full object-cover"
                                style={{ objectPosition: a.screenshot.pin ? `${(a.screenshot.pin.x / a.screenshot.width) * 100}% ${(a.screenshot.pin.y / a.screenshot.height) * 100}%` : "center" }}
                                loading="lazy"
                              />
                              <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white">Before</span>
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {comments.length > 0 && (
                  <div role="radiogroup" aria-label="Which comments" className="flex rounded-lg border border-border bg-background p-0.5 text-xs">
                    {(
                      [
                        ["all", `All pages (${comments.length})`],
                        ["page", `This page (${pageComments.length})`],
                      ] as const
                    ).map(([k, label]) => (
                      <button
                        key={k}
                        role="radio"
                        aria-checked={listScope === k}
                        onClick={() => setListScope(k)}
                        className={cn("flex-1 cursor-pointer rounded-md px-2 py-1 font-medium", listScope === k ? "bg-surface text-foreground shadow-sm" : "text-muted hover:text-foreground")}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                {listComments.length === 0 && !pending && (canComment ? <HowToComment guest={Boolean(guest)} /> : <p className="text-sm text-muted">No comments on this page.</p>)}
                {listComments.map((c) => (
                  <div
                    key={c.id}
                    id={`comment-${c.id}`}
                    onClick={() => {
                      // Go to the comment: its page, the device it was made on, then scroll to the pin.
                      setActiveId(c.id);
                      const d = commentDevice(c);
                      const target = { slug: c.pageSlug, sectionId: c.sectionId, xPct: c.anchor?.xPct, yPct: c.anchor?.yPct };
                      if (c.anchor && d !== device) setDevice(d);
                      if (c.pageSlug !== slug) {
                        focusAfterLoad.current = target;
                        setSlug(c.pageSlug);
                      } else if (c.sectionId) {
                        setTimeout(() => post({ type: "acfb:focus", sectionId: c.sectionId!, xPct: target.xPct, yPct: target.yPct }), c.anchor && d !== device ? 350 : 0);
                      }
                    }}
                    className={cn(
                      "cursor-pointer rounded-lg border p-3 text-sm",
                      c.id === activeId ? "border-primary ring-1 ring-primary/30" : "border-border",
                      c.resolved && "opacity-60",
                    )}
                  >
                    <div className="mb-1 flex items-center gap-2 text-xs text-muted">
                      <span className="grid h-5 w-5 place-items-center rounded-full bg-primary text-[10px] font-semibold text-white">{comments.indexOf(c) + 1}</span>
                      <span className="font-medium text-foreground">{c.author}</span>
                      <span>{timeAgo(c.createdAt)}</span>
                      <span className="ml-auto flex flex-wrap items-center justify-end gap-1">
                        {listScope === "all" && (
                          <span
                            title={`On the ${pageTitle(c.pageSlug)} page`}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium",
                              c.pageSlug === slug ? "border-primary/30 bg-primary-soft text-primary" : "border-border bg-background text-muted",
                            )}
                          >
                            <FileText size={10} /> {pageTitle(c.pageSlug)}
                          </span>
                        )}
                        {c.anchor && <DeviceTag device={commentDevice(c)} active={commentDevice(c) === device} />}
                      </span>
                      {c.resolved && (
                        <Badge tone={c.markedDoneBy ? "neutral" : "success"} title={c.markedDoneBy ? "Marked done by hand — no change was made to the design." : undefined}>
                          {c.markedDoneBy ? `Marked done · ${c.markedDoneBy}` : "Resolved"}
                        </Badge>
                      )}
                    </div>
                    {editingId === c.id ? (
                      <div onClick={(e) => e.stopPropagation()}>
                        <Textarea
                          autoFocus
                          className="min-h-16"
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") setEditingId(null);
                            if (e.key === "Enter" && !e.shiftKey) {
                              e.preventDefault();
                              if (editDraft.trim()) run(() => api.changeComment(project.id, c.id, { kind: "edit", body: editDraft }), () => setEditingId(null));
                            }
                          }}
                        />
                        <div className="mt-2 flex gap-2">
                          <Button size="sm" disabled={busy || !editDraft.trim()} onClick={() => run(() => api.changeComment(project.id, c.id, { kind: "edit", body: editDraft }), () => setEditingId(null))}>
                            Save
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap">
                        {c.body}
                        {c.edited && <span className="ml-1 text-[11px] text-muted">(edited)</span>}
                      </p>
                    )}
                    {c.anchor && (c.screenshot || Date.now() - new Date(c.createdAt).getTime() < 3 * 60_000) && (
                      <div className="mt-2">
                        {c.screenshot ? (
                          <button
                            type="button"
                            title="See where this comment is (click to enlarge)"
                            onClick={(e) => {
                              e.stopPropagation();
                              setLightbox({ url: assetUrl(c.screenshot!.assetId), alt: `Where comment ${comments.indexOf(c) + 1} is` });
                            }}
                            className="group relative block w-full cursor-zoom-in overflow-hidden rounded-md border border-border bg-background"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={assetUrl(c.screenshot.assetId)} alt={`Where comment ${comments.indexOf(c) + 1} is`} className="max-h-36 w-full object-cover"
                              // Frame the thumbnail on the pin, not the middle of the screenshot.
                              style={{ objectPosition: c.screenshot.pin ? `${(c.screenshot.pin.x / c.screenshot.width) * 100}% ${(c.screenshot.pin.y / c.screenshot.height) * 100}%` : "center" }}
                              loading="lazy"
                            />
                            <span className="absolute bottom-1 left-1 flex items-center gap-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white">
                              <Camera size={10} /> Where
                            </span>
                          </button>
                        ) : (
                          <span className="flex h-10 items-center justify-center gap-1.5 rounded-md border border-dashed border-border text-[11px] text-muted">
                            <Loader2 size={12} className="animate-spin" /> Taking screenshot…
                          </span>
                        )}
                      </div>
                    )}
                    {c.aiOutcome && !c.aiOutcome.done && (
                      <p className="mt-2 flex gap-1.5 rounded-md border border-warning/30 bg-warning/10 px-2 py-1.5 text-xs text-foreground">
                        <AlertTriangle size={13} className="mt-0.5 shrink-0 text-warning" />
                        <span>
                          <strong className="font-medium">Not changed yet</strong> — {c.aiOutcome.change.replace(/^Not changed:\s*/i, "")} This comment is still open.
                        </span>
                      </p>
                    )}
                    {c.attachments.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {c.attachments.map((a) => (
                          <AttachmentThumb key={a.assetId} a={a} url={assetUrl(a.assetId)} />
                        ))}
                      </div>
                    )}
                    {c.drawing && (
                      <p className="mt-1.5 flex items-center gap-1 text-[11px] text-muted">
                        <PenLine size={12} /> {c.id === activeId ? "Drawing shown on the design" : "Has a drawing — select to show it"}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                      <PriorityChip
                        value={c.priority}
                        disabled={busy}
                        onChange={c.canChange && canComment ? (p) => run(() => api.changeComment(project.id, c.id, { kind: "edit", priority: p })) : undefined}
                      />
                      {c.canChange && canComment && editingId !== c.id && (
                        <>
                          <button
                            className="flex cursor-pointer items-center gap-1 hover:text-foreground"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingId(c.id);
                              setEditDraft(c.body);
                            }}
                          >
                            <Pencil size={12} /> Edit
                          </button>
                          <button
                            className="flex cursor-pointer items-center gap-1 hover:text-danger"
                            onClick={(e) => {
                              e.stopPropagation();
                              const n = comments.indexOf(c) + 1;
                              run(() => api.changeComment(project.id, c.id, { kind: "delete" }), () => setUndo({ id: c.id, n }));
                            }}
                          >
                            <Trash2 size={12} /> Delete
                          </button>
                          {c.anchor && <span className="text-[11px]">· drag the pin to move it</span>}
                        </>
                      )}
                    </div>
                    {staff && project.isCurrent && (
                      <button
                        className="mt-2 flex items-center gap-1 text-xs text-muted hover:text-foreground cursor-pointer"
                        title={c.resolved ? "Open it again (the AI will work on it on the next revision)" : "Mark as done without changing the design. Done comments are skipped by the AI."}
                        onClick={(e) => {
                          e.stopPropagation();
                          run(() => resolveComment(project.id, c.id, !c.resolved));
                        }}
                      >
                        {c.resolved ? <Undo2 size={12} /> : <Check size={12} />} {c.resolved ? "Reopen" : "Mark as done (no change)"}
                      </button>
                    )}
                  </div>
                ))}
                {listScope === "page" && comments.length > pageComments.length && (
                  <p className="text-xs text-muted">{comments.length - pageComments.length} more comment(s) on other pages.</p>
                )}
                {undo && (
                  <div role="status" className="sticky bottom-0 flex items-center justify-between rounded-lg bg-foreground px-3 py-2 text-sm text-background shadow-lg">
                    <span>Comment #{undo.n} deleted</span>
                    <button
                      className="cursor-pointer font-semibold underline"
                      onClick={() => {
                        const id = undo.id;
                        setUndo(null);
                        run(() => api.changeComment(project.id, id, { kind: "restore" }));
                      }}
                    >
                      Undo
                    </button>
                  </div>
                )}
              </div>
            )}

            {tab === "notes" && design && (
              <div className="space-y-4 text-sm">
                {design.aiUsage && (
                  <div className="rounded-lg bg-background p-3 text-xs text-muted">
                    {design.aiUsage.model} · {design.aiUsage.calls} calls · {Math.round(((design.aiUsage.inputTokens ?? 0) + (design.aiUsage.outputTokens ?? 0)) / 1000)}k tokens ·{" "}
                    {Math.round(design.aiUsage.durationMs / 1000)}s
                  </div>
                )}
                {design.selfReview && (
                  <div>
                    <div className="mb-1 font-medium">Self-review ({design.selfReview.loops} loop{design.selfReview.loops === 1 ? "" : "s"})</div>
                    {design.selfReview.fixed.length === 0 && design.selfReview.remaining.length === 0 && <p className="text-muted">No problems found.</p>}
                    <ul className="space-y-1">
                      {design.selfReview.fixed.map((f, i) => (
                        <li key={i} className="flex gap-2">
                          <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-success" /> {f}
                        </li>
                      ))}
                      {design.selfReview.remaining.map((f, i) => (
                        <li key={i} className="flex gap-2 text-muted">
                          <Circle size={14} className="mt-0.5 shrink-0" /> {f}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div>
                  <div className="mb-1 font-medium">Needs attention ({design.issues.length})</div>
                  {design.issues.length === 0 && <p className="text-muted">Nothing flagged.</p>}
                  <ul className="space-y-1.5">
                    {design.issues.map((i, n) => (
                      <li key={n} className="flex gap-2">
                        <AlertTriangle size={14} className={cn("mt-0.5 shrink-0", i.level === "error" ? "text-danger" : "text-warning")} />
                        <span>
                          {i.message}
                          {i.path && <span className="block font-mono text-[11px] text-muted">{i.path}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {tab === "versions" && (
              <ul className="space-y-2 text-sm">
                {versions.map((v) => (
                  <li key={v.id}>
                    <Link
                      href={`/preview/${project.id}?v=${v.id}`}
                      className={cn("block rounded-lg border p-3 hover:bg-background", v.id === design?.id ? "border-primary" : "border-border")}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium">Version {v.version}</span>
                        <Badge tone={v.status === "ready" ? "success" : v.status === "failed" ? "danger" : "neutral"}>{v.status}</Badge>
                      </div>
                      <div className="text-xs text-muted">
                        {SOURCE_LABEL[v.source] ?? v.source} · {timeAgo(v.createdAt)}
                      </div>
                      {v.error && <div className="mt-1 text-xs text-danger">{v.error}</div>}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
      {lightbox && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-6" role="dialog" aria-modal="true" aria-label={lightbox.alt} onClick={() => setLightbox(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={lightbox.url} alt={lightbox.alt} className="max-h-full max-w-full rounded-lg shadow-2xl" />
          <button type="button" className="absolute right-4 top-4 grid h-9 w-9 cursor-pointer place-items-center rounded-full bg-white/90 text-black" aria-label="Close" onClick={() => setLightbox(null)}>
            <X size={18} />
          </button>
        </div>
      )}
      {guest && identify && (
        <IdentifyDialog
          token={guest.token}
          onCancel={() => setIdentify(null)}
          onDone={(name) => {
            const next = identify;
            setGuestName(name);
            setIdentify(null);
            next();
          }}
        />
      )}
    </div>
  );
}

/** Why a review link can't take comments right now (shown to guests). */
const CLOSED_NOTE: Partial<Record<ProjectStatus, string>> = {
  design_internal_review: "The design team is still checking this design. You'll be able to comment once it's shared with you.",
  design_revision: "Your comments are being worked on. You'll be able to comment again on the next version.",
  design_generating: "A new version is being prepared. You'll be able to comment on it shortly.",
  design_approved: "This design has been approved, so comments are closed.",
  provisioning: "This design has been approved and the website is being built, so comments are closed.",
  building: "This design has been approved and the website is being built, so comments are closed.",
  qa: "This design has been approved and the website is being checked, so comments are closed.",
  ready_for_launch: "This design has been approved and the website is ready, so comments are closed.",
  live: "This website is live, so comments on the design are closed.",
};

/** Empty comment list: how to comment, like markup.io. */
function HowToComment({ guest }: { guest: boolean }) {
  return (
    <div className="rounded-lg border border-dashed border-border p-3 text-sm">
      <div className="mb-2 font-medium">How to comment</div>
      <ol className="space-y-1.5 text-muted">
        <li className="flex gap-2">
          <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary-soft text-[11px] font-semibold text-primary">1</span>
          <span>
            Make sure <strong className="font-medium text-foreground">Comment</strong> is selected at the top right (press C; Browse or Esc to click links in the design).
          </span>
        </li>
        <li className="flex gap-2">
          <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary-soft text-[11px] font-semibold text-primary">2</span>
          <span>Click the exact spot on the design you want to talk about. A numbered pin appears.</span>
        </li>
        <li className="flex gap-2">
          <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary-soft text-[11px] font-semibold text-primary">3</span>
          <span>Type what should change and press Save.</span>
        </li>
      </ol>
      {guest && <p className="mt-2 text-xs text-muted">Switch pages with the menu at the top. When everything looks right, approve each page, then the whole design.</p>}
    </div>
  );
}

/** Asked once, on a guest's first comment or decision: who is reviewing (shown on comments, recorded on approvals). */
function IdentifyDialog({ token, onCancel, onDone }: { token: string; onCancel: () => void; onDone: (name: string) => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-4" role="dialog" aria-modal="true" aria-labelledby="identify-title" onClick={onCancel}>
      <form
        className="w-full max-w-sm rounded-xl border border-border bg-surface p-6 shadow-lg"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            setError(null);
            const r = await startGuestReview(token, { name, email });
            if (!r.ok) return setError(r.error);
            onDone(name.trim());
          });
        }}
      >
        <h2 id="identify-title" className="font-semibold">Who&apos;s reviewing?</h2>
        <p className="mt-1 text-sm text-muted">Your name is shown with your comments. No account or password needed.</p>
        <div className="mt-4 space-y-3">
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Your name</span>
            <input autoFocus required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className="h-10 w-full rounded-lg border border-border bg-background px-3" />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Email</span>
            <input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-10 w-full rounded-lg border border-border bg-background px-3" />
          </label>
        </div>
        {error && <p className="mt-3 text-sm text-danger">{error}</p>}
        <div className="mt-5 flex gap-2">
          <Button className="flex-1" disabled={busy}>
            Continue
          </Button>
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}

function Actions({
  project,
  design,
  staff,
  admin,
  clientCanDecide,
  slug,
  pageTitle,
  approved,
  openCount,
  busy,
  run,
  api,
  approvalRequired,
  gate,
  progress,
}: {
  project: Props["project"];
  design: Props["design"];
  staff: boolean;
  admin: boolean;
  clientCanDecide: boolean;
  slug: string;
  pageTitle: string;
  approved: Set<string>;
  openCount: number;
  busy: boolean;
  run: (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) => void;
  api: ReviewApi;
  approvalRequired: boolean;
  gate: (fn: () => void) => void;
  progress: BuildProgressInfo | null;
}) {
  const [instructions, setInstructions] = useState("");
  const [confirmApprove, setConfirmApprove] = useState(false);
  const [scope, setScope] = useState<"site" | "page">("site");
  const s = project.status;
  const roundsLeft = project.revisionLimit - project.revisionRound;

  if (!project.isCurrent) return <p className="text-sm text-muted">You're viewing an older version. Actions apply to the current version only.</p>;

  if (s === "design_generating") return <p className="flex items-center gap-2 text-sm text-muted"><Loader2 size={14} className="animate-spin" /> Generating a new version…</p>;

  if (staff && s === "design_failed") {
    return (
      <div className="space-y-2">
        <p className="text-sm text-danger">Design generation failed.</p>
        <Button size="sm" disabled={busy} onClick={() => run(() => staffDesignAction({ projectId: project.id, to: "design_generating" }))}>
          <RefreshCw size={14} /> Retry
        </Button>
      </div>
    );
  }

  if (staff && s === "design_internal_review") {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium">Internal review</span>
          <Badge tone={approvalRequired ? "primary" : "warning"}>Client approval {approvalRequired ? "on" : "off"}</Badge>
        </div>
        {!approvalRequired && admin && design && (
          <>
            <Button className="w-full" disabled={busy} onClick={() => run(() => approveAndBuild(project.id, design.id))}>
              <Hammer size={16} /> Approve &amp; build WordPress
            </Button>
            <p className="-mt-1 text-xs text-muted">Client approval is off for this project, so your approval starts the build.</p>
          </>
        )}
        {!approvalRequired && !admin && <p className="text-xs text-muted">Client approval is off: an Admin approves this design to start the build.</p>}
        <Button className="w-full" variant={approvalRequired ? "primary" : "secondary"} disabled={busy} onClick={() => run(() => staffDesignAction({ projectId: project.id, to: "design_client_review" }))}>
          <Send size={16} /> Send preview to client
        </Button>
        <details className="rounded-lg border border-border p-3">
          <summary className="cursor-pointer text-sm font-medium">Regenerate…</summary>
          <div className="mt-3 space-y-2">
            <Textarea className="min-h-16" placeholder="Optional instructions, e.g. “Use a darker, more premium look”" value={instructions} onChange={(e) => setInstructions(e.target.value)} />
            <div className="flex gap-3 text-xs">
              <label className="flex items-center gap-1">
                <input type="radio" checked={scope === "site"} onChange={() => setScope("site")} /> Whole site
              </label>
              <label className="flex items-center gap-1">
                <input type="radio" checked={scope === "page"} onChange={() => setScope("page")} /> Only “{pageTitle}”
              </label>
            </div>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() =>
                run(() => staffDesignAction({ projectId: project.id, to: "design_generating", instructions: instructions || undefined, onlyPage: scope === "page" ? slug : undefined }), () => setInstructions(""))
              }
            >
              <Wand2 size={14} /> Regenerate
            </Button>
          </div>
        </details>
      </div>
    );
  }

  if (staff && s === "design_revision") {
    return (
      <div className="space-y-2">
        <div className="text-sm font-medium">
          Client requested changes <span className="text-muted">(round {project.revisionRound} of {project.revisionLimit})</span>
        </div>
        <Button className="w-full" disabled={busy || openCount === 0} onClick={() => run(() => staffDesignAction({ projectId: project.id, to: "design_generating" }))}>
          <Sparkles size={16} /> Apply {openCount} comment{openCount === 1 ? "" : "s"} with AI
        </Button>
        <Button className="w-full" variant="secondary" disabled={busy} onClick={() => run(() => staffDesignAction({ projectId: project.id, to: "design_internal_review" }))}>
          Mark revision done (manual)
        </Button>
      </div>
    );
  }

  if (s === "design_client_review") {
    if (!clientCanDecide) return <p className="text-sm text-muted">Waiting for the client to approve the design or request changes.</p>;
    const pages = design?.pages.length ?? 0;
    return (
      <div className="space-y-3">
        <div className="text-sm font-medium">Your review</div>
        {/* One click approves the whole design (all pages). A short confirm: approving starts the website build. */}
        {confirmApprove ? (
          <div className="space-y-2 rounded-lg border border-primary/30 bg-primary-soft p-3 text-sm">
            <p className="font-medium">Approve the whole design ({pages} page{pages === 1 ? "" : "s"})?</p>
            <p className="text-xs text-muted">Your website will be built from this version.</p>
            {openCount > 0 && (
              <p className="flex gap-1.5 rounded-md bg-warning/10 px-2 py-1.5 text-xs text-foreground">
                <AlertTriangle size={13} className="mt-0.5 shrink-0 text-warning" />
                {openCount} open comment{openCount === 1 ? "" : "s"} won&apos;t be applied if you approve now. Use “Request changes” instead to have them done first.
              </p>
            )}
            <div className="flex gap-2">
              <Button
                className="flex-1"
                disabled={busy}
                onClick={() => design && gate(() => run(() => api.approveDesign(project.id, design.id), () => setConfirmApprove(false)))}
              >
                <CheckCircle2 size={16} /> Yes, approve
              </Button>
              <Button variant="ghost" onClick={() => setConfirmApprove(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Button className="w-full" disabled={busy} onClick={() => setConfirmApprove(true)}>
            <CheckCircle2 size={16} /> Approve design
          </Button>
        )}
        <div className="border-t border-border pt-3">
          <Button className="w-full" variant="ghost" disabled={busy || openCount === 0 || roundsLeft <= 0} onClick={() => design && gate(() => run(() => api.requestDesignChanges(project.id, design.id)))}>
            Request changes ({openCount} comment{openCount === 1 ? "" : "s"})
          </Button>
          <p className="mt-1 text-center text-xs text-muted">
            {roundsLeft > 0 ? `${roundsLeft} revision round${roundsLeft === 1 ? "" : "s"} left` : "No revision rounds left — contact your project manager."}
          </p>
          {admin && roundsLeft <= 0 && (
            <Button size="sm" variant="secondary" className="mt-2 w-full" disabled={busy} onClick={() => run(() => grantExtraRound(project.id))}>
              Grant +1 revision round
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (PROGRESS_STATES.includes(s)) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-muted">{s === "ready_for_launch" || s === "live"
            ? "Design approved — the website was built from this version."
            : staff
              ? "Design approved — the website is being built from it."
              : "Thanks for approving! Your website is being built from this design."}</p>
        <BuildProgress status={s} info={progress} />
      </div>
    );
  }

  return <p className="text-sm text-muted">Status: {STATUS_LABELS[s]}</p>;
}

/** Staff: the project's public review link (no login, like markup.io). */
function ReviewLinkBox({ projectId, link, status }: { projectId: string; link: ReviewLinkInfo | null; status: ProjectStatus }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const daysLeft = link ? Math.max(0, Math.ceil((new Date(link.expiresAt).getTime() - Date.now()) / 86_400_000)) : 0;

  const act = (fn: () => Promise<{ ok: boolean; error?: string; url?: string }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "Something went wrong");
      if (r.url) {
        await navigator.clipboard?.writeText(r.url).catch(() => undefined);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
      router.refresh();
    });

  return (
    <div className="space-y-2 border-b border-border p-4 text-sm">
      <div className="flex items-center gap-2 font-medium">
        <Link2 size={14} className="text-muted" /> Client review link
      </div>
      {link ? (
        <>
          <div className="flex gap-1.5">
            <input readOnly value={link.url} aria-label="Review link" className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 font-mono text-[11px]" onFocus={(e) => e.currentTarget.select()} />
            <Button
              size="sm"
              variant="secondary"
              onClick={async () => {
                await navigator.clipboard?.writeText(link.url).catch(() => undefined);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </Button>
          </div>
          <p className="text-xs text-muted">
            Anyone with this link can comment and approve after entering their name and email. Expires in {daysLeft} day{daysLeft === 1 ? "" : "s"}
            {link.lastUsedAt ? ` · last used ${timeAgo(link.lastUsedAt)}` : " · not opened yet"}.
            {status === "design_internal_review" && " The client sees the design once you send the preview."}
          </p>
          <div className="flex gap-3 text-xs">
            <button className="cursor-pointer text-primary hover:underline disabled:opacity-50" disabled={busy} onClick={() => act(() => createReviewLink(projectId))}>
              New link
            </button>
            <button className="cursor-pointer text-danger hover:underline disabled:opacity-50" disabled={busy} onClick={() => act(() => revokeReviewLink(projectId, link.id))}>
              Revoke
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-xs text-muted">Share a public link: the client comments with pins and approves without logging in.</p>
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => act(() => createReviewLink(projectId))}>
            <Link2 size={14} /> {copied ? "Link copied" : "Create review link"}
          </Button>
        </>
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
