<?php
/**
 * DashieLink: Dub events import helpers.
 *
 * @package PeakURL\Tests\Unit\Imports
 */

declare(strict_types=1);

namespace PeakURL\Tests\Unit\Imports;

use PHPUnit\Framework\TestCase;
use PeakURL\Features\Imports\DubEvents;

class DubEventsTest extends TestCase {

	public function test_link_key(): void {
		$this->assertSame( 'listnr.link/caVO388', DubEvents::link_key( 'listnr.link/caVO388' ) );
		$this->assertSame( 'listnr.link/caVO388', DubEvents::link_key( 'https://LISTNR.link/caVO388/' ) );
		// Keys are case-sensitive; only the host is lower-cased.
		$this->assertSame( 'gotriplem.link/iOkMgdF', DubEvents::link_key( 'GoTripleM.link/iOkMgdF' ) );
		// Bare domain visits aren't link clicks.
		$this->assertSame( '', DubEvents::link_key( 'listnr.link' ) );
		$this->assertSame( '', DubEvents::link_key( 'https://listnr.link/' ) );
	}
}
