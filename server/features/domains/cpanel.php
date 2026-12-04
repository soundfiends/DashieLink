<?php
/**
 * DashieLink: talks to the hosting account's cPanel to set up short domains.
 *
 * Uses a cPanel API token (Security → Manage API Tokens). The token is stored
 * encrypted and only used to list, park/unpark domains and start AutoSSL.
 *
 * @package PeakURL\Features\Domains
 */

declare(strict_types=1);

namespace PeakURL\Features\Domains;

use PeakURL\Api\SettingsApi;
use PeakURL\Core\Errors\ApiException;
use PeakURL\Services\Crypto;
use PeakURL\Utils\Date;

// If this file is called directly, abort.
if ( ! defined( 'ABSPATH' ) ) {
	exit( 'Direct access forbidden.' );
}

/**
 * cPanel API client and connection settings.
 */
class Cpanel {

	private const KEY_URL   = 'dashielink_cpanel_url';
	private const KEY_USER  = 'dashielink_cpanel_user';
	private const KEY_TOKEN = 'dashielink_cpanel_token_encrypted';

	/**
	 * Constructor.
	 *
	 * @param SettingsApi $settings Settings.
	 * @param Crypto      $crypto   Crypto.
	 */
	public function __construct(
		private SettingsApi $settings,
		private Crypto $crypto
	) {}

	/**
	 * Whether a cPanel connection has been saved.
	 *
	 * @return bool
	 */
	public function is_configured(): bool {
		return '' !== $this->base_url() && '' !== $this->username() && '' !== $this->token();
	}

	/**
	 * Settings safe to show in the dashboard (never the token itself).
	 *
	 * @return array<string, mixed>
	 */
	public function public_settings(): array {
		$token = $this->token();

		return array(
			'configured' => $this->is_configured(),
			'url'        => $this->base_url(),
			'username'   => $this->username(),
			'tokenHint'  => '' !== $token ? '••••' . substr( $token, -4 ) : '',
		);
	}

	/**
	 * Save connection details (token optional when one is already saved).
	 *
	 * @param array<string, mixed> $payload url/host, username, token.
	 * @return void
	 *
	 * @throws ApiException On invalid input.
	 */
	public function save( array $payload ): void {
		$url      = self::normalize_url( (string) ( $payload['url'] ?? $payload['host'] ?? '' ) );
		$username = trim( (string) ( $payload['username'] ?? '' ) );
		$token    = trim( (string) ( $payload['token'] ?? '' ) );

		if ( '' === $url ) {
			throw new ApiException( __( 'Enter your cPanel address, e.g. s06ee.syd5.hostingplatform.net.au', 'peakurl' ), 422 );
		}
		if ( 1 !== preg_match( '/^[a-z0-9_.-]{1,64}$/i', $username ) ) {
			throw new ApiException( __( 'Enter your cPanel username.', 'peakurl' ), 422 );
		}
		if ( '' === $token && '' === $this->token() ) {
			throw new ApiException( __( 'Paste the API token you created in cPanel.', 'peakurl' ), 422 );
		}
		if ( '' !== $token && 1 !== preg_match( '/^[A-Z0-9]{20,64}$/i', $token ) ) {
			throw new ApiException( __( 'That doesn’t look like a cPanel API token. It should be a long string of letters and numbers.', 'peakurl' ), 422 );
		}
		if ( ! $this->crypto->is_configured() ) {
			throw new ApiException( __( 'DASHIE Link can’t store the token securely because its encryption key isn’t set.', 'peakurl' ), 500 );
		}

		$now = Date::now();
		$this->settings->update_option( self::KEY_URL, $url, $now, false );
		$this->settings->update_option( self::KEY_USER, $username, $now, false );
		if ( '' !== $token ) {
			$this->settings->update_option( self::KEY_TOKEN, $this->crypto->encrypt( $token ), $now, false );
		}
	}

	/**
	 * Remove the saved connection.
	 *
	 * @return void
	 */
	public function disconnect(): void {
		$this->settings->delete_options( array( self::KEY_URL, self::KEY_USER, self::KEY_TOKEN ) );
	}

	/**
	 * Check the connection works.
	 *
	 * @return array<string, mixed> mainDomain, domainCount.
	 */
	public function test(): array {
		$domains = $this->list_domains();

		return array(
			'mainDomain'  => $domains['main'],
			'domainCount' => count( $domains['all'] ),
		);
	}

	/**
	 * Every domain on the account.
	 *
	 * @return array{main: string, all: string[]}
	 */
	public function list_domains(): array {
		$data = $this->uapi( 'DomainInfo', 'list_domains' );
		$all  = array();

		$main = strtolower( (string) ( $data['main_domain'] ?? '' ) );
		if ( '' !== $main ) {
			$all[] = $main;
		}
		foreach ( array( 'addon_domains', 'parked_domains', 'sub_domains' ) as $key ) {
			foreach ( (array) ( $data[ $key ] ?? array() ) as $domain ) {
				$all[] = strtolower( (string) $domain );
			}
		}

		return array(
			'main' => $main,
			'all'  => array_values( array_unique( array_filter( $all ) ) ),
		);
	}

	/**
	 * Whether cPanel already serves a hostname.
	 *
	 * @param string $hostname Hostname.
	 * @return bool
	 */
	public function has_domain( string $hostname ): bool {
		return in_array( strtolower( $hostname ), $this->list_domains()['all'], true );
	}

	/**
	 * Add a hostname as an alias (parked domain) of the main site, so it serves
	 * DASHIE Link. cPanel also creates its DNS zone on the hosting nameservers.
	 *
	 * @param string $hostname Hostname.
	 * @return void
	 */
	public function park( string $hostname ): void {
		$this->api2( 'Park', 'park', array( 'domain' => strtolower( $hostname ) ) );
	}

	/**
	 * Remove an alias added by DASHIE Link.
	 *
	 * @param string $hostname Hostname.
	 * @return void
	 */
	public function unpark( string $hostname ): void {
		$this->api2( 'Park', 'unpark', array( 'domain' => strtolower( $hostname ) ) );
	}

	/**
	 * Ask cPanel to issue certificates now (instead of waiting for the nightly run).
	 *
	 * @return void
	 */
	public function start_autossl(): void {
		$this->uapi( 'SSL', 'start_autossl_check' );
	}

	/**
	 * Normalise what someone types as their cPanel address.
	 *
	 * Accepts "host", "host:2083", "https://host:2083/", or a full cPanel URL.
	 *
	 * @param string $value Input.
	 * @return string e.g. "https://host:2083" ('' when invalid).
	 */
	public static function normalize_url( string $value ): string {
		$value = trim( $value );
		if ( '' === $value ) {
			return '';
		}
		if ( ! preg_match( '#^https?://#i', $value ) ) {
			$value = 'https://' . $value;
		}

		$parts = parse_url( $value );
		$host  = strtolower( (string) ( $parts['host'] ?? '' ) );
		if ( '' === $host || 1 !== preg_match( '/^[a-z0-9.-]+$/', $host ) ) {
			return '';
		}

		$scheme = strtolower( (string) ( $parts['scheme'] ?? 'https' ) );
		$port   = (int) ( $parts['port'] ?? ( 'http' === $scheme ? 2082 : 2083 ) );

		return "{$scheme}://{$host}:{$port}";
	}

	/**
	 * Call a cPanel UAPI function.
	 *
	 * @param string               $module Module.
	 * @param string               $func   Function.
	 * @param array<string, mixed> $params Params.
	 * @return array<string, mixed> The "data" member.
	 *
	 * @throws ApiException On failure.
	 */
	private function uapi( string $module, string $func, array $params = array() ): array {
		$url  = $this->base_url() . '/execute/' . rawurlencode( $module ) . '/' . rawurlencode( $func );
		$url .= empty( $params ) ? '' : '?' . http_build_query( $params );
		$body = $this->request( $url );

		if ( empty( $body['status'] ) ) {
			throw new ApiException( $this->error_message( $body['errors'] ?? null ), 502 );
		}

		$data = $body['data'] ?? array();

		return is_array( $data ) ? $data : array();
	}

	/**
	 * Call a cPanel API 2 function (used where UAPI has no equivalent, e.g. Park).
	 *
	 * @param string               $module Module.
	 * @param string               $func   Function.
	 * @param array<string, mixed> $params Params.
	 * @return array<string, mixed>
	 *
	 * @throws ApiException On failure.
	 */
	private function api2( string $module, string $func, array $params = array() ): array {
		$query = array_merge(
			array(
				'cpanel_jsonapi_user'       => $this->username(),
				'cpanel_jsonapi_apiversion' => 2,
				'cpanel_jsonapi_module'     => $module,
				'cpanel_jsonapi_func'       => $func,
			),
			$params
		);
		$body  = $this->request( $this->base_url() . '/json-api/cpanel?' . http_build_query( $query ) );
		$result = is_array( $body['cpanelresult'] ?? null ) ? $body['cpanelresult'] : array();

		$data  = $result['data'][0] ?? array();
		$error = (string) ( $result['error'] ?? '' );
		if ( '' === $error && is_array( $data ) && array_key_exists( 'result', $data ) && empty( $data['result'] ) ) {
			$error = (string) ( $data['reason'] ?? '' );
		}
		if ( '' !== $error ) {
			throw new ApiException( $this->error_message( $error ), 502 );
		}

		return $result;
	}

	/**
	 * Perform an authenticated request.
	 *
	 * @param string $url URL.
	 * @return array<string, mixed>
	 *
	 * @throws ApiException On connection or auth failure.
	 */
	private function request( string $url ): array {
		if ( ! $this->is_configured() ) {
			throw new ApiException( __( 'Connect cPanel first (Settings → Domains).', 'peakurl' ), 409 );
		}
		if ( ! function_exists( 'curl_init' ) ) {
			throw new ApiException( __( 'This server can’t make outgoing requests (cURL is missing).', 'peakurl' ), 500 );
		}

		$curl = curl_init( $url );
		curl_setopt_array(
			$curl,
			array(
				CURLOPT_RETURNTRANSFER => true,
				CURLOPT_TIMEOUT        => 30,
				CURLOPT_CONNECTTIMEOUT => 10,
				CURLOPT_SSL_VERIFYPEER => true,
				CURLOPT_SSL_VERIFYHOST => 2,
				CURLOPT_HTTPHEADER     => array(
					'Authorization: cpanel ' . $this->username() . ':' . $this->token(),
					'Accept: application/json',
				),
			)
		);
		$response = curl_exec( $curl );
		$status   = (int) curl_getinfo( $curl, CURLINFO_RESPONSE_CODE );
		$error    = curl_error( $curl );
		curl_close( $curl );

		if ( false === $response || '' !== $error ) {
			throw new ApiException(
				sprintf(
					/* translators: %s is a technical error. */
					__( 'Couldn’t reach cPanel: %s', 'peakurl' ),
					$error ?: __( 'no response', 'peakurl' )
				),
				502
			);
		}
		if ( 401 === $status || 403 === $status ) {
			throw new ApiException( __( 'cPanel rejected the username or API token. Check both, or create a new token.', 'peakurl' ), 502 );
		}

		$decoded = json_decode( (string) $response, true );
		if ( ! is_array( $decoded ) ) {
			throw new ApiException(
				sprintf(
					/* translators: %d is an HTTP status code. */
					__( 'cPanel sent an unexpected response (HTTP %d). Check the cPanel address.', 'peakurl' ),
					$status
				),
				502
			);
		}

		return $decoded;
	}

	/**
	 * Readable cPanel error.
	 *
	 * @param mixed $errors Errors.
	 * @return string
	 */
	private function error_message( mixed $errors ): string {
		$text = is_array( $errors ) ? implode( ' ', array_map( 'strval', $errors ) ) : (string) $errors;
		$text = trim( strip_tags( $text ) );

		return '' !== $text
			? sprintf(
				/* translators: %s is cPanel's error message. */
				__( 'cPanel said: %s', 'peakurl' ),
				$text
			)
			: __( 'cPanel reported an error.', 'peakurl' );
	}

	/** @return string */
	private function base_url(): string {
		return (string) $this->settings->get_option( self::KEY_URL );
	}

	/** @return string */
	private function username(): string {
		return (string) $this->settings->get_option( self::KEY_USER );
	}

	/** @return string */
	private function token(): string {
		$stored = (string) $this->settings->get_option( self::KEY_TOKEN );
		if ( '' === $stored ) {
			return '';
		}
		try {
			return $this->crypto->decrypt( $stored );
		} catch ( \Throwable $e ) {
			return '';
		}
	}
}
