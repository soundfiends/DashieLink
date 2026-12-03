<?php
/**
 * DashieLink Insights controller.
 *
 * @package PeakURL\Features\Insights
 * @since DashieLink 1.5.0
 */

declare(strict_types=1);

namespace PeakURL\Features\Insights;

use PeakURL\Core\Controller as BaseController;
use PeakURL\Http\Request;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Controller for GET /insights.
 */
class Controller extends BaseController {

	/**
	 * Constructor.
	 *
	 * @param Service $service Insights service.
	 */
	public function __construct( private Service $service ) {}

	/**
	 * GET /insights
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function index( Request $request ): array {
		return $this->success_response(
			$this->service->get_insights(
				$request,
				$this->query_params(
					$request,
					array_fill_keys(
						array( 'range', 'from', 'to', 'link', 'destination', 'folder', 'tag', 'domain', 'creator', 'continent', 'country', 'city', 'device', 'browser', 'os', 'referrer', 'refType', 'utmSource', 'utmMedium', 'utmCampaign', 'utmTerm', 'utmContent' ),
						''
					)
				)
			),
			__( 'Insights loaded.', 'peakurl' ),
		);
	}
}
