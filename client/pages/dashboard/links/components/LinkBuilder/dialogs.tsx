/**
 * DashieLink: small option dialogs for the link builder (Dub-style).
 */
import { useEffect, useState, type ReactNode } from "react";
import {
	Calendar,
	Eye,
	EyeOff,
	FileText,
	Flag,
	Globe,
	MapPin,
	Plus,
	Search,
	Shuffle,
	Trash2,
	Megaphone,
} from "lucide-react";

import { Button, Input, Modal, Select } from "@/components";
import { __, sprintf } from "@/i18n";
import type { GeoRule } from "@/api";

import { STATES_BY_COUNTRY, getCountries } from "./regions";

export interface UtmValues {
	source: string;
	medium: string;
	campaign: string;
	term: string;
	content: string;
}

export const EMPTY_UTM: UtmValues = {
	source: "",
	medium: "",
	campaign: "",
	term: "",
	content: "",
};

function DialogShell({
	open,
	onClose,
	title,
	shortcut,
	children,
	footer,
	size = "sm",
}: {
	open: boolean;
	onClose: () => void;
	title: string;
	shortcut?: string;
	children: ReactNode;
	footer: ReactNode;
	size?: "sm" | "md";
}) {
	return (
		<Modal isOpen={open} onClose={onClose} size={size}>
			<div className="lb-dialog">
				<div className="lb-dialog-header">
					<h2 className="lb-dialog-title">{title}</h2>
					{shortcut ? <kbd className="lb-kbd">{shortcut}</kbd> : null}
				</div>
				<div className="lb-dialog-body">{children}</div>
				<div className="lb-dialog-footer">{footer}</div>
			</div>
		</Modal>
	);
}

/* ------------------------------------------------------------------ UTM */

const UTM_FIELDS: Array<{
	key: keyof UtmValues;
	label: () => string;
	placeholder: string;
	icon: typeof Globe;
}> = [
	{
		key: "source",
		label: () => __("Source"),
		placeholder: "instagram",
		icon: Globe,
	},
	{
		key: "medium",
		label: () => __("Medium"),
		placeholder: "social",
		icon: Megaphone,
	},
	{
		key: "campaign",
		label: () => __("Campaign"),
		placeholder: "grand final",
		icon: Flag,
	},
	{
		key: "term",
		label: () => __("Term"),
		placeholder: "tickets",
		icon: Search,
	},
	{
		key: "content",
		label: () => __("Content"),
		placeholder: "story link",
		icon: FileText,
	},
];

export function UtmDialog({
	open,
	onClose,
	value,
	onSave,
}: {
	open: boolean;
	onClose: () => void;
	value: UtmValues;
	onSave: (value: UtmValues) => void;
}) {
	const [draft, setDraft] = useState(value);
	useEffect(() => {
		if (open) setDraft(value);
	}, [open, value]);

	return (
		<DialogShell
			open={open}
			onClose={onClose}
			title={__("UTM Builder")}
			shortcut="U"
			footer={
				<>
					<Button variant="ghost" onClick={() => setDraft(EMPTY_UTM)}>
						{__("Clear")}
					</Button>
					<span className="flex-1" />
					<Button variant="secondary" onClick={onClose}>
						{__("Cancel")}
					</Button>
					<Button
						onClick={() => {
							onSave(draft);
							onClose();
						}}
					>
						{__("Save")}
					</Button>
				</>
			}
		>
			<div className="lb-utm-grid">
				{UTM_FIELDS.map(({ key, label, placeholder, icon: Icon }) => (
					<label key={key} className="lb-utm-row">
						<span className="lb-utm-label">
							<Icon size={15} />
							{label()}
						</span>
						<input
							className="lb-utm-input"
							value={draft[key]}
							placeholder={placeholder}
							onChange={(event) =>
								setDraft({
									...draft,
									[key]: event.target.value,
								})
							}
						/>
					</label>
				))}
			</div>
			<p className="lb-help">
				{__(
					"These are added to the destination URL as utm_ parameters and saved for click reporting."
				)}
			</p>
		</DialogShell>
	);
}

/* ------------------------------------------------------------ Targeting */

const EMPTY_RULE: GeoRule = { country: "AU", region: "", city: "", url: "" };

/** DashieLink: default "nearby" distance for new city rules. */
const DEFAULT_RADIUS = 50;
const RADIUS_CHOICES = [0, 10, 25, 50, 75, 100, 150, 200];

function radiusLabel(km: number): string {
	return km > 0
		? sprintf(
				/* translators: %d: distance in kilometres */
				__("Within %d km"),
				km
			)
		: __("Exact city only");
}

export function TargetingDialog({
	open,
	onClose,
	value,
	onSave,
	defaultUrl,
}: {
	open: boolean;
	onClose: () => void;
	value: GeoRule[];
	onSave: (rules: GeoRule[]) => void;
	defaultUrl: string;
}) {
	const [rules, setRules] = useState<GeoRule[]>(value);
	const [error, setError] = useState("");
	useEffect(() => {
		if (open) {
			setRules(value.length ? value : [{ ...EMPTY_RULE }]);
			setError("");
		}
	}, [open, value]);

	const countries = getCountries();
	const countryOptions = countries.map((c) => ({
		value: c.code,
		label: c.name,
	}));

	const update = (index: number, patch: Partial<GeoRule>) =>
		setRules(
			rules.map((rule, i) => {
				if (i !== index) return rule;
				const next = { ...rule, ...patch };
				// A newly typed city starts with a nearby distance.
				if (
					"city" in patch &&
					next.city?.trim() &&
					next.radius === undefined
				) {
					next.radius = DEFAULT_RADIUS;
				}
				return next;
			})
		);

	const radiusOptions = RADIUS_CHOICES.map((km) => ({
		value: String(km),
		label: radiusLabel(km),
	}));
	const cityRuleCount = rules.filter((rule) => rule.city?.trim()).length;
	const [bulkRadius, setBulkRadius] = useState(String(DEFAULT_RADIUS));
	const applyRadiusToAll = () =>
		setRules(
			rules.map((rule) =>
				rule.city?.trim()
					? { ...rule, radius: Number(bulkRadius) }
					: rule
			)
		);

	const save = () => {
		const cleaned = rules
			.map((rule) => {
				const city = (rule.city || "").trim();
				const radius = city ? Number(rule.radius || 0) : 0;
				return {
					country: rule.country,
					region: (rule.region || "").trim(),
					city,
					url: rule.url.trim(),
					...(radius > 0 ? { radius } : {}),
				};
			})
			.filter((rule) => rule.url || rule.region || rule.city);
		const invalid = cleaned.findIndex(
			(rule) => !/^https?:\/\/\S+\.\S+/i.test(rule.url)
		);
		if (invalid >= 0) {
			setError(
				sprintf(
					/* translators: %d is a rule number */
					__(
						"Rule %d needs a destination URL starting with https://"
					),
					invalid + 1
				)
			);
			return;
		}
		onSave(cleaned);
		onClose();
	};

	return (
		<DialogShell
			open={open}
			onClose={onClose}
			title={__("Region Targeting")}
			shortcut="T"
			size="md"
			footer={
				<>
					<Button
						variant="ghost"
						icon={Plus}
						onClick={() => setRules([...rules, { ...EMPTY_RULE }])}
					>
						{__("Add location")}
					</Button>
					<span className="flex-1" />
					<Button variant="secondary" onClick={onClose}>
						{__("Cancel")}
					</Button>
					<Button onClick={save}>{__("Save")}</Button>
				</>
			}
		>
			<p className="lb-help lb-help-top">
				{__(
					"Send visitors to a different destination based on where they are, using the same short link. The most specific match wins: their city, then the closest nearby city, then their state, then their country. Everyone else goes to the main destination."
				)}
			</p>
			{cityRuleCount > 1 ? (
				<div className="lb-geo-bulk">
					<span>
						{sprintf(
							/* translators: %d: number of city rules */
							__("Nearby for all %d city rules:"),
							cityRuleCount
						)}
					</span>
					<Select
						value={bulkRadius}
						options={radiusOptions}
						onChange={(value) => setBulkRadius(String(value))}
						ariaLabel={__("Nearby distance for all city rules")}
						buttonClassName="form-control-compact"
					/>
					<Button
						variant="secondary"
						size="sm"
						onClick={applyRadiusToAll}
					>
						{__("Apply")}
					</Button>
				</div>
			) : null}
			<div className="lb-geo-list">
				{rules.map((rule, index) => {
					const states = STATES_BY_COUNTRY[rule.country];
					return (
						<div key={index} className="lb-geo-rule">
							<div className="lb-geo-rule-head">
								<span className="lb-geo-rule-number">
									<MapPin size={14} />
									{sprintf(__("Location %d"), index + 1)}
								</span>
								<button
									type="button"
									className="lb-icon-button"
									aria-label={__("Remove location")}
									onClick={() =>
										setRules(
											rules.filter((_, i) => i !== index)
										)
									}
								>
									<Trash2 size={15} />
								</button>
							</div>
							<div className="lb-geo-fields">
								<div>
									<span className="lb-field-label">
										{__("Country")}
									</span>
									<Select
										value={rule.country}
										options={countryOptions}
										onChange={(code) =>
											update(index, {
												country: String(code),
												region: "",
											})
										}
										ariaLabel={__("Country")}
										buttonClassName="form-control-compact"
									/>
								</div>
								<div>
									<span className="lb-field-label">
										{__("State / region")}
									</span>
									{states ? (
										<Select
											value={rule.region || ""}
											options={[
												{
													value: "",
													label: __("Any state"),
												},
												...states.map((s) => ({
													value: s.code,
													label: `${s.name} (${s.code})`,
												})),
											]}
											onChange={(code) =>
												update(index, {
													region: String(code),
												})
											}
											ariaLabel={__("State or region")}
											buttonClassName="form-control-compact"
										/>
									) : (
										<Input
											className="form-control-compact"
											placeholder={__(
												"Any (or code, e.g. CA)"
											)}
											value={rule.region || ""}
											onChange={(event) =>
												update(index, {
													region: event.target.value,
												})
											}
										/>
									)}
								</div>
								<div>
									<span className="lb-field-label">
										{__("City (optional)")}
									</span>
									<Input
										className="form-control-compact"
										placeholder={__("Any city")}
										value={rule.city || ""}
										onChange={(event) =>
											update(index, {
												city: event.target.value,
											})
										}
									/>
								</div>
							</div>
							<div
								className={
									rule.city?.trim()
										? "lb-geo-dest lb-geo-dest-with-radius"
										: "lb-geo-dest"
								}
							>
								<div>
									<span className="lb-field-label">
										{__("Send them to")}
									</span>
									<Input
										className="form-control-compact"
										type="url"
										valueDirection="ltr"
										placeholder={defaultUrl || "https://"}
										value={rule.url}
										onChange={(event) =>
											update(index, {
												url: event.target.value,
											})
										}
									/>
								</div>
								{rule.city?.trim() ? (
									<div>
										<span className="lb-field-label">
											{__("Nearby")}
										</span>
										<Select
											value={String(rule.radius || 0)}
											options={radiusOptions}
											onChange={(value) =>
												update(index, {
													radius: Number(value),
												})
											}
											ariaLabel={__(
												"Include nearby towns"
											)}
											buttonClassName="form-control-compact"
										/>
									</div>
								) : null}
							</div>
						</div>
					);
				})}
			</div>
			{error ? (
				<p className="lb-error" role="alert">
					{error}
				</p>
			) : null}
			<p className="lb-help">
				{__(
					"Locations come from the GeoLite2 database in Settings → Location Data. “Nearby” uses the visitor’s approximate position, so it also catches small towns around a city, even across a state border. State rules remain the most reliable for mobile visitors, whose location is often only known to the nearest capital city. Nearby distances work for Australian and New Zealand cities."
				)}
			</p>
		</DialogShell>
	);
}

/* ------------------------------------------------------------- Password */

function randomPassword(): string {
	const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
	const bytes = crypto.getRandomValues(new Uint8Array(14));
	return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

export function PasswordDialog({
	open,
	onClose,
	hasExisting,
	onSave,
	onRemove,
}: {
	open: boolean;
	onClose: () => void;
	hasExisting: boolean;
	onSave: (password: string) => void;
	onRemove: () => void;
}) {
	const [password, setPassword] = useState("");
	const [visible, setVisible] = useState(false);
	useEffect(() => {
		if (open) {
			setPassword("");
			setVisible(false);
		}
	}, [open]);

	return (
		<DialogShell
			open={open}
			onClose={onClose}
			title={__("Link Password")}
			shortcut="P"
			footer={
				<>
					{hasExisting ? (
						<Button
							variant="ghost"
							onClick={() => {
								onRemove();
								onClose();
							}}
						>
							{__("Remove password")}
						</Button>
					) : null}
					<span className="flex-1" />
					<Button variant="secondary" onClick={onClose}>
						{__("Cancel")}
					</Button>
					<Button
						disabled={password.trim().length < 1}
						onClick={() => {
							onSave(password.trim());
							onClose();
						}}
					>
						{hasExisting
							? __("Replace password")
							: __("Add password")}
					</Button>
				</>
			}
		>
			<div className="lb-field-head">
				<span className="lb-field-label">{__("Password")}</span>
				<span className="lb-field-tools">
					<button
						type="button"
						className="lb-icon-button"
						aria-label={
							visible ? __("Hide password") : __("Show password")
						}
						onClick={() => setVisible(!visible)}
					>
						{visible ? <EyeOff size={15} /> : <Eye size={15} />}
					</button>
					<button
						type="button"
						className="lb-icon-button"
						aria-label={__("Generate password")}
						onClick={() => {
							setPassword(randomPassword());
							setVisible(true);
						}}
					>
						<Shuffle size={15} />
					</button>
				</span>
			</div>
			<input
				className="lb-text-input"
				type={visible ? "text" : "password"}
				autoComplete="new-password"
				placeholder={
					hasExisting
						? __("Enter a new password")
						: __("Create password")
				}
				value={password}
				onChange={(event) => setPassword(event.target.value)}
				autoFocus
			/>
			<p className="lb-help">
				{hasExisting
					? __(
							"This link already has a password. Enter a new one to replace it."
						)
					: __(
							"Visitors must enter this password before they are redirected."
						)}
			</p>
		</DialogShell>
	);
}

/* ----------------------------------------------------------- Expiration */

function toLocalInput(date: Date): string {
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function ExpirationDialog({
	open,
	onClose,
	value,
	onSave,
}: {
	open: boolean;
	onClose: () => void;
	/** Local datetime value (YYYY-MM-DDTHH:mm) or "". */
	value: string;
	onSave: (value: string) => void;
}) {
	const [draft, setDraft] = useState(value);
	const [error, setError] = useState("");
	useEffect(() => {
		if (open) {
			setDraft(value);
			setError("");
		}
	}, [open, value]);

	const presets: Array<[string, number]> = [
		[__("1 hour"), 60 * 60 * 1000],
		[__("1 day"), 24 * 60 * 60 * 1000],
		[__("1 week"), 7 * 24 * 60 * 60 * 1000],
		[__("30 days"), 30 * 24 * 60 * 60 * 1000],
	];

	return (
		<DialogShell
			open={open}
			onClose={onClose}
			title={__("Link Expiration")}
			shortcut="E"
			footer={
				<>
					{value ? (
						<Button
							variant="ghost"
							onClick={() => {
								onSave("");
								onClose();
							}}
						>
							{__("Remove expiration")}
						</Button>
					) : null}
					<span className="flex-1" />
					<Button variant="secondary" onClick={onClose}>
						{__("Cancel")}
					</Button>
					<Button
						disabled={!draft}
						onClick={() => {
							if (new Date(draft).getTime() <= Date.now()) {
								setError(
									__("Pick a date and time in the future.")
								);
								return;
							}
							onSave(draft);
							onClose();
						}}
					>
						{value ? __("Save") : __("Add expiration")}
					</Button>
				</>
			}
		>
			<span className="lb-field-label">{__("Date and time")}</span>
			<div className="lb-input-icon">
				<Calendar size={15} />
				<input
					className="lb-text-input"
					type="datetime-local"
					min={toLocalInput(new Date())}
					value={draft}
					onChange={(event) => setDraft(event.target.value)}
				/>
			</div>
			<div className="lb-chip-row">
				{presets.map(([label, ms]) => (
					<button
						key={label}
						type="button"
						className="lb-chip"
						onClick={() =>
							setDraft(toLocalInput(new Date(Date.now() + ms)))
						}
					>
						{sprintf(__("In %s"), label)}
					</button>
				))}
			</div>
			{error ? <p className="lb-error">{error}</p> : null}
			<p className="lb-help">
				{__(
					"After this time the short link stops redirecting and shows an expired page."
				)}
			</p>
		</DialogShell>
	);
}
