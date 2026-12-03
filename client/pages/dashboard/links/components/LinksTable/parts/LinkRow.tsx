import {
	QrCode,
	BarChart3,
	Pencil,
	Trash2,
	RotateCcw,
	Copy,
	Check,
	Lock,
	Clock,
	RefreshCw,
	MapPin,
	CornerDownRight,
	Globe,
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

	return (
		<tr
			className={`links-row group ${
				selected ? "links-row-selected" : ""
			}`}
		>
			<td className="links-row-cell-select">
				<input
					type="checkbox"
					checked={selected}
					onChange={() => onSelectRow(link.id)}
					className="links-checkbox"
					aria-label={sprintf(__("Select %s"), title)}
				/>
			</td>

			{/* Link: short link on top, where it goes underneath. */}
			<td className="links-row-cell">
				<div className="links-row-main">
					<Favicon host={destinationHost} />
					<div className="links-row-main-body">
						<div className="links-row-link">
							<span className="links-row-short-group">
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
										<Check
											size={13}
											className="text-success"
										/>
									) : (
										<Copy size={13} />
									)}
								</button>
							</span>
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
									className="links-row-flag links-row-flag-warning"
									title={__("Password protected")}
								>
									<Lock size={11} />
								</span>
							) : null}
							{link.expiresAt ? (
								<span
									className={`links-row-flag ${
										isExpiredLink
											? "links-row-flag-error"
											: "links-row-flag-info"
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
									className="links-row-flag links-row-flag-info"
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
						<div className="links-row-destination">
							<CornerDownRight
								size={12}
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
						</div>
					</div>
				</div>
			</td>

			{/* Tags */}
			<td className="links-row-cell">
				{link.tags?.length ? (
					<TagList tags={link.tags} max={2} />
				) : (
					<span className="links-row-empty">—</span>
				)}
			</td>

			{/* Created by */}
			<td className="links-row-cell">
				<div
					className="links-row-creator"
					title={dateTooltip || undefined}
				>
					<CreatorAvatar creator={creator} isMine={isMine} />
					<div className="links-row-creator-copy">
						<span className="links-row-creator-name">
							<span className="links-row-creator-name-text">
								{creatorName}
							</span>
							{isMine ? (
								<span className="links-row-creator-you">
									{__("You")}
								</span>
							) : null}
						</span>
						{displayDateText ? (
							<span className="links-row-creator-date">
								{isSortByModified
									? sprintf(__("Edited %s"), displayDateText)
									: displayDateText}
							</span>
						) : null}
					</div>
				</div>
			</td>

			{/* Clicks */}
			<td className="links-row-cell links-row-cell-performance">
				{showPerformance ? (
					<button
						type="button"
						className="links-row-clicks"
						onClick={
							canViewStats ? () => onOpenStats(link) : undefined
						}
						disabled={!canViewStats}
						title={
							/* DashieLink: imported clicks only count in lifetime totals. */
							(link.importedClicks || 0) > 0 &&
							(link.clicks || 0) >= (link.importedClicks || 0)
								? sprintf(
										/* translators: %s: number of clicks */
										__(
											"Includes %s clicks imported from another service. Open analytics"
										),
										formatNumber(link.importedClicks || 0)
									)
								: __("Open analytics")
						}
					>
						<span className="links-row-clicks-value">
							{formatNumber(link.clicks || 0)}
						</span>
						<span className="links-row-clicks-label">
							{sprintf(
								_n(
									"%s visitor",
									"%s visitors",
									link.uniqueClicks || 0
								),
								formatNumber(link.uniqueClicks || 0)
							)}
						</span>
					</button>
				) : (
					<span className="links-row-empty">—</span>
				)}
			</td>

			{/* Destination health (checked daily, and on create/edit) */}
			<td className="links-row-cell links-row-cell-health">
				<div className="links-row-health">
					<button
						type="button"
						className="links-row-health-info"
						onClick={() => onOpenHealthModal?.(link)}
						title={__("View destination health details")}
						aria-label={__("View destination health details")}
					>
						<span className="links-row-health-badge">
							<span
								className={`links-row-health-dot ${
									healthStatus
										? healthStatusDotClass
										: "bg-stroke"
								}`}
							/>
							<span
								className={
									healthStatus
										? healthStatusColorClass
										: "text-text-muted"
								}
							>
								{healthStatus
									? healthStatusLabel
									: __("Not checked")}
							</span>
						</span>
						<span className="links-row-health-subline">
							{healthSubline || __("Checks run daily")}
						</span>
					</button>
					{!isTrashed && onCheckHealth && (
						<button
							type="button"
							onClick={(e) => {
								e.stopPropagation();
								onCheckHealth(link.id);
							}}
							disabled={isCheckingHealth || isAnyCheckingHealth}
							className="links-row-health-check"
							title={__("Check now")}
							aria-label={__("Check link health now")}
						>
							<RefreshCw
								size={12}
								className={`shrink-0 ${
									isCheckingHealth
										? "animate-spin text-accent"
										: ""
								}`}
							/>
						</button>
					)}
				</div>
			</td>

			<td className="links-row-cell links-row-cell-actions">
				<div className="links-row-actions">
					{isTrashed ? (
						<>
							{canRestoreThisLink && (
								<button
									onClick={() => onRestore?.(link)}
									className="links-row-action links-row-action-restore text-primary-600 hover:text-primary-700"
									title={__("Restore Link")}
								>
									<RotateCcw size={14} />
								</button>
							)}
							{canPermanentlyDeleteThisLink && (
								<button
									onClick={() => onDelete(link)}
									className="links-row-action links-row-action-delete text-error hover:text-error"
									title={__("Delete Permanently")}
								>
									<Trash2 size={14} />
								</button>
							)}
						</>
					) : (
						<>
							<button
								onClick={() => onQRCode(link)}
								className="links-row-action links-row-action-qr"
								title={__("QR Code")}
							>
								<QrCode size={14} />
							</button>
							{canViewStats && (
								<button
									onClick={() => onOpenStats(link)}
									className="links-row-action links-row-action-stats"
									title={__("Analytics")}
								>
									<BarChart3 size={14} />
								</button>
							)}
							{canEdit && (
								<button
									onClick={() => onEdit(link)}
									className="links-row-action links-row-action-edit"
									title={__("Edit")}
								>
									<Pencil size={14} />
								</button>
							)}
							{canDeleteThisLink && (
								<button
									onClick={() => onDelete(link)}
									className="links-row-action links-row-action-delete"
									title={
										!canTrashThisLink &&
										canPermanentlyDeleteThisLink
											? __("Delete Permanently")
											: __("Delete")
									}
								>
									<Trash2 size={14} />
								</button>
							)}
						</>
					)}
				</div>
			</td>
		</tr>
	);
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
	isMine = false,
}: {
	creator?: LinkCreator | null;
	isMine?: boolean;
}) {
	const [failed, setFailed] = useState(false);
	const initials = getAvatarInitials(
		creator?.firstName || "",
		creator?.lastName || "",
		creator?.name || "?"
	);
	return (
		<span
			className={`links-row-creator-avatar${isMine ? " is-mine" : ""}`}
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
