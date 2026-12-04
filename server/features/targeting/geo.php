<?php
/**
 * DashieLink region targeting.
 *
 * A link can carry an ordered list of rules. Each rule names a country and,
 * optionally, a state/region and a city, plus the URL to send matching
 * visitors to. The first matching rule wins; everyone else gets the link's
 * normal destination. One short link, different destinations by location.
 *
 * @package PeakURL\Features\Targeting
 * @since DashieLink 1.2.0
 */

declare(strict_types=1);

namespace PeakURL\Features\Targeting;

use PeakURL\Core\Errors\ApiException;
use PeakURL\Http\Request;
use PeakURL\Services\Geoip;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Geo — rule normalisation and per-request destination resolution.
 */
final class Geo {

	/** Maximum rules per link. */
	public const MAX_RULES = 50;

	/**
	 * GeoIP service.
	 *
	 * @var Geoip|null
	 */
	private static ?Geoip $geoip = null;

	/**
	 * Prevent instantiation.
	 */
	private function __construct() {}

	/**
	 * Provide the GeoIP service.
	 *
	 * @param Geoip $geoip Service.
	 * @return void
	 */
	public static function set_geoip( Geoip $geoip ): void {
		self::$geoip = $geoip;
	}

	/**
	 * Normalise rules from a request payload.
	 *
	 * @param mixed $raw Array of rules or JSON string.
	 * @return array<int, array<string, string>>
	 *
	 * @throws ApiException On invalid rules.
	 */
	public static function normalize_rules( mixed $raw ): array {
		if ( is_string( $raw ) ) {
			$raw = '' === trim( $raw ) ? array() : json_decode( $raw, true );
		}

		if ( null === $raw ) {
			return array();
		}

		if ( ! is_array( $raw ) ) {
			throw new ApiException( __( 'Region targeting rules must be a list.', 'peakurl' ), 422 );
		}

		if ( count( $raw ) > self::MAX_RULES ) {
			throw new ApiException(
				sprintf(
					/* translators: %d is the maximum number of rules. */
					__( 'A link can have at most %d region targeting rules.', 'peakurl' ),
					self::MAX_RULES
				),
				422
			);
		}

		$rules = array();
		foreach ( array_values( $raw ) as $index => $rule ) {
			if ( ! is_array( $rule ) ) {
				continue;
			}

			$country = strtoupper( trim( (string) ( $rule['country'] ?? '' ) ) );
			$region  = trim( (string) ( $rule['region'] ?? '' ) );
			$city    = trim( (string) ( $rule['city'] ?? '' ) );
			$url     = trim( (string) ( $rule['url'] ?? $rule['destinationUrl'] ?? '' ) );

			if ( '' === $country && '' === $region && '' === $city && '' === $url ) {
				continue;
			}

			$number = $index + 1;

			if ( 1 !== preg_match( '/^[A-Z]{2}$/', $country ) ) {
				throw new ApiException(
					sprintf(
						/* translators: %d is the rule number. */
						__( 'Choose a country for region rule %d.', 'peakurl' ),
						$number
					),
					422
				);
			}

			if ( mb_strlen( $region ) > 80 || mb_strlen( $city ) > 120 ) {
				throw new ApiException(
					sprintf(
						/* translators: %d is the rule number. */
						__( 'The state or city in region rule %d is too long.', 'peakurl' ),
						$number
					),
					422
				);
			}

			if (
				'' === $url ||
				false === filter_var( $url, FILTER_VALIDATE_URL ) ||
				! preg_match( '#^https?://#i', $url ) ||
				strlen( $url ) > 2048
			) {
				throw new ApiException(
					sprintf(
						/* translators: %d is the rule number. */
						__( 'Enter a valid destination URL (starting with https://) for region rule %d.', 'peakurl' ),
						$number
					),
					422
				);
			}

			$normalized = array(
				'country' => $country,
				'region'  => strtoupper( $region ) === $region || strlen( $region ) <= 3 ? strtoupper( $region ) : $region,
				'city'    => $city,
				'url'     => $url,
			);

			// DashieLink: also match visitors within this many km of the city.
			$radius = (int) ( $rule['radius'] ?? 0 );
			$radius = max( 0, min( self::MAX_RADIUS_KM, $radius ) );
			if ( '' !== $city && $radius > 0 ) {
				$place = Places::find( $country, $normalized['region'], $city );
				if ( null === $place ) {
					throw new ApiException(
						sprintf(
							/* translators: 1: city name, 2: rule number. */
							__( 'We couldn’t find where %1$s is for region rule %2$d. Check the spelling and state, or set Nearby to “Exact city only”.', 'peakurl' ),
							$city,
							$number
						),
						422
					);
				}
				$normalized['radius'] = $radius;
				$normalized['lat']    = $place['lat'];
				$normalized['lng']    = $place['lng'];
			}

			$rules[] = $normalized;
		}

		return $rules;
	}

	/** Largest "nearby" distance a city rule can use, in km. */
	public const MAX_RADIUS_KM = 300;

	/**
	 * Decode stored rules.
	 *
	 * @param mixed $stored Column value.
	 * @return array<int, array<string, string>>
	 */
	public static function decode( mixed $stored ): array {
		if ( ! is_string( $stored ) || '' === trim( $stored ) ) {
			return array();
		}

		$decoded = json_decode( $stored, true );

		return is_array( $decoded ) ? array_values( array_filter( $decoded, 'is_array' ) ) : array();
	}

	/**
	 * Encode rules for storage (null when empty).
	 *
	 * @param array<int, array<string, string>> $rules Rules.
	 * @return string|null
	 */
	public static function encode( array $rules ): ?string {
		return empty( $rules ) ? null : (string) json_encode( array_values( $rules ), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE );
	}

	/**
	 * Visitor location for the current request.
	 *
	 * @param Request $request Request.
	 * @return array<string, string|null>
	 */
	public static function visitor_location( Request $request ): array {
		$location = array(
			'country_code' => null,
			'region_code'  => null,
			'region_name'  => null,
			'city_name'    => null,
			'latitude'     => null,
			'longitude'    => null,
		);

		// Testing aid: only honoured when the DASHIELINK_GEO_TEST environment variable is 1.
		if ( '1' === (string) getenv( 'DASHIELINK_GEO_TEST' ) ) {
			$override = trim( (string) $request->get_header( 'X-DashieLink-Geo', '' ) );
			if ( '' !== $override ) {
				$parts = array_map( 'trim', explode( '|', $override ) );
				return array(
					'country_code' => strtoupper( $parts[0] ?? '' ) ?: null,
					'region_code'  => strtoupper( $parts[1] ?? '' ) ?: null,
					'region_name'  => null,
					'city_name'    => ( $parts[2] ?? '' ) ?: null,
					'latitude'     => is_numeric( $parts[3] ?? null ) ? (float) $parts[3] : null,
					'longitude'    => is_numeric( $parts[4] ?? null ) ? (float) $parts[4] : null,
				);
			}
		}

		if ( null !== self::$geoip ) {
			try {
				$location = array_merge( $location, self::$geoip->lookup_targeting( $request->get_ip_address() ) );
			} catch ( \Throwable $e ) {
				// Fall back to the default destination.
				unset( $e );
			}
		}

		/**
		 * Filters the visitor location used for DashieLink region targeting.
		 *
		 * @param array<string, string|null> $location country_code, region_code, region_name, city_name.
		 * @param Request                    $request  Request.
		 */
		$filtered = \apply_filters( 'dashielink_targeting_location', $location, $request );

		return is_array( $filtered ) ? $filtered : $location;
	}

	/**
	 * Whether a rule matches a location.
	 *
	 * @param array<string, string>      $rule     Rule.
	 * @param array<string, string|null> $location Location.
	 * @return bool
	 */
	public static function matches( array $rule, array $location ): bool {
		$country = strtoupper( (string) ( $location['country_code'] ?? '' ) );

		if ( '' === $country || strtoupper( (string) ( $rule['country'] ?? '' ) ) !== $country ) {
			return false;
		}

		$rule_region = trim( (string) ( $rule['region'] ?? '' ) );
		if ( '' !== $rule_region ) {
			$code = strtoupper( (string) ( $location['region_code'] ?? '' ) );
			$name = mb_strtolower( (string) ( $location['region_name'] ?? '' ) );
			if ( strtoupper( $rule_region ) !== $code && mb_strtolower( $rule_region ) !== $name ) {
				return false;
			}
		}

		$rule_city = trim( (string) ( $rule['city'] ?? '' ) );
		if ( '' !== $rule_city ) {
			if ( mb_strtolower( $rule_city ) !== mb_strtolower( (string) ( $location['city_name'] ?? '' ) ) ) {
				return false;
			}
		}

		return true;
	}

	/** Route key recorded for visitors who matched no rule. */
	public const DEFAULT_ROUTE = 'default';

	/**
	 * Stable key for a rule: "COUNTRY|REGION|city" (used to count clicks per rule).
	 *
	 * @param array<string, string> $rule Rule.
	 * @return string
	 */
	public static function rule_key( array $rule ): string {
		return mb_substr(
			strtoupper( trim( (string) ( $rule['country'] ?? '' ) ) ) . '|' .
			strtoupper( trim( (string) ( $rule['region'] ?? '' ) ) ) . '|' .
			mb_strtolower( trim( (string) ( $rule['city'] ?? '' ) ) ),
			0,
			191
		);
	}

	/**
	 * DashieLink: the most specific rule that matches a location.
	 *
	 * City > nearby city (closest first) > state > country, whatever order the
	 * rules are listed in. Ties keep the listed order.
	 *
	 * @param array<int, array<string, mixed>> $rules    Rules.
	 * @param array<string, mixed>             $location Visitor location.
	 * @return array<string, mixed>|null
	 */
	public static function best_rule( array $rules, array $location ): ?array {
		$best       = null;
		$best_score = -INF;

		foreach ( $rules as $rule ) {
			if ( '' === (string) ( $rule['url'] ?? '' ) ) {
				continue;
			}
			$score = self::match_score( $rule, $location );
			if ( null !== $score && $score > $best_score ) {
				$best       = $rule;
				$best_score = $score;
			}
		}

		return $best;
	}

	/**
	 * How specifically a rule matches (null = no match).
	 *
	 * 4000 exact city, 3000-ish nearby (closer scores higher), 2000 state, 1000 country.
	 *
	 * @param array<string, mixed> $rule     Rule.
	 * @param array<string, mixed> $location Location.
	 * @return float|null
	 */
	public static function match_score( array $rule, array $location ): ?float {
		$country = strtoupper( (string) ( $location['country_code'] ?? '' ) );
		if ( '' === $country || strtoupper( (string) ( $rule['country'] ?? '' ) ) !== $country ) {
			return null;
		}

		$rule_region   = trim( (string) ( $rule['region'] ?? '' ) );
		$region_ok     = true;
		if ( '' !== $rule_region ) {
			$code      = strtoupper( (string) ( $location['region_code'] ?? '' ) );
			$name      = mb_strtolower( (string) ( $location['region_name'] ?? '' ) );
			$region_ok = strtoupper( $rule_region ) === $code || mb_strtolower( $rule_region ) === $name;
		}

		$rule_city = trim( (string) ( $rule['city'] ?? '' ) );
		if ( '' === $rule_city ) {
			if ( ! $region_ok ) {
				return null;
			}
			return '' !== $rule_region ? 2000.0 : 1000.0;
		}

		// Exact city name (and state, when given).
		if ( $region_ok && mb_strtolower( $rule_city ) === mb_strtolower( (string) ( $location['city_name'] ?? '' ) ) ) {
			return 4000.0;
		}

		// Nearby: within the rule's radius of the city (state lines don't matter,
		// e.g. Wodonga VIC is "near" Albury NSW).
		$radius = (float) ( $rule['radius'] ?? 0 );
		if (
			$radius > 0 &&
			isset( $rule['lat'], $rule['lng'] ) &&
			is_numeric( $location['latitude'] ?? null ) &&
			is_numeric( $location['longitude'] ?? null )
		) {
			$km = Places::distance_km(
				(float) $location['latitude'],
				(float) $location['longitude'],
				(float) $rule['lat'],
				(float) $rule['lng']
			);
			if ( $km <= $radius ) {
				return 3000.0 + ( self::MAX_RADIUS_KM - $km );
			}
		}

		return null;
	}

	/**
	 * Pick the destination for this visitor, and which rule chose it.
	 *
	 * @param array<string, mixed> $row     Raw link row.
	 * @param Request              $request Request.
	 * @return array{url: string, route: string|null} Route is null when the link has no rules.
	 */
	public static function resolve( array $row, Request $request ): array {
		$default = (string) ( $row['destination_url'] ?? '' );
		$rules   = self::decode( $row['geo_rules'] ?? null );

		if ( empty( $rules ) ) {
			return array(
				'url'   => $default,
				'route' => null,
			);
		}

		$best = self::best_rule( $rules, self::visitor_location( $request ) );

		if ( null !== $best ) {
			return array(
				'url'   => (string) $best['url'],
				'route' => self::rule_key( $best ),
			);
		}

		return array(
			'url'   => $default,
			'route' => self::DEFAULT_ROUTE,
		);
	}

	/**
	 * Pick the destination for this visitor.
	 *
	 * @param array<string, mixed> $row     Raw link row.
	 * @param Request              $request Request.
	 * @return string Destination URL.
	 */
	public static function resolve_destination( array $row, Request $request ): string {
		return self::resolve( $row, $request )['url'];
	}
}
