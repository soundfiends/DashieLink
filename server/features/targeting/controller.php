<?php
/**
 * DashieLink link builder helper endpoints.
 *
 * @package PeakURL\Features\Targeting
 * @since DashieLink 1.2.0
 */

declare(strict_types=1);

namespace PeakURL\Features\Targeting;

use PeakURL\Core\Auth\Authorization;
use PeakURL\Core\Controller as BaseController;
use PeakURL\Core\Errors\ApiException;
use PeakURL\Features\Auth\Service as AuthService;
use PeakURL\Http\Request;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Controller — POST /urls/metadata.
 */
class Controller extends BaseController {

	/**
	 * Constructor.
	 *
	 * @param AuthService   $auth_service  Auth service.
	 * @param Authorization $authorization Authorization.
	 */
	public function __construct(
		private AuthService $auth_service,
		private Authorization $authorization
	) {}

	/**
	 * Fetch title, description and image for a destination URL.
	 *
	 * @param Request $request Request with `url`.
	 * @return array<string, mixed>
	 */
	public function metadata( Request $request ): array {
		$user = $this->auth_service->get_current_user( $request );

		if (
			! $this->authorization->has_capability( $user, 'create_links' ) &&
			! $this->authorization->has_capability( $user, 'edit_links' )
		) {
			throw new ApiException( __( 'You do not have permission to create links.', 'peakurl' ), 403 );
		}

		$url = (string) $request->get_body_param( 'url', (string) $request->get_query_param( 'url', '' ) );

		return $this->success_response( Metadata::fetch( $url ), __( 'Preview loaded.', 'peakurl' ) );
	}
}
