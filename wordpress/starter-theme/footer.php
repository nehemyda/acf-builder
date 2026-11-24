<?php
if (!defined('ABSPATH')) exit;
$footer = function_exists('get_field') ? (get_field('acfb_footer', 'option') ?: []) : [];
acfb_section_footer($footer);
?>
</div>
<?php wp_footer(); ?>
</body>
</html>
