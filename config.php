<?php
/**
 * PeakURL base configuration file.
 *
 * This file contains the bootstrap settings required to run PeakURL.
 *
 * Database credentials, the site URL, and authentication keys belong here.
 * Dashboard-managed settings are stored in the database and should not be
 * added to this file.
 *
 * @package PeakURL
 * @since 1.0.0
 */

/*
 * Database settings.
 *
 * You can get this information from your hosting provider.
 */
/**
 * The name of the database for PeakURL.
 */
define( 'DB_DATABASE', 'peakurl' );

/** Database username. */
define( 'DB_USERNAME', 'peak' );

/** Database password. */
define( 'DB_PASSWORD', 'peakpass' );

/** Database hostname. */
define( 'DB_HOST', '127.0.0.1' );

/** Database port. */
define( 'DB_PORT', 3306 );

/*
 * Database table prefix.
 *
 * You can have multiple PeakURL installs in one database when each install
 * uses a unique table prefix. Use only letters, numbers, and underscores.
 */
$table_prefix = 'peakurl_';

/*
 * Site settings.
 */
/**
 * The full installed site URL.
 *
 * Use the final public URL for this PeakURL install.
 */
define( 'SITE_URL', 'http://short.test:8080' );

/*
 * Authentication keys and salts.
 *
 * These values are generated automatically during setup and are used to sign
 * session cookies and protect encrypted dashboard credentials. Changing
 * either value invalidates existing sessions and encrypted saved credentials.
 */
/** Unique key used for authentication and encryption. */
define( 'PEAKURL_AUTH_KEY', '72c1fe98bb999a1d4622801e89afb121b01529db69945b608257a2dab872a4fa' );

/** Unique salt paired with the authentication key. */
define( 'PEAKURL_AUTH_SALT', 'eca144a04270ceff559c6dac7e63d826bc4cf08af087e87022958185e493cb11' );

/*
 * Application environment settings.
 */
/**
 * PeakURL environment type.
 *
 * Typical values are 'production', 'staging', or 'development'.
 */
define( 'PEAKURL_ENV', 'production' );

/*
 * Debug mode.
 *
 * Set this to true to write PHP errors and caught exceptions to
 * `content/debug.log`.
 */
/**
 * Whether PeakURL debug mode is enabled.
 */
define( 'PEAKURL_DEBUG', false );
