/**
 * DashieLink: brand folder switcher above the links table.
 */
import { __, sprintf } from "@/i18n";
import { formatCount } from "@/shared/formatting";
import { useGetLinkTagsQuery } from "@/state/slices/api";

import { tagColorStyle } from "../Tags/tagColors";
import FolderIcon from "./FolderIcon";

export interface FolderBarProps {
	/** "" = all links, "none" = not in a brand folder, else brand ID. */
	value: string;
	onChange: (folder: string) => void;
}

export default function FolderBar({ value, onChange }: FolderBarProps) {
	const { data } = useGetLinkTagsQuery();
	const brands = data?.brands ?? [];

	if (!brands.length) {
		return null;
	}

	const total =
		brands.reduce((sum, brand) => sum + (brand.linkCount ?? 0), 0) +
		(data?.unfiledCount ?? 0);

	const items = [
		{ id: "", name: __("All links"), color: null, count: total },
		...brands.map((brand) => ({
			id: brand.id,
			name: brand.name,
			color: brand.color,
			count: brand.linkCount ?? 0,
		})),
		...((data?.unfiledCount ?? 0) > 0
			? [
					{
						id: "none",
						name: __("No folder"),
						color: null,
						count: data?.unfiledCount ?? 0,
					},
				]
			: []),
	];

	return (
		<nav className="folder-bar" aria-label={__("Link folders")}>
			{items.map((item) => {
				const active = value === item.id;
				return (
					<button
						key={item.id || "all"}
						type="button"
						onClick={() => onChange(item.id)}
						aria-pressed={active}
						className={`folder-bar-item${active ? " is-active" : ""}`}
						style={
							item.color ? tagColorStyle(item.color) : undefined
						}
						title={sprintf(
							/* translators: 1: folder name, 2: number of links */
							__("%1$s (%2$s links)"),
							item.name,
							formatCount(item.count)
						)}
					>
						<FolderIcon
							color={item.color}
							open={active}
							size="sm"
						/>
						<span className="folder-bar-name">{item.name}</span>
						<span className="folder-bar-count">
							{formatCount(item.count)}
						</span>
					</button>
				);
			})}
		</nav>
	);
}
