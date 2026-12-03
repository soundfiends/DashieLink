<?php
/**
 * DashieLink Insights.
 *
 * One endpoint that answers "how are our links doing?" across the whole
 * team: totals vs the previous period, a time series, and ranked
 * breakdowns (links, destinations, folders, tags, creators, domains,
 * referrers, UTM, location, technology). Every breakdown can also be used
 * as a filter, so clicking a row narrows everything else.
 *
 * Access mirrors link analytics: administrators see every link; anyone else
 * with View Analytics sees the links they created.
 *
 * @package PeakURL\Features\Insights
 * @since DashieLink 1.5.0
 */

declare(strict_types=1);

namespace PeakURL\Features\Insights;

use PeakURL\Core\Auth\Roles;
use PeakURL\Core\Config\Constants;
use PeakURL\Core\Errors\ApiException;
use PeakURL\Features\Domains\Registry;
use PeakURL\Features\Tags\Brands;
use PeakURL\Features\Tags\Store as TagsStore;
use PeakURL\Features\Users\Directory;
use PeakURL\Services\Database\PeakURL_DB;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Insights service.
 */
class Service {

	/** Rows returned per breakdown. */
	public const LIMIT = 100;

	/** Supported ranges. */
	public const RANGES = array( '24h', '7d', '30d', '90d', '12m', 'all', 'custom' );

	/**
	 * Simple filters on click columns: query key => column.
	 *
	 * @var array<string, string>
	 */
	private const CLICK_FILTERS = array(
		'country'     => 'c.country_code',
		'city'        => 'c.city_name',
		'device'      => 'c.device',
		'browser'     => 'c.browser',
		'os'          => 'c.operating_system',
		'referrer'    => 'c.referrer_domain',
		'refType'     => 'c.referrer_category',
		'utmSource'   => 'c.utm_source',
		'utmMedium'   => 'c.utm_medium',
		'utmCampaign' => 'c.utm_campaign',
		'utmTerm'     => 'c.utm_term',
		'utmContent'  => 'c.utm_content',
	);

	/**
	 * Constructor.
	 *
	 * @param PeakURL_DB $db    Database.
	 * @param Roles      $roles Roles.
	 * @param callable   $current_user Resolves the request's user (throws when signed out).
	 */
	public function __construct(
		private PeakURL_DB $db,
		private Roles $roles,
		private $current_user
	) {}

	/**
	 * Build the insights payload.
	 *
	 * @param \PeakURL\Http\Request $request Request.
	 * @param array<string, mixed>  $query   Query parameters.
	 * @return array<string, mixed>
	 */
	public function get_insights( $request, array $query ): array {
		$user     = ( $this->current_user )( $request );
		$is_admin = $this->roles->is_admin( $user );

		if ( ! $is_admin && ! $this->roles->has_capability( $user, 'view_analytics' ) ) {
			throw new ApiException( __( 'You do not have permission to view analytics.', 'peakurl' ), 403 );
		}

		$timezone = $this->timezone();
		$range    = in_array( (string) ( $query['range'] ?? '' ), self::RANGES, true ) ? (string) $query['range'] : '30d';
		$window   = 'custom' === $range
			? $this->custom_window( (string) ( $query['from'] ?? '' ), (string) ( $query['to'] ?? '' ), $timezone )
			: $this->window( $range, $timezone );

		// Where clause shared by every query (minus the time window).
		$conditions = array( "u.status != 'trashed'" );
		$params     = array();

		if ( ! $is_admin ) {
			$conditions[]          = 'u.user_id = :scope_user';
			$params['scope_user'] = (string) ( $user['id'] ?? '' );
		}
		Registry::scope( $user, $conditions, $params, 'u' );

		$filters = $this->apply_filters( $query, $conditions, $params );

		$current_params             = $params;
		$current_params['start_at'] = $window['start'];
		$current_params['end_at']   = $window['end'];
		$where                      = ' WHERE c.clicked_at >= :start_at AND c.clicked_at < :end_at AND ' . implode( ' AND ', $conditions );

		$totals = $this->totals( $where, $current_params );

		$previous = null;
		if ( null !== $window['prev_start'] ) {
			$prev_params             = $params;
			$prev_params['start_at'] = $window['prev_start'];
			$prev_params['end_at']   = $window['start'];
			$previous                = $this->totals( $where, $prev_params );
		}

		return array(
			'range'      => $range,
			'timezone'   => $timezone->getName(),
			'start'      => $window['start'],
			'end'        => $window['end'],
			'from'       => $window['from'] ?? null,
			'to'         => $window['to'] ?? null,
			'scope'      => $is_admin ? 'all' : 'mine',
			'filters'    => $filters,
			'totals'     => $totals + array( 'previous' => $previous ),
			'timeseries' => $this->timeseries( $where, $current_params, $window, $timezone ),
			'breakdowns' => $this->breakdowns( $where, $current_params ),
		);
	}

	/**
	 * Site timezone.
	 *
	 * @return \DateTimeZone
	 */
	private function timezone(): \DateTimeZone {
		try {
			$name = trim( (string) \get_settings_api()->get_option( 'site_timezone' ) );
			return new \DateTimeZone( '' !== $name ? $name : Constants::DEFAULT_TIMEZONE );
		} catch ( \Throwable $e ) {
			return new \DateTimeZone( 'UTC' );
		}
	}

	/**
	 * Resolve the time window (UTC) and its previous period.
	 *
	 * @param string        $range    Range key.
	 * @param \DateTimeZone $timezone Site timezone.
	 * @return array<string, mixed>
	 */
	private function window( string $range, \DateTimeZone $timezone ): array {
		$utc = new \DateTimeZone( 'UTC' );
		$now = new \DateTimeImmutable( 'now', $utc );

		if ( '24h' === $range ) {
			$end   = $now->setTime( (int) $now->format( 'H' ), 0, 0 )->modify( '+1 hour' );
			$start = $end->modify( '-24 hours' );
			return array(
				'start'       => $start->format( 'Y-m-d H:i:s' ),
				'end'         => $end->format( 'Y-m-d H:i:s' ),
				'prev_start'  => $start->modify( '-24 hours' )->format( 'Y-m-d H:i:s' ),
				'granularity' => 'hour',
			);
		}

		$local_today = ( new \DateTimeImmutable( 'now', $timezone ) )->setTime( 0, 0, 0 );
		$end_local   = $local_today->modify( '+1 day' );

		if ( '12m' === $range || 'all' === $range ) {
			if ( 'all' === $range ) {
				$first = $this->db->get_var( 'SELECT MIN(clicked_at) FROM clicks' );
				$start = null !== $first && '' !== (string) $first
					? ( new \DateTimeImmutable( (string) $first, $utc ) )->setTimezone( $timezone )->setTime( 0, 0, 0 )
					: $local_today;
			} else {
				$start = $local_today->modify( 'first day of this month' )->modify( '-11 months' );
			}

			$days        = (int) $start->diff( $end_local )->days;
			$granularity = $days > 120 ? 'month' : 'day';
			if ( 'month' === $granularity ) {
				$start = $start->modify( 'first day of this month' );
			}

			return array(
				'start'       => $start->setTimezone( $utc )->format( 'Y-m-d H:i:s' ),
				'end'         => $end_local->setTimezone( $utc )->format( 'Y-m-d H:i:s' ),
				'prev_start'  => 'all' === $range ? null : $start->modify( '-12 months' )->setTimezone( $utc )->format( 'Y-m-d H:i:s' ),
				'granularity' => $granularity,
				'local_start' => $start,
				'local_end'   => $end_local,
			);
		}

		$days  = (int) rtrim( $range, 'd' );
		$start = $end_local->modify( '-' . $days . ' days' );

		return array(
			'start'       => $start->setTimezone( $utc )->format( 'Y-m-d H:i:s' ),
			'end'         => $end_local->setTimezone( $utc )->format( 'Y-m-d H:i:s' ),
			'prev_start'  => $start->modify( '-' . $days . ' days' )->setTimezone( $utc )->format( 'Y-m-d H:i:s' ),
			'granularity' => 'day',
			'local_start' => $start,
			'local_end'   => $end_local,
		);
	}

	/**
	 * DashieLink: a custom window of whole local days, inclusive.
	 *
	 * One day is shown hour by hour, up to ~4 months day by day, and longer
	 * ranges month by month. The previous period is the same length,
	 * immediately before.
	 *
	 * @param string        $from     Start date (Y-m-d, site timezone).
	 * @param string        $to       End date (Y-m-d, site timezone).
	 * @param \DateTimeZone $timezone Site timezone.
	 * @return array<string, mixed>
	 */
	private function custom_window( string $from, string $to, \DateTimeZone $timezone ): array {
		$utc   = new \DateTimeZone( 'UTC' );
		$parse = static function ( string $value ) use ( $timezone ): ?\DateTimeImmutable {
			$date = \DateTimeImmutable::createFromFormat( '!Y-m-d', trim( $value ), $timezone );
			return false === $date ? null : $date;
		};

		$start = $parse( $from );
		$end   = $parse( $to );

		if ( null === $start || null === $end ) {
			throw new ApiException( __( 'Choose a start and end date for the custom range.', 'peakurl' ), 422 );
		}

		if ( $end < $start ) {
			[ $start, $end ] = array( $end, $start );
		}

		$end_exclusive = $end->modify( '+1 day' );
		$days          = (int) $start->diff( $end_exclusive )->days;

		if ( $days > 3660 ) {
			throw new ApiException( __( 'Custom ranges can be at most 10 years long.', 'peakurl' ), 422 );
		}

		$granularity = 1 === $days ? 'hour' : ( $days > 120 ? 'month' : 'day' );
		$local_start = 'month' === $granularity ? $start->modify( 'first day of this month' ) : $start;

		return array(
			'start'       => $start->setTimezone( $utc )->format( 'Y-m-d H:i:s' ),
			'end'         => $end_exclusive->setTimezone( $utc )->format( 'Y-m-d H:i:s' ),
			'prev_start'  => $start->modify( '-' . $days . ' days' )->setTimezone( $utc )->format( 'Y-m-d H:i:s' ),
			'granularity' => $granularity,
			'local_start' => $local_start,
			'local_end'   => $end_exclusive,
			'from'        => $start->format( 'Y-m-d' ),
			'to'          => $end->format( 'Y-m-d' ),
		);
	}

	/**
	 * Translate query filters into SQL conditions.
	 *
	 * @param array<string, mixed> $query      Query.
	 * @param array<int, string>   $conditions Conditions (appended).
	 * @param array<string, mixed> $params     Params (appended).
	 * @return array<string, string> Filters actually applied.
	 */
	private function apply_filters( array $query, array &$conditions, array &$params ): array {
		$applied = array();
		$value   = static fn( string $key ): string => trim( (string) ( $query[ $key ] ?? '' ) );

		if ( '' !== $value( 'link' ) ) {
			$conditions[]        = 'u.id = :f_link';
			$params['f_link']    = $value( 'link' );
			$applied['link']     = $value( 'link' );
		}

		if ( '' !== $value( 'destination' ) ) {
			$conditions[]             = 'u.destination_url = :f_destination';
			$params['f_destination']  = $value( 'destination' );
			$applied['destination']   = $value( 'destination' );
		}

		if ( '' !== $value( 'folder' ) ) {
			if ( 'none' === $value( 'folder' ) ) {
				$conditions[] = "(u.brand_id IS NULL OR u.brand_id = '')";
			} else {
				$conditions[]       = 'u.brand_id = :f_folder';
				$params['f_folder'] = $value( 'folder' );
			}
			$applied['folder'] = $value( 'folder' );
		}

		if ( '' !== $value( 'tag' ) ) {
			$conditions[]    = 'EXISTS (SELECT 1 FROM url_tags fut WHERE fut.url_id = u.id AND fut.tag_id = :f_tag)';
			$params['f_tag'] = $value( 'tag' );
			$applied['tag']  = $value( 'tag' );
		}

		if ( '' !== $value( 'domain' ) ) {
			$conditions[]       = 'u.domain_id = :f_domain';
			$params['f_domain'] = $value( 'domain' );
			$applied['domain']  = $value( 'domain' );
		}

		if ( '' !== $value( 'creator' ) ) {
			$conditions[]        = 'u.user_id = :f_creator';
			$params['f_creator'] = $value( 'creator' );
			$applied['creator']  = $value( 'creator' );
		}

		if ( '' !== $value( 'continent' ) ) {
			$codes = Continents::codes_for( $value( 'continent' ) );
			if ( empty( $codes ) ) {
				$conditions[] = '1 = 0';
			} else {
				$holders = array();
				foreach ( $codes as $index => $code ) {
					$holders[]                     = ':f_cont_' . $index;
					$params[ 'f_cont_' . $index ] = $code;
				}
				$conditions[] = 'UPPER(c.country_code) IN (' . implode( ', ', $holders ) . ')';
			}
			$applied['continent'] = $value( 'continent' );
		}

		foreach ( self::CLICK_FILTERS as $key => $column ) {
			$raw = $value( $key );
			if ( '' === $raw ) {
				continue;
			}

			$param = 'f_' . strtolower( $key );
			if ( '(none)' === $raw ) {
				$conditions[] = '(' . $column . " IS NULL OR " . $column . " = '')";
			} else {
				$conditions[]     = $column . ' = :' . $param;
				$params[ $param ] = $raw;
			}
			$applied[ $key ] = $raw;
		}

		return $applied;
	}

	/**
	 * Totals for a window.
	 *
	 * @param string               $where  WHERE clause.
	 * @param array<string, mixed> $params Params.
	 * @return array<string, int>
	 */
	private function totals( string $where, array $params ): array {
		$row = $this->db->get_row(
			"SELECT COUNT(*) AS clicks,
				COUNT(DISTINCT COALESCE(NULLIF(c.visitor_hash, ''), c.id)) AS visitors,
				COUNT(DISTINCT c.url_id) AS links
			FROM clicks c INNER JOIN urls u ON u.id = c.url_id" . $where,
			$params
		);

		return array(
			'clicks'   => (int) ( $row['clicks'] ?? 0 ),
			'visitors' => (int) ( $row['visitors'] ?? 0 ),
			'links'    => (int) ( $row['links'] ?? 0 ),
		);
	}

	/**
	 * Clicks and visitors over time, bucketed in the site timezone.
	 *
	 * @param string               $where    WHERE clause.
	 * @param array<string, mixed> $params   Params.
	 * @param array<string, mixed> $window   Window.
	 * @param \DateTimeZone        $timezone Site timezone.
	 * @return array<string, mixed>
	 */
	private function timeseries( string $where, array $params, array $window, \DateTimeZone $timezone ): array {
		$granularity = (string) $window['granularity'];
		$utc         = new \DateTimeZone( 'UTC' );

		if ( 'hour' === $granularity ) {
			$bucket = "DATE_FORMAT(c.clicked_at, '%Y-%m-%d %H:00:00')";
		} else {
			// Shift by the site's current UTC offset so days/months follow local time.
			$offset                  = (int) ( new \DateTimeImmutable( 'now', $timezone ) )->getOffset() / 60;
			$params['tz_offset_min'] = $offset;
			$bucket                  = 'month' === $granularity
				? "DATE_FORMAT(DATE_ADD(c.clicked_at, INTERVAL :tz_offset_min MINUTE), '%Y-%m-01')"
				: "DATE_FORMAT(DATE_ADD(c.clicked_at, INTERVAL :tz_offset_min MINUTE), '%Y-%m-%d')";
		}

		$rows = $this->db->get_results(
			"SELECT {$bucket} AS bucket, COUNT(*) AS clicks,
				COUNT(DISTINCT COALESCE(NULLIF(c.visitor_hash, ''), c.id)) AS visitors
			FROM clicks c INNER JOIN urls u ON u.id = c.url_id" . $where . ' GROUP BY bucket',
			$params
		);

		$found = array();
		foreach ( is_array( $rows ) ? $rows : array() as $row ) {
			$found[ (string) $row['bucket'] ] = array( (int) $row['clicks'], (int) $row['visitors'] );
		}

		$labels = array();
		$clicks = array();
		$unique = array();

		if ( 'hour' === $granularity ) {
			$cursor = new \DateTimeImmutable( (string) $window['start'], $utc );
			$end    = new \DateTimeImmutable( (string) $window['end'], $utc );
			while ( $cursor < $end ) {
				$key      = $cursor->format( 'Y-m-d H:00:00' );
				$labels[] = $cursor->format( 'Y-m-d\TH:i:s\Z' );
				$clicks[] = $found[ $key ][0] ?? 0;
				$unique[] = $found[ $key ][1] ?? 0;
				$cursor   = $cursor->modify( '+1 hour' );
			}
		} else {
			$cursor = $window['local_start'];
			$end    = $window['local_end'];
			$step   = 'month' === $granularity ? '+1 month' : '+1 day';
			$format = 'month' === $granularity ? 'Y-m-01' : 'Y-m-d';
			while ( $cursor < $end ) {
				$key      = $cursor->format( $format );
				$labels[] = $key;
				$clicks[] = $found[ $key ][0] ?? 0;
				$unique[] = $found[ $key ][1] ?? 0;
				$cursor   = $cursor->modify( $step );
			}
		}

		return array(
			'labels'      => $labels,
			'clicks'      => $clicks,
			'unique'      => $unique,
			'granularity' => $granularity,
		);
	}

	/**
	 * Rank clicks by an expression.
	 *
	 * @param string               $key_sql Grouping expression.
	 * @param string               $where   WHERE clause.
	 * @param array<string, mixed> $params  Params.
	 * @param string               $join    Extra JOIN.
	 * @param string               $extra   Extra aggregate SELECT columns.
	 * @return array<int, array<string, mixed>>
	 */
	private function rank( string $key_sql, string $where, array $params, string $join = '', string $extra = '' ): array {
		$rows = $this->db->get_results(
			"SELECT {$key_sql} AS k{$extra}, COUNT(*) AS clicks,
				COUNT(DISTINCT COALESCE(NULLIF(c.visitor_hash, ''), c.id)) AS visitors
			FROM clicks c INNER JOIN urls u ON u.id = c.url_id{$join}" . $where .
			' GROUP BY k ORDER BY clicks DESC LIMIT ' . self::LIMIT,
			$params
		);

		return is_array( $rows ) ? $rows : array();
	}

	/**
	 * Shape ranked rows.
	 *
	 * @param array<int, array<string, mixed>> $rows   Rows.
	 * @param callable                         $format Row => item fields (key/label/...), or null to skip.
	 * @return array<int, array<string, mixed>>
	 */
	private function shape( array $rows, callable $format ): array {
		$items = array();
		foreach ( $rows as $row ) {
			$item = $format( $row );
			if ( null === $item ) {
				continue;
			}
			$items[] = $item + array(
				'clicks'   => (int) $row['clicks'],
				'visitors' => (int) $row['visitors'],
			);
		}

		return $items;
	}

	/**
	 * Every breakdown.
	 *
	 * @param string               $where  WHERE clause.
	 * @param array<string, mixed> $params Params.
	 * @return array<string, array<int, array<string, mixed>>>
	 */
	private function breakdowns( string $where, array $params ): array {
		$none = static fn( $value ): bool => null === $value || '' === trim( (string) $value );

		// Links (with their short URL, destination and folder).
		$link_rows = $this->rank( 'u.id', $where, $params );
		$link_meta = array();
		if ( ! empty( $link_rows ) ) {
			$ids     = array_map( static fn( array $row ): string => (string) $row['k'], $link_rows );
			$holders = array();
			$lparams = array();
			foreach ( $ids as $index => $id ) {
				$holders[]                 = ':l' . $index;
				$lparams[ 'l' . $index ] = $id;
			}
			$meta_rows = $this->db->get_results(
				'SELECT id, alias, short_code, domain_id, destination_url, title, brand_id, user_id FROM urls WHERE id IN (' . implode( ', ', $holders ) . ')',
				$lparams
			);
			foreach ( is_array( $meta_rows ) ? $meta_rows : array() as $meta ) {
				$link_meta[ (string) $meta['id'] ] = $meta;
			}
		}

		$links = $this->shape(
			$link_rows,
			static function ( array $row ) use ( $link_meta ): ?array {
				$meta = $link_meta[ (string) $row['k'] ] ?? null;
				if ( null === $meta ) {
					return null;
				}
				$key       = '' !== trim( (string) $meta['alias'] ) ? (string) $meta['alias'] : (string) $meta['short_code'];
				$domain_id = Registry::resolve_id( (string) ( $meta['domain_id'] ?? '' ) );
				$domain    = Registry::get( $domain_id );
				return array(
					'key'         => (string) $meta['id'],
					'label'       => ( null !== $domain ? (string) $domain['hostname'] : '' ) . '/' . $key,
					'sublabel'    => (string) $meta['destination_url'],
					'title'       => (string) ( $meta['title'] ?? '' ),
					'shortUrl'    => Registry::short_url( $domain_id, $key ),
					'destination' => (string) $meta['destination_url'],
				);
			}
		);

		$destinations = $this->shape(
			$this->rank( 'u.destination_url', $where, $params ),
			static fn( array $row ): array => array(
				'key'   => (string) $row['k'],
				'label' => (string) $row['k'],
			)
		);

		$brands  = Brands::all();
		$folders = $this->shape(
			$this->rank( "COALESCE(NULLIF(u.brand_id, ''), 'none')", $where, $params ),
			static function ( array $row ) use ( $brands ): array {
				$brand = $brands[ (string) $row['k'] ] ?? null;
				return array(
					'key'   => null !== $brand ? (string) $brand['id'] : 'none',
					'label' => null !== $brand ? (string) $brand['name'] : __( 'No folder', 'peakurl' ),
					'color' => null !== $brand ? (string) $brand['color'] : null,
				);
			}
		);

		$tags     = TagsStore::all();
		$tag_rows = $this->rank( 'ut.tag_id', $where, $params, ' INNER JOIN url_tags ut ON ut.url_id = u.id' );
		$tag_list = $this->shape(
			$tag_rows,
			static function ( array $row ) use ( $tags ): ?array {
				$tag = $tags[ (string) $row['k'] ] ?? null;
				return null === $tag ? null : array(
					'key'   => (string) $tag['id'],
					'label' => (string) $tag['name'],
					'color' => (string) $tag['color'],
				);
			}
		);

		$creators = $this->shape(
			$this->rank( 'u.user_id', $where, $params ),
			static function ( array $row ): array {
				$person = Directory::person( (string) $row['k'] );
				return array(
					'key'       => (string) $row['k'],
					'label'     => null !== $person ? (string) $person['name'] : __( 'Former team member', 'peakurl' ),
					'avatarUrl' => null !== $person ? $person['avatarUrl'] : null,
				);
			}
		);

		$domains = $this->shape(
			$this->rank( 'u.domain_id', $where, $params ),
			static function ( array $row ): array {
				$domain = Registry::get( Registry::resolve_id( (string) $row['k'] ) );
				return array(
					'key'   => (string) $row['k'],
					'label' => null !== $domain ? (string) $domain['hostname'] : (string) $row['k'],
				);
			}
		);

		$simple = function ( string $column, string $empty_label ) use ( $where, $params, $none ): array {
			return $this->shape(
				$this->rank( $column, $where, $params ),
				static fn( array $row ): array => array(
					'key'   => $none( $row['k'] ) ? '(none)' : (string) $row['k'],
					'label' => $none( $row['k'] ) ? $empty_label : (string) $row['k'],
				)
			);
		};

		$countries = $this->shape(
			$this->rank( 'UPPER(c.country_code)', $where, $params, '', ', MAX(c.country_name) AS name' ),
			static fn( array $row ): array => array(
				'key'   => $none( $row['k'] ) ? '(none)' : (string) $row['k'],
				'label' => $none( $row['k'] ) ? __( 'Unknown', 'peakurl' ) : ( '' !== trim( (string) ( $row['name'] ?? '' ) ) ? (string) $row['name'] : (string) $row['k'] ),
				'code'  => $none( $row['k'] ) ? null : strtoupper( (string) $row['k'] ),
			)
		);

		$cities = $this->shape(
			$this->rank( 'c.city_name', $where, $params, '', ', MAX(UPPER(c.country_code)) AS code' ),
			static fn( array $row ): array => array(
				'key'   => $none( $row['k'] ) ? '(none)' : (string) $row['k'],
				'label' => $none( $row['k'] ) ? __( 'Unknown', 'peakurl' ) : (string) $row['k'],
				'code'  => $none( $row['code'] ?? null ) ? null : (string) $row['code'],
			)
		);

		// Continents are derived from the country codes.
		$continent_totals = array();
		foreach ( $this->rank( 'UPPER(c.country_code)', $where, $params ) as $row ) {
			$continent = Continents::of( (string) $row['k'] );
			if ( ! isset( $continent_totals[ $continent ] ) ) {
				$continent_totals[ $continent ] = array(
					'key'      => $continent,
					'label'    => Continents::label( $continent ),
					'clicks'   => 0,
					'visitors' => 0,
				);
			}
			$continent_totals[ $continent ]['clicks']   += (int) $row['clicks'];
			$continent_totals[ $continent ]['visitors'] += (int) $row['visitors'];
		}
		$continents = array_values( $continent_totals );
		usort( $continents, static fn( array $a, array $b ): int => $b['clicks'] <=> $a['clicks'] );

		return array(
			'links'        => $links,
			'destinations' => $destinations,
			'folders'      => $folders,
			'tags'         => $tag_list,
			'creators'     => $creators,
			'domains'      => $domains,
			'referrers'    => $simple( 'c.referrer_domain', __( '(direct)', 'peakurl' ) ),
			'refTypes'     => $simple( 'c.referrer_category', __( 'Direct', 'peakurl' ) ),
			'utmSource'    => $simple( 'c.utm_source', __( '(not set)', 'peakurl' ) ),
			'utmMedium'    => $simple( 'c.utm_medium', __( '(not set)', 'peakurl' ) ),
			'utmCampaign'  => $simple( 'c.utm_campaign', __( '(not set)', 'peakurl' ) ),
			'utmTerm'      => $simple( 'c.utm_term', __( '(not set)', 'peakurl' ) ),
			'utmContent'   => $simple( 'c.utm_content', __( '(not set)', 'peakurl' ) ),
			'countries'    => $countries,
			'cities'       => $cities,
			'continents'   => $continents,
			'devices'      => $simple( 'c.device', __( 'Unknown', 'peakurl' ) ),
			'browsers'     => $simple( 'c.browser', __( 'Unknown', 'peakurl' ) ),
			'os'           => $simple( 'c.operating_system', __( 'Unknown', 'peakurl' ) ),
		);
	}
}
