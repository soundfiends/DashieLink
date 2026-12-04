<?php
/**
 * DashieLink: import click events exported from Dub (Events → Download as CSV).
 *
 * The browser reads the CSV and sends it in batches. Each click is matched to a
 * DASHIE Link link by its short link, stored as a real click (so it appears in
 * Insights, charts and link analytics), and de-duplicated by Dub's Click ID,
 * so overlapping or repeated exports are safe.
 *
 * Links keep their Dub lifetime total (urls.imported_clicks, from the links
 * import). Each imported click raises urls.imported_event_clicks, and totals
 * only add the part of the lifetime total not covered by imported clicks.
 *
 * @package PeakURL\Features\Imports
 */

declare(strict_types=1);

namespace PeakURL\Features\Imports;

use PeakURL\Core\Errors\ApiException;
use PeakURL\Features\Analytics\Visitor;
use PeakURL\Features\Domains\Registry;
use PeakURL\Services\Database\PeakURL_DB;
use PeakURL\Utils\Str;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Dub events importer.
 */
class DubEvents {

	/** Largest batch accepted per request. */
	public const MAX_BATCH = 2000;

	/** Rows per INSERT statement. */
	private const INSERT_CHUNK = 250;

	/**
	 * Constructor.
	 *
	 * @param PeakURL_DB $db Database.
	 */
	public function __construct( private PeakURL_DB $db ) {}

	/**
	 * Import one batch.
	 *
	 * @param array<string, mixed> $payload events: list, timezone: IANA zone of the export's dates.
	 * @return array<string, mixed> inserted, duplicates, invalid, missing (link => clicks), first/last.
	 *
	 * @throws ApiException On a bad payload.
	 */
	public function import( array $payload ): array {
		$events = $payload['events'] ?? null;
		if ( ! is_array( $events ) || empty( $events ) ) {
			throw new ApiException( __( 'No events were sent.', 'peakurl' ), 422 );
		}
		if ( count( $events ) > self::MAX_BATCH ) {
			throw new ApiException( __( 'Too many events in one batch.', 'peakurl' ), 422 );
		}

		try {
			$zone = new \DateTimeZone( (string) ( $payload['timezone'] ?? 'Australia/Sydney' ) );
		} catch ( \Throwable $e ) {
			throw new ApiException( __( 'Unknown time zone.', 'peakurl' ), 422 );
		}
		$utc = new \DateTimeZone( 'UTC' );
		$now = time();

		$rows    = array();
		$invalid = 0;
		$root    = 0;
		$missing = array();
		$link_of = array();

		foreach ( $events as $event ) {
			if ( ! is_array( $event ) ) {
				++$invalid;
				continue;
			}

			$click_id = trim( (string) ( $event['id'] ?? '' ) );
			$raw_link = trim( (string) ( $event['link'] ?? '' ) );
			$link_key = self::link_key( $raw_link );
			$when     = trim( (string) ( $event['at'] ?? '' ) );
			if ( '' !== $raw_link && '' === $link_key ) {
				// A visit to the bare domain (e.g. "listnr.link"), not a link click.
				++$root;
				continue;
			}
			if ( '' === $click_id || '' === $link_key || '' === $when || strlen( $click_id ) > 64 ) {
				++$invalid;
				continue;
			}

			if ( ! array_key_exists( $link_key, $link_of ) ) {
				$link_of[ $link_key ] = $this->find_link( $link_key );
			}
			$url_id = $link_of[ $link_key ];
			if ( null === $url_id ) {
				$missing[ $link_key ] = ( $missing[ $link_key ] ?? 0 ) + 1;
				continue;
			}

			try {
				$date = new \DateTimeImmutable( $when, $zone );
			} catch ( \Throwable $e ) {
				++$invalid;
				continue;
			}
			if ( $date->getTimestamp() > $now + 86400 || (int) $date->format( 'Y' ) < 2000 ) {
				++$invalid;
				continue;
			}

			$ip       = self::clean( $event['ip'] ?? null, 45 );
			$device   = self::clean( $event['device'] ?? null, 64 );
			$browser  = self::clean( $event['browser'] ?? null, 64 );
			$os       = self::clean( $event['os'] ?? null, 64 );
			$referrer = self::referrer( (string) ( $event['referrerUrl'] ?? '' ), (string) ( $event['referrer'] ?? '' ) );
			$country  = strtoupper( (string) self::clean( $event['country'] ?? null, 8 ) );

			$rows[] = array(
				'id'                => Str::random_id(),
				'url_id'            => $url_id,
				'clicked_at'        => $date->setTimezone( $utc )->format( 'Y-m-d H:i:s' ),
				// Dub exports no user agent, so the visitor is the IP plus device details.
				'visitor_hash'      => null !== $ip ? hash( 'sha256', $ip . '|dub|' . $device . '|' . $browser . '|' . $os ) : null,
				'ip_address'        => $ip,
				'country_code'      => 1 === preg_match( '/^[A-Z]{2}$/', $country ) ? $country : null,
				'country_name'      => self::clean( $event['countryName'] ?? null, 120 ),
				'city_name'         => self::clean( $event['city'] ?? null, 120 ),
				'device'            => $device,
				'browser'           => $browser,
				'operating_system'  => $os,
				'referrer_name'     => $referrer['name'],
				'referrer_domain'   => $referrer['domain'],
				'referrer_category' => $referrer['category'],
				// Dub reuses a Click ID when someone clicks again within seconds and
				// counts both, so each event is identified by its Click ID and time.
				'external_id'       => 'dub:' . substr( hash( 'sha1', $click_id . '|' . $when ), 0, 40 ),
			);
		}

		$inserted_by_link = $this->insert_rows( $rows );
		$inserted         = array_sum( $inserted_by_link );

		foreach ( $inserted_by_link as $url_id => $count ) {
			if ( $count > 0 ) {
				$this->db->query(
					'UPDATE urls SET imported_event_clicks = imported_event_clicks + :count WHERE id = :id',
					array(
						'count' => $count,
						'id'    => $url_id,
					)
				);
			}
		}

		return array(
			'received'   => count( $events ),
			'inserted'   => $inserted,
			'duplicates' => count( $rows ) - $inserted,
			'invalid'    => $invalid,
			'rootVisits' => $root,
			'missing'    => $missing,
		);
	}

	/**
	 * Insert rows, skipping click IDs already imported.
	 *
	 * @param array<int, array<string, mixed>> $rows Rows.
	 * @return array<string, int> Inserted rows per link.
	 */
	private function insert_rows( array $rows ): array {
		$by_link = array();
		if ( empty( $rows ) ) {
			return $by_link;
		}

		// Drop IDs already in the database (and repeats within this batch), so
		// per-link counts are exact.
		$seen = array();
		foreach ( array_chunk( $rows, 500 ) as $chunk ) {
			$params = array();
			$marks  = array();
			foreach ( $chunk as $i => $row ) {
				$marks[]         = ':e' . $i;
				$params[ 'e' . $i ] = $row['external_id'];
			}
			foreach ( $this->db->get_results( 'SELECT external_id FROM clicks WHERE external_id IN (' . implode( ',', $marks ) . ')', $params ) as $found ) {
				$seen[ (string) $found['external_id'] ] = true;
			}
		}
		$fresh = array();
		foreach ( $rows as $row ) {
			if ( isset( $seen[ $row['external_id'] ] ) ) {
				continue;
			}
			$seen[ $row['external_id'] ] = true;
			$fresh[]                     = $row;
		}

		$columns = array_keys( $rows[0] );
		foreach ( array_chunk( $fresh, self::INSERT_CHUNK ) as $chunk ) {
			$values = array();
			$params = array();
			foreach ( $chunk as $i => $row ) {
				$marks = array();
				foreach ( $columns as $column ) {
					$name            = "r{$i}_{$column}";
					$marks[]         = ':' . $name;
					$params[ $name ] = $row[ $column ];
				}
				$values[] = '(' . implode( ', ', $marks ) . ')';
			}
			// IGNORE: another import running at the same time may have added the same click.
			$this->db->query(
				'INSERT IGNORE INTO clicks (' . implode( ', ', $columns ) . ') VALUES ' . implode( ', ', $values ),
				$params
			);
			foreach ( $chunk as $row ) {
				$by_link[ $row['url_id'] ] = ( $by_link[ $row['url_id'] ] ?? 0 ) + 1;
			}
		}

		return $by_link;
	}

	/**
	 * Find a link by "host/key".
	 *
	 * @param string $key Link key.
	 * @return string|null URL id.
	 */
	private function find_link( string $key ): ?string {
		$slash = strpos( $key, '/' );
		if ( false === $slash ) {
			return null;
		}
		$domain = Registry::find_by_host( substr( $key, 0, $slash ) );
		$code   = substr( $key, $slash + 1 );
		if ( null === $domain || '' === $code ) {
			return null;
		}

		$ids = array( (string) $domain['id'] );
		if ( ! empty( $domain['isDefault'] ) ) {
			$ids[] = '';
		}

		$row = $this->db->get_row(
			'SELECT id FROM urls WHERE domain_id IN (:d0' . ( isset( $ids[1] ) ? ', :d1' : '' ) . ') AND (alias = :alias OR short_code = :code) LIMIT 1',
			array_merge(
				array(
					'd0'    => $ids[0],
					'alias' => $code,
					'code'  => $code,
				),
				isset( $ids[1] ) ? array( 'd1' => $ids[1] ) : array()
			)
		);

		return is_array( $row ) && ! empty( $row['id'] ) ? (string) $row['id'] : null;
	}

	/**
	 * Normalise "https://listnr.link/abc/" → "listnr.link/abc".
	 *
	 * @param string $link Link.
	 * @return string
	 */
	public static function link_key( string $link ): string {
		$link = trim( $link );
		$link = (string) preg_replace( '#^https?://#i', '', $link );
		$link = rtrim( $link, '/' );
		$slash = strpos( $link, '/' );
		if ( false === $slash ) {
			return '';
		}

		return strtolower( substr( $link, 0, $slash ) ) . substr( $link, $slash );
	}

	/**
	 * Referrer fields (Dub gives "lm.facebook.com" and "https://lm.facebook.com/", or "(direct)").
	 *
	 * @param string $url  Referrer URL.
	 * @param string $host Referrer host.
	 * @return array{name: string|null, domain: string|null, category: string|null}
	 */
	private static function referrer( string $url, string $host ): array {
		$url  = trim( $url );
		$host = trim( $host );
		if ( '' === $url && '' !== $host && ! str_starts_with( $host, '(' ) ) {
			$url = 'https://' . $host . '/';
		}
		if ( '' === $url || str_starts_with( $url, '(' ) ) {
			return array(
				'name'     => null,
				'domain'   => null,
				'category' => null,
			);
		}

		return Visitor::parse_referrer( $url );
	}

	/**
	 * Trimmed string or null.
	 *
	 * @param mixed $value Value.
	 * @param int   $max   Max length.
	 * @return string|null
	 */
	private static function clean( mixed $value, int $max ): ?string {
		if ( ! is_scalar( $value ) ) {
			return null;
		}
		$value = trim( (string) $value );
		if ( '' === $value || 'Unknown' === $value || '(direct)' === $value ) {
			return null;
		}

		return mb_substr( $value, 0, $max );
	}
}
