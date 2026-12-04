<?php
/**
 * DashieLink: coordinates for cities named in region rules.
 *
 * Used when a rule is saved with a "nearby" distance, so the redirect itself
 * only compares two pairs of coordinates and never loads this list.
 *
 * @package PeakURL\Features\Targeting
 */

declare(strict_types=1);

namespace PeakURL\Features\Targeting;

/**
 * Place lookup (Australia and New Zealand, from GeoNames).
 */
final class Places {

	/**
	 * Loaded data, keyed "COUNTRY|STATE|city" or "COUNTRY||city".
	 *
	 * @var array<string, array{0: float, 1: float}>|null
	 */
	private static ?array $places = null;

	/** Prevent instantiation. */
	private function __construct() {}

	/**
	 * Countries the place list covers.
	 *
	 * @return string[]
	 */
	public static function countries(): array {
		return array( 'AU', 'NZ' );
	}

	/**
	 * Find a city's coordinates.
	 *
	 * @param string $country ISO country code.
	 * @param string $region  State code (optional).
	 * @param string $city    City name.
	 * @return array{lat: float, lng: float}|null
	 */
	public static function find( string $country, string $region, string $city ): ?array {
		$country = strtoupper( trim( $country ) );
		$region  = strtoupper( trim( $region ) );
		$name    = self::key( $city );

		if ( '' === $name || ! in_array( $country, self::countries(), true ) ) {
			return null;
		}

		if ( null === self::$places ) {
			$loaded       = require __DIR__ . '/data/places-au-nz.php';
			self::$places = is_array( $loaded ) ? $loaded : array();
		}

		$hit = ( '' !== $region ? ( self::$places[ "{$country}|{$region}|{$name}" ] ?? null ) : null )
			?? self::$places[ "{$country}||{$name}" ]
			?? null;

		return null === $hit ? null : array(
			'lat' => (float) $hit[0],
			'lng' => (float) $hit[1],
		);
	}

	/**
	 * Distance between two points in kilometres (haversine).
	 *
	 * @param float $lat1 Latitude 1.
	 * @param float $lng1 Longitude 1.
	 * @param float $lat2 Latitude 2.
	 * @param float $lng2 Longitude 2.
	 * @return float
	 */
	public static function distance_km( float $lat1, float $lng1, float $lat2, float $lng2 ): float {
		$d_lat = deg2rad( $lat2 - $lat1 );
		$d_lng = deg2rad( $lng2 - $lng1 );
		$a     = sin( $d_lat / 2 ) ** 2 + cos( deg2rad( $lat1 ) ) * cos( deg2rad( $lat2 ) ) * sin( $d_lng / 2 ) ** 2;

		return 6371.0 * 2 * atan2( sqrt( $a ), sqrt( 1 - $a ) );
	}

	/**
	 * Normalise a city name for lookup.
	 *
	 * @param string $city City.
	 * @return string
	 */
	private static function key( string $city ): string {
		$ascii = function_exists( 'iconv' ) ? (string) @iconv( 'UTF-8', 'ASCII//TRANSLIT', $city ) : $city;

		return trim( (string) preg_replace( '/\s+/', ' ', strtolower( '' !== $ascii ? $ascii : $city ) ) );
	}
}
