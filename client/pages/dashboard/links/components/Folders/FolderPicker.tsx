/**
 * DashieLink: searchable brand-folder picker (Dub-style).
 *
 * "Links" is the default folder (no brand). Each brand is a folder.
 */
import { useMemo, useState } from "react";
import {
	Combobox,
	ComboboxButton,
	ComboboxInput,
	ComboboxOption,
	ComboboxOptions,
} from "@headlessui/react";
import { Check, ChevronsUpDown } from "lucide-react";

import { __, sprintf } from "@/i18n";
import { formatCount } from "@/shared/formatting";
import { useGetLinkTagsQuery } from "@/state/slices/api";

import FolderIcon from "./FolderIcon";

interface FolderOption {
	id: string;
	name: string;
	color: string | null;
	count?: number;
}

export interface FolderPickerProps {
	/** Brand ID, or "" for the default Links folder. */
	value: string;
	onChange: (folderId: string) => void;
	id?: string;
	/** Shown under the control when the folder was picked from a tag. */
	autoNote?: string | null;
}

export default function FolderPicker({
	value,
	onChange,
	id,
	autoNote,
}: FolderPickerProps) {
	const { data } = useGetLinkTagsQuery();
	const [query, setQuery] = useState("");

	const options = useMemo<FolderOption[]>(
		() => [
			{
				id: "",
				name: __("Links"),
				color: null,
				count: data?.unfiledCount,
			},
			...(data?.brands ?? []).map((brand) => ({
				id: brand.id,
				name: brand.name,
				color: brand.color,
				count: brand.linkCount,
			})),
		],
		[data]
	);

	const selected: FolderOption = options.find(
		(option) => option.id === value
	) ??
		options[0] ?? { id: "", name: __("Links"), color: null };
	const needle = query.trim().toLowerCase();
	const filtered = needle
		? options.filter((option) => option.name.toLowerCase().includes(needle))
		: options;

	return (
		<Combobox
			value={selected}
			by="id"
			onChange={(next: FolderOption | null) => {
				if (next) onChange(next.id);
			}}
			onClose={() => setQuery("")}
		>
			<div className="folder-picker">
				<ComboboxButton
					id={id}
					className="folder-picker-button"
					aria-label={sprintf(
						/* translators: %s is a folder name */
						__("Folder: %s"),
						selected.name
					)}
				>
					<FolderIcon color={selected.color} />
					<span className="folder-picker-name">{selected.name}</span>
					<ChevronsUpDown
						size={14}
						className="folder-picker-chevron"
						aria-hidden="true"
					/>
				</ComboboxButton>
				{autoNote ? (
					<p className="folder-picker-note">{autoNote}</p>
				) : null}
			</div>

			<ComboboxOptions
				anchor="bottom start"
				className="folder-picker-options"
				modal={false}
			>
				<div className="folder-picker-search">
					<ComboboxInput
						className="folder-picker-input"
						placeholder={__("Search folders…")}
						value={query}
						onChange={(event) => setQuery(event.target.value)}
						autoComplete="off"
					/>
				</div>
				{filtered.map((option) => (
					<ComboboxOption
						key={option.id || "links"}
						value={option}
						className="folder-picker-option"
					>
						{({ selected: isSelected }) => (
							<>
								<FolderIcon color={option.color} />
								<span className="folder-picker-option-name">
									{option.name}
								</span>
								{isSelected ? (
									<Check
										size={15}
										className="folder-picker-check"
									/>
								) : typeof option.count === "number" &&
								  option.count > 0 ? (
									<span className="folder-picker-count">
										{formatCount(option.count)}
									</span>
								) : null}
							</>
						)}
					</ComboboxOption>
				))}
				{!filtered.length ? (
					<div className="folder-picker-empty">
						{__("No folders match your search.")}
					</div>
				) : null}
			</ComboboxOptions>
		</Combobox>
	);
}
