/**
 * DashieLink: tag colours.
 *
 * A tag colour is either a palette key ("blue") or a #rrggbb brand colour.
 * Everything is rendered from one hex value through the `--tag-dot` CSS
 * variable, so brand colours and palette colours look the same.
 */
import type { CSSProperties } from "react";

import { __ } from "@/i18n";

export const TAG_COLORS = [
	"gray",
	"red",
	"orange",
	"yellow",
	"green",
	"teal",
	"blue",
	"purple",
	"pink",
	"brown",
] as const;

export type TagColor = (typeof TAG_COLORS)[number];

const TAG_COLOR_HEX: Record<TagColor, string> = {
	gray: "#94a3b8",
	red: "#ef4444",
	orange: "#f97316",
	yellow: "#eab308",
	green: "#22c55e",
	teal: "#14b8a6",
	blue: "#3b82f6",
	purple: "#a855f7",
	pink: "#ec4899",
	brown: "#a16207",
};

const HEX_PATTERN = /^#[0-9a-f]{6}$/i;

export function isHexColor(color?: string | null): color is string {
	return HEX_PATTERN.test(color || "");
}

export function normalizeTagColor(color?: string | null): TagColor {
	return (TAG_COLORS as readonly string[]).includes(color || "")
		? (color as TagColor)
		: "gray";
}

/** Resolve any tag/brand colour to a hex value. */
export function tagColorHex(color?: string | null): string {
	if (isHexColor(color)) {
		return color.toLowerCase();
	}

	return TAG_COLOR_HEX[normalizeTagColor(color)];
}

/** Inline style carrying the colour to the tag CSS. */
export function tagColorStyle(color?: string | null): CSSProperties {
	return { "--tag-dot": tagColorHex(color) } as CSSProperties;
}

export function getTagColorLabel(color: TagColor): string {
	const labels: Record<TagColor, string> = {
		gray: __("Gray"),
		red: __("Red"),
		orange: __("Orange"),
		yellow: __("Yellow"),
		green: __("Green"),
		teal: __("Teal"),
		blue: __("Blue"),
		purple: __("Purple"),
		pink: __("Pink"),
		brown: __("Brown"),
	};

	return labels[color];
}
