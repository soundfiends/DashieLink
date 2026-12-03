<?php
/**
 * DashieLink Link Health centre.
 *
 * Settings → Link Health:
 * - an overview of every active link's destination health
 * - links that need attention (broken) or are slow
 * - bulk checks (all links, or links created in a recent window) run in
 *   short batches the dashboard drives, so they work on any host
 * - the automatic check schedule (the scheduler's daily sweep)
 * - alerts: a dashboard banner and optional email when links break
 *
 * @package PeakURL\Features\HealthCenter
 * @since DashieLink 1.6.0
 */

declare(strict_types=1);

namespace PeakURL\Features\HealthCenter;

use PeakURL\Core\Errors\ApiException;
use PeakURL\Core\Scheduler\Scheduler;
use PeakURL\Features\Domains\Registry;
use PeakURL\Features\Links\Jobs\LinkHealthCheckJob;
use PeakURL\Services\Database\PeakURL_DB;
use PeakURL\Utils\Date;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Link Health centre service.
 */
class Service {

	/** Scheduler job that sweeps every active link. */
	public const SWEEP_JOB = 'peakurl_link_health_check';

	/** Statuses that mean the destination is broken. */
	public const PROBLEM_STATUSES = array( 'http_error', 'dns_error', 'tls_error', 'timeout', 'unreachable', 'redirect_loop', 'ssrf_blocked' );

	/** Option holding the current bulk run. */
	public const OPTION_RUN = 'dashielink_health_run';

	/** Alert options. */
	public const OPTION_ALERT_BANNER     = 'dashielink_health_alert_banner';
	public const OPTION_ALERT_EMAIL      = 'dashielink_health_alert_email';
	public const OPTION_ALERT_RECIPIENTS = 'dashielink_health_alert_recipients';
	public const OPTION_ALERTED          = 'dashielink_health_alerted';

	/** Links checked per batch request, and its time budget. */
	public const BATCH_SIZE    = 15;
	public const BATCH_SECONDS = 20;

	/** Bulk scopes: key => seconds back from now (0 = all). */
	public const SCOPES = array(
		'all'          => 0,
		'created_24h'  => 86400,
		'created_7d'   => 604800,
		'created_30d'  => 2592000,
		'created_90d'  => 7776000,
		'problems'     => -1,
		'stale_7d'     => -604800,
	);

	/** Automatic schedule choices (seconds). */
	public const INTERVALS = array( 3600, 21600, 43200, 86400, 604800 );

	/**
	 * Constructor.
	 *
	 * @param PeakURL_DB             $db        Database.
	 * @param mixed                  $settings  Settings API (get_option/update_option).
	 * @param LinkHealthCheckJob     $checker   Health job (single-link checks).
	 * @param Scheduler|null         $scheduler Scheduler.
	 * @param Alerts                 $alerts    Alert sender.
	 */
	public function __construct(
		private PeakURL_DB $db,
		private $settings,
		private LinkHealthCheckJob $checker,
		private ?Scheduler $scheduler,
		private Alerts $alerts
	) {}

	/**
	 * Read an option with a default.
	 *
	 * @param string $key      Key.
	 * @param string $fallback Default.
	 * @return string
	 */
	private function option( string $key, string $fallback = '' ): string {
		$value = $this->settings->get_option( $key );

		return null === $value ? $fallback : (string) $value;
	}

	/**
	 * Write an option.
	 *
	 * @param string $key   Key.
	 * @param string $value Value.
	 * @return void
	 */
	private function save( string $key, string $value ): void {
		$this->settings->update_option( $key, $value, Date::now(), false );
	}

	/**
	 * Placeholders for the problem statuses.
	 *
	 * @param array<string, mixed> $params Params (appended).
	 * @return string
	 */
	private function problem_in( array &$params ): string {
		$holders = array();
		foreach ( self::PROBLEM_STATUSES as $index => $status ) {
			$holders[]                 = ':ps' . $index;
			$params[ 'ps' . $index ] = $status;
		}

		return implode( ', ', $holders );
	}

	/**
	 * Counts of active links by health.
	 *
	 * @return array<string, int>
	 */
	public function counts(): array {
		$params = array();
		$in     = $this->problem_in( $params );
		$row    = $this->db->get_row(
			"SELECT COUNT(*) AS total,
				SUM(CASE WHEN lh.link_id IS NULL THEN 1 ELSE 0 END) AS unchecked,
				SUM(CASE WHEN lh.status = 'healthy' THEN 1 ELSE 0 END) AS healthy,
				SUM(CASE WHEN lh.status = 'slow' THEN 1 ELSE 0 END) AS slow,
				SUM(CASE WHEN lh.status IN ({$in}) THEN 1 ELSE 0 END) AS problems
			FROM urls u LEFT JOIN link_health lh ON lh.link_id = u.id
			WHERE u.status = 'active'",
			$params
		);

		return array(
			'total'     => (int) ( $row['total'] ?? 0 ),
			'healthy'   => (int) ( $row['healthy'] ?? 0 ),
			'slow'      => (int) ( $row['slow'] ?? 0 ),
			'problems'  => (int) ( $row['problems'] ?? 0 ),
			'unchecked' => (int) ( $row['unchecked'] ?? 0 ),
		);
	}

	/**
	 * Links that need attention (broken first, then slow).
	 *
	 * @param bool $include_slow Include slow links.
	 * @return array<int, array<string, mixed>>
	 */
	public function attention( bool $include_slow = true ): array {
		$params = array();
		$in     = $this->problem_in( $params );
		$slow   = $include_slow ? " OR lh.status = 'slow'" : '';
		$rows   = $this->db->get_results(
			"SELECT u.id, u.alias, u.short_code, u.domain_id, u.destination_url, u.title, u.user_id,
				lh.status, lh.checked_at, lh.response_code, lh.response_time_ms, lh.error_message
			FROM urls u INNER JOIN link_health lh ON lh.link_id = u.id
			WHERE u.status = 'active' AND (lh.status IN ({$in}){$slow})
			ORDER BY CASE WHEN lh.status = 'slow' THEN 1 ELSE 0 END ASC, lh.checked_at DESC
			LIMIT 500",
			$params
		);

		$items = array();
		foreach ( is_array( $rows ) ? $rows : array() as $row ) {
			$key       = '' !== trim( (string) $row['alias'] ) ? (string) $row['alias'] : (string) $row['short_code'];
			$domain_id = Registry::resolve_id( (string) ( $row['domain_id'] ?? '' ) );
			$domain    = Registry::get( $domain_id );
			$person    = \PeakURL\Features\Users\Directory::person( (string) ( $row['user_id'] ?? '' ) );
			$items[]   = array(
				'id'             => (string) $row['id'],
				'shortLabel'     => ( null !== $domain ? (string) $domain['hostname'] : '' ) . '/' . $key,
				'shortUrl'       => Registry::short_url( $domain_id, $key ),
				'destinationUrl' => (string) $row['destination_url'],
				'title'          => (string) ( $row['title'] ?? '' ),
				'status'         => (string) $row['status'],
				'responseCode'   => null !== $row['response_code'] ? (int) $row['response_code'] : null,
				'responseTimeMs' => null !== $row['response_time_ms'] ? (int) $row['response_time_ms'] : null,
				'errorMessage'   => null !== $row['error_message'] ? (string) $row['error_message'] : null,
				'checkedAt'      => Date::to_iso( (string) $row['checked_at'] ),
				'createdBy'      => null !== $person ? $person['name'] : null,
			);
		}

		return $items;
	}

	/**
	 * Automatic check schedule.
	 *
	 * @return array<string, mixed>
	 */
	public function schedule(): array {
		if ( null === $this->scheduler ) {
			return array( 'available' => false );
		}

		try {
			$job = $this->scheduler->get_single_job_status( self::SWEEP_JOB );
		} catch ( \Throwable $e ) {
			return array( 'available' => false );
		}

		return array(
			'available'       => true,
			'enabled'         => (bool) ( $job['is_enabled'] ?? true ),
			'intervalSeconds' => (int) ( $job['interval_seconds'] ?? 86400 ),
			'preferredTime'   => $job['preferred_run_time'] ?? null,
			'nextRunAt'       => $job['next_run_at'] ?? null,
			'lastRunAt'       => $job['last_finished_at'] ?? ( $job['last_run_at'] ?? null ),
			'lastSummary'     => $job['recent_runs'][0]['output_summary'] ?? null,
			'timezone'        => $this->scheduler->get_site_timezone(),
		);
	}

	/**
	 * Alert settings.
	 *
	 * @return array<string, mixed>
	 */
	public function alert_settings(): array {
		return array(
			'banner'     => '0' !== $this->option( self::OPTION_ALERT_BANNER, '1' ),
			'email'      => '1' === $this->option( self::OPTION_ALERT_EMAIL, '0' ),
			'recipients' => $this->option( self::OPTION_ALERT_RECIPIENTS, '' ),
			'adminEmails' => $this->alerts->admin_emails(),
		);
	}

	/**
	 * Everything the Link Health settings tab shows.
	 *
	 * @return array<string, mixed>
	 */
	public function overview(): array {
		return array(
			'counts'    => $this->counts(),
			'attention' => $this->attention(),
			'schedule'  => $this->schedule(),
			'alerts'    => $this->alert_settings(),
			'run'       => $this->run_state(),
		);
	}

	/**
	 * Small summary for the Links page banner.
	 *
	 * @return array<string, mixed>
	 */
	public function summary(): array {
		$counts = $this->counts();

		return array(
			'problems' => $counts['problems'],
			'slow'     => $counts['slow'],
			'banner'   => '0' !== $this->option( self::OPTION_ALERT_BANNER, '1' ),
		);
	}

	/**
	 * Update the automatic schedule.
	 *
	 * @param array<string, mixed> $payload enabled/intervalSeconds/preferredTime.
	 * @return array<string, mixed>
	 */
	public function update_schedule( array $payload ): array {
		if ( null === $this->scheduler ) {
			throw new ApiException( __( 'Background jobs are not available on this install.', 'peakurl' ), 503 );
		}

		$params = array();
		if ( array_key_exists( 'enabled', $payload ) ) {
			$params['is_enabled'] = (bool) $payload['enabled'];
		}

		if ( array_key_exists( 'intervalSeconds', $payload ) ) {
			$interval = (int) $payload['intervalSeconds'];
			if ( ! in_array( $interval, self::INTERVALS, true ) ) {
				throw new ApiException( __( 'Choose how often to check links.', 'peakurl' ), 422 );
			}
			$params['interval_seconds'] = $interval;
		}

		if ( array_key_exists( 'preferredTime', $payload ) ) {
			$time = trim( (string) ( $payload['preferredTime'] ?? '' ) );
			if ( '' !== $time && ! preg_match( '/^([01][0-9]|2[0-3]):[0-5][0-9]$/', $time ) ) {
				throw new ApiException( __( 'Choose a time like 06:00.', 'peakurl' ), 422 );
			}
			$params['preferred_run_time'] = '' === $time ? null : $time;
		}

		try {
			$this->scheduler->update_job( self::SWEEP_JOB, $params );
		} catch ( \InvalidArgumentException $e ) {
			throw new ApiException( $e->getMessage(), 422 );
		}

		return $this->schedule();
	}

	/**
	 * Update alert settings.
	 *
	 * @param array<string, mixed> $payload banner/email/recipients.
	 * @return array<string, mixed>
	 */
	public function update_alerts( array $payload ): array {
		if ( array_key_exists( 'banner', $payload ) ) {
			$this->save( self::OPTION_ALERT_BANNER, $payload['banner'] ? '1' : '0' );
		}

		if ( array_key_exists( 'recipients', $payload ) ) {
			$list = Alerts::parse_recipients( (string) ( $payload['recipients'] ?? '' ) );
			if ( null === $list ) {
				throw new ApiException( __( 'One of those email addresses doesn’t look right.', 'peakurl' ), 422 );
			}
			$this->save( self::OPTION_ALERT_RECIPIENTS, implode( ', ', $list ) );
		}

		if ( array_key_exists( 'email', $payload ) ) {
			$enabled = (bool) $payload['email'];
			$this->save( self::OPTION_ALERT_EMAIL, $enabled ? '1' : '0' );
			if ( $enabled ) {
				// Don't email about links that were already broken before alerts were on.
				$this->alerts->mark_current_as_alerted();
			}
		}

		return $this->alert_settings();
	}

	/**
	 * Current bulk run state (null when none).
	 *
	 * @return array<string, mixed>|null
	 */
	public function run_state(): ?array {
		$raw = $this->option( self::OPTION_RUN, '' );
		if ( '' === $raw ) {
			return null;
		}

		$run = json_decode( $raw, true );

		return is_array( $run ) ? $run : null;
	}

	/**
	 * SQL for the links a run covers.
	 *
	 * @param array<string, mixed> $run    Run.
	 * @param array<string, mixed> $params Params (appended).
	 * @return string WHERE clause (alias u, lh).
	 */
	private function run_where( array $run, array &$params ): string {
		$where = "u.status = 'active'";
		$scope = (string) $run['scope'];
		$secs  = self::SCOPES[ $scope ] ?? 0;

		if ( $secs > 0 ) {
			$where              .= ' AND u.created_at >= :since';
			$params['since'] = gmdate( 'Y-m-d H:i:s', strtotime( (string) $run['startedAt'] ) - $secs );
		} elseif ( 'problems' === $scope ) {
			$where .= ' AND lh.status IN (' . $this->problem_in( $params ) . ", 'slow')";
		} elseif ( $secs < -1 ) {
			$where            .= ' AND (lh.checked_at IS NULL OR lh.checked_at < :stale)';
			$params['stale'] = gmdate( 'Y-m-d H:i:s', strtotime( (string) $run['startedAt'] ) + $secs );
		}

		return $where;
	}

	/**
	 * Start a bulk check.
	 *
	 * @param string $scope Scope key.
	 * @return array<string, mixed>
	 */
	public function start_run( string $scope ): array {
		if ( ! array_key_exists( $scope, self::SCOPES ) ) {
			throw new ApiException( __( 'Choose which links to check.', 'peakurl' ), 422 );
		}

		$run = array(
			'id'        => bin2hex( random_bytes( 8 ) ),
			'scope'     => $scope,
			'startedAt' => gmdate( 'Y-m-d H:i:s' ),
			'cursor'    => '',
			'total'     => 0,
			'checked'   => 0,
			'counts'    => array(),
			'status'    => 'running',
		);

		$params       = array();
		$where        = $this->run_where( $run, $params );
		$run['total'] = (int) $this->db->get_var(
			'SELECT COUNT(*) FROM urls u LEFT JOIN link_health lh ON lh.link_id = u.id WHERE ' . $where,
			$params
		);

		if ( 0 === $run['total'] ) {
			$run['status']     = 'done';
			$run['finishedAt'] = $run['startedAt'];
		}

		$this->save( self::OPTION_RUN, self::encode( $run ) );

		return $run;
	}

	/**
	 * Check the next batch of the current run.
	 *
	 * @return array<string, mixed>
	 */
	public function continue_run(): array {
		$run = $this->run_state();
		if ( null === $run ) {
			throw new ApiException( __( 'There is no health check in progress.', 'peakurl' ), 404 );
		}

		if ( 'running' !== $run['status'] ) {
			return $run;
		}

		$started = microtime( true );
		$params  = array( 'cursor' => (string) $run['cursor'] );
		$where   = $this->run_where( $run, $params );
		$rows    = $this->db->get_results(
			'SELECT u.id FROM urls u LEFT JOIN link_health lh ON lh.link_id = u.id
			WHERE ' . $where . ' AND u.id > :cursor ORDER BY u.id ASC LIMIT ' . self::BATCH_SIZE,
			$params
		);

		$ids = array_map( static fn( array $row ): string => (string) $row['id'], is_array( $rows ) ? $rows : array() );

		foreach ( $ids as $id ) {
			if ( microtime( true ) - $started > self::BATCH_SECONDS ) {
				break;
			}

			try {
				$this->checker->execute_targeted( $id );
			} catch ( \Throwable $e ) {
				// Keep going; the link keeps its previous result.
				unset( $e );
			}

			$run['cursor'] = $id;
			++$run['checked'];
		}

		if ( count( $ids ) < self::BATCH_SIZE && end( $ids ) === $run['cursor'] ) {
			$run['status'] = 'done';
		} elseif ( empty( $ids ) ) {
			$run['status'] = 'done';
		}

		if ( 'done' === $run['status'] ) {
			$run['finishedAt'] = gmdate( 'Y-m-d H:i:s' );
			$run['checked']    = min( (int) $run['checked'], (int) $run['total'] );
			$run['counts']     = $this->counts();

			// Email anyone who should hear about newly broken links.
			try {
				$this->alerts->run();
			} catch ( \Throwable $e ) {
				unset( $e );
			}
		}

		$this->save( self::OPTION_RUN, self::encode( $run ) );

		return $run;
	}

	/**
	 * JSON-encode without throwing.
	 *
	 * @param mixed $value Value.
	 * @return string
	 */
	private static function encode( $value ): string {
		$encoded = json_encode( $value, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE );

		return false === $encoded ? '' : $encoded;
	}

	/**
	 * Stop the current run.
	 *
	 * @return array<string, mixed>|null
	 */
	public function cancel_run(): ?array {
		$run = $this->run_state();
		if ( null !== $run && 'running' === $run['status'] ) {
			$run['status']     = 'cancelled';
			$run['finishedAt'] = gmdate( 'Y-m-d H:i:s' );
			$this->save( self::OPTION_RUN, self::encode( $run ) );
		}

		return $run;
	}
}

