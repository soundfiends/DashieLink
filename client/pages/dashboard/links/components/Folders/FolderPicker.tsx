/**
 * DashieLink: searchable brand-folder picker (Dub-style).
 *
 * "Links" is the default folder (no brand). Each brand is a folder.
 *
 * Built on a Popover anchored to the button. (A Combobox anchors its menu
 * to its search input, which lives inside the menu here, so the menu
 * chased itself across the screen.)
 */
import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Popover, PopoverButton, PopoverPanel } from "@headlessui/react";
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
	const [active, setActive] = useState(0);
	const listRef = useRef<HTMLDivElement>(null);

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

	const focusOption = (index: number) => {
		const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>(
			"[data-folder-option]"
		);
		buttons?.[index]?.focus();
	};

	return (
		<Popover className="folder-picker">
			{({ close }) => {
				const choose = (option: FolderOption) => {
					onChange(option.id);
					setQuery("");
					close();
				};

				const onSearchKey = (
					event: KeyboardEvent<HTMLInputElement>
				) => {
					if (event.key === "ArrowDown") {
						event.preventDefault();
						focusOption(0);
					} else if (event.key === "Enter") {
						event.preventDefault();
						const first = filtered[active] ?? filtered[0];
						if (first) choose(first);
					}
				};

				const onOptionKey = (
					event: KeyboardEvent<HTMLButtonElement>,
					index: number
				) => {
					if (event.key === "ArrowDown") {
						event.preventDefault();
						focusOption(Math.min(index + 1, filtered.length - 1));
					} else if (event.key === "ArrowUp") {
						event.preventDefault();
						if (index === 0) {
							listRef.current
								?.querySelector<HTMLInputElement>("input")
								?.focus();
						} else {
							focusOption(index - 1);
						}
					}
				};

				return (
					<>
						<PopoverButton
							id={id}
							className="folder-picker-button"
							aria-label={sprintf(
								/* translators: %s is a folder name */
								__("Folder: %s"),
								selected.name
							)}
						>
							<FolderIcon color={selected.color} />
							<span className="folder-picker-name">
								{selected.name}
							</span>
							<ChevronsUpDown
								size={14}
								className="folder-picker-chevron"
								aria-hidden="true"
							/>
						</PopoverButton>
						{autoNote ? (
							<p className="folder-picker-note">{autoNote}</p>
						) : null}

						<PopoverPanel
							anchor={{ to: "bottom start", gap: 4 }}
							className="folder-picker-options"
							focus
						>
							<div ref={listRef}>
								<div className="folder-picker-search">
									<input
										type="text"
										className="folder-picker-input"
										placeholder={__("Search folders…")}
										value={query}
										onChange={(event) => {
											setQuery(event.target.value);
											setActive(0);
										}}
										onKeyDown={onSearchKey}
										autoComplete="off"
										aria-label={__("Search folders")}
									/>
								</div>
								<div role="listbox" aria-label={__("Folders")}>
									{filtered.map((option, index) => {
										const isSelected =
											option.id === selected.id;
										return (
											<button
												key={option.id || "links"}
												type="button"
												role="option"
												aria-selected={isSelected}
												data-folder-option
												className={`folder-picker-option${isSelected ? " is-selected" : ""}`}
												onClick={() => choose(option)}
												onKeyDown={(event) =>
													onOptionKey(event, index)
												}
											>
												<FolderIcon
													color={option.color}
												/>
												<span className="folder-picker-option-name">
													{option.name}
												</span>
												{isSelected ? (
													<Check
														size={15}
														className="folder-picker-check"
													/>
												) : typeof option.count ===
														"number" &&
												  option.count > 0 ? (
													<span className="folder-picker-count">
														{formatCount(
															option.count
														)}
													</span>
												) : null}
											</button>
										);
									})}
								</div>
								{!filtered.length ? (
									<div className="folder-picker-empty">
										{__("No folders match your search.")}
									</div>
								) : null}
							</div>
						</PopoverPanel>
					</>
				);
			}}
		</Popover>
	);
}
