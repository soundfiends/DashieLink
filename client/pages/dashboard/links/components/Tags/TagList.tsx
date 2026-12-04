/**
 * DashieLink: compact row of tag chips for tables.
 */
import type { LinkTag } from "@/api";

import TagChip from "./TagChip";

export default function TagList({
	tags,
	max = 3,
	size = "sm",
	variant = "dot",
}: {
	tags?: LinkTag[] | null;
	max?: number;
	size?: "sm" | "md" | "lg";
	variant?: "dot" | "icon";
}) {
	if (!tags?.length) {
		return null;
	}

	const visible = tags.slice(0, max);
	const hidden = tags.length - visible.length;

	return (
		<div className="tag-list">
			{visible.map((tag) => (
				<TagChip
					key={tag.id}
					name={tag.name}
					color={tag.color}
					size={size}
					variant={variant}
				/>
			))}
			{hidden > 0 ? (
				<span
					className={`tag-list-more tag-list-more-${size}`}
					title={tags
						.slice(max)
						.map((tag) => tag.name)
						.join(", ")}
				>
					+{hidden}
				</span>
			) : null}
		</div>
	);
}
