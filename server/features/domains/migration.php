<?php
/**
 * DashieLink multi-domain schema migration.
 *
 * Runs inside the core schema upgrade after columns and indexes are repaired:
 * - drops the single-domain UNIQUE indexes on urls.short_code / urls.alias
 *   once the per-domain unique indexes exist;
 * - makes sure a default domain exists and assigns existing links to it.
 *
 * Every step is idempotent.
 *
 * @package PeakURL\Features\Domains
 * @since DashieLink 1.0.0
 */

declare(strict_types=1);

namespace PeakURL\Features\Domains;

use PeakURL\Services\Database\Context;
use PeakURL\Services\Database\PeakURL_DB;
use PeakURL\Services\Database\Sql;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Migration — idempotent multi-domain upgrade steps.
 */
final class Migration {

	/**
	 * Legacy single-column unique indexes created by `UNIQUE` column modifiers.
	 */
	private const LEGACY_UNIQUE_INDEXES = array( 'short_code', 'alias' );

	/**
	 * Run all steps.
	 *
	 * @param Context            $context Schema context.
	 * @param array<int, string> $changes Applied change labels.
	 * @return void
	 */
	public static function run( Context $context, array &$changes ): void {
		$connection = $context->get_connection();

		if ( ! $connection->table_exists( 'urls' ) || ! $connection->table_exists( 'domains' ) ) {
			return;
		}

		self::drop_legacy_unique_indexes( $context, $changes );

		$db = new PeakURL_DB( $connection );
		Registry::set_db( $db );

		// Creating/syncing the default domain happens on first read.
		Registry::all();
		$updated = Registry::backfill_links();

		if ( $updated > 0 ) {
			$changes[] = sprintf( 'Assigned %d existing links to the default short domain.', $updated );
		}
	}

	/**
	 * Drop legacy UNIQUE(short_code) / UNIQUE(alias) once the per-domain ones exist.
	 *
	 * @param Context            $context Schema context.
	 * @param array<int, string> $changes Applied change labels.
	 * @return void
	 */
	private static function drop_legacy_unique_indexes( Context $context, array &$changes ): void {
		$connection = $context->get_connection();

		if (
			! $connection->index_exists( 'urls', 'uniq_urls_domain_short_code' ) ||
			! $connection->index_exists( 'urls', 'uniq_urls_domain_alias' )
		) {
			return;
		}

		foreach ( self::LEGACY_UNIQUE_INDEXES as $index_name ) {
			if ( ! $connection->index_exists( 'urls', $index_name ) ) {
				continue;
			}

			$context->get_pdo()->exec(
				'ALTER TABLE ' . $context->get_table_identifier( 'urls' ) .
				' DROP INDEX ' . Sql::quote_identifier( $index_name ),
			);

			$changes[] = sprintf(
				'Removed the single-domain %s index so codes can repeat across short domains.',
				$index_name
			);
		}
	}
}
