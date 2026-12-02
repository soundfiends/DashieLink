import { useGetLinkTagsQuery } from "@/state/slices/api";

/** Whether the install requires a tag on every new link. */
export function useTagsRequired(): boolean {
	const { data } = useGetLinkTagsQuery();
	return Boolean(data?.requireTags);
}
