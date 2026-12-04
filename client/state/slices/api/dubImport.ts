/**
 * DashieLink: Dub events import endpoint.
 */
import baseApi from "./base";
import type { ApiDataResponse } from "./types";

export interface DubEventPayload {
	id: string;
	/** Local date/time as exported, e.g. "2026-12-04 14:46:33". */
	at: string;
	/** Short link, e.g. "listnr.link/abc123". */
	link: string;
	country?: string;
	countryName?: string;
	city?: string;
	device?: string;
	browser?: string;
	os?: string;
	referrer?: string;
	referrerUrl?: string;
	ip?: string;
}

export interface DubEventsResult {
	received: number;
	inserted: number;
	duplicates: number;
	invalid: number;
	/** Visits to a bare domain (e.g. "listnr.link"), which aren't link clicks. */
	rootVisits?: number;
	/** Short link → clicks skipped because the link isn't in DASHIE Link. */
	missing: Record<string, number>;
}

export const dubImportApi = baseApi.injectEndpoints({
	endpoints: (builder) => ({
		importDubEvents: builder.mutation<
			DubEventsResult,
			{ events: DubEventPayload[]; timezone: string }
		>({
			query: (body) => ({
				url: "imports/dub-events",
				method: "POST",
				body,
			}),
			transformResponse: (response: ApiDataResponse<DubEventsResult>) =>
				response.data as DubEventsResult,
		}),
	}),
});

export const { useImportDubEventsMutation } = dubImportApi;
