/**
 * Class map for composed sections (Design Engine v2).
 *
 * The React renderer (composed.tsx) and the PHP renderer
 * (wordpress/starter-theme/inc/composed.php) ONLY join entries from this map,
 * so preview and WordPress stay class-for-class identical. `pnpm theme:build`
 * writes this map to inc/composed-classes.php, where Tailwind finds the literal strings.
 * Never build class names dynamically — add a literal entry here instead.
 */
export const CC = {
  section: {
    base: "relative isolate overflow-x-clip",
    container: {
      contained: "relative mx-auto w-full max-w-7xl px-5 sm:px-8",
      wide: "relative mx-auto w-full max-w-[1440px] px-5 sm:px-8",
      full: "relative w-full",
    },
    pad: {
      none: "py-0",
      xs: "py-(--sp-xs)",
      sm: "py-(--sp-sm)",
      md: "py-(--sp-md)",
      lg: "py-(--sp-lg)",
      xl: "py-(--sp-xl)",
    },
    root: "relative z-10 flex flex-col gap-10 md:gap-14",
  },

  /** Surfaces set the --s-* variables every descendant reads (tones, buttons, lines). */
  surface: {
    none: "",
    bg: "bg-(--c-bg) text-(--s-fg) [--s-fg:var(--c-text)] [--s-muted:var(--c-muted)] [--s-accent:var(--c-primary)] [--s-btn:var(--c-btn)] [--s-on-btn:var(--c-on-btn)] [--s-line:var(--c-border)]",
    surface: "bg-(--c-surface) text-(--s-fg) [--s-fg:var(--c-text)] [--s-muted:var(--c-muted)] [--s-accent:var(--c-primary)] [--s-btn:var(--c-btn)] [--s-on-btn:var(--c-on-btn)] [--s-line:var(--c-border)]",
    tint: "bg-(--c-tint) text-(--s-fg) [--s-fg:var(--c-text)] [--s-muted:var(--c-muted)] [--s-accent:var(--c-primary)] [--s-btn:var(--c-btn)] [--s-on-btn:var(--c-on-btn)] [--s-line:var(--c-border)]",
    accent: "bg-(--c-primary) text-(--s-fg) [--s-fg:var(--c-on-primary)] [--s-muted:var(--c-on-primary)] [--s-accent:var(--c-on-primary)] [--s-btn:var(--c-on-primary)] [--s-on-btn:var(--c-primary)] [--s-line:color-mix(in_oklab,var(--c-on-primary)_35%,transparent)]",
    overlay: "text-(--s-fg) [--s-fg:#ffffff] [--s-muted:rgb(255_255_255/0.86)] [--s-accent:#ffffff] [--s-btn:#ffffff] [--s-on-btn:#111111] [--s-line:rgb(255_255_255/0.35)]",
    dark: "bg-(--c-dark) text-(--s-fg) [--s-fg:var(--c-on-dark)] [--s-muted:color-mix(in_oklab,var(--c-on-dark)_88%,var(--c-dark))] [--s-accent:var(--c-accent-on-dark)] [--s-btn:var(--c-accent-on-dark)] [--s-on-btn:var(--c-dark)] [--s-line:color-mix(in_oklab,var(--c-on-dark)_25%,transparent)]",
  },
  /** v1 section backgrounds → composed surfaces. */
  sectionBg: {
    background: "bg",
    surface: "surface",
    primary: "accent",
    dark: "dark",
  },

  tone: {
    ink: "text-(--s-fg)",
    muted: "text-(--s-muted)",
    accent: "text-(--s-accent)",
  },

  size: {
    "display-xl": "text-[clamp(3rem,8vw,7rem)] leading-[0.95] tracking-[-0.035em]",
    display: "text-[clamp(2.5rem,5.6vw,4.75rem)] leading-[1] tracking-[-0.03em]",
    h1: "text-[clamp(2.125rem,4.2vw,3.75rem)] leading-[1.05] tracking-[-0.025em]",
    h2: "text-[clamp(1.875rem,3.4vw,3rem)] leading-[1.1] tracking-[-0.022em]",
    h3: "text-[clamp(1.125rem,1.4vw,1.375rem)] leading-[1.25] tracking-[-0.01em]",
    lead: "text-[clamp(1.0625rem,1.2vw,1.1875rem)] leading-[1.6]",
    body: "text-[1rem] leading-[1.7]",
    small: "text-[0.875rem] leading-[1.55]",
    label: "text-[0.75rem] font-bold uppercase leading-[1.4] tracking-[0.16em]",
  },
  font: {
    display: "font-(family-name:--font-heading) font-(--display-weight) [text-transform:var(--display-case)]",
    body: "font-(family-name:--font-body)",
  },
  weight: {
    light: "font-light",
    regular: "font-normal",
    medium: "font-medium",
    bold: "font-bold",
  },
  italic: "italic",
  /** `*closing phrase*` in a heading: the second voice of a two-tone headline, on its own line (accent face, italic, accent colour). */
  nowrap: "whitespace-nowrap",
  emphasis: "block font-(family-name:--font-accent) font-normal italic text-(--s-accent)",
  /** Thin border for cards and panels (`outline: true`). */
  outline: "border border-(--s-line)",
  textAlign: {
    start: "text-left",
    center: "text-center",
    end: "text-right",
  },
  balance: "text-balance",
  pretty: "text-pretty",

  gap: {
    none: "gap-0",
    xs: "gap-2",
    sm: "gap-4",
    md: "gap-6",
    lg: "gap-8 md:gap-12",
    xl: "gap-10 md:gap-20",
  },
  /**
   * Gaps for 12-column grids. Eleven column gaps at the desktop size don't fit a tablet
   * (11 × 80px > 689px) and the columns collapse to 0 and spill out of the frame, so the
   * column gap grows with the screen; from xl (1280px) it is the same as `gap`.
   */
  gridGap: {
    none: "gap-0",
    xs: "gap-2",
    sm: "gap-4",
    md: "gap-6 md:gap-x-4 lg:gap-x-6",
    lg: "gap-8 md:gap-x-5 md:gap-y-12 lg:gap-x-8 xl:gap-12",
    xl: "gap-10 md:gap-x-5 md:gap-y-20 lg:gap-x-10 xl:gap-20",
  },
  pad: {
    none: "p-0",
    xs: "p-3",
    sm: "p-5",
    md: "p-6 md:p-8",
    lg: "p-8 md:p-12",
    xl: "p-8 md:p-16",
  },
  radius: {
    none: "rounded-none",
    mask: "rounded-(--mask-r) [clip-path:var(--mask-clip)]",
    soft: "rounded-(--radius)",
    pill: "rounded-full",
    circle: "rounded-full aspect-square",
  },
  shadow: {
    none: "",
    soft: "shadow-[0_14px_40px_-14px_color-mix(in_oklab,var(--c-text)_28%,transparent)]",
    lift: "shadow-[0_32px_70px_-22px_color-mix(in_oklab,var(--c-text)_40%,transparent)]",
  },
  width: {
    auto: "",
    small: "w-2/5 max-w-64",
    narrow: "w-full max-w-md",
    prose: "w-full max-w-[62ch]",
    full: "w-full",
  },
  aspect: {
    auto: "",
    square: "aspect-square",
    portrait: "aspect-[4/5]",
    tall: "aspect-[4/5] md:aspect-[2/3]",
    landscape: "aspect-[4/3]",
    wide: "aspect-[16/10] md:aspect-[16/9]",
    cinema: "aspect-[16/10] md:aspect-[21/9]",
  },

  stack: {
    base: "flex min-w-0 flex-col",
    selfCenter: "mx-auto self-center",
    align: {
      start: "items-start text-left",
      center: "items-center text-center",
      end: "items-end text-right",
    },
  },
  row: {
    base: "flex min-w-0 flex-wrap",
    full: "w-full",
    align: {
      start: "items-start",
      center: "items-center",
      end: "items-end",
    },
  },
  justify: {
    start: "justify-start",
    center: "justify-center",
    end: "justify-end",
    between: "justify-between",
  },
  grid: {
    base: "grid w-full min-w-0 grid-cols-1",
    twelve: "md:grid-cols-12",
    cols: {
      "1": "",
      "2": "md:grid-cols-2",
      "3": "md:grid-cols-2 lg:grid-cols-3",
      "4": "sm:grid-cols-2 lg:grid-cols-4",
      "5": "sm:grid-cols-2 lg:grid-cols-5",
      "6": "grid-cols-2 md:grid-cols-3 lg:grid-cols-6",
    },
    alignItems: {
      start: "items-start",
      center: "items-center",
      end: "items-end",
    },
  },
  span: {
    "1": "md:col-span-1", "2": "md:col-span-2", "3": "md:col-span-3", "4": "md:col-span-4",
    "5": "md:col-span-5", "6": "md:col-span-6", "7": "md:col-span-7", "8": "md:col-span-8",
    "9": "md:col-span-9", "10": "md:col-span-10", "11": "md:col-span-11", "12": "md:col-span-12",
  },
  start: {
    "1": "md:col-start-1", "2": "md:col-start-2", "3": "md:col-start-3", "4": "md:col-start-4",
    "5": "md:col-start-5", "6": "md:col-start-6", "7": "md:col-start-7", "8": "md:col-start-8",
    "9": "md:col-start-9", "10": "md:col-start-10", "11": "md:col-start-11", "12": "md:col-start-12",
  },
  rowSpan: {
    "1": "",
    "2": "md:row-span-2",
    "3": "md:row-span-3",
  },
  shift: {
    none: "",
    "down-sm": "md:mt-10",
    "down-md": "md:mt-20",
    "down-lg": "md:mt-32",
    "up-sm": "md:-mt-10",
    "up-md": "md:-mt-20",
  },
  hide: {
    mobile: "max-md:hidden",
    desktop: "md:hidden",
  },

  /** Layers: the first child without `place` is the in-flow base; placed children overlap it. */
  layer: {
    base: "relative grid min-w-0 grid-cols-1",
    baseChild: "relative z-10",
    /** Base of a layer that has an "inset" overlay: both share the first cell, so the cell grows to fit the text. */
    baseUnderInset: "relative z-10 col-start-1 row-start-1",
    place: {
      "top-left": "absolute -left-3 -top-4 z-20 md:-left-8 md:-top-8",
      "top-right": "absolute -right-3 -top-4 z-20 md:-right-8 md:-top-8",
      "bottom-left": "absolute -bottom-5 -left-3 z-20 md:-bottom-8 md:-left-8",
      "bottom-right": "absolute -bottom-5 -right-3 z-20 md:-bottom-8 md:-right-8",
      center: "absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2",
      "left-overhang": "relative z-20 mx-4 -mt-12 md:absolute md:bottom-12 md:-left-16 md:mx-0 md:mt-0 md:max-w-[62%]",
      "right-overhang": "relative z-20 mx-4 -mt-12 md:absolute md:-right-16 md:bottom-12 md:mx-0 md:mt-0 md:max-w-[62%]",
      "bottom-overhang": "relative z-20 mx-4 -mt-14 md:mx-12 md:-mt-28",
      "top-overhang": "relative z-20 order-first mx-4 -mb-14 md:mx-12 md:-mb-28",
      inset: "relative z-20 col-start-1 row-start-1 flex flex-col justify-end self-stretch px-5 pt-28 pb-10 sm:px-10 md:px-16 md:pt-36 md:pb-16",
      "inset-middle": "relative z-20 col-start-1 row-start-1 flex flex-col justify-center self-stretch px-5 py-24 sm:px-10 md:px-16 md:py-28",
      offset: "pointer-events-none absolute inset-0 z-0 translate-x-3 translate-y-3 md:translate-x-5 md:translate-y-5",
      behind: "pointer-events-none absolute -right-4 -top-4 z-0 h-2/3 w-2/3 md:-right-8 md:-top-8",
    },
  },

  /* ---------- leaves ---------- */
  heading: "min-w-0 text-balance [overflow-wrap:break-word]",
  text: "min-w-0 text-pretty",
  label: "min-w-0",
  /** Label variant "rule": a short hairline before the text. */
  labelRule: "inline-flex items-center gap-3 before:h-px before:w-8 before:shrink-0 before:bg-current before:opacity-60",
  button: {
    base: "group inline-flex min-h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap font-(family-name:--font-body) text-[0.9375rem] font-semibold transition-[transform,background-color,color,opacity] duration-200 ease-out active:scale-[0.97]",
    primary: "rounded-(--btn-radius) bg-(--s-btn) px-6 py-3 text-(--s-on-btn) hover:opacity-90",
    secondary: "rounded-(--btn-radius) border border-(--s-line) px-6 py-3 text-(--s-fg) hover:border-current",
    link: "px-0 py-1.5 font-bold text-(--s-fg) underline decoration-(--s-line) decoration-1 underline-offset-[10px] hover:decoration-current",
    icon: "transition-transform duration-200 group-hover:translate-x-1",
  },
  figure: "min-w-0",
  figureFlow: "relative",
  imageShape: "overflow-hidden",
  image: "block h-full w-full object-cover transition-transform duration-500 ease-out",
  imageFill: "h-full",
  /** Image `text` = a small caption under the photo ("01 — The headland at half tide"). */
  caption: "mt-3 text-[0.8125rem] leading-snug text-(--s-muted)",
  scrimSide: "relative min-h-[36rem] *:absolute *:inset-0 after:pointer-events-none after:absolute after:inset-0 after:bg-linear-to-r after:from-black/80 after:via-black/50 after:to-black/10 md:min-h-[40rem]",
  scrim: "relative min-h-[36rem] *:absolute *:inset-0 after:pointer-events-none after:absolute after:inset-0 after:bg-linear-to-t after:from-black/75 after:via-black/35 after:to-black/5 md:min-h-[40rem]",
  placeholder: "relative flex h-full w-full items-end overflow-hidden bg-linear-135 from-(--c-primary) to-(--c-secondary)",
  placeholderIcon: "absolute inset-0 grid place-items-center text-(--c-on-primary) opacity-30",
  placeholderText: "relative m-3 max-w-[90%] truncate rounded-md bg-black/45 px-2 py-1 text-xs text-white",
  placeholderMin: "min-h-64",
  icon: {
    plain: "inline-flex shrink-0 text-(--s-accent)",
    boxed: "inline-grid size-12 shrink-0 place-items-center rounded-full bg-(--s-accent)/10 text-(--s-accent)",
  },
  badge: {
    base: "inline-flex items-center gap-2 font-(family-name:--font-body) font-semibold",
    pill: "rounded-full px-4 py-2 text-sm",
    circle: "size-28 flex-col justify-center rounded-full p-3 text-center text-sm leading-tight md:size-36 md:text-base",
    seal: "size-28 flex-col justify-center rounded-full border-2 border-dashed border-current p-4 text-center text-xs uppercase leading-tight tracking-[0.08em] md:size-36 md:text-sm",
    tag: "flex-row rounded-(--radius) px-5 py-4 text-left shadow-[0_14px_40px_-14px_color-mix(in_oklab,var(--c-text)_28%,transparent)]",
    tagTitle: "block font-(family-name:--font-heading) text-2xl leading-none tracking-[-0.02em] md:text-3xl",
    tagCaption: "mt-1.5 block text-[0.6875rem] font-bold uppercase leading-tight tracking-[0.14em] opacity-80",
    defaultSurface: "bg-(--c-primary) text-(--c-on-primary)",
  },
  quote: {
    base: "min-w-0",
    large: "",
    card: "rounded-(--radius) bg-(--s-fg)/5 p-6 md:p-8",
    mark: "mb-3 block font-(family-name:--font-heading) text-6xl leading-none text-(--s-accent)",
    text: "font-(family-name:--font-heading) text-[clamp(1.375rem,2.4vw,2.125rem)] leading-[1.3] tracking-[-0.01em]",
    textCard: "text-[1.0625rem] leading-[1.65]",
    caption: "mt-5 text-[0.9375rem] text-(--s-muted)",
    name: "font-semibold text-(--s-fg)",
  },
  list: {
    base: "flex min-w-0 flex-col gap-3",
    item: "flex items-start gap-3",
    marker: "mt-1 shrink-0 text-(--s-accent)",
    number: "mt-0.5 shrink-0 font-(family-name:--font-heading) text-(--s-accent) tabular-nums",
    dot: "mt-[0.6em] size-1.5 shrink-0 rounded-full bg-(--s-accent)",
  },
  rating: {
    base: "inline-flex gap-1 text-(--s-accent)",
    star: "fill-current",
  },
  divider: {
    line: "h-px w-full bg-(--s-line)",
    short: "h-0.5 w-16 bg-(--s-accent)",
  },
  shape: {
    base: "pointer-events-none",
    "dot-grid": "h-full min-h-32 w-full min-w-32 bg-[radial-gradient(var(--s-accent)_1.5px,transparent_1.6px)] bg-size-[18px_18px] opacity-50",
    "line-grid": "h-full min-h-32 w-full min-w-32 bg-[linear-gradient(var(--s-line)_1px,transparent_1px),linear-gradient(90deg,var(--s-line)_1px,transparent_1px)] bg-size-[32px_32px]",
    circle: "aspect-square w-full min-w-24 rounded-full bg-(--s-accent)/15",
    ring: "aspect-square w-full min-w-24 rounded-full border-2 border-(--s-accent)/40",
    arch: "h-full min-h-40 w-full rounded-t-full bg-(--s-accent)/12",
    bar: "h-3 w-full rounded-full bg-(--s-accent)",
    frame: "h-full w-full rounded-(--radius) border border-(--s-accent)/45",
    grain: "absolute inset-0 opacity-[0.07] mix-blend-multiply bg-[url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")]",
  },
  watermark: {
    base: "pointer-events-none absolute inset-x-0 top-1/2 -z-10 -translate-y-1/2 select-none overflow-hidden whitespace-nowrap font-(family-name:--font-heading) text-[clamp(5rem,19vw,17rem)] font-bold leading-none tracking-[-0.04em] before:content-[attr(data-text)]",
    start: "text-left",
    center: "text-center",
    end: "text-right",
    solid: "text-(--s-fg) opacity-[0.06]",
    outline: "text-transparent [-webkit-text-stroke:1.5px_var(--s-line)]",
  },
  marquee: {
    base: "group relative flex w-full min-w-0 self-stretch overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_8%,#000_92%,transparent)]",
    track: "flex shrink-0 items-center gap-12 pr-12 motion-safe:animate-[acfb-marquee_38s_linear_infinite] group-hover:[animation-play-state:paused]",
    item: "shrink-0 whitespace-nowrap font-(family-name:--font-heading) text-[clamp(1.75rem,4vw,3.5rem)] leading-none",
    outline: "text-transparent [-webkit-text-stroke:1px_var(--s-fg)]",
    sep: "size-2 shrink-0 rounded-full bg-(--s-accent)",
  },
  motionMask: "block overflow-hidden",
  motionMaskInner: "block",
} as const;

export type ClassMap = typeof CC;
