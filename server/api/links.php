<?php
/**
 * Links data API.
 *
 * Centralises common links-table lookups so URL and analytics code can rely
 * on one small module for raw row access and duplicate-short-code checks.
 *
 * @package PeakURL\Data
 * @since 1.0.0
 */

declare(strict_types=1);

namespace PeakURL\Api;

use PeakURL\Core\Config\Constants;
use PeakURL\Services\Database\PeakURL_DB;
use PeakURL\Services\Cache\CacheInterface;
use PeakURL\Services\Cache\CacheKey;
use PeakURL\Services\Database\Query;
use PeakURL\Features\Domains\Registry;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * LinksApi — low-level URL row query helper.
 *
 * @since 1.0.0
 */
class LinksApi {

	/**
	 * Shared database wrapper.
	 *
	 * @var PeakURL_DB
	 * @since 1.0.0
	 */
	private PeakURL_DB $db;

	/**
	 * Optional transient/object cache driver.
	 *
	 * @var CacheInterface|null
	 * @since 1.6.0
	 */
	private ?CacheInterface $cache = null;

	/**
	 * Optional settings API instance for dynamic options.
	 *
	 * @var SettingsApi|null
	 * @since 1.6.0
	 */
	private ?SettingsApi $settings_api = null;

	/**
	 * Create a new links API.
	 *
	 * @param PeakURL_DB          $db           Shared database wrapper.
	 * @param CacheInterface|null $cache        Optional cache driver instance.
	 * @param SettingsApi|null    $settings_api Optional settings API instance.
	 * @since 1.0.0
	 */
	public function __construct(
		PeakURL_DB $db,
		?CacheInterface $cache = null,
		?SettingsApi $settings_api = null
	) {
		$this->db           = $db;
		$this->cache        = $cache;
		$this->settings_api = $settings_api;
	}

	/**
	 * Update the active cache driver instance.
	 *
	 * @param CacheInterface|null $cache Cache driver instance.
	 * @return void
	 * @since 1.6.0
	 */
	public function set_cache( ?CacheInterface $cache ): void {
		$this->cache = $cache;
	}

	/**
	 * Find a URL row by ID, short code, or alias, including click stats.
	 *
	 * @param string $identifier URL row ID, short code, or alias.
	 * @return array<string, mixed>|null URL row or null.
	 * @since 1.0.0
	 */
	public function get_link_by_identifier( string $identifier, ?string $domain_id = null ): ?array {
		// DashieLink: codes can repeat across domains, so prefer an exact ID
		// match, then the requested (or current request's) domain.
		$preferred_domain = null !== $domain_id
			? Registry::resolve_id( $domain_id )
			: Registry::request_domain_id();
		$row              = $this->db->get_row(
			'SELECT u.*
			FROM urls u
			WHERE u.id = :url_id OR u.short_code = :short_code OR u.alias = :alias
			ORDER BY (u.id = :url_id_order) DESC, (u.domain_id = :preferred_domain) DESC
			LIMIT 1',
			array(
				'url_id'           => $identifier,
				'short_code'       => $identifier,
				'alias'            => $identifier,
				'url_id_order'     => $identifier,
				'preferred_domain' => $preferred_domain,
			),
		);

		if ( ! $row || ! is_array( $row ) ) {
			return null;
		}

		$stats = $this->db->get_row(
			'SELECT
				COUNT(*) AS click_count,
				COUNT(DISTINCT COALESCE(NULLIF(visitor_hash, \'\'), id)) AS unique_click_count
			FROM clicks
			WHERE url_id = :url_id',
			array( 'url_id' => $row['id'] ),
		);

		// DashieLink: lifetime clicks include clicks imported from another service.
		$row['click_count']        = (int) ( $stats['click_count'] ?? 0 ) + (int) ( $row['imported_clicks'] ?? 0 );
		$row['unique_click_count'] = (int) ( $stats['unique_click_count'] ?? 0 );

		return $row;
	}


	/**
	 * Count URL rows for a prepared listing query.
	 *
	 * @param string               $where  Prepared WHERE clause.
	 * @param array<string, mixed> $params Query parameters.
	 * @return int Total matching rows.
	 * @since 1.1.1
	 */
	public function count_links_for_listing(
		string $where,
		array $params
	): int {
		return (int) $this->db->get_var(
			'SELECT COUNT(*)
			FROM urls u
			' . $where,
			$params,
		);
	}

	/**
	 * Aggregate URL listing click, unique visitor, and active link totals.
	 *
	 * When $include_clicks is false, click metrics are skipped and returned as null.
	 * When $click_where / $click_params are provided, click metrics are evaluated
	 * against that specific scoped condition (e.g. caller ownership).
	 *
	 * @param string                    $where          Prepared WHERE clause for the link collection.
	 * @param array<string, mixed>      $params         Query parameters for the link collection.
	 * @param array<string, mixed>      $stats_params   Optional click-stat query bounds.
	 * @param string|null               $click_where    Optional specific WHERE clause for click aggregation.
	 * @param array<string, mixed>|null $click_params   Optional query parameters for click aggregation.
	 * @param bool                      $include_clicks Whether to compute click metrics.
	 * @return array{totalClicks: int|null, uniqueClicks: int|null, activeLinks: int}
	 * @since 1.5.2
	 */
	public function aggregate_link_stats(
		string $where,
		array $params,
		array $stats_params = array(),
		?string $click_where = null,
		?array $click_params = null,
		bool $include_clicks = true
	): array {
		$click_stats = array();

		if ( $include_clicks ) {
			$effective_click_where  = $click_where ?? $where;
			$effective_click_params = $click_params ?? $params;

			$sql = 'SELECT
					COUNT(c.id) AS total_clicks,
					COUNT(DISTINCT COALESCE(NULLIF(c.visitor_hash, \'\'), c.id)) AS unique_clicks
				FROM urls u
				INNER JOIN clicks c ON c.url_id = u.id
				' . $effective_click_where;

			$conditions = array();
			if ( isset( $stats_params['stats_start_at'] ) ) {
				$conditions[] = 'c.clicked_at >= :stats_start_at';
			}
			if ( isset( $stats_params['stats_end_at'] ) ) {
				$conditions[] = 'c.clicked_at < :stats_end_at';
			}

			if ( ! empty( $conditions ) ) {
				$sql .= ( '' === $effective_click_where ? ' WHERE ' : ' AND ' ) . implode( ' AND ', $conditions );
			}

			$click_stats = $this->db->get_row( $sql, array_merge( $effective_click_params, $stats_params ) ) ?? array();
		}

		$active_sql   = 'SELECT SUM(CASE WHEN u.status = \'active\' THEN 1 ELSE 0 END) AS active_links FROM urls u ' . $where;
		$active_stats = $this->db->get_row( $active_sql, $params ) ?? array();

		return array(
			'totalClicks'  => $include_clicks ? (int) ( $click_stats['total_clicks'] ?? 0 ) : null,
			'uniqueClicks' => $include_clicks ? (int) ( $click_stats['unique_clicks'] ?? 0 ) : null,
			'activeLinks'  => (int) ( $active_stats['active_links'] ?? 0 ),
		);
	}

	/**
	 * Aggregate URL listing click and unique visitor totals for a bounded period.
	 *
	 * @param string               $where        Prepared WHERE clause.
	 * @param array<string, mixed> $params       Query parameters.
	 * @param array<string, mixed> $stats_params Bounded period parameters.
	 * @return array{totalClicks: int, uniqueClicks: int}
	 * @since 1.5.2
	 */
	public function aggregate_link_clicks(
		string $where,
		array $params,
		array $stats_params
	): array {
		$sql = 'SELECT
				COUNT(c.id) AS total_clicks,
				COUNT(DISTINCT COALESCE(NULLIF(c.visitor_hash, \'\'), c.id)) AS unique_clicks
			FROM urls u
			INNER JOIN clicks c ON c.url_id = u.id
			' . $where;

		$conditions = array();
		if ( isset( $stats_params['stats_start_at'] ) ) {
			$conditions[] = 'c.clicked_at >= :stats_start_at';
		}
		if ( isset( $stats_params['stats_end_at'] ) ) {
			$conditions[] = 'c.clicked_at < :stats_end_at';
		}

		if ( ! empty( $conditions ) ) {
			$sql .= ( '' === $where ? ' WHERE ' : ' AND ' ) . implode( ' AND ', $conditions );
		}

		$stats = $this->db->get_row( $sql, array_merge( $params, $stats_params ) ) ?? array();

		return array(
			'totalClicks'  => (int) ( $stats['total_clicks'] ?? 0 ),
			'uniqueClicks' => (int) ( $stats['unique_clicks'] ?? 0 ),
		);
	}

	/**
	 * Query URL rows with click stats for listing and export surfaces.
	 *
	 * @param string               $where      Prepared WHERE clause.
	 * @param array<string, mixed> $params     Query parameters.
	 * @param string               $sort_by    Safe SQL sort column.
	 * @param string               $sort_order Safe SQL sort direction.
	 * @param int|null             $limit      Optional LIMIT value.
	 * @param int|null             $offset     Optional OFFSET value.
	 * @param array<string, mixed> $stats_params Optional click-stat query bounds.
	 * @return array<int, array<string, mixed>> Raw URL rows with click stats.
	 * @since 1.1.1
	 */
	public function query_link_rows(
		string $where,
		array $params,
		string $sort_by,
		string $sort_order,
		?int $limit = null,
		?int $offset = null,
		array $stats_params = array()
	): array {
		$join_health = ( 'link_health.status' === $sort_by );
		$sql         = $this->get_links_select_sql( $stats_params, $join_health ) .
			' ' .
			$where .
			Query::order_by_clause( $sort_by, $sort_order );

		if ( null !== $limit && null !== $offset ) {
			$sql .= Query::limit_offset_clause( $limit, $offset );
		}

		return $this->db->get_results(
			$sql,
			array_merge( $params, $stats_params ),
		);
	}

	/**
	 * Find a public-facing active URL row by short code or alias.
	 *
	 * @param string $short_code Sanitised short code or alias.
	 * @param string $now        Current UTC timestamp.
	 * @return array<string, mixed>|null URL row or null.
	 * @since 1.0.0
	 */
	public function get_public_link_by_code(
		string $short_code,
		string $now,
		?string $domain_id = null
	): ?array {
		$domain_id = $this->lookup_domain_id( $domain_id );
		$row       = $this->db->get_row(
			'SELECT * FROM urls
			WHERE (short_code = :short_code OR alias = :alias)
			AND ' . $this->domain_clause() . '
			AND status = :status
			AND (expires_at IS NULL OR expires_at > :now)
			LIMIT 1',
			array(
				'short_code' => $short_code,
				'alias'      => $short_code,
				'domain_id'         => $domain_id,
				'domain_id_default' => $domain_id === Registry::default_id() ? 1 : 0,
				'status'            => 'active',
				'now'        => $now,
			),
		);

		return $row ? $row : null;
	}

	/**
	 * Find a public-facing URL row by short code or alias without access filtering.
	 *
	 * Uses the active cache layer before querying MySQL, with expiration-aware TTL
	 * and brief negative caching for missing codes.
	 *
	 * @param string $short_code Sanitised short code or alias.
	 * @return array<string, mixed>|null URL row or null.
	 * @since 1.0.0
	 */
	public function get_link_access_row( string $short_code, ?string $domain_id = null ): ?array {
		$domain_id  = $this->lookup_domain_id( $domain_id );
		$normalized = $this->domain_cache_identifier( $domain_id, CacheKey::normalize_identifier( $short_code ) );

		// 1. Check object cache.
		if ( null !== $this->cache ) {
			$lookup_key = CacheKey::link_lookup( $normalized );
			$cached     = $this->cache->get( $lookup_key );
			if ( is_array( $cached ) ) {
				return $cached;
			}

			// 2. Check negative cache.
			$missing_key = CacheKey::link_missing( $normalized );
			if ( $this->cache->has( $missing_key ) ) {
				return null;
			}
		}

		// 3. Fallback to database lookup.
		$row = $this->db->get_row(
			'SELECT * FROM urls
			WHERE (short_code = :short_code OR alias = :alias)
			AND ' . $this->domain_clause() . '
			LIMIT 1',
			array(
				'short_code' => $short_code,
				'alias'             => $short_code,
				'domain_id'         => $domain_id,
				'domain_id_default' => $domain_id === Registry::default_id() ? 1 : 0,
			),
		);

		// 4. Populate cache on result.
		if ( null !== $this->cache ) {
			if ( $row ) {
				$default_ttl = Constants::CACHE_LINK_TTL;
				if ( null !== $this->settings_api ) {
					$stored_ttl = $this->settings_api->get_option( Constants::SETTING_CACHE_DEFAULT_TTL );
					if ( null !== $stored_ttl && '' !== trim( $stored_ttl ) && is_numeric( $stored_ttl ) ) {
						$default_ttl = max( 0, (int) $stored_ttl );
					}
				}

				$ttl = $default_ttl;
				if ( ! empty( $row['expires_at'] ) ) {
					$remaining = strtotime( (string) $row['expires_at'] ) - time();
					$ttl       = min( $ttl, max( 1, $remaining ) );
				}

				// Cache by normalized lookup key and canonical identifier keys.
				$this->cache->set( CacheKey::link_lookup( $normalized ), $row, $ttl );
				if ( ! empty( $row['short_code'] ) ) {
					$this->cache->set( CacheKey::link_lookup( $this->domain_cache_identifier( $domain_id, (string) $row['short_code'] ) ), $row, $ttl );
				}
				if ( ! empty( $row['alias'] ) ) {
					$this->cache->set( CacheKey::link_lookup( $this->domain_cache_identifier( $domain_id, (string) $row['alias'] ) ), $row, $ttl );
				}
				if ( ! empty( $row['id'] ) ) {
					$this->cache->set( CacheKey::link_id( (string) $row['id'] ), $row, $ttl );
				}

				// Clear negative cache key if one existed.
				$this->cache->delete( CacheKey::link_missing( $normalized ) );
			} else {
				$neg_ttl = Constants::CACHE_NEGATIVE_TTL;
				if ( null !== $this->settings_api ) {
					$stored_neg = $this->settings_api->get_option( Constants::SETTING_CACHE_NEGATIVE_TTL );
					if ( null !== $stored_neg && '' !== trim( $stored_neg ) && is_numeric( $stored_neg ) ) {
						$neg_ttl = max( 0, (int) $stored_neg );
					}
				}

				// Cache negative lookup briefly to mitigate bot scans.
				$this->cache->set( CacheKey::link_missing( $normalized ), true, $neg_ttl );
			}
		}

		return $row ? $row : null;
	}

	/**
	 * Invalidate all cached entries associated with a link row or identifiers.
	 *
	 * @param array<string, mixed>|string $link_or_id Link record array or single identifier string.
	 * @return void
	 * @since 1.6.0
	 */
	public function invalidate_link_cache( array|string $link_or_id ): void {
		if ( null === $this->cache ) {
			return;
		}

		if ( is_string( $link_or_id ) ) {
			$this->cache->delete( CacheKey::link_id( $link_or_id ) );

			// Unknown domain: clear the identifier on every domain.
			foreach ( $this->all_domain_ids() as $domain_id ) {
				$key = $this->domain_cache_identifier( $domain_id, $link_or_id );
				$this->cache->delete( CacheKey::link_lookup( $key ) );
				$this->cache->delete( CacheKey::link_missing( $key ) );
			}
			return;
		}

		if ( ! empty( $link_or_id['id'] ) ) {
			$this->cache->delete( CacheKey::link_id( (string) $link_or_id['id'] ) );
		}

		$domain_id = Registry::resolve_id( (string) ( $link_or_id['domain_id'] ?? $link_or_id['domainId'] ?? '' ) );

		foreach ( array( 'short_code', 'alias' ) as $field ) {
			if ( empty( $link_or_id[ $field ] ) ) {
				continue;
			}

			$key = $this->domain_cache_identifier( $domain_id, (string) $link_or_id[ $field ] );
			$this->cache->delete( CacheKey::link_lookup( $key ) );
			$this->cache->delete( CacheKey::link_missing( $key ) );
		}
	}

	/**
	 * DashieLink: resolve the domain used for a public lookup.
	 *
	 * @param string|null $domain_id Explicit domain ID, or null for the request's domain.
	 * @return string
	 */
	private function lookup_domain_id( ?string $domain_id ): string {
		return null !== $domain_id
			? Registry::resolve_id( $domain_id )
			: Registry::request_domain_id();
	}

	/**
	 * DashieLink: SQL matching a link's domain (empty domain = default domain).
	 *
	 * @return string
	 */
	private function domain_clause(): string {
		return "(domain_id = :domain_id OR (domain_id = '' AND :domain_id_default = 1))";
	}

	/**
	 * DashieLink: cache identifier namespaced by domain.
	 *
	 * @param string $domain_id  Domain ID.
	 * @param string $identifier Code or alias.
	 * @return string
	 */
	private function domain_cache_identifier( string $domain_id, string $identifier ): string {
		return CacheKey::normalize_identifier( $domain_id . '|' . $identifier );
	}

	/**
	 * DashieLink: all domain IDs (plus '' for pre-upgrade installs).
	 *
	 * @return array<int, string>
	 */
	private function all_domain_ids(): array {
		$ids = array_keys( Registry::all() );

		return empty( $ids ) ? array( '' ) : array_map( 'strval', $ids );
	}

	/**
	 * Determine whether a short code or alias already exists.
	 *
	 * @param string $short_code Candidate short code.
	 * @return bool True when the code is already used.
	 * @since 1.0.0
	 */
	public function short_code_exists( string $short_code, ?string $domain_id = null ): bool {
		$domain_id = null !== $domain_id ? Registry::resolve_id( $domain_id ) : Registry::default_id();

		return (int) $this->db->get_var(
			'SELECT COUNT(*)
			FROM urls
			WHERE (short_code = :short_code OR alias = :alias)
			AND ' . $this->domain_clause(),
			array(
				'short_code'        => $short_code,
				'alias'             => $short_code,
				'domain_id'         => $domain_id,
				'domain_id_default' => $domain_id === Registry::default_id() ? 1 : 0,
			),
		) > 0;
	}

	/**
	 * Build the shared URL row + click stats SELECT fragment.
	 *
	 * @param array<string, mixed> $stats_params Optional click-stat query bounds.
	 * @return string SQL SELECT fragment ending before WHERE/ORDER clauses.
	 * @since 1.1.1
	 */
	private function get_links_select_sql( array $stats_params = array(), bool $join_health = false ): string {
		$stats_conditions = array();

		if ( isset( $stats_params['stats_start_at'] ) ) {
			$stats_conditions[] = 'clicked_at >= :stats_start_at';
		}

		if ( isset( $stats_params['stats_end_at'] ) ) {
			$stats_conditions[] = 'clicked_at < :stats_end_at';
		}

		$stats_where = ! empty( $stats_conditions )
			? 'WHERE ' . implode( ' AND ', $stats_conditions )
			: '';

		$health_join = $join_health ? ' LEFT JOIN link_health AS link_health ON link_health.link_id = u.id' : '';

		return 'SELECT
				u.*,
				COALESCE(stats.clicks, 0)' . ( empty( $stats_conditions ) ? ' + COALESCE(u.imported_clicks, 0)' : '' ) . ' AS click_count,
				COALESCE(stats.unique_clicks, 0) AS unique_click_count
			FROM urls u' . $health_join . '
			LEFT JOIN (
				SELECT
					url_id,
					COUNT(*) AS clicks,
					COUNT(DISTINCT COALESCE(NULLIF(visitor_hash, \'\'), id)) AS unique_clicks
				FROM clicks
				' . $stats_where . '
				GROUP BY url_id
			) stats ON stats.url_id = u.id';
	}
}
