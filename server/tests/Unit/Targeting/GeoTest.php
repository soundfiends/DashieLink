<?php
/**
 * DashieLink: region targeting matching (nearby cities, most specific wins).
 *
 * @package PeakURL\Tests\Unit\Targeting
 */

declare(strict_types=1);

namespace PeakURL\Tests\Unit\Targeting;

use PHPUnit\Framework\TestCase;
use PeakURL\Features\Targeting\Geo;
use PeakURL\Features\Targeting\Places;

class GeoTest extends TestCase {

	/**
	 * Rules listed state-first, like a real link.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	private function rules(): array {
		return Geo::normalize_rules(
			array(
				array( 'country' => 'AU', 'region' => 'NSW', 'url' => 'https://example.com/nsw' ),
				array( 'country' => 'AU', 'region' => 'QLD', 'url' => 'https://example.com/qld' ),
				array( 'country' => 'AU', 'url' => 'https://example.com/au' ),
				array( 'country' => 'AU', 'region' => 'NSW', 'city' => 'Newcastle', 'radius' => 50, 'url' => 'https://example.com/newcastle' ),
				array( 'country' => 'AU', 'region' => 'QLD', 'city' => 'Gold Coast', 'url' => 'https://example.com/goldcoast' ),
				array( 'country' => 'AU', 'region' => 'NSW', 'city' => 'Albury', 'radius' => 25, 'url' => 'https://example.com/albury' ),
			)
		);
	}

	private function url_for( array $location ): ?string {
		$rule = Geo::best_rule( $this->rules(), $location );

		return null === $rule ? null : (string) $rule['url'];
	}

	public function test_city_beats_state_even_when_listed_after_it(): void {
		$this->assertSame(
			'https://example.com/goldcoast',
			$this->url_for( array( 'country_code' => 'AU', 'region_code' => 'QLD', 'city_name' => 'Gold Coast' ) )
		);
		$this->assertSame(
			'https://example.com/newcastle',
			$this->url_for( array( 'country_code' => 'AU', 'region_code' => 'NSW', 'city_name' => 'Newcastle' ) )
		);
	}

	public function test_nearby_town_uses_the_city_rule(): void {
		// Maitland is ~30 km from Newcastle.
		$maitland = Places::find( 'AU', 'NSW', 'Maitland' );
		$this->assertNotNull( $maitland );
		$this->assertSame(
			'https://example.com/newcastle',
			$this->url_for(
				array(
					'country_code' => 'AU',
					'region_code'  => 'NSW',
					'city_name'    => 'Maitland',
					'latitude'     => $maitland['lat'],
					'longitude'    => $maitland['lng'],
				)
			)
		);
	}

	public function test_nearby_crosses_state_lines(): void {
		// Wodonga (VIC) is just across the river from Albury (NSW).
		$wodonga = Places::find( 'AU', 'VIC', 'Wodonga' );
		$this->assertSame(
			'https://example.com/albury',
			$this->url_for(
				array(
					'country_code' => 'AU',
					'region_code'  => 'VIC',
					'city_name'    => 'Wodonga',
					'latitude'     => $wodonga['lat'],
					'longitude'    => $wodonga['lng'],
				)
			)
		);
	}

	public function test_town_outside_the_radius_falls_back_to_state(): void {
		// Sydney is ~120 km from Newcastle: outside 50 km.
		$sydney = Places::find( 'AU', 'NSW', 'Sydney' );
		$this->assertSame(
			'https://example.com/nsw',
			$this->url_for(
				array(
					'country_code' => 'AU',
					'region_code'  => 'NSW',
					'city_name'    => 'Sydney',
					'latitude'     => $sydney['lat'],
					'longitude'    => $sydney['lng'],
				)
			)
		);
	}

	public function test_state_beats_country_and_unmatched_gets_no_rule(): void {
		$this->assertSame( 'https://example.com/qld', $this->url_for( array( 'country_code' => 'AU', 'region_code' => 'QLD', 'city_name' => 'Cairns' ) ) );
		$this->assertSame( 'https://example.com/au', $this->url_for( array( 'country_code' => 'AU', 'region_code' => 'WA', 'city_name' => 'Perth' ) ) );
		$this->assertNull( $this->url_for( array( 'country_code' => 'NZ' ) ) );
	}

	public function test_unknown_city_with_nearby_is_rejected(): void {
		$this->expectException( \PeakURL\Core\Errors\ApiException::class );
		Geo::normalize_rules(
			array( array( 'country' => 'AU', 'region' => 'NSW', 'city' => 'Nowheresville', 'radius' => 50, 'url' => 'https://example.com/x' ) )
		);
	}

	public function test_exact_only_city_rules_need_no_coordinates(): void {
		$rules = Geo::normalize_rules(
			array( array( 'country' => 'AU', 'region' => 'NSW', 'city' => 'Nowheresville', 'url' => 'https://example.com/x' ) )
		);
		$this->assertArrayNotHasKey( 'radius', $rules[0] );
	}
}
