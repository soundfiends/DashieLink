<?php
/**
 * DashieLink Manager role.
 *
 * A role between Editor and Administrator. It's stored as a custom role so
 * administrators can still fine-tune it under Users → Manage Roles &
 * Capabilities; "Reset" returns it to the defaults below.
 *
 * @package PeakURL\Features\Users
 * @since DashieLink 1.3.0
 */

declare(strict_types=1);

namespace PeakURL\Features\Users;

use PeakURL\Core\Auth\Roles;
use PeakURL\Core\Config\Constants;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * ManagerRole — seeds the built-in Manager role once.
 */
final class ManagerRole {

	/** Role identifier. */
	public const ID = 'manager';

	/** Option set once the role has been created. */
	public const SETTING_SEEDED = 'dashielink_manager_role_seeded';

	/** Option set once Manager has been given the user capabilities. */
	public const SETTING_USERS_GRANTED = 'dashielink_manager_users_granted';

	/**
	 * Editor capabilities plus team-wide link management, tags and API keys.
	 * No user management or site settings.
	 */
	public const CAPABILITIES = array(
		'create_users'         => true,
		'edit_users'           => true,
		'manage_api_keys'      => true,
		'manage_site_settings' => false,
		'manage_mail_delivery' => false,
		'manage_location_data' => false,
		'manage_performance'   => false,
		'manage_updates'       => false,
		'manage_integrations'  => false,
		'manage_mcp'           => false,
		'create_links'         => true,
		'view_links'           => true,
		'edit_links'           => true,
		'edit_any_link'        => true,
		'trash_links'          => true,
		'delete_links'         => true,
		'delete_any_link'      => true,
		'manage_tags'          => true,
		'view_analytics'       => true,
	);

	/**
	 * Prevent instantiation.
	 */
	private function __construct() {}

	/**
	 * Create the Manager role once (upgrade step).
	 *
	 * @param \PeakURL\Services\Database\Schema\Context $context Schema context.
	 * @param array<int, string>                        $changes Change labels.
	 * @return void
	 */
	public static function seed( $context, array &$changes ): void {
		if ( '1' === (string) $context->get_option( self::SETTING_SEEDED ) ) {
			self::grant_user_capabilities( $context, $changes );
			return;
		}

		try {
			$settings = \get_settings_api();
			$roles    = new Roles( $settings );

			if ( ! $roles->is_custom_role( self::ID ) ) {
				$roles->create_custom_role(
					self::ID,
					'Manager',
					'Manage every short link across the team, tags and brands, and API keys. Cannot manage users or site settings.'
				);
			}

			// Make these the role's defaults as well as its current capabilities.
			$settings->update_option_with_lock(
				Constants::SETTING_ROLE_CAPABILITIES,
				static function ( ?string $raw ) use ( $roles ): ?string {
					$stored = $roles->parse_role_settings( $raw ) ?? array();
					if ( ! isset( $stored['custom_roles'][ self::ID ] ) ) {
						return $raw;
					}

					$stored['custom_roles'][ self::ID ]['initial_capabilities'] = self::CAPABILITIES;
					$stored['custom_roles'][ self::ID ]['capabilities']         = self::CAPABILITIES;

					return Roles::serialize_role_settings( $stored );
				}
			);
			$roles->clear_cache();
		} catch ( \Throwable $e ) {
			// Leave the flag unset so the next upgrade tries again.
			return;
		}

		$context->update_option( self::SETTING_SEEDED, '1', false );
		$context->update_option( self::SETTING_USERS_GRANTED, '1', false );
		$changes[] = 'Added the Manager role.';
	}

	/**
	 * Give an existing Manager role Create Users and Edit Users (once).
	 *
	 * @param \PeakURL\Services\Database\Schema\Context $context Schema context.
	 * @param array<int, string>                        $changes Change labels.
	 * @return void
	 */
	private static function grant_user_capabilities( $context, array &$changes ): void {
		if ( '1' === (string) $context->get_option( self::SETTING_USERS_GRANTED ) ) {
			return;
		}

		try {
			$settings = \get_settings_api();
			$roles    = new Roles( $settings );

			$settings->update_option_with_lock(
				Constants::SETTING_ROLE_CAPABILITIES,
				static function ( ?string $raw ) use ( $roles ): ?string {
					$stored = $roles->parse_role_settings( $raw ) ?? array();
					if ( ! isset( $stored['custom_roles'][ self::ID ] ) ) {
						return $raw;
					}

					foreach ( array( 'initial_capabilities', 'capabilities' ) as $map ) {
						$stored['custom_roles'][ self::ID ][ $map ]['create_users'] = true;
						$stored['custom_roles'][ self::ID ][ $map ]['edit_users']   = true;
					}

					return Roles::serialize_role_settings( $stored );
				}
			);
			$roles->clear_cache();
		} catch ( \Throwable $e ) {
			return;
		}

		$context->update_option( self::SETTING_USERS_GRANTED, '1', false );
		$changes[] = 'Let the Manager role create and edit users.';
	}
}
