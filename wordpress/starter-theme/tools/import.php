<?php
/**
 * Imports an ACF Builder payload (packages/acf-compiler specToPayload) into this site.
 * Run: wp eval-file wp-content/themes/acfb/tools/import.php /tmp/payload.json
 * Idempotent: pages are matched by slug; pages ACF Builder created earlier but no
 * longer in the design are moved to the trash.
 */
if (!defined('ABSPATH')) exit(1);
if (!function_exists('update_field')) { fwrite(STDERR, "ACF Pro is not active\n"); exit(1); }

$path = $args[0] ?? '';
$p = json_decode((string) @file_get_contents($path), true);
if (!is_array($p)) { fwrite(STDERR, "Cannot read payload $path\n"); exit(1); }

update_option('blogname', $p['site']['name']);
update_option('blogdescription', '');

// Meta writes run wp_unslash(): slash first so backslashes survive (designed sections store layout JSON).
update_field('field_acfb_design', wp_slash($p['options']['acfb_design']), 'option');
update_field('field_acfb_header', wp_slash($p['options']['acfb_header']), 'option');
update_field('field_acfb_footer', wp_slash($p['options']['acfb_footer']), 'option');

$author = (int) (get_users(['role' => 'administrator', 'number' => 1, 'fields' => 'ID'])[0] ?? 0);
$ids = [];
foreach ($p['pages'] as $pg) {
    $existing = get_page_by_path($pg['slug'], OBJECT, 'page');
    $post = [
        'post_type' => 'page', 'post_status' => 'publish', 'post_title' => $pg['title'],
        'post_name' => $pg['slug'], 'menu_order' => (int) $pg['order'], 'post_content' => '', 'post_author' => $author,
    ];
    if ($existing) { $post['ID'] = $existing->ID; $id = wp_update_post($post, true); }
    else { $id = wp_insert_post($post, true); }
    if (is_wp_error($id)) { fwrite(STDERR, "Page {$pg['slug']}: " . $id->get_error_message() . "\n"); exit(1); }

    update_field('field_acfb_page_sections', wp_slash($pg['rows']), $id);
    update_post_meta($id, '_acfb_managed', 1);
    update_post_meta($id, 'rank_math_title', $pg['seoTitle']);
    update_post_meta($id, 'rank_math_description', $pg['seoDescription']);
    $ids[$pg['slug']] = (int) $id;
}

// Pages we created before that are no longer part of the design → trash (recoverable).
$managed = get_posts(['post_type' => 'page', 'post_status' => 'any', 'numberposts' => -1, 'meta_key' => '_acfb_managed', 'meta_value' => 1, 'fields' => 'ids']);
foreach ($managed as $mid) if (!in_array((int) $mid, $ids, true)) wp_trash_post($mid);

update_option('show_on_front', 'page');
if (isset($ids['home'])) update_option('page_on_front', $ids['home']);

// Primary menu in page order.
$menu = wp_get_nav_menu_object('Primary');
$menu_id = $menu ? $menu->term_id : wp_create_nav_menu('Primary');
foreach (wp_get_nav_menu_items($menu_id) ?: [] as $item) wp_delete_post($item->ID, true);
foreach ($p['pages'] as $i => $pg) {
    wp_update_nav_menu_item($menu_id, 0, [
        'menu-item-title' => $pg['title'], 'menu-item-object' => 'page', 'menu-item-object-id' => $ids[$pg['slug']],
        'menu-item-type' => 'post_type', 'menu-item-status' => 'publish', 'menu-item-position' => $i + 1,
    ]);
}
$locations = get_theme_mod('nav_menu_locations') ?: [];
$locations['primary'] = $menu_id;
set_theme_mod('nav_menu_locations', $locations);

echo json_encode(['pages' => $ids, 'menu' => $menu_id]);
