<?php
/** Every page is a list of ACF Flexible Content sections ("page_sections"). */
if (!defined('ABSPATH')) exit;
get_header();
echo '<main>';
$rows = function_exists('get_field') ? (get_field('page_sections') ?: []) : [];
foreach ($rows as $row) acfb_render_section($row);
if (!$rows && current_user_can('edit_pages')) {
    echo '<div class="mx-auto max-w-3xl px-5 py-24 text-center text-(--c-muted)">This page has no sections yet. Edit it and add sections under “Page sections”.</div>';
}
echo '</main>';
get_footer();
