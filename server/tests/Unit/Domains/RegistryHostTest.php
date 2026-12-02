<?php
/**
 * DashieLink: hostname handling for short domains.
 *
 * @package PeakURL\Tests\Unit\Domains
 */

declare(strict_types=1);

namespace PeakURL\Tests\Unit\Domains;

use PeakURL\Features\Domains\Registry;
use PHPUnit\Framework\TestCase;

final class RegistryHostTest extends TestCase {

	public function test_normalize_host_strips_scheme_path_port_and_case(): void {
		$this->assertSame( 'go.example.com', Registry::normalize_host( 'https://Go.Example.com:8443/promo?x=1' ) );
		$this->assertSame( 'go.example.com', Registry::normalize_host( 'go.example.com.' ) );
		$this->assertSame( 'go.example.com', Registry::normalize_host( ' GO.EXAMPLE.COM/path ' ) );
		$this->assertSame( '', Registry::normalize_host( '' ) );
	}

	public function test_is_valid_host(): void {
		$this->assertTrue( Registry::is_valid_host( 'mmm.fm' ) );
		$this->assertTrue( Registry::is_valid_host( 'go.hit-network.com.au' ) );
		$this->assertFalse( Registry::is_valid_host( 'not a domain' ) );
		$this->assertFalse( Registry::is_valid_host( '-bad.com' ) );
		$this->assertFalse( Registry::is_valid_host( 'nodot' ) );
	}
}
