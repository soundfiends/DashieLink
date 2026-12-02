import { useGetDomainsQuery } from "@/state/slices/api";

/** Hook exposing the current user's domains and default domain ID. */
export function useShortDomains() {
	const { data, isLoading } = useGetDomainsQuery();

	return {
		domains: data?.items ?? [],
		defaultDomainId: data?.defaultDomainId ?? "",
		isLoading,
	};
}
