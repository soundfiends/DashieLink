/**
 * DashieLink: labelled tag picker used on the link forms.
 */
import { useId } from "react";

import { __ } from "@/i18n";

import TagPicker from "./TagPicker";
import { useTagsRequired } from "./useTagsRequired";

export interface LinkTagsFieldProps {
	value: string[];
	onChange: (tagIds: string[]) => void;
	error?: string;
	/** Use the boxed, prominent layout (create form). */
	prominent?: boolean;
}

export default function LinkTagsField({
	value,
	onChange,
	error,
	prominent = false,
}: LinkTagsFieldProps) {
	const inputId = useId();
	const required = useTagsRequired();

	return (
		<div className={prominent ? "links-form-tags" : undefined}>
			<div className="links-form-tags-header">
				<label
					htmlFor={inputId}
					className="links-form-field-label !mb-0"
				>
					{__("Tags")}
					{required ? (
						<span
							className="links-form-tags-required"
							aria-hidden="true"
						>
							*
						</span>
					) : null}
				</label>
				<span className="links-form-tags-hint">
					{required
						? __(
								"Required — tags power reporting across brands and shows."
							)
						: __("Tag links so they can be grouped in reports.")}
				</span>
			</div>
			<TagPicker
				id={inputId}
				value={value}
				onChange={onChange}
				invalid={Boolean(error)}
			/>
			{error ? (
				<p className="links-form-tags-error" role="alert">
					{error}
				</p>
			) : null}
		</div>
	);
}
