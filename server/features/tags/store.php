<?php
/**
 * DashieLink link tags store.
 *
 * Holds the tag catalogue, which links have which tags, the
 * "tags are required" setting and who may manage tags.
 *
 * @package PeakURL\Features\Tags
 * @since DashieLink 1.1.0
 */

declare(strict_types=1);

namespace PeakURL\Features\Tags;

use PeakURL\Core\Errors\ApiException;
use PeakURL\Services\Database\PeakURL_DB;
use PeakURL\Utils\Date;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Store — static facade for tag data.
 */
final class Store {

	/** Setting key for the "every link needs a tag" rule. */
	public const SETTING_REQUIRE = 'dashielink_require_link_tags';

	/** Allowed colour keys (rendered by the dashboard). */
	public const COLORS = array( 'gray', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'brown' );

	/** Maximum tags on one link. */
	public const MAX_PER_LINK = 10;

	/**
	 * Database handle.
	 *
	 * @var PeakURL_DB|null
	 */
	private static ?PeakURL_DB $db = null;

	/**
	 * Request-scoped catalogue keyed by ID.
	 *
	 * @var array<string, array<string, mixed>>|null
	 */
	private static ?array $tags = null;

	/**
	 * Request-scoped link → tag IDs map.
	 *
	 * @var array<string, array<int, string>>
	 */
	private static array $link_tags = array();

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
		self::$db = $db;
		self::reset();
	}

	/**
	 * Clear memoised state.
	 *
	 * @return void
	 */
	public static function reset(): void {
		self::$tags      = null;
		self::$link_tags = array();
	}

	/**
	 * Lazy database handle.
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
	 * Shape a raw tag row.
	 *
	 * @param array<string, mixed> $row Row.
	 * @return array<string, mixed>
	 */
	private static function format( array $row ): array {
		$own_color = (string) $row['color'];
		if ( ! in_array( $own_color, self::COLORS, true ) && ! Brands::is_hex( $own_color ) ) {
			$own_color = 'gray';
		}

		// DashieLink: a tag in a brand takes the brand's colour.
		$brand_id = (string) ( $row['brand_id'] ?? '' );
		$brand    = '' !== $brand_id ? ( Brands::all()[ $brand_id ] ?? null ) : null;

		return array(
			'id'        => (string) $row['id'],
			'name'      => (string) $row['name'],
			'color'     => null !== $brand ? (string) $brand['color'] : $own_color,
			'brandId'   => null !== $brand ? (string) $brand['id'] : null,
			'brandName' => null !== $brand ? (string) $brand['name'] : null,
		);
	}

	/**
	 * All tags keyed by ID, sorted by name.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	public static function all(): array {
		if ( null !== self::$tags ) {
			return self::$tags;
		}

		try {
			$rows = self::db()->get_results( 'SELECT * FROM tags ORDER BY name ASC' );
		} catch ( \Throwable $e ) {
			$rows = array();
		}

		self::$tags = array();
		foreach ( is_array( $rows ) ? $rows : array() as $row ) {
			self::$tags[ (string) $row['id'] ] = self::format( $row );
		}

		return self::$tags;
	}

	/**
	 * Find a tag by ID or (case-insensitive) name.
	 *
	 * @param string $value ID or name.
	 * @return array<string, mixed>|null
	 */
	public static function find( string $value ): ?array {
		$value = trim( $value );
		if ( '' === $value ) {
			return null;
		}

		$tags = self::all();
		if ( isset( $tags[ $value ] ) ) {
			return $tags[ $value ];
		}

		$needle = mb_strtolower( $value );
		foreach ( $tags as $tag ) {
			if ( mb_strtolower( (string) $tag['name'] ) === $needle ) {
				return $tag;
			}
		}

		return null;
	}

	/**
	 * Whether every new link must have at least one tag.
	 *
	 * @return bool
	 */
	public static function tags_required(): bool {
		try {
			return '1' === (string) \get_settings_api()->get_option( self::SETTING_REQUIRE );
		} catch ( \Throwable $e ) {
			return false;
		}
	}

	/**
	 * Save the "tags required" setting.
	 *
	 * @param bool $required Required.
	 * @return void
	 */
	public static function set_tags_required( bool $required ): void {
		\get_settings_api()->update_option( self::SETTING_REQUIRE, $required ? '1' : '0', Date::now(), true );
	}

	/**
	 * Whether a user may create/edit/delete tags.
	 *
	 * @param array<string, mixed> $user User row.
	 * @return bool
	 */
	public static function can_manage( array $user ): bool {
		if ( 'admin' === (string) ( $user['role'] ?? '' ) ) {
			return true;
		}

		try {
			$roles = new \PeakURL\Core\Auth\Roles( \get_settings_api() );
			return $roles->has_capability( $user, 'manage_tags' );
		} catch ( \Throwable $e ) {
			return false;
		}
	}

	/**
	 * Normalise a tag name.
	 *
	 * @param mixed $value Raw name.
	 * @return string
	 */
	public static function normalize_name( mixed $value ): string {
		$name = trim( preg_replace( '/\s+/u', ' ', is_string( $value ) ? $value : '' ) ?? '' );

		if ( '' === $name ) {
			throw new ApiException( __( 'Enter a tag name.', 'peakurl' ), 422 );
		}

		if ( mb_strlen( $name ) > 64 ) {
			throw new ApiException( __( 'Tag names can be at most 64 characters.', 'peakurl' ), 422 );
		}

		return $name;
	}

	/**
	 * Normalise a colour key.
	 *
	 * @param mixed $value Raw colour.
	 * @return string
	 */
	public static function normalize_color( mixed $value ): string {
		$color = strtolower( trim( is_string( $value ) ? $value : '' ) );

		if ( Brands::is_hex( $color ) ) {
			return $color;
		}

		return in_array( $color, self::COLORS, true ) ? $color : self::COLORS[ array_rand( self::COLORS ) ];
	}

	/**
	 * Validate a brand reference for a tag (null = no brand).
	 *
	 * @param mixed $value Brand ID or name.
	 * @return string|null
	 */
	public static function normalize_brand( mixed $value ): ?string {
		$value = trim( is_string( $value ) ? $value : '' );
		if ( '' === $value || 'none' === $value ) {
			return null;
		}

		$brand = Brands::find( $value );
		if ( null === $brand ) {
			throw new ApiException( __( 'That brand does not exist.', 'peakurl' ), 422 );
		}

		return (string) $brand['id'];
	}

	/**
	 * Create a tag.
	 *
	 * @param string      $name    Name.
	 * @param string      $color   Colour key.
	 * @param string|null $user_id  Creator.
	 * @param string|null $brand_id Brand.
	 * @return array<string, mixed>
	 */
	public static function create( string $name, string $color, ?string $user_id, ?string $brand_id = null ): array {
		if ( null !== self::find( $name ) ) {
			throw new ApiException( __( 'A tag with that name already exists.', 'peakurl' ), 409 );
		}

		$id  = bin2hex( random_bytes( 10 ) );
		$now = Date::now();

		self::db()->insert(
			'tags',
			array(
				'id'         => $id,
				'name'       => $name,
				'color'      => $color,
				'brand_id'   => $brand_id,
				'created_by' => ( null !== $user_id && '' !== $user_id ) ? $user_id : null,
				'created_at' => $now,
				'updated_at' => $now,
			),
		);

		self::reset();

		return self::all()[ $id ];
	}

	/**
	 * Update a tag.
	 *
	 * @param string               $id      Tag ID.
	 * @param array<string, mixed> $changes name/color.
	 * @return array<string, mixed>
	 */
	public static function update( string $id, array $changes ): array {
		$tags = self::all();
		if ( ! isset( $tags[ $id ] ) ) {
			throw new ApiException( __( 'Tag not found.', 'peakurl' ), 404 );
		}

		$data = array();
		if ( array_key_exists( 'name', $changes ) ) {
			$name     = self::normalize_name( $changes['name'] );
			$existing = self::find( $name );
			if ( null !== $existing && $existing['id'] !== $id ) {
				throw new ApiException( __( 'A tag with that name already exists.', 'peakurl' ), 409 );
			}
			$data['name'] = $name;
		}

		if ( array_key_exists( 'color', $changes ) ) {
			$data['color'] = self::normalize_color( $changes['color'] );
		}

		if ( array_key_exists( 'brandId', $changes ) ) {
			$data['brand_id'] = self::normalize_brand( $changes['brandId'] );
		}

		if ( ! empty( $data ) ) {
			$data['updated_at'] = Date::now();
			self::db()->update( 'tags', $data, array( 'id' => $id ) );
			self::reset();

			// File this tag's unfiled links into the new brand folder.
			if ( ! empty( $data['brand_id'] ) ) {
				Brands::file_tagged_links( $id, (string) $data['brand_id'] );
			}
		}

		return self::all()[ $id ];
	}

	/**
	 * Delete a tag (removes it from every link).
	 *
	 * @param string $id Tag ID.
	 * @return void
	 */
	public static function delete( string $id ): void {
		if ( ! isset( self::all()[ $id ] ) ) {
			throw new ApiException( __( 'Tag not found.', 'peakurl' ), 404 );
		}

		self::db()->delete( 'tags', array( 'id' => $id ) );
		self::reset();
	}

	/**
	 * Number of links per tag (excluding trashed links).
	 *
	 * @return array<string, int>
	 */
	public static function link_counts(): array {
		$rows   = self::db()->get_results(
			"SELECT ut.tag_id, COUNT(*) AS total
			FROM url_tags ut
			INNER JOIN urls u ON u.id = ut.url_id
			WHERE u.status != 'trashed'
			GROUP BY ut.tag_id",
		);
		$counts = array();
		foreach ( is_array( $rows ) ? $rows : array() as $row ) {
			$counts[ (string) $row['tag_id'] ] = (int) $row['total'];
		}

		return $counts;
	}

	/**
	 * Parse a tags field from a request payload.
	 *
	 * Accepts an array or comma-separated string of tag IDs or names, plus
	 * tag objects with an `id` or `name`.
	 *
	 * @param mixed $raw Raw value.
	 * @return array<int, string>
	 */
	public static function parse_input( mixed $raw ): array {
		if ( is_string( $raw ) ) {
			$raw = '' === trim( $raw ) ? array() : explode( ',', $raw );
		}

		if ( ! is_array( $raw ) ) {
			return array();
		}

		$values = array();
		foreach ( $raw as $item ) {
			if ( is_array( $item ) ) {
				$item = $item['id'] ?? $item['name'] ?? '';
			}
			$item = trim( (string) $item );
			if ( '' !== $item ) {
				$values[] = $item;
			}
		}

		return array_values( array_unique( $values ) );
	}

	/**
	 * Whether a payload contains a tags field.
	 *
	 * @param array<string, mixed> $payload Payload.
	 * @return bool
	 */
	public static function payload_has_tags( array $payload ): bool {
		return array_key_exists( 'tags', $payload ) || array_key_exists( 'tagIds', $payload );
	}

	/**
	 * Resolve requested tags to IDs, enforcing catalogue and requirement rules.
	 *
	 * Unknown tag names are created only for users who can manage tags (so
	 * imports from Dub keep their tags); everyone else must pick existing tags.
	 *
	 * @param array<string, mixed>      $payload    Payload.
	 * @param array<string, mixed>|null $user       Acting user (null = internal).
	 * @param bool                      $is_create  Whether this is a new link.
	 * @return array<int, string>|null Tag IDs, or null when the payload doesn't set tags on update.
	 *
	 * @throws ApiException On invalid tags or a missing required tag.
	 */
	public static function resolve_for_write( array $payload, ?array $user, bool $is_create ): ?array {
		$has_tags = self::payload_has_tags( $payload );

		if ( ! $has_tags && ! $is_create ) {
			return null;
		}

		$values = self::parse_input( $payload['tagIds'] ?? $payload['tags'] ?? array() );
		$ids    = array();

		foreach ( $values as $value ) {
			$tag = self::find( $value );

			if ( null === $tag ) {
				if ( null !== $user && self::can_manage( $user ) && ! preg_match( '/^[0-9a-f]{20}$/', $value ) ) {
					$tag = self::create( self::normalize_name( $value ), self::normalize_color( '' ), (string) ( $user['id'] ?? '' ) );
				} else {
					throw new ApiException(
						sprintf(
							/* translators: %s is a tag name. */
							__( 'The tag "%s" does not exist. Ask someone who manages tags to add it.', 'peakurl' ),
							$value
						),
						422
					);
				}
			}

			$ids[] = (string) $tag['id'];
		}

		$ids = array_values( array_unique( $ids ) );

		if ( count( $ids ) > self::MAX_PER_LINK ) {
			throw new ApiException(
				sprintf(
					/* translators: %d is the maximum number of tags. */
					__( 'A link can have at most %d tags.', 'peakurl' ),
					self::MAX_PER_LINK
				),
				422
			);
		}

		if ( empty( $ids ) && self::tags_required() && null !== $user ) {
			throw new ApiException( __( 'Select at least one tag for this link.', 'peakurl' ), 422 );
		}

		return $ids;
	}

	/**
	 * Replace a link's tags.
	 *
	 * @param string             $url_id  Link ID.
	 * @param array<int, string> $tag_ids Tag IDs.
	 * @return void
	 */
	public static function sync( string $url_id, array $tag_ids ): void {
		$db = self::db();
		$db->query( 'DELETE FROM url_tags WHERE url_id = :url_id', array( 'url_id' => $url_id ) );

		$now = Date::now();
		foreach ( $tag_ids as $tag_id ) {
			$db->insert(
				'url_tags',
				array(
					'url_id'     => $url_id,
					'tag_id'     => $tag_id,
					'created_at' => $now,
				),
			);
		}

		self::$link_tags[ $url_id ] = array_values( $tag_ids );
	}

	/**
	 * Load tag IDs for many links at once.
	 *
	 * @param array<int, string> $url_ids Link IDs.
	 * @return void
	 */
	public static function preload( array $url_ids ): void {
		$url_ids = array_values( array_filter( array_map( 'strval', $url_ids ), static fn( string $id ): bool => '' !== $id && ! isset( self::$link_tags[ $id ] ) ) );

		if ( empty( $url_ids ) ) {
			return;
		}

		foreach ( $url_ids as $id ) {
			self::$link_tags[ $id ] = array();
		}

		try {
			$rows = self::db()->get_results_where_in( 'url_tags', 'url_id', $url_ids );
		} catch ( \Throwable $e ) {
			return;
		}

		foreach ( is_array( $rows ) ? $rows : array() as $row ) {
			self::$link_tags[ (string) $row['url_id'] ][] = (string) $row['tag_id'];
		}
	}

	/**
	 * Tags on a link (formatted, sorted by name).
	 *
	 * @param string $url_id Link ID.
	 * @return array<int, array<string, mixed>>
	 */
	public static function for_link( string $url_id ): array {
		if ( '' === $url_id ) {
			return array();
		}

		if ( ! isset( self::$link_tags[ $url_id ] ) ) {
			self::preload( array( $url_id ) );
		}

		$catalogue = self::all();
		$tags      = array();

		foreach ( self::$link_tags[ $url_id ] ?? array() as $tag_id ) {
			if ( isset( $catalogue[ $tag_id ] ) ) {
				$tags[] = $catalogue[ $tag_id ];
			}
		}

		usort( $tags, static fn( array $a, array $b ): int => strcasecmp( (string) $a['name'], (string) $b['name'] ) );

		return $tags;
	}
}
