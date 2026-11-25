<?php
// Minimal WordPress stubs so theme templates can render outside WordPress (parity tests).
define('ABSPATH', '/tmp/');
function esc_attr($s) { return htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8'); }
function esc_html($s) { return htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8'); }
function esc_url($s) { return htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8'); }
function home_url($p = '/') { return $p; }
function get_post_meta() { return ''; }
function wp_get_attachment_image_url() { return ''; }
function get_field() { return null; }
