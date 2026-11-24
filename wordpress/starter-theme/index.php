<?php
/** Fallback (posts, archives, 404) — same chrome, simple content. */
if (!defined('ABSPATH')) exit;
get_header(); ?>
<main class="mx-auto w-full max-w-3xl px-5 py-(--sp-section) sm:px-8">
  <?php if (is_404()) : ?>
    <h1 class="font-(family-name:--font-heading) text-4xl font-bold">Page not found</h1>
    <p class="mt-4 text-(--c-muted)">Sorry, that page doesn't exist. <a class="text-(--c-primary) underline" href="<?= esc_url(home_url('/')) ?>">Go to the home page</a>.</p>
  <?php elseif (have_posts()) : while (have_posts()) : the_post(); ?>
    <article class="mb-16">
      <h1 class="font-(family-name:--font-heading) text-4xl font-bold"><?php the_title(); ?></h1>
      <div class="mt-6 space-y-4 text-lg leading-relaxed"><?php the_content(); ?></div>
    </article>
  <?php endwhile; endif; ?>
</main>
<?php get_footer();
