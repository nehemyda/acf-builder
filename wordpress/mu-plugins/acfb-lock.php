<?php
/**
 * Plugin Name: ACF Builder site lock
 * Description: Keeps the live site read-only (edit on staging, then publish from ACF Builder) and turns off automatic updates.
 *
 * The worker sets ACFB_ENV in wp-config.php ("staging" or "live"). On live, wp-admin is view-only:
 * no saving, no plugin/theme installs or updates, no file editing. An Admin can unlock live for a
 * short time from the dashboard (option acfb_unlock_until); it locks again on its own and on every
 * publish. WP-CLI (the platform's own steps) is never blocked, and neither is the public contact form.
 * Plugin and WordPress updates happen on staging only, from the dashboard, then get published.
 */

defined('ABSPATH') || exit;

// Never update anything by itself: staging and live must stay the same until someone publishes.
add_filter('automatic_updater_disabled', '__return_true');
add_filter('auto_update_core', '__return_false');
add_filter('auto_update_plugin', '__return_false');
add_filter('auto_update_theme', '__return_false');
add_filter('auto_update_translation', '__return_false');

function acfb_env(): string
{
    return defined('ACFB_ENV') ? (string) ACFB_ENV : 'staging';
}

function acfb_unlocked_until(): int
{
    return (int) get_option('acfb_unlock_until', 0);
}

function acfb_locked(): bool
{
    if (acfb_env() !== 'live' || (defined('WP_CLI') && WP_CLI)) {
        return false;
    }
    return acfb_unlocked_until() < time();
}

if (acfb_locked()) {
    // No installing, updating, deleting or editing plugins/themes (also hides those screens' buttons).
    if (!defined('DISALLOW_FILE_MODS')) {
        define('DISALLOW_FILE_MODS', true);
    }
    if (!defined('DISALLOW_FILE_EDIT')) {
        define('DISALLOW_FILE_EDIT', true);
    }
    add_filter('xmlrpc_enabled', '__return_false');

    $acfb_refuse = function (): void {
        wp_die(
            '<h1>This is the live site — it is read-only</h1><p>Make changes on the <strong>staging</strong> site (or with the AI chat in ACF Builder), then click <strong>Publish staging → live</strong>. Nothing was saved.</p><p><a href="javascript:history.back()">Go back</a></p>',
            'Live site is read-only',
            ['response' => 423]
        );
    };

    // Any change made in wp-admin arrives as a POST: refuse it, except a few harmless UI calls.
    add_action('admin_init', function () use ($acfb_refuse) {
        if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST' || !is_user_logged_in()) {
            return;
        }
        $action = isset($_REQUEST['action']) && is_string($_REQUEST['action']) ? sanitize_key(wp_unslash($_REQUEST['action'])) : '';
        $allowed = ['heartbeat', 'acfb_contact', 'closed-postboxes', 'meta-box-order', 'wp-remove-post-lock', 'dashboard-widgets', 'get-community-events', 'wp-compression-test', 'logged-in'];
        if (in_array($action, $allowed, true)) {
            return;
        }
        if (wp_doing_ajax()) {
            wp_send_json_error(['message' => 'The live site is read-only. Edit on staging, then publish.'], 423);
        }
        $acfb_refuse();
    }, 0);

    // Block editor, Rank Math, ACF etc. save through the REST API.
    add_filter('rest_pre_dispatch', function ($result, $server, $request) {
        if (!is_user_logged_in() || in_array($request->get_method(), ['GET', 'HEAD', 'OPTIONS'], true)) {
            return $result;
        }
        return new WP_Error('acfb_live_locked', 'The live site is read-only. Edit on staging, then publish.', ['status' => 423]);
    }, 0, 3);
}

// Staging: remember when someone last changed something in wp-admin (save, settings, plugin
// install…), so the dashboard knows there is something new to publish. The platform's own steps
// (WP-CLI) are tracked by the dashboard itself.
function acfb_mark_changed(): void
{
    if (acfb_env() === 'live' || (defined('WP_CLI') && WP_CLI)) {
        return;
    }
    update_option('acfb_changed_at', time(), false);
}

if (acfb_env() !== 'live') {
    foreach (['activated_plugin', 'deactivated_plugin', 'deleted_plugin', 'upgrader_process_complete', 'switch_theme', 'add_attachment', 'delete_attachment'] as $acfb_hook) {
        add_action($acfb_hook, 'acfb_mark_changed');
    }
    add_action('shutdown', function () {
        if (!is_user_logged_in() || in_array($_SERVER['REQUEST_METHOD'] ?? 'GET', ['GET', 'HEAD', 'OPTIONS'], true) || http_response_code() >= 400) {
            return;
        }
        $action = isset($_REQUEST['action']) && is_string($_REQUEST['action']) ? sanitize_key(wp_unslash($_REQUEST['action'])) : '';
        // Pure UI calls (autosave heartbeat, panel order, post locks) change nothing on the site.
        if (in_array($action, ['heartbeat', 'acfb_contact', 'closed-postboxes', 'meta-box-order', 'wp-remove-post-lock', 'dashboard-widgets', 'get-community-events', 'wp-compression-test', 'rest-nonce'], true)) {
            return;
        }
        acfb_mark_changed();
    });
}

// Say where you are, on every wp-admin screen.
add_action('admin_notices', function () {
    if (acfb_env() !== 'live') {
        return;
    }
    if (acfb_locked()) {
        echo '<div class="notice notice-error"><p><strong>🔒 Live site — read-only.</strong> Make changes on the staging site or with the AI chat in ACF Builder, then publish. Saving here is turned off.</p></div>';
        return;
    }
    $left = human_time_diff(time(), acfb_unlocked_until());
    echo '<div class="notice notice-warning"><p><strong>🔓 Live site unlocked for another ' . esc_html($left) . '.</strong> Page text and photo edits are merged back into the design; anything else changed here (plugins, settings) is replaced by staging at the next publish.</p></div>';
});

add_action('admin_bar_menu', function (WP_Admin_Bar $bar) {
    $live = acfb_env() === 'live';
    $title = $live ? (acfb_locked() ? '🔒 LIVE · read-only' : '🔓 LIVE · unlocked') : 'STAGING';
    $bar->add_node([
        'id'    => 'acfb-env',
        'title' => esc_html($title),
        'meta'  => ['title' => $live ? 'Edit on staging, then publish from ACF Builder' : 'Staging site: edit here, then publish from ACF Builder'],
    ]);
}, 100);
