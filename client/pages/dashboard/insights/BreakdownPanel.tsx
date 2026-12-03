/**
 * DashieLink Insights: a card of ranked rows with tabs (Dub-style).
 *
 * Each row's bar shows its share of the top value. Clicking a row filters
 * the whole page by it; clicking it again removes the filter.
 */
import { useMemo, useState } from "react";
import {
	Dialog,
	DialogBackdrop,
	DialogPanel,
	DialogTitle,
} from "@headlessui/react";
import { MousePointerClick, Search, UserRound, X } from "lucide-react";

import { __, sprintf } from "@/i18n";
import { formatCount } from "@/shared/formatting";
import type {
	InsightsFilterKey,
	InsightsFilters,
	InsightsItem,
} from "@/state/slices/api";

import RowIcon, { type RowIconKind } from "./RowIcon";

export type InsightsMetric = "clicks" | "visitors";

export interface BreakdownView {
	id: string;
	label: string;
	items: InsightsItem[];
	filterKey: InsightsFilterKey;
	icon: RowIconKind;
	/** Show the item's sublabel (e.g. destination) under the label. */
	showSublabel?: boolean;
}

export interface BreakdownTab {
	id: string;
	label: string;
	/** One view, or several shown as sub-tabs. */
	views: BreakdownView[];
}

const VISIBLE_ROWS = 7;

function Rows({
	view,
	items,
	metric,
	max,
	filters,
	onToggle,
}: {
	view: BreakdownView;
	items: InsightsItem[];
	metric: InsightsMetric;
	max: number;
	filters: InsightsFilters;
	onToggle: (key: InsightsFilterKey, item: InsightsItem) => void;
}) {
	return (
		<ul className="insights-rows">
			{items.map((item) => {
				const value = item[metric];
				const share = max > 0 ? Math.max(2, (value / max) * 100) : 0;
				const active = filters[view.filterKey] === item.key;
				return (
					<li key={item.key}>
						<button
							type="button"
							className={`insights-row${active ? " is-active" : ""}`}
							onClick={() => onToggle(view.filterKey, item)}
							title={
								active
									? __("Remove this filter")
									: sprintf(__("Filter by %s"), item.label)
							}
						>
							<span
								className="insights-row-bar"
								style={{ width: `${share}%` }}
								aria-hidden="true"
							/>
							<RowIcon kind={view.icon} item={item} />
							<span className="insights-row-copy">
								<span
									className="insights-row-label"
									title={item.title || item.label}
								>
									{item.label}
								</span>
								{view.showSublabel && item.sublabel ? (
									<span className="insights-row-sublabel">
										{item.sublabel.replace(
											/^https?:\/\//,
											""
										)}
									</span>
								) : null}
							</span>
							<span className="insights-row-value">
								{formatCount(value)}
							</span>
						</button>
					</li>
				);
			})}
		</ul>
	);
}

export default function BreakdownPanel({
	tabs,
	metric,
	tone,
	filters,
	onToggle,
	isLoading = false,
}: {
	tabs: BreakdownTab[];
	metric: InsightsMetric;
	tone: "orange" | "pink" | "blue" | "green" | "violet";
	filters: InsightsFilters;
	onToggle: (key: InsightsFilterKey, item: InsightsItem) => void;
	isLoading?: boolean;
}) {
	const [tabId, setTabId] = useState(tabs[0]?.id ?? "");
	const [viewIds, setViewIds] = useState<Record<string, string>>({});
	const [showAll, setShowAll] = useState(false);
	const [query, setQuery] = useState("");

	const tab = tabs.find((candidate) => candidate.id === tabId) ?? tabs[0];
	const view =
		tab?.views.find((candidate) => candidate.id === viewIds[tab.id]) ??
		tab?.views[0];

	const sorted = useMemo(
		() => [...(view?.items ?? [])].sort((a, b) => b[metric] - a[metric]),
		[view, metric]
	);
	const max = sorted[0]?.[metric] ?? 0;
	const filtered = query.trim()
		? sorted.filter((item) =>
				`${item.label} ${item.sublabel ?? ""}`
					.toLowerCase()
					.includes(query.trim().toLowerCase())
			)
		: sorted;

	if (!tab || !view) {
		return null;
	}

	const MetricIcon = metric === "clicks" ? MousePointerClick : UserRound;

	return (
		<section className={`insights-panel insights-tone-${tone}`}>
			<header className="insights-panel-header">
				<div className="insights-tabs" role="tablist">
					{tabs.map((candidate) => (
						<button
							key={candidate.id}
							type="button"
							role="tab"
							aria-selected={candidate.id === tab.id}
							className={`insights-tab${candidate.id === tab.id ? " is-active" : ""}`}
							onClick={() => setTabId(candidate.id)}
						>
							{candidate.label}
						</button>
					))}
				</div>
				<span className="insights-panel-metric">
					<MetricIcon size={13} aria-hidden="true" />
					{metric === "clicks" ? __("Clicks") : __("Visitors")}
				</span>
			</header>

			{tab.views.length > 1 ? (
				<div className="insights-subtabs" role="tablist">
					{tab.views.map((candidate) => (
						<button
							key={candidate.id}
							type="button"
							role="tab"
							aria-selected={candidate.id === view.id}
							className={`insights-subtab${candidate.id === view.id ? " is-active" : ""}`}
							onClick={() =>
								setViewIds((previous) => ({
									...previous,
									[tab.id]: candidate.id,
								}))
							}
						>
							{candidate.label}
						</button>
					))}
				</div>
			) : null}

			<div className="insights-panel-body">
				{isLoading ? (
					<ul className="insights-rows" aria-hidden="true">
						{Array.from({ length: 5 }, (_, index) => (
							<li key={index}>
								<span
									className="insights-row-skeleton"
									style={{ width: `${90 - index * 15}%` }}
								/>
							</li>
						))}
					</ul>
				) : sorted.length === 0 ? (
					<p className="insights-empty">
						{__("No clicks for this period yet.")}
					</p>
				) : (
					<>
						<Rows
							view={view}
							items={sorted.slice(0, VISIBLE_ROWS)}
							metric={metric}
							max={max}
							filters={filters}
							onToggle={onToggle}
						/>
						{sorted.length > VISIBLE_ROWS ? (
							<div className="insights-more">
								<button
									type="button"
									className="insights-more-button"
									onClick={() => setShowAll(true)}
								>
									{sprintf(
										__("View all %s"),
										formatCount(sorted.length)
									)}
								</button>
							</div>
						) : null}
					</>
				)}
			</div>

			<Dialog
				open={showAll}
				onClose={() => {
					setShowAll(false);
					setQuery("");
				}}
				className="insights-dialog"
			>
				<DialogBackdrop transition className="dialog-backdrop" />
				<div className="insights-dialog-wrapper">
					<DialogPanel
						transition
						className={`insights-dialog-panel dialog-transition insights-tone-${tone}`}
					>
						<header className="insights-dialog-header">
							<DialogTitle className="insights-dialog-title">
								{tab.views.length > 1
									? `${tab.label} · ${view.label}`
									: tab.label}
							</DialogTitle>
							<button
								type="button"
								className="insights-dialog-close"
								onClick={() => {
									setShowAll(false);
									setQuery("");
								}}
								aria-label={__("Close")}
							>
								<X size={16} />
							</button>
						</header>
						<label className="insights-dialog-search">
							<Search size={15} aria-hidden="true" />
							<input
								type="search"
								value={query}
								onChange={(event) =>
									setQuery(event.target.value)
								}
								placeholder={__("Search…")}
								aria-label={__("Search this list")}
							/>
						</label>
						<div className="insights-dialog-body">
							{filtered.length ? (
								<Rows
									view={view}
									items={filtered}
									metric={metric}
									max={max}
									filters={filters}
									onToggle={(key, item) => {
										onToggle(key, item);
										setShowAll(false);
										setQuery("");
									}}
								/>
							) : (
								<p className="insights-empty">
									{__("Nothing matches your search.")}
								</p>
							)}
						</div>
					</DialogPanel>
				</div>
			</Dialog>
		</section>
	);
}
