<?php
/**
 * "Designed" sections (Design Engine v2) — mirror of packages/sections/src/composed.tsx.
 * Same tree walk, same class map: inc/composed-classes.php is GENERATED from
 * packages/sections/src/composed-classes.ts (pnpm theme:build). Never write class strings here.
 *
 * ACF row: section_id, variant, background, name, role, container, pad,
 *   nodes_json (structure, hidden), content (repeater: node, kind, text, items, url, image, image_query).
 * Content rows override the matching node, so editors change words and photos, not layout.
 */

if (!defined('ABSPATH')) exit;

function acfb_cc(): array {
    static $cc = null;
    if ($cc === null) $cc = require __DIR__ . '/composed-classes.php';
    return $cc;
}

function acfb_tables(): array {
    static $t = null;
    if ($t === null) $t = require __DIR__ . '/design-tables.php';
    return $t;
}

/** Nodes from the row, with editor content applied. */
function acfb_composed_nodes(array $s): array {
    $nodes = json_decode((string) ($s['nodes_json'] ?? ''), true);
    if (!is_array($nodes)) return [];
    $content = [];
    foreach (is_array($s['content'] ?? null) ? $s['content'] : [] as $row) {
        if (!empty($row['node'])) $content[$row['node']] = $row;
    }
    foreach ($nodes as &$n) {
        $c = $content[$n['id'] ?? ''] ?? null;
        if (!$c) continue;
        if (isset($c['text']) && $c['text'] !== '') $n['text'] = $c['text'];
        if (!empty($c['items'])) $n['items'] = array_values(array_filter(array_map('trim', preg_split('/\r?\n/', (string) $c['items']))));
        if (!empty($c['url'])) $n['url'] = $c['url'];
        if (($n['type'] ?? '') === 'image') {
            $img = is_array($n['image'] ?? null) ? $n['image'] : [];
            $img['wp_id'] = is_array($c['image'] ?? null) ? (int) ($c['image']['ID'] ?? 0) : (int) ($c['image'] ?? 0);
            if (!empty($c['image_query'])) $img['query'] = $c['image_query'];
            $n['image'] = $img;
        }
    }
    unset($n);
    return $nodes;
}

/** Heading text with `*phrase*` set as the accent voice (same split as emphasis() in composed.tsx). Escapes everything. */
/** Phone numbers never break across lines in big type. Mirrors keepPhones in composed.tsx. Returns escaped HTML. */
function acfb_keep_phones(string $text): string {
    $parts = preg_split('/(\+?\(?\d[\d ().-]{6,}\d)/', $text, -1, PREG_SPLIT_DELIM_CAPTURE);
    $out = '';
    foreach ($parts as $i => $p) $out .= $i % 2 ? '<span class="' . esc_attr(acfb_cc()['nowrap']) . '">' . acfb_e($p) . '</span>' : acfb_e($p);
    return $out;
}

function acfb_emphasis(string $text): string {
    $parts = preg_split('/\*([^*]+)\*/', $text, -1, PREG_SPLIT_DELIM_CAPTURE);
    if (count($parts) === 1) return acfb_keep_phones($text);
    $cls = acfb_cc()['emphasis'];
    $out = '';
    foreach ($parts as $i => $p) $out .= $i % 2 ? '<em class="' . esc_attr($cls) . '">' . acfb_keep_phones($p) . '</em>' : acfb_keep_phones($p);
    return $out;
}

function acfb_children(array $nodes, ?string $id): array {
    return array_values(array_filter($nodes, fn ($n) => ($n['parent'] ?? null) === $id));
}

function acfb_node_by_id(array $nodes, ?string $id): ?array {
    foreach ($nodes as $n) if (($n['id'] ?? null) === $id) return $n;
    return null;
}

/** data-motion + stagger delay among animating siblings (same as motionProps()). */
function acfb_motion_attrs(array $n, array $w): string {
    $m = $n['motion'] ?? 'none';
    if ($m === 'none') return '';
    $sibs = array_values(array_filter(acfb_children($w['nodes'], $n['parent'] ?? null), fn ($s) => !empty($s['motion']) && $s['motion'] !== 'none' && $s['motion'] !== 'parallax-soft'));
    $i = 0;
    foreach ($sibs as $k => $s) if ($s['id'] === $n['id']) $i = $k;
    $delay = min($i, 6) * $w['stagger'];
    return ' data-motion="' . esc_attr($m) . '"' . ($delay ? ' style="--md:' . (int) $delay . 'ms"' : '');
}

function acfb_placement(array $n, array $w): string {
    $cc = acfb_cc();
    $parent = isset($n['parent']) ? acfb_node_by_id($w['nodes'], $n['parent']) : null;
    $out = [];
    if ($parent && ($parent['type'] ?? '') === 'grid') {
        if (empty($parent['cols'])) {
            if (!empty($n['span'])) $out[] = $cc['span'][(string) $n['span']] ?? '';
            if (!empty($n['start'])) $out[] = $cc['start'][(string) $n['start']] ?? '';
        }
        if (!empty($n['rowSpan'])) $out[] = $cc['rowSpan'][(string) $n['rowSpan']] ?? '';
    }
    if ($parent && ($parent['type'] ?? '') === 'layer') {
        if (!empty($n['place'])) $out[] = $cc['layer']['place'][$n['place']] ?? '';
        else {
            $base = null;
            foreach (acfb_children($w['nodes'], $parent['id']) as $k) if (empty($k['place'])) { $base = $k['id']; break; }
            if ($base === $n['id']) {
                $has_inset = (bool) array_filter(acfb_children($w['nodes'], $parent['id']), fn ($k) => in_array($k['place'] ?? '', ['inset', 'inset-middle'], true));
                $out[] = $has_inset ? $cc['layer']['baseUnderInset'] : $cc['layer']['baseChild'];
            }
        }
    }
    if (!empty($n['shift'])) $out[] = $cc['shift'][$n['shift']] ?? '';
    if (!empty($n['hide'])) $out[] = $cc['hide'][$n['hide']] ?? '';
    return acfb_cx(...$out);
}

function acfb_box(array $n): string {
    $cc = acfb_cc();
    return acfb_cx(
        !empty($n['surface']) ? $cc['surface'][$n['surface']] ?? '' : '',
        !empty($n['pad']) ? $cc['pad'][$n['pad']] ?? '' : '',
        !empty($n['radius']) ? $cc['radius'][$n['radius']] ?? '' : '',
        !empty($n['shadow']) ? $cc['shadow'][$n['shadow']] ?? '' : '',
        !empty($n['outline']) ? $cc['outline'] : '',
        !empty($n['width']) ? $cc['width'][$n['width']] ?? '' : ''
    );
}

function acfb_typo(array $n, string $size, string $font, string $tone = 'ink'): string {
    $cc = acfb_cc();
    $size = $n['size'] ?? $size;
    $font = $n['font'] ?? ($size === 'label' ? 'body' : $font);
    return acfb_cx(
        $cc['size'][$size] ?? '',
        $cc['font'][$font] ?? '',
        !empty($n['weight']) ? $cc['weight'][$n['weight']] ?? '' : '',
        !empty($n['italic']) ? $cc['italic'] : '',
        $cc['tone'][$n['tone'] ?? $tone] ?? '',
        !empty($n['align']) ? $cc['textAlign'][$n['align']] ?? '' : ''
    );
}

function acfb_render_children(string $id, array $w): void {
    foreach (acfb_children($w['nodes'], $id) as $k) acfb_render_node($k, $w);
}

/** Same rule as imageRadius() in composed.tsx. */
function acfb_image_radius(array $n): string {
    $r = $n['radius'] ?? 'mask';
    if ($r !== 'mask') return $r;
    $mask = acfb_tokens()['mask'] ?? '';
    $wideish = in_array($n['aspect'] ?? 'auto', ['landscape', 'wide', 'cinema', 'auto'], true);
    return $wideish && in_array($mask, ['arch', 'circle', 'pill'], true) ? 'soft' : 'mask';
}

function acfb_render_node(array $n, array $w): void {
    $cc = acfb_cc();
    $place = acfb_placement($n, $w);
    $m = acfb_motion_attrs($n, $w);
    $id = ' data-node="' . esc_attr($n['id']) . '"';
    $text = (string) ($n['text'] ?? '');
    $align = $n['align'] ?? null;
    $width = $n['width'] ?? null;

    switch ($n['type'] ?? '') {
        case 'stack':
            echo '<div' . $id . ' class="' . esc_attr(acfb_cx($cc['stack']['base'], $cc['gap'][$n['gap'] ?? 'md'], $align ? $cc['stack']['align'][$align] : '', ($align === 'center' && $width && $width !== 'full') ? $cc['stack']['selfCenter'] : '', !empty($n['justify']) ? $cc['justify'][$n['justify']] : '', acfb_box($n), $place)) . '"' . $m . '>';
            acfb_render_children($n['id'], $w);
            echo '</div>';
            return;
        case 'row':
            echo '<div' . $id . ' class="' . esc_attr(acfb_cx($cc['row']['base'], !empty($n['justify']) ? $cc['row']['full'] : '', $cc['gap'][$n['gap'] ?? 'sm'], $cc['row']['align'][$align ?? 'center'], !empty($n['justify']) ? $cc['justify'][$n['justify']] : '', acfb_box($n), $place)) . '"' . $m . '>';
            acfb_render_children($n['id'], $w);
            echo '</div>';
            return;
        case 'grid':
            $cols = !empty($n['cols']) ? $cc['grid']['cols'][(string) max(1, min(6, (int) $n['cols']))] : $cc['grid']['twelve'];
            echo '<div' . $id . ' class="' . esc_attr(acfb_cx($cc['grid']['base'], $cols, !empty($n['cols']) ? $cc['gap'][$n['gap'] ?? 'lg'] : $cc['gridGap'][$n['gap'] ?? 'lg'], $align ? $cc['grid']['alignItems'][$align] : '', acfb_box($n), $place)) . '"' . $m . '>';
            acfb_render_children($n['id'], $w);
            echo '</div>';
            return;
        case 'layer':
            echo '<div' . $id . ' class="' . esc_attr(acfb_cx($cc['layer']['base'], acfb_box($n), $place)) . '"' . $m . '>';
            acfb_render_children($n['id'], $w);
            echo '</div>';
            return;

        case 'heading':
            $size = $n['size'] ?? 'h2';
            $tag = $n['id'] === $w['h1'] ? 'h1' : (in_array($size, ['h3', 'lead', 'body'], true) ? 'h3' : 'h2');
            $cls = acfb_cx($cc['heading'], acfb_typo($n, 'h2', 'display'), $width ? $cc['width'][$width] : '', $place);
            $inner = ($n['motion'] ?? '') === 'mask-lines'
                ? '<span class="' . esc_attr($cc['motionMask']) . '"><span class="' . esc_attr($cc['motionMaskInner']) . '">' . acfb_emphasis($text) . '</span></span>'
                : acfb_emphasis($text);
            echo '<' . $tag . $id . ' class="' . esc_attr($cls) . '"' . $m . '>' . $inner . '</' . $tag . '>';
            return;
        case 'text':
            $tone = ($n['size'] ?? 'body') === 'lead' ? 'ink' : 'muted';
            echo '<p' . $id . ' class="' . esc_attr(acfb_cx($cc['text'], acfb_typo($n, 'body', 'body', $tone), $width ? $cc['width'][$width] : '', $place)) . '"' . $m . '>' . acfb_e($text) . '</p>';
            return;
        case 'label':
            echo '<p' . $id . ' class="' . esc_attr(acfb_cx($cc['label'], ($n['variant'] ?? '') === 'rule' ? $cc['labelRule'] : '', acfb_typo($n, 'label', 'body', 'accent'), $place)) . '"' . $m . '>' . acfb_e($text) . '</p>';
            return;
        case 'button':
            $v = in_array($n['variant'] ?? 'primary', ['primary', 'secondary', 'link'], true) ? ($n['variant'] ?? 'primary') : 'primary';
            $icon = $n['icon'] ?? ($v === 'link' ? 'arrow-right' : null);
            echo '<a' . $id . ' href="' . esc_url(acfb_url($n['url'] ?? '/')) . '" class="' . esc_attr(acfb_cx($cc['button']['base'], $cc['button'][$v], $place)) . '"' . $m . '>'
                . acfb_e($text) . ($icon ? acfb_icon($icon, 18, $cc['button']['icon']) : '') . '</a>';
            return;
        case 'image':
            acfb_render_image($n, $w, $place, $m);
            return;
        case 'icon':
            $v = ($n['variant'] ?? 'plain') === 'boxed' ? 'boxed' : 'plain';
            $sz = in_array($n['size'] ?? '', ['h1', 'h2'], true) ? 40 : (($n['size'] ?? '') === 'h3' ? 30 : 24);
            echo '<span' . $id . ' class="' . esc_attr(acfb_cx($cc['icon'][$v], !empty($n['tone']) ? $cc['tone'][$n['tone']] : '', $place)) . '"' . $m . '>' . acfb_icon($n['icon'] ?? 'check', $sz) . '</span>';
            return;
        case 'badge':
            $v = in_array($n['variant'] ?? 'pill', ['pill', 'circle', 'seal', 'tag'], true) ? ($n['variant'] ?? 'pill') : 'pill';
            $surface = !empty($n['surface']) ? $cc['surface'][$n['surface']] : $cc['badge']['defaultSurface'];
            $caption = (string) (($n['items'] ?? [])[0] ?? '');
            $body = $v === 'tag'
                ? '<span><span class="' . esc_attr($cc['badge']['tagTitle']) . '">' . acfb_e($text) . '</span>' . ($caption !== '' ? '<span class="' . esc_attr($cc['badge']['tagCaption']) . '">' . acfb_e($caption) . '</span>' : '') . '</span>'
                : '<span>' . acfb_e($text) . '</span>';
            echo '<div' . $id . ' class="' . esc_attr(acfb_cx($cc['badge']['base'], $cc['badge'][$v], $surface, !empty($n['shadow']) ? $cc['shadow'][$n['shadow']] : '', $place)) . '"' . $m . '>'
                . (!empty($n['icon']) ? acfb_icon($n['icon'], $v === 'pill' ? 16 : ($v === 'tag' ? 28 : 22)) : '')
                . $body . '</div>';
            return;
        case 'quote':
            $card = ($n['variant'] ?? '') === 'card';
            $items = $n['items'] ?? [];
            $name = $items[0] ?? '';
            $source = $items[1] ?? '';
            echo '<figure' . $id . ' class="' . esc_attr(acfb_cx($cc['quote']['base'], $card ? $cc['quote']['card'] : $cc['quote']['large'], $align ? $cc['textAlign'][$align] : '', $place)) . '"' . $m . '>';
            if (!$card) echo '<span aria-hidden="true" class="' . esc_attr($cc['quote']['mark']) . '">“</span>';
            echo '<blockquote class="' . esc_attr(acfb_cx($card ? $cc['quote']['textCard'] : $cc['quote']['text'])) . '">' . acfb_e($text) . '</blockquote>';
            if ($name) echo '<figcaption class="' . esc_attr($cc['quote']['caption']) . '"><span class="' . esc_attr($cc['quote']['name']) . '">' . acfb_e($name) . '</span>' . ($source ? ' · ' . acfb_e($source) : '') . '</figcaption>';
            echo '</figure>';
            return;
        case 'list':
            $v = in_array($n['variant'] ?? 'check', ['check', 'dot', 'number', 'plain'], true) ? ($n['variant'] ?? 'check') : 'check';
            $tag = $v === 'number' ? 'ol' : 'ul';
            echo '<' . $tag . $id . ' class="' . esc_attr(acfb_cx($cc['list']['base'], acfb_typo($n, 'body', 'body', 'ink'), $place)) . '"' . $m . '>';
            foreach (array_values($n['items'] ?? []) as $i => $item) {
                echo '<li class="' . esc_attr($cc['list']['item']) . '">';
                if ($v === 'check') echo acfb_icon($n['icon'] ?? 'check', 20, $cc['list']['marker']);
                if ($v === 'dot') echo '<span aria-hidden="true" class="' . esc_attr($cc['list']['dot']) . '"></span>';
                if ($v === 'number') echo '<span class="' . esc_attr($cc['list']['number']) . '">' . str_pad((string) ($i + 1), 2, '0', STR_PAD_LEFT) . '</span>';
                echo '<span>' . acfb_e($item) . '</span></li>';
            }
            echo '</' . $tag . '>';
            return;
        case 'rating':
            $r = max(1, min(5, (int) ($text ?: 5)));
            echo '<div' . $id . ' role="img" aria-label="' . $r . ' out of 5 stars" class="' . esc_attr(acfb_cx($cc['rating']['base'], $place)) . '"' . $m . '>';
            for ($i = 0; $i < $r; $i++) echo acfb_icon('star', 18, $cc['rating']['star']);
            echo '</div>';
            return;
        case 'divider':
            $v = ($n['variant'] ?? 'line') === 'short' ? 'short' : 'line';
            echo '<div' . $id . ' aria-hidden="true" class="' . esc_attr(acfb_cx($cc['divider'][$v], $place)) . '"' . $m . '></div>';
            return;
        case 'shape':
            $v = $n['variant'] ?? 'dot-grid';
            echo '<div' . $id . ' aria-hidden="true" class="' . esc_attr(acfb_cx($cc['shape']['base'], $cc['shape'][$v] ?? $cc['shape']['dot-grid'], $place)) . '"' . $m . '></div>';
            return;
        case 'watermark':
            echo '<div' . $id . ' aria-hidden="true" data-text="' . esc_attr($text) . '" class="' . esc_attr(acfb_cx($cc['watermark']['base'], $cc['watermark'][$align ?? 'center'], ($n['variant'] ?? '') === 'outline' ? $cc['watermark']['outline'] : $cc['watermark']['solid'], !empty($n['hide']) ? $cc['hide'][$n['hide']] : '')) . '"' . $m . '></div>';
            return;
        case 'marquee':
            $items = $n['items'] ?? [];
            $track = function (bool $hidden) use ($items, $n, $cc) {
                echo '<div class="' . esc_attr($cc['marquee']['track']) . '"' . ($hidden ? ' aria-hidden="true"' : '') . '>';
                foreach ($items as $it) echo '<span class="' . esc_attr(acfb_cx($cc['marquee']['item'], ($n['variant'] ?? '') === 'outline' ? $cc['marquee']['outline'] : '')) . '">' . acfb_e($it) . '</span>';
                if ($items) echo '<span aria-hidden="true" class="' . esc_attr($cc['marquee']['sep']) . '"></span>';
                echo '</div>';
            };
            echo '<div' . $id . ' class="' . esc_attr(acfb_cx($cc['marquee']['base'], $place)) . '"' . $m . '>';
            $track(false);
            $track(true);
            echo '</div>';
            return;
    }
}

function acfb_render_image(array $n, array $w, string $place, string $m): void {
    $cc = acfb_cc();
    $img = is_array($n['image'] ?? null) ? $n['image'] : [];
    $aspect = $n['aspect'] ?? 'auto';
    $auto = $aspect === 'auto';
    $shape = acfb_cx($cc['aspect'][$aspect] ?? '', $cc['radius'][acfb_image_radius($n)], !empty($n['shadow']) ? $cc['shadow'][$n['shadow']] : '', $cc['imageShape']);
    $wp_id = (int) ($img['wp_id'] ?? 0);
    if ($wp_id) {
        $alt = get_post_meta($wp_id, '_wp_attachment_image_alt', true) ?: (string) ($img['alt'] ?? '');
        $inner = '<img src="' . esc_url(wp_get_attachment_image_url($wp_id, 'large')) . '" alt="' . esc_attr($alt) . '" loading="lazy" class="' . esc_attr($cc['image']) . '"/>';
    } else {
        $label = (string) ($img['query'] ?? ($img['alt'] ?? 'image'));
        $inner = '<div role="img" aria-label="' . esc_attr((string) ($img['alt'] ?? 'Image')) . '" class="' . esc_attr(acfb_cx($cc['placeholder'], $auto ? $cc['placeholderMin'] : '')) . '">'
            . '<div class="' . esc_attr($cc['placeholderIcon']) . '">' . acfb_icon('image', 48) . '</div>'
            . '<div class="' . esc_attr($cc['placeholderText']) . '">Photo: ' . acfb_e($label) . '</div></div>';
    }
    echo '<figure data-node="' . esc_attr($n['id']) . '" class="' . esc_attr(acfb_cx($cc['figure'], empty($n['place']) ? $cc['figureFlow'] : '', !empty($n['width']) ? $cc['width'][$n['width']] : '', $auto ? $cc['imageFill'] : '', $place)) . '"' . $m . '>'
        . '<div class="' . esc_attr(acfb_cx($shape, $auto ? $cc['imageFill'] : '', ($n['variant'] ?? '') === 'scrim' ? $cc['scrim'] : '', ($n['variant'] ?? '') === 'scrim-side' ? $cc['scrimSide'] : '')) . '">' . $inner . '</div>'
        . ((string) ($n['text'] ?? '') !== '' && !in_array($n['variant'] ?? '', ['scrim', 'scrim-side'], true) ? '<figcaption class="' . esc_attr($cc['caption']) . '">' . acfb_e((string) $n['text']) . '</figcaption>' : '')
        . '</figure>';
}

/** Flexible Content layout "composed". */
function acfb_section_composed(array $s): void {
    $cc = acfb_cc();
    $nodes = acfb_composed_nodes($s);
    if (!$nodes) return;
    $h1 = null;
    if (($s['role'] ?? '') === 'hero') {
        foreach ($nodes as $n) if (($n['type'] ?? '') === 'heading') { $h1 = $n['id']; break; }
    }
    $motion = acfb_tokens()['motion'] ?? 'calm';
    $w = ['nodes' => $nodes, 'h1' => $h1, 'stagger' => (int) (acfb_tables()['motion'][$motion]['stagger'] ?? 70)];
    $surface = $cc['sectionBg'][$s['background'] ?? 'background'] ?? 'bg';
    $container = $s['container'] ?? 'contained';
    $pad = $s['pad'] ?? 'lg';
    echo '<section data-section-id="' . esc_attr($s['section_id'] ?? '') . '" data-section-type="composed" class="' . esc_attr(acfb_cx($cc['section']['base'], $cc['surface'][$surface], $cc['section']['pad'][$pad] ?? '')) . '">';
    echo '<div class="' . esc_attr($cc['section']['container'][$container] ?? $cc['section']['container']['contained']) . '">';
    echo '<div class="' . esc_attr($cc['section']['root']) . '">';
    foreach (acfb_children($nodes, null) as $n) acfb_render_node($n, $w);
    echo '</div></div></section>';
}
