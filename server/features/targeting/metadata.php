<?php
/**
 * DashieLink destination metadata fetcher.
 *
 * Fetches a destination page server-side and reads its title, description
 * and Open Graph image so the link builder can show (and prefill) the social
 * preview. Uses the same public-address DNS pinning as link health checks,
 * so it can't be pointed at the server's private network.
 *
 * @package PeakURL\Features\Targeting
 * @since DashieLink 1.2.0
 */

declare(strict_types=1);

namespace PeakURL\Features\Targeting;

use PeakURL\Core\Errors\ApiException;
use PeakURL\Features\Links\Health\Resolver;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * Metadata — fetch and parse page metadata.
 */
final class Metadata {

	private const MAX_BYTES     = 786432;
	private const MAX_REDIRECTS = 4;
	private const TIMEOUT       = 6;

	/**
	 * Fetch metadata for a URL.
	 *
	 * @param string $url URL.
	 * @return array{title: string, description: string, image: string, url: string, siteName: string}
	 *
	 * @throws ApiException When the URL can't be fetched.
	 */
	public static function fetch( string $url ): array {
		$url = trim( $url );

		if ( false === filter_var( $url, FILTER_VALIDATE_URL ) || ! preg_match( '#^https?://#i', $url ) ) {
			throw new ApiException( __( 'Enter a valid URL starting with http:// or https://.', 'peakurl' ), 422 );
		}

		if ( ! function_exists( 'curl_init' ) ) {
			throw new ApiException( __( 'The server cannot fetch link previews because the PHP cURL extension is not enabled.', 'peakurl' ), 503 );
		}

		$resolver = new Resolver();
		$current  = $url;

		for ( $hop = 0; $hop <= self::MAX_REDIRECTS; $hop++ ) {
			$parts = parse_url( $current );
			$host  = (string) ( $parts['host'] ?? '' );
			$port  = (int) ( $parts['port'] ?? ( 'https' === strtolower( (string) ( $parts['scheme'] ?? '' ) ) ? 443 : 80 ) );
			$ips   = '' !== $host ? $resolver->public_addresses( $host ) : array();

			if ( empty( $ips ) ) {
				throw new ApiException( __( 'That address could not be reached for a preview.', 'peakurl' ), 422 );
			}

			$response = self::request( $current, $host, $port, (string) $ips[0] );

			if ( $response['status'] >= 300 && $response['status'] < 400 && '' !== $response['location'] ) {
				$next = Resolver::redirect_target( $current, $response['location'] );
				if ( null === $next ) {
					break;
				}
				$current = $next;
				continue;
			}

			if ( $response['status'] >= 400 || '' === $response['body'] ) {
				throw new ApiException( __( 'The page did not return a preview.', 'peakurl' ), 422 );
			}

			return self::parse( $response['body'], $current );
		}

		throw new ApiException( __( 'The page redirected too many times to build a preview.', 'peakurl' ), 422 );
	}

	/**
	 * Perform one pinned GET request.
	 *
	 * @param string $url  URL.
	 * @param string $host Host.
	 * @param int    $port Port.
	 * @param string $ip   Pinned public IP.
	 * @return array{status: int, location: string, body: string}
	 */
	private static function request( string $url, string $host, int $port, string $ip ): array {
		$body     = '';
		$location = '';
		$handle   = curl_init( $url );

		curl_setopt_array(
			$handle,
			array(
				CURLOPT_RETURNTRANSFER => false,
				CURLOPT_FOLLOWLOCATION => false,
				CURLOPT_CONNECTTIMEOUT => 4,
				CURLOPT_TIMEOUT        => self::TIMEOUT,
				CURLOPT_PROTOCOLS      => CURLPROTO_HTTP | CURLPROTO_HTTPS,
				CURLOPT_RESOLVE        => array( $host . ':' . $port . ':' . ( str_contains( $ip, ':' ) ? '[' . $ip . ']' : $ip ) ),
				CURLOPT_USERAGENT      => 'Mozilla/5.0 (compatible; DASHIE Link preview; +facebookexternalhit/1.1)',
				CURLOPT_HTTPHEADER     => array( 'Accept: text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', 'Accept-Language: en-AU,en;q=0.8' ),
				CURLOPT_ENCODING       => '',
				CURLOPT_HEADERFUNCTION => static function ( $ch, string $header ) use ( &$location ): int {
					if ( 0 === stripos( $header, 'location:' ) ) {
						$location = trim( substr( $header, 9 ) );
					}
					return strlen( $header );
				},
				CURLOPT_WRITEFUNCTION  => static function ( $ch, string $chunk ) use ( &$body ): int {
					$body .= $chunk;
					// Stop once we have enough of the <head>.
					return strlen( $body ) > self::MAX_BYTES ? 0 : strlen( $chunk );
				},
			)
		);

		curl_exec( $handle );
		$status = (int) curl_getinfo( $handle, CURLINFO_RESPONSE_CODE );
		curl_close( $handle );

		return array(
			'status'   => $status,
			'location' => $location,
			'body'     => $body,
		);
	}

	/**
	 * Parse metadata out of HTML.
	 *
	 * @param string $html     HTML.
	 * @param string $base_url Final page URL (for relative image paths).
	 * @return array{title: string, description: string, image: string, url: string, siteName: string}
	 */
	public static function parse( string $html, string $base_url ): array {
		$head = $html;
		$end  = stripos( $html, '</head>' );
		if ( false !== $end ) {
			$head = substr( $html, 0, $end );
		}

		$meta = array();
		if ( preg_match_all( '/<meta\b[^>]*>/i', $head, $tags ) ) {
			foreach ( $tags[0] as $tag ) {
				$attrs = array();
				if ( preg_match_all( '/([a-zA-Z:-]+)\s*=\s*("([^"]*)"|\'([^\']*)\'|([^\s>]+))/', $tag, $pairs, PREG_SET_ORDER ) ) {
					foreach ( $pairs as $pair ) {
						$attrs[ strtolower( $pair[1] ) ] = $pair[3] ?? '';
						if ( '' === $attrs[ strtolower( $pair[1] ) ] ) {
							$attrs[ strtolower( $pair[1] ) ] = ( $pair[4] ?? '' ) !== '' ? $pair[4] : ( $pair[5] ?? '' );
						}
					}
				}
				$key = strtolower( (string) ( $attrs['property'] ?? $attrs['name'] ?? '' ) );
				if ( '' !== $key && isset( $attrs['content'] ) && ! isset( $meta[ $key ] ) ) {
					$meta[ $key ] = $attrs['content'];
				}
			}
		}

		$title = $meta['og:title'] ?? $meta['twitter:title'] ?? '';
		if ( '' === trim( $title ) && preg_match( '/<title\b[^>]*>(.*?)<\/title>/is', $head, $match ) ) {
			$title = $match[1];
		}

		$description = $meta['og:description'] ?? $meta['twitter:description'] ?? $meta['description'] ?? '';
		$image       = $meta['og:image:secure_url'] ?? $meta['og:image'] ?? $meta['twitter:image'] ?? $meta['twitter:image:src'] ?? '';

		$clean = static fn( string $value, int $max ): string => mb_substr(
			trim( preg_replace( '/\s+/u', ' ', html_entity_decode( strip_tags( $value ), ENT_QUOTES | ENT_HTML5, 'UTF-8' ) ) ?? '' ),
			0,
			$max
		);

		$image = trim( html_entity_decode( $image, ENT_QUOTES | ENT_HTML5, 'UTF-8' ) );
		if ( '' !== $image ) {
			$resolved = Resolver::redirect_target( $base_url, $image );
			$image    = null !== $resolved && preg_match( '#^https?://#i', $resolved ) ? $resolved : '';
		}

		return array(
			'title'       => $clean( $title, 191 ),
			'description' => $clean( $description, 500 ),
			'image'       => mb_substr( $image, 0, 2048 ),
			'url'         => $base_url,
			'siteName'    => $clean( $meta['og:site_name'] ?? '', 120 ),
		);
	}
}
