<?php
/**
 * Canonical link creation domain service.
 *
 * Implements core creation invariants, short code generation,
 * title/alias normalization, UTM persistence, and cache invalidation.
 *
 * @package PeakURL\Features\Links
 * @since 1.7.0
 */

declare(strict_types=1);

namespace PeakURL\Features\Links;

use PeakURL\Core\Errors\ApiException;
use PeakURL\Services\SocialPreview;
use PeakURL\Utils\Date;
use PeakURL\Utils\Str;
use PeakURL\Features\Domains\Registry;
use PeakURL\Features\Tags\Store as TagsStore;
use PeakURL\Features\Targeting\Geo as GeoTargeting;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Creator — Handles the shared canonical link creation lifecycle.
 *
 * @since 1.7.0
 */
class Creator {

	/**
	 * Link repository handler.
	 *
	 * @var Repository
	 * @since 1.7.0
	 */
	private Repository $repository;

	/**
	 * Link validation helper.
	 *
	 * @var Validator
	 * @since 1.7.0
	 */
	private Validator $validator;

	/**
	 * Social preview metadata helper.
	 *
	 * @var SocialPreview
	 * @since 1.7.0
	 */
	private SocialPreview $social_preview;

	/**
	 * Create a new Link Creator instance.
	 *
	 * @param Repository    $repository     Repository handler.
	 * @param Validator     $validator      Validator handler.
	 * @param SocialPreview $social_preview Social preview helper.
	 * @since 1.7.0
	 */
	public function __construct(
		Repository $repository,
		Validator $validator,
		SocialPreview $social_preview
	) {
		$this->repository     = $repository;
		$this->validator      = $validator;
		$this->social_preview = $social_preview;
	}

	/**
	 * Generate a unique 6-character random hex short code.
	 *
	 * @return string Unique short code.
	 * @since 1.7.0
	 */
	public function generate_short_code( ?string $domain_id = null ): string {
		do {
			$code = substr( bin2hex( random_bytes( 4 ) ), 0, 6 );
		} while ( $this->repository->short_code_exists( $code, $domain_id ) );

		return $code;
	}

	/**
	 * Format an alias or custom title for link display.
	 *
	 * @param string $title             Raw title from payload.
	 * @param string $alias             Final alias or short code.
	 * @param bool   $uses_custom_alias Whether a custom alias was specified.
	 * @return string Raw trimmed title or default formatted alias title.
	 * @since 1.7.0
	 */
	public function get_url_title( string $title, string $alias, bool $uses_custom_alias ): string {
		$normalized_title = trim( $title );

		if ( '' !== $normalized_title ) {
			return $normalized_title;
		}

		if ( $uses_custom_alias ) {
			return $this->format_alias_title( $alias );
		}

		return '';
	}

	/**
	 * Format an alias as a default title.
	 *
	 * @param string $alias Final stored alias or short code.
	 * @return string Formatted title string.
	 * @since 1.7.0
	 */
	private function format_alias_title( string $alias ): string {
		if ( '' === $alias ) {
			return '';
		}

		if (
			function_exists( 'mb_substr' ) &&
			function_exists( 'mb_strtoupper' )
		) {
			return mb_strtoupper(
				mb_substr( $alias, 0, 1, 'UTF-8' ),
				'UTF-8'
			) . mb_substr( $alias, 1, null, 'UTF-8' );
		}

		return ucfirst( $alias );
	}

	/**
	 * Create and persist a canonical link record in the database.
	 *
	 * @param array<string, mixed>      $payload  Canonical link payload.
	 * @param int|string                $owner_id Owner user identifier.
	 * @param array<string, mixed>|null $user     Authorized actor context or null for internal creation.
	 * @return array<string, mixed> Persisted database row.
	 *
	 * @throws ApiException On validation failure.
	 * @since 1.7.0
	 */
	public function create( array $payload, int|string $owner_id, ?array $user = null ): array {
		$owner_id = (string) $owner_id;

		$raw_destination   = (string) ( $payload['destinationUrl'] ?? '' );
		$raw_alias         = (string) ( $payload['alias'] ?? '' );
		$raw_title         = (string) ( $payload['title'] ?? '' );
		$alias             = $this->validator->sanitize_code( $raw_alias );
		$uses_custom_alias = '' !== $alias;

		// DashieLink: resolve the short domain this link lives on.
		$domain_input = $payload['domain'] ?? $payload['domainId'] ?? null;
		if ( null !== $user ) {
			$domain_id = Registry::resolve_for_write( $user, $domain_input );
		} else {
			$found     = is_string( $domain_input ) ? Registry::find( $domain_input ) : null;
			$domain_id = null !== $found ? (string) $found['id'] : Registry::default_id();
		}

		// DashieLink: resolve tags up front so a missing required tag fails fast.
		$tag_ids = TagsStore::resolve_for_write( $payload, $user, true ) ?? array();

		// DashieLink: brand folder — explicit, else from the first branded tag.
		$brand_id = \PeakURL\Features\Tags\Brands::payload_has_folder( $payload )
			? \PeakURL\Features\Tags\Brands::resolve_folder( $payload )
			: \PeakURL\Features\Tags\Brands::from_tags( $tag_ids );

		// DashieLink: region targeting rules.
		$geo_rules = GeoTargeting::normalize_rules( $payload['geoRules'] ?? null );

		if ( '' === $alias ) {
			$alias = $this->generate_short_code( $domain_id );
		}

		if ( null !== $user ) {
			$user_context = array(
				'id'       => (string) ( $user['id'] ?? '' ),
				'username' => (string) ( $user['username'] ?? '' ),
				'role'     => (string) ( $user['role'] ?? '' ),
			);

			$link_context = array(
				'destinationUrl' => $raw_destination,
				'title'          => $raw_title,
				'alias'          => $raw_alias,
				'status'         => (string) ( $payload['status'] ?? 'active' ),
				'expiresAt'      => isset( $payload['expiresAt'] ) ? (string) $payload['expiresAt'] : null,
			);

			$filtered_dest   = \apply_filters( 'link_destination_url', $raw_destination, $link_context, $user_context );
			$candidate_dest  = is_string( $filtered_dest ) ? $filtered_dest : $raw_destination;
			$destination_url = $this->validator->validate_destination( $candidate_dest );

			$filtered_alias  = \apply_filters( 'link_alias', $alias, $link_context, $user_context );
			$candidate_alias = is_string( $filtered_alias ) ? $filtered_alias : $alias;
			$alias           = $this->validator->sanitize_code( $candidate_alias );

			$this->validator->validate_alias(
				$alias,
				'',
				fn( string $code ): bool => $this->repository->short_code_exists( $code, $domain_id ),
			);

			$default_title   = $this->get_url_title(
				$raw_title,
				$alias,
				$uses_custom_alias,
			);
			$filtered_title  = \apply_filters( 'link_title', $default_title, $link_context, $user_context );
			$candidate_title = is_string( $filtered_title ) ? $filtered_title : $default_title;
			$title           = $this->validator->normalize_title( $candidate_title );
		} else {
			$destination_url = $this->validator->validate_destination( $raw_destination );

			$this->validator->validate_alias(
				$alias,
				'',
				fn( string $code ): bool => $this->repository->short_code_exists( $code, $domain_id ),
			);

			$default_title = $this->get_url_title(
				$raw_title,
				$alias,
				$uses_custom_alias,
			);
			$title         = $this->validator->normalize_title( $default_title );
		}

		$id                = Str::random_id();
		$now               = Date::now();
		$password          = $this->validator->sanitize_link_password(
			(string) ( $payload['password'] ?? '' ),
		);
		$social_preview    = $this->validator->normalize_link_social_preview(
			$payload,
			$this->social_preview,
		);
		$social_image_path = (string) ( $payload['socialImagePath'] ?? '' );
		$social_image_path = '' !== $social_image_path ? $social_image_path : null;
		$social_image_url  = $this->validator->normalize_link_social_image_url(
			$payload['socialImageUrl'] ?? null,
			$this->social_preview,
		);

		$utm_source   = ! empty( $payload['utmSource'] ) ? trim( (string) $payload['utmSource'] ) : null;
		$utm_medium   = ! empty( $payload['utmMedium'] ) ? trim( (string) $payload['utmMedium'] ) : null;
		$utm_campaign = ! empty( $payload['utmCampaign'] ) ? trim( (string) $payload['utmCampaign'] ) : null;
		$utm_term     = ! empty( $payload['utmTerm'] ) ? trim( (string) $payload['utmTerm'] ) : null;
		$utm_content  = ! empty( $payload['utmContent'] ) ? trim( (string) $payload['utmContent'] ) : null;

		$this->repository->insert_url(
			array(
				'id'                 => $id,
				'user_id'            => $owner_id,
				'domain_id'          => $domain_id,
				'short_code'         => $alias,
				'alias'              => $alias,
				'title'              => '' !== $title ? $title : null,
				'destination_url'    => $destination_url,
				'social_title'       => $social_preview['title'],
				'social_description' => $social_preview['description'],
				'social_image_path'  => $social_image_path,
				'social_image_url'   => $social_image_url,
				'password_value'     => '' !== $password
					? $this->validator->hash_link_password( $password )
					: null,
				'expires_at'         => $this->validator->normalize_datetime(
					$payload['expiresAt'] ?? null,
				),
				'status'             => $this->validator->normalize_url_status(
					(string) ( $payload['status'] ?? 'active' ),
				),
				'utm_source'         => $utm_source,
				'utm_medium'         => $utm_medium,
				'utm_campaign'       => $utm_campaign,
				'utm_term'           => $utm_term,
				'utm_content'        => $utm_content,
				'geo_rules'          => GeoTargeting::encode( $geo_rules ),
				'brand_id'           => $brand_id,
				'created_at'         => $now,
				'updated_at'         => $now,
			),
		);

		if ( ! empty( $tag_ids ) ) {
			TagsStore::sync( $id, $tag_ids );
		}

		$row = $this->repository->find_url_row( $id );
		if ( ! $row ) {
			throw new ApiException( __( 'Failed to create link record.', 'peakurl' ), 500 );
		}

		$this->repository->get_links_api()->invalidate_link_cache( $row );
		$this->invalidate_link_cache( (string) ( $row['id'] ?? '' ) );

		return $row;
	}

	/**
	 * Invalidate link cache for a specific key.
	 *
	 * @param string $key Cache key.
	 * @return void
	 * @since 1.7.0
	 */
	public function invalidate_link_cache( string $key ): void {
		if ( '' !== $key ) {
			$this->repository->get_links_api()->invalidate_link_cache( $key );
		}
	}
}
