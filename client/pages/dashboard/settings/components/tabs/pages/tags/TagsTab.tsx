/**
 * DashieLink: Settings → Tags.
 *
 * Tag managers curate the shared list of tags (name + colour). Administrators
 * can also make a tag compulsory on every new link.
 */
import { useMemo, useState, type FormEvent } from "react";
import { Check, Pencil, Plus, Search, Trash2 } from "lucide-react";

import { Button, ConfirmDialog, Input, useNotification } from "@/components";
import { SectionTitle } from "@/pages/dashboard/settings/components/SectionTitle";
import {
	TAG_COLORS,
	TagChip,
	getTagColorLabel,
	normalizeTagColor,
	type TagColor,
} from "@/pages/dashboard/links/components/Tags";
import { __, _n, sprintf } from "@/i18n";
import { cn } from "@/shared/formatting";
import { getErrorMessage } from "@/shared/errors";
import {
	useCreateLinkTagMutation,
	useDeleteLinkTagMutation,
	useGetLinkTagsQuery,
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
					className={cn(
						"settings-tags-swatch",
						`tag-color-${color}`,
						value === color && "settings-tags-swatch-active"
					)}
				>
					{value === color ? <Check size={12} /> : null}
				</button>
			))}
		</div>
	);
}

export default function TagsTab() {
	const notification = useNotification();
	const { data, isLoading } = useGetLinkTagsQuery();
	const [createTag, { isLoading: isCreating }] = useCreateLinkTagMutation();
	const [updateTag, { isLoading: isUpdating }] = useUpdateLinkTagMutation();
	const [deleteTag, { isLoading: isDeleting }] = useDeleteLinkTagMutation();
	const [saveSettings, { isLoading: isSavingSettings }] =
		useUpdateLinkTagSettingsMutation();

	const [name, setName] = useState("");
	const [color, setColor] = useState<TagColor>("blue");
	const [search, setSearch] = useState("");
	const [editing, setEditing] = useState<{
		id: string;
		name: string;
		color: TagColor;
	} | null>(null);
	const [pendingDelete, setPendingDelete] = useState<ManagedTag | null>(null);

	const tags = useMemo(() => data?.items ?? [], [data]);
	const filtered = useMemo(() => {
		const needle = search.trim().toLowerCase();
		return needle
			? tags.filter((tag) => tag.name.toLowerCase().includes(needle))
			: tags;
	}, [tags, search]);
	const canManage = Boolean(data?.canManage);
	const canConfigure = Boolean(data?.canConfigure);
	const requireTags = Boolean(data?.requireTags);

	const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		try {
			await createTag({ name, color }).unwrap();
			setName("");
			notification.success(__("Tag added"));
		} catch (error) {
			notification.error(
				__("Could not add tag"),
				getErrorMessage(error, __("Please try again."))
			);
		}
	};

	const handleSave = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!editing) return;
		try {
			await updateTag(editing).unwrap();
			setEditing(null);
			notification.success(__("Tag updated"));
		} catch (error) {
			notification.error(
				__("Could not update tag"),
				getErrorMessage(error, __("Please try again."))
			);
		}
	};

	const handleDelete = async () => {
		if (!pendingDelete) return;
		try {
			await deleteTag(pendingDelete.id).unwrap();
			notification.success(__("Tag deleted"));
		} catch (error) {
			notification.error(
				__("Could not delete tag"),
				getErrorMessage(error, __("Please try again."))
			);
		} finally {
			setPendingDelete(null);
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
			notification.error(
				__("Could not save setting"),
				getErrorMessage(error, __("Please try again."))
			);
		}
	};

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
						<Input
							label={__("Tag name")}
							placeholder={__("e.g. Triple M Footy")}
							value={name}
							maxLength={64}
							required
							onChange={(event) => setName(event.target.value)}
						/>
						<div>
							<span className="form-field-label">
								{__("Colour")}
							</span>
							<ColorSwatches value={color} onChange={setColor} />
						</div>
					</div>
					<div className="settings-tags-actions">
						{name.trim() ? (
							<TagChip
								name={name.trim()}
								color={color}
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
				) : filtered.length === 0 ? (
					<p className="settings-tags-note">
						{tags.length
							? __("No tags match your search.")
							: __("No tags yet.")}
					</p>
				) : (
					<ul className="settings-tags-list">
						{filtered.map((tag) => (
							<li key={tag.id} className="settings-tags-item">
								{editing?.id === tag.id ? (
									<form
										className="settings-tags-edit"
										onSubmit={handleSave}
									>
										<Input
											label={__("Tag name")}
											value={editing.name}
											maxLength={64}
											required
											onChange={(event) =>
												setEditing({
													...editing,
													name: event.target.value,
												})
											}
										/>
										<div>
											<span className="form-field-label">
												{__("Colour")}
											</span>
											<ColorSwatches
												value={editing.color}
												onChange={(next) =>
													setEditing({
														...editing,
														color: next,
													})
												}
											/>
										</div>
										<div className="settings-tags-actions">
											<Button
												type="button"
												variant="ghost"
												onClick={() => setEditing(null)}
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
														setPendingDelete(tag)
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
		</div>
	);
}
