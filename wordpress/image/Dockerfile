# ACF Builder WordPress image: official WordPress (Apache + PHP 8.3) + WP-CLI.
# One container per site environment; files live in a named volume at /var/www/html.
FROM wordpress:php8.3-apache

ARG WPCLI_VERSION=2.12.0
RUN curl -fsSL -o /usr/local/bin/wp "https://github.com/wp-cli/wp-cli/releases/download/v${WPCLI_VERSION}/wp-cli-${WPCLI_VERSION}.phar" \
 && chmod +x /usr/local/bin/wp \
 && apt-get update && apt-get install -y --no-install-recommends mariadb-client less \
 && rm -rf /var/lib/apt/lists/*

COPY php.ini /usr/local/etc/php/conf.d/acfb.ini

# Run WP-CLI as www-data so file ownership stays correct.
ENV WP_CLI_ALLOW_ROOT=0
