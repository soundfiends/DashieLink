/**
 * DashieLink: Insights (team-wide link analytics with filters).
 */

import baseApi from "./base";
import type { ApiDataResponse } from "./types";

export type InsightsRange =
	"24h" | "7d" | "30d" | "90d" | "12m" | "all" | "custom";

/** Keys that can filter Insights (and the matching breakdowns). */
export type InsightsFilterKey =
	| "link"
	| "destination"
	| "folder"
	| "tag"
	| "domain"
	| "creator"
	| "continent"
	| "country"
	| "city"
	| "device"
	| "browser"
	| "os"
	| "referrer"
	| "refType"
	| "utmSource"
	| "utmMedium"
	| "utmCampaign"
	| "utmTerm"
	| "utmContent";

export type InsightsFilters = Partial<Record<InsightsFilterKey, string>>;

export interface InsightsItem {
	key: string;
	label: string;
	clicks: number;
	visitors: number;
	sublabel?: string;
	title?: string;
	shortUrl?: string;
	destination?: string;
	color?: string | null;
	code?: string | null;
	avatarUrl?: string | null;
}

export interface InsightsTotals {
	clicks: number;
	visitors: number;
	links: number;
}

export interface InsightsData {
	range: InsightsRange;
	timezone: string;
	/** Custom range dates (Y-m-d), when range is custom. */
	from?: string | null;
	to?: string | null;
	scope: "all" | "mine";
	filters: InsightsFilters;
	totals: InsightsTotals & { previous: InsightsTotals | null };
	timeseries: {
		labels: string[];
		clicks: number[];
		unique: number[];
		granularity: "hour" | "day" | "month";
	};
	breakdowns: {
		links: InsightsItem[];
		destinations: InsightsItem[];
		folders: InsightsItem[];
		tags: InsightsItem[];
		creators: InsightsItem[];
		domains: InsightsItem[];
		referrers: InsightsItem[];
		refTypes: InsightsItem[];
		utmSource: InsightsItem[];
		utmMedium: InsightsItem[];
		utmCampaign: InsightsItem[];
		utmTerm: InsightsItem[];
		utmContent: InsightsItem[];
		countries: InsightsItem[];
		cities: InsightsItem[];
		continents: InsightsItem[];
		devices: InsightsItem[];
		browsers: InsightsItem[];
		os: InsightsItem[];
	};
}

export const insightsApi = baseApi.injectEndpoints({
	endpoints: (builder) => ({
		getInsights: builder.query<
			InsightsData,
			{
				range: InsightsRange;
				from?: string;
				to?: string;
			} & InsightsFilters
		>({
			query: (args) => {
				const params = new URLSearchParams();
				Object.entries(args).forEach(([key, value]) => {
					if (value) params.set(key, String(value));
				});
				return { url: `insights?${params.toString()}`, method: "GET" };
			},
			transformResponse: (response: ApiDataResponse<InsightsData>) =>
				response.data as InsightsData,
			providesTags: ["Analytics"],
			keepUnusedDataFor: 120,
		}),
	}),
});

export const { useGetInsightsQuery } = insightsApi;
