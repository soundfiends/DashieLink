/**
 * DashieLink: Settings → Tags & Brands.
 *
 * Brands (Hit Network, Triple M, LiSTNR…) are link folders with a colour.
 * Tags belong to a brand and take its colour; links are filed into the
 * brand folder of their tag. Tag managers curate both lists; administrators
 * can also make a tag compulsory on every new link.
 */
import { useMemo, useState, type FormEvent } from "react";
import { Check, Pencil, Plus, Search, Trash2 } from "lucide-react";

import {
	Button,
	ConfirmDialog,
	Input,
	SelectField,
	useNotification,
	type SelectOption,
} from "@/components";
import { SectionTitle } from "@/pages/dashboard/settings/components/SectionTitle";
import {
	TAG_COLORS,
	TagChip,
	getTagColorLabel,
	isHexColor,
	normalizeTagColor,
	tagColorStyle,
	type TagColor,
} from "@/pages/dashboard/links/components/Tags";
import { FolderIcon } from "@/pages/dashboard/links/components/Folders";
import { __, _n, sprintf } from "@/i18n";
import { cn } from "@/shared/formatting";
import { getErrorMessage } from "@/shared/errors";
import type { LinkBrand } from "@/api";
import {
	useCreateBrandMutation,
	useCreateLinkTagMutation,
	useDeleteBrandMutation,
	useDeleteLinkTagMutation,
	useGetLinkTagsQuery,
	useUpdateBrandMutation,
	useUpdateLinkTagMutation,
	useUpdateLinkTagSettingsMutation,
	type ManagedTag,
} from "@/state/slices/api";

function ColorSwatches({
	value,
	onChange,
}: {
	value: TagColor;
	onChange: (color: TagColor) => void;
}) {
	return (
		<div
			className="settings-tags-swatches"
			role="radiogroup"
			aria-label={__("Tag colour")}
		>
			{TAG_COLORS.map((color) => (
				<button
					key={color}
					type="button"
					role="radio"
					aria-checked={value === color}
					aria-label={getTagColorLabel(color)}
					title={getTagColorLabel(color)}
					onClick={() => onChange(color)}
					style={tagColorStyle(color)}
					className={cn(
						"settings-tags-swatch",
						value === color && "settings-tags-swatch-active"
					)}
				>
					{value === color ? <Check size={12} /> : null}
				</button>
			))}
		</div>
	);
}

/** Colour well + hex field for brand colours. */
function BrandColorField({
	value,
	onChange,
}: {
	value: string;
	onChange: (color: string) => void;
}) {
	const safe = isHexColor(value) ? value : "#64748b";
	return (
		<div>
			<span className="form-field-label">{__("Brand colour")}</span>
			<div className="settings-brand-color">
				<input
					type="color"
					value={safe}
					onChange={(event) => onChange(event.target.value)}
					aria-label={__("Pick a brand colour")}
					className="settings-brand-color-well"
				/>
				<input
					type="text"
					value={value}
					onChange={(event) => {
						const next = event.target.value.trim();
						onChange(
							next && !next.startsWith("#") ? `#${next}` : next
						);
					}}
					maxLength={7}
					spellCheck={false}
					aria-label={__("Brand colour hex code")}
					className="settings-brand-color-hex"
					placeholder="#1ececa"
				/>
			</div>
		</div>
	);
}

interface TagDraft {
	id?: string;
	name: string;
	color: TagColor;
	brandId: string;
}

interface BrandDraft {
	id?: string;
	name: string;
	color: string;
}

export default function TagsTab() {
	const notification = useNotification();
	const { data, isLoading } = useGetLinkTagsQuery();
	const [createTag, { isLoading: isCreating }] = useCreateLinkTagMutation();
	const [updateTag, { isLoading: isUpdating }] = useUpdateLinkTagMutation();
	const [deleteTag, { isLoading: isDeleting }] = useDeleteLinkTagMutation();
	const [createBrand, { isLoading: isCreatingBrand }] =
		useCreateBrandMutation();
	const [updateBrand, { isLoading: isUpdatingBrand }] =
		useUpdateBrandMutation();
	const [deleteBrand, { isLoading: isDeletingBrand }] =
		useDeleteBrandMutation();
	const [saveSettings, { isLoading: isSavingSettings }] =
		useUpdateLinkTagSettingsMutation();

	const [draft, setDraft] = useState<TagDraft>({
		name: "",
		color: "blue",
		brandId: "",
	});
	const [search, setSearch] = useState("");
	const [editing, setEditing] = useState<TagDraft | null>(null);
	const [pendingDelete, setPendingDelete] = useState<ManagedTag | null>(null);

	const [brandDraft, setBrandDraft] = useState<BrandDraft>({
		name: "",
		color: "#3b82f6",
	});
	const [editingBrand, setEditingBrand] = useState<BrandDraft | null>(null);
	const [pendingBrandDelete, setPendingBrandDelete] =
		useState<LinkBrand | null>(null);

	const tags = useMemo(() => data?.items ?? [], [data]);
	const brands = useMemo(() => data?.brands ?? [], [data]);
	const canManage = Boolean(data?.canManage);
	const canConfigure = Boolean(data?.canConfigure);
	const requireTags = Boolean(data?.requireTags);

	const brandOptions = useMemo<SelectOption<string>[]>(
		() => [
			{ value: "", label: __("No brand") },
			...brands.map((brand) => ({
				value: brand.id,
				label: (
					<span className="inline-flex items-center gap-2">
						<span
							className="tag-picker-dot"
							style={tagColorStyle(brand.color)}
							aria-hidden="true"
						/>
						{brand.name}
					</span>
				),
			})),
		],
		[brands]
	);

	/* Tags grouped by brand (brand order), unbranded last. */
	const groups = useMemo(() => {
		const needle = search.trim().toLowerCase();
		const matches = needle
			? tags.filter(
					(tag) =>
						tag.name.toLowerCase().includes(needle) ||
						(tag.brandName || "").toLowerCase().includes(needle)
				)
			: tags;
		const result: {
			key: string;
			brand: LinkBrand | null;
			tags: ManagedTag[];
		}[] = brands.map((brand) => ({
			key: brand.id,
			brand,
			tags: matches.filter((tag) => tag.brandId === brand.id),
		}));
		result.push({
			key: "none",
			brand: null,
			tags: matches.filter(
				(tag) =>
					!tag.brandId ||
					!brands.some((brand) => brand.id === tag.brandId)
			),
		});
		return result.filter((group) => group.tags.length > 0);
	}, [tags, brands, search]);

	const brandColor = (brandId: string) =>
		brands.find((brand) => brand.id === brandId)?.color;

	const fail = (title: string) => (error: unknown) =>
		notification.error(
			title,
			getErrorMessage(error, __("Please try again."))
		);

	const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		try {
			await createTag({
				name: draft.name,
				color: draft.color,
				brandId: draft.brandId || null,
			}).unwrap();
			setDraft((previous) => ({ ...previous, name: "" }));
			notification.success(__("Tag added"));
		} catch (error) {
			fail(__("Could not add tag"))(error);
		}
	};

	const handleSave = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!editing?.id) return;
		try {
			await updateTag({
				id: editing.id,
				name: editing.name,
				color: editing.color,
				brandId: editing.brandId || null,
			}).unwrap();
			setEditing(null);
			notification.success(__("Tag updated"));
		} catch (error) {
			fail(__("Could not update tag"))(error);
		}
	};

	const handleDelete = async () => {
		if (!pendingDelete) return;
		try {
			await deleteTag(pendingDelete.id).unwrap();
			notification.success(__("Tag deleted"));
		} catch (error) {
			fail(__("Could not delete tag"))(error);
		} finally {
			setPendingDelete(null);
		}
	};

	const handleCreateBrand = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		try {
			await createBrand(brandDraft).unwrap();
			setBrandDraft({ name: "", color: "#3b82f6" });
			notification.success(__("Brand added"));
		} catch (error) {
			fail(__("Could not add brand"))(error);
		}
	};

	const handleSaveBrand = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!editingBrand?.id) return;
		try {
			await updateBrand({
				id: editingBrand.id,
				name: editingBrand.name,
				color: editingBrand.color,
			}).unwrap();
			setEditingBrand(null);
			notification.success(__("Brand updated"));
		} catch (error) {
			fail(__("Could not update brand"))(error);
		}
	};

	const handleDeleteBrand = async () => {
		if (!pendingBrandDelete) return;
		try {
			await deleteBrand(pendingBrandDelete.id).unwrap();
			notification.success(__("Brand deleted"));
		} catch (error) {
			fail(__("Could not delete brand"))(error);
		} finally {
			setPendingBrandDelete(null);
		}
	};

	const toggleRequired = async () => {
		try {
			await saveSettings({ requireTags: !requireTags }).unwrap();
			notification.success(
				!requireTags
					? __("Tags are now required on new links")
					: __("Tags are now optional")
			);
		} catch (error) {
			fail(__("Could not save setting"))(error);
		}
	};

	const renderTagFields = (
		value: TagDraft,
		onChange: (next: TagDraft) => void
	) => (
		<>
			<Input
				label={__("Tag name")}
				placeholder={__("e.g. Triple M Footy")}
				value={value.name}
				maxLength={64}
				required
				onChange={(event) =>
					onChange({ ...value, name: event.target.value })
				}
			/>
			<SelectField
				label={__("Brand")}
				value={value.brandId}
				onChange={(next) => onChange({ ...value, brandId: next })}
				options={brandOptions}
				ariaLabel={__("Brand")}
				helperText={__(
					"Links with this tag are filed into the brand's folder."
				)}
			/>
			{value.brandId ? null : (
				<div className="sm:col-span-2">
					<span className="form-field-label">{__("Colour")}</span>
					<ColorSwatches
						value={value.color}
						onChange={(color) => onChange({ ...value, color })}
					/>
				</div>
			)}
		</>
	);

	return (
		<div className="settings-tags">
			<section className="settings-section">
				<div className="settings-section-header">
					<div className="settings-section-copy">
						<SectionTitle>
							{__("Require a tag on every link")}
						</SectionTitle>
						<p className="settings-group-description">
							{__(
								"When this is on, a short link can't be created until at least one tag is selected. This applies to the dashboard, imports and the API. Existing untagged links keep working."
							)}
						</p>
					</div>
					<div className="integrations-tab-switch">
						<button
							type="button"
							role="switch"
							aria-checked={requireTags}
							aria-label={__("Require a tag on every link")}
							disabled={
								!canConfigure || isSavingSettings || isLoading
							}
							onClick={() => void toggleRequired()}
							className={cn(
								"integrations-tab-switch-track",
								requireTags
									? "integrations-tab-switch-track-active"
									: "integrations-tab-switch-track-inactive"
							)}
						>
							<span
								className={cn(
									"integrations-tab-switch-thumb",
									requireTags
										? "integrations-tab-switch-thumb-active"
										: "integrations-tab-switch-thumb-inactive"
								)}
							/>
						</button>
					</div>
				</div>
				{!canConfigure ? (
					<p className="settings-tags-note">
						{__("Only administrators can change this setting.")}
					</p>
				) : null}
			</section>

			{/* Brands */}
			<section className="settings-section">
				<div className="settings-section-copy">
					<SectionTitle>{__("Brands")}</SectionTitle>
					<p className="settings-group-description">
						{__(
							"Each brand is a folder on the Links page. Tags in a brand use its colour, and new links are filed into the brand of their tag automatically."
						)}
					</p>
				</div>

				{brands.length ? (
					<ul className="settings-tags-list">
						{brands.map((brand) => (
							<li key={brand.id} className="settings-tags-item">
								{editingBrand?.id === brand.id ? (
									<form
										className="settings-tags-edit"
										onSubmit={handleSaveBrand}
									>
										<Input
											label={__("Brand name")}
											value={editingBrand.name}
											maxLength={64}
											required
											onChange={(event) =>
												setEditingBrand({
													...editingBrand,
													name: event.target.value,
												})
											}
										/>
										<BrandColorField
											value={editingBrand.color}
											onChange={(color) =>
												setEditingBrand({
													...editingBrand,
													color,
												})
											}
										/>
										<div className="settings-tags-actions">
											<Button
												type="button"
												variant="ghost"
												onClick={() =>
													setEditingBrand(null)
												}
											>
												{__("Cancel")}
											</Button>
											<Button
												type="submit"
												loading={isUpdatingBrand}
											>
												{__("Save")}
											</Button>
										</div>
									</form>
								) : (
									<>
										<div className="settings-tags-info">
											<FolderIcon color={brand.color} />
											<div className="settings-brand-copy">
												<span className="settings-brand-name">
													{brand.name}
												</span>
												<span className="settings-tags-count">
													<code>{brand.color}</code>
													{" · "}
													{sprintf(
														/* translators: %d is a number of links */
														_n(
															"%d link",
															"%d links",
															brand.linkCount ?? 0
														),
														brand.linkCount ?? 0
													)}
													{" · "}
													{sprintf(
														/* translators: %d is a number of tags */
														_n(
															"%d tag",
															"%d tags",
															tags.filter(
																(tag) =>
																	tag.brandId ===
																	brand.id
															).length
														),
														tags.filter(
															(tag) =>
																tag.brandId ===
																brand.id
														).length
													)}
												</span>
											</div>
										</div>
										{canManage ? (
											<div className="settings-tags-actions">
												<Button
													variant="ghost"
													size="sm"
													icon={Pencil}
													onClick={() =>
														setEditingBrand({
															id: brand.id,
															name: brand.name,
															color: brand.color,
														})
													}
												>
													{__("Edit")}
												</Button>
												<Button
													variant="ghost"
													size="sm"
													icon={Trash2}
													onClick={() =>
														setPendingBrandDelete(
															brand
														)
													}
												>
													{__("Delete")}
												</Button>
											</div>
										) : null}
									</>
								)}
							</li>
						))}
					</ul>
				) : (
					<p className="settings-tags-note">{__("No brands yet.")}</p>
				)}

				{canManage ? (
					<form
						className="settings-tags-create settings-brand-create"
						onSubmit={handleCreateBrand}
					>
						<Input
							label={__("New brand")}
							placeholder={__("e.g. LiSTNR Entertainment")}
							value={brandDraft.name}
							maxLength={64}
							required
							onChange={(event) =>
								setBrandDraft({
									...brandDraft,
									name: event.target.value,
								})
							}
						/>
						<BrandColorField
							value={brandDraft.color}
							onChange={(color) =>
								setBrandDraft({ ...brandDraft, color })
							}
						/>
						<div className="settings-tags-actions sm:col-span-2">
							{brandDraft.name.trim() ? (
								<span className="settings-brand-preview">
									<FolderIcon color={brandDraft.color} />
									{brandDraft.name.trim()}
								</span>
							) : null}
							<Button
								type="submit"
								icon={Plus}
								variant="secondary"
								loading={isCreatingBrand}
							>
								{__("Add brand")}
							</Button>
						</div>
					</form>
				) : null}
			</section>

			{canManage ? (
				<form className="settings-section" onSubmit={handleCreate}>
					<div className="settings-section-copy">
						<SectionTitle>{__("Add a tag")}</SectionTitle>
						<p className="settings-group-description">
							{__(
								"Only people with the Manage Tags capability can add tags, so the list stays consistent. Grant it to a role under Users → Manage Roles & Capabilities."
							)}
						</p>
					</div>
					<div className="settings-tags-create">
						{renderTagFields(draft, setDraft)}
					</div>
					<div className="settings-tags-actions">
						{draft.name.trim() ? (
							<TagChip
								name={draft.name.trim()}
								color={brandColor(draft.brandId) ?? draft.color}
								size="md"
							/>
						) : null}
						<Button type="submit" icon={Plus} loading={isCreating}>
							{__("Add tag")}
						</Button>
					</div>
				</form>
			) : null}

			<section className="settings-section">
				<div className="settings-section-header">
					<div className="settings-section-copy">
						<SectionTitle>
							{sprintf(
								/* translators: %d is a number of tags */
								_n("%d tag", "%d tags", tags.length),
								tags.length
							)}
						</SectionTitle>
					</div>
					<div className="settings-tags-search">
						<Input
							icon={Search}
							placeholder={__("Search tags…")}
							value={search}
							aria-label={__("Search tags")}
							onChange={(event) => setSearch(event.target.value)}
						/>
					</div>
				</div>

				{isLoading ? (
					<p className="settings-tags-note">{__("Loading tags…")}</p>
				) : groups.length === 0 ? (
					<p className="settings-tags-note">
						{tags.length
							? __("No tags match your search.")
							: __("No tags yet.")}
					</p>
				) : (
					groups.map((group) => (
						<div key={group.key} className="settings-tags-group">
							<h4 className="settings-tags-group-title">
								{group.brand ? (
									<FolderIcon
										color={group.brand.color}
										size="sm"
									/>
								) : null}
								{group.brand
									? group.brand.name
									: __("No brand")}
								<span className="settings-tags-count">
									{group.tags.length}
								</span>
							</h4>
							<ul className="settings-tags-list">
								{group.tags.map((tag) => (
									<li
										key={tag.id}
										className="settings-tags-item"
									>
										{editing?.id === tag.id ? (
											<form
												className="settings-tags-edit"
												onSubmit={handleSave}
											>
												{renderTagFields(
													editing,
													setEditing
												)}
												<div className="settings-tags-actions">
													<Button
														type="button"
														variant="ghost"
														onClick={() =>
															setEditing(null)
														}
													>
														{__("Cancel")}
													</Button>
													<Button
														type="submit"
														loading={isUpdating}
													>
														{__("Save")}
													</Button>
												</div>
											</form>
										) : (
											<>
												<div className="settings-tags-info">
													<TagChip
														name={tag.name}
														color={tag.color}
														size="md"
													/>
													{typeof tag.linkCount ===
													"number" ? (
														<span className="settings-tags-count">
															{sprintf(
																/* translators: %d is a number of links */
																_n(
																	"%d link",
																	"%d links",
																	tag.linkCount
																),
																tag.linkCount
															)}
														</span>
													) : null}
												</div>
												{canManage ? (
													<div className="settings-tags-actions">
														<Button
															variant="ghost"
															size="sm"
															icon={Pencil}
															onClick={() =>
																setEditing({
																	id: tag.id,
																	name: tag.name,
																	color: normalizeTagColor(
																		tag.color
																	),
																	brandId:
																		tag.brandId ||
																		"",
																})
															}
														>
															{__("Edit")}
														</Button>
														<Button
															variant="ghost"
															size="sm"
															icon={Trash2}
															onClick={() =>
																setPendingDelete(
																	tag
																)
															}
														>
															{__("Delete")}
														</Button>
													</div>
												) : null}
											</>
										)}
									</li>
								))}
							</ul>
						</div>
					))
				)}
			</section>

			<ConfirmDialog
				open={Boolean(pendingDelete)}
				onClose={() => setPendingDelete(null)}
				title={__("Delete tag?")}
				description={
					pendingDelete
						? sprintf(
								/* translators: 1: tag name, 2: number of links */
								__(
									"“%1$s” will be removed from %2$d links. The links themselves are not affected."
								),
								pendingDelete.name,
								pendingDelete.linkCount ?? 0
							)
						: ""
				}
				confirmText={__("Delete")}
				confirmVariant="danger"
				loading={isDeleting}
				onConfirm={handleDelete}
			/>

			<ConfirmDialog
				open={Boolean(pendingBrandDelete)}
				onClose={() => setPendingBrandDelete(null)}
				title={__("Delete brand?")}
				description={
					pendingBrandDelete
						? sprintf(
								/* translators: 1: brand name, 2: number of links */
								__(
									"The “%1$s” folder will be removed and its %2$d links moved back to Links. Its tags stay, without a brand. Links themselves are not affected."
								),
								pendingBrandDelete.name,
								pendingBrandDelete.linkCount ?? 0
							)
						: ""
				}
				confirmText={__("Delete")}
				confirmVariant="danger"
				loading={isDeletingBrand}
				onConfirm={handleDeleteBrand}
			/>
		</div>
	);
}
