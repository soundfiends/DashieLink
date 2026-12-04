/**
 * DashieLink: country name → ISO code ("Australia" → "AU"), built from the
 * browser's own country names so nothing needs to be bundled.
 */
let cache: Map<string, string> | null = null;

const EXTRA: Record<string, string> = {
	"united states of america": "US",
	usa: "US",
	uk: "GB",
	"great britain": "GB",
	"south korea": "KR",
	"north korea": "KP",
	russia: "RU",
	vietnam: "VN",
	"hong kong": "HK",
	taiwan: "TW",
	"czech republic": "CZ",
	"ivory coast": "CI",
	turkey: "TR",
	"the netherlands": "NL",
};

export function countryCode(name: string): string {
	const key = name.trim().toLowerCase();
	if (!key) return "";
	if (/^[a-z]{2}$/.test(key)) return key.toUpperCase();

	if (!cache) {
		cache = new Map(Object.entries(EXTRA));
		try {
			const names = new Intl.DisplayNames(["en"], { type: "region" });
			const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
			for (const a of letters) {
				for (const b of letters) {
					const code = a + b;
					const label = names.of(code);
					if (label && label !== code) {
						cache.set(label.toLowerCase(), code);
					}
				}
			}
		} catch {
			// Older browsers: only the extras above.
		}
	}

	return cache.get(key) ?? "";
}
