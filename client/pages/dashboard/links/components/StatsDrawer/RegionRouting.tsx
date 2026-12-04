/**
 * DashieLink: where region-targeted visitors were sent.
 *
 * One row per region rule (plus "everyone else"), with the destination it
 * sends to and the clicks it handled in the selected period.
 */
import { ArrowRight, Route, Users } from "lucide-react";

import type { RegionRoute, RegionRouting as RegionRoutingData } from "@/api";
import { __, _n, sprintf } from "@/i18n";
import { formatCount, getCountryFlagEmoji } from "@/shared/formatting";

const regionNames = (() => {
	try {
		return new Intl.DisplayNames(undefined, { type: "region" });
	} catch {
		return null;
	}
})();

function countryName(code: string): string {
	if (!code) return "";
	try {
		return regionNames?.of(code) ?? code;
	} catch {
		return code;
	}
}

function routeLabel(route: RegionRoute): string {
	if (route.type === "default") {
		return __("Everyone else");
	}
	const parts = [route.city, route.region].filter(Boolean);
	const country = countryName(route.country);
	return parts.length ? `${parts.join(", ")}, ${country}` : country;
}

function routeScope(route: RegionRoute): string {
	if (route.type === "default") {
		return __("Default destination · no rule matched");
	}
	const scope = route.city
		? route.radius
			? sprintf(
					/* translators: %d: distance in kilometres */
					__("City + nearby within %d km"),
					route.radius
				)
			: __("City")
		: route.region
			? __("State / region")
			: __("Country");
	return route.type === "removed"
		? sprintf(
				/* translators: %s: City, State or Country */
				__("%s · rule since changed or removed"),
				scope
			)
		: scope;
}

function displayUrl(url: string): string {
	return url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

export default function RegionRouting({
	routing,
}: {
	routing: RegionRoutingData;
}) {
	const routes = [...routing.routes].sort((a, b) => {
		// Busiest first; "everyone else" and removed rules after rules with the same count.
		if (b.clicks !== a.clicks) return b.clicks - a.clicks;
		const order = { rule: 0, default: 1, removed: 2 } as const;
		return order[a.type] - order[b.type];
	});
	const total = routing.trackedClicks;
	const ruleCount = routing.routes.filter((r) => r.type === "rule").length;
	const max = Math.max(1, ...routes.map((r) => r.clicks));

	return (
		<section className="links-drawer-section region-routing">
			<div className="region-routing-head">
				<div>
					<h3 className="links-drawer-section-title">
						{__("Region routing")}
					</h3>
					<p className="region-routing-sub">
						{sprintf(
							/* translators: %s: number of rules */
							_n(
								"Where visitors were sent by this link’s %s region rule.",
								"Where visitors were sent by this link’s %s region rules.",
								ruleCount
							),
							formatCount(ruleCount)
						)}
					</p>
				</div>
				<div className="region-routing-total">
					<Route aria-hidden="true" />
					<span>
						{sprintf(
							/* translators: %s: number of clicks */
							_n("%s routed click", "%s routed clicks", total),
							formatCount(total)
						)}
					</span>
				</div>
			</div>

			<ol className="region-routing-list">
				{routes.map((route) => {
					const share = total > 0 ? (route.clicks / total) * 100 : 0;
					return (
						<li
							key={`${route.type}-${route.key}`}
							className={`region-routing-item region-routing-${route.type}${
								route.clicks === 0 ? " is-empty" : ""
							}`}
						>
							<div className="region-routing-place">
								<span
									className="region-routing-flag"
									aria-hidden="true"
								>
									{route.type === "default"
										? "🌐"
										: getCountryFlagEmoji(route.country)}
								</span>
								<div className="region-routing-place-text">
									<span className="region-routing-name">
										{routeLabel(route)}
									</span>
									<span className="region-routing-scope">
										{routeScope(route)}
									</span>
								</div>
							</div>

							<div className="region-routing-dest">
								<ArrowRight
									className="region-routing-arrow"
									aria-hidden="true"
								/>
								{route.destination ? (
									<a
										href={route.destination}
										target="_blank"
										rel="noopener noreferrer"
										className="region-routing-url preserve-ltr-value"
										title={route.destination}
									>
										{displayUrl(route.destination)}
									</a>
								) : (
									<span className="region-routing-url">
										—
									</span>
								)}
							</div>

							<div className="region-routing-stats">
								<span className="region-routing-clicks">
									{formatCount(route.clicks)}
								</span>
								<span className="region-routing-meta">
									{total > 0
										? `${share.toFixed(share < 10 && share > 0 ? 1 : 0)}%`
										: "0%"}
									<span aria-hidden="true"> · </span>
									<Users aria-hidden="true" />
									{formatCount(route.visitors)}
								</span>
							</div>

							<div
								className="region-routing-bar"
								aria-hidden="true"
							>
								<span
									style={{
										width: `${(route.clicks / max) * 100}%`,
									}}
								/>
							</div>
						</li>
					);
				})}
			</ol>

			{routing.untrackedClicks > 0 ? (
				<p className="region-routing-note">
					{sprintf(
						/* translators: %s: number of clicks */
						_n(
							"%s earlier click isn’t included: it was recorded before DASHIE Link started tracking which region rule each visitor matched.",
							"%s earlier clicks aren’t included: they were recorded before DASHIE Link started tracking which region rule each visitor matched.",
							routing.untrackedClicks
						),
						formatCount(routing.untrackedClicks)
					)}
				</p>
			) : null}
		</section>
	);
}
