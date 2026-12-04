/**
 * DashieLink: Dub-style link builder used to create and edit links.
 *
 * Left: destination, short link (domain + key), tags and title.
 * Right: QR code and a social preview that fills itself from the
 * destination page. Footer: UTM, region targeting, password, expiration.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	Dialog,
	DialogBackdrop,
	DialogPanel,
	DialogTitle,
} from "@headlessui/react";
import {
	ChevronRight,
	Clock,
	CornerDownLeft,
	Globe,
	HelpCircle,
	Image as ImageIcon,
	KeyRound,
	Link2,
	Loader2,
	MapPin,
	Pencil,
	Shuffle,
	Target,
	Upload,
	X,
} from "lucide-react";
import QRCode from "qrcode";
import { Link as RouterLink } from "react-router";

import { Select, useNotification } from "@/components";
import { __, sprintf } from "@/i18n";
import { getErrorMessage } from "@/shared/errors";
import { cn } from "@/shared/formatting";
import { isRelativeUrl, sanitizeUrl } from "@/shared/links";
import type { GeoRule, LinkRecord, UpdateUrlPayload } from "@/api";
import {
	useCreateUrlMutation,
	useFetchLinkMetadataMutation,
	useGetLinkTagsQuery,
	useUpdateUrlMutation,
	type LinkMetadata,
} from "@/state/slices/api";
import { useAdminAccess } from "@/hooks";

import DomainSelect, { useShortDomains } from "../DomainSelect";
import { TagPicker } from "../Tags";
import { FolderPicker } from "../Folders";
import {
	EMPTY_UTM,
	ExpirationDialog,
	PasswordDialog,
	TargetingDialog,
	UtmDialog,
	type UtmValues,
} from "./dialogs";
import { applyUtm, hasUtm, readUtm } from "./utm";

type DialogName = "utm" | "targeting" | "password" | "expiration" | null;

export interface LinkBuilderModalProps {
	open: boolean;
	onClose: () => void;
	/** Existing link to edit; omit to create a new one. */
	link?: LinkRecord | null;
	/** Prefill for new links. */
	initialDestination?: string;
}

function randomKey(length = 7): string {
	const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
	const bytes = crypto.getRandomValues(new Uint8Array(length));
	return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

function toLocalInput(iso?: string | null): string {
	if (!iso) return "";
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return "";
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function normalizeDestination(value: string): string {
	const trimmed = value.trim();
	if (!trimmed) return "";
	const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
		? trimmed
		: `https://${trimmed}`;
	const clean = sanitizeUrl(withScheme);
	return clean && !isRelativeUrl(clean) ? clean : "";
}

function Hint({ text }: { text: string }) {
	return (
		<span className="lb-hint" title={text} aria-label={text}>
			<HelpCircle size={14} />
		</span>
	);
}

export default function LinkBuilderModal({
	open,
	onClose,
	link,
	initialDestination = "",
}: LinkBuilderModalProps) {
	const isEdit = Boolean(link?.id);
	const notification = useNotification();
	const { canManageTags } = useAdminAccess();
	const { domains, pickerDomains, defaultDomainId } = useShortDomains();
	const { data: tagData } = useGetLinkTagsQuery();
	const tagsRequired = Boolean(tagData?.requireTags);
	const [createUrl, { isLoading: isCreating }] = useCreateUrlMutation();
	const [updateUrl, { isLoading: isUpdating }] = useUpdateUrlMutation();
	const [fetchMetadata] = useFetchLinkMetadataMutation();

	/* ---------------------------------------------------------- state */
	const [destination, setDestination] = useState("");
	const [domainId, setDomainId] = useState("");
	/* Only a domain the person picks moves an existing link. */
	const [domainTouched, setDomainTouched] = useState(false);
	const [alias, setAlias] = useState("");
	const [title, setTitle] = useState("");
	const [tagIds, setTagIds] = useState<string[]>([]);
	/* DashieLink: brand folder ("" = Links). Follows the first branded tag
	   until someone picks a folder by hand. */
	const [folderId, setFolderId] = useState("");
	const [folderLocked, setFolderLocked] = useState(false);
	const [utm, setUtm] = useState<UtmValues>(EMPTY_UTM);
	const [geoRules, setGeoRules] = useState<GeoRule[]>([]);
	const [password, setPassword] = useState("");
	const [clearPassword, setClearPassword] = useState(false);
	const [expiresAt, setExpiresAt] = useState("");
	const [status, setStatus] = useState<"active" | "inactive">("active");
	const [customPreview, setCustomPreview] = useState(false);
	const [preview, setPreview] = useState({
		title: "",
		description: "",
		image: "",
	});
	const [previewFile, setPreviewFile] = useState<File | null>(null);
	const [previewFileUrl, setPreviewFileUrl] = useState("");
	const [removeStoredImage, setRemoveStoredImage] = useState(false);
	const [metadata, setMetadata] = useState<LinkMetadata | null>(null);
	const [showImageUrl, setShowImageUrl] = useState(false);
	const [metadataState, setMetadataState] = useState<
		"idle" | "loading" | "error"
	>("idle");
	const [dialog, setDialog] = useState<DialogName>(null);
	const [errors, setErrors] = useState<{
		destination?: string;
		tags?: string;
		form?: string;
	}>({});
	const [qrDataUrl, setQrDataUrl] = useState("");
	const fileInputRef = useRef<HTMLInputElement | null>(null);
	const lastFetched = useRef("");

	/* Reset whenever the modal opens. */
	useEffect(() => {
		if (!open) return;
		const startUrl = link?.destinationUrl || initialDestination || "";
		const storedPreview = {
			title: link?.socialPreview?.title || "",
			description: link?.socialPreview?.description || "",
			image:
				link?.socialPreview?.externalImageUrl ||
				link?.socialPreview?.imageUrl ||
				"",
		};
		setDestination(startUrl);
		setDomainId(link?.domainId || "");
		setDomainTouched(false);
		setAlias(link ? link.alias || link.shortCode || "" : randomKey());
		setTitle(link?.title || "");
		setTagIds((link?.tags ?? []).map((tag) => tag.id));
		setFolderId(link?.folderId || "");
		setFolderLocked(Boolean(link?.folderId));
		const fromUrl = readUtm(startUrl);
		setUtm({
			source: fromUrl.source || link?.utmSource || "",
			medium: fromUrl.medium || link?.utmMedium || "",
			campaign: fromUrl.campaign || link?.utmCampaign || "",
			term: fromUrl.term || link?.utmTerm || "",
			content: fromUrl.content || link?.utmContent || "",
		});
		setGeoRules(link?.geoRules ?? []);
		setPassword("");
		setClearPassword(false);
		setExpiresAt(toLocalInput(link?.expiresAt));
		setStatus(link?.status === "inactive" ? "inactive" : "active");
		setCustomPreview(
			Boolean(
				storedPreview.title ||
				storedPreview.description ||
				storedPreview.image
			)
		);
		setPreview(storedPreview);
		setPreviewFile(null);
		setPreviewFileUrl("");
		setRemoveStoredImage(false);
		setMetadata(null);
		setShowImageUrl(false);
		setMetadataState("idle");
		setErrors({});
		setDialog(null);
		lastFetched.current = "";
	}, [open, link, initialDestination]);

	/* DashieLink: file the link into the brand of its first branded tag. */
	const tagBrandId = useMemo(() => {
		for (const tagId of tagIds) {
			const tag = tagData?.items.find((item) => item.id === tagId);
			if (tag?.brandId) return tag.brandId;
		}
		return "";
	}, [tagIds, tagData]);
	const folderFromTag = !folderLocked && Boolean(tagBrandId);
	const effectiveFolderId = folderLocked ? folderId : tagBrandId;

	/* Pick the user's default domain for new links. */
	useEffect(() => {
		if (open && !link && !domainId && defaultDomainId)
			setDomainId(defaultDomainId);
	}, [open, link, domainId, defaultDomainId]);

	/* Fetch destination metadata (debounced). */
	const normalizedDestination = useMemo(
		() => normalizeDestination(destination),
		[destination]
	);
	useEffect(() => {
		if (!open || !normalizedDestination) return;
		const target =
			normalizedDestination.split("#")[0] ?? normalizedDestination;
		if (target === lastFetched.current) return;
		const timer = window.setTimeout(async () => {
			lastFetched.current = target;
			setMetadataState("loading");
			try {
				const data = await fetchMetadata(target).unwrap();
				setMetadata(data);
				setMetadataState("idle");
			} catch {
				setMetadata(null);
				setMetadataState("error");
			}
		}, 700);
		return () => window.clearTimeout(timer);
	}, [open, normalizedDestination, fetchMetadata]);

	/* Keep the automatic preview in sync with the destination. */
	useEffect(() => {
		if (customPreview || !metadata) return;
		setPreview({
			title: metadata.title,
			description: metadata.description,
			image: metadata.image,
		});
	}, [metadata, customPreview]);

	/* Upload preview object URL lifecycle. */
	useEffect(() => {
		if (!previewFile) {
			setPreviewFileUrl("");
			return;
		}
		const objectUrl = URL.createObjectURL(previewFile);
		setPreviewFileUrl(objectUrl);
		return () => URL.revokeObjectURL(objectUrl);
	}, [previewFile]);

	/* Short URL + QR. */
	const linkDomainFallback = useMemo(() => {
		/* Editing a link on a domain this user can't pick (or before the
		   domain list loads): show the link's own domain, not the first one. */
		if (!link || domainTouched || !link.shortUrl) return null;
		try {
			const url = new URL(link.shortUrl);
			return { hostname: url.host, baseUrl: url.origin };
		} catch {
			return null;
		}
	}, [link, domainTouched]);
	const domain =
		domains.find((d) => d.id === domainId) ??
		linkDomainFallback ??
		domains.find((d) => d.id === defaultDomainId) ??
		domains[0];
	const baseUrl = (domain?.baseUrl || window.location.origin).replace(
		/\/+$/,
		""
	);
	const shortUrl = alias.trim() ? `${baseUrl}/${alias.trim()}` : "";
	useEffect(() => {
		if (!open || !shortUrl) {
			setQrDataUrl("");
			return;
		}
		let cancelled = false;
		void QRCode.toDataURL(shortUrl, {
			margin: 1,
			width: 240,
			errorCorrectionLevel: "M",
		})
			.then((url) => {
				if (!cancelled) setQrDataUrl(url);
			})
			.catch(() => setQrDataUrl(""));
		return () => {
			cancelled = true;
		};
	}, [open, shortUrl]);

	/* ------------------------------------------------------- submit */
	const isSaving = isCreating || isUpdating;

	const submit = useCallback(async () => {
		const nextErrors: typeof errors = {};
		const cleanDestination = normalizeDestination(destination);
		if (!cleanDestination) {
			nextErrors.destination = __("Enter a valid destination URL.");
		}
		if (tagsRequired && tagIds.length === 0) {
			nextErrors.tags = __(
				"Select at least one tag before saving the link."
			);
		}
		setErrors(nextErrors);
		if (Object.keys(nextErrors).length) return;

		const finalDestination = applyUtm(cleanDestination, utm);
		const socialImageUrl =
			previewFile || removeStoredImage
				? undefined
				: preview.image.trim() &&
					  /^https?:\/\//i.test(preview.image.trim())
					? preview.image.trim()
					: null;
		const autoTitle = title.trim() || metadata?.title || "";
		const utmFields = {
			utmSource: utm.source.trim(),
			utmMedium: utm.medium.trim(),
			utmCampaign: utm.campaign.trim(),
			utmTerm: utm.term.trim(),
			utmContent: utm.content.trim(),
		};

		try {
			if (!isEdit) {
				await createUrl({
					destinationUrl: finalDestination,
					alias: alias.trim() || undefined,
					domain: domainId || undefined,
					title: autoTitle || undefined,
					tagIds: tagIds.length ? tagIds : undefined,
					folderId: effectiveFolderId,
					socialTitle: preview.title.trim() || undefined,
					socialDescription: preview.description.trim() || undefined,
					socialImageFile: previewFile,
					socialImageUrl: socialImageUrl || undefined,
					password: password || undefined,
					expiresAt: expiresAt
						? new Date(expiresAt).toISOString()
						: undefined,
					geoRules: geoRules.length ? geoRules : undefined,
					...Object.fromEntries(
						Object.entries(utmFields).filter(([, v]) => v !== "")
					),
				}).unwrap();
				notification.success(
					__("Link created"),
					shortUrl
						? sprintf(__("%s is ready to share."), shortUrl)
						: undefined
				);
			} else if (link) {
				const payload: UpdateUrlPayload = {
					id: link.id,
					status,
					title: autoTitle || undefined,
					expiresAt: expiresAt
						? new Date(expiresAt).toISOString()
						: null,
					socialTitle: preview.title.trim(),
					socialDescription: preview.description.trim(),
					socialImageFile: previewFile,
					removeSocialImage: removeStoredImage && !previewFile,
					geoRules,
					...utmFields,
				};
				if (!previewFile && !removeStoredImage) {
					payload.socialImageUrl = socialImageUrl ?? null;
				}
				if (finalDestination !== link.destinationUrl)
					payload.destinationUrl = finalDestination;
				if (
					alias.trim() &&
					alias.trim() !== (link.alias || link.shortCode)
				)
					payload.alias = alias.trim();
				if (
					domainTouched &&
					domainId &&
					domainId !== (link.domainId || "")
				)
					payload.domain = domainId;
				const before = (link.tags ?? [])
					.map((t) => t.id)
					.sort()
					.join(",");
				if ([...tagIds].sort().join(",") !== before)
					payload.tagIds = tagIds;
				if (effectiveFolderId !== (link.folderId || ""))
					payload.folderId = effectiveFolderId;
				if (clearPassword) payload.clearPassword = true;
				else if (password) payload.password = password;
				await updateUrl(payload).unwrap();
				notification.success(__("Link updated"));
			}
			onClose();
		} catch (error) {
			const message = getErrorMessage(
				error,
				__("Could not save the link. Please try again.")
			);
			if (/tag/i.test(message)) setErrors({ tags: message });
			else setErrors({ form: message });
		}
	}, [
		destination,
		tagsRequired,
		tagIds,
		effectiveFolderId,
		utm,
		previewFile,
		removeStoredImage,
		preview,
		title,
		metadata,
		isEdit,
		createUrl,
		alias,
		domainId,
		domainTouched,
		password,
		expiresAt,
		geoRules,
		notification,
		shortUrl,
		link,
		status,
		clearPassword,
		updateUrl,
		onClose,
	]);

	/* Keyboard shortcuts: U, T, P, E open options; Cmd/Ctrl+Enter saves. */
	useEffect(() => {
		if (!open) return;
		const onKey = (event: KeyboardEvent) => {
			if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
				event.preventDefault();
				void submit();
				return;
			}
			if (dialog || event.metaKey || event.ctrlKey || event.altKey)
				return;
			const target = event.target as HTMLElement | null;
			if (
				target &&
				target.closest(
					"input, textarea, select, [contenteditable=true], [role=combobox], [role=listbox]"
				)
			)
				return;
			const map: Record<string, DialogName> = {
				u: "utm",
				t: "targeting",
				p: "password",
				e: "expiration",
			};
			const next = map[event.key.toLowerCase()];
			if (next) {
				event.preventDefault();
				setDialog(next);
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, dialog, submit]);

	const hasPassword =
		Boolean(password) || (Boolean(link?.hasPassword) && !clearPassword);
	const previewImage =
		previewFileUrl || (removeStoredImage ? "" : preview.image);
	const previewHost = (() => {
		try {
			return new URL(normalizedDestination).hostname.replace(
				/^www\./,
				""
			);
		} catch {
			return "";
		}
	})();

	const toolbar: Array<{
		key: Exclude<DialogName, null>;
		label: string;
		icon: typeof Target;
		active: boolean;
		detail?: string;
	}> = [
		{ key: "utm", label: __("UTM"), icon: Target, active: hasUtm(utm) },
		{
			key: "targeting",
			label: __("Targeting"),
			icon: MapPin,
			active: geoRules.length > 0,
			detail: geoRules.length ? String(geoRules.length) : undefined,
		},
		{
			key: "password",
			label: __("Password"),
			icon: KeyRound,
			active: hasPassword,
		},
		{
			key: "expiration",
			label: __("Expiration"),
			icon: Clock,
			active: Boolean(expiresAt),
		},
	];

	return (
		<>
			<Dialog
				open={open}
				onClose={() => !dialog && onClose()}
				className="modal-root"
			>
				<DialogBackdrop transition className="dialog-backdrop" />
				<div className="modal-position">
					<DialogPanel
						transition
						className="lb-panel dialog-transition"
					>
						<form
							className="lb-form"
							onSubmit={(event) => {
								event.preventDefault();
								void submit();
							}}
						>
							{/* Header */}
							<div className="lb-header">
								<DialogTitle className="lb-breadcrumb">
									<span className="lb-breadcrumb-root">
										<Link2 size={15} />
										{__("Links")}
									</span>
									<ChevronRight
										size={14}
										className="lb-breadcrumb-sep"
									/>
									<span className="lb-breadcrumb-current">
										<Globe size={15} />
										{isEdit
											? shortUrl.replace(
													/^https?:\/\//,
													""
												) || __("Edit link")
											: __("New link")}
									</span>
								</DialogTitle>
								<button
									type="button"
									className="lb-close"
									onClick={onClose}
									aria-label={__("Close")}
								>
									<X size={18} />
								</button>
							</div>

							<div className="lb-body">
								{/* Left column */}
								<div className="lb-main">
									<div className="lb-field">
										<label
											className="lb-label"
											htmlFor="lb-destination"
										>
											{__("Destination URL")}
											<Hint
												text={__(
													"Where the short link sends people. Region targeting can send some visitors elsewhere."
												)}
											/>
										</label>
										<input
											id="lb-destination"
											className={cn(
												"lb-text-input",
												errors.destination &&
													"lb-invalid"
											)}
											type="text"
											inputMode="url"
											autoComplete="off"
											spellCheck={false}
											placeholder="https://www.triplem.com.au/..."
											value={destination}
											onChange={(event) =>
												setDestination(
													event.target.value
												)
											}
											autoFocus={!isEdit}
										/>
										{errors.destination ? (
											<p className="lb-error">
												{errors.destination}
											</p>
										) : null}
									</div>

									<div className="lb-field">
										<div className="lb-label-row">
											<span className="lb-label">
												{__("Short Link")}
												<Hint
													text={__(
														"Choose the domain and the part after the slash. Leave the random key or type your own."
													)}
												/>
											</span>
											<button
												type="button"
												className="lb-icon-button"
												onClick={() =>
													setAlias(randomKey())
												}
												aria-label={__(
													"Generate a random key"
												)}
												title={__(
													"Generate a random key"
												)}
											>
												<Shuffle size={15} />
											</button>
										</div>
										<div className="lb-shortlink">
											{pickerDomains(domainId).length >
											1 ? (
												<DomainSelect
													value={domainId}
													onChange={(next) => {
														setDomainId(next);
														setDomainTouched(true);
													}}
													className="lb-shortlink-domain"
												/>
											) : (
												<span
													className="lb-shortlink-static"
													dir="ltr"
												>
													{domain?.hostname ||
														window.location.host}
												</span>
											)}
											<input
												className="lb-shortlink-key"
												value={alias}
												onChange={(event) =>
													setAlias(
														event.target.value.replace(
															/\s+/g,
															""
														)
													)
												}
												placeholder={__("key")}
												spellCheck={false}
												autoCapitalize="off"
												dir="ltr"
												aria-label={__(
													"Short link key"
												)}
											/>
										</div>
									</div>

									<div className="lb-field">
										<div className="lb-label-row">
											<span className="lb-label">
												{__("Tags")}
												{tagsRequired ? (
													<span className="lb-required">
														*
													</span>
												) : null}
												<Hint
													text={__(
														"Tags group links for reporting across brands and shows."
													)}
												/>
											</span>
											{canManageTags ? (
												<RouterLink
													className="lb-link"
													to="/dashboard/settings/tags"
													onClick={onClose}
												>
													{__("Manage")}
												</RouterLink>
											) : null}
										</div>
										<TagPicker
											value={tagIds}
											onChange={(next) => {
												setTagIds(next);
												if (next.length)
													setErrors((e) => ({
														...e,
														tags: undefined,
													}));
											}}
											invalid={Boolean(errors.tags)}
										/>
										{errors.tags ? (
											<p className="lb-error">
												{errors.tags}
											</p>
										) : null}
									</div>

									<div className="lb-field">
										<label
											className="lb-label"
											htmlFor="lb-title"
										>
											{__("Title")}
											<Hint
												text={__(
													"Shown in your dashboard and reports. Defaults to the destination page title."
												)}
											/>
										</label>
										<input
											id="lb-title"
											className="lb-text-input"
											value={title}
											placeholder={
												metadata?.title ||
												__("Defaults to the page title")
											}
											onChange={(event) =>
												setTitle(event.target.value)
											}
										/>
									</div>

									{isEdit ? (
										<div className="lb-field">
											<span className="lb-label">
												{__("Status")}
											</span>
											<Select
												value={status}
												onChange={(value) =>
													setStatus(
														value as
															| "active"
															| "inactive"
													)
												}
												options={[
													{
														value: "active",
														label: __("Active"),
													},
													{
														value: "inactive",
														label: __(
															"Inactive (paused)"
														),
													},
												]}
												ariaLabel={__("Link status")}
												buttonClassName="form-control-compact"
											/>
										</div>
									) : null}

									{geoRules.length ? (
										<button
											type="button"
											className="lb-summary"
											onClick={() =>
												setDialog("targeting")
											}
										>
											<MapPin size={15} />
											<span>
												{sprintf(
													__("Region targeting: %s"),
													geoRules
														.map((rule) =>
															[
																rule.city &&
																rule.radius
																	? `${rule.city} (+${rule.radius} km)`
																	: rule.city,
																rule.region,
																rule.country,
															]
																.filter(Boolean)
																.join(", ")
														)
														.join(" · ")
												)}
											</span>
										</button>
									) : null}

									{errors.form ? (
										<p className="lb-error lb-form-error">
											{errors.form}
										</p>
									) : null}
								</div>

								{/* Right column */}
								<aside className="lb-side">
									<div className="lb-field">
										<span className="lb-label">
											{__("Folder")}
											<Hint
												text={__(
													"Links are filed into their tag's brand folder automatically. Pick a folder to override it."
												)}
											/>
										</span>
										<FolderPicker
											value={effectiveFolderId}
											onChange={(next) => {
												setFolderId(next);
												setFolderLocked(true);
											}}
											autoNote={
												folderFromTag
													? __(
															"Filed automatically from the tag."
														)
													: null
											}
										/>
									</div>

									<div className="lb-field">
										<span className="lb-label">
											{__("QR Code")}
											<Hint
												text={__(
													"Scan to open the short link. Download it from the links table after saving."
												)}
											/>
										</span>
										<div className="lb-qr">
											{qrDataUrl ? (
												<img
													src={qrDataUrl}
													alt={__(
														"QR code for the short link"
													)}
												/>
											) : (
												<span className="lb-muted">
													{__(
														"Add a key to see the QR code"
													)}
												</span>
											)}
										</div>
									</div>

									<div className="lb-field">
										<div className="lb-label-row">
											<span className="lb-label">
												{__("Custom Link Preview")}
												<Hint
													text={__(
														"What shows when the link is shared on social and in messages. Filled automatically from the destination page; switch on to edit it."
													)}
												/>
											</span>
											<button
												type="button"
												role="switch"
												aria-checked={customPreview}
												aria-label={__(
													"Customise link preview"
												)}
												onClick={() => {
													const next = !customPreview;
													setCustomPreview(next);
													if (!next && metadata) {
														setPreview({
															title: metadata.title,
															description:
																metadata.description,
															image: metadata.image,
														});
														setPreviewFile(null);
														setRemoveStoredImage(
															false
														);
													}
												}}
												className={cn(
													"lb-switch",
													customPreview &&
														"lb-switch-on"
												)}
											>
												<span className="lb-switch-thumb" />
											</button>
										</div>

										<div className="lb-preview">
											<div className="lb-preview-image">
												{previewImage ? (
													<img
														src={previewImage}
														alt=""
													/>
												) : (
													<div className="lb-preview-empty">
														{metadataState ===
														"loading" ? (
															<Loader2
																size={20}
																className="animate-spin"
															/>
														) : (
															<ImageIcon
																size={20}
															/>
														)}
														<span>
															{metadataState ===
															"loading"
																? __(
																		"Fetching preview…"
																	)
																: normalizedDestination
																	? __(
																			"No preview image found"
																		)
																	: __(
																			"Enter a link to generate a preview"
																		)}
														</span>
													</div>
												)}
												{customPreview ? (
													<div className="lb-preview-image-tools">
														<button
															type="button"
															className="lb-icon-button lb-icon-button-solid"
															onClick={() =>
																fileInputRef.current?.click()
															}
															aria-label={__(
																"Upload image"
															)}
														>
															<Upload size={14} />
														</button>
														<button
															type="button"
															className="lb-icon-button lb-icon-button-solid"
															aria-label={__(
																"Use an image URL"
															)}
															onClick={() =>
																setShowImageUrl(
																	(v) => !v
																)
															}
														>
															<Pencil size={14} />
														</button>
														{previewImage ? (
															<button
																type="button"
																className="lb-icon-button lb-icon-button-solid"
																aria-label={__(
																	"Remove image"
																)}
																onClick={() => {
																	setPreviewFile(
																		null
																	);
																	setPreview({
																		...preview,
																		image: "",
																	});
																	setRemoveStoredImage(
																		Boolean(
																			link
																				?.socialPreview
																				?.imageUrl
																		)
																	);
																}}
															>
																<X size={14} />
															</button>
														) : null}
													</div>
												) : null}
												<input
													ref={fileInputRef}
													type="file"
													accept="image/png,image/jpeg,image/webp,image/gif"
													hidden
													onChange={(event) => {
														const file =
															event.target
																.files?.[0] ||
															null;
														setPreviewFile(file);
														if (file)
															setRemoveStoredImage(
																false
															);
														event.target.value = "";
													}}
												/>
											</div>
											{customPreview && showImageUrl ? (
												<input
													className="lb-preview-title-input lb-preview-image-url"
													type="url"
													placeholder={__(
														"Image URL (https://…)"
													)}
													value={
														previewFile
															? ""
															: preview.image
													}
													onChange={(event) => {
														setPreview({
															...preview,
															image: event.target.value.trim(),
														});
														setPreviewFile(null);
														setRemoveStoredImage(
															false
														);
													}}
												/>
											) : null}
											{previewHost ? (
												<span className="lb-preview-host">
													{previewHost}
												</span>
											) : null}
											{customPreview ? (
												<>
													<input
														className="lb-preview-title-input"
														placeholder={__(
															"Add a title…"
														)}
														value={preview.title}
														maxLength={191}
														onChange={(event) =>
															setPreview({
																...preview,
																title: event
																	.target
																	.value,
															})
														}
													/>
													<textarea
														className="lb-preview-desc-input"
														placeholder={__(
															"Add a description…"
														)}
														rows={2}
														value={
															preview.description
														}
														onChange={(event) =>
															setPreview({
																...preview,
																description:
																	event.target
																		.value,
															})
														}
													/>
												</>
											) : (
												<>
													<p
														className={cn(
															"lb-preview-title",
															!preview.title &&
																"lb-muted"
														)}
													>
														{preview.title ||
															__("Add a title…")}
													</p>
													<p
														className={cn(
															"lb-preview-desc",
															!preview.description &&
																"lb-muted"
														)}
													>
														{preview.description ||
															__(
																"Add a description…"
															)}
													</p>
												</>
											)}
										</div>
										{metadataState === "error" &&
										!customPreview ? (
											<p className="lb-help">
												{__(
													"We couldn't read that page's preview. Switch on Custom Link Preview to add your own."
												)}
											</p>
										) : null}
									</div>
								</aside>
							</div>

							{/* Footer */}
							<div className="lb-footer">
								<div className="lb-toolbar">
									{toolbar.map(
										({
											key,
											label,
											icon: Icon,
											active,
											detail,
										}) => (
											<button
												key={key}
												type="button"
												className={cn(
													"lb-tool",
													active && "lb-tool-active"
												)}
												onClick={() => setDialog(key)}
											>
												<Icon size={15} />
												{label}
												{detail ? (
													<span className="lb-tool-badge">
														{detail}
													</span>
												) : null}
											</button>
										)
									)}
								</div>
								<button
									type="submit"
									className="lb-submit"
									disabled={isSaving}
								>
									{isSaving ? (
										<Loader2
											size={16}
											className="animate-spin"
										/>
									) : null}
									{isEdit
										? __("Save changes")
										: __("Create link")}
									<kbd className="lb-submit-kbd">
										<CornerDownLeft size={13} />
									</kbd>
								</button>
							</div>
						</form>
					</DialogPanel>
				</div>
			</Dialog>

			<UtmDialog
				open={dialog === "utm"}
				onClose={() => setDialog(null)}
				value={utm}
				onSave={setUtm}
			/>
			<TargetingDialog
				open={dialog === "targeting"}
				onClose={() => setDialog(null)}
				value={geoRules}
				onSave={setGeoRules}
				defaultUrl={normalizedDestination}
			/>
			<PasswordDialog
				open={dialog === "password"}
				onClose={() => setDialog(null)}
				hasExisting={hasPassword}
				onSave={(value) => {
					setPassword(value);
					setClearPassword(false);
				}}
				onRemove={() => {
					setPassword("");
					setClearPassword(Boolean(link?.hasPassword));
				}}
			/>
			<ExpirationDialog
				open={dialog === "expiration"}
				onClose={() => setDialog(null)}
				value={expiresAt}
				onSave={setExpiresAt}
			/>
		</>
	);
}
