<?php
/**
 * DashieLink domains service: manage short domains and user domain access.
 *
 * @package PeakURL\Features\Domains
 * @since DashieLink 1.0.0
 */

declare(strict_types=1);

namespace PeakURL\Features\Domains;

use PeakURL\Core\Auth\Authorization;
use PeakURL\Core\Errors\ApiException;
use PeakURL\Features\Auth\Service as AuthService;
use PeakURL\Http\Request;
use PeakURL\Services\Database\PeakURL_DB;
use PeakURL\Utils\Date;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Service — domain CRUD and user assignment.
 */
class Service {

	/**
	 * Constructor.
	 *
	 * @param PeakURL_DB    $db            Database.
	 * @param AuthService   $auth_service  Auth service.
	 * @param Authorization $authorization Authorization.
	 */
	public function __construct(
		private PeakURL_DB $db,
		private AuthService $auth_service,
		private Authorization $authorization
	) {}

	/**
	 * List domains visible to the current user.
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed>
	 */
	public function list_domains( Request $request ): array {
		$user     = $this->auth_service->get_current_user( $request );
		$is_admin = $this->authorization->is_admin( $user );
		$domains  = Registry::domains_for_user( $user );
		$counts   = $is_admin ? $this->link_counts() : array();
		$default  = Registry::default_id();

		$items = array_map(
			static function ( array $domain ) use ( $is_admin, $counts, $default ): array {
				$domain['baseUrl'] = Registry::base_url( (string) $domain['id'] );

				if ( $is_admin ) {
					$domain['linkCount'] = (int) ( $counts[ $domain['id'] ] ?? 0 );
					if ( $domain['id'] === $default ) {
						$domain['linkCount'] += (int) ( $counts[''] ?? 0 );
					}
				} else {
					unset( $domain['rootRedirectUrl'] );
				}

				return $domain;
			},
			$domains
		);

		return array(
			'items'           => $items,
			// DashieLink: the domain new links start on for this user.
			'defaultDomainId' => Registry::default_for_user( $user ),
			'linkDefaultId'   => Registry::link_default_id(),
			'restricted'      => null !== Registry::allowed_ids( $user ),
		);
	}

	/**
	 * Count links per domain.
	 *
	 * @return array<string, int>
	 */
	private function link_counts(): array {
		$rows   = $this->db->get_results(
			"SELECT domain_id, COUNT(*) AS total FROM urls WHERE status != 'trashed' GROUP BY domain_id",
		);
		$counts = array();

		foreach ( is_array( $rows ) ? $rows : array() as $row ) {
			$counts[ (string) $row['domain_id'] ] = (int) $row['total'];
		}

		return $counts;
	}

	/**
	 * Require an administrator.
	 *
	 * @param Request $request Request.
	 * @return array<string, mixed> Current user.
	 */
	private function require_admin( Request $request ): array {
		$user = $this->auth_service->get_current_user( $request );
		$this->authorization->require_admin(
			$user,
			__( 'Only administrators can manage short domains.', 'peakurl' )
		);

		return $user;
	}

	/**
	 * Validate and normalise a root redirect URL ('' allowed).
	 *
	 * @param mixed $value Raw value.
	 * @return string|null
	 */
	private function normalize_root_url( mixed $value ): ?string {
		$url = trim( is_string( $value ) ? $value : '' );

		if ( '' === $url ) {
			return null;
		}

		if ( ! preg_match( '#^https?://#i', $url ) ) {
			$url = 'https://' . $url;
		}

		if ( false === filter_var( $url, FILTER_VALIDATE_URL ) ) {
			throw new ApiException( __( 'Enter a valid root redirect URL, for example https://example.com.', 'peakurl' ), 422 );
		}

		return $url;
	}

	/**
	 * Validate a hostname for a new or renamed domain.
	 *
	 * @param mixed       $value      Raw hostname.
	 * @param string|null $exclude_id Domain being renamed.
	 * @return string
	 */
	private function validate_hostname( mixed $value, ?string $exclude_id = null ): string {
		$host = Registry::normalize_host( is_string( $value ) ? $value : '' );

		if ( ! Registry::is_valid_host( $host ) ) {
			throw new ApiException( __( 'Enter a valid domain name, for example go.example.com.', 'peakurl' ), 422 );
		}

		$existing = Registry::find_by_host( $host );
		if ( null !== $existing && $existing['id'] !== $exclude_id ) {
			throw new ApiException( __( 'That domain has already been added.', 'peakurl' ), 409 );
		}

		return $host;
	}

	/**
	 * Find a domain or throw 404.
	 *
	 * @param string $id Domain ID.
	 * @return array<string, mixed>
	 */
	private function find_or_fail( string $id ): array {
		$domains = Registry::all();

		if ( ! isset( $domains[ $id ] ) ) {
			throw new ApiException( __( 'Domain not found.', 'peakurl' ), 404 );
		}

		return $domains[ $id ];
	}

	/**
	 * Add a domain.
	 *
	 * @param Request              $request Request.
	 * @param array<string, mixed> $payload Body.
	 * @return array<string, mixed>
	 */
	public function create_domain( Request $request, array $payload ): array {
		$this->require_admin( $request );

		$host = $this->validate_hostname( $payload['hostname'] ?? '' );
		$root = $this->normalize_root_url( $payload['rootRedirectUrl'] ?? null );
		$id   = bin2hex( random_bytes( 10 ) );
		$now  = Date::now();

		$this->db->insert(
			'domains',
			array(
				'id'                => $id,
				'hostname'          => $host,
				'is_default'        => 0,
				'root_redirect_url' => $root,
				'created_at'        => $now,
				'updated_at'        => $now,
			),
		);

		Registry::reset();

		return $this->find_or_fail( $id );
	}

	/**
	 * Update a domain's hostname and/or root redirect.
	 *
	 * @param Request              $request Request.
	 * @param string               $id      Domain ID.
	 * @param array<string, mixed> $payload Body.
	 * @return array<string, mixed>
	 */
	public function update_domain( Request $request, string $id, array $payload ): array {
		$this->require_admin( $request );
		$domain  = $this->find_or_fail( $id );
		$updates = array();

		if ( array_key_exists( 'hostname', $payload ) ) {
			$host = $this->validate_hostname( $payload['hostname'], $id );

			if ( $host !== $domain['hostname'] ) {
				if ( ! empty( $domain['isDefault'] ) ) {
					throw new ApiException(
						__( 'The default domain always matches your Site URL. Change the Site URL in General settings instead.', 'peakurl' ),
						422
					);
				}
				$updates['hostname'] = $host;
			}
		}

		if ( array_key_exists( 'rootRedirectUrl', $payload ) ) {
			$updates['root_redirect_url'] = $this->normalize_root_url( $payload['rootRedirectUrl'] );
		}

		// DashieLink: keep a domain off new links (existing links keep working).
		if ( array_key_exists( 'linksEnabled', $payload ) ) {
			$enabled = filter_var( $payload['linksEnabled'], FILTER_VALIDATE_BOOLEAN );

			if ( ! $enabled && ! empty( $domain['linksEnabled'] ) ) {
				if ( Registry::link_default_id() === $id ) {
					throw new ApiException(
						__( 'This is the default domain for new links. Choose another default first.', 'peakurl' ),
						422
					);
				}

				$open = array_filter(
					Registry::all(),
					static fn( array $other ): bool => ! empty( $other['linksEnabled'] ) && $other['id'] !== $id
				);
				if ( empty( $open ) ) {
					throw new ApiException( __( 'At least one domain must stay available for new links.', 'peakurl' ), 422 );
				}
			}

			$updates['links_enabled'] = $enabled ? 1 : 0;
		}

		// DashieLink: the domain new links start on.
		if ( ! empty( $payload['isLinkDefault'] ) && filter_var( $payload['isLinkDefault'], FILTER_VALIDATE_BOOLEAN ) ) {
			$this->db->query(
				'UPDATE domains SET is_link_default = 0, updated_at = :now WHERE id != :id AND is_link_default = 1',
				array(
					'now' => Date::now(),
					'id'  => $id,
				),
			);
			$updates['is_link_default'] = 1;
			$updates['links_enabled']   = 1;
		}

		if ( ! empty( $updates ) ) {
			$updates['updated_at'] = Date::now();
			$this->db->update( 'domains', $updates, array( 'id' => $id ) );
			Registry::reset();

			if ( isset( $updates['hostname'] ) ) {
				// Cached short-link lookups are keyed by domain ID, so they stay valid.
				\do_action( 'dashielink_domain_renamed', $id, $domain['hostname'], $updates['hostname'] );
			}
		}

		return $this->find_or_fail( $id );
	}

	/**
	 * Delete a domain that has no links.
	 *
	 * @param Request $request Request.
	 * @param string  $id      Domain ID.
	 * @return bool
	 */
	public function delete_domain( Request $request, string $id ): bool {
		$this->require_admin( $request );
		$domain = $this->find_or_fail( $id );

		if ( ! empty( $domain['isDefault'] ) ) {
			throw new ApiException( __( 'The default domain cannot be removed.', 'peakurl' ), 422 );
		}

		$links = (int) $this->db->get_var(
			'SELECT COUNT(*) FROM urls WHERE domain_id = :domain_id',
			array( 'domain_id' => $id ),
		);

		if ( $links > 0 ) {
			throw new ApiException(
				sprintf(
					/* translators: %d is a number of links. */
					__( 'This domain still has %d links (including trashed links). Move or permanently delete them first.', 'peakurl' ),
					$links
				),
				409
			);
		}

		$this->db->delete( 'domains', array( 'id' => $id ) );
		Registry::reset();

		return true;
	}

	/**
	 * Get a user's assigned domain IDs (empty = all domains).
	 *
	 * @param Request $request Request.
	 * @param string  $user_id User ID.
	 * @return array<string, mixed>
	 */
	public function get_user_domains( Request $request, string $user_id ): array {
		$this->require_admin( $request );
		$this->assert_user_exists( $user_id );

		$ids = Registry::assigned_ids( $user_id );

		return array(
			'userId'     => $user_id,
			'domainIds'  => $ids,
			'allDomains' => empty( $ids ),
		);
	}

	/**
	 * Replace a user's assigned domains.
	 *
	 * @param Request              $request Request.
	 * @param string               $user_id User ID.
	 * @param array<string, mixed> $payload Body with `domainIds` (empty = all domains).
	 * @return array<string, mixed>
	 */
	public function set_user_domains( Request $request, string $user_id, array $payload ): array {
		$this->require_admin( $request );
		$this->assert_user_exists( $user_id );

		$raw = $payload['domainIds'] ?? array();
		if ( ! is_array( $raw ) ) {
			throw new ApiException( __( 'domainIds must be a list of domain IDs.', 'peakurl' ), 422 );
		}

		$known = Registry::all();
		foreach ( $raw as $domain_id ) {
			if ( ! is_string( $domain_id ) || ! isset( $known[ $domain_id ] ) ) {
				throw new ApiException( __( 'One or more selected domains no longer exist.', 'peakurl' ), 422 );
			}
		}

		$ids = Registry::set_assigned_ids( $user_id, $raw );

		return array(
			'userId'     => $user_id,
			'domainIds'  => $ids,
			'allDomains' => empty( $ids ),
		);
	}

	/**
	 * Throw 404 for unknown users.
	 *
	 * @param string $user_id User ID.
	 * @return void
	 */
	private function assert_user_exists( string $user_id ): void {
		$exists = (int) $this->db->get_var(
			'SELECT COUNT(*) FROM users WHERE id = :id',
			array( 'id' => $user_id ),
		);

		if ( 0 === $exists ) {
			throw new ApiException( __( 'User not found.', 'peakurl' ), 404 );
		}
	}
}
