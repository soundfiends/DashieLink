import {
	Copy,
	Check,
	Lock,
	Clock,
	MapPin,
	CornerDownRight,
	Globe,
	MousePointerClick,
	Download,
} from "lucide-react";
import { useState } from "react";

import type { LinkCreator } from "@/api";
import { getAvatarInitials } from "@/shared/formatting";

import { __, _n, sprintf } from "@/i18n";
import { formatLocalizedDateTime, formatRelativeTime } from "@/shared/dates";
import {
	getLinkDisplayTitle,
	getLinkExpirationState,
	getLinkHost,
	sanitizeUrl,
} from "@/shared/links";

import {
	formatHealthDuration,
	getHealthStatusDisplay,
} from "../../health-status";
import type { LinkRowProps } from "../types";
import { useShortDomains } from "../../DomainSelect";
import { TagList } from "../../Tags";
import { AnimatedNumber } from "@/components";
import HoverCard from "./HoverCard";
import { importSourceName } from "@/pages/dashboard/tools/import/components/file-upload/ImportReview";
import LinkActionsMenu, {
	LINK_MENU_ICONS,
	type LinkMenuAction,
} from "./LinkActionsMenu";

function LinkRow({
	link,
	selected,
	onSelectRow,
	onCopy,
	copiedId,
	onOpenStats,
	onOpenHealthModal,
	onCheckHealth,
	isCheckingHealth = false,
	isAnyCheckingHealth = false,
	onEdit,
	onDelete,
	onRestore,
	onQRCode,
	formatNumber,
	isTrashTab = false,
	sortBy,
	canDeleteLinks = false,
	canDeleteAnyLink = false,
	canTrashLinks = false,
	canEditLinks = false,
	canEditAnyLink = false,
	canViewAnalytics = false,
	isAdmin = false,
	currentUserId,
}: LinkRowProps) {
	const isTrashed = isTrashTab || "trashed" === link.status;
	const isOwner = Boolean(
		link.userId &&
		currentUserId &&
		String(link.userId) === String(currentUserId)
	);
	const canTrashThisLink =
		Boolean(canTrashLinks) && (isOwner || Boolean(isAdmin));
	const canPermanentlyDeleteThisLink =
		Boolean(canDeleteLinks) &&
		(isOwner || Boolean(canDeleteAnyLink) || Boolean(isAdmin));
	const canDeleteThisLink = isTrashed
		? canPermanentlyDeleteThisLink
		: canTrashThisLink || canPermanentlyDeleteThisLink;
	const canRestoreThisLink =
		Boolean(canEditLinks) && (isOwner || Boolean(isAdmin));
	const canEdit =
		Boolean(canEditLinks) &&
		(isOwner || Boolean(canEditAnyLink) || Boolean(isAdmin));
	const canViewStats =
		Boolean(canViewAnalytics) && (isOwner || Boolean(isAdmin));
	const showPerformance =
		Boolean(canViewAnalytics) &&
		(isOwner || Boolean(isAdmin)) &&
		link.clicks !== null &&
		link.clicks !== undefined;
	const { isExpired: isExpiredLink, relativeTime: expirationRelativeTime } =
		getLinkExpirationState(link);
	const statusLabel = isTrashed
		? __("Trashed")
		: isExpiredLink
			? __("Expired")
			: "active" === link.status
				? __("Active")
				: "inactive" === link.status
					? __("Inactive")
					: __("Unknown");
	const statusColorClass = isTrashed
		? "text-warning"
		: isExpiredLink
			? "text-error"
			: "active" === link.status
				? "text-success"
				: "text-text-muted";
	const statusDotClass = isTrashed
		? "bg-warning"
		: isExpiredLink
			? "bg-error"
			: "active" === link.status
				? "bg-success"
				: "bg-stroke";

	const title = getLinkDisplayTitle(link.title, __("Untitled Link"));
	const shortCode = `/${link.alias || link.shortCode || ""}`;
	/* DashieLink: show which short domain the link lives on. */
	const { domains } = useShortDomains();
	const linkHost = getLinkHost(link) || (domains[0]?.hostname ?? "");
	const destination = sanitizeUrl(link.destinationUrl);
	const health = link.health;
	const healthStatus = health?.status;
	const healthStatusDisplay = getHealthStatusDisplay(healthStatus);
	const healthStatusLabel = healthStatusDisplay.label;
	const healthStatusColorClass = healthStatusDisplay.textClass;
	const healthStatusDotClass = healthStatusDisplay.dotClass;

	const checkedRelativeTime = health?.checkedAt
		? formatRelativeTime(health.checkedAt, {
				style: "compact",
				numeric: "always",
			})
		: null;

	let healthSubline = "";
	if (health && checkedRelativeTime) {
		const durationText = formatHealthDuration(health.responseTimeMs);
		if (healthStatus === "slow" && durationText) {
			healthSubline = `${durationText} · ${checkedRelativeTime}`;
		} else if (healthStatus === "http_error" && health.responseCode) {
			healthSubline = `${health.responseCode} · ${checkedRelativeTime}`;
		} else {
			healthSubline = sprintf(__("Checked %s"), checkedRelativeTime);
		}
	}

	const createdAtDate = link.createdAt ? new Date(link.createdAt) : null;
	const isSortByModified = "updatedAt" === sortBy;
	const activeDateString = isSortByModified
		? link.updatedAt || link.createdAt
		: link.createdAt;
	const displayDateText = activeDateString
		? formatRelativeTime(new Date(activeDateString), {
				style: "long",
				numeric: "auto",
			})
		: "";
	const createdFormatted = createdAtDate
		? formatLocalizedDateTime(link.createdAt as string)
		: "";
	const updatedFormatted = link.updatedAt
		? formatLocalizedDateTime(link.updatedAt)
		: "";
	const dateTooltip = [
		createdFormatted ? sprintf(__("Created: %s"), createdFormatted) : "",
		updatedFormatted && updatedFormatted !== createdFormatted
			? sprintf(__("Modified: %s"), updatedFormatted)
			: "",
	]
		.filter(Boolean)
		.join("\n");

	const creator = link.createdBy;
	const importedFrom = link.importSource
		? importSourceName(link.importSource)
		: "";
	const creatorName = creator?.name || __("Former team member");
	const isMine = isOwner;
	const shortLabel = `${linkHost}${shortCode}`;
	const destinationLabel = (link.destinationUrl || "")
		.replace(/^https?:\/\//i, "")
		.replace(/\/$/, "");
	const destinationHost = (() => {
		try {
			return new URL(link.destinationUrl).hostname;
		} catch {
			return "";
		}
	})();

	/* Menu: every action for this link. */
	const actions: LinkMenuAction[] = [];
	if (isTrashed) {
		if (canRestoreThisLink && onRestore) {
			actions.push({
				key: "restore",
				label: __("Restore"),
				icon: LINK_MENU_ICONS.restore,
				onSelect: () => onRestore(link),
			});
		}
		if (canPermanentlyDeleteThisLink) {
			actions.push({
				key: "delete",
				label: __("Delete permanently"),
				icon: LINK_MENU_ICONS.delete,
				onSelect: () => onDelete(link),
				danger: true,
				separator: actions.length > 0,
			});
		}
	} else {
		if (canEdit) {
			actions.push({
				key: "edit",
				label: __("Edit"),
				icon: LINK_MENU_ICONS.edit,
				onSelect: () => onEdit(link),
			});
		}
		actions.push(
			{
				key: "copy",
				label: __("Copy short link"),
				icon: LINK_MENU_ICONS.copy,
				onSelect: () => void onCopy(link),
			},
			{
				key: "qr",
				label: __("QR code"),
				icon: LINK_MENU_ICONS.qr,
				onSelect: () => onQRCode(link),
			}
		);
		if (destination) {
			actions.push({
				key: "open",
				label: __("Open destination"),
				icon: LINK_MENU_ICONS.open,
				onSelect: () =>
					window.open(destination, "_blank", "noopener,noreferrer"),
			});
		}
		if (canViewStats) {
			actions.push({
				key: "stats",
				label: __("Analytics"),
				icon: LINK_MENU_ICONS.stats,
				onSelect: () => onOpenStats(link),
				separator: true,
			});
		}
		if (onOpenHealthModal) {
			actions.push({
				key: "health",
				label: __("Health details"),
				icon: LINK_MENU_ICONS.health,
				onSelect: () => onOpenHealthModal(link),
				separator: !canViewStats,
			});
		}
		if (onCheckHealth) {
			actions.push({
				key: "check",
				label: isCheckingHealth
					? __("Checking…")
					: __("Check health now"),
				icon: LINK_MENU_ICONS.check,
				onSelect: () => void onCheckHealth(link.id),
				disabled: isCheckingHealth || isAnyCheckingHealth,
			});
		}
		if (canDeleteThisLink) {
			actions.push({
				key: "delete",
				label:
					!canTrashThisLink && canPermanentlyDeleteThisLink
						? __("Delete permanently")
						: __("Delete"),
				icon: LINK_MENU_ICONS.delete,
				onSelect: () => onDelete(link),
				danger: true,
				separator: true,
			});
		}
	}

	const importedClicks = link.importedClicks || 0;
	const totalClicks = link.clicks || 0;

	return (
		<tr
			className={`links-row group ${
				selected ? "links-row-selected" : ""
			}`}
		>
			<td className="links-row-cell links-row-cell-select">
				<input
					type="checkbox"
					checked={selected}
					onChange={() => onSelectRow(link.id)}
					className="links-checkbox"
					aria-label={sprintf(__("Select %s"), title)}
				/>
			</td>

			{/* Link */}
			<td className="links-row-cell links-row-cell-link">
				<div className="links-row-main">
					<Favicon host={destinationHost} />
					<div className="links-row-main-body">
						<div className="links-row-link">
							<code
								className="links-row-short-link preserve-ltr-value"
								title={
									title !== __("Untitled Link")
										? title
										: shortLabel
								}
							>
								{linkHost ? (
									<span className="links-row-short-host">
										{linkHost}
									</span>
								) : null}
								<wbr />
								<span className="links-row-short-key">
									{shortCode}
								</span>
							</code>
							<button
								type="button"
								onClick={() => onCopy(link)}
								className="links-row-link-copy"
								aria-label={
									copiedId === link.id
										? __("Copied!")
										: __("Copy short URL")
								}
								title={
									copiedId === link.id
										? __("Copied!")
										: __("Copy")
								}
							>
								{copiedId === link.id ? (
									<Check size={14} className="text-success" />
								) : (
									<Copy size={14} />
								)}
							</button>
							{isTrashed ||
							isExpiredLink ||
							"active" !== link.status ? (
								<span
									className={`links-row-status ${statusColorClass}`}
								>
									<span
										className={`links-row-status-dot ${statusDotClass}`}
									/>
									{statusLabel}
								</span>
							) : null}
							{link.hasPassword ? (
								<span
									className="links-row-flag"
									title={__("Password protected")}
								>
									<Lock size={11} />
								</span>
							) : null}
							{link.expiresAt ? (
								<span
									className={`links-row-flag${
										isExpiredLink
											? " links-row-flag-error"
											: ""
									}`}
									title={
										isExpiredLink
											? __("Expired")
											: sprintf(
													__("Expires %s"),
													expirationRelativeTime
												)
									}
								>
									<Clock size={11} />
								</span>
							) : null}
							{link.geoRules?.length ? (
								<span
									className="links-row-flag"
									title={sprintf(
										_n(
											"Region targeting: %s",
											"Region targeting: %s",
											link.geoRules.length
										),
										link.geoRules
											.map((rule) =>
												[
													rule.city,
													rule.region,
													rule.country,
												]
													.filter(Boolean)
													.join(", ")
											)
											.join(" · ")
									)}
								>
									<MapPin size={11} />
									{link.geoRules.length}
								</span>
							) : null}
						</div>

						<div className="links-row-meta">
							<span className="links-row-meta-destination">
								<CornerDownRight
									size={13}
									className="links-row-destination-icon"
									aria-hidden="true"
								/>
								{destination ? (
									<a
										href={destination}
										target="_blank"
										rel="noopener noreferrer"
										className="links-row-destination-value preserve-ltr-value"
										title={link.destinationUrl}
									>
										{destinationLabel}
									</a>
								) : (
									<span
										className="links-row-destination-value preserve-ltr-value"
										title={link.destinationUrl}
									>
										{destinationLabel}
									</span>
								)}
							</span>

							<span className="links-row-meta-info">
								{/* Who made it: avatar, details on hover. */}
								{importedFrom ? (
									<HoverCard
										className="links-row-meta-avatar"
										label={sprintf(
											/* translators: %s is where the link came from, e.g. Dub */
											__("Imported from %s"),
											importedFrom
										)}
										content={
											<div className="hover-card-person">
												<span
													className="links-row-creator-avatar links-row-creator-avatar-lg links-row-import-avatar"
													aria-hidden="true"
												>
													<Download />
												</span>
												<div className="hover-card-person-name">
													{sprintf(
														/* translators: %s is where the link came from, e.g. Dub */
														__("Imported from %s"),
														importedFrom
													)}
												</div>
												<div className="hover-card-muted">
													{__(
														"Brought across with its original created date and clicks"
													)}
												</div>
											</div>
										}
									>
										<span
											className="links-row-creator-avatar links-row-creator-avatar-sm links-row-import-avatar"
											aria-hidden="true"
										>
											<Download />
										</span>
									</HoverCard>
								) : (
									<HoverCard
										className="links-row-meta-avatar"
										label={sprintf(
											/* translators: %s is a person's name */
											__("Created by %s"),
											creatorName
										)}
										content={
											<div className="hover-card-person">
												<CreatorAvatar
													creator={creator}
													size="lg"
												/>
												<div className="hover-card-person-name">
													{creatorName}
													{isMine ? (
														<span className="hover-card-you">
															{__("You")}
														</span>
													) : null}
												</div>
												<div className="hover-card-muted">
													{__("Created this link")}
												</div>
											</div>
										}
									>
										<CreatorAvatar creator={creator} />
									</HoverCard>
								)}

								{/* When: short time, full date on hover. */}
								{activeDateString ? (
									<HoverCard
										className="links-row-meta-time"
										label={dateTooltip || displayDateText}
										content={
											<div className="hover-card-dates">
												<div className="hover-card-muted">
													{isSortByModified
														? sprintf(
																__("Edited %s"),
																displayDateText
															)
														: sprintf(
																__(
																	"Created %s"
																),
																displayDateText
															)}
												</div>
												{createdFormatted ? (
													<div className="hover-card-date-row">
														<span className="hover-card-date-label">
															{__("Created")}
														</span>
														<span>
															{createdFormatted}
														</span>
													</div>
												) : null}
												{updatedFormatted &&
												updatedFormatted !==
													createdFormatted ? (
													<div className="hover-card-date-row">
														<span className="hover-card-date-label">
															{__("Edited")}
														</span>
														<span>
															{updatedFormatted}
														</span>
													</div>
												) : null}
												<div className="hover-card-tz">
													{timeZoneLabel()}
												</div>
											</div>
										}
									>
										{shortAgo(activeDateString)}
									</HoverCard>
								) : null}

								{/* Health: a quiet dot when fine, louder when not. */}
								<button
									type="button"
									className={`links-row-meta-health${
										healthStatus &&
										healthStatus !== "healthy"
											? " is-problem"
											: ""
									}`}
									onClick={() => onOpenHealthModal?.(link)}
									title={
										healthSubline
											? `${healthStatus ? healthStatusLabel : __("Not checked")} · ${healthSubline}`
											: __(
													"View destination health details"
												)
									}
								>
									<span
										className={`links-row-health-dot ${
											healthStatus
												? healthStatusDotClass
												: "bg-stroke"
										}${isCheckingHealth ? " animate-pulse" : ""}`}
									/>
									<span
										className={
											healthStatus &&
											healthStatus !== "healthy"
												? healthStatusColorClass
												: undefined
										}
									>
										{isCheckingHealth
											? __("Checking…")
											: healthStatus
												? healthStatusLabel
												: __("Not checked")}
									</span>
								</button>
							</span>
						</div>
					</div>
				</div>
			</td>

			{/* Tags */}
			<td className="links-row-cell links-row-cell-tags">
				{link.tags?.length ? (
					<TagList
						tags={link.tags}
						max={2}
						size="lg"
						variant="icon"
					/>
				) : null}
			</td>

			{/* Clicks */}
			<td className="links-row-cell links-row-cell-performance">
				{showPerformance ? (
					<HoverCard
						className="links-row-clicks"
						align="end"
						onClick={
							canViewStats ? () => onOpenStats(link) : undefined
						}
						label={sprintf(
							_n("%s click", "%s clicks", totalClicks),
							formatNumber(totalClicks)
						)}
						content={
							<div className="hover-card-stats">
								<div className="hover-card-stat">
									<span>{__("Clicks")}</span>
									<strong>{formatNumber(totalClicks)}</strong>
								</div>
								<div className="hover-card-stat">
									<span>{__("Visitors")}</span>
									<strong>
										{formatNumber(link.uniqueClicks || 0)}
									</strong>
								</div>
								{importedClicks > 0 &&
								totalClicks >= importedClicks ? (
									<div className="hover-card-stat">
										<span>{__("Imported")}</span>
										<strong>
											{formatNumber(importedClicks)}
										</strong>
									</div>
								) : null}
								{canViewStats ? (
									<div className="hover-card-muted hover-card-hint">
										{__("Click for analytics")}
									</div>
								) : null}
							</div>
						}
					>
						<AnimatedNumber
							value={totalClicks}
							format={formatNumber}
							className="links-row-clicks-value"
						/>
						<span className="links-row-clicks-label">
							<MousePointerClick
								size={11}
								className="links-row-clicks-icon"
								aria-hidden="true"
							/>
							{_n("click", "clicks", totalClicks)}
						</span>
					</HoverCard>
				) : null}
			</td>

			{/* Actions */}
			<td className="links-row-cell links-row-cell-actions">
				<LinkActionsMenu actions={actions} linkLabel={shortLabel} />
			</td>
		</tr>
	);
}

/** Compact age, Dub style: now, 5m, 6h, 3d, 2mo, 1y. */
function shortAgo(value: string): string {
	const then = new Date(value).getTime();
	if (Number.isNaN(then)) return "";
	const seconds = Math.max(0, (Date.now() - then) / 1000);
	if (seconds < 60) return __("now");
	const minutes = seconds / 60;
	if (minutes < 60) return sprintf(__("%sm"), String(Math.floor(minutes)));
	const hours = minutes / 60;
	if (hours < 24) return sprintf(__("%sh"), String(Math.floor(hours)));
	const days = hours / 24;
	if (days < 30) return sprintf(__("%sd"), String(Math.floor(days)));
	if (days < 365) return sprintf(__("%smo"), String(Math.floor(days / 30)));
	return sprintf(__("%sy"), String(Math.floor(days / 365)));
}

/** e.g. "GMT+11". */
function timeZoneLabel(): string {
	try {
		const part = new Intl.DateTimeFormat(undefined, {
			timeZoneName: "short",
		})
			.formatToParts(new Date())
			.find((item) => item.type === "timeZoneName");
		return part?.value ?? "";
	} catch {
		return "";
	}
}

/** DashieLink: destination site icon, with a globe fallback. */
function Favicon({ host }: { host: string }) {
	const [failed, setFailed] = useState(false);
	const clean = host.replace(/^www\./, "");
	if (!clean || failed) {
		return (
			<span className="links-row-favicon" aria-hidden="true">
				<Globe size={14} />
			</span>
		);
	}
	return (
		<span className="links-row-favicon" aria-hidden="true">
			<img
				src={`https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(clean)}`}
				alt=""
				loading="lazy"
				referrerPolicy="no-referrer"
				onError={() => setFailed(true)}
			/>
		</span>
	);
}

/** DashieLink: small avatar for the link's creator. */
function CreatorAvatar({
	creator,
	size = "sm",
}: {
	creator?: LinkCreator | null;
	size?: "sm" | "lg";
}) {
	const [failed, setFailed] = useState(false);
	const initials = getAvatarInitials(
		creator?.firstName || "",
		creator?.lastName || "",
		creator?.name || "?"
	);
	return (
		<span
			className={`links-row-creator-avatar links-row-creator-avatar-${size}`}
			aria-hidden="true"
		>
			{creator?.avatarUrl && !failed ? (
				<img
					src={creator.avatarUrl}
					alt=""
					loading="lazy"
					referrerPolicy="no-referrer"
					onError={() => setFailed(true)}
				/>
			) : (
				initials
			)}
		</span>
	);
}

export default LinkRow;
