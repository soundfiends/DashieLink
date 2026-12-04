<?php
/**
 * DashieLink domains REST controller.
 *
 * @package PeakURL\Features\Domains
 * @since DashieLink 1.0.0
 */

declare(strict_types=1);

namespace PeakURL\Features\Domains;

use PeakURL\Core\Controller as BaseController;
use PeakURL\Http\Request;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Controller — /domains and /users/{id}/domains endpoints.
 */
class Controller extends BaseController {

	/**
	 * Constructor.
	 *
	 * @param Service $service Domains service.
	 */
	public function __construct( private Service $service ) {}

	/**
	 * GET /domains
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function index( Request $request ): array {
		return $this->success_response(
			$this->service->list_domains( $request ),
			__( 'Domains loaded.', 'peakurl' ),
		);
	}

	/**
	 * POST /domains
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function create( Request $request ): array {
		return $this->success_response(
			$this->service->create_domain( $request, $request->get_body_params() ),
			__( 'Domain added.', 'peakurl' ),
			201,
		);
	}

	/**
	 * PUT /domains/{id}
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function update( Request $request ): array {
		return $this->success_response(
			$this->service->update_domain(
				$request,
				$this->route_param( $request, 'id' ),
				$request->get_body_params(),
			),
			__( 'Domain updated.', 'peakurl' ),
		);
	}

	/**
	 * DELETE /domains/{id}
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function delete( Request $request ): array {
		return $this->success_response(
			array( 'deleted' => $this->service->delete_domain( $request, $this->route_param( $request, 'id' ) ) ),
			__( 'Domain removed.', 'peakurl' ),
		);
	}

	/**
	 * GET /users/{id}/domains
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	/** DashieLink: cPanel connection. */
	public function cpanel( Request $request ): array {
		return $this->success_response( $this->service->cpanel_settings( $request ), __( 'cPanel connection loaded.', 'peakurl' ) );
	}

	public function save_cpanel( Request $request ): array {
		return $this->success_response(
			$this->service->save_cpanel( $request, $request->get_body_params() ),
			__( 'cPanel connected.', 'peakurl' ),
		);
	}

	public function test_cpanel( Request $request ): array {
		return $this->success_response( $this->service->test_cpanel( $request ), __( 'cPanel connection works.', 'peakurl' ) );
	}

	public function disconnect_cpanel( Request $request ): array {
		return $this->success_response(
			array( 'disconnected' => $this->service->disconnect_cpanel( $request ) ),
			__( 'cPanel disconnected.', 'peakurl' ),
		);
	}

	/** DashieLink: re-check a domain. */
	public function check( Request $request ): array {
		return $this->success_response(
			$this->service->check_domain( $request, $this->route_param( $request, 'id' ) ),
			__( 'Domain checked.', 'peakurl' ),
		);
	}

	/** DashieLink: set a domain up in cPanel. */
	public function setup( Request $request ): array {
		return $this->success_response(
			$this->service->setup_domain( $request, $this->route_param( $request, 'id' ) ),
			__( 'Domain set up in cPanel.', 'peakurl' ),
		);
	}

	public function user_domains( Request $request ): array {
		return $this->success_response(
			$this->service->get_user_domains( $request, $this->route_param( $request, 'id' ) ),
			__( 'User domains loaded.', 'peakurl' ),
		);
	}

	/**
	 * PUT /users/{id}/domains
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function update_user_domains( Request $request ): array {
		return $this->success_response(
			$this->service->set_user_domains(
				$request,
				$this->route_param( $request, 'id' ),
				$request->get_body_params(),
			),
			__( 'User domains updated.', 'peakurl' ),
		);
	}
}
