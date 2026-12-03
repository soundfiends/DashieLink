<?php
/**
 * DashieLink tags service.
 *
 * @package PeakURL\Features\Tags
 * @since DashieLink 1.1.0
 */

declare(strict_types=1);

namespace PeakURL\Features\Tags;

use PeakURL\Core\Auth\Authorization;
use PeakURL\Core\Errors\ApiException;
use PeakURL\Features\Auth\Service as AuthService;
use PeakURL\Http\Request;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Service — tag catalogue and settings endpoints.
 */
class Service {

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
	 * Require a user who can manage tags.
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	private function require_manager( Request $request ): array {
		$user = $this->auth_service->get_current_user( $request );

		if ( ! Store::can_manage( $user ) ) {
			throw new ApiException( __( 'You do not have permission to manage tags.', 'peakurl' ), 403 );
		}

		return $user;
	}

	/**
	 * List tags plus the settings the link forms need.
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function list_tags( Request $request ): array {
		$user       = $this->auth_service->get_current_user( $request );
		$can_manage = Store::can_manage( $user );
		$counts     = $can_manage ? Store::link_counts() : array();

		$items = array_map(
			static function ( array $tag ) use ( $can_manage, $counts ): array {
				if ( $can_manage ) {
					$tag['linkCount'] = (int) ( $counts[ $tag['id'] ] ?? 0 );
				}
				return $tag;
			},
			array_values( Store::all() )
		);

		// DashieLink: brand folders with link counts for this user's domains.
		$conditions = array();
		$params     = array();
		\PeakURL\Features\Domains\Registry::scope( $user, $conditions, $params, 'u' );
		$folder_counts = Brands::link_counts( $conditions, $params );
		$brands        = array_map(
			static function ( array $brand ) use ( $folder_counts ): array {
				$brand['linkCount'] = (int) ( $folder_counts[ $brand['id'] ] ?? 0 );
				return $brand;
			},
			array_values( Brands::all() )
		);

		return array(
			'items'        => $items,
			'brands'       => $brands,
			'unfiledCount' => (int) ( $folder_counts['none'] ?? 0 ),
			'requireTags'  => Store::tags_required(),
			'canManage'    => $can_manage,
			'canConfigure' => $this->authorization->is_admin( $user ),
			'colors'       => Store::COLORS,
			'maxPerLink'   => Store::MAX_PER_LINK,
		);
	}

	/**
	 * Create a tag.
	 *
	 * @param Request              $request Request.
	 * @param array<string, mixed> $payload Body.
	 * @return array<string, mixed>
	 */
	public function create_tag( Request $request, array $payload ): array {
		$user = $this->require_manager( $request );

		return Store::create(
			Store::normalize_name( $payload['name'] ?? '' ),
			Store::normalize_color( $payload['color'] ?? '' ),
			(string) ( $user['id'] ?? '' ),
			Store::normalize_brand( $payload['brandId'] ?? null )
		);
	}

	/**
	 * Update a tag.
	 *
	 * @param Request              $request Request.
	 * @param string               $id      Tag ID.
	 * @param array<string, mixed> $payload Body.
	 * @return array<string, mixed>
	 */
	public function update_tag( Request $request, string $id, array $payload ): array {
		$this->require_manager( $request );

		return Store::update( $id, array_intersect_key( $payload, array_flip( array( 'name', 'color', 'brandId' ) ) ) );
	}

	/**
	 * Create a brand.
	 *
	 * @param Request              $request Request.
	 * @param array<string, mixed> $payload Body.
	 * @return array<string, mixed>
	 */
	public function create_brand( Request $request, array $payload ): array {
		$this->require_manager( $request );

		return Brands::create(
			Brands::normalize_name( $payload['name'] ?? '' ),
			Brands::normalize_color( $payload['color'] ?? '' )
		);
	}

	/**
	 * Update a brand.
	 *
	 * @param Request              $request Request.
	 * @param string               $id      Brand ID.
	 * @param array<string, mixed> $payload Body.
	 * @return array<string, mixed>
	 */
	public function update_brand( Request $request, string $id, array $payload ): array {
		$this->require_manager( $request );

		return Brands::update( $id, array_intersect_key( $payload, array_flip( array( 'name', 'color' ) ) ) );
	}

	/**
	 * Delete a brand.
	 *
	 * @param Request $request Request.
	 * @param string  $id      Brand ID.
	 * @return bool
	 */
	public function delete_brand( Request $request, string $id ): bool {
		$this->require_manager( $request );
		Brands::delete( $id );

		return true;
	}

	/**
	 * Delete a tag.
	 *
	 * @param Request $request Request.
	 * @param string  $id      Tag ID.
	 * @return bool
	 */
	public function delete_tag( Request $request, string $id ): bool {
		$this->require_manager( $request );
		Store::delete( $id );

		return true;
	}

	/**
	 * Update tag settings (administrators only).
	 *
	 * @param Request              $request Request.
	 * @param array<string, mixed> $payload Body with `requireTags`.
	 * @return array<string, mixed>
	 */
	public function update_settings( Request $request, array $payload ): array {
		$user = $this->auth_service->get_current_user( $request );
		$this->authorization->require_admin(
			$user,
			__( 'Only administrators can change tag settings.', 'peakurl' )
		);

		if ( array_key_exists( 'requireTags', $payload ) ) {
			$value = $payload['requireTags'];
			$on    = true === $value || 1 === $value || in_array( (string) $value, array( '1', 'true', 'yes', 'on' ), true );

			if ( $on && empty( Store::all() ) ) {
				throw new ApiException( __( 'Add at least one tag before making tags required.', 'peakurl' ), 422 );
			}

			Store::set_tags_required( $on );
		}

		return array( 'requireTags' => Store::tags_required() );
	}
}
