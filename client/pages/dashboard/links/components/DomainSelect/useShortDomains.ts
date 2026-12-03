import { useCallback, useMemo } from "react";

import { useGetDomainsQuery, type ShortDomain } from "@/state/slices/api";

/**
 * Hook exposing the current user's domains and the domain new links start on.
 *
 * `domains` lists every domain the user can see (for labels and filters);
 * `linkDomains` only those that accept new links.
 */
export function useShortDomains() {
	const { data, isLoading } = useGetDomainsQuery();
	const domains = useMemo(() => data?.items ?? [], [data]);
	const linkDomains = useMemo(
		() => domains.filter((domain) => domain.linksEnabled !== false),
		[domains]
	);

	/**
	 * Domains to offer in a picker: those open to new links, plus the domain a
	 * link is already on (so editing a link never moves it by accident).
	 */
	const pickerDomains = useCallback(
		(currentId?: string): ShortDomain[] => {
			const current = currentId
				? domains.find((domain) => domain.id === currentId)
				: undefined;
			return current && current.linksEnabled === false
				? [...linkDomains, current]
				: linkDomains;
		},
		[domains, linkDomains]
	);

	return {
		domains,
		linkDomains,
		pickerDomains,
		defaultDomainId: data?.defaultDomainId ?? "",
		isLoading,
	};
}
