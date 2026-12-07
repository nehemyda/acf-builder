/**
 * Renders a "composed" section (Design Engine v2) from its flat node list.
 * Mirror: wordpress/starter-theme/inc/composed.php — same tree walk, same CC entries.
 * Only join entries from CC (composed-classes.ts); never invent class strings here.
 */
import { Fragment, type CSSProperties, type ReactNode } from "react";
import { ImageIcon, Star } from "lucide-react";
import { childrenOf, isInsetPlace, isScrim, type ComposedNode, type Section } from "@acfb/design-spec";
import { CC } from "./composed-classes";
import { cx, Icon, type RenderCtx } from "./primitives";
import { MOTION } from "./tokens";

type Composed = Section<"composed">;

interface Walk {
  nodes: ComposedNode[];
  ctx: RenderCtx;
  /** Id of the heading rendered as <h1> (first heading of a hero), if any. */
  h1: string | null;
  stagger: number;
}

/** Motion attributes: data-motion + a stagger delay by position among siblings that animate. */
function motionProps(n: ComposedNode, w: Walk): { "data-motion"?: string; style?: CSSProperties } {
  if (!n.motion || n.motion === "none") return {};
  const sibs = childrenOf(w.nodes, n.parent).filter((s) => s.motion && s.motion !== "none" && s.motion !== "parallax-soft");
  const i = Math.max(0, sibs.findIndex((s) => s.id === n.id));
  const delay = Math.min(i, 6) * w.stagger;
  return { "data-motion": n.motion, ...(delay ? { style: { "--md": `${delay}ms` } as CSSProperties } : {}) };
}

/** Placement classes a node gets from its parent (grid span/start, layer place, shift, hide). */
function placement(n: ComposedNode, w: Walk): string {
  const parent = n.parent ? w.nodes.find((p) => p.id === n.parent) : undefined;
  const out: string[] = [];
  if (parent?.type === "grid") {
    if (!parent.cols) {
      if (n.span) out.push(CC.span[String(n.span) as keyof typeof CC.span]);
      if (n.start) out.push(CC.start[String(n.start) as keyof typeof CC.start]);
    }
    if (n.rowSpan) out.push(CC.rowSpan[String(n.rowSpan) as keyof typeof CC.rowSpan]);
  }
  if (parent?.type === "layer") {
    if (n.place) out.push(CC.layer.place[n.place]);
    else if (childrenOf(w.nodes, parent.id).find((k) => !k.place)?.id === n.id) {
      out.push(childrenOf(w.nodes, parent.id).some((k) => isInsetPlace(k.place)) ? CC.layer.baseUnderInset : CC.layer.baseChild);
    }
  }
  if (n.shift) out.push(CC.shift[n.shift]);
  if (n.hide) out.push(CC.hide[n.hide]);
  return cx(...out);
}

/** Box styling shared by containers and some leaves. */
function box(n: ComposedNode): string {
  return cx(
    n.surface && CC.surface[n.surface],
    n.pad && CC.pad[n.pad],
    n.radius && CC.radius[n.radius],
    n.shadow && CC.shadow[n.shadow],
    n.outline && CC.outline,
    n.width && CC.width[n.width],
  );
}

/** Heading text with `*phrase*` set as the accent voice (same split as acfb_emphasis() in composed.php). */
/** Phone numbers never break across lines in big type ("(207)" / "555-0142"). Mirrors acfb_keep_phones. */
const PHONE = /(\+?\(?\d[\d ().-]{6,}\d)/;
function keepPhones(text: string, key: number | string = 0): ReactNode {
  const parts = text.split(PHONE);
  if (parts.length === 1) return text;
  return parts.map((p, i) => (i % 2 ? <span key={`${key}-${i}`} className={CC.nowrap}>{p}</span> : p));
}

export function emphasis(text: string): ReactNode {
  const parts = text.split(/\*([^*]+)\*/);
  if (parts.length === 1) return keepPhones(text);
  return parts.map((p, i) => (i % 2 ? <em key={i} className={CC.emphasis}>{keepPhones(p, i)}</em> : <Fragment key={i}>{keepPhones(p, i)}</Fragment>));
}

function typo(n: ComposedNode, defaults: { size: keyof typeof CC.size; font: "display" | "body"; tone?: keyof typeof CC.tone }): string {
  const size = n.size ?? defaults.size;
  const font = n.font ?? (size === "label" ? "body" : defaults.font);
  return cx(
    CC.size[size],
    CC.font[font],
    n.weight && CC.weight[n.weight],
    n.italic && CC.italic,
    CC.tone[n.tone ?? defaults.tone ?? "ink"],
    n.align && CC.textAlign[n.align],
  );
}

function renderChildren(id: string, w: Walk): ReactNode {
  return childrenOf(w.nodes, id).map((k) => <NodeView key={k.id} n={k} w={w} />);
}

function NodeView({ n, w }: { n: ComposedNode; w: Walk }): ReactNode {
  const place = placement(n, w);
  const m = motionProps(n, w);
  switch (n.type) {
    case "stack":
      return (
        <div data-node={n.id} className={cx(CC.stack.base, CC.gap[n.gap ?? "md"], n.align && CC.stack.align[n.align], n.align === "center" && n.width && n.width !== "full" && CC.stack.selfCenter, n.justify && CC.justify[n.justify], box(n), place)} {...m}>
          {renderChildren(n.id, w)}
        </div>
      );
    case "row":
      return (
        <div data-node={n.id} className={cx(CC.row.base, n.justify && CC.row.full, CC.gap[n.gap ?? "sm"], CC.row.align[n.align ?? "center"], n.justify && CC.justify[n.justify], box(n), place)} {...m}>
          {renderChildren(n.id, w)}
        </div>
      );
    case "grid":
      return (
        <div
          data-node={n.id}
          className={cx(
            CC.grid.base,
            n.cols ? CC.grid.cols[String(Math.min(6, Math.max(1, n.cols))) as keyof typeof CC.grid.cols] : CC.grid.twelve,
            n.cols ? CC.gap[n.gap ?? "lg"] : CC.gridGap[n.gap ?? "lg"],
            n.align && CC.grid.alignItems[n.align],
            box(n),
            place,
          )}
          {...m}
        >
          {renderChildren(n.id, w)}
        </div>
      );
    case "layer":
      return (
        <div data-node={n.id} className={cx(CC.layer.base, box(n), place)} {...m}>
          {renderChildren(n.id, w)}
        </div>
      );

    case "heading": {
      const Tag = n.id === w.h1 ? "h1" : n.size === "h3" || n.size === "lead" || n.size === "body" ? "h3" : "h2";
      const cls = cx(CC.heading, typo(n, { size: "h2", font: "display" }), n.width && CC.width[n.width], place);
      if (n.motion === "mask-lines") {
        return (
          <Tag data-node={n.id} className={cls} {...m}>
            <span className={CC.motionMask}>
              <span className={CC.motionMaskInner}>{emphasis(n.text ?? "")}</span>
            </span>
          </Tag>
        );
      }
      return (
        <Tag data-node={n.id} className={cls} {...m}>
          {emphasis(n.text ?? "")}
        </Tag>
      );
    }
    case "text":
      return (
        <p data-node={n.id} className={cx(CC.text, typo(n, { size: "body", font: "body", tone: n.size === "lead" ? "ink" : "muted" }), n.width && CC.width[n.width], place)} {...m}>
          {n.text}
        </p>
      );
    case "label":
      return (
        <p data-node={n.id} className={cx(CC.label, n.variant === "rule" && CC.labelRule, typo(n, { size: "label", font: "body", tone: "accent" }), place)} {...m}>
          {n.text}
        </p>
      );
    case "button": {
      const v = (n.variant ?? "primary") as "primary" | "secondary" | "link";
      const icon = n.icon ?? (v === "link" ? "arrow-right" : undefined);
      return (
        <a data-node={n.id} href={w.ctx.href(n.url ?? "/")} className={cx(CC.button.base, CC.button[v], place)} {...m}>
          {n.text}
          {icon && <Icon name={icon} size={18} className={CC.button.icon} />}
        </a>
      );
    }
    case "image":
      return <ImageNode n={n} w={w} place={place} m={m} />;
    case "icon":
      return (
        <span data-node={n.id} className={cx(CC.icon[(n.variant ?? "plain") as "plain" | "boxed"], n.tone && CC.tone[n.tone], place)} {...m}>
          <Icon name={n.icon} size={n.size === "h2" || n.size === "h1" ? 40 : n.size === "h3" ? 30 : 24} />
        </span>
      );
    case "badge": {
      const v = (n.variant ?? "pill") as "pill" | "circle" | "seal" | "tag";
      return (
        <div data-node={n.id} className={cx(CC.badge.base, CC.badge[v], n.surface ? CC.surface[n.surface] : CC.badge.defaultSurface, n.shadow && CC.shadow[n.shadow], place)} {...m}>
          {n.icon && <Icon name={n.icon} size={v === "pill" ? 16 : v === "tag" ? 28 : 22} />}
          {v === "tag" ? (
            <span>
              <span className={CC.badge.tagTitle}>{n.text}</span>
              {n.items?.[0] && <span className={CC.badge.tagCaption}>{n.items[0]}</span>}
            </span>
          ) : (
            <span>{n.text}</span>
          )}
        </div>
      );
    }
    case "quote": {
      const card = n.variant === "card";
      const [name, source] = n.items ?? [];
      return (
        <figure data-node={n.id} className={cx(CC.quote.base, card ? CC.quote.card : CC.quote.large, n.align && CC.textAlign[n.align], place)} {...m}>
          {!card && (
            <span aria-hidden className={CC.quote.mark}>
              “
            </span>
          )}
          <blockquote className={cx(card ? CC.quote.textCard : CC.quote.text)}>{n.text}</blockquote>
          {name && (
            <figcaption className={CC.quote.caption}>
              <span className={CC.quote.name}>{name}</span>
              {source ? ` · ${source}` : ""}
            </figcaption>
          )}
        </figure>
      );
    }
    case "list": {
      const v = (n.variant ?? "check") as "check" | "dot" | "number" | "plain";
      const Tag = v === "number" ? "ol" : "ul";
      return (
        <Tag data-node={n.id} className={cx(CC.list.base, typo(n, { size: "body", font: "body", tone: "ink" }), place)} {...m}>
          {(n.items ?? []).map((item, i) => (
            <li key={i} className={CC.list.item}>
              {v === "check" && <Icon name={n.icon ?? "check"} size={20} className={CC.list.marker} />}
              {v === "dot" && <span aria-hidden className={CC.list.dot} />}
              {v === "number" && <span className={CC.list.number}>{String(i + 1).padStart(2, "0")}</span>}
              <span>{item}</span>
            </li>
          ))}
        </Tag>
      );
    }
    case "rating": {
      const r = Number(n.text ?? 5);
      return (
        <div data-node={n.id} role="img" aria-label={`${r} out of 5 stars`} className={cx(CC.rating.base, place)} {...m}>
          {Array.from({ length: r }, (_, i) => (
            <Star key={i} size={18} className={CC.rating.star} aria-hidden />
          ))}
        </div>
      );
    }
    case "divider":
      return <div data-node={n.id} aria-hidden className={cx(CC.divider[(n.variant ?? "line") as "line" | "short"], place)} {...m} />;
    case "shape":
      return <div data-node={n.id} aria-hidden className={cx(CC.shape.base, CC.shape[(n.variant ?? "dot-grid") as keyof typeof CC.shape], place)} {...m} />;
    case "watermark":
      return (
        <div
          data-node={n.id}
          aria-hidden
          data-text={n.text}
          className={cx(CC.watermark.base, CC.watermark[n.align ?? "center"], n.variant === "outline" ? CC.watermark.outline : CC.watermark.solid, n.hide && CC.hide[n.hide])}
          {...m}
        />
      );
    case "marquee": {
      const items = n.items ?? [];
      const track = (hidden: boolean) => (
        <div className={CC.marquee.track} aria-hidden={hidden || undefined}>
          {items.map((it, i) => (
            <span key={i} className={cx(CC.marquee.item, n.variant === "outline" && CC.marquee.outline)}>
              {it}
            </span>
          ))}
          {items.length > 0 && <span aria-hidden className={CC.marquee.sep} />}
        </div>
      );
      return (
        <div data-node={n.id} className={cx(CC.marquee.base, place)} {...m}>
          {track(false)}
          {track(true)}
        </div>
      );
    }
  }
}

/** Arch/circle/pill masks only suit portrait-ish images; wide crops fall back to the soft radius. */
export function imageRadius(n: ComposedNode, mask: string | undefined): keyof typeof CC.radius {
  const r = n.radius ?? "mask";
  if (r !== "mask") return r;
  const wideish = ["landscape", "wide", "cinema", "auto"].includes(n.aspect ?? "auto");
  return wideish && (mask === "arch" || mask === "circle" || mask === "pill") ? "soft" : "mask";
}

function ImageNode({ n, w, place, m }: { n: ComposedNode; w: Walk; place: string; m: ReturnType<typeof motionProps> }) {
  const img = n.image;
  const shape = cx(CC.aspect[n.aspect ?? "auto"], CC.radius[imageRadius(n, w.ctx.tokens.mask)], n.shadow && CC.shadow[n.shadow], CC.imageShape);
  const inner = img?.assetId ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={w.ctx.assetUrl(img.assetId)} alt={img.alt} loading="lazy" className={CC.image} />
  ) : (
    <div role="img" aria-label={img?.alt ?? "Image"} className={cx(CC.placeholder, (n.aspect ?? "auto") === "auto" && CC.placeholderMin)}>
      <div className={CC.placeholderIcon}>
        <ImageIcon size={48} />
      </div>
      <div className={CC.placeholderText}>Photo: {img?.query ?? img?.alt ?? "image"}</div>
    </div>
  );
  return (
    <figure data-node={n.id} className={cx(CC.figure, !n.place && CC.figureFlow, n.width && CC.width[n.width], (n.aspect ?? "auto") === "auto" && CC.imageFill, place)} {...m}>
      <div className={cx(shape, (n.aspect ?? "auto") === "auto" && CC.imageFill, n.variant === "scrim" && CC.scrim, n.variant === "scrim-side" && CC.scrimSide)}>{inner}</div>
      {n.text && !isScrim(n.variant) && <figcaption className={CC.caption}>{n.text}</figcaption>}
    </figure>
  );
}

/** Which heading becomes the page's <h1>: the first heading of a hero section. */
export function h1For(s: Composed): string | null {
  if (s.fields.role !== "hero") return null;
  return s.fields.nodes.find((n) => n.type === "heading")?.id ?? null;
}

export function ComposedSection({ s, ctx }: { s: Composed; ctx: RenderCtx }) {
  const f = s.fields;
  const surface = CC.sectionBg[s.background];
  const w: Walk = { nodes: f.nodes, ctx, h1: h1For(s), stagger: MOTION[ctx.tokens.motion ?? "calm"].stagger };
  return (
    <section data-section-id={s.id} data-section-type="composed" className={cx(CC.section.base, CC.surface[surface], CC.section.pad[f.pad])}>
      <div className={CC.section.container[f.container]}>
        <div className={CC.section.root}>
          {childrenOf(f.nodes, null).map((n) => (
            <NodeView key={n.id} n={n} w={w} />
          ))}
        </div>
      </div>
    </section>
  );
}
