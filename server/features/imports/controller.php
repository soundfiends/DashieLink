<?php
/**
 * DashieLink: import endpoints.
 *
 * @package PeakURL\Features\Imports
 */

declare(strict_types=1);

namespace PeakURL\Features\Imports;

use PeakURL\Core\Controller as BaseController;
use PeakURL\Http\Request;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Controller.
 */
class Controller extends BaseController {

	/**
	 * Constructor.
	 *
	 * @param DubEvents $dub_events  Dub events importer.
	 * @param callable  $require_admin Throws unless the request is from an admin.
	 */
	public function __construct(
		private DubEvents $dub_events,
		private $require_admin
	) {}

	/**
	 * POST /imports/dub-events.
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function dub_events( Request $request ): array {
		( $this->require_admin )( $request );

		return $this->success_response(
			$this->dub_events->import( $request->get_body_params() ),
			__( 'Events imported.', 'peakurl' ),
		);
	}
}
