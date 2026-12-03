<?php
/**
 * DashieLink Link Health centre controller.
 *
 * @package PeakURL\Features\HealthCenter
 * @since DashieLink 1.6.0
 */

declare(strict_types=1);

namespace PeakURL\Features\HealthCenter;

use PeakURL\Core\Controller as BaseController;
use PeakURL\Http\Request;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Routes under /health (administrators only).
 */
class Controller extends BaseController {

	/**
	 * Constructor.
	 *
	 * @param Service  $service    Service.
	 * @param callable $require_admin Throws unless the request is from an admin.
	 */
	public function __construct(
		private Service $service,
		private $require_admin
	) {}

	/**
	 * Guard.
	 *
	 * @param Request $request Request.
	 * @return void
	 */
	private function guard( Request $request ): void {
		( $this->require_admin )( $request );
	}

	/**
	 * GET /health/overview
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function overview( Request $request ): array {
		$this->guard( $request );

		return $this->success_response( $this->service->overview(), __( 'Link health loaded.', 'peakurl' ) );
	}

	/**
	 * GET /health/summary
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function summary( Request $request ): array {
		$this->guard( $request );

		return $this->success_response( $this->service->summary(), __( 'Link health loaded.', 'peakurl' ) );
	}

	/**
	 * PUT /health/schedule
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function schedule( Request $request ): array {
		$this->guard( $request );

		return $this->success_response(
			$this->service->update_schedule( $request->get_body_params() ),
			__( 'Automatic checks updated.', 'peakurl' )
		);
	}

	/**
	 * PUT /health/alerts
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function alerts( Request $request ): array {
		$this->guard( $request );

		return $this->success_response(
			$this->service->update_alerts( $request->get_body_params() ),
			__( 'Alerts updated.', 'peakurl' )
		);
	}

	/**
	 * POST /health/run
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function start( Request $request ): array {
		$this->guard( $request );
		$body = $request->get_body_params();

		return $this->success_response(
			$this->service->start_run( (string) ( $body['scope'] ?? 'all' ) ),
			__( 'Health check started.', 'peakurl' )
		);
	}

	/**
	 * POST /health/run/next
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function next( Request $request ): array {
		$this->guard( $request );

		return $this->success_response( $this->service->continue_run(), __( 'Checked the next links.', 'peakurl' ) );
	}

	/**
	 * DELETE /health/run
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function cancel( Request $request ): array {
		$this->guard( $request );

		return $this->success_response( $this->service->cancel_run(), __( 'Health check stopped.', 'peakurl' ) );
	}
}
