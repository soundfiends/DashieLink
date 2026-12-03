<?php
/**
 * Dashboard admin notice service.
 *
 * @package PeakURL\Services
 * @since 1.0.3
 */

declare(strict_types=1);

namespace PeakURL\Services;

use PeakURL\Services\AdminNotices\Registry;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Build dashboard admin notices from core services and hooks.
 *
 * @since 1.0.3
 */
class AdminNotices {

	/**
	 * Return the current dashboard admin notices.
	 *
	 * Fires the WordPress-style `admin_notices` action with a mutable
	 * registry object so core and future extensions can register
	 * structured notices without rendering HTML directly.
	 *
	 * @param array<string, mixed> $context Notice context.
	 * @return array<int, array<string, mixed>>
	 * @since 1.0.3
	 */
	public function get_notices( array $context = array() ): array {
		$registry = new Registry();

		$this->register_core_notices( $registry, $context );

		\do_action( 'admin_notices', $registry, $context );

		$notices = \apply_filters(
			'admin_notice_items',
			$registry->all(),
			$context,
			$registry,
		);

		return is_array( $notices ) ? array_values( $notices ) : $registry->all();
	}

	/**
	 * Register the built-in PeakURL dashboard notices.
	 *
	 * @param Registry             $registry Notice registry.
	 * @param array<string, mixed> $context  Notice context.
	 * @return void
	 * @since 1.0.3
	 */
	private function register_core_notices(
		Registry $registry,
		array $context
	): void {
		$this->add_update_notice( $registry, $context );
	}

	/**
	 * Register the update-available notice when appropriate.
	 *
	 * @param Registry             $registry Notice registry.
	 * @param array<string, mixed> $context  Notice context.
	 * @return void
	 * @since 1.0.3
	 */
	private function add_update_notice(
		Registry $registry,
		array $context
	): void {
		$capabilities  = is_array( $context['capabilities'] ?? null )
			? $context['capabilities']
			: array();
		$update_status = is_array( $context['updateStatus'] ?? null )
			? $context['updateStatus']
			: array();

		if ( empty( $capabilities['manageUpdates'] ) || empty( $update_status['updateAvailable'] ) ) {
			return;
		}

		// DashieLink: only administrators see update notices, even if another
		// role has been given the Manage System Updates capability.
		$user = is_array( $context['user'] ?? null ) ? $context['user'] : array();
		if ( 'admin' !== (string) ( $user['role'] ?? '' ) ) {
			return;
		}

		$latest_version  = trim( (string) ( $update_status['latestVersion'] ?? '' ) );
		$current_version = trim( (string) ( $update_status['currentVersion'] ?? '' ) );
		$title           = '' !== $latest_version
			? sprintf(
				/* translators: %s: latest PeakURL version number. */
				__( 'PeakURL %s is available.', 'peakurl' ),
				$latest_version,
			)
			: __( 'A new PeakURL update is available.', 'peakurl' );
		// DashieLink: installing from the Updates page would replace DASHIE Link's
		// customisations, so point admins to merging the release on GitHub.
		$message = '' !== $current_version
			? sprintf(
				/* translators: %s: current version. */
				__( 'DASHIE Link is running PeakURL %s. View the <button type="button" class="underline hover:opacity-100 js-update-details-trigger">release notes</button>. Don’t install it from the Updates page, as that would overwrite DASHIE Link’s changes. Merge the release into the DashieLink GitHub repo instead.', 'peakurl' ),
				$current_version,
			)
			: __( 'View the <button type="button" class="underline hover:opacity-100 js-update-details-trigger">release notes</button>. Don’t install it from the Updates page, as that would overwrite DASHIE Link’s changes. Merge the release into the DashieLink GitHub repo instead.', 'peakurl' );

		$registry->add(
			array(
				'id'      => 'update_available',
				'type'    => 'info',
				'title'   => $title,
				'message' => $message,
			),
		);
	}
}
