/**
 * DashieLink: team directory (names + avatars) for "Created by".
 */

import baseApi from "./base";
import type { ApiDataResponse } from "./types";
import type { LinkCreator } from "@/api";

export const teamApi = baseApi.injectEndpoints({
	endpoints: (builder) => ({
		getTeam: builder.query<LinkCreator[], void>({
			query: () => ({ url: "team", method: "GET" }),
			transformResponse: (response: ApiDataResponse<LinkCreator[]>) =>
				response.data ?? [],
			keepUnusedDataFor: 600,
		}),
	}),
});

export const { useGetTeamQuery } = teamApi;
