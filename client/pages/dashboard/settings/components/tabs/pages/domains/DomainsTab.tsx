/**
 * DashieLink: Settings → Domains.
 *
 * Administrators add the short domains this install answers on, set where a
 * visit to each bare domain goes, and remove unused domains.
 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
	Ban,
	ChevronDown,
	Globe,
	LayoutDashboard,
	Pencil,
	Plus,
	Star,
	Trash2,
} from "lucide-react";

import { Button, ConfirmDialog, Input, useNotification } from "@/components";
import { SectionTitle } from "@/pages/dashboard/settings/components/SectionTitle";
import { __, _n, sprintf } from "@/i18n";
import { getErrorMessage } from "@/shared/errors";
import { cn } from "@/shared/formatting";
import {
	useCheckDomainMutation,
	useCreateDomainMutation,
	useDeleteDomainMutation,
	useGetDomainsQuery,
	useUpdateDomainMutation,
	type ShortDomain,
} from "@/state/slices/api";

import CpanelConnection from "./CpanelConnection";
import DomainSetup, { DomainStatusBadge } from "./DomainSetup";

/** Statuses that resolve on their own, so the page keeps checking. */
const SETTLING = new Set(["waiting_dns", "securing"]);
const POLL_MS = 20_000;
const POLL_LIMIT = 45; // ~15 minutes

/** DashieLink: on/off switch (same look as the Integrations switches). */
function Switch({
	checked,
	onChange,
	label,
	disabled,
}: {
	checked: boolean;
	onChange: (next: boolean) => void;
	label: string;
	disabled?: boolean;
}) {
	return (
		<button
			type="button"
			role="switch"
			aria-checked={checked}
			aria-label={label}
			title={label}
			disabled={disabled}
			onClick={() => onChange(!checked)}
			className={cn(
				"integrations-tab-switch-track",
				checked
					? "integrations-tab-switch-track-active"
					: "integrations-tab-switch-track-inactive"
			)}
		>
			<span
				className={cn(
					"integrations-tab-switch-thumb",
					checked
						? "integrations-tab-switch-thumb-active"
						: "integrations-tab-switch-thumb-inactive"
				)}
			/>
		</button>
	);
}

interface EditState {
	id: string;
	hostname: string;
	rootRedirectUrl: string;
	isDefault: boolean;
}

export default function DomainsTab() {
	const notification = useNotification();
	const { data, isLoading } = useGetDomainsQuery();
	const [createDomain, { isLoading: isCreating }] = useCreateDomainMutation();
	const [updateDomain, { isLoading: isUpdating }] = useUpdateDomainMutation();
	const [deleteDomain, { isLoading: isDeleting }] = useDeleteDomainMutation();

	const [hostname, setHostname] = useState("");
	const [rootRedirectUrl, setRootRedirectUrl] = useState("");
	const [editing, setEditing] = useState<EditState | null>(null);
	const [pendingDelete, setPendingDelete] = useState<ShortDomain | null>(
		null
	);

	const domains = data?.items ?? [];
	const [checkDomain] = useCheckDomainMutation();
	const [openSetup, setOpenSetup] = useState<Record<string, boolean>>({});
	const platformHost =
		domains.find((domain) => domain.isDefault)?.hostname ?? "";
	const cpanelConnected = Boolean(data?.cpanel?.configured);

	/* DashieLink: keep checking domains that are still settling. */
	const settlingIds = domains
		.filter((domain) => SETTLING.has(domain.setup?.status ?? ""))
		.map((domain) => domain.id)
		.join(",");
	const polls = useRef(0);
	useEffect(() => {
		if (!settlingIds) {
			polls.current = 0;
			return;
		}
		const timer = window.setInterval(() => {
			if (polls.current >= POLL_LIMIT || document.hidden) return;
			polls.current += 1;
			for (const id of settlingIds.split(",")) {
				void checkDomain(id);
			}
		}, POLL_MS);
		return () => window.clearInterval(timer);
	}, [settlingIds, checkDomain]);

	/* Domains that aren't connected start with their setup steps open. */
	const isSetupOpen = (domain: ShortDomain) =>
		openSetup[domain.id] ??
		(domain.setup ? domain.setup.status !== "connected" : false);
	const linkDefaultId = data?.linkDefaultId ?? data?.defaultDomainId ?? "";
	const [busyId, setBusyId] = useState<string | null>(null);

	/* DashieLink: default domain for new links / keep a domain off new links. */
	const saveLinkSettings = async (
		domain: ShortDomain,
		changes: { isLinkDefault?: boolean; linksEnabled?: boolean },
		success: string
	) => {
		setBusyId(domain.id);
		try {
			await updateDomain({ id: domain.id, ...changes }).unwrap();
			notification.success(success);
		} catch (error) {
			notification.error(
				__("Could not update domain"),
				getErrorMessage(error, __("Please try again."))
			);
		} finally {
			setBusyId(null);
		}
	};

	const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		try {
			const created = await createDomain({
				hostname,
				rootRedirectUrl,
			}).unwrap();
			setHostname("");
			setRootRedirectUrl("");
			setOpenSetup((open) => ({ ...open, [created.id]: true }));
			if (created.setupError) {
				notification.error(
					__("Domain added, but cPanel setup failed"),
					created.setupError
				);
			} else if (created.setup?.status === "connected") {
				notification.success(
					sprintf(
						/* translators: %s is a hostname */
						__("%s is connected and ready"),
						created.hostname
					)
				);
			} else {
				notification.success(
					__("Domain added"),
					sprintf(
						/* translators: %s is a hostname */
						__(
							"Follow the steps under %s to finish connecting it."
						),
						created.hostname
					)
				);
			}
		} catch (error) {
			notification.error(
				__("Could not add domain"),
				getErrorMessage(
					error,
					__("Please check the domain and try again.")
				)
			);
		}
	};

	const handleSave = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!editing) return;
		try {
			await updateDomain({
				id: editing.id,
				...(editing.isDefault ? {} : { hostname: editing.hostname }),
				rootRedirectUrl: editing.rootRedirectUrl,
			}).unwrap();
			setEditing(null);
			notification.success(__("Domain updated"));
		} catch (error) {
			notification.error(
				__("Could not update domain"),
				getErrorMessage(error, __("Please try again."))
			);
		}
	};

	const handleDelete = async () => {
		if (!pendingDelete) return;
		try {
			await deleteDomain(pendingDelete.id).unwrap();
			notification.success(__("Domain removed"));
		} catch (error) {
			notification.error(
				__("Could not remove domain"),
				getErrorMessage(error, __("Please try again."))
			);
		} finally {
			setPendingDelete(null);
		}
	};

	return (
		<div className="settings-domains">
			<CpanelConnection connection={data?.cpanel} />

			<section className="settings-section">
				<div className="settings-section-copy">
					<SectionTitle>{__("Short domains")}</SectionTitle>
					<p className="settings-group-description">
						{__(
							"Links can live on any of these domains, and the same short code can be used once per domain. New links start on the default domain. The platform domain is your Site URL, where the dashboard runs; switch any domain off to keep it out of new links."
						)}
					</p>
				</div>

				{isLoading ? (
					<p className="settings-domains-empty">
						{__("Loading domains…")}
					</p>
				) : (
					<ul className="settings-domains-list">
						{domains.map((domain) => (
							<li
								key={domain.id}
								className={cn(
									"settings-domains-item",
									domain.linksEnabled === false &&
										"settings-domains-item-off"
								)}
							>
								{editing?.id === domain.id ? (
									<form
										className="settings-domains-edit"
										onSubmit={handleSave}
									>
										<Input
											label={__("Domain")}
											value={editing.hostname}
											disabled={editing.isDefault}
											helperText={
												editing.isDefault
													? __(
															"Change the Site URL in General settings to change the default domain."
														)
													: undefined
											}
											onChange={(e) =>
												setEditing({
													...editing,
													hostname: e.target.value,
												})
											}
										/>
										<Input
											label={__("Root redirect URL")}
											placeholder="https://www.example.com"
											value={editing.rootRedirectUrl}
											helperText={__(
												"Where people go when they visit the domain with no short code. Leave empty to use the global landing page setting."
											)}
											onChange={(e) =>
												setEditing({
													...editing,
													rootRedirectUrl:
														e.target.value,
												})
											}
										/>
										<div className="settings-domains-actions">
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
										<div className="settings-domains-row">
											<div className="settings-domains-info">
												<div className="settings-domains-name">
													<Globe size={16} />
													<bdi dir="ltr">
														{domain.hostname}
													</bdi>
													<button
														type="button"
														className="domain-status-toggle"
														aria-expanded={isSetupOpen(
															domain
														)}
														onClick={() =>
															setOpenSetup(
																(open) => ({
																	...open,
																	[domain.id]:
																		!isSetupOpen(
																			domain
																		),
																})
															)
														}
													>
														<DomainStatusBadge
															domain={domain}
														/>
														<ChevronDown
															size={12}
															className={cn(
																"domain-status-chevron",
																isSetupOpen(
																	domain
																) &&
																	"rotate-180"
															)}
															aria-hidden="true"
														/>
													</button>
													{domain.id ===
														linkDefaultId && (
														<span className="settings-domains-badge">
															<Star size={12} />
															{__(
																"Default for new links"
															)}
														</span>
													)}
													{domain.isDefault && (
														<span
															className="settings-domains-badge settings-domains-badge-muted"
															title={__(
																"Your Site URL. The dashboard runs here."
															)}
														>
															<LayoutDashboard
																size={12}
															/>
															{__("Platform")}
														</span>
													)}
													{domain.linksEnabled ===
														false && (
														<span className="settings-domains-badge settings-domains-badge-off">
															<Ban size={12} />
															{__(
																"Not used for new links"
															)}
														</span>
													)}
												</div>
												<p className="settings-domains-meta">
													{sprintf(
														/* translators: %d is a number of links */
														_n(
															"%d link",
															"%d links",
															domain.linkCount ??
																0
														),
														domain.linkCount ?? 0
													)}
													{" · "}
													{domain.rootRedirectUrl
														? sprintf(
																/* translators: %s is a URL */
																__(
																	"Root goes to %s"
																),
																domain.rootRedirectUrl
															)
														: __(
																"Root uses the landing page setting"
															)}
												</p>
											</div>
											<div className="settings-domains-actions">
												<label className="settings-domains-toggle">
													<span>
														{__("New links")}
													</span>
													<Switch
														checked={
															domain.linksEnabled !==
															false
														}
														label={sprintf(
															/* translators: %s is a hostname */
															__(
																"Allow new links on %s"
															),
															domain.hostname
														)}
														disabled={
															busyId ===
																domain.id ||
															(domain.id ===
																linkDefaultId &&
																domain.linksEnabled !==
																	false)
														}
														onChange={(next) =>
															void saveLinkSettings(
																domain,
																{
																	linksEnabled:
																		next,
																},
																next
																	? sprintf(
																			/* translators: %s is a hostname */
																			__(
																				"%s can be used for new links"
																			),
																			domain.hostname
																		)
																	: sprintf(
																			/* translators: %s is a hostname */
																			__(
																				"%s won’t be offered for new links. Existing links keep working."
																			),
																			domain.hostname
																		)
															)
														}
													/>
												</label>
												{domain.id !== linkDefaultId &&
													domain.linksEnabled !==
														false && (
														<Button
															variant="ghost"
															size="sm"
															icon={Star}
															loading={
																busyId ===
																domain.id
															}
															onClick={() =>
																void saveLinkSettings(
																	domain,
																	{
																		isLinkDefault: true,
																	},
																	sprintf(
																		/* translators: %s is a hostname */
																		__(
																			"New links will start on %s"
																		),
																		domain.hostname
																	)
																)
															}
														>
															{__("Make default")}
														</Button>
													)}
												<Button
													variant="ghost"
													size="sm"
													icon={Pencil}
													onClick={() =>
														setEditing({
															id: domain.id,
															hostname:
																domain.hostname,
															rootRedirectUrl:
																domain.rootRedirectUrl ||
																"",
															isDefault:
																domain.isDefault,
														})
													}
												>
													{__("Edit")}
												</Button>
												{!domain.isDefault && (
													<Button
														variant="ghost"
														size="sm"
														icon={Trash2}
														onClick={() =>
															setPendingDelete(
																domain
															)
														}
													>
														{__("Remove")}
													</Button>
												)}
											</div>
										</div>
										{isSetupOpen(domain) ? (
											<DomainSetup
												domain={domain}
												serverIps={
													data?.serverIps ?? []
												}
												nameservers={
													data?.nameservers ?? []
												}
												platformHost={platformHost}
												cpanelConnected={
													cpanelConnected
												}
											/>
										) : null}
									</>
								)}
							</li>
						))}
					</ul>
				)}
			</section>

			<form className="settings-section" onSubmit={handleCreate}>
				<div className="settings-section-copy">
					<SectionTitle>{__("Add a domain")}</SectionTitle>
					<p className="settings-group-description">
						{__(
							"Enter a domain or subdomain you own. With cPanel connected, DASHIE Link adds it to your hosting and requests its certificate straight away. Then point its DNS here, if it doesn’t already."
						)}
					</p>
				</div>
				<div className="settings-domains-form">
					<Input
						label={__("Domain")}
						placeholder="go.example.com"
						value={hostname}
						required
						onChange={(e) => setHostname(e.target.value)}
					/>
					<Input
						label={__("Root redirect URL (optional)")}
						placeholder="https://www.example.com"
						value={rootRedirectUrl}
						onChange={(e) => setRootRedirectUrl(e.target.value)}
					/>
				</div>
				<div className="settings-domains-actions">
					<Button type="submit" icon={Plus} loading={isCreating}>
						{__("Add domain")}
					</Button>
				</div>
			</form>

			<ConfirmDialog
				open={Boolean(pendingDelete)}
				onClose={() => setPendingDelete(null)}
				title={__("Remove domain?")}
				description={
					pendingDelete
						? sprintf(
								/* translators: %s is a hostname */
								__(
									"%s will stop working as a short domain. Domains that still have links can't be removed."
								),
								pendingDelete.hostname
							)
						: ""
				}
				confirmText={__("Remove")}
				confirmVariant="danger"
				loading={isDeleting}
				onConfirm={handleDelete}
			/>
		</div>
	);
}
