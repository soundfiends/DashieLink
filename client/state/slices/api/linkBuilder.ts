/**
 * DashieLink: link builder helper endpoints.
 */

import baseApi from "./base";
import type { ApiDataResponse } from "./types";

export interface LinkMetadata {
	title: string;
	description: string;
	image: string;
	url: string;
	siteName: string;
}

export const linkBuilderApi = baseApi.injectEndpoints({
	endpoints: (builder) => ({
		fetchLinkMetadata: builder.mutation<LinkMetadata, string>({
			query: (url) => ({
				url: "urls/metadata",
				method: "POST",
				body: { url },
			}),
			transformResponse: (response: ApiDataResponse<LinkMetadata>) =>
				response.data as LinkMetadata,
		}),
	}),
});

export const { useFetchLinkMetadataMutation } = linkBuilderApi;
