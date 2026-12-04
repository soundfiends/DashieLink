/**
 * DashieLink: a short domain's setup status and what (if anything) is left to do.
 */
import { useState } from "react";
import {
	AlertTriangle,
	CheckCircle2,
	Circle,
	Clock,
	Copy,
	Loader2,
	RefreshCw,
	Wrench,
	XCircle,
} from "lucide-react";

import { Button, useNotification } from "@/components";
import { __, sprintf } from "@/i18n";
import { getErrorMessage } from "@/shared/errors";
import { formatRelativeTime } from "@/shared/dates";
import {
	useCheckDomainMutation,
	useSetupDomainMutation,
	type DomainSetupStatus,
	type ShortDomain,
} from "@/state/slices/api";

/** Second-level suffixes, so "triplem.com.au" counts as a top-level domain. */
const SECOND_LEVEL = new Set([
	"com.au",
	"net.au",
	"org.au",
	"edu.au",
	"gov.au",
	"asn.au",
	"id.au",
	"co.nz",
	"net.nz",
	"org.nz",
	"co.uk",
	"org.uk",
]);

function splitHost(hostname: string): { name: string; zone: string } {
	const labels = hostname.split(".");
	const suffix = labels.slice(-2).join(".");
	const zoneSize = SECOND_LEVEL.has(suffix) ? 3 : 2;
	if (labels.length <= zoneSize) {
		return { name: "@", zone: hostname };
	}
	return {
		name: labels.slice(0, labels.length - zoneSize).join("."),
		zone: labels.slice(-zoneSize).join("."),
	};
}

const STATUS_COPY: Record<
	DomainSetupStatus,
	{ label: string; tone: "ok" | "wait" | "warn" }
> = {
	connected: { label: __("Connected"), tone: "ok" },
	needs_cpanel: { label: __("Needs cPanel setup"), tone: "warn" },
	waiting_dns: { label: __("Waiting for DNS"), tone: "wait" },
	points_elsewhere: { label: __("Points elsewhere"), tone: "warn" },
	securing: { label: __("Getting certificate"), tone: "wait" },
	attention: { label: __("Not responding"), tone: "warn" },
};

export function DomainStatusBadge({ domain }: { domain: ShortDomain }) {
	const status = domain.setup?.status;
	if (!status) {
		return (
			<span className="domain-status domain-status-unknown">
				<Circle size={10} aria-hidden="true" />
				{__("Not checked yet")}
			</span>
		);
	}
	const copy = STATUS_COPY[status];
	return (
		<span className={`domain-status domain-status-${copy.tone}`}>
			{copy.tone === "ok" ? (
				<CheckCircle2 size={12} aria-hidden="true" />
			) : copy.tone === "wait" ? (
				<Loader2
					size={12}
					className="animate-spin"
					aria-hidden="true"
				/>
			) : (
				<AlertTriangle size={12} aria-hidden="true" />
			)}
			{copy.label}
		</span>
	);
}

type StepState = "done" | "waiting" | "todo" | "problem" | "skip";

function Step({
	state,
	title,
	children,
}: {
	state: StepState;
	title: string;
	children?: React.ReactNode;
}) {
	const Icon =
		state === "done"
			? CheckCircle2
			: state === "waiting"
				? Clock
				: state === "problem"
					? XCircle
					: Circle;
	return (
		<li className={`domain-step domain-step-${state}`}>
			<Icon size={16} className="domain-step-icon" aria-hidden="true" />
			<div className="domain-step-body">
				<p className="domain-step-title">{title}</p>
				{children ? (
					<div className="domain-step-text">{children}</div>
				) : null}
			</div>
		</li>
	);
}

export default function DomainSetup({
	domain,
	serverIps,
	nameservers,
	platformHost,
	cpanelConnected,
}: {
	domain: ShortDomain;
	serverIps: string[];
	nameservers: string[];
	platformHost: string;
	cpanelConnected: boolean;
}) {
	const notification = useNotification();
	const [checkDomain, { isLoading: isChecking }] = useCheckDomainMutation();
	const [setupDomain, { isLoading: isSettingUp }] = useSetupDomainMutation();
	const [copied, setCopied] = useState(false);

	const setup = domain.setup;
	const { name, zone } = splitHost(domain.hostname);
	const isApex = name === "@";
	const ip = serverIps[0] ?? "";

	const instructions = [
		sprintf(
			/* translators: %s is a hostname */
			__("To connect %s to DASHIE Link, add this DNS record:"),
			domain.hostname
		),
		"",
		isApex
			? `Type: A    Name: @ (${zone})    Value: ${ip}    TTL: 1 hour`
			: `Type: CNAME    Name: ${name}    Value: ${platformHost}    TTL: 1 hour`,
		...(isApex || !ip
			? []
			: [
					"",
					sprintf(
						/* translators: %s is an IP address */
						__(
							"(If CNAME isn’t possible, use an A record to %s instead.)"
						),
						ip
					),
				]),
		...(setup?.dns.status === "elsewhere" && setup.dns.current?.length
			? [
					"",
					sprintf(
						/* translators: %s is a list of IP addresses */
						__("Replace the existing record that points to %s."),
						setup.dns.current.join(", ")
					),
				]
			: []),
		"",
		__(
			"DASHIE Link detects the change automatically, usually within an hour."
		),
	].join("\n");

	const copyInstructions = async () => {
		try {
			await navigator.clipboard.writeText(instructions);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 2000);
		} catch {
			notification.error(
				__("Couldn’t copy"),
				__("Select the text and copy it instead.")
			);
		}
	};

	const run = async (action: "check" | "setup") => {
		try {
			const result =
				action === "check"
					? await checkDomain(domain.id).unwrap()
					: await setupDomain(domain.id).unwrap();
			if (result.setup?.status === "connected") {
				notification.success(
					sprintf(
						/* translators: %s is a hostname */
						__("%s is connected"),
						domain.hostname
					)
				);
			}
		} catch (error) {
			notification.error(
				action === "check"
					? __("Check failed")
					: __("cPanel setup failed"),
				getErrorMessage(error, __("Please try again."))
			);
		}
	};

	/* Step states */
	const cpanelState: StepState = !cpanelConnected
		? setup?.dns.status === "ok"
			? "done"
			: "skip"
		: setup?.cpanel.status === "ok"
			? "done"
			: setup?.cpanel.status === "error"
				? "problem"
				: "todo";
	const dnsState: StepState =
		setup?.dns.status === "ok"
			? "done"
			: setup?.dns.status === "elsewhere"
				? "problem"
				: "waiting";
	const httpsState: StepState =
		setup?.https.status === "ok"
			? "done"
			: setup?.https.status === "unreachable"
				? "problem"
				: setup?.dns.status === "ok"
					? "waiting"
					: "todo";

	return (
		<div className="domain-setup">
			<ol className="domain-steps">
				<Step
					state={cpanelState}
					title={
						cpanelConnected
							? __("Added to cPanel")
							: __("Added to your hosting")
					}
				>
					{cpanelState === "todo" ? (
						<>
							{__("This domain isn’t set up in cPanel yet.")}{" "}
							<Button
								size="sm"
								variant="secondary"
								icon={Wrench}
								loading={isSettingUp}
								onClick={() => void run("setup")}
							>
								{__("Set up in cPanel")}
							</Button>
						</>
					) : cpanelState === "problem" ? (
						setup?.cpanel.message
					) : !cpanelConnected && setup?.dns.status !== "ok" ? (
						__(
							"Connect cPanel above to have this done automatically, or add the domain in cPanel → Domains as an alias of the main site."
						)
					) : null}
				</Step>

				<Step state={dnsState} title={__("DNS points to this server")}>
					{dnsState === "done" ? null : (
						<>
							{setup?.dns.status === "elsewhere" ? (
								<p>
									{sprintf(
										/* translators: %s is a list of IP addresses */
										__("It currently points to %s"),
										setup.dns.current?.join(", ") ?? ""
									)}
									{setup.dns.knownAs ? (
										<strong> ({setup.dns.knownAs})</strong>
									) : null}
									.
								</p>
							) : (
								<p>
									{__(
										"No DNS record found yet. Changes can take up to a few hours to appear."
									)}
								</p>
							)}
							<div className="domain-record">
								<span>{isApex ? "A" : "CNAME"}</span>
								<code dir="ltr">
									{isApex ? `@ (${zone})` : name}
								</code>
								<span aria-hidden="true">→</span>
								<code dir="ltr">
									{isApex ? ip || "—" : platformHost}
								</code>
							</div>
							{nameservers.length && isApex ? (
								<p className="domain-step-hint">
									{__(
										"If this domain is in your VentraIP account, the simplest option is to change its nameservers to your hosting’s (then cPanel manages its DNS automatically):"
									)}{" "}
									<code dir="ltr">
										{nameservers.join(", ")}
									</code>
								</p>
							) : null}
							<button
								type="button"
								className="domain-copy"
								onClick={() => void copyInstructions()}
							>
								<Copy size={12} aria-hidden="true" />
								{copied
									? __("Copied")
									: __(
											"Copy instructions to send to whoever manages the DNS"
										)}
							</button>
						</>
					)}
				</Step>

				<Step
					state={httpsState}
					title={__("Security certificate (HTTPS)")}
				>
					{httpsState === "waiting"
						? __(
								"cPanel’s AutoSSL is issuing the certificate. This usually takes a few minutes, sometimes up to a few hours."
							)
						: httpsState === "problem"
							? __(
									"The domain points here but isn’t responding. Check it’s added in cPanel."
								)
							: null}
				</Step>
			</ol>

			<div className="domain-setup-foot">
				<span>
					{setup?.checkedAt
						? sprintf(
								/* translators: %s is a relative time */
								__("Checked %s"),
								formatRelativeTime(setup.checkedAt, {
									style: "long",
									numeric: "auto",
								})
							)
						: __("Not checked yet")}
				</span>
				<Button
					size="sm"
					variant="ghost"
					icon={RefreshCw}
					loading={isChecking}
					onClick={() => void run("check")}
				>
					{__("Check now")}
				</Button>
			</div>
		</div>
	);
}
