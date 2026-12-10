<?php
/**
 * Section templates — one-to-one with packages/sections/src/sections-{a,b}.tsx.
 * Each function receives one Flexible Content row ($s) as returned by get_field():
 *   ['acf_fc_layout' => type, 'section_id', 'variant', 'background', ...fields (snake_case)]
 * If you change markup here, change the React component too (and vice versa).
 */

if (!defined('ABSPATH')) exit;

function acfb_render_section(array $s): void {
    $fn = 'acfb_section_' . ($s['acf_fc_layout'] ?? '');
    if (function_exists($fn)) $fn($s);
}

/** Repeater of {value} rows → list of strings. */
function acfb_values($rows): array {
    return array_values(array_filter(array_map(fn ($r) => is_array($r) ? ($r['value'] ?? '') : (string) $r, is_array($rows) ? $rows : [])));
}

/* 1. Header (global, Theme Options) */
function acfb_section_header(array $s, string $current_url = ''): void {
    $bg = $s['background'] ?? 'background';
    $variant = $s['variant'] ?? 'logo-left-cta';
    $overlay = $variant === 'transparent-over-hero' && !empty($s['_allow_overlay']);
    $centered = $variant === 'centered';
    $logo_id = $s['logo'] ?? 0;
    $logo = $logo_id
        ? sprintf('<img src="%s" alt="%s" class="h-10 w-auto max-w-[180px] object-contain"/>', esc_url(wp_get_attachment_image_url($logo_id, 'medium')), esc_attr($s['logo_text'] ?? ''))
        : sprintf('<span class="font-(family-name:--font-heading) text-xl font-bold tracking-tight">%s</span>', acfb_e($s['logo_text'] ?? get_bloginfo('name')));

    $items = [];
    $locations = get_nav_menu_locations();
    if (!empty($locations['primary'])) {
        foreach (wp_get_nav_menu_items($locations['primary']) ?: [] as $it) {
            if ((int) $it->menu_item_parent === 0) $items[] = $it;
        }
    }
    $nav = '';
    foreach ($items as $it) {
        $active = (int) $it->object_id === (int) get_queried_object_id() || (is_front_page() && (int) $it->object_id === (int) get_option('page_on_front'));
        $nav .= sprintf('<a href="%s" class="%s">%s</a>', esc_url($it->url), esc_attr(acfb_cx('whitespace-nowrap text-sm font-medium hover:opacity-100', $active ? 'opacity-100' : 'opacity-75')), esc_html($it->title));
    }
    $cta = $s['cta'] ?? null;
    ?>
    <header data-section-id="<?= esc_attr($s['section_id'] ?? 'sec_header') ?>" data-section-type="header" class="<?= esc_attr(acfb_cx('z-40 w-full', $overlay ? 'absolute inset-x-0 top-0 text-white' : acfb_cx('sticky top-0 border-b border-(--c-border)', $bg === 'primary' ? 'bg-(--c-primary) text-(--c-on-primary)' : 'bg-(--c-bg)/95 text-(--c-text) backdrop-blur'))) ?>">
      <div class="<?= esc_attr(acfb_container_class(acfb_cx('flex h-18 items-center gap-6', $centered ? 'lg:flex-col lg:h-auto lg:py-4 lg:gap-3' : ''))) ?>">
        <a href="<?= esc_url(home_url('/')) ?>" class="shrink-0"><?= $logo ?></a>
        <nav class="<?= esc_attr(acfb_cx('hidden flex-1 items-center gap-5 lg:flex xl:gap-6', $centered ? 'justify-center' : 'justify-end')) ?>"><?= $nav ?></nav>
        <div class="ml-auto lg:ml-0">
          <div class="hidden items-center gap-4 lg:flex">
            <?php if (!empty($s['show_phone']) && !empty($s['phone'])) : ?>
              <a href="<?= esc_attr(acfb_tel($s['phone'])) ?>" class="flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold"><?= acfb_icon('phone', 16) ?> <?= acfb_e($s['phone']) ?></a>
            <?php endif; ?>
            <?php acfb_button($cta, $overlay ? 'dark' : $bg); ?>
          </div>
        </div>
        <div class="ml-auto lg:hidden">
          <details class="relative lg:hidden">
            <summary class="list-none cursor-pointer p-2" aria-label="Menu"><?= acfb_icon('menu', 24) ?></summary>
            <div class="absolute right-0 z-50 mt-2 flex w-56 flex-col gap-3 rounded-(--radius) bg-(--c-bg) p-4 text-(--c-text) shadow-xl">
              <?= $nav ?>
              <?php acfb_button($cta, 'background'); ?>
            </div>
          </details>
        </div>
      </div>
    </header>
    <?php
}

/* 2. Hero */
function acfb_section_hero(array $s): void {
    $bg = $s['background'] ?? 'background';
    $v = $s['variant'] ?? 'split-image-right';
    $heading = '<h1 class="font-(family-name:--font-heading) text-4xl font-bold leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl">' . acfb_e($s['headline'] ?? '') . '</h1>';
    $ctas = function (string $b) use ($s) {
        echo '<div class="mt-8 flex flex-wrap gap-3">';
        acfb_button($s['primary_cta'] ?? null, $b);
        acfb_button($s['secondary_cta'] ?? null, $b, 'secondary');
        echo '</div>';
    };
    if ($v === 'full-bg-image') { ?>
      <section data-section-id="<?= esc_attr($s['section_id']) ?>" data-section-type="hero" class="relative flex min-h-[620px] items-center overflow-hidden text-white">
        <div class="absolute inset-0"><?php acfb_img($s['image'] ?? 0, $s['image_query'] ?? '', 'h-full rounded-none! shadow-none!', 'h-full'); ?></div>
        <div class="absolute inset-0 bg-black" style="opacity:<?= esc_attr(((float) ($s['overlay_opacity'] ?? 45)) / 100) ?>"></div>
        <div class="<?= esc_attr(acfb_container_class('relative py-32')) ?>">
          <div class="max-w-2xl">
            <?php acfb_eyebrow($s['eyebrow'] ?? '', 'dark'); ?>
            <?= $heading ?>
            <p class="mt-6 text-lg opacity-90 sm:text-xl"><?= acfb_e($s['subheadline'] ?? '') ?></p>
            <?php $ctas('dark'); ?>
          </div>
        </div>
      </section>
    <?php return; }
    if ($v === 'centered-text') {
        acfb_section_open($s['section_id'], 'hero', $bg, 'pt-[calc(var(--sp-section)*1.4)]'); ?>
        <div class="<?= esc_attr(acfb_container_class('text-center', true)) ?>">
          <?php acfb_eyebrow($s['eyebrow'] ?? '', $bg); ?>
          <?= $heading ?>
          <p class="<?= esc_attr(acfb_cx('mx-auto mt-6 max-w-2xl text-lg sm:text-xl', acfb_muted($bg))) ?>"><?= acfb_e($s['subheadline'] ?? '') ?></p>
          <div class="flex justify-center"><?php $ctas($bg); ?></div>
        </div>
        <?php if (!empty($s['image']) || !empty($s['image_query'])) : ?>
          <div class="<?= esc_attr(acfb_container_class('mt-14')) ?>"><?php acfb_img($s['image'] ?? 0, $s['image_query'] ?? '', '', 'aspect-[16/7]'); ?></div>
        <?php endif; ?>
        </section>
    <?php return; }
    acfb_section_open($s['section_id'], 'hero', $bg); ?>
      <div class="<?= esc_attr(acfb_container_class('grid items-center gap-12 lg:grid-cols-2')) ?>">
        <div>
          <?php acfb_eyebrow($s['eyebrow'] ?? '', $bg); ?>
          <?= $heading ?>
          <p class="<?= esc_attr(acfb_cx('mt-6 text-lg sm:text-xl', acfb_muted($bg))) ?>"><?= acfb_e($s['subheadline'] ?? '') ?></p>
          <?php $ctas($bg); ?>
        </div>
        <?php acfb_img($s['image'] ?? 0, $s['image_query'] ?? '', '', 'aspect-[5/4]'); ?>
      </div>
    </section>
<?php }

/* 3. Trust bar */
function acfb_section_trust_bar(array $s): void {
    $bg = $s['background'] ?? 'background';
    acfb_section_open($s['section_id'], 'trust_bar', $bg, 'py-10!'); ?>
      <div class="<?= esc_attr(acfb_container_class()) ?>">
        <?php if (!empty($s['title'])) : ?>
          <p class="<?= esc_attr(acfb_cx('mb-6 text-center text-sm font-semibold uppercase tracking-wider', acfb_muted($bg))) ?>"><?= acfb_e($s['title']) ?></p>
        <?php endif; ?>
        <div class="flex flex-wrap items-center justify-center gap-x-10 gap-y-5">
          <?php foreach ($s['items'] ?? [] as $it) :
            if (($s['variant'] ?? '') === 'badges-text') : ?>
              <div class="<?= esc_attr(acfb_cx('flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium', acfb_on_color($bg) ? 'border-current/30' : 'border-(--c-border) bg-(--c-bg)')) ?>"><?= acfb_icon($it['icon'] ?? 'check', 16, acfb_on_color($bg) ? '' : 'text-(--c-primary)') ?> <?= acfb_e($it['label'] ?? '') ?></div>
            <?php else : ?>
              <div class="<?= esc_attr(acfb_cx('flex items-center gap-2 text-base font-semibold', acfb_muted($bg))) ?>"><?= acfb_icon($it['icon'] ?? 'check', 22) ?> <?= acfb_e($it['label'] ?? '') ?></div>
          <?php endif; endforeach; ?>
        </div>
      </div>
    </section>
<?php }

/* 4. Features grid */
function acfb_section_features_grid(array $s): void {
    $bg = $s['background'] ?? 'background';
    $v = $s['variant'] ?? 'icons-3col';
    $cols = $v === 'icons-4col' ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-2 lg:grid-cols-3';
    acfb_section_open($s['section_id'], 'features_grid', $bg); ?>
      <div class="<?= esc_attr(acfb_container_class()) ?>">
        <?php acfb_section_head($s['title'] ?? '', $s['intro'] ?? '', $bg); ?>
        <div class="<?= esc_attr(acfb_cx('grid gap-6', $cols)) ?>">
          <?php foreach ($s['items'] ?? [] as $it) : ?>
            <div class="<?= esc_attr(acfb_cx($v === 'cards' ? acfb_cx('rounded-(--radius) border p-6', acfb_on_color($bg) ? 'border-current/20' : 'border-(--c-border) bg-(--c-bg) shadow-sm') : '', $v !== 'cards' ? 'text-center sm:text-left' : '')) ?>">
              <div class="<?= esc_attr(acfb_cx('mb-4 inline-grid h-12 w-12 place-items-center rounded-(--radius)', acfb_on_color($bg) ? 'bg-white/15' : 'bg-(--c-primary)/10 text-(--c-primary)')) ?>"><?= acfb_icon($it['icon'] ?? 'check') ?></div>
              <?php acfb_h3($it['title'] ?? ''); ?>
              <p class="<?= esc_attr(acfb_cx('mt-2', acfb_muted($bg))) ?>"><?= acfb_e($it['text'] ?? '') ?></p>
            </div>
          <?php endforeach; ?>
        </div>
      </div>
    </section>
<?php }

/* 5. Services list */
function acfb_section_services_list(array $s): void {
    $bg = $s['background'] ?? 'background';
    $v = $s['variant'] ?? 'cards-image';
    $items = $s['items'] ?? [];
    if ($v === 'list-with-price') {
        acfb_section_open($s['section_id'], 'services_list', $bg); ?>
        <div class="<?= esc_attr(acfb_container_class('', true)) ?>">
          <?php acfb_section_head($s['title'] ?? '', $s['intro'] ?? '', $bg); ?>
          <div class="<?= esc_attr(acfb_cx('divide-y rounded-(--radius) border', acfb_on_color($bg) ? 'divide-current/20 border-current/20' : 'divide-(--c-border) border-(--c-border) bg-(--c-bg)')) ?>">
            <?php foreach ($items as $it) : ?>
              <div class="flex items-start justify-between gap-6 p-5">
                <div>
                  <h3 class="font-(family-name:--font-heading) text-lg font-semibold leading-snug"><?php if (!empty($it['link'])) : ?><a href="<?= esc_url(acfb_url($it['link'])) ?>" class="hover:underline"><?= acfb_e($it['title'] ?? '') ?></a><?php else : ?><?= acfb_e($it['title'] ?? '') ?><?php endif; ?></h3>
                  <p class="<?= esc_attr(acfb_cx('mt-1 text-sm', acfb_muted($bg))) ?>"><?= acfb_e($it['text'] ?? '') ?></p>
                </div>
                <?php if (!empty($it['price'])) : ?><div class="shrink-0 font-semibold"><?= acfb_e($it['price']) ?></div><?php endif; ?>
              </div>
            <?php endforeach; ?>
          </div>
        </div>
        </section>
    <?php return; }
    if ($v === 'alternating-rows') {
        acfb_section_open($s['section_id'], 'services_list', $bg); ?>
        <div class="<?= esc_attr(acfb_container_class()) ?>">
          <?php acfb_section_head($s['title'] ?? '', $s['intro'] ?? '', $bg); ?>
          <div class="space-y-16">
            <?php foreach ($items as $i => $it) : ?>
              <div class="grid items-center gap-10 md:grid-cols-2">
                <div class="<?= esc_attr($i % 2 === 1 ? 'md:order-2' : '') ?>"><?php acfb_img($it['image'] ?? 0, $it['image_query'] ?: ($it['title'] ?? '')); ?></div>
                <div>
                  <?php acfb_h2($it['title'] ?? '', 'text-2xl! sm:text-3xl!'); ?>
                  <p class="<?= esc_attr(acfb_cx('mt-4 text-lg', acfb_muted($bg))) ?>"><?= acfb_e($it['text'] ?? '') ?></p>
                  <?php if (!empty($it['price'])) : ?><p class="mt-4 font-semibold"><?= acfb_e($it['price']) ?></p><?php endif; ?>
                  <?php if (!empty($it['link'])) : ?><a href="<?= esc_url(acfb_url($it['link'])) ?>" class="<?= esc_attr(acfb_cx('mt-4 inline-block font-semibold underline-offset-4 hover:underline', acfb_on_color($bg) ? '' : 'text-(--c-primary)')) ?>">Learn more →</a><?php endif; ?>
                </div>
              </div>
            <?php endforeach; ?>
          </div>
        </div>
        </section>
    <?php return; }
    acfb_section_open($s['section_id'], 'services_list', $bg); ?>
      <div class="<?= esc_attr(acfb_container_class()) ?>">
        <?php acfb_section_head($s['title'] ?? '', $s['intro'] ?? '', $bg); ?>
        <div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <?php foreach ($items as $it) : ?>
            <div class="<?= esc_attr(acfb_cx('flex flex-col overflow-hidden rounded-(--radius) border', acfb_on_color($bg) ? 'border-current/20' : 'border-(--c-border) bg-(--c-bg) shadow-sm')) ?>">
              <?php acfb_img($it['image'] ?? 0, $it['image_query'] ?: ($it['title'] ?? ''), 'rounded-none! shadow-none!', 'aspect-[16/10]'); ?>
              <div class="flex flex-1 flex-col p-6">
                <?php acfb_h3($it['title'] ?? ''); ?>
                <p class="<?= esc_attr(acfb_cx('mt-2 flex-1', acfb_muted($bg))) ?>"><?= acfb_e($it['text'] ?? '') ?></p>
                <div class="mt-4 flex items-center justify-between">
                  <?php if (!empty($it['price'])) : ?><span class="font-semibold"><?= acfb_e($it['price']) ?></span><?php endif; ?>
                  <?php if (!empty($it['link'])) : ?><a href="<?= esc_url(acfb_url($it['link'])) ?>" class="<?= esc_attr(acfb_cx('text-sm font-semibold hover:underline', acfb_on_color($bg) ? '' : 'text-(--c-primary)')) ?>">Learn more →</a><?php endif; ?>
                </div>
              </div>
            </div>
          <?php endforeach; ?>
        </div>
      </div>
    </section>
<?php }

/* 6. About split */
function acfb_section_about_split(array $s): void {
    $bg = $s['background'] ?? 'background';
    $bullets = acfb_values($s['bullets'] ?? []);
    acfb_section_open($s['section_id'], 'about_split', $bg); ?>
      <div class="<?= esc_attr(acfb_container_class('grid items-center gap-12 md:grid-cols-2')) ?>">
        <div class="<?= esc_attr(($s['variant'] ?? '') === 'image-right' ? 'md:order-2' : '') ?>"><?php acfb_img($s['image'] ?? 0, $s['image_query'] ?? '', '', 'aspect-[4/5]'); ?></div>
        <div>
          <?php acfb_eyebrow($s['eyebrow'] ?? '', $bg); acfb_h2($s['title'] ?? ''); ?>
          <div class="<?= esc_attr(acfb_cx('mt-5 space-y-4 text-lg', acfb_muted($bg))) ?>">
            <?php foreach (preg_split('/\n{2,}/', (string) ($s['text'] ?? '')) as $para) : ?><p><?= acfb_e($para) ?></p><?php endforeach; ?>
          </div>
          <?php if ($bullets) : ?>
            <ul class="mt-6 space-y-3">
              <?php foreach ($bullets as $b) : ?>
                <li class="flex items-start gap-3">
                  <span class="<?= esc_attr(acfb_cx('mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full', acfb_on_color($bg) ? 'bg-white/20' : 'bg-(--c-primary) text-(--c-on-primary)')) ?>"><?= acfb_icon('check', 14) ?></span>
                  <span class="font-medium"><?= acfb_e($b) ?></span>
                </li>
              <?php endforeach; ?>
            </ul>
          <?php endif; ?>
          <?php if (!empty($s['cta']['label'])) : ?><div class="mt-8"><?php acfb_button($s['cta'], $bg); ?></div><?php endif; ?>
        </div>
      </div>
    </section>
<?php }

/* 7. Stats */
function acfb_section_stats(array $s): void {
    $bg = $s['background'] ?? 'background';
    $items = $s['items'] ?? [];
    $n = count($items);
    acfb_section_open($s['section_id'], 'stats', $bg); ?>
      <div class="<?= esc_attr(acfb_container_class()) ?>">
        <?php if (!empty($s['title'])) acfb_section_head($s['title'], null, $bg); ?>
        <div class="<?= esc_attr(acfb_cx('grid gap-6', $n === 4 ? 'grid-cols-2 lg:grid-cols-4' : ($n === 3 ? 'sm:grid-cols-3' : 'grid-cols-2'))) ?>">
          <?php foreach ($items as $it) : $val = (string) ($it['value'] ?? ''); ?>
            <div class="<?= esc_attr(acfb_cx('text-center', ($s['variant'] ?? '') === 'cards' ? acfb_cx('rounded-(--radius) border p-8', acfb_on_color($bg) ? 'border-current/20' : 'border-(--c-border) bg-(--c-bg)') : '')) ?>">
              <div class="<?= esc_attr(acfb_cx('font-(family-name:--font-heading) font-bold break-words', mb_strlen($val) > 5 ? 'text-2xl sm:text-3xl' : 'text-4xl sm:text-5xl', acfb_on_color($bg) ? '' : 'text-(--c-primary)')) ?>"><?= acfb_e($val) ?></div>
              <div class="<?= esc_attr(acfb_cx('mt-2 font-medium', acfb_muted($bg))) ?>"><?= acfb_e($it['label'] ?? '') ?></div>
            </div>
          <?php endforeach; ?>
        </div>
      </div>
    </section>
<?php }

/* 8. Testimonials */
function acfb_section_testimonials(array $s): void {
    $bg = $s['background'] ?? 'background';
    $slider = ($s['variant'] ?? '') === 'slider';
    $card = function ($it, string $extra = '') use ($bg) { ?>
      <figure class="<?= esc_attr(acfb_cx('flex flex-col rounded-(--radius) border p-6', acfb_on_color($bg) ? 'border-current/20 bg-white/5' : 'border-(--c-border) bg-(--c-bg) shadow-sm', $extra)) ?>">
        <?php if (!empty($it['rating'])) : $r = (int) $it['rating']; ?>
          <div class="flex gap-0.5 text-(--c-accent)" role="img" aria-label="<?= esc_attr($r) ?> out of 5 stars"><?php for ($i = 0; $i < 5; $i++) echo acfb_icon('star', 16, '', $i < $r); ?></div>
        <?php endif; ?>
        <blockquote class="mt-3 flex-1 text-lg leading-relaxed">“<?= acfb_e($it['quote'] ?? '') ?>”</blockquote>
        <figcaption class="mt-5">
          <div class="font-semibold"><?= acfb_e($it['name'] ?? '') ?></div>
          <?php if (!empty($it['role'])) : ?><div class="<?= esc_attr(acfb_cx('text-sm', acfb_muted($bg))) ?>"><?= acfb_e($it['role']) ?></div><?php endif; ?>
        </figcaption>
      </figure>
    <?php };
    acfb_section_open($s['section_id'], 'testimonials', $bg); ?>
      <div class="<?= esc_attr(acfb_container_class()) ?>">
        <?php acfb_section_head($s['title'] ?? '', null, $bg); ?>
        <?php if ($slider) : ?>
          <div class="-mx-5 flex snap-x snap-mandatory gap-5 overflow-x-auto px-5 pb-4 sm:-mx-8 sm:px-8">
            <?php foreach ($s['items'] ?? [] as $it) $card($it, 'w-[85%] shrink-0 snap-start sm:w-[45%] lg:w-[31%]'); ?>
          </div>
        <?php else : ?>
          <div class="grid gap-6 md:grid-cols-2 lg:grid-cols-3"><?php foreach ($s['items'] ?? [] as $it) $card($it); ?></div>
        <?php endif; ?>
      </div>
    </section>
<?php }

/* 9. Team */
function acfb_section_team(array $s): void {
    $bg = $s['background'] ?? 'background';
    $bio = ($s['variant'] ?? '') === 'cards-bio';
    acfb_section_open($s['section_id'], 'team', $bg); ?>
      <div class="<?= esc_attr(acfb_container_class()) ?>">
        <?php acfb_section_head($s['title'] ?? '', $s['intro'] ?? '', $bg); ?>
        <div class="<?= esc_attr(acfb_cx('grid gap-8', $bio ? 'md:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-4')) ?>">
          <?php foreach ($s['members'] ?? [] as $m) :
            $q = ($m['photo_query'] ?? '') ?: 'professional portrait';
            if ($bio) : ?>
              <div class="<?= esc_attr(acfb_cx('flex flex-col gap-5 rounded-(--radius) border p-5 sm:flex-row', acfb_on_color($bg) ? 'border-current/20' : 'border-(--c-border) bg-(--c-bg)')) ?>">
                <?php acfb_img($m['photo'] ?? 0, $q, 'w-full! shrink-0 sm:w-28!', 'aspect-[4/3] sm:aspect-square'); ?>
                <div>
                  <?php acfb_h3($m['name'] ?? ''); ?>
                  <div class="<?= esc_attr(acfb_cx('text-sm font-medium', acfb_on_color($bg) ? '' : 'text-(--c-primary)')) ?>"><?= acfb_e($m['role'] ?? '') ?></div>
                  <?php if (!empty($m['credentials'])) : ?><div class="<?= esc_attr(acfb_cx('mt-1 text-xs', acfb_muted($bg))) ?>"><?= acfb_e($m['credentials']) ?></div><?php endif; ?>
                  <?php if (!empty($m['bio'])) : ?><p class="<?= esc_attr(acfb_cx('mt-3 text-sm', acfb_muted($bg))) ?>"><?= acfb_e($m['bio']) ?></p><?php endif; ?>
                </div>
              </div>
            <?php else : ?>
              <div class="text-center">
                <?php acfb_img($m['photo'] ?? 0, $q, '', 'aspect-[4/5]'); acfb_h3($m['name'] ?? '', 'mt-4'); ?>
                <div class="<?= esc_attr(acfb_cx('text-sm', acfb_muted($bg))) ?>"><?= acfb_e($m['role'] ?? '') ?></div>
                <?php if (!empty($m['credentials'])) : ?><div class="<?= esc_attr(acfb_cx('mt-1 text-xs', acfb_muted($bg))) ?>"><?= acfb_e($m['credentials']) ?></div><?php endif; ?>
              </div>
          <?php endif; endforeach; ?>
        </div>
      </div>
    </section>
<?php }

/* 10. Gallery */
function acfb_section_gallery(array $s): void {
    $bg = $s['background'] ?? 'background';
    acfb_section_open($s['section_id'], 'gallery', $bg); ?>
      <div class="<?= esc_attr(acfb_container_class()) ?>">
        <?php if (!empty($s['title'])) acfb_section_head($s['title'], null, $bg); ?>
        <?php if (($s['variant'] ?? '') === 'masonry') : ?>
          <div class="columns-2 gap-4 space-y-4 md:columns-3">
            <?php foreach ($s['images'] ?? [] as $i => $img) : ?>
              <div class="break-inside-avoid"><?php acfb_img($img['image'] ?? 0, $img['image_query'] ?? '', '', $i % 3 === 0 ? 'aspect-[3/4]' : ($i % 3 === 1 ? 'aspect-square' : 'aspect-[4/3]')); ?></div>
            <?php endforeach; ?>
          </div>
        <?php else : ?>
          <div class="grid grid-cols-2 gap-4 md:grid-cols-3">
            <?php foreach ($s['images'] ?? [] as $img) acfb_img($img['image'] ?? 0, $img['image_query'] ?? '', '', 'aspect-square'); ?>
          </div>
        <?php endif; ?>
      </div>
    </section>
<?php }

/* 11. Menu / pricing */
function acfb_section_menu_pricing(array $s): void {
    $bg = $s['background'] ?? 'background';
    $cats = $s['categories'] ?? [];
    if (($s['variant'] ?? '') === 'pricing-tiers') {
        acfb_section_open($s['section_id'], 'menu_pricing', $bg); ?>
        <div class="<?= esc_attr(acfb_container_class()) ?>">
          <?php acfb_section_head($s['title'] ?? '', $s['intro'] ?? '', $bg); ?>
          <div class="grid gap-6 md:grid-cols-3">
            <?php foreach ($cats as $i => $c) : ?>
              <div class="<?= esc_attr(acfb_cx('rounded-(--radius) border p-7', $i === 1 && !acfb_on_color($bg) ? 'border-(--c-primary) shadow-lg ring-2 ring-(--c-primary)' : (acfb_on_color($bg) ? 'border-current/20' : 'border-(--c-border) bg-(--c-bg)'))) ?>">
                <?php acfb_h3($c['name'] ?? '', 'text-xl!'); ?>
                <ul class="mt-5 space-y-4">
                  <?php foreach ($c['items'] ?? [] as $it) : ?>
                    <li>
                      <div class="flex justify-between gap-4 font-medium"><span><?= acfb_e($it['name'] ?? '') ?></span><?php if (!empty($it['price'])) : ?><span><?= acfb_e($it['price']) ?></span><?php endif; ?></div>
                      <?php if (!empty($it['description'])) : ?><p class="<?= esc_attr(acfb_cx('text-sm', acfb_muted($bg))) ?>"><?= acfb_e($it['description']) ?></p><?php endif; ?>
                    </li>
                  <?php endforeach; ?>
                </ul>
                <div class="mt-6"><?php acfb_button(['label' => 'Get started', 'url' => '/contact'], $bg, $i === 1 ? 'primary' : 'secondary'); ?></div>
              </div>
            <?php endforeach; ?>
          </div>
        </div>
        </section>
    <?php return; }
    acfb_section_open($s['section_id'], 'menu_pricing', $bg); ?>
      <div class="<?= esc_attr(acfb_container_class()) ?>">
        <?php acfb_section_head($s['title'] ?? '', $s['intro'] ?? '', $bg); ?>
        <div class="grid gap-x-16 gap-y-12 md:grid-cols-2">
          <?php foreach ($cats as $c) : ?>
            <div>
              <h3 class="<?= esc_attr(acfb_cx('mb-5 border-b pb-2 font-(family-name:--font-heading) text-2xl font-bold', acfb_on_color($bg) ? 'border-current/30' : 'border-(--c-primary) text-(--c-primary)')) ?>"><?= acfb_e($c['name'] ?? '') ?></h3>
              <ul class="space-y-5">
                <?php foreach ($c['items'] ?? [] as $it) : $tags = acfb_values($it['tags'] ?? []); ?>
                  <li>
                    <div class="flex items-baseline gap-3">
                      <span class="font-semibold"><?= acfb_e($it['name'] ?? '') ?></span>
                      <span class="<?= esc_attr(acfb_cx('flex-1 border-b border-dotted', acfb_on_color($bg) ? 'border-current/30' : 'border-(--c-border)')) ?>"></span>
                      <?php if (!empty($it['price'])) : ?><span class="font-semibold"><?= acfb_e($it['price']) ?></span><?php endif; ?>
                    </div>
                    <?php if (!empty($it['description'])) : ?><p class="<?= esc_attr(acfb_cx('mt-1 text-sm', acfb_muted($bg))) ?>"><?= acfb_e($it['description']) ?></p><?php endif; ?>
                    <?php if ($tags) : ?>
                      <div class="mt-1.5 flex gap-1.5"><?php foreach ($tags as $t) : ?><span class="<?= esc_attr(acfb_cx('rounded-full px-2 py-0.5 text-xs', acfb_on_color($bg) ? 'bg-white/15' : 'bg-(--c-surface) text-(--c-muted)')) ?>"><?= acfb_e($t) ?></span><?php endforeach; ?></div>
                    <?php endif; ?>
                  </li>
                <?php endforeach; ?>
              </ul>
            </div>
          <?php endforeach; ?>
        </div>
      </div>
    </section>
<?php }

/* 12. FAQ — native <details>, no JS */
function acfb_section_faq(array $s): void {
    $bg = $s['background'] ?? 'background';
    $item = function ($it) use ($bg) { ?>
      <details class="<?= esc_attr(acfb_cx('group rounded-(--radius) border px-5', acfb_on_color($bg) ? 'border-current/20' : 'border-(--c-border) bg-(--c-bg)')) ?>">
        <summary class="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-semibold"><?= acfb_e($it['question'] ?? '') ?><?= acfb_icon('plus', 18, 'shrink-0 transition-transform group-open:rotate-45') ?></summary>
        <p class="<?= esc_attr(acfb_cx('pb-5', acfb_muted($bg))) ?>"><?= acfb_e($it['answer'] ?? '') ?></p>
      </details>
    <?php };
    acfb_section_open($s['section_id'], 'faq', $bg);
    if (($s['variant'] ?? '') === 'two-column') : ?>
      <div class="<?= esc_attr(acfb_container_class('grid gap-12 lg:grid-cols-[1fr_2fr]')) ?>">
        <div>
          <?php acfb_h2($s['title'] ?? ''); ?>
          <?php if (!empty($s['intro'])) : ?><p class="<?= esc_attr(acfb_cx('mt-4 text-lg', acfb_muted($bg))) ?>"><?= acfb_e($s['intro']) ?></p><?php endif; ?>
        </div>
        <div class="space-y-3"><?php foreach ($s['items'] ?? [] as $it) $item($it); ?></div>
      </div>
    <?php else : ?>
      <div class="<?= esc_attr(acfb_container_class('', true)) ?>">
        <?php acfb_section_head($s['title'] ?? '', $s['intro'] ?? '', $bg); ?>
        <div class="space-y-3"><?php foreach ($s['items'] ?? [] as $it) $item($it); ?></div>
      </div>
    <?php endif; ?>
    </section>
<?php }

/* 13. CTA banner */
function acfb_section_cta_banner(array $s): void {
    $bg = $s['background'] ?? 'background';
    if (($s['variant'] ?? '') === 'image-bg') { ?>
      <section data-section-id="<?= esc_attr($s['section_id']) ?>" data-section-type="cta_banner" class="relative overflow-hidden py-(--sp-section) text-white">
        <div class="absolute inset-0"><?php acfb_img($s['image'] ?? 0, $s['image_query'] ?? '', 'h-full rounded-none! shadow-none!', 'h-full'); ?></div>
        <div class="absolute inset-0 bg-black/55"></div>
        <div class="<?= esc_attr(acfb_container_class('relative text-center', true)) ?>">
          <?php acfb_h2($s['title'] ?? ''); ?>
          <?php if (!empty($s['text'])) : ?><p class="mt-4 text-lg opacity-90"><?= acfb_e($s['text']) ?></p><?php endif; ?>
          <div class="mt-8 flex flex-wrap justify-center gap-3"><?php acfb_button($s['cta'] ?? null, 'dark'); acfb_button($s['secondary_cta'] ?? null, 'dark', 'secondary'); ?></div>
        </div>
      </section>
    <?php return; }
    acfb_section_open($s['section_id'], 'cta_banner', $bg); ?>
      <div class="<?= esc_attr(acfb_container_class('text-center', true)) ?>">
        <?php acfb_h2($s['title'] ?? ''); ?>
        <?php if (!empty($s['text'])) : ?><p class="<?= esc_attr(acfb_cx('mt-4 text-lg', acfb_muted($bg))) ?>"><?= acfb_e($s['text']) ?></p><?php endif; ?>
        <div class="mt-8 flex flex-wrap justify-center gap-3"><?php acfb_button($s['cta'] ?? null, $bg); acfb_button($s['secondary_cta'] ?? null, $bg, 'secondary'); ?></div>
      </div>
    </section>
<?php }

/* 14. Contact */
function acfb_section_contact(array $s): void {
    $bg = $s['background'] ?? 'background';
    $cards = ($s['variant'] ?? '') === 'info-cards';
    $hours = $s['hours'] ?? [];
    $info = function () use ($s, $bg, $hours) { ?>
      <div class="space-y-5">
        <?php if (!empty($s['address'])) : ?><div class="flex gap-3"><?= acfb_icon('map-pin', 20, 'mt-0.5 shrink-0 text-(--c-primary)') ?><div class="whitespace-pre-line"><?= acfb_e($s['address']) ?></div></div><?php endif; ?>
        <?php if (!empty($s['phone'])) : ?><a href="<?= esc_attr(acfb_tel($s['phone'])) ?>" class="flex gap-3 font-semibold"><?= acfb_icon('phone', 20, 'shrink-0 text-(--c-primary)') ?> <?= acfb_e($s['phone']) ?></a><?php endif; ?>
        <?php if (!empty($s['email'])) : ?><a href="mailto:<?= esc_attr($s['email']) ?>" class="flex gap-3"><?= acfb_icon('mail', 20, 'shrink-0 text-(--c-primary)') ?> <?= acfb_e($s['email']) ?></a><?php endif; ?>
        <?php if ($hours) : ?>
          <div class="flex gap-3"><?= acfb_icon('clock', 20, 'mt-0.5 shrink-0 text-(--c-primary)') ?>
            <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm"><?php foreach ($hours as $h) : ?><div class="contents"><dt class="font-medium"><?= acfb_e($h['days'] ?? '') ?></dt><dd class="<?= esc_attr(acfb_muted($bg)) ?>"><?= acfb_e($h['time'] ?? '') ?></dd></div><?php endforeach; ?></dl>
          </div>
        <?php endif; ?>
        <?php if (!empty($s['booking_url'])) : ?><div class="pt-2"><?php acfb_button(['label' => 'Book online', 'url' => $s['booking_url']], $bg); ?></div><?php endif; ?>
      </div>
    <?php };
    $form = function () use ($s, $bg) {
        if (empty($s['show_form'])) return; ?>
      <form class="<?= esc_attr(acfb_cx('space-y-4 rounded-(--radius) border p-6', acfb_on_color($bg) ? 'border-current/20' : 'border-(--c-border) bg-(--c-bg) shadow-sm')) ?>" method="post" action="<?= esc_url(admin_url('admin-post.php')) ?>">
        <input type="hidden" name="action" value="acfb_contact"/><?php wp_nonce_field('acfb_contact'); ?>
        <?php foreach (['Name' => 'text', 'Email' => 'email', 'Phone' => 'tel'] as $l => $type) : ?>
          <label class="block text-sm font-medium"><?= esc_html($l) ?><input type="<?= esc_attr($type) ?>" name="<?= esc_attr(strtolower($l)) ?>" class="mt-1 block w-full rounded-(--radius) border border-(--c-border) bg-(--c-bg) px-3 py-2 text-(--c-text)"/></label>
        <?php endforeach; ?>
        <label class="block text-sm font-medium">Message<textarea name="message" rows="4" class="mt-1 block w-full rounded-(--radius) border border-(--c-border) bg-(--c-bg) px-3 py-2 text-(--c-text)"></textarea></label>
        <button type="submit" class="w-full rounded-(--btn-radius) bg-(--c-primary) px-6 py-3 font-semibold text-(--c-on-primary)">Send message</button>
      </form>
    <?php };
    $map = function () use ($s, $bg) {
        if (empty($s['show_map'])) return;
        $first = strtok((string) ($s['address'] ?? 'location'), "\n"); ?>
      <div class="<?= esc_attr(acfb_cx('grid aspect-[16/9] place-items-center rounded-(--radius) border text-sm', acfb_on_color($bg) ? 'border-current/20' : 'border-(--c-border) bg-(--c-surface) text-(--c-muted)')) ?>"><span class="flex items-center gap-2"><?= acfb_icon('map-pin', 18) ?> Map: <?= acfb_e($first) ?></span></div>
    <?php };
    acfb_section_open($s['section_id'], 'contact', $bg); ?>
      <div class="<?= esc_attr(acfb_container_class()) ?>">
        <?php acfb_section_head($s['title'] ?? '', $s['intro'] ?? '', $bg, $cards); ?>
        <?php if ($cards) :
          $list = array_filter([
            !empty($s['phone']) ? ['phone', 'Call us', $s['phone'], acfb_tel($s['phone'])] : null,
            !empty($s['email']) ? ['mail', 'Email', $s['email'], 'mailto:' . $s['email']] : null,
            !empty($s['address']) ? ['map-pin', 'Visit', $s['address'], ''] : null,
          ]); ?>
          <div class="grid gap-6 md:grid-cols-3">
            <?php foreach ($list as [$icon, $label, $value, $href]) : ?>
              <a <?= $href ? 'href="' . esc_attr($href) . '"' : '' ?> class="<?= esc_attr(acfb_cx('rounded-(--radius) border p-6 text-center', acfb_on_color($bg) ? 'border-current/20' : 'border-(--c-border) bg-(--c-bg)')) ?>">
                <div class="<?= esc_attr(acfb_cx('mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full', acfb_on_color($bg) ? 'bg-white/15' : 'bg-(--c-primary)/10 text-(--c-primary)')) ?>"><?= acfb_icon($icon, 24) ?></div>
                <?php acfb_h3($label); ?>
                <p class="<?= esc_attr(acfb_cx('mt-1 whitespace-pre-line', acfb_muted($bg))) ?>"><?= acfb_e($value) ?></p>
              </a>
            <?php endforeach; ?>
          </div>
          <?php if (!empty($s['show_map']) || !empty($s['show_form'])) : ?><div class="mt-10 grid gap-8 md:grid-cols-2"><?php $map(); $form(); ?></div><?php endif; ?>
        <?php else : ?>
          <div class="grid gap-10 md:grid-cols-2">
            <div class="space-y-8"><?php $info(); $map(); ?></div>
            <?php $form(); ?>
          </div>
        <?php endif; ?>
      </div>
    </section>
<?php }

/* 15. Footer (global, Theme Options) */
function acfb_section_footer(array $s): void {
    $bg = $s['background'] ?? 'dark';
    $simple = ($s['variant'] ?? '') === 'simple';
    $name = get_bloginfo('name');
    $hours = is_array($s['hours'] ?? null) ? $s['hours'] : [];
    $phone = $s['phone'] ?? '';
    $tel = preg_replace('/[^+\d]/', '', (string) $phone);
    $has_contact = !empty($s['address']) || $phone !== '' || !empty($s['email']); ?>
    <footer data-section-id="<?= esc_attr($s['section_id'] ?? 'sec_footer') ?>" data-section-type="footer" class="<?= esc_attr(acfb_cx('py-14 md:py-16', $bg === 'dark' ? 'bg-(--c-dark) text-(--c-on-dark)' : ($bg === 'primary' ? 'bg-(--c-primary) text-(--c-on-primary)' : 'border-t border-(--c-border) bg-(--c-surface) text-(--c-text)'))) ?>">
      <div class="<?= esc_attr(acfb_container_class()) ?>">
        <?php if (!empty($s['cta']['label'])) : ?>
          <div class="<?= esc_attr(acfb_cx('mb-12 flex flex-col gap-6 border-b pb-12 md:flex-row md:items-end md:justify-between', acfb_on_color($bg) ? 'border-current/20' : 'border-(--c-border)')) ?>">
            <div class="max-w-2xl font-(family-name:--font-heading) text-3xl leading-tight font-(--display-weight) md:text-5xl"><?= acfb_e(!empty($s['cta_heading']) ? $s['cta_heading'] : $name) ?></div>
            <div class="flex flex-wrap items-center gap-4">
              <?php acfb_button($s['cta'], $bg); ?>
              <?php if ($phone !== '') : ?><a href="tel:<?= esc_attr($tel) ?>" class="text-lg font-semibold hover:underline"><?= acfb_e($phone) ?></a><?php endif; ?>
            </div>
          </div>
        <?php endif; ?>
        <?php if (!$simple) : ?>
          <div class="flex flex-col gap-12 lg:flex-row lg:gap-16">
            <div class="lg:max-w-xs lg:shrink-0">
              <div class="font-(family-name:--font-heading) text-2xl font-bold"><?= acfb_e($name) ?></div>
              <?php if (!empty($s['about'])) : ?><p class="<?= esc_attr(acfb_cx('mt-3 text-sm leading-relaxed', acfb_muted($bg))) ?>"><?= acfb_e($s['about']) ?></p><?php endif; ?>
            </div>
            <div class="grid flex-1 grid-cols-2 gap-x-8 gap-y-10 md:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
            <?php foreach ($s['columns'] ?? [] as $c) : ?>
              <div>
                <div class="mb-3 text-sm font-semibold uppercase tracking-wider"><?= acfb_e($c['title'] ?? '') ?></div>
                <ul class="space-y-2 text-sm"><?php foreach ($c['links'] ?? [] as $l) : ?><li><a href="<?= esc_url(acfb_url($l['url'] ?? '/')) ?>" class="<?= esc_attr(acfb_cx('hover:underline', acfb_muted($bg))) ?>"><?= acfb_e($l['label'] ?? '') ?></a></li><?php endforeach; ?></ul>
              </div>
            <?php endforeach; ?>
            <?php if ($has_contact) : ?>
              <div class="col-span-2 md:col-span-1">
                <div class="mb-3 text-sm font-semibold uppercase tracking-wider">Visit</div>
                <ul class="<?= esc_attr(acfb_cx('space-y-2 text-sm', acfb_muted($bg))) ?>">
                  <?php if (!empty($s['address'])) : ?><li class="whitespace-pre-line"><?= acfb_e($s['address']) ?></li><?php endif; ?>
                  <?php if ($phone !== '') : ?><li><a href="tel:<?= esc_attr($tel) ?>" class="hover:underline"><?= acfb_e($phone) ?></a></li><?php endif; ?>
                  <?php if (!empty($s['email'])) : ?><li><a href="mailto:<?= esc_attr($s['email']) ?>" class="break-all hover:underline"><?= acfb_e($s['email']) ?></a></li><?php endif; ?>
                </ul>
              </div>
            <?php endif; ?>
            <?php if ($hours) : ?>
              <div class="col-span-2 md:col-span-1">
                <div class="mb-3 text-sm font-semibold uppercase tracking-wider">Hours</div>
                <ul class="<?= esc_attr(acfb_cx('space-y-2 text-sm', acfb_muted($bg))) ?>">
                  <?php foreach ($hours as $h) : ?><li class="flex justify-between gap-4"><span><?= acfb_e($h['days'] ?? '') ?></span><span class="text-right"><?= acfb_e($h['time'] ?? '') ?></span></li><?php endforeach; ?>
                </ul>
              </div>
            <?php endif; ?>
            </div>
          </div>
        <?php else : ?>
          <div class="flex flex-col items-center gap-4 text-center">
            <div class="font-(family-name:--font-heading) text-xl font-bold"><?= acfb_e($name) ?></div>
            <?php if (!empty($s['about'])) : ?><p class="<?= esc_attr(acfb_cx('max-w-md text-sm', acfb_muted($bg))) ?>"><?= acfb_e($s['about']) ?></p><?php endif; ?>
            <?php if ($has_contact) : ?><p class="<?= esc_attr(acfb_cx('text-sm', acfb_muted($bg))) ?>"><?= acfb_e(implode(' · ', array_filter([str_replace("\n", ', ', (string) ($s['address'] ?? '')), $phone, $s['email'] ?? '']))) ?></p><?php endif; ?>
          </div>
        <?php endif; ?>
        <?php if (!empty($s['social'])) : ?>
          <div class="<?= esc_attr(acfb_cx('mt-8 flex flex-wrap gap-4 text-sm font-medium', $simple ? 'justify-center' : '')) ?>"><?php foreach ($s['social'] as $so) : ?><a href="<?= esc_url($so['url'] ?? '') ?>" class="capitalize hover:underline"><?= acfb_e($so['platform'] ?? '') ?></a><?php endforeach; ?></div>
        <?php endif; ?>
        <?php if (!empty($s['disclaimer'])) : ?><p class="<?= esc_attr(acfb_cx('mt-8 text-xs leading-relaxed', acfb_muted($bg))) ?>"><?= acfb_e($s['disclaimer']) ?></p><?php endif; ?>
        <div class="<?= esc_attr(acfb_cx('mt-8 border-t pt-6 text-xs', acfb_on_color($bg) ? 'border-current/20' : 'border-(--c-border)', acfb_muted($bg), $simple ? 'text-center' : '')) ?>"><?= acfb_e(!empty($s['legal_text']) ? $s['legal_text'] : '© 2026 ' . $name . '. All rights reserved.') ?></div>
      </div>
    </footer>
<?php }
