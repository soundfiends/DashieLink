/**
 * DashieLink Insights: "Custom" range with start/end dates and presets.
 */
import { useState } from "react";
import { Popover, PopoverButton, PopoverPanel } from "@headlessui/react";
import { CalendarDays } from "lucide-react";

import { __, sprintf } from "@/i18n";
import { formatDateOnly } from "@/shared/dates";

export interface CustomRange {
	from: string;
	to: string;
}

function ymd(date: Date): string {
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function presets(): { label: string; range: CustomRange }[] {
	const today = new Date();
	const y = today.getFullYear();
	const m = today.getMonth();
	const yesterday = new Date(y, m, today.getDate() - 1);
	return [
		{ label: __("Today"), range: { from: ymd(today), to: ymd(today) } },
		{
			label: __("Yesterday"),
			range: { from: ymd(yesterday), to: ymd(yesterday) },
		},
		{
			label: __("This month"),
			range: { from: ymd(new Date(y, m, 1)), to: ymd(today) },
		},
		{
			label: __("Last month"),
			range: {
				from: ymd(new Date(y, m - 1, 1)),
				to: ymd(new Date(y, m, 0)),
			},
		},
		{
			label: __("This year"),
			range: { from: ymd(new Date(y, 0, 1)), to: ymd(today) },
		},
		{
			label: __("Last year"),
			range: {
				from: ymd(new Date(y - 1, 0, 1)),
				to: ymd(new Date(y - 1, 11, 31)),
			},
		},
	];
}

export function formatRangeLabel(range: CustomRange): string {
	const sameYear = range.from.slice(0, 4) === range.to.slice(0, 4);
	const from = formatDateOnly(range.from, {
		day: "numeric",
		month: "short",
		year: sameYear ? undefined : "numeric",
	});
	const to = formatDateOnly(range.to, {
		day: "numeric",
		month: "short",
		year: "numeric",
	});
	return range.from === range.to ? to : `${from} – ${to}`;
}

export default function CustomRangePicker({
	value,
	active,
	onApply,
}: {
	value: CustomRange | null;
	active: boolean;
	onApply: (range: CustomRange) => void;
}) {
	const today = ymd(new Date());
	const fallback = (): CustomRange => {
		const start = new Date();
		start.setDate(start.getDate() - 6);
		return { from: ymd(start), to: today };
	};
	const [draft, setDraft] = useState<CustomRange>(value ?? fallback());
	const canApply = Boolean(draft.from && draft.to);

	return (
		<Popover className="insights-custom">
			{({ close }) => (
				<>
					<PopoverButton
						type="button"
						className={`insights-range-option${active ? " is-active" : ""}`}
						aria-pressed={active}
						onClick={() => setDraft(value ?? fallback())}
					>
						<CalendarDays size={14} aria-hidden="true" />
						<span>
							{active && value
								? formatRangeLabel(value)
								: __("Custom")}
						</span>
					</PopoverButton>
					<PopoverPanel
						anchor={{ to: "bottom end", gap: 8, padding: 16 }}
						portal
						className="links-date-range-panel insights-custom-panel"
					>
						<p className="links-date-range-title">
							{__("Custom date range")}
						</p>
						<div className="insights-custom-presets">
							{presets().map((preset) => (
								<button
									key={preset.label}
									type="button"
									className={`insights-custom-preset${
										draft.from === preset.range.from &&
										draft.to === preset.range.to
											? " is-active"
											: ""
									}`}
									onClick={() => setDraft(preset.range)}
								>
									{preset.label}
								</button>
							))}
						</div>
						<div className="links-date-range-fields">
							<label className="links-date-range-field">
								<span>{__("From")}</span>
								<input
									type="date"
									className="form-control-base"
									value={draft.from}
									max={draft.to || today}
									onChange={(event) =>
										setDraft({
											...draft,
											from: event.target.value,
										})
									}
								/>
							</label>
							<label className="links-date-range-field">
								<span>{__("To")}</span>
								<input
									type="date"
									className="form-control-base"
									value={draft.to}
									min={draft.from}
									max={today}
									onChange={(event) =>
										setDraft({
											...draft,
											to: event.target.value,
										})
									}
								/>
							</label>
						</div>
						<p className="links-date-range-summary">
							{canApply
								? sprintf(
										__("Showing %s"),
										formatRangeLabel(draft)
									)
								: __("Choose a start and end date.")}
						</p>
						<div className="links-date-range-actions">
							<button
								type="button"
								className="links-date-range-apply"
								disabled={!canApply}
								onClick={() => {
									onApply(
										draft.from <= draft.to
											? draft
											: { from: draft.to, to: draft.from }
									);
									close();
								}}
							>
								{__("Apply")}
							</button>
						</div>
					</PopoverPanel>
				</>
			)}
		</Popover>
	);
}
