/**
 * DashieLink: choose which short domains a (non-admin) user can work with.
 *
 * No domains ticked means the user can use every domain.
 */
import { __ } from "@/i18n";
import { useGetDomainsQuery, useGetUserDomainsQuery } from "@/state/slices/api";

export interface UserDomainsFieldProps {
	userId: string;
	/** Edited selection, or null while untouched. */
	value: string[] | null;
	onChange: (domainIds: string[]) => void;
}

export function UserDomainsField({
	userId,
	value,
	onChange,
}: UserDomainsFieldProps) {
	const { data: domainsList } = useGetDomainsQuery();
	const { data: assigned, isLoading } = useGetUserDomainsQuery(userId);
	const domains = domainsList?.items ?? [];

	if (domains.length < 2) {
		return null;
	}

	const selected = value ?? assigned?.domainIds ?? [];
	const allDomains = selected.length === 0;

	const toggle = (domainId: string) => {
		onChange(
			selected.includes(domainId)
				? selected.filter((id) => id !== domainId)
				: [...selected, domainId]
		);
	};

	return (
		<fieldset className="users-domains-field" disabled={isLoading}>
			<legend className="form-field-label">{__("Short domains")}</legend>
			<label className="users-domains-option">
				<input
					type="checkbox"
					checked={allDomains}
					onChange={() => onChange([])}
				/>
				<span>{__("All domains")}</span>
			</label>
			{domains.map((domain) => (
				<label key={domain.id} className="users-domains-option">
					<input
						type="checkbox"
						checked={selected.includes(domain.id)}
						onChange={() => toggle(domain.id)}
					/>
					<bdi dir="ltr">{domain.hostname}</bdi>
				</label>
			))}
			<p className="form-field-helper">
				{__(
					"Limit this user to specific domains. They will only see, create and edit links on the domains you tick. Leave everything unticked (All domains) for full access."
				)}
			</p>
		</fieldset>
	);
}

export default UserDomainsField;
