/**
 * DashieLink: review step between reading an import file and importing it.
 *
 * Shows what history the file carries (created dates, clicks, tags), lets the
 * user choose what happens to links that already exist, and maps every tag in
 * the file onto a DASHIE Link tag (or creates / skips it) in bulk.
 */
import { useMemo, useState } from "react";
import {
	ArrowRight,
	CalendarClock,
	CircleAlert,
	FileText,
	MousePointerClick,
	Sparkles,
	Tags,
} from "lucide-react";

import {
	Button,
	Select,
	SelectField,
	useNotification,
	type SelectOption,
} from "@/components";
import {
	useCreateLinkTagMutation,
	useGetLinkTagsQuery,
	type ManagedTag,
} from "@/state/slices/api";
import { TagChip } from "@/pages/dashboard/links/components/Tags";
import { getErrorMessage } from "@/shared/errors";
import { __, _n, sprintf } from "@/i18n";
import { cn } from "@/shared/formatting";

import type { ImportRecord } from "./types";

export interface PendingImport {
	/** File name shown in the header. */
	name: string;
	/** Parsed rows, tags still as written in the file. */
	rows: ImportRecord[];
	/** False when a CSV had no Tags column at all. */
	hasTagColumn: boolean;
}

interface ImportReviewProps {
	pending: PendingImport;
	onCancel: () => void;
	onImport: (
		rows: ImportRecord[],
		onDuplicate: "skip" | "update",
		importSource?: string
	) => void;
	/** DashieLink: source to label links with (e.g. "dub"). Defaults the choice to it. */
	importSource?: string;
}

/** DashieLink: friendly name for an import source. */
export function importSourceName(source?: string | null): string {
	if (!source) return "";
	if (source === "dub") return "Dub";
	if (source === "file") return __("a file");
	return source.charAt(0).toUpperCase() + source.slice(1);
}

/** "skip" | "create" | "tag:<id>" */
type TagTarget = string;

const SKIP = "skip";
const CREATE = "create";
const NONE = "";

/** Loose key used to auto-match tag names ("Footy & AFL" ≈ "footy-and-afl"). */
const tagKey = (value: string): string =>
	value
		.toLowerCase()
		.replace(/&/g, "and")
		.replace(/[^a-z0-9]/g, "");

/** Edit distance, capped (used for "did you mean" suggestions only). */
const distance = (a: string, b: string): number => {
	if (Math.abs(a.length - b.length) > 3) return 99;
	const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		let diag = prev[0]!;
		prev[0] = i;
		for (let j = 1; j <= b.length; j++) {
			const temp = prev[j]!;
			prev[j] = Math.min(
				prev[j]! + 1,
				prev[j - 1]! + 1,
				diag + (a[i - 1] === b[j - 1] ? 0 : 1)
			);
			diag = temp;
		}
	}
	return prev[b.length]!;
};

const suggestFor = (name: string, tags: ManagedTag[]): ManagedTag | null => {
	const key = tagKey(name);
	if (!key) return null;
	let best: ManagedTag | null = null;
	let bestScore = 99;
	for (const tag of tags) {
		const other = tagKey(tag.name);
		if (!other) continue;
		let score = distance(key, other);
		if (
			score > 2 &&
			Math.min(key.length, other.length) >= 3 &&
			(key.includes(other) || other.includes(key))
		) {
			score = 2;
		}
		if (score < bestScore) {
			bestScore = score;
			best = tag;
		}
	}
	return bestScore <= 2 ? best : null;
};

const formatNumber = (value: number) => value.toLocaleString();

export default function ImportReview({
	pending,
	onCancel,
	onImport,
	importSource,
}: ImportReviewProps) {
	const notification = useNotification();
	const { data: tagData, isLoading } = useGetLinkTagsQuery();
	const [createTag] = useCreateLinkTagMutation();

	const tags = useMemo(() => tagData?.items ?? [], [tagData]);
	const brands = useMemo(() => tagData?.brands ?? [], [tagData]);
	const canManage = Boolean(tagData?.canManage);
	const requireTags = Boolean(tagData?.requireTags);

	/* ----- What the file contains ----------------------------------- */
	const stats = useMemo(() => {
		let withDates = 0;
		let withClicks = 0;
		let totalClicks = 0;
		let withTags = 0;
		const fileTags = new Map<string, { name: string; count: number }>();

		for (const row of pending.rows) {
			if (row.createdAt) withDates++;
			if (row.clicks !== undefined && row.clicks !== "") {
				const clicks = Number(
					String(row.clicks).replace(/[^0-9]/g, "")
				);
				if (Number.isFinite(clicks)) {
					withClicks++;
					totalClicks += clicks;
				}
			}
			const seen = new Set<string>();
			for (const raw of row.tags ?? []) {
				const name = raw.trim();
				const key = name.toLowerCase();
				if (!name || seen.has(key)) continue;
				seen.add(key);
				const entry = fileTags.get(key) ?? { name, count: 0 };
				entry.count++;
				fileTags.set(key, entry);
			}
			if (seen.size) withTags++;
		}

		return {
			withDates,
			withClicks,
			totalClicks,
			withTags,
			fileTags: [...fileTags.entries()]
				.map(([key, value]) => ({ key, ...value }))
				.sort(
					(a, b) => b.count - a.count || a.name.localeCompare(b.name)
				),
		};
	}, [pending.rows]);

	/* ----- Automatic matches ---------------------------------------- */
	const autoMatches = useMemo(() => {
		const byKey = new Map<string, ManagedTag>();
		for (const tag of tags) {
			byKey.set(tag.id, tag);
			const key = tagKey(tag.name);
			if (key && !byKey.has(key)) byKey.set(key, tag);
		}
		const result = new Map<string, ManagedTag>();
		for (const fileTag of stats.fileTags) {
			const match =
				byKey.get(fileTag.name) ?? byKey.get(tagKey(fileTag.name));
			if (match) result.set(fileTag.key, match);
		}
		return result;
	}, [tags, stats.fileTags]);

	const [overrides, setOverrides] = useState<Record<string, TagTarget>>({});
	const [onDuplicate, setOnDuplicate] = useState<"update" | "skip">("update");
	const labelSource = importSource || "file";
	const [showAs, setShowAs] = useState<"imported" | "me">(
		importSource ? "imported" : "me"
	);
	const [fallbackTag, setFallbackTag] = useState<string>(NONE);
	const [newTagBrand, setNewTagBrand] = useState<string>(NONE);
	const [bulkTarget, setBulkTarget] = useState<string>(NONE);
	const [isStarting, setIsStarting] = useState(false);

	const defaultTarget = (key: string): TagTarget => {
		const match = autoMatches.get(key);
		if (match) return `tag:${match.id}`;
		return canManage ? CREATE : SKIP;
	};
	const targetFor = (key: string): TagTarget =>
		overrides[key] ?? defaultTarget(key);

	/* Tags not yet pointed at an existing DASHIE Link tag. */
	const unmatched = stats.fileTags.filter(
		(t) => !targetFor(t.key).startsWith("tag:")
	);
	const toCreate = stats.fileTags.filter((t) => targetFor(t.key) === CREATE);

	const setAllUnmatched = (target: TagTarget) => {
		setOverrides((current) => {
			const next = { ...current };
			for (const tag of unmatched) next[tag.key] = target;
			return next;
		});
	};

	/* ----- Options --------------------------------------------------- */
	const tagOptions = useMemo((): SelectOption<string>[] => {
		const brandOrder = new Map(brands.map((b, i) => [b.id, i]));
		return [...tags]
			.sort((a, b) => {
				const ab = brandOrder.get(a.brandId ?? "") ?? 999;
				const bb = brandOrder.get(b.brandId ?? "") ?? 999;
				return ab - bb || a.name.localeCompare(b.name);
			})
			.map((tag) => ({
				value: `tag:${tag.id}`,
				label: (
					<span className="import-review-option">
						<TagChip name={tag.name} color={tag.color} />
						{tag.brandName && (
							<span className="import-review-option-brand">
								{tag.brandName}
							</span>
						)}
					</span>
				),
			}));
	}, [tags, brands]);

	const mappingOptions = (name: string): SelectOption<string>[] => [
		...tagOptions,
		...(canManage
			? [
					{
						value: CREATE,
						label: (
							<span className="import-review-option import-review-option-create">
								<Sparkles aria-hidden="true" />
								{sprintf(
									/* translators: %s: tag name */
									__("Create new tag “%s”"),
									name
								)}
							</span>
						),
					},
				]
			: []),
		{
			value: SKIP,
			label: (
				<span className="import-review-option import-review-option-skip">
					{__("Don’t import this tag")}
				</span>
			),
		},
	];

	const bulkOptions: SelectOption<string>[] = [
		{ value: NONE, label: __("Choose a tag…") },
		...tagOptions,
	];

	const fallbackOptions: SelectOption<string>[] = [
		{ value: NONE, label: __("No tag") },
		...tagOptions.map((o) => ({ ...o, value: o.value.slice(4) })),
	];

	const brandOptions: SelectOption<string>[] = [
		{ value: NONE, label: __("No brand") },
		...brands.map((brand) => ({
			value: brand.id,
			label: <TagChip name={brand.name} color={brand.color} />,
		})),
	];

	/* ----- Rows left without a tag ----------------------------------- */
	const untaggedCount = pending.rows.filter((row) => {
		const targets = (row.tags ?? []).map((raw) =>
			targetFor(raw.trim().toLowerCase())
		);
		return !targets.some((t) => t !== SKIP);
	}).length;

	/* ----- Import ----------------------------------------------------- */
	const startImport = async () => {
		setIsStarting(true);
		try {
			const created = new Map<string, string>();
			for (const fileTag of toCreate) {
				const tag = await createTag({
					name: fileTag.name,
					brandId: newTagBrand || null,
				}).unwrap();
				created.set(fileTag.key, tag.id);
			}

			const rows = pending.rows.map((row): ImportRecord => {
				const ids: string[] = [];
				for (const raw of row.tags ?? []) {
					const key = raw.trim().toLowerCase();
					const target = targetFor(key);
					const id =
						target === CREATE
							? created.get(key)
							: target.startsWith("tag:")
								? target.slice(4)
								: undefined;
					if (id && !ids.includes(id)) ids.push(id);
				}
				if (!ids.length && fallbackTag) ids.push(fallbackTag);
				return { ...row, tags: ids.length ? ids : undefined };
			});

			onImport(
				rows,
				onDuplicate,
				showAs === "imported" ? labelSource : undefined
			);
		} catch (err) {
			notification.error(
				__("Couldn’t create the new tags"),
				getErrorMessage(err, __("Unknown error"))
			);
			setIsStarting(false);
		}
	};

	const hasHistory = stats.withDates > 0 || stats.withClicks > 0;

	return (
		<div className="import-review">
			<div className="import-review-file">
				<FileText aria-hidden="true" />
				<div>
					<div className="import-review-file-name">
						{pending.name}
					</div>
					<div className="import-review-file-meta">
						{sprintf(
							/* translators: %s: number of links */
							_n(
								"%s link ready to import",
								"%s links ready to import",
								pending.rows.length
							),
							formatNumber(pending.rows.length)
						)}
					</div>
				</div>
			</div>

			{/* What was found */}
			<div className="import-review-stats">
				<div
					className={cn(
						"import-review-stat",
						!stats.withDates && "import-review-stat-empty"
					)}
				>
					<CalendarClock aria-hidden="true" />
					<span className="import-review-stat-value">
						{formatNumber(stats.withDates)}
					</span>
					<span className="import-review-stat-label">
						{__("with created dates")}
					</span>
				</div>
				<div
					className={cn(
						"import-review-stat",
						!stats.withClicks && "import-review-stat-empty"
					)}
				>
					<MousePointerClick aria-hidden="true" />
					<span className="import-review-stat-value">
						{formatNumber(stats.totalClicks)}
					</span>
					<span className="import-review-stat-label">
						{sprintf(
							/* translators: %s: number of links */
							__("clicks across %s links"),
							formatNumber(stats.withClicks)
						)}
					</span>
				</div>
				<div
					className={cn(
						"import-review-stat",
						!stats.withTags && "import-review-stat-empty"
					)}
				>
					<Tags aria-hidden="true" />
					<span className="import-review-stat-value">
						{formatNumber(stats.fileTags.length)}
					</span>
					<span className="import-review-stat-label">
						{sprintf(
							/* translators: %s: number of links */
							__("tags on %s links"),
							formatNumber(stats.withTags)
						)}
					</span>
				</div>
			</div>

			{!pending.hasTagColumn && (
				<div className="import-review-note">
					<CircleAlert aria-hidden="true" />
					<p>
						{__(
							"This file has no Tags column. When exporting from Dub, open Columns in the export dialog and tick Tags (and Created at and Clicks) so they come across too."
						)}
					</p>
				</div>
			)}

			{hasHistory && (
				<p className="import-review-help">
					{__(
						"Created dates and click totals are kept. Imported clicks are added to each link’s lifetime total, but they aren’t broken down by day, country or device, so Insights and date-filtered views only count clicks recorded in DASHIE Link."
					)}
				</p>
			)}

			{/* Who the links show as created by */}
			<section className="import-review-section">
				<h3 className="import-review-heading">
					{__("Show these links as created by")}
				</h3>
				<div className="import-review-choices" role="radiogroup">
					{(
						[
							[
								"imported",
								sprintf(
									/* translators: %s is where the links came from, e.g. Dub */
									__("Imported from %s"),
									importSourceName(labelSource)
								),
								__(
									"No person is shown as the creator. Links stay owned by your account behind the scenes. With “Update it” below, links you imported before are relabelled too."
								),
							],
							[
								"me",
								__("Me"),
								__(
									"Show your name and avatar on every imported link."
								),
							],
						] as const
					).map(([value, title, copy]) => (
						<label
							key={value}
							className={cn(
								"import-review-choice",
								showAs === value &&
									"import-review-choice-active"
							)}
						>
							<input
								type="radio"
								aria-label={title}
								name="import-show-as"
								value={value}
								checked={showAs === value}
								onChange={() => setShowAs(value)}
							/>
							<span>
								<span className="import-review-choice-title">
									{title}
								</span>
								<span className="import-review-choice-copy">
									{copy}
								</span>
							</span>
						</label>
					))}
				</div>
			</section>

			{/* Existing links */}
			<section className="import-review-section">
				<h3 className="import-review-heading">
					{__("If a short link already exists")}
				</h3>
				<div className="import-review-choices" role="radiogroup">
					{(
						[
							[
								"update",
								__("Update it"),
								__(
									"Add the imported clicks, created date and tags. The destination isn’t changed."
								),
							],
							[
								"skip",
								__("Skip it"),
								__("Leave the existing link exactly as it is."),
							],
						] as const
					).map(([value, title, copy]) => (
						<label
							key={value}
							className={cn(
								"import-review-choice",
								onDuplicate === value &&
									"import-review-choice-active"
							)}
						>
							<input
								type="radio"
								aria-label={title}
								name="import-duplicates"
								value={value}
								checked={onDuplicate === value}
								onChange={() => setOnDuplicate(value)}
							/>
							<span>
								<span className="import-review-choice-title">
									{title}
								</span>
								<span className="import-review-choice-copy">
									{copy}
								</span>
							</span>
						</label>
					))}
				</div>
			</section>

			{/* Tag mapping */}
			{stats.fileTags.length > 0 && (
				<section className="import-review-section">
					<div className="import-review-heading-row">
						<h3 className="import-review-heading">
							{__("Match tags")}
						</h3>
						<span className="import-review-heading-meta">
							{sprintf(
								/* translators: 1: matched count, 2: total count */
								__("%1$s of %2$s matched automatically"),
								[
									String(autoMatches.size),
									String(stats.fileTags.length),
								]
							)}
						</span>
					</div>

					{unmatched.length > 0 && (
						<div className="import-review-bulk">
							<span className="import-review-bulk-label">
								{sprintf(
									/* translators: %s: number of tags */
									_n(
										"%s unmatched tag:",
										"%s unmatched tags:",
										unmatched.length
									),
									String(unmatched.length)
								)}
							</span>
							<Select
								value={bulkTarget}
								onChange={setBulkTarget}
								options={bulkOptions}
								ariaLabel={__(
									"Tag to use for all unmatched tags"
								)}
								className="import-review-bulk-select"
							/>
							<Button
								size="sm"
								variant="secondary"
								disabled={!bulkTarget}
								onClick={() => setAllUnmatched(bulkTarget)}
							>
								{__("Map all")}
							</Button>
							{canManage && (
								<Button
									size="sm"
									variant="ghost"
									onClick={() => setAllUnmatched(CREATE)}
								>
									{__("Create all")}
								</Button>
							)}
							<Button
								size="sm"
								variant="ghost"
								onClick={() => setAllUnmatched(SKIP)}
							>
								{__("Skip all")}
							</Button>
						</div>
					)}

					<div className="import-review-tags">
						<div className="import-review-tags-head">
							<span>{__("In your file")}</span>
							<span />
							<span>{__("In DASHIE Link")}</span>
						</div>
						{stats.fileTags.map((fileTag) => {
							const target = targetFor(fileTag.key);
							const auto = autoMatches.get(fileTag.key);
							const guess = auto
								? null
								: suggestFor(fileTag.name, tags);
							const suggestion =
								guess && target !== `tag:${guess.id}`
									? guess
									: null;
							return (
								<div
									key={fileTag.key}
									className={cn(
										"import-review-tag",
										target === SKIP &&
											"import-review-tag-skipped"
									)}
								>
									<div className="import-review-tag-source">
										<span className="import-review-tag-name">
											{fileTag.name}
										</span>
										<span className="import-review-tag-count">
											{sprintf(
												/* translators: %s: number of links */
												_n(
													"%s link",
													"%s links",
													fileTag.count
												),
												formatNumber(fileTag.count)
											)}
										</span>
									</div>
									<ArrowRight
										className="import-review-tag-arrow"
										aria-hidden="true"
									/>
									<div className="import-review-tag-target">
										<Select
											value={target}
											onChange={(value) =>
												setOverrides((current) => ({
													...current,
													[fileTag.key]: value,
												}))
											}
											options={mappingOptions(
												fileTag.name
											)}
											ariaLabel={sprintf(
												/* translators: %s: tag name */
												__("DASHIE Link tag for “%s”"),
												fileTag.name
											)}
										/>
										{auto && !overrides[fileTag.key] && (
											<span className="import-review-tag-hint">
												{__("Matched by name")}
											</span>
										)}
										{suggestion && (
											<button
												type="button"
												className="import-review-suggest"
												onClick={() =>
													setOverrides((current) => ({
														...current,
														[fileTag.key]: `tag:${suggestion.id}`,
													}))
												}
											>
												{__("Did you mean")}{" "}
												<TagChip
													name={suggestion.name}
													color={suggestion.color}
												/>
												?
											</button>
										)}
									</div>
								</div>
							);
						})}
					</div>

					{toCreate.length > 0 && (
						<div className="import-review-create">
							<SelectField
								label={sprintf(
									/* translators: %s: number of tags */
									_n(
										"Brand for %s new tag",
										"Brand for %s new tags",
										toCreate.length
									),
									String(toCreate.length)
								)}
								helperText={__(
									"New tags take the brand’s colour, and their links are filed into its folder."
								)}
								value={newTagBrand}
								onChange={setNewTagBrand}
								options={brandOptions}
							/>
						</div>
					)}
				</section>
			)}

			{/* Links left without a tag */}
			{untaggedCount > 0 && (
				<section
					className={cn(
						"import-review-section",
						requireTags &&
							!fallbackTag &&
							"import-review-section-warning"
					)}
				>
					<SelectField
						label={sprintf(
							/* translators: %s: number of links */
							_n(
								"Tag for %s link without a tag",
								"Tag for %s links without a tag",
								untaggedCount
							),
							formatNumber(untaggedCount)
						)}
						helperText={
							requireTags
								? __(
										"Every link needs a tag, so links left without one won’t be imported."
									)
								: __(
										"Optional. Applied only to links with no tag."
									)
						}
						value={fallbackTag}
						onChange={setFallbackTag}
						options={fallbackOptions}
					/>
				</section>
			)}

			<div className="import-review-actions">
				<Button
					variant="ghost"
					onClick={onCancel}
					disabled={isStarting}
				>
					{__("Choose another file")}
				</Button>
				<Button
					onClick={() => void startImport()}
					disabled={isLoading || isStarting}
					loading={isStarting}
				>
					{sprintf(
						/* translators: %s: number of links */
						_n(
							"Import %s link",
							"Import %s links",
							pending.rows.length
						),
						formatNumber(pending.rows.length)
					)}
				</Button>
			</div>
		</div>
	);
}
