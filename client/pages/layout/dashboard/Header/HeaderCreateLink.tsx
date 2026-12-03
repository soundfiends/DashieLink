/**
 * DashieLink: "Create link" button available on every dashboard page.
 *
 * Opens the link builder in place. Press C anywhere (outside a text field)
 * to open it too.
 */
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";

import { useAdminAccess } from "@/hooks";
import { __ } from "@/i18n";
import LinkBuilderModal from "@/pages/dashboard/links/components/LinkBuilder";

export function HeaderCreateLink() {
	const { canCreateLinks } = useAdminAccess();
	const [open, setOpen] = useState(false);

	useEffect(() => {
		if (!canCreateLinks) return;
		const onKey = (event: KeyboardEvent) => {
			if (open || event.metaKey || event.ctrlKey || event.altKey) return;
			if (event.key.toLowerCase() !== "c") return;
			const target = event.target as HTMLElement | null;
			if (
				target?.closest(
					"input, textarea, select, [contenteditable=true], [role=dialog], [role=combobox], [role=listbox]"
				) ||
				document.querySelector("[role=dialog]")
			) {
				return;
			}
			event.preventDefault();
			setOpen(true);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, canCreateLinks]);

	if (!canCreateLinks) {
		return null;
	}

	return (
		<>
			<button
				type="button"
				className="dashboard-header-create"
				onClick={() => setOpen(true)}
				title={__("Create link (C)")}
			>
				<Plus size={16} aria-hidden="true" />
				<span className="dashboard-header-create-label">
					{__("Create link")}
				</span>
				<kbd className="dashboard-header-create-kbd">C</kbd>
			</button>
			<LinkBuilderModal open={open} onClose={() => setOpen(false)} />
		</>
	);
}
