<?php
/**
 * DashieLink: checks a short domain is ready to serve links.
 *
 * Three checks, in the order a new domain passes them:
 *  1. DNS: the hostname resolves to this server.
 *  2. cPanel: the hosting account serves the hostname (when cPanel is connected).
 *  3. HTTPS: a valid certificate is in place.
 *
 * @package PeakURL\Features\Domains
 */

declare(strict_types=1);

namespace PeakURL\Features\Domains;

use PeakURL\Services\Database\PeakURL_DB;
use PeakURL\Utils\Date;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Domain readiness checks.
 */
class Checker {

	/** Well-known addresses, so a wrong record can be explained. */
	private const KNOWN_HOSTS = array(
		'76.76.21.21' => 'Dub / Vercel',
	);

	/**
	 * Constructor.
	 *
	 * @param PeakURL_DB $db     Database.
	 * @param Cpanel     $cpanel cPanel client.
	 */
	public function __construct(
		private PeakURL_DB $db,
		private Cpanel $cpanel
	) {}

	/**
	 * The addresses short domains should point to (the platform domain's).
	 *
	 * @return string[]
	 */
	public function server_ips(): array {
		$platform = Registry::get( Registry::default_id() );
		$host     = (string) ( $platform['hostname'] ?? '' );

		return '' === $host ? array() : $this->resolve( $host );
	}

	/**
	 * Nameservers the platform domain uses (the hosting's, when its DNS is in cPanel).
	 *
	 * @return string[]
	 */
	public function hosting_nameservers(): array {
		$platform = Registry::get( Registry::default_id() );
		$host     = (string) ( $platform['hostname'] ?? '' );
		if ( '' === $host || ! function_exists( 'dns_get_record' ) ) {
			return array();
		}

		// Walk up from the host to the zone that has NS records (e.g. dashie.link).
		$labels = explode( '.', $host );
		while ( count( $labels ) >= 2 ) {
			$records = @dns_get_record( implode( '.', $labels ), DNS_NS );
			if ( is_array( $records ) && ! empty( $records ) ) {
				$ns = array_map( static fn( array $r ): string => strtolower( rtrim( (string) ( $r['target'] ?? '' ), '.' ) ), $records );
				$ns = array_values( array_filter( array_unique( $ns ) ) );
				sort( $ns );
				return $ns;
			}
			array_shift( $labels );
		}

		return array();
	}

	/**
	 * Run every check for one domain and store the result.
	 *
	 * @param array<string, mixed>  $domain        Domain (Registry format).
	 * @param string[]|null         $cpanel_hosts  Pre-fetched cPanel domain list (null = fetch).
	 * @return array<string, mixed> The stored result.
	 */
	public function check( array $domain, ?array $cpanel_hosts = null ): array {
		$host     = strtolower( (string) $domain['hostname'] );
		$server   = $this->server_ips();
		$resolved = $this->resolve( $host );
		$cname    = $this->cname( $host );

		// 1. DNS.
		if ( ! empty( $domain['isDefault'] ) || ( ! empty( $resolved ) && ! empty( array_intersect( $resolved, $server ) ) ) ) {
			$dns = array( 'status' => 'ok' );
		} elseif ( empty( $resolved ) ) {
			$dns = array( 'status' => 'missing' );
		} else {
			$known = null;
			foreach ( $resolved as $ip ) {
				$known = $known ?? ( self::KNOWN_HOSTS[ $ip ] ?? null );
			}
			$dns = array(
				'status'  => 'elsewhere',
				'current' => $resolved,
				'knownAs' => $known,
			);
		}
		if ( null !== $cname ) {
			$dns['cname'] = $cname;
		}

		// 2. cPanel.
		$cpanel = array( 'status' => 'not_connected' );
		if ( ! empty( $domain['isDefault'] ) ) {
			$cpanel = array( 'status' => 'ok' );
		} elseif ( $this->cpanel->is_configured() ) {
			try {
				$hosts  = $cpanel_hosts ?? $this->cpanel->list_domains()['all'];
				$cpanel = array( 'status' => in_array( $host, $hosts, true ) ? 'ok' : 'missing' );
			} catch ( \Throwable $e ) {
				$cpanel = array(
					'status'  => 'error',
					'message' => $e->getMessage(),
				);
			}
		}

		// 3. HTTPS (only meaningful once DNS points here).
		$https = 'ok' === $dns['status'] ? $this->https( $host ) : array( 'status' => 'waiting' );

		$result = array(
			'status'    => self::overall( $dns, $cpanel, $https ),
			'dns'       => $dns,
			'cpanel'    => $cpanel,
			'https'     => $https,
			'serverIps' => $server,
			'checkedAt' => Date::to_iso( Date::now() ),
		);

		$this->db->update(
			'domains',
			array(
				'setup_json' => (string) json_encode( $result, JSON_UNESCAPED_SLASHES ),
				'checked_at' => Date::now(),
			),
			array( 'id' => (string) $domain['id'] ),
		);
		Registry::reset();

		return $result;
	}

	/**
	 * Re-check every domain (the scheduled job).
	 *
	 * @return int Domains checked.
	 */
	public function check_all(): int {
		$hosts = null;
		if ( $this->cpanel->is_configured() ) {
			try {
				$hosts = $this->cpanel->list_domains()['all'];
			} catch ( \Throwable $e ) {
				$hosts = null;
			}
		}

		$count = 0;
		foreach ( Registry::all() as $domain ) {
			$this->check( $domain, $hosts );
			++$count;
		}

		return $count;
	}

	/**
	 * One word for the whole domain.
	 *
	 * @param array<string, mixed> $dns    DNS result.
	 * @param array<string, mixed> $cpanel cPanel result.
	 * @param array<string, mixed> $https  HTTPS result.
	 * @return string connected | needs_cpanel | waiting_dns | points_elsewhere | securing | attention
	 */
	public static function overall( array $dns, array $cpanel, array $https ): string {
		if ( 'missing' === ( $cpanel['status'] ?? '' ) ) {
			return 'needs_cpanel';
		}
		if ( 'elsewhere' === $dns['status'] ) {
			return 'points_elsewhere';
		}
		if ( 'ok' !== $dns['status'] ) {
			return 'waiting_dns';
		}
		if ( 'ok' !== ( $https['status'] ?? '' ) ) {
			return 'unreachable' === ( $https['status'] ?? '' ) ? 'attention' : 'securing';
		}

		return 'connected';
	}

	/**
	 * IPv4 addresses for a host.
	 *
	 * @param string $host Host.
	 * @return string[]
	 */
	private function resolve( string $host ): array {
		$ips = @gethostbynamel( $host . '.' );
		if ( ! is_array( $ips ) ) {
			$ips = @gethostbynamel( $host );
		}

		return is_array( $ips ) ? array_values( array_unique( $ips ) ) : array();
	}

	/**
	 * CNAME target, if any (for display).
	 *
	 * @param string $host Host.
	 * @return string|null
	 */
	private function cname( string $host ): ?string {
		if ( ! function_exists( 'dns_get_record' ) ) {
			return null;
		}
		$records = @dns_get_record( $host, DNS_CNAME );
		if ( ! is_array( $records ) || empty( $records[0]['target'] ) ) {
			return null;
		}

		return strtolower( rtrim( (string) $records[0]['target'], '.' ) );
	}

	/**
	 * Is a valid certificate being served?
	 *
	 * @param string $host Host.
	 * @return array<string, mixed>
	 */
	private function https( string $host ): array {
		if ( ! function_exists( 'curl_init' ) ) {
			return array( 'status' => 'unknown' );
		}

		// Testing aid: local copies have no certificates.
		$plain  = '1' === (string) getenv( 'DASHIELINK_DOMAIN_CHECK_HTTP' );
		$port   = (int) getenv( 'DASHIELINK_DOMAIN_CHECK_PORT' );
		$target = ( $plain ? 'http' : 'https' ) . "://{$host}" . ( $plain && $port > 0 ? ":{$port}" : '' ) . '/';

		$curl = curl_init( $target );
		curl_setopt_array(
			$curl,
			array(
				CURLOPT_NOBODY         => true,
				CURLOPT_RETURNTRANSFER => true,
				CURLOPT_FOLLOWLOCATION => false,
				CURLOPT_TIMEOUT        => 10,
				CURLOPT_CONNECTTIMEOUT => 6,
				CURLOPT_SSL_VERIFYPEER => true,
				CURLOPT_SSL_VERIFYHOST => 2,
				CURLOPT_USERAGENT      => 'DASHIE Link domain check',
			)
		);
		curl_exec( $curl );
		$errno = curl_errno( $curl );
		$error = curl_error( $curl );
		curl_close( $curl );

		if ( 0 === $errno ) {
			return array( 'status' => 'ok' );
		}

		// 51/60/58/35: certificate problems (wrong name, self-signed, expired, handshake).
		if ( in_array( $errno, array( 35, 51, 58, 60 ), true ) ) {
			return array(
				'status'  => 'pending',
				'message' => $error,
			);
		}

		return array(
			'status'  => 'unreachable',
			'message' => $error,
		);
	}
}
