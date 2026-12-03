/**
 * DashieLink: link tag endpoints.
 */

import baseApi from "./base";
import { URL_LIST_TAG } from "./tags";
import type { ApiDataResponse } from "./types";
import type { LinkBrand, LinkTag } from "@/api";

export interface ManagedTag extends LinkTag {
	/** Non-trashed links using the tag (tag managers only). */
	linkCount?: number;
}

export interface TagsList {
	items: ManagedTag[];
	/** DashieLink: brands (link folders) with link counts. */
	brands: LinkBrand[];
	/** Links not in any brand folder. */
	unfiledCount: number;
	/** Every new link must have at least one tag. */
	requireTags: boolean;
	/** Current user can create, edit and delete tags. */
	canManage: boolean;
	/** Current user can change tag settings (admins). */
	canConfigure: boolean;
	colors: string[];
	maxPerLink: number;
}

export interface SaveTagPayload {
	name?: string;
	color?: string;
	brandId?: string | null;
}

export interface SaveBrandPayload {
	name?: string;
	color?: string;
}

const LINK_TAG_TAGS = ["Tags"] as const;

export const linkTagsApi = baseApi.injectEndpoints({
	endpoints: (builder) => ({
		getLinkTags: builder.query<TagsList, void>({
			query: () => ({ url: "tags", method: "GET" }),
			transformResponse: (response: ApiDataResponse<TagsList>) =>
				response.data ?? {
					items: [],
					brands: [],
					unfiledCount: 0,
					requireTags: false,
					canManage: false,
					canConfigure: false,
					colors: [],
					maxPerLink: 10,
				},
			providesTags: LINK_TAG_TAGS,
		}),

		createLinkTag: builder.mutation<ManagedTag, SaveTagPayload>({
			query: (body) => ({ url: "tags", method: "POST", body }),
			transformResponse: (response: ApiDataResponse<ManagedTag>) =>
				response.data as ManagedTag,
			invalidatesTags: (_result, error) => (error ? [] : LINK_TAG_TAGS),
		}),

		updateLinkTag: builder.mutation<
			ManagedTag,
			SaveTagPayload & { id: string }
		>({
			query: ({ id, ...body }) => ({
				url: `tags/${encodeURIComponent(id)}`,
				method: "PUT",
				body,
			}),
			transformResponse: (response: ApiDataResponse<ManagedTag>) =>
				response.data as ManagedTag,
			invalidatesTags: (_result, error) =>
				error ? [] : [...LINK_TAG_TAGS, URL_LIST_TAG],
		}),

		deleteLinkTag: builder.mutation<void, string>({
			query: (id) => ({
				url: `tags/${encodeURIComponent(id)}`,
				method: "DELETE",
			}),
			invalidatesTags: (_result, error) =>
				error ? [] : [...LINK_TAG_TAGS, URL_LIST_TAG],
		}),

		createBrand: builder.mutation<LinkBrand, SaveBrandPayload>({
			query: (body) => ({ url: "brands", method: "POST", body }),
			transformResponse: (response: ApiDataResponse<LinkBrand>) =>
				response.data as LinkBrand,
			invalidatesTags: (_result, error) => (error ? [] : LINK_TAG_TAGS),
		}),

		updateBrand: builder.mutation<
			LinkBrand,
			SaveBrandPayload & { id: string }
		>({
			query: ({ id, ...body }) => ({
				url: `brands/${encodeURIComponent(id)}`,
				method: "PUT",
				body,
			}),
			transformResponse: (response: ApiDataResponse<LinkBrand>) =>
				response.data as LinkBrand,
			invalidatesTags: (_result, error) =>
				error ? [] : [...LINK_TAG_TAGS, URL_LIST_TAG],
		}),

		deleteBrand: builder.mutation<void, string>({
			query: (id) => ({
				url: `brands/${encodeURIComponent(id)}`,
				method: "DELETE",
			}),
			invalidatesTags: (_result, error) =>
				error ? [] : [...LINK_TAG_TAGS, URL_LIST_TAG],
		}),

		updateLinkTagSettings: builder.mutation<
			{ requireTags: boolean },
			{ requireTags: boolean }
		>({
			query: (body) => ({ url: "tags/settings", method: "PUT", body }),
			transformResponse: (
				response: ApiDataResponse<{ requireTags: boolean }>
			) => response.data ?? { requireTags: false },
			invalidatesTags: (_result, error) => (error ? [] : LINK_TAG_TAGS),
		}),
	}),
});

export const {
	useGetLinkTagsQuery,
	useCreateLinkTagMutation,
	useUpdateLinkTagMutation,
	useDeleteLinkTagMutation,
	useUpdateLinkTagSettingsMutation,
	useCreateBrandMutation,
	useUpdateBrandMutation,
	useDeleteBrandMutation,
} = linkTagsApi;
