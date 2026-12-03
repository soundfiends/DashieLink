<?php
/**
 * DashieLink brands.
 *
 * A brand (Hit Network, Triple M, LiSTNR…) is a coloured folder for links.
 * Tags belong to a brand and take its colour; links are filed into the
 * brand folder of their tag automatically, and can be moved by hand.
 *
 * @package PeakURL\Features\Tags
 * @since DashieLink 1.2.0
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
 * Brands — static facade for brand (folder) data.
 */
final class Brands {

	/** Option set once the default brands have been seeded. */
	public const SETTING_SEEDED = 'dashielink_brands_seeded';

	/** Brands created on first upgrade. */
	public const DEFAULTS = array(
		array( 'Hit Network', '#1ececa' ),
		array( 'Triple M', '#ffc20f' ),
		array( 'LiSTNR', '#10b981' ),
	);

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
	private static ?array $brands = null;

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
		self::$brands = null;
	}

	/**
	 * Clear memoised state.
	 *
	 * @return void
	 */
	public static function reset(): void {
		self::$brands = null;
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
	 * Whether a value is a #rrggbb colour.
	 *
	 * @param string $value Value.
	 * @return bool
	 */
	public static function is_hex( string $value ): bool {
		return 1 === preg_match( '/^#[0-9a-f]{6}$/i', $value );
	}

	/**
	 * All brands keyed by ID, in display order.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	public static function all(): array {
		if ( null !== self::$brands ) {
			return self::$brands;
		}

		try {
			$rows = self::db()->get_results( 'SELECT * FROM brands ORDER BY sort_order ASC, name ASC' );
		} catch ( \Throwable $e ) {
			$rows = array();
		}

		self::$brands = array();
		foreach ( is_array( $rows ) ? $rows : array() as $row ) {
			self::$brands[ (string) $row['id'] ] = array(
				'id'    => (string) $row['id'],
				'name'  => (string) $row['name'],
				'color' => self::is_hex( (string) $row['color'] ) ? strtolower( (string) $row['color'] ) : '#64748b',
			);
		}

		return self::$brands;
	}

	/**
	 * Find a brand by ID or (case-insensitive) name.
	 *
	 * @param string $value ID or name.
	 * @return array<string, mixed>|null
	 */
	public static function find( string $value ): ?array {
		$value = trim( $value );
		if ( '' === $value ) {
			return null;
		}

		$brands = self::all();
		if ( isset( $brands[ $value ] ) ) {
			return $brands[ $value ];
		}

		$needle = mb_strtolower( $value );
		foreach ( $brands as $brand ) {
			if ( mb_strtolower( (string) $brand['name'] ) === $needle ) {
				return $brand;
			}
		}

		return null;
	}

	/**
	 * Validate a brand name.
	 *
	 * @param mixed $value Raw name.
	 * @return string
	 */
	public static function normalize_name( mixed $value ): string {
		$name = trim( preg_replace( '/\s+/u', ' ', is_string( $value ) ? $value : '' ) ?? '' );

		if ( '' === $name ) {
			throw new ApiException( __( 'Enter a brand name.', 'peakurl' ), 422 );
		}

		if ( mb_strlen( $name ) > 64 ) {
			throw new ApiException( __( 'Brand names can be at most 64 characters.', 'peakurl' ), 422 );
		}

		return $name;
	}

	/**
	 * Validate a brand colour.
	 *
	 * @param mixed $value Raw colour.
	 * @return string
	 */
	public static function normalize_color( mixed $value ): string {
		$color = strtolower( trim( is_string( $value ) ? $value : '' ) );
		if ( 1 === preg_match( '/^[0-9a-f]{6}$/', $color ) ) {
			$color = '#' . $color;
		}

		if ( ! self::is_hex( $color ) ) {
			throw new ApiException( __( 'Choose a brand colour like #1ececa.', 'peakurl' ), 422 );
		}

		return $color;
	}

	/**
	 * Create a brand.
	 *
	 * @param string $name  Name.
	 * @param string $color Hex colour.
	 * @return array<string, mixed>
	 */
	public static function create( string $name, string $color ): array {
		if ( null !== self::find( $name ) ) {
			throw new ApiException( __( 'A brand with that name already exists.', 'peakurl' ), 409 );
		}

		$id    = bin2hex( random_bytes( 10 ) );
		$now   = Date::now();
		$order = 0;
		foreach ( self::all() as $unused ) {
			++$order;
		}

		self::db()->insert(
			'brands',
			array(
				'id'         => $id,
				'name'       => $name,
				'color'      => $color,
				'sort_order' => $order,
				'created_at' => $now,
				'updated_at' => $now,
			),
		);

		self::reset();
		Store::reset();

		return self::all()[ $id ];
	}

	/**
	 * Update a brand.
	 *
	 * @param string               $id      Brand ID.
	 * @param array<string, mixed> $changes name/color.
	 * @return array<string, mixed>
	 */
	public static function update( string $id, array $changes ): array {
		if ( ! isset( self::all()[ $id ] ) ) {
			throw new ApiException( __( 'Brand not found.', 'peakurl' ), 404 );
		}

		$data = array();
		if ( array_key_exists( 'name', $changes ) ) {
			$name     = self::normalize_name( $changes['name'] );
			$existing = self::find( $name );
			if ( null !== $existing && $existing['id'] !== $id ) {
				throw new ApiException( __( 'A brand with that name already exists.', 'peakurl' ), 409 );
			}
			$data['name'] = $name;
		}

		if ( array_key_exists( 'color', $changes ) ) {
			$data['color'] = self::normalize_color( $changes['color'] );
		}

		if ( ! empty( $data ) ) {
			$data['updated_at'] = Date::now();
			self::db()->update( 'brands', $data, array( 'id' => $id ) );
			self::reset();
			Store::reset();
		}

		return self::all()[ $id ];
	}

	/**
	 * Delete a brand. Its tags and links stay, but lose the brand.
	 *
	 * @param string $id Brand ID.
	 * @return void
	 */
	public static function delete( string $id ): void {
		if ( ! isset( self::all()[ $id ] ) ) {
			throw new ApiException( __( 'Brand not found.', 'peakurl' ), 404 );
		}

		$db = self::db();
		$db->query( 'UPDATE tags SET brand_id = NULL WHERE brand_id = :id', array( 'id' => $id ) );
		$db->query( 'UPDATE urls SET brand_id = NULL WHERE brand_id = :id', array( 'id' => $id ) );
		$db->delete( 'brands', array( 'id' => $id ) );
		self::reset();
		Store::reset();
	}

	/**
	 * Number of (non-trashed) links in each brand folder, plus `none`.
	 *
	 * @param array<int, string>   $conditions Extra SQL conditions on alias `u`.
	 * @param array<string, mixed> $params     Their parameters.
	 * @return array<string, int>
	 */
	public static function link_counts( array $conditions = array(), array $params = array() ): array {
		$conditions[] = "u.status != 'trashed'";
		$rows         = self::db()->get_results(
			'SELECT u.brand_id, COUNT(*) AS total FROM urls u WHERE ' . implode( ' AND ', $conditions ) . ' GROUP BY u.brand_id',
			$params,
		);

		$counts = array();
		foreach ( is_array( $rows ) ? $rows : array() as $row ) {
			$key            = null === $row['brand_id'] || '' === (string) $row['brand_id'] || ! isset( self::all()[ (string) $row['brand_id'] ] )
				? 'none'
				: (string) $row['brand_id'];
			$counts[ $key ] = ( $counts[ $key ] ?? 0 ) + (int) $row['total'];
		}

		return $counts;
	}

	/**
	 * The brand of the first tag (in the given order) that has one.
	 *
	 * @param array<int, string> $tag_ids Tag IDs.
	 * @return string|null
	 */
	public static function from_tags( array $tag_ids ): ?string {
		$tags = Store::all();
		foreach ( $tag_ids as $tag_id ) {
			$brand_id = (string) ( $tags[ $tag_id ]['brandId'] ?? '' );
			if ( '' !== $brand_id && isset( self::all()[ $brand_id ] ) ) {
				return $brand_id;
			}
		}

		return null;
	}

	/**
	 * Whether a link payload sets the folder explicitly.
	 *
	 * @param array<string, mixed> $payload Payload.
	 * @return bool
	 */
	public static function payload_has_folder( array $payload ): bool {
		return array_key_exists( 'folderId', $payload ) || array_key_exists( 'folder', $payload );
	}

	/**
	 * Resolve an explicit folder from a payload (null = no folder).
	 *
	 * @param array<string, mixed> $payload Payload.
	 * @return string|null
	 */
	public static function resolve_folder( array $payload ): ?string {
		$raw = $payload['folderId'] ?? $payload['folder'] ?? null;
		if ( is_array( $raw ) ) {
			$raw = $raw['id'] ?? $raw['name'] ?? null;
		}

		$value = trim( (string) ( $raw ?? '' ) );
		if ( '' === $value || 'none' === $value ) {
			return null;
		}

		$brand = self::find( $value );
		if ( null === $brand ) {
			throw new ApiException( __( 'That folder does not exist.', 'peakurl' ), 422 );
		}

		return (string) $brand['id'];
	}

	/**
	 * File links that have this tag but no folder into the tag's brand.
	 *
	 * @param string $tag_id   Tag ID.
	 * @param string $brand_id Brand ID.
	 * @return int Rows changed.
	 */
	public static function file_tagged_links( string $tag_id, string $brand_id ): int {
		return self::db()->query(
			'UPDATE urls SET brand_id = :brand_id
			WHERE (brand_id IS NULL OR brand_id = \'\')
			AND id IN (SELECT url_id FROM url_tags WHERE tag_id = :tag_id)',
			array(
				'brand_id' => $brand_id,
				'tag_id'   => $tag_id,
			),
		);
	}

	/**
	 * Create the default brands once (upgrade step).
	 *
	 * @param \PeakURL\Services\Database\Schema\Context $context Schema context.
	 * @param array<int, string>                        $changes Change labels.
	 * @return void
	 */
	public static function seed_defaults( $context, array &$changes ): void {
		$connection = $context->get_connection();
		if ( ! $connection->table_exists( 'brands' ) ) {
			return;
		}

		if ( '1' === (string) $context->get_option( self::SETTING_SEEDED ) ) {
			return;
		}

		self::set_db( new PeakURL_DB( $connection ) );
		foreach ( self::DEFAULTS as $default ) {
			if ( null === self::find( $default[0] ) ) {
				self::create( $default[0], $default[1] );
			}
		}

		$context->update_option( self::SETTING_SEEDED, '1', false );
		$changes[] = 'Added the default brands (Hit Network, Triple M, LiSTNR).';
	}
}
