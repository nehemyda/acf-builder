<?php
/**
 * Helpers mirroring packages/sections/src/primitives.tsx.
 * Class strings must stay literal so Tailwind can find them.
 */

if (!defined('ABSPATH')) exit;

function acfb_cx(...$classes): string {
    return implode(' ', array_filter($classes, fn ($c) => is_string($c) && $c !== ''));
}

/* ---------- Tokens ---------- */

function acfb_tokens(): array {
    static $t = null;
    if ($t !== null) return $t;
    $d = function_exists('get_field') ? (get_field('acfb_design', 'option') ?: []) : [];
    $c = $d['colors'] ?? [];
    $t = [
        'colors' => [
            'primary' => $c['primary'] ?? '#2B4EFF', 'primaryContrast' => $c['primary_contrast'] ?? '#FFFFFF',
            'secondary' => $c['secondary'] ?? '#7FD1C7', 'accent' => $c['accent'] ?? '#F2B544',
            'background' => $c['background'] ?? '#FFFFFF', 'surface' => $c['surface'] ?? '#F5F8FA',
            'text' => $c['text'] ?? '#14262E', 'textMuted' => $c['text_muted'] ?? '#4F6470', 'border' => $c['border'] ?? '#DCE7EA',
            'dark' => $c['dark'] ?? '', 'onDark' => $c['on_dark'] ?? '', 'accentOnDark' => $c['accent_on_dark'] ?? '',
            'button' => $c['button'] ?? '', 'onButton' => $c['on_button'] ?? '',
        ],
        'fonts' => ['heading' => $d['fonts']['heading'] ?? 'Inter', 'body' => $d['fonts']['body'] ?? 'Inter', 'accent' => $d['fonts']['accent'] ?? ''],
        'radius' => $d['radius'] ?? 'md',
        'spacing' => $d['spacing'] ?? 'comfortable',
        'buttonStyle' => $d['button_style'] ?? 'solid',
        'imageStyle' => $d['image_style'] ?? 'rounded',
        'displayWeight' => $d['display_weight'] ?? '',
        'displayCase' => $d['display_case'] ?? '',
        'mask' => $d['mask'] ?? '',
        'motion' => $d['motion'] ?? '',
    ];
    return $t;
}

/** Same variables as tokensToCssVars() in packages/sections/src/tokens.ts (tables: inc/design-tables.php, generated). */
function acfb_css_vars(): string {
    $t = acfb_tokens();
    $c = $t['colors'];
    $tables = require __DIR__ . '/design-tables.php';
    $radius = $tables['radius'][$t['radius']] ?? '10px';
    $space = ['compact' => '3.5rem', 'comfortable' => '5rem', 'spacious' => '7rem'][$t['spacing']] ?? '5rem';
    $mask = $t['mask'] && isset($tables['masks'][$t['mask']]) ? $tables['masks'][$t['mask']] : ['r' => 'var(--radius)', 'clip' => 'none'];
    $motion = $tables['motion'][$t['motion'] ?: 'calm'] ?? $tables['motion']['calm'];
    $sp = $tables['sectionSpace'][$t['spacing']] ?? $tables['sectionSpace']['comfortable'];
    $pill = $t['buttonStyle'] === 'pill' || in_array($t['mask'], ['pill', 'arch', 'circle'], true);
    $vars = [
        '--c-primary' => $c['primary'], '--c-on-primary' => $c['primaryContrast'], '--c-secondary' => $c['secondary'],
        '--c-btn' => $c['button'] ?: $c['primary'], '--c-on-btn' => $c['onButton'] ?: $c['primaryContrast'],
        '--c-accent' => $c['accent'], '--c-bg' => $c['background'], '--c-surface' => $c['surface'], '--c-text' => $c['text'],
        '--c-muted' => $c['textMuted'], '--c-border' => $c['border'],
        '--c-dark' => $c['dark'] ?: $c['text'],
        '--c-on-dark' => $c['onDark'] ?: $c['background'],
        '--c-accent-on-dark' => $c['accentOnDark'] ?: ($c['onDark'] ?: $c['background']),
        '--c-tint' => 'color-mix(in oklab, ' . $c['primary'] . ' 8%, ' . $c['background'] . ')',
        '--font-heading' => '"' . $t['fonts']['heading'] . '", ui-sans-serif, system-ui, sans-serif',
        '--font-body' => '"' . $t['fonts']['body'] . '", ui-sans-serif, system-ui, sans-serif',
        '--font-accent' => '"' . ($t['fonts']['accent'] ?: $t['fonts']['heading']) . '", ui-serif, Georgia, serif',
        '--display-weight' => $t['displayWeight'] ?: '700',
        '--display-case' => $t['displayCase'] === 'upper' ? 'uppercase' : 'none',
        '--radius' => $radius,
        '--btn-radius' => $pill ? '999px' : (in_array($t['mask'], ['sharp', 'cut'], true) ? '2px' : ($tables['btnRadius'][$t['radius']] ?? '6px')),
        '--mask-r' => $mask['r'],
        '--mask-clip' => $mask['clip'],
        '--sp-section' => $space,
        '--sp-xs' => $sp['xs'], '--sp-sm' => $sp['sm'], '--sp-md' => $sp['md'], '--sp-lg' => $sp['lg'], '--sp-xl' => $sp['xl'],
        '--m-dur' => $motion['dur'],
        '--m-dist' => $motion['dist'],
    ];
    $out = '';
    foreach ($vars as $k => $v) $out .= $k . ':' . preg_replace('/[;{}<>]/', '', (string) $v) . ';';
    return $out;
}

/** Same URL as googleFontsUrl() in packages/design-spec/src/fonts.ts: only weights each family has. */
function acfb_google_fonts_url(array $fonts): string {
    $meta = (require __DIR__ . '/design-tables.php')['fonts'];
    $q = [];
    foreach (array_unique($fonts) as $f) {
        $m = $meta[$f] ?? ['w' => [400, 700], 'i' => false];
        $name = str_replace('%20', '+', rawurlencode($f));
        if (empty($m['i'])) {
            $q[] = 'family=' . $name . ':wght@' . implode(';', $m['w']);
        } else {
            $tuples = array_merge(array_map(fn ($w) => '0,' . $w, $m['w']), ['1,400']);
            $q[] = 'family=' . $name . ':ital,wght@' . implode(';', $tuples);
        }
    }
    return 'https://fonts.googleapis.com/css2?' . implode('&', $q) . '&display=swap';
}

/** Same rule as pageAllowsOverlay() in packages/sections/src/render.tsx. */
function acfb_page_allows_overlay(): bool {
    if (!function_exists('get_field') || !is_singular()) return false;
    $rows = get_field('page_sections') ?: [];
    $first = $rows[0] ?? null;
    if (!$first) return false;
    $layout = $first['acf_fc_layout'] ?? '';
    if ($layout === 'hero') return ($first['variant'] ?? '') === 'full-bg-image';
    if ($layout === 'composed') {
        if (in_array($first['background'] ?? '', ['dark', 'primary'], true)) return true;
        foreach (json_decode((string) ($first['nodes_json'] ?? ''), true) ?: [] as $n) {
            if (($n['type'] ?? '') === 'image' && in_array($n['variant'] ?? '', ['scrim', 'scrim-side'], true)) return true;
        }
    }
    return false;
}

/* ---------- Links ---------- */

/** "/" and "/slug" are site pages; tel:, mailto:, http(s) pass through. */
function acfb_url(?string $url): string {
    $url = trim((string) $url);
    if ($url === '' || $url === '/' || $url === '#') return home_url('/');
    if (preg_match('#^/([a-z0-9-]+)/?$#', $url, $m)) return $m[1] === 'home' ? home_url('/') : home_url('/' . $m[1] . '/');
    return $url;
}

function acfb_tel(string $phone): string {
    return 'tel:' . preg_replace('/[^+\d]/', '', $phone);
}

/* ---------- Background helpers ---------- */

function acfb_bg_class(string $bg): string {
    return [
        'background' => 'bg-(--c-bg) text-(--c-text)',
        'surface' => 'bg-(--c-surface) text-(--c-text)',
        'primary' => 'bg-(--c-primary) text-(--c-on-primary)',
        'dark' => 'bg-(--c-dark) text-(--c-on-dark)',
    ][$bg] ?? 'bg-(--c-bg) text-(--c-text)';
}
/** Same rule as muted() in primitives.tsx: full-strength text on the primary color (WCAG AA). */
function acfb_muted(string $bg): string {
    if ($bg === 'background' || $bg === 'surface') return 'text-(--c-muted)';
    return $bg === 'dark' ? 'opacity-80' : '';
}
function acfb_on_color(string $bg): bool {
    return $bg === 'primary' || $bg === 'dark';
}

/* ---------- Layout primitives ---------- */

function acfb_section_open(string $id, string $type, string $bg, string $class = ''): void {
    printf('<section data-section-id="%s" data-section-type="%s" class="%s">', esc_attr($id), esc_attr($type), esc_attr(acfb_cx('relative py-(--sp-section)', acfb_bg_class($bg), $class)));
}

function acfb_container_class(string $class = '', bool $narrow = false): string {
    return acfb_cx('mx-auto w-full px-5 sm:px-8', $narrow ? 'max-w-3xl' : 'max-w-6xl', $class);
}

function acfb_eyebrow(?string $text, string $bg): void {
    if (!$text) return;
    printf('<div class="%s">%s</div>', esc_attr(acfb_cx('mb-3 text-sm font-semibold uppercase tracking-wider', $bg === 'dark' ? 'opacity-90' : ($bg === 'primary' ? '' : 'text-(--c-primary)'))), esc_html($text));
}

function acfb_h2(?string $text, string $class = ''): void {
    if (!$text) return;
    printf('<h2 class="%s">%s</h2>', esc_attr(acfb_cx('font-(family-name:--font-heading) text-3xl font-bold leading-tight tracking-tight sm:text-4xl', $class)), esc_html($text));
}

function acfb_h3(?string $text, string $class = ''): void {
    printf('<h3 class="%s">%s</h3>', esc_attr(acfb_cx('font-(family-name:--font-heading) text-lg font-semibold leading-snug', $class)), esc_html((string) $text));
}

function acfb_section_head(?string $title, ?string $intro, string $bg, bool $center = true): void {
    if (!$title && !$intro) return;
    echo '<div class="' . esc_attr(acfb_cx('mb-10 max-w-2xl', $center ? 'mx-auto text-center' : '')) . '">';
    acfb_h2($title);
    if ($intro) printf('<p class="%s">%s</p>', esc_attr(acfb_cx('mt-4 text-lg', acfb_muted($bg))), esc_html($intro));
    echo '</div>';
}

function acfb_button($cta, string $bg, string $kind = 'primary'): void {
    if (!is_array($cta) || empty($cta['label'])) return;
    $style = acfb_tokens()['buttonStyle'];
    $base = 'inline-flex items-center justify-center whitespace-nowrap rounded-(--btn-radius) px-6 py-3 text-[0.9375rem] font-semibold transition-opacity hover:opacity-90';
    if ($kind === 'primary') {
        if (acfb_on_color($bg)) $cls = 'bg-(--c-bg) text-(--c-text)';
        else $cls = $style === 'outline' ? 'border-2 border-(--c-primary) text-(--c-primary)' : 'bg-(--c-btn) text-(--c-on-btn)';
    } else {
        $cls = acfb_on_color($bg) ? 'border-2 border-current' : 'border-2 border-(--c-border) text-(--c-text) bg-transparent';
    }
    printf('<a href="%s" class="%s">%s</a>', esc_url(acfb_url($cta['url'] ?? '/')), esc_attr(acfb_cx($base, $cls)), esc_html($cta['label']));
}

function acfb_image_class(): string {
    $s = acfb_tokens()['imageStyle'];
    return $s === 'square' ? '' : ($s === 'soft-shadow' ? 'rounded-(--radius) shadow-xl' : 'rounded-(--radius)');
}

/**
 * Uploaded image, or the same branded placeholder the preview shows until a
 * photo is added. $query is the stock-photo search / alt text.
 */
function acfb_img($image_id, ?string $query, string $class = '', string $aspect = 'aspect-[4/3]'): void {
    $cls = acfb_cx('w-full overflow-hidden', $aspect, acfb_image_class(), $class);
    $id = is_array($image_id) ? ($image_id['ID'] ?? 0) : (int) $image_id;
    if ($id) {
        $src = wp_get_attachment_image_url($id, 'large');
        $alt = get_post_meta($id, '_wp_attachment_image_alt', true) ?: (string) $query;
        printf('<img src="%s" alt="%s" class="%s" loading="lazy"/>', esc_url($src), esc_attr($alt), esc_attr(acfb_cx($cls, 'object-cover')));
        return;
    }
    $label = $query ?: 'image';
    // Plain concatenation (not printf) so Tailwind sees the literal "max-w-[90%]" class.
    echo '<div role="img" aria-label="' . esc_attr($label) . '" class="' . esc_attr(acfb_cx($cls, 'relative flex items-end bg-linear-135 from-(--c-primary) to-(--c-secondary)')) . '">'
        . '<div class="absolute inset-0 grid place-items-center opacity-30 text-(--c-on-primary)">' . acfb_icon('image', 48) . '</div>'
        . '<div class="relative m-3 max-w-[90%] truncate rounded-md bg-black/45 px-2 py-1 text-xs text-white">Photo: ' . esc_html($label) . '</div>'
        . '</div>';
}

/** Inline Lucide icon (inc/icons.php is generated from lucide-react). */
function acfb_icon(?string $name, int $size = 22, string $class = '', bool $filled = false): string {
    static $icons = null;
    if ($icons === null) $icons = require __DIR__ . '/icons.php';
    $svg = $icons[$name] ?? $icons['check'];
    $svg = str_replace(['width="24"', 'height="24"'], ['width="' . $size . '"', 'height="' . $size . '"'], $svg);
    if ($filled) $svg = str_replace('fill="none"', 'fill="currentColor"', $svg);
    if ($class) $svg = preg_replace('/class="([^"]*)"/', 'class="$1 ' . esc_attr($class) . '"', $svg, 1);
    return $svg;
}

/** Section text with [[NEEDS CONTENT: …]] shown as-is (same as the preview). */
function acfb_e(?string $s): string {
    return esc_html((string) $s);
}
