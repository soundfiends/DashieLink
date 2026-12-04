import { RotateCcw, Trash2 } from "lucide-react";
import { __, sprintf } from "@/i18n";
import { cn } from "@/shared/formatting";

import type { LinksSortBy, LinksSortOrder } from "../../types";
import type { TableHeaderRowProps } from "../types";

interface SortableHeaderButtonProps {
	label: string;
	targetSort: LinksSortBy;
	activeSort?: LinksSortBy;
	sortOrder?: LinksSortOrder;
	onSort?: (sortBy: LinksSortBy, sortOrder: LinksSortOrder) => void;
	className?: string;
	align?: "start" | "center" | "end";
}

function SortIndicator({
	isActive,
	sortOrder,
}: {
	isActive: boolean;
	sortOrder: LinksSortOrder;
}) {
	const isAsc = isActive && sortOrder === "asc";
	const isDesc = isActive && sortOrder === "desc";

	return (
		<span className="links-table-sort-indicator" aria-hidden="true">
			<svg
				width="8"
				height="12"
				viewBox="0 0 8 12"
				fill="none"
				xmlns="http://www.w3.org/2000/svg"
				className="block"
			>
				{/* Top triangle (ASC) */}
				<path
					d="M4 1L7.5 5H0.5L4 1Z"
					fill="currentColor"
					className={
						isAsc
							? "links-table-sort-triangle-active"
							: "links-table-sort-triangle-inactive"
					}
				/>
				{/* Bottom triangle (DESC) */}
				<path
					d="M4 11L0.5 7H7.5L4 11Z"
					fill="currentColor"
					className={
						isDesc
							? "links-table-sort-triangle-active"
							: "links-table-sort-triangle-inactive"
					}
				/>
			</svg>
		</span>
	);
}

function SortableHeaderButton({
	label,
	targetSort,
	activeSort,
	sortOrder = "desc",
	onSort,
	className = "",
	align = "start",
}: SortableHeaderButtonProps) {
	const isActive =
		targetSort === "createdAt"
			? activeSort === "createdAt" || activeSort === "updatedAt"
			: activeSort === targetSort;

	if (!onSort) return <span>{label}</span>;

	const handleClick = () => {
		if (isActive) {
			const nextOrder = sortOrder === "asc" ? "desc" : "asc";
			const nextSort =
				targetSort === "createdAt" && activeSort === "updatedAt"
					? "updatedAt"
					: targetSort;
			onSort(nextSort, nextOrder);
		} else {
			const defaultOrder =
				targetSort === "title" || targetSort === "health"
					? "asc"
					: "desc";
			onSort(targetSort, defaultOrder);
		}
	};

	return (
		<button
			type="button"
			onClick={handleClick}
			className={cn(
				"links-table-header-sort-btn",
				align === "center"
					? "justify-center"
					: align === "end"
						? "justify-end"
						: "justify-start",
				className
			)}
		>
			<span>{label}</span>
			<SortIndicator isActive={isActive} sortOrder={sortOrder} />
		</button>
	);
}

function TableHeaderRow({
	selectedCount = 0,
	onSelectAll,
	onBulkDelete,
	onDeleteAll,
	onBulkRestore,
	onEmptyTrash,
	isTrashTab = false,
	trashedCount = 0,
	sortBy,
	sortOrder = "desc",
	onSortChange,
	canTrashSelected,
	canViewAnalytics = false,
	isAdmin = false,
}: TableHeaderRowProps) {
	const appliedSort = sortOrder === "asc" ? "ascending" : "descending";
	const hasSelection = selectedCount > 0;
	if (hasSelection) {
		return (
			<tr className="links-table-header-row links-table-header-row-selected">
				<th className="links-table-header-cell links-table-header-cell-select">
					<input
						type="checkbox"
						checked
						onChange={onSelectAll}
						className="links-checkbox"
						aria-label={__("Deselect all links")}
					/>
				</th>
				<th colSpan={4} className="links-table-header-cell-actions">
					<div className="links-table-header-actions-group">
						<span className="links-table-selection-count">
							{sprintf(__("%s selected"), String(selectedCount))}
						</span>
						{isTrashTab ? (
							<>
								{onBulkRestore && (
									<button
										type="button"
										onClick={onBulkRestore}
										className="links-table-header-delete-selected text-primary-600 hover:text-primary-700"
									>
										<RotateCcw size={13} />
										<span>{__("Restore selected")}</span>
									</button>
								)}
								{onBulkDelete && (
									<button
										type="button"
										onClick={onBulkDelete}
										className="links-table-header-delete-selected"
									>
										<Trash2 size={13} />
										<span>{__("Delete permanently")}</span>
									</button>
								)}
								{onEmptyTrash && trashedCount > 0 && (
									<button
										type="button"
										onClick={onEmptyTrash}
										className="links-table-header-delete-all"
									>
										<Trash2 size={13} />
										<span>{__("Empty trash")}</span>
									</button>
								)}
							</>
						) : (
							<>
								{onBulkDelete && (
									<button
										type="button"
										onClick={onBulkDelete}
										className="links-table-header-delete-selected"
									>
										<Trash2 size={13} />
										<span>
											{canTrashSelected === false
												? __("Delete permanently")
												: __("Delete selected")}
										</span>
									</button>
								)}
								{onDeleteAll && (
									<button
										type="button"
										onClick={onDeleteAll}
										className="links-table-header-delete-all"
									>
										<Trash2 size={13} />
										<span>{__("Delete all")}</span>
									</button>
								)}
							</>
						)}
					</div>
				</th>
			</tr>
		);
	}

	return (
		<tr className="links-table-header-row">
			<th className="links-table-header-cell links-table-header-cell-select">
				{onSelectAll ? (
					<input
						type="checkbox"
						checked={false}
						onChange={onSelectAll}
						className="links-checkbox"
						aria-label={__("Select all links")}
					/>
				) : (
					<span
						className="links-table-selection-placeholder"
						aria-hidden="true"
					/>
				)}
			</th>
			<th className="links-table-header-cell links-table-header-cell-link">
				<div className="links-table-header-link">
					<span>{__("Link")}</span>
					<span className="links-table-header-sorts links-row-meta-info">
						<span
							className="links-table-header-sort-created"
							aria-sort={
								sortBy === "createdAt" || sortBy === "updatedAt"
									? appliedSort
									: undefined
							}
						>
							<SortableHeaderButton
								label={__("Created")}
								targetSort="createdAt"
								activeSort={sortBy}
								sortOrder={sortOrder}
								onSort={onSortChange}
							/>
						</span>
						<span
							className="links-table-header-sort-health"
							aria-sort={
								sortBy === "health" ? appliedSort : undefined
							}
						>
							<SortableHeaderButton
								label={__("Health")}
								targetSort="health"
								activeSort={sortBy}
								sortOrder={sortOrder}
								onSort={onSortChange}
							/>
						</span>
					</span>
				</div>
			</th>
			<th className="links-table-header-cell links-table-header-cell-tags">
				{__("Tags")}
			</th>
			<th
				className="links-table-header-cell links-table-header-cell-performance"
				aria-sort={sortBy === "clicks" ? appliedSort : undefined}
			>
				{canViewAnalytics && isAdmin ? (
					<SortableHeaderButton
						label={__("Clicks")}
						targetSort="clicks"
						activeSort={sortBy}
						sortOrder={sortOrder}
						onSort={onSortChange}
					/>
				) : (
					<span>{__("Clicks")}</span>
				)}
			</th>
			<th className="links-table-header-cell links-table-header-cell-actions">
				<span className="sr-only">{__("Actions")}</span>
			</th>
		</tr>
	);
}

export default TableHeaderRow;
