/**
 * DashieLink: Insights.
 *
 * Team-wide link performance: totals vs the previous period, clicks over
 * time, and ranked breakdowns. Click any row to filter the whole page.
 * Range and filters live in the URL so a view can be shared.
 */
import { useMemo } from "react";
import { useSearchParams } from "react-router";
import {
	ChartLine,
	ChartNoAxesColumn,
	Lock,
	MousePointerClick,
	UserRound,
	X,
} from "lucide-react";

import { Select, type SelectOption } from "@/components";
import { TrafficChart } from "@/components/charts";
import { useAdminAccess } from "@/hooks";
import { __, sprintf } from "@/i18n";
import { formatCount, formatNumber } from "@/shared/formatting";
import {
	useGetInsightsQuery,
	useGetLinkTagsQuery,
	useGetTeamQuery,
	type InsightsData,
	type InsightsFilterKey,
	type InsightsFilters,
	type InsightsItem,
	type InsightsRange,
} from "@/state/slices/api";
import { StatCard } from "@/pages/dashboard/components/StatsCards";
import { tagColorStyle } from "../links/components/Tags/tagColors";

import CustomRangePicker from "./CustomRangePicker";
import BreakdownPanel, {
	type BreakdownTab,
	type InsightsMetric,
} from "./BreakdownPanel";

const RANGES: { id: InsightsRange; label: () => string }[] = [
	{ id: "24h", label: () => __("24h") },
	{ id: "7d", label: () => __("7d") },
	{ id: "30d", label: () => __("30d") },
	{ id: "90d", label: () => __("90d") },
	{ id: "12m", label: () => __("12m") },
	{ id: "all", label: () => __("All") },
];

const FILTER_KEYS: InsightsFilterKey[] = [
	"link",
	"destination",
	"folder",
	"tag",
	"domain",
	"creator",
	"continent",
	"country",
	"city",
	"device",
	"browser",
	"os",
	"referrer",
	"refType",
	"utmSource",
	"utmMedium",
	"utmCampaign",
	"utmTerm",
	"utmContent",
];

/** Chip label for each filter, and the breakdown its value comes from. */
const FILTER_META: Record<
	InsightsFilterKey,
	{ label: () => string; source: keyof InsightsData["breakdowns"] }
> = {
	link: { label: () => __("Link"), source: "links" },
	destination: { label: () => __("Destination"), source: "destinations" },
	folder: { label: () => __("Folder"), source: "folders" },
	tag: { label: () => __("Tag"), source: "tags" },
	domain: { label: () => __("Domain"), source: "domains" },
	creator: { label: () => __("Created by"), source: "creators" },
	continent: { label: () => __("Continent"), source: "continents" },
	country: { label: () => __("Country"), source: "countries" },
	city: { label: () => __("City"), source: "cities" },
	device: { label: () => __("Device"), source: "devices" },
	browser: { label: () => __("Browser"), source: "browsers" },
	os: { label: () => __("OS"), source: "os" },
	referrer: { label: () => __("Referrer"), source: "referrers" },
	refType: { label: () => __("Source type"), source: "refTypes" },
	utmSource: { label: () => __("UTM source"), source: "utmSource" },
	utmMedium: { label: () => __("UTM medium"), source: "utmMedium" },
	utmCampaign: { label: () => __("UTM campaign"), source: "utmCampaign" },
	utmTerm: { label: () => __("UTM term"), source: "utmTerm" },
	utmContent: { label: () => __("UTM content"), source: "utmContent" },
};

function change(current: number, previous?: number | null) {
	if (previous === undefined || previous === null) return undefined;
	if (previous === 0) {
		return current > 0
			? { text: __("New"), tone: "positive" as const }
			: undefined;
	}
	const pct = ((current - previous) / previous) * 100;
	const rounded = Math.round(pct);
	return {
		text: `${rounded > 0 ? "+" : ""}${rounded}%`,
		tone:
			rounded > 0
				? ("positive" as const)
				: rounded < 0
					? ("negative" as const)
					: ("neutral" as const),
	};
}

const EMPTY: InsightsItem[] = [];

export default function InsightsPage() {
	const [params, setParams] = useSearchParams();
	const { isAdmin, canViewAnalytics } = useAdminAccess();

	const isDate = (value: string | null) =>
		Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
	const customRange =
		isDate(params.get("from")) && isDate(params.get("to"))
			? {
					from: params.get("from") as string,
					to: params.get("to") as string,
				}
			: null;
	const range: InsightsRange =
		params.get("range") === "custom" && customRange
			? "custom"
			: ((RANGES.find((item) => item.id === params.get("range"))?.id ??
					"30d") as InsightsRange);
	const metric: InsightsMetric =
		params.get("metric") === "visitors" ? "visitors" : "clicks";
	const chartType = params.get("chart") === "bar" ? "bar" : "line";

	const filters = useMemo(() => {
		const result: InsightsFilters = {};
		FILTER_KEYS.forEach((key) => {
			const value = params.get(key);
			if (value) result[key] = value;
		});
		return result;
	}, [params]);

	const { data, isFetching, isLoading, isError } = useGetInsightsQuery(
		{
			range,
			...(range === "custom" && customRange ? customRange : {}),
			...filters,
		},
		{ skip: !canViewAnalytics }
	);
	const { data: tagData } = useGetLinkTagsQuery();
	const { data: team = [] } = useGetTeamQuery(undefined, { skip: !isAdmin });

	const update = (changes: Record<string, string | null>) => {
		const next = new URLSearchParams(params);
		Object.entries(changes).forEach(([key, value]) => {
			if (value) next.set(key, value);
			else next.delete(key);
		});
		setParams(next, { replace: true });
	};

	const toggleFilter = (key: InsightsFilterKey, item: InsightsItem) =>
		update({ [key]: filters[key] === item.key ? null : item.key });

	const clearFilters = () =>
		update(Object.fromEntries(FILTER_KEYS.map((key) => [key, null])));

	const b = data?.breakdowns;
	const list = (key: keyof InsightsData["breakdowns"]) => b?.[key] ?? EMPTY;

	const chipLabel = (key: InsightsFilterKey, value: string) => {
		const meta = FILTER_META[key];
		const fromData = b?.[meta.source]?.find((item) => item.key === value);
		if (fromData) return fromData.label;
		if (key === "folder") {
			return (
				tagData?.brands.find((brand) => brand.id === value)?.name ??
				(value === "none" ? __("No folder") : value)
			);
		}
		if (key === "tag") {
			return (
				tagData?.items.find((tag) => tag.id === value)?.name ?? value
			);
		}
		if (key === "creator") {
			return team.find((person) => person.id === value)?.name ?? value;
		}
		return value === "(none)" ? __("(none)") : value;
	};

	const folderOptions: SelectOption<string>[] = [
		{ value: "", label: __("All folders") },
		...(tagData?.brands ?? []).map((brand) => ({
			value: brand.id,
			label: (
				<span className="inline-flex items-center gap-2">
					<span
						className="tag-picker-dot"
						style={tagColorStyle(brand.color)}
						aria-hidden="true"
					/>
					{brand.name}
				</span>
			),
		})),
		{ value: "none", label: __("No folder") },
	];
	const tagOptions: SelectOption<string>[] = [
		{ value: "", label: __("All tags") },
		...(tagData?.items ?? []).map((tag) => ({
			value: tag.id,
			label: (
				<span className="inline-flex items-center gap-2">
					<span
						className="tag-picker-dot"
						style={tagColorStyle(tag.color)}
						aria-hidden="true"
					/>
					{tag.name}
				</span>
			),
		})),
	];
	const creatorOptions: SelectOption<string>[] = [
		{ value: "", label: __("Everyone") },
		...team.map((person) => ({ value: person.id, label: person.name })),
	];

	const totals = data?.totals;
	const previous = totals?.previous;
	const topReferrer = list("referrers")[0];
	const periodNote =
		range === "all"
			? __("All time")
			: range === "custom" && customRange
				? (() => {
						const days =
							Math.round(
								(Date.parse(customRange.to) -
									Date.parse(customRange.from)) /
									86400000
							) + 1;
						return days === 1
							? __("vs the day before")
							: sprintf(__("vs previous %d days"), days);
					})()
				: __("vs previous period");

	const linkTabs: BreakdownTab[] = [
		{
			id: "short",
			label: __("Short Links"),
			views: [
				{
					id: "links",
					label: __("Links"),
					items: list("links"),
					filterKey: "link",
					icon: "favicon",
					showSublabel: true,
				},
				{
					id: "folders",
					label: __("Folders"),
					items: list("folders"),
					filterKey: "folder",
					icon: "folder",
				},
				{
					id: "tags",
					label: __("Tags"),
					items: list("tags"),
					filterKey: "tag",
					icon: "tag",
				},
				...(data?.scope === "all"
					? [
							{
								id: "creators",
								label: __("Team"),
								items: list("creators"),
								filterKey: "creator" as const,
								icon: "person" as const,
							},
						]
					: []),
				...(list("domains").length > 1
					? [
							{
								id: "domains",
								label: __("Domains"),
								items: list("domains"),
								filterKey: "domain" as const,
								icon: "domain" as const,
							},
						]
					: []),
			],
		},
		{
			id: "destinations",
			label: __("Destination URLs"),
			views: [
				{
					id: "destinations",
					label: __("Destinations"),
					items: list("destinations"),
					filterKey: "destination",
					icon: "favicon",
				},
			],
		},
	];

	const sourceTabs: BreakdownTab[] = [
		{
			id: "referrers",
			label: __("Referrers"),
			views: [
				{
					id: "domain",
					label: __("Domain"),
					items: list("referrers"),
					filterKey: "referrer",
					icon: "referrer",
				},
				{
					id: "type",
					label: __("Type"),
					items: list("refTypes"),
					filterKey: "refType",
					icon: "refType",
				},
			],
		},
		{
			id: "utm",
			label: __("UTM Parameters"),
			views: [
				["utmSource", __("Source")],
				["utmMedium", __("Medium")],
				["utmCampaign", __("Campaign")],
				["utmTerm", __("Term")],
				["utmContent", __("Content")],
			].map(([key, label]) => ({
				id: key as string,
				label: label as string,
				items: list(key as keyof InsightsData["breakdowns"]),
				filterKey: key as InsightsFilterKey,
				icon: "utm" as const,
			})),
		},
	];

	const locationTabs: BreakdownTab[] = [
		{
			id: "countries",
			label: __("Countries"),
			views: [
				{
					id: "countries",
					label: __("Countries"),
					items: list("countries"),
					filterKey: "country",
					icon: "flag",
				},
			],
		},
		{
			id: "cities",
			label: __("Cities"),
			views: [
				{
					id: "cities",
					label: __("Cities"),
					items: list("cities"),
					filterKey: "city",
					icon: "flag",
				},
			],
		},
		{
			id: "continents",
			label: __("Continents"),
			views: [
				{
					id: "continents",
					label: __("Continents"),
					items: list("continents"),
					filterKey: "continent",
					icon: "continent",
				},
			],
		},
	];

	const techTabs: BreakdownTab[] = [
		["devices", __("Devices"), "device", "device"],
		["browsers", __("Browsers"), "browser", "browser"],
		["os", __("OS"), "os", "os"],
	].map(([key, label, filterKey, icon]) => ({
		id: key as string,
		label: label as string,
		views: [
			{
				id: key as string,
				label: label as string,
				items: list(key as keyof InsightsData["breakdowns"]),
				filterKey: filterKey as InsightsFilterKey,
				icon: icon as "device" | "browser" | "os",
			},
		],
	}));

	if (!canViewAnalytics) {
		return (
			<div className="insights-locked">
				<Lock size={22} aria-hidden="true" />
				<h2>{__("Insights need analytics access")}</h2>
				<p>
					{__(
						"Ask an administrator to give your role the View Analytics capability."
					)}
				</p>
			</div>
		);
	}

	const activeFilters = FILTER_KEYS.filter((key) => filters[key]);
	const loading = isLoading || (isFetching && !data);

	return (
		<div className="insights-page" aria-busy={isFetching}>
			<header className="insights-hero">
				<div>
					<h1 className="insights-title">{__("Insights")}</h1>
					<p className="insights-subtitle">
						{data?.scope === "mine"
							? __(
									"How the links you created are performing. Click any row to filter."
								)
							: __(
									"How the team's short links are performing. Click any row to filter."
								)}
					</p>
				</div>
				<div
					className="insights-range"
					role="radiogroup"
					aria-label={__("Date range")}
				>
					{RANGES.map((item) => (
						<button
							key={item.id}
							type="button"
							role="radio"
							aria-checked={range === item.id}
							className={`insights-range-option${range === item.id ? " is-active" : ""}`}
							onClick={() =>
								update({
									range: item.id === "30d" ? null : item.id,
									from: null,
									to: null,
								})
							}
						>
							{item.label()}
						</button>
					))}
					<CustomRangePicker
						value={customRange}
						active={range === "custom"}
						onApply={(next) =>
							update({
								range: "custom",
								from: next.from,
								to: next.to,
							})
						}
					/>
				</div>
			</header>

			<div className="insights-toolbar">
				<div className="insights-toolbar-selects">
					{(tagData?.brands.length ?? 0) > 0 ? (
						<Select
							value={filters.folder ?? ""}
							onChange={(value) =>
								update({ folder: value || null })
							}
							options={folderOptions}
							ariaLabel={__("Filter by folder")}
							buttonClassName="form-control-compact"
							className="insights-select"
						/>
					) : null}
					{(tagData?.items.length ?? 0) > 0 ? (
						<Select
							value={filters.tag ?? ""}
							onChange={(value) => update({ tag: value || null })}
							options={tagOptions}
							ariaLabel={__("Filter by tag")}
							buttonClassName="form-control-compact"
							className="insights-select"
						/>
					) : null}
					{isAdmin && team.length > 1 ? (
						<Select
							value={filters.creator ?? ""}
							onChange={(value) =>
								update({ creator: value || null })
							}
							options={creatorOptions}
							ariaLabel={__("Filter by who created the link")}
							buttonClassName="form-control-compact"
							className="insights-select"
						/>
					) : null}
				</div>
				{activeFilters.length ? (
					<div className="insights-chips">
						{activeFilters.map((key) => (
							<button
								key={key}
								type="button"
								className="insights-chip"
								onClick={() => update({ [key]: null })}
								title={__("Remove filter")}
							>
								<span className="insights-chip-key">
									{FILTER_META[key].label()}
								</span>
								<span className="insights-chip-value">
									{chipLabel(key, filters[key] as string)}
								</span>
								<X size={12} aria-hidden="true" />
							</button>
						))}
						{activeFilters.length > 1 ? (
							<button
								type="button"
								className="insights-chip-clear"
								onClick={clearFilters}
							>
								{__("Clear all")}
							</button>
						) : null}
					</div>
				) : null}
			</div>

			{isError ? (
				<p className="insights-error">
					{__("Insights couldn't be loaded. Please try again.")}
				</p>
			) : null}

			<dl className="dashboard-stats-grid insights-stats">
				<StatCard
					label={__("Clicks")}
					value={formatNumber(totals?.clicks ?? 0)}
					valueTitle={formatCount(totals?.clicks ?? 0)}
					change={change(totals?.clicks ?? 0, previous?.clicks)}
					note={periodNote}
					isLoading={loading}
				/>
				<StatCard
					label={__("Visitors")}
					value={formatNumber(totals?.visitors ?? 0)}
					valueTitle={formatCount(totals?.visitors ?? 0)}
					change={change(totals?.visitors ?? 0, previous?.visitors)}
					note={periodNote}
					isLoading={loading}
				/>
				<StatCard
					label={__("Links clicked")}
					value={formatNumber(totals?.links ?? 0)}
					change={change(totals?.links ?? 0, previous?.links)}
					note={periodNote}
					isLoading={loading}
				/>
				<StatCard
					label={__("Top referrer")}
					value={topReferrer ? topReferrer.label : "—"}
					note={
						topReferrer && totals?.clicks
							? sprintf(
									__("%d%% of clicks"),
									Math.round(
										(topReferrer.clicks / totals.clicks) *
											100
									)
								)
							: __("No clicks yet")
					}
					isLoading={loading}
				/>
			</dl>

			<section className="insights-chart-card">
				<header className="insights-chart-header">
					<div
						className="insights-segment"
						role="radiogroup"
						aria-label={__("Metric")}
					>
						{(
							[
								["clicks", __("Clicks"), MousePointerClick],
								["visitors", __("Visitors"), UserRound],
							] as const
						).map(([id, label, Icon]) => (
							<button
								key={id}
								type="button"
								role="radio"
								aria-checked={metric === id}
								className={`insights-segment-option${metric === id ? " is-active" : ""}`}
								onClick={() =>
									update({
										metric: id === "clicks" ? null : id,
									})
								}
							>
								<Icon size={14} aria-hidden="true" />
								{label}
							</button>
						))}
					</div>
					<div
						className="insights-segment insights-segment-icons"
						role="radiogroup"
						aria-label={__("Chart style")}
					>
						<button
							type="button"
							role="radio"
							aria-checked={chartType === "line"}
							aria-label={__("Line chart")}
							className={`insights-segment-option${chartType === "line" ? " is-active" : ""}`}
							onClick={() => update({ chart: null })}
						>
							<ChartLine size={15} />
						</button>
						<button
							type="button"
							role="radio"
							aria-checked={chartType === "bar"}
							aria-label={__("Bar chart")}
							className={`insights-segment-option${chartType === "bar" ? " is-active" : ""}`}
							onClick={() => update({ chart: "bar" })}
						>
							<ChartNoAxesColumn size={15} />
						</button>
					</div>
				</header>
				<div className="insights-chart">
					{data ? (
						<TrafficChart
							data={data.timeseries}
							type={chartType}
							seriesMode={
								metric === "clicks" ? "clicks" : "unique"
							}
						/>
					) : (
						<div className="insights-chart-skeleton" />
					)}
				</div>
			</section>

			<div className="insights-grid">
				<BreakdownPanel
					tabs={linkTabs}
					metric={metric}
					tone="orange"
					filters={filters}
					onToggle={toggleFilter}
					isLoading={loading}
				/>
				<BreakdownPanel
					tabs={sourceTabs}
					metric={metric}
					tone="pink"
					filters={filters}
					onToggle={toggleFilter}
					isLoading={loading}
				/>
				<BreakdownPanel
					tabs={locationTabs}
					metric={metric}
					tone="blue"
					filters={filters}
					onToggle={toggleFilter}
					isLoading={loading}
				/>
				<BreakdownPanel
					tabs={techTabs}
					metric={metric}
					tone="green"
					filters={filters}
					onToggle={toggleFilter}
					isLoading={loading}
				/>
			</div>
		</div>
	);
}
