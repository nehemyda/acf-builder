<?php if (!defined('ABSPATH')) exit; ?><!doctype html>
<html <?php language_attributes(); ?>>
<head>
  <meta charset="<?php bloginfo('charset'); ?>">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <?php wp_head(); ?>
</head>
<body <?php body_class(); ?>>
<?php wp_body_open(); ?>
<div class="min-h-screen bg-(--c-bg) font-(family-name:--font-body) text-(--c-text) antialiased">
<?php
$header = function_exists('get_field') ? (get_field('acfb_header', 'option') ?: []) : [];
$header['_allow_overlay'] = acfb_page_allows_overlay();
acfb_section_header($header);
