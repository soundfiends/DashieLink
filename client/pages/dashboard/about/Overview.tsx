import {
	BarChart3,
	Folders,
	Globe2,
	Link2,
	MapPin,
	ShieldCheck,
	Terminal,
	Users,
} from "lucide-react";
import { __ } from "@/i18n";

export function Overview() {
	const capabilities = [
		{
			icon: Link2,
			title: __("Make links your own"),
			description: __(
				"Choose short aliases, create QR codes, and set passwords or expiration dates."
			),
		},
		{
			icon: BarChart3,
			title: __("See where clicks come from"),
			description: __(
				"Review traffic, referrers, devices, and locations without sending your analytics to another service."
			),
		},
		{
			icon: ShieldCheck,
			title: __("Control who has access"),
			description: __(
				"Manage user permissions, protect accounts with two-factor authentication, and review active sessions."
			),
		},
		{
			icon: Terminal,
			title: __("Work with the tools you use"),
			description: __(
				"Publish through the REST API, connect webhooks, or use an official integration."
			),
		},
	];

	/* DashieLink: what this customised version adds on top of PeakURL. */
	const additions = [
		{
			icon: Globe2,
			title: __("Multiple short domains"),
			description: __(
				"Run several branded short domains from one install, each with its own root redirect."
			),
		},
		{
			icon: Folders,
			title: __("Tags, brands and folders"),
			description: __(
				"Brand-coloured tags for reporting, with links filed into each brand's folder automatically."
			),
		},
		{
			icon: MapPin,
			title: __("Region targeting"),
			description: __(
				"Send people to different destinations from one short link, based on where they are."
			),
		},
		{
			icon: Users,
			title: __("Team workflow"),
			description: __(
				"Email invites, a Manager role, and who created each link."
			),
		},
	];

	return (
		<section className="about-overview">
			<h2>{__("Built on PeakURL")}</h2>
			<p className="about-section-intro">
				{__(
					"DASHIE Link is a customised version of PeakURL, an open-source, self-hosted link shortener. PeakURL is the foundation: it brings short links and click analytics into one dashboard on your own hosting, so you keep control of the addresses you share and the data behind them."
				)}
			</p>
			<h3 className="about-overview-subheading">
				{__("What PeakURL provides")}
			</h3>
			<ul className="about-capabilities">
				{capabilities.map(({ icon: Icon, title, description }) => (
					<li key={title}>
						<Icon
							size={20}
							className="about-capability-icon"
							aria-hidden="true"
						/>
						<div>
							<h3>{title}</h3>
							<p>{description}</p>
						</div>
					</li>
				))}
			</ul>
			<h3 className="about-overview-subheading">
				{__("What DASHIE Link adds")}
			</h3>
			<ul className="about-capabilities">
				{additions.map(({ icon: Icon, title, description }) => (
					<li key={title}>
						<Icon
							size={20}
							className="about-capability-icon"
							aria-hidden="true"
						/>
						<div>
							<h3>{title}</h3>
							<p>{description}</p>
						</div>
					</li>
				))}
			</ul>
			<div className="about-license">
				<h3>{__("MIT License")}</h3>
				<p>
					{__(
						"PeakURL is released under the MIT License by its original author. DASHIE Link keeps that licence and credits PeakURL as the original project."
					)}
				</p>
				<a
					href="https://go.peakurl.org/license"
					target="_blank"
					rel="noopener noreferrer"
					className="about-text-link"
				>
					{__("Read the license")}
				</a>
			</div>
		</section>
	);
}
