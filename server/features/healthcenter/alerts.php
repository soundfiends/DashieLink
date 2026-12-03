<?php
/**
 * DashieLink Link Health alerts.
 *
 * Emails a digest when links newly break. A link is reported once per
 * problem: it's remembered until it becomes healthy again, so a link that
 * breaks, recovers and breaks again is reported again.
 *
 * @package PeakURL\Features\HealthCenter
 * @since DashieLink 1.6.0
 */

declare(strict_types=1);

namespace PeakURL\Features\HealthCenter;

use PeakURL\Features\Domains\Registry;
use PeakURL\Services\Database\PeakURL_DB;
use PeakURL\Utils\Date;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Alerts.
 */
class Alerts {

	/**
	 * Constructor.
	 *
	 * @param PeakURL_DB $db       Database.
	 * @param mixed      $settings Settings API.
	 */
	public function __construct(
		private PeakURL_DB $db,
		private $settings
	) {}

	/**
	 * Parse a comma/space/newline separated list of emails.
	 *
	 * @param string $raw Raw list.
	 * @return array<int, string>|null Null when any address is invalid.
	 */
	public static function parse_recipients( string $raw ): ?array {
		$parts = preg_split( '/[\s,;]+/', trim( $raw ) ) ?: array();
		$list  = array();
		foreach ( $parts as $part ) {
			$email = strtolower( trim( $part ) );
			if ( '' === $email ) {
				continue;
			}
			if ( false === filter_var( $email, FILTER_VALIDATE_EMAIL ) ) {
				return null;
			}
			$list[ $email ] = $email;
		}

		return array_values( $list );
	}

	/**
	 * Every administrator's email.
	 *
	 * @return array<int, string>
	 */
	public function admin_emails(): array {
		$rows = $this->db->get_results( "SELECT email FROM users WHERE role = 'admin' AND email IS NOT NULL AND email != ''" );

		return array_values(
			array_unique(
				array_map(
					static fn( array $row ): string => strtolower( trim( (string) $row['email'] ) ),
					is_array( $rows ) ? $rows : array()
				)
			)
		);
	}

	/**
	 * Who gets alert emails.
	 *
	 * @return array<int, string>
	 */
	public function recipients(): array {
		$custom = self::parse_recipients( (string) ( $this->settings->get_option( Service::OPTION_ALERT_RECIPIENTS ) ?? '' ) );

		return ! empty( $custom ) ? $custom : $this->admin_emails();
	}

	/**
	 * Links already reported: link ID => status.
	 *
	 * @return array<string, string>
	 */
	private function alerted(): array {
		$decoded = json_decode( (string) ( $this->settings->get_option( Service::OPTION_ALERTED ) ?? '' ), true );

		return is_array( $decoded ) ? $decoded : array();
	}

	/**
	 * Save the reported set.
	 *
	 * @param array<string, string> $alerted Map.
	 * @return void
	 */
	private function save_alerted( array $alerted ): void {
		$this->settings->update_option( Service::OPTION_ALERTED, (string) json_encode( $alerted ), Date::now(), false );
	}

	/**
	 * Currently broken active links.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private function broken(): array {
		$params  = array();
		$holders = array();
		foreach ( Service::PROBLEM_STATUSES as $index => $status ) {
			$holders[]               = ':s' . $index;
			$params[ 's' . $index ] = $status;
		}

		$rows = $this->db->get_results(
			'SELECT u.id, u.alias, u.short_code, u.domain_id, u.destination_url, lh.status, lh.response_code
			FROM urls u INNER JOIN link_health lh ON lh.link_id = u.id
			WHERE u.status = \'active\' AND lh.status IN (' . implode( ', ', $holders ) . ')',
			$params
		);

		return is_array( $rows ) ? $rows : array();
	}

	/**
	 * Treat everything broken right now as already reported.
	 *
	 * @return void
	 */
	public function mark_current_as_alerted(): void {
		$alerted = array();
		foreach ( $this->broken() as $row ) {
			$alerted[ (string) $row['id'] ] = (string) $row['status'];
		}
		$this->save_alerted( $alerted );
	}

	/**
	 * Email newly broken links (if email alerts are on).
	 *
	 * @return int Number of links reported.
	 */
	public function run(): int {
		$broken  = $this->broken();
		$alerted = $this->alerted();
		$current = array();
		$new     = array();

		foreach ( $broken as $row ) {
			$id             = (string) $row['id'];
			$current[ $id ] = (string) $row['status'];
			if ( ! isset( $alerted[ $id ] ) ) {
				$new[] = $row;
			}
		}

		// Forget links that recovered, so a future break is reported again.
		$remembered = array_intersect_key( $alerted, $current );

		if ( '1' !== (string) ( $this->settings->get_option( Service::OPTION_ALERT_EMAIL ) ?? '0' ) || empty( $new ) ) {
			if ( $remembered !== $alerted ) {
				$this->save_alerted( $remembered );
			}
			return 0;
		}

		$recipients = $this->recipients();
		if ( empty( $recipients ) ) {
			return 0;
		}

		$lines = array();
		foreach ( $new as $row ) {
			$key       = '' !== trim( (string) $row['alias'] ) ? (string) $row['alias'] : (string) $row['short_code'];
			$domain_id = Registry::resolve_id( (string) ( $row['domain_id'] ?? '' ) );
			$domain    = Registry::get( $domain_id );
			$lines[]   = array(
				'short'       => ( null !== $domain ? (string) $domain['hostname'] : '' ) . '/' . $key,
				'destination' => (string) $row['destination_url'],
				'problem'     => self::problem_label( (string) $row['status'], null !== $row['response_code'] ? (int) $row['response_code'] : null ),
			);
		}

		$sent = ( new \PeakURL\Services\Notifications() )->send_health_alert(
			$recipients,
			$lines,
			\get_site_url( 'dashboard/settings/health' )
		);

		if ( $sent ) {
			foreach ( $new as $row ) {
				$remembered[ (string) $row['id'] ] = (string) $row['status'];
			}
		}
		$this->save_alerted( $remembered );

		return $sent ? count( $new ) : 0;
	}

	/**
	 * Human description of a problem status.
	 *
	 * @param string   $status Status.
	 * @param int|null $code   HTTP status code.
	 * @return string
	 */
	public static function problem_label( string $status, ?int $code ): string {
		switch ( $status ) {
			case 'http_error':
				return null !== $code ? sprintf( __( 'HTTP %d error', 'peakurl' ), $code ) : __( 'HTTP error', 'peakurl' );
			case 'dns_error':
				return __( 'Domain not found', 'peakurl' );
			case 'tls_error':
				return __( 'SSL certificate problem', 'peakurl' );
			case 'timeout':
				return __( 'Timed out', 'peakurl' );
			case 'redirect_loop':
				return __( 'Redirect loop', 'peakurl' );
			case 'ssrf_blocked':
				return __( 'Blocked (private address)', 'peakurl' );
			default:
				return __( 'Unreachable', 'peakurl' );
		}
	}
}
