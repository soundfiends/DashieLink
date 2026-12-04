<?php
/**
 * DashieLink multi-domain registry.
 *
 * Central, request-scoped access to the short domains this install serves,
 * plus the per-user domain access rules used across links and analytics.
 *
 * Rules:
 * - The default domain always matches the Site URL host (the dashboard domain).
 * - Every link belongs to exactly one domain (urls.domain_id). An empty
 *   domain_id is treated as the default domain for robustness.
 * - Administrators can use every domain. Other users can use every domain
 *   unless an administrator has assigned them specific domains, in which case
 *   they are limited to those.
 *
 * @package PeakURL\Features\Domains
 * @since DashieLink 1.0.0
 */

declare(strict_types=1);

namespace PeakURL\Features\Domains;

use PeakURL\Core\Errors\ApiException;
use PeakURL\Services\Database\PeakURL_DB;
use PeakURL\Utils\Date;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Registry — static facade for domain lookups and access scoping.
 */
final class Registry {

	/**
	 * Database handle.
	 *
	 * @var PeakURL_DB|null
	 */
	private static ?PeakURL_DB $db = null;

	/**
	 * Request-scoped domain rows keyed by ID.
	 *
	 * @var array<string, array<string, mixed>>|null
	 */
	private static ?array $domains = null;

	/**
	 * Request-scoped user assignment memo keyed by user ID.
	 *
	 * @var array<string, array<int, string>>
	 */
	private static array $assignments = array();

	/**
	 * Host override used by tests and CLI.
	 *
	 * @var string|null
	 */
	private static ?string $host_override = null;

	/**
	 * Prevent instantiation.
	 */
	private function __construct() {}

	/**
	 * Provide the database handle (called by the application bootstrap).
	 *
	 * @param PeakURL_DB $db Database handle.
	 * @return void
	 */
	public static function set_db( PeakURL_DB $db ): void {
		self::$db = $db;
		self::reset();
	}

	/**
	 * Clear request-scoped memoised state.
	 *
	 * @return void
	 */
	public static function reset(): void {
		self::$domains     = null;
		self::$assignments = array();
	}

	/**
	 * Override the request host (tests/CLI).
	 *
	 * @param string|null $host Host or null to use the real request.
	 * @return void
	 */
	public static function set_host_override( ?string $host ): void {
		self::$host_override = $host;
	}

	/**
	 * Resolve the database handle lazily.
	 *
	 * @return PeakURL_DB
	 */
	private static function db(): PeakURL_DB {
		if ( null === self::$db ) {
			self::$db = new PeakURL_DB( \get_peakurl_connection() );
		}

		return self::$db;
	}

	/**
	 * Normalise a hostname: lowercase, no scheme, path, port or trailing dot.
	 *
	 * @param string $host Raw host, hostname or URL.
	 * @return string Normalised hostname or empty string.
	 */
	public static function normalize_host( string $host ): string {
		$host = strtolower( trim( $host ) );

		if ( '' === $host ) {
			return '';
		}

		if ( str_contains( $host, '://' ) ) {
			$parsed = parse_url( $host, PHP_URL_HOST );
			$host   = is_string( $parsed ) ? $parsed : '';
		}

		$host = preg_replace( '#[/?\#].*$#', '', $host ) ?? '';
		$host = preg_replace( '/:\d+$/', '', $host ) ?? '';

		return rtrim( $host, '.' );
	}

	/**
	 * Validate a hostname for storage.
	 *
	 * @param string $host Normalised hostname.
	 * @return bool
	 */
	public static function is_valid_host( string $host ): bool {
		if ( '' === $host || strlen( $host ) > 191 ) {
			return false;
		}

		if ( 'localhost' === $host ) {
			return true;
		}

		return 1 === preg_match(
			'/^(?=.{1,191}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/',
			$host
		);
	}

	/**
	 * Hostname of the configured Site URL (the dashboard / default domain).
	 *
	 * @return string
	 */
	public static function site_host(): string {
		try {
			return self::normalize_host( (string) \get_site_url() );
		} catch ( \Throwable $e ) {
			return '';
		}
	}

	/**
	 * Load all domains (default first), creating the default when missing.
	 *
	 * @return array<string, array<string, mixed>> Rows keyed by ID.
	 */
	public static function all(): array {
		if ( null !== self::$domains ) {
			return self::$domains;
		}

		$rows = array();

		try {
			$rows = self::db()->get_results(
				'SELECT * FROM domains ORDER BY is_default DESC, hostname ASC',
			);
		} catch ( \Throwable $e ) {
			// Table missing (pre-upgrade) — behave as a single-domain install.
			self::$domains = array();
			return self::$domains;
		}

		$rows = self::sync_default( is_array( $rows ) ? $rows : array() );

		$domains = array();
		foreach ( $rows as $row ) {
			$domains[ (string) $row['id'] ] = self::format_row( $row );
		}

		self::$domains = $domains;

		return self::$domains;
	}

	/**
	 * Make sure exactly one default domain exists and matches the Site URL host.
	 *
	 * @param array<int, array<string, mixed>> $rows Raw rows.
	 * @return array<int, array<string, mixed>> Possibly updated rows.
	 */
	private static function sync_default( array $rows ): array {
		$site_host = self::site_host();
		$default   = null;

		foreach ( $rows as $row ) {
			if ( ! empty( $row['is_default'] ) ) {
				$default = $row;
				break;
			}
		}

		if ( null === $default ) {
			if ( '' === $site_host ) {
				return $rows;
			}

			// Reuse an existing row for the site host when present.
			foreach ( $rows as $row ) {
				if ( (string) $row['hostname'] === $site_host ) {
					self::db()->query(
						'UPDATE domains SET is_default = 1, updated_at = :now WHERE id = :id',
						array(
							'now' => Date::now(),
							'id'  => (string) $row['id'],
						),
					);
					return self::reload_rows();
				}
			}

			$now = Date::now();
			self::db()->insert(
				'domains',
				array(
					'id'                => bin2hex( random_bytes( 10 ) ),
					'hostname'          => $site_host,
					'is_default'        => 1,
					'root_redirect_url' => null,
					'created_at'        => $now,
					'updated_at'        => $now,
				),
			);

			$rows = self::reload_rows();
			self::backfill_links();
			return $rows;
		}

		if ( '' !== $site_host && (string) $default['hostname'] !== $site_host ) {
			// Site URL changed: move the default to the new host. If another
			// domain row already uses that host, promote it instead.
			$existing = null;
			foreach ( $rows as $row ) {
				if ( (string) $row['hostname'] === $site_host ) {
					$existing = $row;
				}
			}

			$now = Date::now();
			if ( null !== $existing ) {
				self::db()->query(
					'UPDATE domains SET is_default = 0, updated_at = :now WHERE id = :id',
					array(
						'now' => $now,
						'id'  => (string) $default['id'],
					),
				);
				self::db()->query(
					'UPDATE domains SET is_default = 1, updated_at = :now WHERE id = :id',
					array(
						'now' => $now,
						'id'  => (string) $existing['id'],
					),
				);
			} else {
				self::db()->query(
					'UPDATE domains SET hostname = :hostname, updated_at = :now WHERE id = :id',
					array(
						'hostname' => $site_host,
						'now'      => $now,
						'id'       => (string) $default['id'],
					),
				);
			}

			return self::reload_rows();
		}

		return $rows;
	}

	/**
	 * Re-read raw rows.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private static function reload_rows(): array {
		$rows = self::db()->get_results(
			'SELECT * FROM domains ORDER BY is_default DESC, hostname ASC',
		);

		return is_array( $rows ) ? $rows : array();
	}

	/**
	 * Assign links with no domain to the default domain.
	 *
	 * @return int Number of links updated.
	 */
	public static function backfill_links(): int {
		$default_id = self::raw_default_id();

		if ( '' === $default_id ) {
			return 0;
		}

		try {
			return self::db()->query(
				"UPDATE urls SET domain_id = :domain_id WHERE domain_id = ''",
				array( 'domain_id' => $default_id ),
			);
		} catch ( \Throwable $e ) {
			return 0;
		}
	}

	/**
	 * Read the default domain ID straight from the table.
	 *
	 * @return string
	 */
	private static function raw_default_id(): string {
		try {
			return (string) ( self::db()->get_var(
				'SELECT id FROM domains WHERE is_default = 1 ORDER BY created_at ASC LIMIT 1',
			) ?? '' );
		} catch ( \Throwable $e ) {
			return '';
		}
	}

	/**
	 * Shape a raw row for internal and API use.
	 *
	 * @param array<string, mixed> $row Raw row.
	 * @return array<string, mixed>
	 */
	private static function format_row( array $row ): array {
		return array(
			'id'              => (string) $row['id'],
			'hostname'        => (string) $row['hostname'],
			'isDefault'       => ! empty( $row['is_default'] ),
			'rootRedirectUrl' => (string) ( $row['root_redirect_url'] ?? '' ),
			// Default short domain for new links (separate from the platform domain).
			'isLinkDefault'   => ! empty( $row['is_link_default'] ),
			// False when the domain is kept off new links (existing links still work).
			'linksEnabled'    => ! array_key_exists( 'links_enabled', $row ) || ! empty( $row['links_enabled'] ),
			// DashieLink: setup status (admin only; see Domains\Checker).
			'cpanelManaged'   => ! empty( $row['cpanel_managed'] ),
			'setup'           => is_string( $row['setup_json'] ?? null ) ? json_decode( (string) $row['setup_json'], true ) : null,
			'createdAt'       => (string) ( $row['created_at'] ?? '' ),
			'updatedAt'       => (string) ( $row['updated_at'] ?? '' ),
		);
	}

	/**
	 * Get a domain by ID ('' resolves to the default).
	 *
	 * @param string $id Domain ID.
	 * @return array<string, mixed>|null
	 */
	public static function get( string $id ): ?array {
		$domains = self::all();

		if ( '' === $id ) {
			return self::default_domain();
		}

		return $domains[ $id ] ?? null;
	}

	/**
	 * Get the default domain.
	 *
	 * @return array<string, mixed>|null
	 */
	public static function default_domain(): ?array {
		foreach ( self::all() as $domain ) {
			if ( ! empty( $domain['isDefault'] ) ) {
				return $domain;
			}
		}

		return null;
	}

	/**
	 * Get the default domain ID ('' when domains are unavailable).
	 *
	 * @return string
	 */
	public static function default_id(): string {
		$default = self::default_domain();

		return null !== $default ? (string) $default['id'] : '';
	}

	/**
	 * Whether new links may be created on a domain ('' = platform default).
	 *
	 * @param string $id Domain ID.
	 * @return bool
	 */
	public static function links_enabled( string $id ): bool {
		$domain = self::get( $id );

		return null === $domain || ! empty( $domain['linksEnabled'] );
	}

	/**
	 * Default short domain for new links.
	 *
	 * The domain marked as the link default, else the platform domain, else the
	 * first domain that accepts new links.
	 *
	 * @return string Domain ID ('' when domains are unavailable).
	 */
	public static function link_default_id(): string {
		$candidates = array();
		foreach ( self::all() as $id => $domain ) {
			if ( ! empty( $domain['linksEnabled'] ) ) {
				$candidates[ (string) $id ] = $domain;
			}
		}

		foreach ( $candidates as $id => $domain ) {
			if ( ! empty( $domain['isLinkDefault'] ) ) {
				return $id;
			}
		}

		$platform = self::default_id();
		if ( isset( $candidates[ $platform ] ) ) {
			return $platform;
		}

		return (string) ( array_key_first( $candidates ) ?? $platform );
	}

	/**
	 * Resolve a domain ID, mapping '' and unknown IDs to the default.
	 *
	 * @param string $id Domain ID.
	 * @return string
	 */
	public static function resolve_id( string $id ): string {
		$domain = self::get( $id );

		return null !== $domain ? (string) $domain['id'] : self::default_id();
	}

	/**
	 * Find a domain by hostname.
	 *
	 * @param string $host Host or URL.
	 * @return array<string, mixed>|null
	 */
	public static function find_by_host( string $host ): ?array {
		$host = self::normalize_host( $host );

		if ( '' === $host ) {
			return null;
		}

		foreach ( self::all() as $domain ) {
			if ( $domain['hostname'] === $host ) {
				return $domain;
			}
		}

		return null;
	}

	/**
	 * Find a domain by ID or hostname.
	 *
	 * @param string $value Domain ID or hostname.
	 * @return array<string, mixed>|null
	 */
	public static function find( string $value ): ?array {
		$value = trim( $value );

		if ( '' === $value ) {
			return null;
		}

		$domains = self::all();

		return $domains[ $value ] ?? self::find_by_host( $value );
	}

	/**
	 * Current request hostname.
	 *
	 * @return string
	 */
	public static function request_host(): string {
		if ( null !== self::$host_override ) {
			return self::normalize_host( self::$host_override );
		}

		return self::normalize_host( (string) ( $_SERVER['HTTP_HOST'] ?? $_SERVER['SERVER_NAME'] ?? '' ) ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
	}

	/**
	 * Domain the current request arrived on (null when not a registered domain).
	 *
	 * @return array<string, mixed>|null
	 */
	public static function request_domain(): ?array {
		return self::find_by_host( self::request_host() );
	}

	/**
	 * Domain ID used to resolve public short links for this request.
	 *
	 * Unregistered hosts (e.g. a server IP or preview URL) fall back to the
	 * default domain so existing behaviour is preserved.
	 *
	 * @return string
	 */
	public static function request_domain_id(): string {
		$domain = self::request_domain();

		return null !== $domain ? (string) $domain['id'] : self::default_id();
	}

	/**
	 * Whether the request arrived on a registered non-default domain.
	 *
	 * @return bool
	 */
	public static function is_alias_request(): bool {
		$domain = self::request_domain();

		return null !== $domain && empty( $domain['isDefault'] );
	}

	/**
	 * Base URL for a domain (scheme and install path taken from the Site URL).
	 *
	 * @param string $domain_id Domain ID ('' = default).
	 * @return string URL without trailing slash.
	 */
	public static function base_url( string $domain_id ): string {
		$site_url = rtrim( (string) \get_site_url(), '/' );
		$domain   = self::get( $domain_id );

		if ( null === $domain || ! empty( $domain['isDefault'] ) ) {
			return $site_url;
		}

		// Extra short domains are always served over HTTPS (cPanel AutoSSL),
		// even if the Site URL was saved as http://. Local test hosts keep http.
		$host   = (string) $domain['hostname'];
		$scheme = ( 'localhost' === $host || str_ends_with( $host, '.test' ) || str_ends_with( $host, '.localhost' ) )
			? (string) ( parse_url( $site_url, PHP_URL_SCHEME ) ?: 'http' )
			: 'https';
		$path   = rtrim( (string) ( parse_url( $site_url, PHP_URL_PATH ) ?? '' ), '/' );

		return $scheme . '://' . $domain['hostname'] . $path;
	}

	/**
	 * Build the public short URL for a code on a domain.
	 *
	 * @param string $domain_id Domain ID.
	 * @param string $code      Alias or short code.
	 * @return string
	 */
	public static function short_url( string $domain_id, string $code ): string {
		$base = self::base_url( $domain_id );

		if ( '' === $base || '' === $code ) {
			return '';
		}

		return $base . '/' . ltrim( $code, '/' );
	}

	/**
	 * Domain IDs explicitly assigned to a user.
	 *
	 * @param string $user_id User ID.
	 * @return array<int, string>
	 */
	public static function assigned_ids( string $user_id ): array {
		if ( '' === $user_id ) {
			return array();
		}

		if ( isset( self::$assignments[ $user_id ] ) ) {
			return self::$assignments[ $user_id ];
		}

		try {
			$ids = self::db()->get_col(
				'SELECT domain_id FROM user_domains WHERE user_id = :user_id',
				array( 'user_id' => $user_id ),
			);
		} catch ( \Throwable $e ) {
			$ids = array();
		}

		$known = self::all();
		$ids   = array_values(
			array_filter(
				array_map( 'strval', is_array( $ids ) ? $ids : array() ),
				static fn( string $id ): bool => isset( $known[ $id ] ),
			)
		);

		self::$assignments[ $user_id ] = $ids;

		return $ids;
	}

	/**
	 * Replace a user's domain assignments.
	 *
	 * @param string             $user_id    User ID.
	 * @param array<int, string> $domain_ids Domain IDs (empty = all domains).
	 * @return array<int, string> Stored IDs.
	 */
	public static function set_assigned_ids( string $user_id, array $domain_ids ): array {
		$known      = self::all();
		$domain_ids = array_values(
			array_unique(
				array_filter(
					array_map( 'strval', $domain_ids ),
					static fn( string $id ): bool => isset( $known[ $id ] ),
				)
			)
		);

		$db = self::db();
		$db->begin_transaction();

		try {
			$db->query(
				'DELETE FROM user_domains WHERE user_id = :user_id',
				array( 'user_id' => $user_id ),
			);

			$now = Date::now();
			foreach ( $domain_ids as $domain_id ) {
				$db->insert(
					'user_domains',
					array(
						'user_id'    => $user_id,
						'domain_id'  => $domain_id,
						'created_at' => $now,
					),
				);
			}

			$db->commit();
		} catch ( \Throwable $e ) {
			$db->roll_back();
			throw $e;
		}

		unset( self::$assignments[ $user_id ] );

		return $domain_ids;
	}

	/**
	 * Whether a user is an administrator.
	 *
	 * @param array<string, mixed> $user User row.
	 * @return bool
	 */
	private static function is_admin( array $user ): bool {
		return 'admin' === (string) ( $user['role'] ?? '' );
	}

	/**
	 * Domain IDs a user may use, or null for all domains.
	 *
	 * @param array<string, mixed> $user User row.
	 * @return array<int, string>|null
	 */
	public static function allowed_ids( array $user ): ?array {
		if ( self::is_admin( $user ) || empty( self::all() ) ) {
			return null;
		}

		$ids = self::assigned_ids( (string) ( $user['id'] ?? '' ) );

		return empty( $ids ) ? null : $ids;
	}

	/**
	 * Whether a user may see or act on links in a domain.
	 *
	 * @param array<string, mixed> $user      User row.
	 * @param string               $domain_id Domain ID ('' = default).
	 * @return bool
	 */
	public static function can_access( array $user, string $domain_id ): bool {
		$allowed = self::allowed_ids( $user );

		if ( null === $allowed ) {
			return true;
		}

		return in_array( self::resolve_id( $domain_id ), $allowed, true );
	}

	/**
	 * Whether a user may act on a link row.
	 *
	 * @param array<string, mixed> $user User row.
	 * @param array<string, mixed> $link Link row (raw or formatted).
	 * @return bool
	 */
	public static function can_access_link( array $user, array $link ): bool {
		return self::can_access( $user, (string) ( $link['domain_id'] ?? $link['domainId'] ?? '' ) );
	}

	/**
	 * Throw a not-found error when a user may not access a link's domain.
	 *
	 * @param array<string, mixed>      $user User row.
	 * @param array<string, mixed>|null $link Link row.
	 * @return void
	 *
	 * @throws ApiException When access is denied.
	 */
	public static function assert_link_access( array $user, ?array $link ): void {
		if ( null !== $link && ! self::can_access_link( $user, $link ) ) {
			throw new ApiException( __( 'URL not found.', 'peakurl' ), 404 );
		}
	}

	/**
	 * Add SQL conditions limiting a links query to the user's domains.
	 *
	 * @param array<string, mixed>       $user        User row.
	 * @param array<int, string>         $conditions  SQL conditions.
	 * @param array<string, string|int> $params      Bound params.
	 * @param string                     $table_alias URL table alias.
	 * @return void
	 */
	public static function scope( array $user, array &$conditions, array &$params, string $table_alias = 'u' ): void {
		$allowed = self::allowed_ids( $user );

		if ( null === $allowed ) {
			return;
		}

		$placeholders = array();
		foreach ( array_values( $allowed ) as $index => $domain_id ) {
			$key            = 'scope_domain_' . $index;
			$placeholders[] = ':' . $key;
			$params[ $key ] = $domain_id;
		}

		$column = ( '' !== $table_alias ? $table_alias . '.' : '' ) . 'domain_id';
		$clause = $column . ' IN (' . implode( ', ', $placeholders ) . ')';

		if ( in_array( self::default_id(), $allowed, true ) ) {
			$clause = '(' . $clause . ' OR ' . $column . " = '')";
		}

		$conditions[] = $clause;
	}

	/**
	 * Domains a user may use (formatted rows).
	 *
	 * @param array<string, mixed> $user User row.
	 * @return array<int, array<string, mixed>>
	 */
	public static function domains_for_user( array $user ): array {
		$allowed = self::allowed_ids( $user );
		$domains = array();

		foreach ( self::all() as $id => $domain ) {
			if ( null === $allowed || in_array( $id, $allowed, true ) ) {
				$domains[] = $domain;
			}
		}

		return $domains;
	}

	/**
	 * Default domain for new links created by a user.
	 *
	 * @param array<string, mixed> $user User row.
	 * @return string Domain ID ('' when domains are unavailable).
	 */
	public static function default_for_user( array $user ): string {
		$allowed = self::allowed_ids( $user );
		$default = self::link_default_id();

		if ( null === $allowed || in_array( $default, $allowed, true ) ) {
			return $default;
		}

		// DashieLink: first assigned domain that still accepts new links.
		foreach ( $allowed as $domain_id ) {
			if ( self::links_enabled( (string) $domain_id ) ) {
				return (string) $domain_id;
			}
		}

		return '';
	}

	/**
	 * Resolve the domain a user is writing a link to.
	 *
	 * @param array<string, mixed> $user       User row.
	 * @param mixed                $input      Domain ID or hostname from the request (null/'' = user default).
	 * @param string|null          $current_id Domain the link is already on (edits may keep it even if it's closed to new links).
	 * @return string Domain ID.
	 *
	 * @throws ApiException When the domain is unknown or not permitted.
	 */
	public static function resolve_for_write( array $user, mixed $input, ?string $current_id = null ): string {
		if ( empty( self::all() ) ) {
			return '';
		}

		$value = is_string( $input ) ? trim( $input ) : '';

		if ( '' === $value ) {
			$domain_id = self::default_for_user( $user );
			if ( '' === $domain_id ) {
				throw new ApiException( __( 'You do not have access to any short domains.', 'peakurl' ), 403 );
			}
			return $domain_id;
		}

		$domain = self::find( $value );

		if ( null === $domain ) {
			throw new ApiException(
				sprintf(
					/* translators: %s is a hostname. */
					__( 'The short domain "%s" is not set up on this install.', 'peakurl' ),
					$value
				),
				422
			);
		}

		if ( ! self::links_enabled( (string) $domain['id'] ) && (string) $domain['id'] !== $current_id ) {
			throw new ApiException(
				sprintf(
					/* translators: %s is a hostname. */
					__( '%s isn’t available for new short links. Choose another domain.', 'peakurl' ),
					(string) $domain['hostname']
				),
				422
			);
		}

		if ( ! self::can_access( $user, (string) $domain['id'] ) ) {
			throw new ApiException(
				sprintf(
					/* translators: %s is a hostname. */
					__( 'You do not have permission to use the short domain "%s".', 'peakurl' ),
					(string) $domain['hostname']
				),
				403
			);
		}

		return (string) $domain['id'];
	}
}
