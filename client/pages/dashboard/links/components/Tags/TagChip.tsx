/**
 * DashieLink: coloured tag pill.
 */
import type { ReactNode } from "react";
import { Tag } from "lucide-react";

import { tagColorStyle } from "./tagColors";

export interface TagChipProps {
	name: string;
	color?: string | null;
	size?: "sm" | "md" | "lg";
	/** "icon" shows a tag icon in place of the colour dot. */
	variant?: "dot" | "icon";
	/** Optional tooltip (defaults to the name). */
	title?: string;
	/** Optional trailing control (e.g. a remove button). */
	children?: ReactNode;
}

export default function TagChip({
	name,
	color,
	size = "sm",
	variant = "dot",
	title,
	children,
}: TagChipProps) {
	return (
		<span
			className={`tag-chip tag-chip-${size} tag-chip-variant-${variant}`}
			style={tagColorStyle(color)}
			title={title ?? name}
		>
			{variant === "icon" ? (
				<Tag className="tag-chip-icon" aria-hidden="true" />
			) : (
				<span className="tag-chip-dot" aria-hidden="true" />
			)}
			<span className="tag-chip-name">{name}</span>
			{children}
		</span>
	);
}
