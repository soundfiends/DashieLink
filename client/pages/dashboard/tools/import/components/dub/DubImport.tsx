/**
 * DashieLink: Tools → Import → From Dub.
 *
 * Step 1 imports Dub's links export (links, tags, created dates, lifetime
 * clicks). Step 2 imports Dub's events export (individual clicks), which
 * fills Insights, charts and link analytics with Dub's history.
 */
import type { Dispatch, SetStateAction } from "react";
import { ListChecks, Link2, MousePointerClick } from "lucide-react";

import { __ } from "@/i18n";

import FileUpload from "../file-upload/FileUpload";
import type { ImportStatus } from "../types";
import DubEventsImport from "./DubEventsImport";

export default function DubImport({
	importStatus,
	setImportStatus,
}: {
	importStatus: ImportStatus;
	setImportStatus: Dispatch<SetStateAction<ImportStatus>>;
}) {
	return (
		<div className="dub-import">
			<section className="dub-import-intro">
				<h2>{__("Move from Dub")}</h2>
				<p>
					{__(
						"Bring your Dub links and their click history into DASHIE Link. Both steps can be run again at any time: existing links are updated and clicks already imported are skipped, so nothing is counted twice."
					)}
				</p>
				<details className="dub-checklist">
					<summary>
						<ListChecks aria-hidden="true" />
						{__("Moving day checklist")}
					</summary>
					<ol>
						<li>
							{__(
								"Point the short domains still on Dub (e.g. listnr.link) at DASHIE Link in Settings → Domains, so Dub stops collecting clicks."
							)}
						</li>
						<li>
							{__(
								"In Dub, export your links (Links → ⋮ → Export as CSV, with every column ticked) and your events (Events → choose the full date range → Download as CSV). For a long history, export events a month or two at a time."
							)}
						</li>
						<li>{__("Import the links export below (step 1).")}</li>
						<li>{__("Import the events export (step 2).")}</li>
						<li>
							{__(
								"If step 2 lists links that weren’t found, import a newer links export and run step 2 again."
							)}
						</li>
					</ol>
				</details>
			</section>

			<section className="dub-step">
				<header className="dub-step-head">
					<span className="dub-step-number">1</span>
					<div>
						<h3>
							<Link2 aria-hidden="true" />
							{__("Links")}
						</h3>
						<p>
							{__(
								"Dub → Links → ⋮ → Export as CSV. Brings in short links, destinations, tags, created dates and lifetime clicks. Existing links get their clicks, dates and tags updated; destinations are never changed."
							)}
						</p>
					</div>
				</header>
				<FileUpload
					importStatus={importStatus}
					setImportStatus={setImportStatus}
					sampleData={[]}
					compact
					importSource="dub"
				/>
			</section>

			<section className="dub-step">
				<header className="dub-step-head">
					<span className="dub-step-number">2</span>
					<div>
						<h3>
							<MousePointerClick aria-hidden="true" />
							{__("Click history")}
						</h3>
						<p>
							{__(
								"Dub → Events → choose the date range → Download as CSV. Each click comes across with its time, location, device, browser and referrer, so it shows in Insights and link analytics like a click recorded here."
							)}
						</p>
					</div>
				</header>
				<DubEventsImport />
			</section>
		</div>
	);
}
