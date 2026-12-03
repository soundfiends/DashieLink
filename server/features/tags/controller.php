<?php
/**
 * DashieLink tags REST controller.
 *
 * @package PeakURL\Features\Tags
 * @since DashieLink 1.1.0
 */

declare(strict_types=1);

namespace PeakURL\Features\Tags;

use PeakURL\Core\Controller as BaseController;
use PeakURL\Http\Request;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Controller — /tags endpoints.
 */
class Controller extends BaseController {

	/**
	 * Constructor.
	 *
	 * @param Service $service Tags service.
	 */
	public function __construct( private Service $service ) {}

	/**
	 * GET /tags
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function index( Request $request ): array {
		return $this->success_response( $this->service->list_tags( $request ), __( 'Tags loaded.', 'peakurl' ) );
	}

	/**
	 * POST /tags
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function create( Request $request ): array {
		return $this->success_response(
			$this->service->create_tag( $request, $request->get_body_params() ),
			__( 'Tag created.', 'peakurl' ),
			201,
		);
	}

	/**
	 * PUT /tags/{id}
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function update( Request $request ): array {
		return $this->success_response(
			$this->service->update_tag( $request, $this->route_param( $request, 'id' ), $request->get_body_params() ),
			__( 'Tag updated.', 'peakurl' ),
		);
	}

	/**
	 * DELETE /tags/{id}
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function delete( Request $request ): array {
		return $this->success_response(
			array( 'deleted' => $this->service->delete_tag( $request, $this->route_param( $request, 'id' ) ) ),
			__( 'Tag deleted.', 'peakurl' ),
		);
	}

	/**
	 * POST /brands
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function create_brand( Request $request ): array {
		return $this->success_response(
			$this->service->create_brand( $request, $request->get_body_params() ),
			__( 'Brand created.', 'peakurl' ),
			201,
		);
	}

	/**
	 * PUT /brands/{id}
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function update_brand( Request $request ): array {
		return $this->success_response(
			$this->service->update_brand( $request, $this->route_param( $request, 'id' ), $request->get_body_params() ),
			__( 'Brand updated.', 'peakurl' ),
		);
	}

	/**
	 * DELETE /brands/{id}
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function delete_brand( Request $request ): array {
		return $this->success_response(
			array( 'deleted' => $this->service->delete_brand( $request, $this->route_param( $request, 'id' ) ) ),
			__( 'Brand deleted.', 'peakurl' ),
		);
	}

	/**
	 * PUT /tags/settings
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function settings( Request $request ): array {
		return $this->success_response(
			$this->service->update_settings( $request, $request->get_body_params() ),
			__( 'Tag settings saved.', 'peakurl' ),
		);
	}
}
