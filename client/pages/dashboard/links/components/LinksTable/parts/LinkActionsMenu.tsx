/**
 * DashieLink: the ⋮ menu holding every action for a link.
 */
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import {
	BarChart3,
	Copy,
	ExternalLink,
	HeartPulse,
	MoreVertical,
	Pencil,
	QrCode,
	RefreshCw,
	RotateCcw,
	Trash2,
	type LucideIcon,
} from "lucide-react";

import { __, sprintf } from "@/i18n";

export interface LinkMenuAction {
	key: string;
	label: string;
	icon: LucideIcon;
	onSelect: () => void;
	danger?: boolean;
	disabled?: boolean;
	/** Start a new group above this item. */
	separator?: boolean;
	shortcut?: string;
}

export const LINK_MENU_ICONS = {
	edit: Pencil,
	copy: Copy,
	open: ExternalLink,
	qr: QrCode,
	stats: BarChart3,
	health: HeartPulse,
	check: RefreshCw,
	restore: RotateCcw,
	delete: Trash2,
};

export default function LinkActionsMenu({
	actions,
	linkLabel,
}: {
	actions: LinkMenuAction[];
	linkLabel: string;
}) {
	if (!actions.length) {
		return null;
	}

	return (
		<Menu>
			<MenuButton
				className="link-menu-trigger"
				aria-label={sprintf(
					/* translators: %s is a short link */
					__("Actions for %s"),
					linkLabel
				)}
				title={__("More options")}
			>
				<MoreVertical size={16} />
			</MenuButton>
			<MenuItems
				anchor={{ to: "bottom end", gap: 6 }}
				transition
				className="link-menu"
			>
				{actions.map((action) => {
					const Icon = action.icon;
					return (
						<div key={action.key}>
							{action.separator ? (
								<div
									className="link-menu-separator"
									role="separator"
								/>
							) : null}
							<MenuItem disabled={action.disabled}>
								<button
									type="button"
									onClick={action.onSelect}
									className={`link-menu-item${
										action.danger
											? " link-menu-item-danger"
											: ""
									}`}
								>
									<Icon size={15} aria-hidden="true" />
									<span className="link-menu-item-label">
										{action.label}
									</span>
									{action.shortcut ? (
										<kbd className="link-menu-item-kbd">
											{action.shortcut}
										</kbd>
									) : null}
								</button>
							</MenuItem>
						</div>
					);
				})}
			</MenuItems>
		</Menu>
	);
}
