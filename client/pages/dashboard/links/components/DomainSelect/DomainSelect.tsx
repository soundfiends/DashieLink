/**
 * DashieLink: picker for the short domain a link lives on.
 *
 * Renders nothing when the user can only use one domain, so single-domain
 * installs look exactly like stock PeakURL.
 */
import { useEffect } from "react";

import { Select } from "@/components";
import { __, sprintf } from "@/i18n";
import { useShortDomains } from "./useShortDomains";

export interface DomainSelectProps {
	/** Selected domain ID ('' until domains load). */
	value: string;
	onChange: (domainId: string) => void;
	disabled?: boolean;
	id?: string;
	className?: string;
}

export default function DomainSelect({
	value,
	onChange,
	disabled,
	id,
	className,
}: DomainSelectProps) {
	const { pickerDomains, defaultDomainId } = useShortDomains();
	const domains = pickerDomains(value);

	/* Pick the user's default once domains arrive. */
	useEffect(() => {
		if (!value && defaultDomainId) {
			onChange(defaultDomainId);
		}
	}, [value, defaultDomainId, onChange]);

	if (domains.length < 2) {
		return null;
	}

	return (
		<Select
			id={id}
			value={value || defaultDomainId}
			onChange={(next) => onChange(String(next))}
			disabled={disabled}
			ariaLabel={__("Short domain")}
			className={
				className
					? `links-domain-select ${className}`
					: "links-domain-select"
			}
			options={domains.map((domain) => ({
				value: domain.id,
				label:
					domain.linksEnabled === false
						? sprintf(
								/* translators: %s is a hostname */
								__("%s (not for new links)"),
								domain.hostname
							)
						: domain.hostname,
			}))}
		/>
	);
}
