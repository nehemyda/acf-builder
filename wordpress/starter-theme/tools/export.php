<?php
/**
 * Exports the ACF content ACF Builder manages, in the same shape as the import payload
 * (packages/acf-compiler specToPayload), so the platform can find edits made in WP admin and
 * merge them back into the Design Spec before it re-imports (agent edit, rebuild). Read-only.
 *
 *   wp eval-file .../tools/export.php                    → { options, pages }
 *   wp eval-file .../tools/export.php attachments 12 34  → { "12": { alt, mime, file, name }, … }
 */
if (!defined('ABSPATH')) exit(1);
if (!function_exists('get_field')) { fwrite(STDERR, "ACF Pro is not active\n"); exit(1); }

if (($args[0] ?? '') === 'attachments') {
    $out = [];
    foreach (array_slice($args, 1) as $raw) {
        $id = (int) $raw;
        if ($id <= 0 || get_post_type($id) !== 'attachment') continue;
        $file = (string) get_attached_file($id);
        $out[(string) $id] = [
            'alt' => (string) get_post_meta($id, '_wp_attachment_image_alt', true),
            'mime' => (string) get_post_mime_type($id),
            'file' => $file,
            'name' => basename($file),
        ];
    }
    echo wp_json_encode((object) $out);
    return;
}

$options = [
    'acfb_design' => get_field('acfb_design', 'option') ?: [],
    'acfb_header' => get_field('acfb_header', 'option') ?: [],
    'acfb_footer' => get_field('acfb_footer', 'option') ?: [],
];

$pages = [];
$managed = get_posts([
    'post_type' => 'page',
    'post_status' => ['publish', 'draft', 'pending', 'private', 'trash'],
    'numberposts' => -1,
    'meta_key' => '_acfb_managed',
    'meta_value' => 1,
]);
foreach ($managed as $post) {
    // A trashed page keeps a "__trashed" slug suffix; report the original slug.
    $slug = preg_replace('/__trashed(-\d+)?$/', '', $post->post_name);
    $pages[] = [
        'slug' => $slug,
        'status' => $post->post_status,
        'title' => $post->post_title,
        'seoTitle' => (string) get_post_meta($post->ID, 'rank_math_title', true),
        'seoDescription' => (string) get_post_meta($post->ID, 'rank_math_description', true),
        'rows' => get_field('field_acfb_page_sections', $post->ID) ?: [],
    ];
}

echo wp_json_encode(['options' => $options, 'pages' => $pages]);
