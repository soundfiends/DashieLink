<?php
/**
 * DashieLink: domain setup helpers.
 *
 * @package PeakURL\Tests\Unit\Domains
 */

declare(strict_types=1);

namespace PeakURL\Tests\Unit\Domains;

use PHPUnit\Framework\TestCase;
use PeakURL\Features\Domains\Checker;
use PeakURL\Features\Domains\Cpanel;

class SetupTest extends TestCase {

	public function test_cpanel_address_is_normalised(): void {
		$this->assertSame( 'https://s06ee.syd5.hostingplatform.net.au:2083', Cpanel::normalize_url( 's06ee.syd5.hostingplatform.net.au' ) );
		$this->assertSame( 'https://host.example:2083', Cpanel::normalize_url( 'https://host.example:2083/cpsess123/frontend/jupiter/' ) );
		$this->assertSame( 'https://host.example:2083', Cpanel::normalize_url( 'HOST.example:2083' ) );
		$this->assertSame( 'http://127.0.0.1:2082', Cpanel::normalize_url( 'http://127.0.0.1' ) );
		$this->assertSame( '', Cpanel::normalize_url( '' ) );
		$this->assertSame( '', Cpanel::normalize_url( 'not a host!' ) );
	}

	public function test_overall_status(): void {
		$ok = array( 'status' => 'ok' );

		$this->assertSame( 'connected', Checker::overall( $ok, $ok, $ok ) );
		$this->assertSame( 'connected', Checker::overall( $ok, array( 'status' => 'not_connected' ), $ok ) );
		$this->assertSame( 'needs_cpanel', Checker::overall( $ok, array( 'status' => 'missing' ), $ok ) );
		$this->assertSame( 'points_elsewhere', Checker::overall( array( 'status' => 'elsewhere' ), $ok, array( 'status' => 'waiting' ) ) );
		$this->assertSame( 'waiting_dns', Checker::overall( array( 'status' => 'missing' ), $ok, array( 'status' => 'waiting' ) ) );
		$this->assertSame( 'securing', Checker::overall( $ok, $ok, array( 'status' => 'pending' ) ) );
		$this->assertSame( 'attention', Checker::overall( $ok, $ok, array( 'status' => 'unreachable' ) ) );
	}
}
