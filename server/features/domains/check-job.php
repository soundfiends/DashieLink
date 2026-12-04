<?php
/**
 * DashieLink: re-checks every short domain's DNS, cPanel setup and certificate.
 *
 * @package PeakURL\Features\Domains
 */

declare(strict_types=1);

namespace PeakURL\Features\Domains;

use PeakURL\Core\Scheduler\JobHandlerInterface;
use PeakURL\Core\Scheduler\ExecutionContext;
use PeakURL\Core\Scheduler\ExecutionResult;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * CheckJob.
 */
class CheckJob implements JobHandlerInterface {

	/** Job identifier. */
	public const ID = 'dashielink_domain_checks';

	/**
	 * Constructor.
	 *
	 * @param Checker $checker Checker.
	 */
	public function __construct( private Checker $checker ) {}

	/**
	 * Run.
	 *
	 * @param ExecutionContext $context Context.
	 * @return ExecutionResult
	 */
	public function execute( ExecutionContext $context ): ExecutionResult {
		unset( $context );

		try {
			$count = $this->checker->check_all();
		} catch ( \Throwable $e ) {
			return ExecutionResult::failure( $e->getMessage() );
		}

		return ExecutionResult::success( sprintf( 'Checked %d short domain(s).', $count ) );
	}
}
