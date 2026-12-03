import type { ReactNode } from "react";
import {
  ArrowRight, ArrowUpRight, BookOpen, Car, Dumbbell, Flower, Glasses, Music, PawPrint, Quote, Ruler, Scissors, Sun, Wrench,
  Activity, Award, Baby, BadgeCheck, Briefcase, Building, Calendar, Camera, Check, ChefHat, Clock, Coffee, CreditCard,
  Flame, Gavel, Gift, Globe, GraduationCap, Handshake, Heart, Home, ImageIcon, Leaf, Lock, MapPin, MessageCircle, Phone,
  Scale, ShieldCheck, Smile, Sparkles, Star, Stethoscope, Syringe, Target, ThumbsUp, Truck, Users, Utensils, Wine, Zap,
  type LucideIcon,
} from "lucide-react";
import type { IconName, ImageRef, Tokens } from "@acfb/design-spec";

export interface RenderCtx {
  tokens: Tokens;
  /** Asset id → URL. */
  assetUrl: (assetId: string) => string;
  /** Site link (e.g. "/about") → URL in the current context (preview, WP…). */
  href: (url: string) => string;
}

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

const ICON_MAP: Record<IconName, LucideIcon> = {
  check: Check, star: Star, heart: Heart, "shield-check": ShieldCheck, clock: Clock, phone: Phone, "map-pin": MapPin,
  calendar: Calendar, smile: Smile, sparkles: Sparkles, award: Award, users: Users, briefcase: Briefcase, scale: Scale,
  gavel: Gavel, utensils: Utensils, "chef-hat": ChefHat, wine: Wine, leaf: Leaf, flame: Flame, "thumbs-up": ThumbsUp,
  zap: Zap, baby: Baby, home: Home, "credit-card": CreditCard, "badge-check": BadgeCheck, handshake: Handshake,
  building: Building, "graduation-cap": GraduationCap, "message-circle": MessageCircle, camera: Camera, coffee: Coffee,
  activity: Activity, syringe: Syringe, stethoscope: Stethoscope, globe: Globe, lock: Lock, truck: Truck, gift: Gift,
  target: Target, "arrow-right": ArrowRight, "arrow-up-right": ArrowUpRight, quote: Quote, sun: Sun, dumbbell: Dumbbell,
  scissors: Scissors, wrench: Wrench, "paw-print": PawPrint, music: Music, "book-open": BookOpen, car: Car, ruler: Ruler,
  flower: Flower, glasses: Glasses,
};

export function Icon({ name, size = 22, className }: { name?: IconName; size?: number; className?: string }) {
  const C = (name && ICON_MAP[name]) || Check;
  return <C size={size} className={className} aria-hidden />;
}

export type Bg = "background" | "surface" | "primary" | "dark";

const BG: Record<Bg, string> = {
  background: "bg-(--c-bg) text-(--c-text)",
  surface: "bg-(--c-surface) text-(--c-text)",
  primary: "bg-(--c-primary) text-(--c-on-primary)",
  dark: "bg-(--c-dark) text-(--c-on-dark)",
};
/**
 * Muted text that still meets WCAG AA. On the primary color, text stays full
 * strength: the validator only guarantees 4.5:1 for unfaded text there (QA found 4.26:1 at 80%).
 */
export const muted = (bg: Bg) => (bg === "background" || bg === "surface" ? "text-(--c-muted)" : bg === "dark" ? "opacity-80" : "");
export const onColor = (bg: Bg) => bg === "primary" || bg === "dark";

/** Every section is wrapped so previews can pin comments to it (data-section-id). */
export function Section({
  id,
  type,
  bg,
  className,
  children,
}: {
  id: string;
  type: string;
  bg: Bg;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section data-section-id={id} data-section-type={type} className={cx("relative py-(--sp-section)", BG[bg], className)}>
      {children}
    </section>
  );
}

export function Container({ children, className, narrow }: { children: ReactNode; className?: string; narrow?: boolean }) {
  return <div className={cx("mx-auto w-full px-5 sm:px-8", narrow ? "max-w-3xl" : "max-w-6xl", className)}>{children}</div>;
}

export function Eyebrow({ children, bg }: { children: ReactNode; bg: Bg }) {
  return (
    <div className={cx("mb-3 text-sm font-semibold uppercase tracking-wider", bg === "dark" ? "opacity-90" : bg === "primary" ? "" : "text-(--c-primary)")}>{children}</div>
  );
}

export function H2({ children, className }: { children: ReactNode; className?: string }) {
  return <h2 className={cx("font-(family-name:--font-heading) text-3xl font-bold leading-tight tracking-tight sm:text-4xl", className)}>{children}</h2>;
}

export function H3({ children, className }: { children: ReactNode; className?: string }) {
  return <h3 className={cx("font-(family-name:--font-heading) text-lg font-semibold leading-snug", className)}>{children}</h3>;
}

export function SectionHead({ title, intro, bg, center = true }: { title?: string; intro?: string; bg: Bg; center?: boolean }) {
  if (!title && !intro) return null;
  return (
    <div className={cx("mb-10 max-w-2xl", center && "mx-auto text-center")}>
      {title && <H2>{title}</H2>}
      {intro && <p className={cx("mt-4 text-lg", muted(bg))}>{intro}</p>}
    </div>
  );
}

export function Button({
  ctx,
  url,
  label,
  kind = "primary",
  bg,
}: {
  ctx: RenderCtx;
  url: string;
  label: string;
  kind?: "primary" | "secondary";
  bg: Bg;
}) {
  const style = ctx.tokens.buttonStyle;
  const base = "inline-flex items-center justify-center whitespace-nowrap rounded-(--btn-radius) px-6 py-3 text-[0.9375rem] font-semibold transition-opacity hover:opacity-90";
  let cls: string;
  if (kind === "primary") {
    if (onColor(bg)) cls = "bg-(--c-bg) text-(--c-text)";
    else cls = style === "outline" ? "border-2 border-(--c-primary) text-(--c-primary)" : "bg-(--c-btn) text-(--c-on-btn)";
  } else {
    cls = onColor(bg) ? "border-2 border-current" : "border-2 border-(--c-border) text-(--c-text) bg-transparent";
  }
  return (
    <a href={ctx.href(url)} className={cx(base, cls)}>
      {label}
    </a>
  );
}

export function imageClass(tokens: Tokens) {
  return tokens.imageStyle === "square"
    ? ""
    : tokens.imageStyle === "soft-shadow"
      ? "rounded-(--radius) shadow-xl"
      : "rounded-(--radius)";
}

/** Uploaded image, or a branded placeholder until stock photos are resolved (Phase 3). */
export function Img({ ctx, img, className, aspect = "aspect-[4/3]" }: { ctx: RenderCtx; img?: ImageRef; className?: string; aspect?: string }) {
  const cls = cx("w-full overflow-hidden", aspect, imageClass(ctx.tokens), className);
  if (img?.assetId) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={ctx.assetUrl(img.assetId)} alt={img.alt} className={cx(cls, "object-cover")} loading="lazy" />;
  }
  return (
    <div
      role="img"
      aria-label={img?.alt ?? "Image"}
      className={cx(cls, "relative flex items-end bg-linear-135 from-(--c-primary) to-(--c-secondary)")}
    >
      <div className="absolute inset-0 grid place-items-center opacity-30 text-(--c-on-primary)">
        <ImageIcon size={48} />
      </div>
      <div className="relative m-3 max-w-[90%] truncate rounded-md bg-black/45 px-2 py-1 text-xs text-white">
        Photo: {img?.query ?? img?.alt ?? "image"}
      </div>
    </div>
  );
}
