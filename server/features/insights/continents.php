<?php
/**
 * DashieLink: country code → continent lookup for Insights.
 *
 * @package PeakURL\Features\Insights
 * @since DashieLink 1.5.0
 */

declare(strict_types=1);

namespace PeakURL\Features\Insights;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Continents.
 */
final class Continents {

	/**
	 * ISO country codes per continent.
	 *
	 * @var array<string, string>
	 */
	private const MAP = array(
		'AF' => 'DZ AO BJ BW BF BI CM CV CF TD KM CG CD CI DJ EG GQ ER ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU YT MA MZ NA NE NG RE RW SH ST SN SC SL SO ZA SS SD SZ TZ TG TN UG EH ZM ZW',
		'AS' => 'AF AM AZ BH BD BT BN KH CN CY GE HK IN ID IR IQ IL JP JO KZ KW KG LA LB MO MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE IO',
		'EU' => 'AX AL AD AT BY BE BA BG HR CZ DK EE FO FI FR DE GI GR GG HU IS IE IM IT JE XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SJ SE CH UA GB VA',
		'NA' => 'AI AG AW BS BB BZ BM BQ VG CA KY CR CU CW DM DO SV GL GD GP GT HT HN JM MQ MX MS NI PA PR BL KN LC MF PM VC SX TT TC US VI UM',
		'SA' => 'AR BO BR CL CO EC FK GF GY PY PE SR UY VE GS',
		'OC' => 'AS AU CK FJ PF GU KI MH FM NR NC NZ NU NF MP PW PG PN WS SB TK TO TV VU WF',
		'AN' => 'AQ BV HM TF',
	);

	/**
	 * Prevent instantiation.
	 */
	private function __construct() {}

	/**
	 * Continent key for a country code ('XX' when unknown).
	 *
	 * @param string $code Country code.
	 * @return string
	 */
	public static function of( string $code ): string {
		$code = strtoupper( trim( $code ) );
		foreach ( self::MAP as $continent => $codes ) {
			if ( '' !== $code && in_array( $code, explode( ' ', $codes ), true ) ) {
				return $continent;
			}
		}

		return 'XX';
	}

	/**
	 * Country codes in a continent.
	 *
	 * @param string $continent Continent key.
	 * @return array<int, string>
	 */
	public static function codes_for( string $continent ): array {
		$continent = strtoupper( trim( $continent ) );

		return isset( self::MAP[ $continent ] ) ? explode( ' ', self::MAP[ $continent ] ) : array();
	}

	/**
	 * Human label for a continent key.
	 *
	 * @param string $continent Continent key.
	 * @return string
	 */
	public static function label( string $continent ): string {
		$labels = array(
			'AF' => __( 'Africa', 'peakurl' ),
			'AS' => __( 'Asia', 'peakurl' ),
			'EU' => __( 'Europe', 'peakurl' ),
			'NA' => __( 'North America', 'peakurl' ),
			'SA' => __( 'South America', 'peakurl' ),
			'OC' => __( 'Oceania', 'peakurl' ),
			'AN' => __( 'Antarctica', 'peakurl' ),
		);

		return $labels[ $continent ] ?? __( 'Unknown', 'peakurl' );
	}
}
