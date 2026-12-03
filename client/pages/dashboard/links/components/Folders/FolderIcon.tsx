/**
 * DashieLink: folder icon tinted with a brand colour.
 */
import { Folder, FolderOpen } from "lucide-react";

import { tagColorStyle } from "../Tags/tagColors";

export interface FolderIconProps {
	/** Brand colour; omit for the default "Links" folder. */
	color?: string | null;
	open?: boolean;
	size?: "sm" | "md";
}

export default function FolderIcon({
	color,
	open = false,
	size = "md",
}: FolderIconProps) {
	const Icon = open ? FolderOpen : Folder;
	return (
		<span
			className={`folder-icon folder-icon-${size}${color ? "" : " folder-icon-default"}`}
			style={color ? tagColorStyle(color) : undefined}
			aria-hidden="true"
		>
			<Icon size={size === "sm" ? 12 : 14} strokeWidth={2.2} />
		</span>
	);
}
