/**
 * DashieLink: searchable multi-select for link tags.
 *
 * Everyone picks from the shared tag list. People who can manage tags can
 * also create a new tag straight from the search box.
 */
import { Fragment, useMemo, useState } from "react";
import {
	Combobox,
	ComboboxButton,
	ComboboxInput,
	ComboboxOption,
	ComboboxOptions,
} from "@headlessui/react";
import { Check, ChevronDown, Plus, Tags, X } from "lucide-react";

import { useNotification } from "@/components";
import { __, sprintf } from "@/i18n";
import { getErrorMessage } from "@/shared/errors";
import {
	useCreateLinkTagMutation,
	useGetLinkTagsQuery,
	type ManagedTag,
} from "@/state/slices/api";

import TagChip from "./TagChip";
import { tagColorStyle } from "./tagColors";

const CREATE_ID = "__create__";

export interface TagPickerProps {
	/** Selected tag IDs. */
	value: string[];
	onChange: (tagIds: string[]) => void;
	id?: string;
	invalid?: boolean;
	disabled?: boolean;
}

export default function TagPicker({
	value,
	onChange,
	id,
	invalid = false,
	disabled = false,
}: TagPickerProps) {
	const notification = useNotification();
	const { data, isLoading } = useGetLinkTagsQuery();
	const [createTag, { isLoading: isCreating }] = useCreateLinkTagMutation();
	const [query, setQuery] = useState("");

	const tags = useMemo(() => data?.items ?? [], [data]);
	const canManage = Boolean(data?.canManage);
	const maxPerLink = data?.maxPerLink ?? 10;

	const selected = useMemo(
		() =>
			value
				.map((tagId) => tags.find((tag) => tag.id === tagId))
				.filter((tag): tag is ManagedTag => Boolean(tag)),
		[value, tags]
	);

	const trimmedQuery = query.trim();
	const brands = useMemo(() => data?.brands ?? [], [data]);
	const filtered = useMemo(() => {
		const needle = trimmedQuery.toLowerCase();
		const matches = needle
			? tags.filter(
					(tag) =>
						tag.name.toLowerCase().includes(needle) ||
						(tag.brandName || "").toLowerCase().includes(needle)
				)
			: tags;
		/* DashieLink: group by brand, in brand order, unbranded last. */
		const order = new Map(brands.map((brand, index) => [brand.id, index]));
		const rank = (tag: ManagedTag) =>
			tag.brandId && order.has(tag.brandId)
				? (order.get(tag.brandId) as number)
				: brands.length;
		return [...matches].sort(
			(a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)
		);
	}, [tags, brands, trimmedQuery]);
	const hasBrands = filtered.some((tag) => Boolean(tag.brandId));
	const exactMatch = tags.some(
		(tag) => tag.name.toLowerCase() === trimmedQuery.toLowerCase()
	);
	const showCreate = canManage && trimmedQuery !== "" && !exactMatch;
	const isFull = selected.length >= maxPerLink;

	const handleChange = async (next: ManagedTag[]) => {
		if (next.some((tag) => tag.id === CREATE_ID)) {
			try {
				const created = await createTag({
					name: trimmedQuery,
				}).unwrap();
				onChange([...value, created.id]);
				setQuery("");
			} catch (error) {
				notification.error(
					__("Could not create tag"),
					getErrorMessage(error, __("Please try again."))
				);
			}
			return;
		}

		if (next.length > maxPerLink) {
			return;
		}

		onChange(next.map((tag) => tag.id));
		setQuery("");
	};

	const removeTag = (tagId: string) =>
		onChange(value.filter((selectedId) => selectedId !== tagId));

	return (
		<Combobox
			multiple
			by="id"
			value={selected}
			onChange={handleChange}
			onClose={() => setQuery("")}
			disabled={disabled}
		>
			<div
				className={`tag-picker-control${invalid ? " tag-picker-invalid" : ""}`}
			>
				<Tags
					size={16}
					className="tag-picker-icon"
					aria-hidden="true"
				/>
				<div className="tag-picker-values">
					{selected.map((tag) => (
						<TagChip
							key={tag.id}
							name={tag.name}
							color={tag.color}
							size="md"
						>
							<button
								type="button"
								className="tag-chip-remove"
								onClick={() => removeTag(tag.id)}
								aria-label={sprintf(
									/* translators: %s is a tag name */
									__("Remove tag %s"),
									tag.name
								)}
							>
								<X size={12} />
							</button>
						</TagChip>
					))}
					<ComboboxInput
						id={id}
						className="tag-picker-input"
						placeholder={
							selected.length
								? __("Add another tag…")
								: isLoading
									? __("Loading tags…")
									: __("Search tags…")
						}
						value={query}
						onChange={(event) => setQuery(event.target.value)}
						aria-invalid={invalid || undefined}
						autoComplete="off"
					/>
				</div>
				<ComboboxButton
					className="tag-picker-toggle"
					aria-label={__("Show tags")}
				>
					<ChevronDown size={16} />
				</ComboboxButton>
			</div>

			<ComboboxOptions
				anchor="bottom start"
				className="tag-picker-options"
				modal={false}
			>
				{filtered.map((tag, index) => {
					const isSelected = value.includes(tag.id);
					const group = tag.brandName || "";
					const showGroup =
						hasBrands &&
						(index === 0 ||
							(filtered[index - 1]?.brandName || "") !== group);
					return (
						<Fragment key={tag.id}>
							{showGroup ? (
								<div
									className="tag-picker-group"
									aria-hidden="true"
								>
									{group || __("Other tags")}
								</div>
							) : null}
							<ComboboxOption
								value={tag}
								disabled={isFull && !isSelected}
								className="tag-picker-option"
							>
								<span
									className="tag-picker-dot"
									style={tagColorStyle(tag.color)}
									aria-hidden="true"
								/>
								<span className="tag-picker-option-name">
									{tag.name}
								</span>
								{isSelected ? (
									<Check
										size={14}
										className="tag-picker-check"
									/>
								) : null}
							</ComboboxOption>
						</Fragment>
					);
				})}

				{showCreate ? (
					<ComboboxOption
						value={{
							id: CREATE_ID,
							name: trimmedQuery,
							color: "gray",
						}}
						className="tag-picker-option tag-picker-create"
						disabled={isCreating}
					>
						<Plus size={14} />
						<span>
							{sprintf(
								/* translators: %s is the new tag name */
								__("Create tag “%s”"),
								trimmedQuery
							)}
						</span>
					</ComboboxOption>
				) : null}

				{!filtered.length && !showCreate ? (
					<div className="tag-picker-empty">
						{tags.length
							? __("No tags match your search.")
							: canManage
								? __("No tags yet. Type a name to create one.")
								: __(
										"No tags yet. Ask an administrator to add some in Settings → Tags."
									)}
					</div>
				) : null}
			</ComboboxOptions>
		</Combobox>
	);
}
