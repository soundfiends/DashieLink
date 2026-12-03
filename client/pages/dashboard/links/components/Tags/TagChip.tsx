/**
 * DashieLink: coloured tag pill.
 */
import type { ReactNode } from "react";

import { tagColorStyle } from "./tagColors";

export interface TagChipProps {
	name: string;
	color?: string | null;
	size?: "sm" | "md";
	/** Optional tooltip (defaults to the name). */
	title?: string;
	/** Optional trailing control (e.g. a remove button). */
	children?: ReactNode;
}

export default function TagChip({
	name,
	color,
	size = "sm",
	title,
	children,
}: TagChipProps) {
	return (
		<span
			className={`tag-chip tag-chip-${size}`}
			style={tagColorStyle(color)}
			title={title ?? name}
		>
			<span className="tag-chip-dot" aria-hidden="true" />
			<span className="tag-chip-name">{name}</span>
			{children}
		</span>
	);
}
