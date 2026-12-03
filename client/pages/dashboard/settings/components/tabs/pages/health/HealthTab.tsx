/**
 * DashieLink: Settings → Link Health.
 *
 * - Overview of every active link's destination health.
 * - Bulk checks (all links, recent links, problem links, not checked lately),
 *   run in short batches from here with a progress bar.
 * - Links that need attention, with one-click rechecks.
 * - Automatic checks (frequency and time of day).
 * - Alerts: a banner on the Links page and optional email.
 */
import { useEffect, useRef, useState } from "react";
import {
	AlertTriangle,
	CheckCircle2,
	Clock,
	ExternalLink,
	HelpCircle,
	Play,
	RefreshCw,
	Square,
	Turtle,
} from "lucide-react";

import {
	Button,
	Input,
	SelectField,
	useNotification,
	type SelectOption,
} from "@/components";
import { SectionTitle } from "@/pages/dashboard/settings/components/SectionTitle";
import { getHealthStatusDisplay } from "@/pages/dashboard/links/components";
import { __, _n, sprintf } from "@/i18n";
import { cn } from "@/shared/formatting";
import { formatLocalizedDateTime, formatRelativeTime } from "@/shared/dates";
import { getErrorMessage } from "@/shared/errors";
import {
	useCancelHealthRunMutation,
	useCheckLinkHealthMutation,
	useContinueHealthRunMutation,
	useGetHealthOverviewQuery,
	useStartHealthRunMutation,
	useUpdateHealthAlertsMutation,
	useUpdateHealthScheduleMutation,
	type HealthAttentionLink,
	type HealthRun,
	type HealthRunScope,
} from "@/state/slices/api";

const SCOPES: SelectOption<HealthRunScope>[] = [
	{ value: "all", label: __("All active links") },
	{ value: "created_24h", label: __("Links created in the last 24 hours") },
	{ value: "created_7d", label: __("Links created in the last 7 days") },
	{ value: "created_30d", label: __("Links created in the last 30 days") },
	{ value: "created_90d", label: __("Links created in the last 90 days") },
	{ value: "stale_7d", label: __("Links not checked in the last 7 days") },
	{ value: "problems", label: __("Only links that need attention") },
];

const INTERVALS: SelectOption<string>[] = [
	{ value: "3600", label: __("Every hour") },
	{ value: "21600", label: __("Every 6 hours") },
	{ value: "43200", label: __("Every 12 hours") },
	{ value: "86400", label: __("Every day") },
	{ value: "604800", label: __("Every week") },
];

function relative(iso?: string | null): string {
	if (!iso) return "";
	return formatRelativeTime(new Date(iso), {
		style: "long",
		numeric: "auto",
	});
}

function problemText(link: HealthAttentionLink): string {
	if (link.status === "http_error" && link.responseCode) {
		return sprintf(__("Returned HTTP %d"), link.responseCode);
	}
	if (link.status === "slow" && link.responseTimeMs) {
		return sprintf(
			__("Took %s seconds to respond"),
			(link.responseTimeMs / 1000).toFixed(1)
		);
	}
	return link.errorMessage || getHealthStatusDisplay(link.status).label;
}

function Switch({
	checked,
	onChange,
	label,
	disabled,
}: {
	checked: boolean;
	onChange: (next: boolean) => void;
	label: string;
	disabled?: boolean;
}) {
	return (
		<button
			type="button"
			role="switch"
			aria-checked={checked}
			aria-label={label}
			disabled={disabled}
			onClick={() => onChange(!checked)}
			className={cn(
				"integrations-tab-switch-track",
				checked
					? "integrations-tab-switch-track-active"
					: "integrations-tab-switch-track-inactive"
			)}
		>
			<span
				className={cn(
					"integrations-tab-switch-thumb",
					checked
						? "integrations-tab-switch-thumb-active"
						: "integrations-tab-switch-thumb-inactive"
				)}
			/>
		</button>
	);
}

export default function HealthTab() {
	const notification = useNotification();
	const { data, isLoading, refetch } = useGetHealthOverviewQuery();
	const [startRun] = useStartHealthRunMutation();
	const [continueRun] = useContinueHealthRunMutation();
	const [cancelRun] = useCancelHealthRunMutation();
	const [checkLink] = useCheckLinkHealthMutation();
	const [saveSchedule, { isLoading: isSavingSchedule }] =
		useUpdateHealthScheduleMutation();
	const [saveAlerts, { isLoading: isSavingAlerts }] =
		useUpdateHealthAlertsMutation();

	const [scope, setScope] = useState<HealthRunScope>("all");
	const [run, setRun] = useState<HealthRun | null>(null);
	const [filter, setFilter] = useState<"problems" | "slow">("problems");
	const [rechecking, setRechecking] = useState<string | null>(null);
	const [recipients, setRecipients] = useState<string | null>(null);
	const stopRef = useRef(false);

	const counts = data?.counts;
	const schedule = data?.schedule;
	const alerts = data?.alerts;
	const activeRun = run ?? data?.run ?? null;
	const isRunning = activeRun?.status === "running";

	/* Drive a run batch by batch until it's done (or stopped). */
	const drive = async (initial: HealthRun) => {
		stopRef.current = false;
		let current = initial;
		setRun(current);
		while (current.status === "running" && !stopRef.current) {
			try {
				current = await continueRun().unwrap();
				setRun(current);
			} catch (error) {
				notification.error(
					__("Health check paused"),
					getErrorMessage(error, __("Please try again."))
				);
				return;
			}
		}
		if (current.status === "done") {
			notification.success(
				__("Health check finished"),
				sprintf(
					_n(
						"Checked %d link.",
						"Checked %d links.",
						current.checked
					),
					current.checked
				)
			);
		}
		void refetch();
	};

	/* Resume a run that was in progress when the page was left. */
	const resumedRef = useRef(false);
	useEffect(() => {
		if (!resumedRef.current && data?.run?.status === "running") {
			resumedRef.current = true;
			void drive(data.run);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [data?.run?.id]);

	const start = async (target: HealthRunScope = scope) => {
		try {
			const created = await startRun(target).unwrap();
			if (created.status !== "running") {
				setRun(created);
				notification.info(
					__("Nothing to check"),
					__("No links match that selection.")
				);
				return;
			}
			void drive(created);
		} catch (error) {
			notification.error(
				__("Couldn't start the health check"),
				getErrorMessage(error, __("Please try again."))
			);
		}
	};

	const stop = async () => {
		stopRef.current = true;
		try {
			setRun(await cancelRun().unwrap());
		} catch {
			/* ignore */
		}
	};

	const recheck = async (link: HealthAttentionLink) => {
		setRechecking(link.id);
		try {
			await checkLink(link.id).unwrap();
			await refetch();
		} catch (error) {
			notification.error(
				__("Recheck failed"),
				getErrorMessage(error, __("Please try again."))
			);
		} finally {
			setRechecking(null);
		}
	};

	const updateSchedule = async (
		changes: Parameters<typeof saveSchedule>[0]
	) => {
		try {
			await saveSchedule(changes).unwrap();
			notification.success(__("Automatic checks updated"));
		} catch (error) {
			notification.error(
				__("Couldn't update automatic checks"),
				getErrorMessage(error, __("Please try again."))
			);
		}
	};

	const updateAlerts = async (changes: Parameters<typeof saveAlerts>[0]) => {
		try {
			await saveAlerts(changes).unwrap();
			notification.success(__("Alerts updated"));
			setRecipients(null);
		} catch (error) {
			notification.error(
				__("Couldn't update alerts"),
				getErrorMessage(error, __("Please try again."))
			);
		}
	};

	const attention = (data?.attention ?? []).filter((link) =>
		filter === "slow" ? link.status === "slow" : link.status !== "slow"
	);
	const total = counts?.total ?? 0;
	const share = (value: number) => (total ? (value / total) * 100 : 0);
	const progress =
		activeRun && activeRun.total
			? Math.min(100, (activeRun.checked / activeRun.total) * 100)
			: 0;
	const interval = String(schedule?.intervalSeconds ?? 86400);
	const showTime = Number(interval) >= 86400;

	return (
		<div className="settings-health">
			{/* Overview */}
			<section className="settings-section">
				<div className="settings-section-copy">
					<SectionTitle>{__("Destination health")}</SectionTitle>
					<p className="settings-group-description">
						{__(
							"Whether each active short link's destination is loading properly, from the most recent check."
						)}
					</p>
				</div>

				<div className="health-meter" aria-hidden="true">
					<span
						className="health-meter-healthy"
						style={{ width: `${share(counts?.healthy ?? 0)}%` }}
					/>
					<span
						className="health-meter-slow"
						style={{ width: `${share(counts?.slow ?? 0)}%` }}
					/>
					<span
						className="health-meter-problems"
						style={{ width: `${share(counts?.problems ?? 0)}%` }}
					/>
				</div>

				<dl className="health-stats">
					{(
						[
							[
								"healthy",
								__("Healthy"),
								CheckCircle2,
								counts?.healthy,
							],
							[
								"problems",
								__("Need attention"),
								AlertTriangle,
								counts?.problems,
							],
							["slow", __("Slow"), Turtle, counts?.slow],
							[
								"unchecked",
								__("Not checked yet"),
								HelpCircle,
								counts?.unchecked,
							],
						] as const
					).map(([key, label, Icon, value]) => (
						<div
							key={key}
							className={`health-stat health-stat-${key}`}
						>
							<dt>
								<Icon size={15} aria-hidden="true" />
								{label}
							</dt>
							<dd>{isLoading ? "…" : (value ?? 0)}</dd>
						</div>
					))}
				</dl>
			</section>

			{/* Bulk check */}
			<section className="settings-section">
				<div className="settings-section-copy">
					<SectionTitle>{__("Check links now")}</SectionTitle>
					<p className="settings-group-description">
						{__(
							"Run a health check on many links at once. Keep this page open while it runs; you can stop at any time."
						)}
					</p>
				</div>

				<div className="health-run">
					<SelectField
						label={__("Which links")}
						value={scope}
						onChange={setScope}
						options={SCOPES}
						ariaLabel={__("Which links to check")}
						disabled={isRunning}
					/>
					{isRunning ? (
						<Button
							variant="secondary"
							icon={Square}
							onClick={stop}
						>
							{__("Stop")}
						</Button>
					) : (
						<Button icon={Play} onClick={() => void start()}>
							{__("Start check")}
						</Button>
					)}
				</div>

				{activeRun ? (
					<div className="health-progress">
						<div className="health-progress-row">
							<span className="health-progress-label">
								{isRunning
									? sprintf(
											__("Checking… %1$d of %2$d links"),
											activeRun.checked,
											activeRun.total
										)
									: activeRun.status === "cancelled"
										? sprintf(
												__(
													"Stopped after %1$d of %2$d links"
												),
												activeRun.checked,
												activeRun.total
											)
										: sprintf(
												_n(
													"Checked %d link",
													"Checked %d links",
													activeRun.checked
												),
												activeRun.checked
											)}
							</span>
							<span className="health-progress-when">
								{activeRun.finishedAt
									? relative(
											`${activeRun.finishedAt.replace(" ", "T")}Z`
										)
									: ""}
							</span>
						</div>
						<div
							className="health-progress-track"
							role="progressbar"
							aria-valuemin={0}
							aria-valuemax={100}
							aria-valuenow={Math.round(progress)}
						>
							<span
								className={cn(
									"health-progress-bar",
									isRunning && "is-running"
								)}
								style={{ width: `${progress}%` }}
							/>
						</div>
					</div>
				) : null}
			</section>

			{/* Needs attention */}
			<section className="settings-section">
				<div className="settings-section-header">
					<div className="settings-section-copy">
						<SectionTitle>{__("Needs attention")}</SectionTitle>
						<p className="settings-group-description">
							{__(
								"Links whose destination is broken or slow at the last check."
							)}
						</p>
					</div>
					{(counts?.problems ?? 0) + (counts?.slow ?? 0) > 0 ? (
						<Button
							variant="secondary"
							size="sm"
							icon={RefreshCw}
							disabled={isRunning}
							onClick={() => void start("problems")}
						>
							{__("Recheck all")}
						</Button>
					) : null}
				</div>

				<div className="health-filter" role="tablist">
					<button
						type="button"
						role="tab"
						aria-selected={filter === "problems"}
						className={cn(
							"health-filter-option",
							filter === "problems" && "is-active"
						)}
						onClick={() => setFilter("problems")}
					>
						{__("Broken")}
						<span className="health-filter-count is-problems">
							{counts?.problems ?? 0}
						</span>
					</button>
					<button
						type="button"
						role="tab"
						aria-selected={filter === "slow"}
						className={cn(
							"health-filter-option",
							filter === "slow" && "is-active"
						)}
						onClick={() => setFilter("slow")}
					>
						{__("Slow")}
						<span className="health-filter-count is-slow">
							{counts?.slow ?? 0}
						</span>
					</button>
				</div>

				{attention.length === 0 ? (
					<div className="health-empty">
						<CheckCircle2 size={22} aria-hidden="true" />
						<p>
							{filter === "slow"
								? __("No slow links. Nice.")
								: __(
										"No broken links right now. Everything is loading."
									)}
						</p>
					</div>
				) : (
					<ul className="health-list">
						{attention.map((link) => {
							const display = getHealthStatusDisplay(link.status);
							return (
								<li key={link.id} className="health-item">
									<span
										className={cn(
											"health-item-status",
											link.status === "slow"
												? "is-slow"
												: "is-problem"
										)}
									>
										<span
											className={`health-item-dot ${display.dotClass}`}
										/>
										{display.label}
									</span>
									<div className="health-item-copy">
										<span className="health-item-short preserve-ltr-value">
											{link.shortLabel}
										</span>
										<a
											href={link.destinationUrl}
											target="_blank"
											rel="noopener noreferrer"
											className="health-item-destination preserve-ltr-value"
											title={link.destinationUrl}
										>
											{link.destinationUrl.replace(
												/^https?:\/\//,
												""
											)}
											<ExternalLink
												size={11}
												aria-hidden="true"
											/>
										</a>
										<span className="health-item-meta">
											{problemText(link)}
											{" · "}
											<span
												title={formatLocalizedDateTime(
													link.checkedAt
												)}
											>
												{sprintf(
													__("checked %s"),
													relative(link.checkedAt)
												)}
											</span>
											{link.createdBy
												? ` · ${sprintf(__("created by %s"), link.createdBy)}`
												: ""}
										</span>
									</div>
									<Button
										variant="ghost"
										size="sm"
										icon={RefreshCw}
										loading={rechecking === link.id}
										disabled={isRunning}
										onClick={() => void recheck(link)}
									>
										{__("Recheck")}
									</Button>
								</li>
							);
						})}
					</ul>
				)}
			</section>

			{/* Automatic checks */}
			<section className="settings-section">
				<div className="settings-section-header">
					<div className="settings-section-copy">
						<SectionTitle>{__("Automatic checks")}</SectionTitle>
						<p className="settings-group-description">
							{__(
								"Check every active link in the background on a schedule. New and edited links are always checked straight away."
							)}
						</p>
					</div>
					{schedule?.available ? (
						<div className="integrations-tab-switch">
							<Switch
								checked={Boolean(schedule.enabled)}
								label={__("Automatic checks")}
								disabled={isSavingSchedule}
								onChange={(next) =>
									void updateSchedule({ enabled: next })
								}
							/>
						</div>
					) : null}
				</div>

				{schedule?.available ? (
					<>
						<div
							className={cn(
								"health-schedule",
								!schedule.enabled && "is-off"
							)}
						>
							<SelectField
								label={__("How often")}
								value={interval}
								onChange={(next) =>
									void updateSchedule({
										intervalSeconds: Number(next),
									})
								}
								options={INTERVALS}
								ariaLabel={__("How often to check links")}
								disabled={!schedule.enabled || isSavingSchedule}
							/>
							{showTime ? (
								<Input
									type="time"
									label={sprintf(
										__("Time of day (%s)"),
										schedule.timezone ?? ""
									)}
									value={schedule.preferredTime ?? ""}
									disabled={
										!schedule.enabled || isSavingSchedule
									}
									onChange={(event) =>
										void updateSchedule({
											preferredTime:
												event.target.value || null,
										})
									}
								/>
							) : null}
						</div>
						<p className="health-schedule-status">
							<Clock size={14} aria-hidden="true" />
							{schedule.enabled
								? [
										schedule.nextRunAt
											? sprintf(
													__("Next check %s"),
													relative(schedule.nextRunAt)
												)
											: __(
													"Next check will be scheduled shortly"
												),
										schedule.lastRunAt
											? sprintf(
													__("last finished %s"),
													relative(schedule.lastRunAt)
												)
											: "",
									]
										.filter(Boolean)
										.join(" · ")
								: __("Automatic checks are off.")}
						</p>
						<p className="settings-tags-note">
							{__(
								"On cPanel, background checks run when the site gets visits. For checks exactly on schedule, add a cron job that runs bin/cron.php every 5 minutes."
							)}
						</p>
					</>
				) : (
					<p className="settings-tags-note">
						{__(
							"Background jobs aren't available on this install."
						)}
					</p>
				)}
			</section>

			{/* Alerts */}
			<section className="settings-section">
				<div className="settings-section-copy">
					<SectionTitle>{__("Alerts")}</SectionTitle>
					<p className="settings-group-description">
						{__("Find out when links stop working.")}
					</p>
				</div>

				<div className="health-alert-row">
					<div>
						<p className="health-alert-title">
							{__("Show a warning on the Links page")}
						</p>
						<p className="health-alert-copy">
							{__(
								"Administrators see a banner when any links need attention."
							)}
						</p>
					</div>
					<Switch
						checked={Boolean(alerts?.banner)}
						label={__("Show a warning on the Links page")}
						disabled={isSavingAlerts}
						onChange={(next) => void updateAlerts({ banner: next })}
					/>
				</div>

				<div className="health-alert-row">
					<div>
						<p className="health-alert-title">
							{__("Email me when links break")}
						</p>
						<p className="health-alert-copy">
							{__(
								"One email per check that finds newly broken links. Each problem is only reported once."
							)}
						</p>
					</div>
					<Switch
						checked={Boolean(alerts?.email)}
						label={__("Email me when links break")}
						disabled={isSavingAlerts}
						onChange={(next) => void updateAlerts({ email: next })}
					/>
				</div>

				{alerts?.email ? (
					<form
						className="health-recipients"
						onSubmit={(event) => {
							event.preventDefault();
							void updateAlerts({
								recipients: recipients ?? alerts.recipients,
							});
						}}
					>
						<Input
							label={__("Send alerts to")}
							value={recipients ?? alerts.recipients}
							placeholder={alerts.adminEmails.join(", ")}
							onChange={(event) =>
								setRecipients(event.target.value)
							}
							helperText={__(
								"Separate addresses with commas. Leave empty to email every administrator. Emails use Settings → Email SMTP."
							)}
						/>
						<Button
							type="submit"
							variant="secondary"
							loading={isSavingAlerts}
							disabled={recipients === null}
						>
							{__("Save")}
						</Button>
					</form>
				) : null}
			</section>
		</div>
	);
}
