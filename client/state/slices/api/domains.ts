/**
 * DashieLink: short domain management endpoints.
 *
 * Domains are managed by administrators. Other users only see the domains
 * they are allowed to create links on.
 */

import baseApi from "./base";
import { URL_LIST_TAG } from "./tags";
import type { ApiDataResponse } from "./types";

export interface ShortDomain {
	id: string;
	hostname: string;
	/** Platform domain (the Site URL, where the dashboard runs). */
	isDefault: boolean;
	/** Domain new links start on. */
	isLinkDefault?: boolean;
	/** False when the domain is kept off new links (existing links still work). */
	linksEnabled?: boolean;
	/** Where visits to the bare domain go (admins only). */
	rootRedirectUrl?: string;
	baseUrl: string;
	/** Non-trashed links on the domain (admins only). */
	linkCount?: number;
	createdAt?: string;
	updatedAt?: string;
	/** DashieLink: DASHIE Link added this domain to cPanel (admins only). */
	cpanelManaged?: boolean;
	/** DashieLink: latest setup check (admins only). */
	setup?: DomainSetup | null;
	/** Set when automatic cPanel setup failed on create. */
	setupError?: string;
}

/** DashieLink: overall readiness of a short domain. */
export type DomainSetupStatus =
	| "connected"
	| "needs_cpanel"
	| "waiting_dns"
	| "points_elsewhere"
	| "securing"
	| "attention";

export interface DomainSetup {
	status: DomainSetupStatus;
	dns: {
		status: "ok" | "missing" | "elsewhere";
		current?: string[];
		knownAs?: string | null;
		cname?: string;
	};
	cpanel: {
		status: "ok" | "missing" | "not_connected" | "error";
		message?: string;
	};
	https: {
		status: "ok" | "pending" | "waiting" | "unreachable" | "unknown";
		message?: string;
	};
	serverIps: string[];
	checkedAt: string;
}

/** DashieLink: saved cPanel connection (never includes the token). */
export interface CpanelConnection {
	configured: boolean;
	url: string;
	username: string;
	tokenHint: string;
	test?: { mainDomain: string; domainCount: number };
}

export interface DomainsList {
	items: ShortDomain[];
	/** Domain new links default to for the current user. */
	defaultDomainId: string;
	/** Install-wide default domain for new links. */
	linkDefaultId?: string;
	/** True when the current user is limited to specific domains. */
	restricted: boolean;
	/** DashieLink: cPanel connection (admins only). */
	cpanel?: CpanelConnection | null;
	/** DashieLink: addresses short domains should point to (admins only). */
	serverIps?: string[];
	/** DashieLink: the hosting's nameservers (admins only). */
	nameservers?: string[];
}

export interface UserDomains {
	userId: string;
	domainIds: string[];
	/** True when the user can use every domain (no assignments). */
	allDomains: boolean;
}

export interface SaveDomainPayload {
	hostname?: string;
	rootRedirectUrl?: string;
	/** Make this the domain new links start on. */
	isLinkDefault?: boolean;
	/** Allow new links on this domain. */
	linksEnabled?: boolean;
}

const DOMAIN_TAGS = ["Domains"] as const;

export const domainsApi = baseApi.injectEndpoints({
	endpoints: (builder) => ({
		getDomains: builder.query<DomainsList, void>({
			query: () => ({ url: "domains", method: "GET" }),
			transformResponse: (response: ApiDataResponse<DomainsList>) =>
				response.data ?? {
					items: [],
					defaultDomainId: "",
					restricted: false,
				},
			providesTags: DOMAIN_TAGS,
		}),

		createDomain: builder.mutation<ShortDomain, SaveDomainPayload>({
			query: (body) => ({ url: "domains", method: "POST", body }),
			transformResponse: (response: ApiDataResponse<ShortDomain>) =>
				response.data as ShortDomain,
			invalidatesTags: (_result, error) => (error ? [] : DOMAIN_TAGS),
		}),

		updateDomain: builder.mutation<
			ShortDomain,
			SaveDomainPayload & { id: string }
		>({
			query: ({ id, ...body }) => ({
				url: `domains/${encodeURIComponent(id)}`,
				method: "PUT",
				body,
			}),
			transformResponse: (response: ApiDataResponse<ShortDomain>) =>
				response.data as ShortDomain,
			invalidatesTags: (_result, error) =>
				error ? [] : [...DOMAIN_TAGS, URL_LIST_TAG],
		}),

		deleteDomain: builder.mutation<void, string>({
			query: (id) => ({
				url: `domains/${encodeURIComponent(id)}`,
				method: "DELETE",
			}),
			invalidatesTags: (_result, error) => (error ? [] : DOMAIN_TAGS),
		}),

		/* DashieLink: cPanel connection + domain setup. */
		saveCpanel: builder.mutation<
			CpanelConnection,
			{ url: string; username: string; token?: string }
		>({
			query: (body) => ({ url: "domains/cpanel", method: "PUT", body }),
			transformResponse: (response: ApiDataResponse<CpanelConnection>) =>
				response.data as CpanelConnection,
			invalidatesTags: () => DOMAIN_TAGS,
		}),

		testCpanel: builder.mutation<
			{ mainDomain: string; domainCount: number },
			void
		>({
			query: () => ({ url: "domains/cpanel/test", method: "POST" }),
			transformResponse: (
				response: ApiDataResponse<{
					mainDomain: string;
					domainCount: number;
				}>
			) => response.data as { mainDomain: string; domainCount: number },
		}),

		disconnectCpanel: builder.mutation<void, void>({
			query: () => ({ url: "domains/cpanel", method: "DELETE" }),
			invalidatesTags: (_result, error) => (error ? [] : DOMAIN_TAGS),
		}),

		checkDomain: builder.mutation<ShortDomain, string>({
			query: (id) => ({
				url: `domains/${encodeURIComponent(id)}/check`,
				method: "POST",
			}),
			transformResponse: (response: ApiDataResponse<ShortDomain>) =>
				response.data as ShortDomain,
			invalidatesTags: (_result, error) => (error ? [] : DOMAIN_TAGS),
		}),

		setupDomain: builder.mutation<ShortDomain, string>({
			query: (id) => ({
				url: `domains/${encodeURIComponent(id)}/setup`,
				method: "POST",
			}),
			transformResponse: (response: ApiDataResponse<ShortDomain>) =>
				response.data as ShortDomain,
			invalidatesTags: () => DOMAIN_TAGS,
		}),

		getUserDomains: builder.query<UserDomains, string>({
			query: (userId) => ({
				url: `users/${encodeURIComponent(userId)}/domains`,
				method: "GET",
			}),
			transformResponse: (response: ApiDataResponse<UserDomains>) =>
				response.data as UserDomains,
			providesTags: (_result, _error, userId) => [
				{ type: "Domains", id: `user-${userId}` },
			],
		}),

		setUserDomains: builder.mutation<
			UserDomains,
			{ userId: string; domainIds: string[] }
		>({
			query: ({ userId, domainIds }) => ({
				url: `users/${encodeURIComponent(userId)}/domains`,
				method: "PUT",
				body: { domainIds },
			}),
			transformResponse: (response: ApiDataResponse<UserDomains>) =>
				response.data as UserDomains,
			invalidatesTags: (_result, error, { userId }) =>
				error ? [] : [{ type: "Domains", id: `user-${userId}` }],
		}),
	}),
});

export const {
	useGetDomainsQuery,
	useCreateDomainMutation,
	useUpdateDomainMutation,
	useDeleteDomainMutation,
	useGetUserDomainsQuery,
	useSetUserDomainsMutation,
	useSaveCpanelMutation,
	useTestCpanelMutation,
	useDisconnectCpanelMutation,
	useCheckDomainMutation,
	useSetupDomainMutation,
} = domainsApi;
