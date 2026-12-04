/**
 * DashieLink: import Dub click events (Events → Download as CSV).
 *
 * The file is read in the browser and sent in batches, so very large exports
 * work without hitting upload limits. Clicks Dub already sent are skipped by
 * Click ID, so files can overlap or be imported again safely.
 */
import { useMemo, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import {
	AlertTriangle,
	CheckCircle2,
	Download,
	FileSpreadsheet,
	Pause,
	Play,
	Square,
	Upload,
} from "lucide-react";

import { Button, SelectField, useNotification } from "@/components";
import { __, _n, sprintf } from "@/i18n";
import { getErrorMessage } from "@/shared/errors";
import baseApi from "@/state/slices/api/base";
import {
	useImportDubEventsMutation,
	type DubEventPayload,
} from "@/state/slices/api/dubImport";

import { countryCode } from "./countries";
import { headerKey, readCsvRows } from "./csv";

const BATCH_SIZE = 1000;
const REQUIRED = ["date", "link", "clickid"] as const;

type Phase = "idle" | "ready" | "running" | "paused" | "done" | "stopped";

interface Totals {
	read: number;
	inserted: number;
	duplicates: number;
	invalid: number;
	rootVisits: number;
	missing: Record<string, number>;
	first: string;
	last: string;
}

const emptyTotals = (): Totals => ({
	read: 0,
	inserted: 0,
	duplicates: 0,
	invalid: 0,
	rootVisits: 0,
	missing: {},
	first: "",
	last: "",
});

const formatBytes = (bytes: number) =>
	bytes > 1024 * 1024
		? `${(bytes / 1024 / 1024).toFixed(1)} MB`
		: `${Math.max(1, Math.round(bytes / 1024))} KB`;

const formatDuration = (seconds: number) => {
	if (!Number.isFinite(seconds) || seconds <= 0) return "";
	if (seconds < 60) return __("under a minute");
	const minutes = Math.round(seconds / 60);
	return minutes < 60
		? sprintf(_n("about %d minute", "about %d minutes", minutes), minutes)
		: sprintf(
				__("about %s hours"),
				(Math.round((minutes / 60) * 10) / 10).toString()
			);
};

const TIME_ZONES = [
	"Australia/Sydney",
	"Australia/Melbourne",
	"Australia/Brisbane",
	"Australia/Adelaide",
	"Australia/Perth",
	"Australia/Hobart",
	"Australia/Darwin",
	"Pacific/Auckland",
	"UTC",
];

export default function DubEventsImport() {
	const notification = useNotification();
	const dispatch = useDispatch();
	const [importEvents] = useImportDubEventsMutation();

	const browserZone = useMemo(() => {
		try {
			return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
		} catch {
			return "UTC";
		}
	}, []);
	const zoneOptions = useMemo(
		() =>
			Array.from(new Set([browserZone, ...TIME_ZONES])).map((zone) => ({
				value: zone,
				label: zone.replace(/_/g, " "),
			})),
		[browserZone]
	);

	const [files, setFiles] = useState<File[]>([]);
	const [timezone, setTimezone] = useState(browserZone);
	const [phase, setPhase] = useState<Phase>("idle");
	const [check, setCheck] = useState<{
		ok: boolean;
		message: string;
		range?: string;
	} | null>(null);
	const [totals, setTotals] = useState<Totals>(emptyTotals);
	const [bytes, setBytes] = useState({ done: 0, total: 0 });
	const [startedAt, setStartedAt] = useState(0);
	const [now, setNow] = useState(0);
	const control = useRef<{ paused: boolean; stopped: boolean }>({
		paused: false,
		stopped: false,
	});
	const inputRef = useRef<HTMLInputElement>(null);

	/* Look at the first rows of each file before importing. */
	const inspect = async (picked: File[]) => {
		setFiles(picked);
		setTotals(emptyTotals());
		setCheck(null);
		setPhase("idle");
		try {
			let newest = "";
			let oldest = "";
			for (const file of picked) {
				const sample = file.slice(0, 256 * 1024);
				const blob = new File([sample], file.name);
				let header: string[] | null = null;
				for await (const row of readCsvRows(blob)) {
					if (!header) {
						header = row.map(headerKey);
						const missing = REQUIRED.filter(
							(c) => !header!.includes(c)
						);
						if (missing.length) {
							setCheck({
								ok: false,
								message: sprintf(
									/* translators: %s: file name */
									__(
										"%s doesn’t look like a Dub events export (it needs Date, Link and Click ID columns). Export it from Dub’s Events tab with “Download as CSV”."
									),
									file.name
								),
							});
							return;
						}
						continue;
					}
					const date = row[header.indexOf("date")] ?? "";
					if (date) {
						if (!newest || date > newest) newest = date;
						if (!oldest || date < oldest) oldest = date;
					}
				}
			}
			// Exports are newest-first, so the sample shows the newest end; the
			// oldest end comes from the last bytes.
			for (const file of picked) {
				const tail = await file
					.slice(Math.max(0, file.size - 4096))
					.text();
				const lines = tail.trim().split(/\r?\n/);
				const lastDate = lines[lines.length - 1]?.match(
					/^(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2})/
				)?.[1];
				if (lastDate && (!oldest || lastDate < oldest))
					oldest = lastDate;
			}
			const spanDays =
				oldest && newest
					? (new Date(newest.replace(" ", "T")).getTime() -
							new Date(oldest.replace(" ", "T")).getTime()) /
						86_400_000
					: 0;
			setCheck({
				ok: true,
				range:
					oldest && newest
						? sprintf(
								/* translators: 1: oldest date, 2: newest date */
								__("%1$s → %2$s"),
								oldest.slice(0, 16),
								newest.slice(0, 16)
							)
						: undefined,
				message:
					spanDays > 0 && spanDays < 2
						? __(
								"This export only covers about a day. Dub’s Events tab shows the last 24 hours by default, so pick a longer date range there before downloading if you want older clicks."
							)
						: "",
			});
			setPhase("ready");
		} catch (error) {
			setCheck({
				ok: false,
				message: getErrorMessage(error, __("Couldn’t read the file.")),
			});
		}
	};

	const send = async (events: DubEventPayload[], running: Totals) => {
		// Retry a few times: a long import shouldn't die on one network blip.
		for (let attempt = 0; ; attempt++) {
			try {
				const result = await importEvents({
					events,
					timezone,
				}).unwrap();
				running.inserted += result.inserted;
				running.duplicates += result.duplicates;
				running.invalid += result.invalid;
				running.rootVisits += result.rootVisits ?? 0;
				for (const [link, count] of Object.entries(
					result.missing ?? {}
				)) {
					running.missing[link] =
						(running.missing[link] ?? 0) + count;
				}
				return;
			} catch (error) {
				if (attempt >= 3) throw error;
				await new Promise((resolve) =>
					window.setTimeout(resolve, 1500 * (attempt + 1))
				);
			}
		}
	};

	const waitWhilePaused = async () => {
		while (control.current.paused && !control.current.stopped) {
			await new Promise((resolve) => window.setTimeout(resolve, 300));
		}
	};

	const start = async () => {
		control.current = { paused: false, stopped: false };
		const running = emptyTotals();
		const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
		let doneBytes = 0;
		setTotals(running);
		setBytes({ done: 0, total: totalBytes });
		setStartedAt(Date.now());
		setPhase("running");

		try {
			for (const file of files) {
				let header: string[] | null = null;
				let batch: DubEventPayload[] = [];
				const base = doneBytes;

				const flush = async () => {
					if (!batch.length) return;
					await waitWhilePaused();
					if (control.current.stopped) return;
					await send(batch, running);
					batch = [];
					setTotals({ ...running, missing: { ...running.missing } });
					setNow(Date.now());
				};

				for await (const row of readCsvRows(file, ({ bytesRead }) =>
					setBytes({ done: base + bytesRead, total: totalBytes })
				)) {
					if (control.current.stopped) break;
					if (!header) {
						header = row.map(headerKey);
						continue;
					}
					const get = (key: string) => {
						const index = header!.indexOf(key);
						return index >= 0 ? (row[index] ?? "").trim() : "";
					};
					if (
						get("trigger") &&
						get("trigger") !== "link" &&
						get("trigger") !== "qr"
					) {
						continue; // only clicks
					}
					const at = get("date");
					running.read += 1;
					if (at) {
						if (!running.first || at < running.first)
							running.first = at;
						if (!running.last || at > running.last)
							running.last = at;
					}
					const countryName = get("country");
					batch.push({
						id: get("clickid"),
						at,
						link: get("link"),
						country: countryCode(countryName),
						countryName,
						city: get("city"),
						device: get("device"),
						browser: get("browser"),
						os: get("os"),
						referrer: get("referrer"),
						referrerUrl: get("referrerurl"),
						ip: get("ipaddress"),
					});
					if (batch.length >= BATCH_SIZE) await flush();
				}
				await flush();
				doneBytes += file.size;
			}

			setPhase(control.current.stopped ? "stopped" : "done");
			dispatch(baseApi.util.invalidateTags(["Urls", "Analytics"]));
		} catch (error) {
			setPhase("stopped");
			notification.error(
				__("The import stopped"),
				`${getErrorMessage(error, __("Unknown error"))} ${__(
					"Run it again to continue; clicks already imported are skipped."
				)}`
			);
		}
	};

	const missingEntries = Object.entries(totals.missing).sort(
		(a, b) => b[1] - a[1]
	);
	const missingClicks = missingEntries.reduce((sum, [, n]) => sum + n, 0);
	const percent = bytes.total
		? Math.min(100, (bytes.done / bytes.total) * 100)
		: 0;
	const elapsed = now > startedAt ? now - startedAt : 0;
	const remaining =
		percent > 2 && phase === "running"
			? ((elapsed / percent) * (100 - percent)) / 1000
			: 0;

	const downloadMissing = () => {
		const csv = [
			"Short link,Skipped clicks",
			...missingEntries.map(([link, n]) => `${link},${n}`),
		].join("\n");
		const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
		const anchor = document.createElement("a");
		anchor.href = url;
		anchor.download = "dub-links-not-in-dashie-link.csv";
		anchor.click();
		URL.revokeObjectURL(url);
	};

	const busy = phase === "running" || phase === "paused";

	return (
		<div className="dub-events">
			{!busy ? (
				<div className="dub-events-pick">
					<input
						ref={inputRef}
						type="file"
						accept=".csv,text/csv"
						multiple
						hidden
						onChange={(event) => {
							const picked = Array.from(event.target.files ?? []);
							event.target.value = "";
							if (picked.length) void inspect(picked);
						}}
					/>
					<button
						type="button"
						className="dub-drop"
						onClick={() => inputRef.current?.click()}
						onDragOver={(event) => event.preventDefault()}
						onDrop={(event) => {
							event.preventDefault();
							const picked = Array.from(
								event.dataTransfer.files
							).filter((file) =>
								file.name.toLowerCase().endsWith(".csv")
							);
							if (picked.length) void inspect(picked);
						}}
					>
						<Upload aria-hidden="true" />
						<span className="dub-drop-title">
							{files.length
								? __("Choose different files")
								: __("Choose or drop Dub events CSV files")}
						</span>
						<span className="dub-drop-copy">
							{__(
								"You can add several files (e.g. one per month). Clicks already imported are skipped."
							)}
						</span>
					</button>
				</div>
			) : null}

			{files.length ? (
				<ul className="dub-files">
					{files.map((file) => (
						<li key={file.name + file.size}>
							<FileSpreadsheet aria-hidden="true" />
							<span className="dub-file-name">{file.name}</span>
							<span className="dub-file-size">
								{formatBytes(file.size)}
							</span>
						</li>
					))}
					{check?.range ? (
						<li className="dub-files-range">
							{sprintf(
								/* translators: %s: date range */
								__("Clicks from %s"),
								check.range
							)}
						</li>
					) : null}
				</ul>
			) : null}

			{check && (!check.ok || check.message) ? (
				<div className={`dub-note${check.ok ? "" : " dub-note-error"}`}>
					<AlertTriangle aria-hidden="true" />
					<p>{check.message}</p>
				</div>
			) : null}

			{phase === "ready" ? (
				<div className="dub-events-options">
					<SelectField
						label={__("Time zone of the dates in the file")}
						helperText={__(
							"Dub exports times in the time zone of the browser you exported from."
						)}
						value={timezone}
						onChange={setTimezone}
						options={zoneOptions}
					/>
					<div className="dub-events-start">
						<Button icon={Play} onClick={() => void start()}>
							{__("Import clicks")}
						</Button>
					</div>
				</div>
			) : null}

			{phase !== "idle" && phase !== "ready" ? (
				<div className="dub-progress">
					<div className="dub-progress-head">
						<span className="dub-progress-title">
							{phase === "done"
								? __("Import finished")
								: phase === "stopped"
									? __("Import stopped")
									: phase === "paused"
										? __("Paused")
										: __("Importing clicks…")}
						</span>
						<span className="dub-progress-meta">
							{phase === "running" && remaining
								? sprintf(
										/* translators: %s: time left */
										__("%s left"),
										formatDuration(remaining)
									)
								: `${Math.round(percent)}%`}
						</span>
					</div>
					<div className="dub-progress-track">
						<span style={{ width: `${percent}%` }} />
					</div>
					<dl className="dub-progress-stats">
						<div>
							<dt>{__("Imported")}</dt>
							<dd>{totals.inserted.toLocaleString()}</dd>
						</div>
						<div>
							<dt>{__("Already imported")}</dt>
							<dd>{totals.duplicates.toLocaleString()}</dd>
						</div>
						<div>
							<dt>{__("Link not found")}</dt>
							<dd>{missingClicks.toLocaleString()}</dd>
						</div>
						<div>
							<dt
								title={__(
									"Visits to a bare domain like listnr.link, with no short link. These aren’t link clicks, so they’re not imported."
								)}
							>
								{__("Domain-only visits")}
							</dt>
							<dd>{totals.rootVisits.toLocaleString()}</dd>
						</div>
					</dl>
					{totals.invalid > 0 ? (
						<p className="dub-progress-hint">
							{sprintf(
								/* translators: %s: number of rows */
								__(
									"%s rows couldn’t be read and were skipped."
								),
								totals.invalid.toLocaleString()
							)}
						</p>
					) : null}
					{busy ? (
						<div className="dub-progress-actions">
							<span className="dub-progress-hint">
								{__("Keep this tab open until it finishes.")}
							</span>
							{phase === "running" ? (
								<Button
									size="sm"
									variant="secondary"
									icon={Pause}
									onClick={() => {
										control.current.paused = true;
										setPhase("paused");
									}}
								>
									{__("Pause")}
								</Button>
							) : (
								<Button
									size="sm"
									variant="secondary"
									icon={Play}
									onClick={() => {
										control.current.paused = false;
										setPhase("running");
									}}
								>
									{__("Resume")}
								</Button>
							)}
							<Button
								size="sm"
								variant="ghost"
								icon={Square}
								onClick={() => {
									control.current.stopped = true;
									control.current.paused = false;
								}}
							>
								{__("Stop")}
							</Button>
						</div>
					) : null}
				</div>
			) : null}

			{phase === "done" ? (
				<div className="dub-done">
					<CheckCircle2 aria-hidden="true" />
					<p>
						{sprintf(
							/* translators: %s: number of clicks */
							_n(
								"%s click is now in DASHIE Link’s analytics.",
								"%s clicks are now in DASHIE Link’s analytics.",
								totals.inserted
							),
							totals.inserted.toLocaleString()
						)}{" "}
						{__(
							"Each link’s lifetime total stays the same: imported clicks replace the matching part of the total from the links import."
						)}
					</p>
				</div>
			) : null}

			{missingEntries.length && !busy ? (
				<div className="dub-missing">
					<div className="dub-missing-head">
						<p>
							{sprintf(
								/* translators: 1: clicks, 2: links */
								_n(
									"%1$s skipped click belongs to short links that aren’t in DASHIE Link yet (%2$s).",
									"%1$s skipped clicks belong to short links that aren’t in DASHIE Link yet (%2$s).",
									missingClicks
								),
								missingClicks.toLocaleString(),
								sprintf(
									/* translators: %s: number of links */
									_n(
										"%s link",
										"%s links",
										missingEntries.length
									),
									missingEntries.length.toLocaleString()
								)
							)}{" "}
							{__(
								"Import a newer Dub links export (step 1), then import this file again. Only the skipped clicks will be added."
							)}
						</p>
						<Button
							size="sm"
							variant="secondary"
							icon={Download}
							onClick={downloadMissing}
						>
							{__("Download list")}
						</Button>
					</div>
					<ul className="dub-missing-list">
						{missingEntries.slice(0, 8).map(([link, count]) => (
							<li key={link}>
								<code dir="ltr">{link}</code>
								<span>{count.toLocaleString()}</span>
							</li>
						))}
						{missingEntries.length > 8 ? (
							<li className="dub-missing-more">
								{sprintf(
									/* translators: %d: number of links */
									__("and %d more"),
									missingEntries.length - 8
								)}
							</li>
						) : null}
					</ul>
				</div>
			) : null}
		</div>
	);
}
