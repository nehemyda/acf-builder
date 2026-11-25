<?php
/**
 * Plugin Name: ACF Builder one-click login
 * Description: Signs an ACF Builder admin in to wp-admin from the dashboard with a one-time link.
 *
 * The dashboard creates a random token and the worker stores only its SHA-256 hash here as a
 * transient (60 seconds). The link works once: the transient is deleted before the login happens.
 */

defined('ABSPATH') || exit;

add_action('init', function () {
    if (!isset($_GET['acfb_login']) || !is_string($_GET['acfb_login'])) {
        return;
    }
    nocache_headers();
    $token = sanitize_text_field(wp_unslash($_GET['acfb_login']));
    $fail  = function () {
        wp_safe_redirect(add_query_arg('acfb_login_expired', '1', wp_login_url(admin_url())));
        exit;
    };
    if (!preg_match('/^[A-Za-z0-9_-]{40,64}$/', $token)) {
        $fail();
    }
    $key  = 'acfb_login_' . hash('sha256', $token);
    $data = get_transient($key);
    // Deleting is the one-time check: only the first request that deletes it may log in.
    if (!is_array($data) || empty($data['user']) || !delete_transient($key)) {
        $fail();
    }
    $user = get_user_by('id', (int) $data['user']);
    if (!$user || !user_can($user, 'manage_options')) {
        $fail();
    }
    wp_set_current_user($user->ID);
    wp_set_auth_cookie($user->ID, false, is_ssl());
    do_action('wp_login', $user->user_login, $user);
    wp_safe_redirect(admin_url());
    exit;
}, 1);

add_filter('login_message', function ($message) {
    if (isset($_GET['acfb_login_expired'])) {
        $message .= '<p class="message">' . esc_html__('That login link has expired or was already used. Use the button in ACF Builder again, or sign in below.') . '</p>';
    }
    return $message;
});
