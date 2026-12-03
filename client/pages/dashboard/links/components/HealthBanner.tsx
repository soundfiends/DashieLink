/**
 * DashieLink: warning on the Links page when links have broken destinations.
 * Shown to administrators when the alert is turned on in Settings → Link
 * Health. Hiding it lasts until the number of broken links changes.
 */
import { useState } from "react";
import { Link } from "react-router";
import { AlertTriangle, ArrowRight } from "lucide-react";

import { __, _n, sprintf } from "@/i18n";
import { useGetHealthSummaryQuery } from "@/state/slices/api";

const DISMISS_KEY = "dashielink:health-banner-dismissed";

function readDismissed(): string | null {
	try {
		return window.sessionStorage.getItem(DISMISS_KEY);
	} catch {
		return null;
	}
}

export default function HealthBanner({ enabled }: { enabled: boolean }) {
	const { data } = useGetHealthSummaryQuery(undefined, {
		skip: !enabled,
		pollingInterval: 5 * 60 * 1000,
	});
	const [dismissed, setDismissed] = useState<string | null>(readDismissed);

	if (!enabled || !data?.banner || data.problems < 1) {
		return null;
	}

	if (dismissed === String(data.problems)) {
		return null;
	}

	return (
		<div className="health-banner" role="status">
			<AlertTriangle size={18} aria-hidden="true" />
			<p className="health-banner-text">
				{sprintf(
					_n(
						"%d short link has a broken destination.",
						"%d short links have broken destinations.",
						data.problems
					),
					data.problems
				)}
			</p>
			<Link
				to="/dashboard/settings/health"
				className="health-banner-link"
			>
				{__("Review in Link Health")}
				<ArrowRight size={14} aria-hidden="true" />
			</Link>
			<button
				type="button"
				className="health-banner-dismiss"
				onClick={() => {
					try {
						window.sessionStorage.setItem(
							DISMISS_KEY,
							String(data.problems)
						);
					} catch {
						/* ignore */
					}
					setDismissed(String(data.problems));
				}}
			>
				{__("Hide")}
			</button>
		</div>
	);
}
