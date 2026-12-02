/**
 * DashieLink: tag colour keys and display labels.
 */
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

export function normalizeTagColor(color?: string | null): TagColor {
	return (TAG_COLORS as readonly string[]).includes(color || "")
		? (color as TagColor)
		: "gray";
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
