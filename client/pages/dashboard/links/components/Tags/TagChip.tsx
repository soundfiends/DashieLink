/**
 * DashieLink: coloured tag pill.
 */
import type { ReactNode } from "react";
import { Tag as TagIcon } from "lucide-react";

import { normalizeTagColor } from "./tagColors";

export interface TagChipProps {
	name: string;
	color?: string | null;
	size?: "sm" | "md";
	/** Optional trailing control (e.g. a remove button). */
	children?: ReactNode;
}

export default function TagChip({
	name,
	color,
	size = "sm",
	children,
}: TagChipProps) {
	return (
		<span
			className={`tag-chip tag-chip-${size} tag-color-${normalizeTagColor(color)}`}
			title={name}
		>
			<TagIcon size={size === "sm" ? 11 : 13} aria-hidden="true" />
			<span className="tag-chip-name">{name}</span>
			{children}
		</span>
	);
}
