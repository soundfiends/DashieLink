/**
 * DashieLink: Settings → Link Health.
 */

import baseApi from "./base";
import type { ApiDataResponse } from "./types";

export interface HealthCounts {
	total: number;
	healthy: number;
	slow: number;
	problems: number;
	unchecked: number;
}

export interface HealthAttentionLink {
	id: string;
	shortLabel: string;
	shortUrl: string;
	destinationUrl: string;
	title: string;
	status: string;
	responseCode: number | null;
	responseTimeMs: number | null;
	errorMessage: string | null;
	checkedAt: string;
	createdBy: string | null;
}

export interface HealthSchedule {
	available: boolean;
	enabled?: boolean;
	intervalSeconds?: number;
	preferredTime?: string | null;
	nextRunAt?: string | null;
	lastRunAt?: string | null;
	lastSummary?: string | null;
	timezone?: string;
}

export interface HealthAlertSettings {
	banner: boolean;
	email: boolean;
	recipients: string;
	adminEmails: string[];
}

export type HealthRunScope =
	| "all"
	| "created_24h"
	| "created_7d"
	| "created_30d"
	| "created_90d"
	| "problems"
	| "stale_7d";

export interface HealthRun {
	id: string;
	scope: HealthRunScope;
	startedAt: string;
	finishedAt?: string;
	total: number;
	checked: number;
	counts: HealthCounts | [];
	status: "running" | "done" | "cancelled";
}

export interface HealthOverview {
	counts: HealthCounts;
	attention: HealthAttentionLink[];
	schedule: HealthSchedule;
	alerts: HealthAlertSettings;
	run: HealthRun | null;
}

const TAGS = ["HealthCenter" as const];

const data = <T>(response: ApiDataResponse<T>) => response.data as T;

export const healthCenterApi = baseApi
	.enhanceEndpoints({ addTagTypes: ["HealthCenter"] })
	.injectEndpoints({
		endpoints: (builder) => ({
			getHealthOverview: builder.query<HealthOverview, void>({
				query: () => ({ url: "health/overview", method: "GET" }),
				transformResponse: data<HealthOverview>,
				providesTags: TAGS,
			}),
			getHealthSummary: builder.query<
				{ problems: number; slow: number; banner: boolean },
				void
			>({
				query: () => ({ url: "health/summary", method: "GET" }),
				transformResponse: data<{
					problems: number;
					slow: number;
					banner: boolean;
				}>,
				providesTags: TAGS,
			}),
			updateHealthSchedule: builder.mutation<
				HealthSchedule,
				Partial<{
					enabled: boolean;
					intervalSeconds: number;
					preferredTime: string | null;
				}>
			>({
				query: (body) => ({
					url: "health/schedule",
					method: "PUT",
					body,
				}),
				transformResponse: data<HealthSchedule>,
				invalidatesTags: (_r, error) => (error ? [] : TAGS),
			}),
			updateHealthAlerts: builder.mutation<
				HealthAlertSettings,
				Partial<{ banner: boolean; email: boolean; recipients: string }>
			>({
				query: (body) => ({
					url: "health/alerts",
					method: "PUT",
					body,
				}),
				transformResponse: data<HealthAlertSettings>,
				invalidatesTags: (_r, error) => (error ? [] : TAGS),
			}),
			startHealthRun: builder.mutation<HealthRun, HealthRunScope>({
				query: (scope) => ({
					url: "health/run",
					method: "POST",
					body: { scope },
				}),
				transformResponse: data<HealthRun>,
			}),
			continueHealthRun: builder.mutation<HealthRun, void>({
				query: () => ({ url: "health/run/next", method: "POST" }),
				transformResponse: data<HealthRun>,
			}),
			cancelHealthRun: builder.mutation<HealthRun | null, void>({
				query: () => ({ url: "health/run", method: "DELETE" }),
				transformResponse: data<HealthRun | null>,
				invalidatesTags: TAGS,
			}),
		}),
	});

export const {
	useGetHealthOverviewQuery,
	useGetHealthSummaryQuery,
	useUpdateHealthScheduleMutation,
	useUpdateHealthAlertsMutation,
	useStartHealthRunMutation,
	useContinueHealthRunMutation,
	useCancelHealthRunMutation,
} = healthCenterApi;
