/**
 * DashieLink: compact "create link" bar that opens the link builder.
 *
 * Paste a URL and press Enter to open the full builder with the
 * destination already filled in. (The header button and the C shortcut
 * work on every page.)
 */
import { useState, type FormEvent } from "react";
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
