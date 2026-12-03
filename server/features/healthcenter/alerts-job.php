<?php
/**
 * DashieLink: background job that emails newly broken links.
 *
 * Runs every 15 minutes, so alerts follow automatic health checks
 * without changing the core sweep.
 *
 * @package PeakURL\Features\HealthCenter
 * @since DashieLink 1.6.0
 */

declare(strict_types=1);

namespace PeakURL\Features\HealthCenter;

use PeakURL\Core\Scheduler\ExecutionContext;
use PeakURL\Core\Scheduler\ExecutionResult;
use PeakURL\Core\Scheduler\JobHandlerInterface;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * AlertsJob.
 */
class AlertsJob implements JobHandlerInterface {

	/** Job identifier. */
	public const ID = 'dashielink_link_health_alerts';

	/**
	 * Constructor.
	 *
	 * @param Alerts $alerts Alerts.
	 */
	public function __construct( private Alerts $alerts ) {}

	/**
	 * Run.
	 *
	 * @param ExecutionContext $context Context.
	 * @return ExecutionResult
	 */
	public function execute( ExecutionContext $context ): ExecutionResult {
		unset( $context );

		try {
			$count = $this->alerts->run();
		} catch ( \Throwable $e ) {
			return ExecutionResult::failure( $e->getMessage() );
		}

		return ExecutionResult::success(
			$count > 0
				? sprintf( 'Emailed an alert about %d newly broken link(s).', $count )
				: 'No new broken links to report.'
		);
	}
}
