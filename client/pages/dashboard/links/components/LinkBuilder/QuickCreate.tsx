/**
 * DashieLink: compact "create link" bar that opens the link builder.
 *
 * Paste a URL and press Enter (or press C anywhere on the page) to open
 * the full builder with the destination already filled in.
 */
import { useEffect, useState, type FormEvent } from "react";
import { Link as LinkIcon, Plus } from "lucide-react";

import { Button, Input } from "@/components";
import { __ } from "@/i18n";

import LinkBuilderModal from "./LinkBuilderModal";

export default function QuickCreate() {
	const [url, setUrl] = useState("");
	const [open, setOpen] = useState(false);
	const [initial, setInitial] = useState("");

	const start = (event?: FormEvent) => {
		event?.preventDefault();
		setInitial(url.trim());
		setOpen(true);
	};

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (open || event.metaKey || event.ctrlKey || event.altKey) return;
			const target = event.target as HTMLElement | null;
			if (
				target?.closest(
					"input, textarea, select, [contenteditable=true], [role=dialog]"
				)
			)
				return;
			if (event.key.toLowerCase() === "c") {
				event.preventDefault();
				setInitial("");
				setOpen(true);
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open]);

	return (
		<>
			<form className="links-quick-create" onSubmit={start}>
				<div className="links-quick-create-input">
					<Input
						icon={LinkIcon}
						type="text"
						inputMode="url"
						valueDirection="ltr"
						placeholder={__("Paste a long URL to shorten…")}
						aria-label={__("Destination URL")}
						value={url}
						onChange={(event) => setUrl(event.target.value)}
						autoCapitalize="off"
						spellCheck={false}
					/>
				</div>
				<span className="links-quick-create-hint">
					{__("Press C to create a link")}
				</span>
				<Button type="submit" icon={Plus}>
					{__("Create link")}
				</Button>
			</form>
			<LinkBuilderModal
				open={open}
				onClose={() => {
					setOpen(false);
					setUrl("");
				}}
				initialDestination={initial}
			/>
		</>
	);
}
