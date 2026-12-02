import type { UtmValues } from "./dialogs";

const KEYS: Array<[keyof UtmValues, string]> = [
	["source", "utm_source"],
	["medium", "utm_medium"],
	["campaign", "utm_campaign"],
	["term", "utm_term"],
	["content", "utm_content"],
];

/** Read utm_* values from a URL (empty strings when missing). */
export function readUtm(url: string): UtmValues {
	const out: UtmValues = {
		source: "",
		medium: "",
		campaign: "",
		term: "",
		content: "",
	};
	try {
		const parsed = new URL(url);
		KEYS.forEach(([key, param]) => {
			out[key] = parsed.searchParams.get(param) || "";
		});
	} catch {
		/* not a full URL yet */
	}
	return out;
}

/** Write utm_* values into a URL, removing empty ones. */
export function applyUtm(url: string, utm: UtmValues): string {
	try {
		const parsed = new URL(url);
		KEYS.forEach(([key, param]) => {
			const value = utm[key].trim();
			if (value) parsed.searchParams.set(param, value);
			else parsed.searchParams.delete(param);
		});
		return parsed.toString();
	} catch {
		return url;
	}
}

export function hasUtm(utm: UtmValues): boolean {
	return Object.values(utm).some((value) => value.trim() !== "");
}
