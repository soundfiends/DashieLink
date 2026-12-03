<?php
/**
 * DashieLink team directory.
 *
 * Lightweight, request-cached lookup of who's who, used to show the
 * creator of each link. Exposes names and an avatar URL only, never emails.
 *
 * @package PeakURL\Features\Users
 * @since DashieLink 1.4.0
 */

declare(strict_types=1);

namespace PeakURL\Features\Users;

use PeakURL\Services\Database\PeakURL_DB;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Directory — static facade over the users table.
 */
final class Directory {

	/**
	 * Database handle.
	 *
	 * @var PeakURL_DB|null
	 */
	private static ?PeakURL_DB $db = null;

	/**
	 * Request-scoped people keyed by user ID.
	 *
	 * @var array<string, array<string, mixed>>|null
	 */
	private static ?array $people = null;

	/**
	 * Prevent instantiation.
	 */
	private function __construct() {}

	/**
	 * Provide the database handle.
	 *
	 * @param PeakURL_DB $db Database.
	 * @return void
	 */
	public static function set_db( PeakURL_DB $db ): void {
		self::$db     = $db;
		self::$people = null;
	}

	/**
	 * Clear memoised state.
	 *
	 * @return void
	 */
	public static function reset(): void {
		self::$people = null;
	}

	/**
	 * Everyone, keyed by user ID.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	public static function all(): array {
		if ( null !== self::$people ) {
			return self::$people;
		}

		self::$people = array();

		try {
			$db   = self::$db ?? new PeakURL_DB( \get_peakurl_connection() );
			$rows = $db->get_results( 'SELECT id, username, email, first_name, last_name, display_name, role FROM users ORDER BY first_name ASC, last_name ASC' );
		} catch ( \Throwable $e ) {
			return self::$people;
		}

		foreach ( is_array( $rows ) ? $rows : array() as $row ) {
			$first = trim( (string) ( $row['first_name'] ?? '' ) );
			$last  = trim( (string) ( $row['last_name'] ?? '' ) );
			$name  = trim( (string) ( $row['display_name'] ?? '' ) );
			if ( '' === $name ) {
				$name = trim( $first . ' ' . $last );
			}
			if ( '' === $name ) {
				$name = (string) ( $row['username'] ?? '' );
			}

			$email = strtolower( trim( (string) ( $row['email'] ?? '' ) ) );

			self::$people[ (string) $row['id'] ] = array(
				'id'        => (string) $row['id'],
				'name'      => $name,
				'username'  => (string) ( $row['username'] ?? '' ),
				'firstName' => $first,
				'lastName'  => $last,
				'avatarUrl' => '' !== $email
					? 'https://www.gravatar.com/avatar/' . md5( $email ) . '?d=404&s=64&r=g'
					: null,
			);
		}

		return self::$people;
	}

	/**
	 * Public card for one user (null if unknown, e.g. a deleted account).
	 *
	 * @param string $user_id User ID.
	 * @return array<string, mixed>|null
	 */
	public static function person( string $user_id ): ?array {
		if ( '' === $user_id ) {
			return null;
		}

		return self::all()[ $user_id ] ?? null;
	}
}
