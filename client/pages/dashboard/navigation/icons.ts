import type { ComponentType } from "react";
import {
	HeartPulse,
	ChartNoAxesCombined,
	Activity,
	CalendarClock,
	Download,
	Globe,
	Tags,
	History,
	Info,
	Key,
	Link2,
	Mail,
	MapPin,
	PieChart,
	Plug,
	Settings,
	Shield,
	Upload,
	Users,
	Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { McpIcon, type McpIconProps } from "@/components/shared/McpIcon";

/**
 * Shared icon type supporting standard Lucide icons and custom branded SVG icons.
 */
export type DashboardNavIcon = LucideIcon | ComponentType<McpIconProps>;

/** Page identities shared by headings, navigation, and global search. */
export const dashboardPageIcons = {
	overview: PieChart,
	links: Link2,
	insights: ChartNoAxesCombined,
	activity: History,
	about: Info,
	settings: Settings,
	"settings-general": Settings,
	"settings-domains": Globe,
	"settings-tags": Tags,
	"settings-health": HeartPulse,
	"settings-security": Shield,
	"settings-api": Key,
	"settings-integrations": Plug,
	"settings-mcp": McpIcon,
	"settings-email": Mail,
	"settings-location": MapPin,
	"settings-updates": Download,
	"settings-performance": Zap,
	users: Users,
	plugins: Plug,
	"tools-import": Upload,
	"tools-export": Download,
	"tools-scheduled-jobs": CalendarClock,
	"tools-system-status": Activity,
} satisfies Record<string, DashboardNavIcon>;

export type DashboardPageId = keyof typeof dashboardPageIcons;
