/**
 * DashieLink: country and state lists for region targeting.
 */

const ISO_COUNTRIES =
	"AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(
		" "
	);

/** Countries listed first in the picker. */
const PRIORITY = ["AU", "NZ", "GB", "US", "CA", "IE", "SG"];

export interface CountryOption {
	code: string;
	name: string;
}

let cached: CountryOption[] | null = null;

/** All countries with localised names, priority countries first. */
export function getCountries(): CountryOption[] {
	if (cached) return cached;

	let names: Intl.DisplayNames | null = null;
	try {
		names = new Intl.DisplayNames(
			[document.documentElement.lang || "en-AU"],
			{ type: "region" }
		);
	} catch {
		names = null;
	}

	const all = ISO_COUNTRIES.map((code) => ({
		code,
		name: names?.of(code) || code,
	})).sort((a, b) => a.name.localeCompare(b.name));

	cached = [
		...PRIORITY.map((code) => all.find((c) => c.code === code)).filter(
			(c): c is CountryOption => Boolean(c)
		),
		...all.filter((c) => !PRIORITY.includes(c.code)),
	];

	return cached;
}

export function getCountryName(code: string): string {
	return getCountries().find((c) => c.code === code)?.name || code;
}

/** Subdivision codes match MaxMind GeoLite2 ISO 3166-2 values. */
export const STATES_BY_COUNTRY: Record<string, CountryOption[]> = {
	AU: [
		{ code: "NSW", name: "New South Wales" },
		{ code: "VIC", name: "Victoria" },
		{ code: "QLD", name: "Queensland" },
		{ code: "SA", name: "South Australia" },
		{ code: "WA", name: "Western Australia" },
		{ code: "TAS", name: "Tasmania" },
		{ code: "ACT", name: "Australian Capital Territory" },
		{ code: "NT", name: "Northern Territory" },
	],
	NZ: [
		{ code: "AUK", name: "Auckland" },
		{ code: "WGN", name: "Wellington" },
		{ code: "CAN", name: "Canterbury" },
		{ code: "WKO", name: "Waikato" },
		{ code: "BOP", name: "Bay of Plenty" },
		{ code: "OTA", name: "Otago" },
	],
};
