/**
 * DashieLink Insights: the small icon at the start of each breakdown row.
 */
import { useState } from "react";
import {
	Compass,
	Globe,
	Laptop,
	Link2,
	Mail,
	Megaphone,
	Monitor,
	Search,
	Share2,
	Smartphone,
	Tablet,
	Users,
} from "lucide-react";

import type { InsightsItem } from "@/state/slices/api";
import { getAvatarInitials, getCountryFlagEmoji } from "@/shared/formatting";
import { FolderIcon } from "../links/components/Folders";
import { tagColorStyle } from "../links/components/Tags/tagColors";

export type RowIconKind =
	| "favicon"
	| "folder"
	| "tag"
	| "person"
	| "domain"
	| "referrer"
	| "refType"
	| "utm"
	| "flag"
	| "continent"
	| "device"
	| "browser"
	| "os";

function hostOf(value: string): string {
	try {
		return new URL(value.includes("://") ? value : `https://${value}`)
			.hostname;
	} catch {
		return "";
	}
}

function Favicon({ host }: { host: string }) {
	const [failed, setFailed] = useState(false);
	if (!host || failed) {
		return <Globe size={14} />;
	}
	return (
		<img
			src={`https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(host.replace(/^www\./, ""))}`}
			alt=""
			loading="lazy"
			referrerPolicy="no-referrer"
			onError={() => setFailed(true)}
		/>
	);
}

function Avatar({ item }: { item: InsightsItem }) {
	const [failed, setFailed] = useState(false);
	const [first = "", ...rest] = item.label.split(" ");
	if (item.avatarUrl && !failed) {
		return (
			<img
				src={item.avatarUrl}
				alt=""
				loading="lazy"
				referrerPolicy="no-referrer"
				onError={() => setFailed(true)}
				className="insights-row-avatar-img"
			/>
		);
	}
	return (
		<span className="insights-row-initials">
			{getAvatarInitials(first, rest.join(" "), item.label)}
		</span>
	);
}

const REF_TYPE_ICONS: Record<string, typeof Globe> = {
	social: Share2,
	search: Search,
	email: Mail,
	"(none)": Link2,
};

const DEVICE_ICONS: Record<string, typeof Globe> = {
	mobile: Smartphone,
	desktop: Monitor,
	tablet: Tablet,
};

export default function RowIcon({
	kind,
	item,
}: {
	kind: RowIconKind;
	item: InsightsItem;
}) {
	switch (kind) {
		case "favicon":
			return (
				<span className="insights-row-icon">
					<Favicon host={hostOf(item.destination || item.label)} />
				</span>
			);
		case "referrer":
			return (
				<span className="insights-row-icon">
					{item.key === "(none)" ? (
						<Link2 size={14} />
					) : (
						<Favicon host={hostOf(item.key)} />
					)}
				</span>
			);
		case "folder":
			return <FolderIcon color={item.color} size="sm" />;
		case "tag":
			return (
				<span className="insights-row-icon">
					<span
						className="insights-row-dot"
						style={tagColorStyle(item.color)}
					/>
				</span>
			);
		case "person":
			return (
				<span className="insights-row-icon insights-row-avatar">
					<Avatar item={item} />
				</span>
			);
		case "flag":
			return (
				<span className="insights-row-icon insights-row-flag">
					{item.code ? getCountryFlagEmoji(item.code) : "🏳️"}
				</span>
			);
		case "continent":
			return (
				<span className="insights-row-icon">
					<Globe size={14} />
				</span>
			);
		case "refType": {
			const Icon = REF_TYPE_ICONS[item.key.toLowerCase()] ?? Globe;
			return (
				<span className="insights-row-icon">
					<Icon size={14} />
				</span>
			);
		}
		case "utm":
			return (
				<span className="insights-row-icon">
					<Megaphone size={14} />
				</span>
			);
		case "device": {
			const Icon = DEVICE_ICONS[item.key.toLowerCase()] ?? Monitor;
			return (
				<span className="insights-row-icon">
					<Icon size={14} />
				</span>
			);
		}
		case "browser":
			return (
				<span className="insights-row-icon">
					<Compass size={14} />
				</span>
			);
		case "os":
			return (
				<span className="insights-row-icon">
					<Laptop size={14} />
				</span>
			);
		case "domain":
			return (
				<span className="insights-row-icon">
					<Globe size={14} />
				</span>
			);
		default:
			return (
				<span className="insights-row-icon">
					<Users size={14} />
				</span>
			);
	}
}
