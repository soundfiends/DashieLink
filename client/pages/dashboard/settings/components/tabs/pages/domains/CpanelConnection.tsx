/**
 * DashieLink: connect the hosting account's cPanel so new short domains are
 * set up automatically (alias, DNS zone, certificate).
 */
import { useState, type FormEvent } from "react";
import { CheckCircle2, ExternalLink, PlugZap, Server } from "lucide-react";

import { Button, ConfirmDialog, Input, useNotification } from "@/components";
import { SectionTitle } from "@/pages/dashboard/settings/components/SectionTitle";
import { __, sprintf } from "@/i18n";
import { getErrorMessage } from "@/shared/errors";
import {
	useDisconnectCpanelMutation,
	useSaveCpanelMutation,
	useTestCpanelMutation,
	type CpanelConnection as Connection,
} from "@/state/slices/api";

export default function CpanelConnection({
	connection,
}: {
	connection: Connection | null | undefined;
}) {
	const notification = useNotification();
	const [saveCpanel, { isLoading: isSaving }] = useSaveCpanelMutation();
	const [testCpanel, { isLoading: isTesting }] = useTestCpanelMutation();
	const [disconnectCpanel, { isLoading: isDisconnecting }] =
		useDisconnectCpanelMutation();

	const configured = Boolean(connection?.configured);
	const [editing, setEditing] = useState(false);
	const [confirmDisconnect, setConfirmDisconnect] = useState(false);
	const [url, setUrl] = useState("");
	const [username, setUsername] = useState("");
	const [token, setToken] = useState("");

	const startEditing = () => {
		setUrl(
			connection?.url.replace(/^https:\/\//, "").replace(/:2083$/, "") ??
				""
		);
		setUsername(connection?.username ?? "");
		setToken("");
		setEditing(true);
	};

	const handleSave = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		try {
			const saved = await saveCpanel({
				url,
				username,
				...(token ? { token } : {}),
			}).unwrap();
			setEditing(false);
			setToken("");
			notification.success(
				__("cPanel connected"),
				saved.test
					? sprintf(
							/* translators: 1: main domain, 2: number of domains */
							__(
								"Found %1$s and %2$d domains on the account. New short domains will now be set up automatically."
							),
							saved.test.mainDomain,
							saved.test.domainCount
						)
					: undefined
			);
		} catch (error) {
			notification.error(
				__("Couldn’t connect to cPanel"),
				getErrorMessage(error, __("Please check the details."))
			);
		}
	};

	const handleTest = async () => {
		try {
			const result = await testCpanel().unwrap();
			notification.success(
				__("cPanel connection works"),
				sprintf(
					/* translators: 1: main domain, 2: number of domains */
					__("Connected to %1$s (%2$d domains on the account)."),
					result.mainDomain,
					result.domainCount
				)
			);
		} catch (error) {
			notification.error(
				__("cPanel connection failed"),
				getErrorMessage(error, __("Please check the details."))
			);
		}
	};

	const showForm = !configured || editing;

	return (
		<section className="settings-section cpanel-connection">
			<div className="settings-section-copy">
				<SectionTitle>{__("cPanel connection")}</SectionTitle>
				<p className="settings-group-description">
					{__(
						"Connect your hosting’s cPanel and DASHIE Link sets new short domains up for you: it adds them to cPanel, creates their DNS records (when the domain uses your hosting’s nameservers) and gets their security certificates."
					)}
				</p>
			</div>

			{configured && !editing ? (
				<div className="cpanel-connected">
					<div className="cpanel-connected-info">
						<span className="cpanel-connected-icon">
							<CheckCircle2 size={18} />
						</span>
						<div>
							<p className="cpanel-connected-title">
								{__("Connected")}
							</p>
							<p className="cpanel-connected-meta">
								<Server size={12} aria-hidden="true" />
								<bdi dir="ltr">
									{connection?.username}@
									{connection?.url.replace(
										/^https?:\/\//,
										""
									)}
								</bdi>
								<span aria-hidden="true">·</span>
								{sprintf(
									/* translators: %s: last 4 characters of a token */
									__("Token %s"),
									connection?.tokenHint ?? ""
								)}
							</p>
						</div>
					</div>
					<div className="settings-domains-actions">
						<Button
							variant="ghost"
							size="sm"
							loading={isTesting}
							onClick={() => void handleTest()}
						>
							{__("Test")}
						</Button>
						<Button
							variant="ghost"
							size="sm"
							onClick={startEditing}
						>
							{__("Change")}
						</Button>
						<Button
							variant="ghost"
							size="sm"
							onClick={() => setConfirmDisconnect(true)}
						>
							{__("Disconnect")}
						</Button>
					</div>
				</div>
			) : null}

			{showForm ? (
				<form className="cpanel-form" onSubmit={handleSave}>
					{!configured ? (
						<ol className="cpanel-steps">
							<li>
								{__(
									"Log in to cPanel and open Security → Manage API Tokens."
								)}
							</li>
							<li>
								{__(
									"Click Create, name it “DASHIE Link”, leave it with no expiry, and copy the token."
								)}
							</li>
							<li>
								{__(
									"Enter your cPanel address (the server name shown in cPanel, or the address you log in to) and username below."
								)}
							</li>
						</ol>
					) : null}
					<div className="cpanel-fields">
						<Input
							label={__("cPanel address")}
							placeholder="s06ee.syd5.hostingplatform.net.au"
							value={url}
							required
							onChange={(event) => setUrl(event.target.value)}
						/>
						<Input
							label={__("cPanel username")}
							value={username}
							required
							autoComplete="off"
							onChange={(event) =>
								setUsername(event.target.value)
							}
						/>
						<Input
							label={__("API token")}
							type="password"
							value={token}
							required={!configured}
							autoComplete="off"
							placeholder={
								configured
									? __(
											"Leave blank to keep the current token"
										)
									: ""
							}
							onChange={(event) => setToken(event.target.value)}
						/>
					</div>
					<div className="settings-domains-actions">
						<a
							className="cpanel-help-link"
							href="https://docs.cpanel.net/cpanel/security/manage-api-tokens-in-cpanel/"
							target="_blank"
							rel="noopener noreferrer"
						>
							{__("cPanel’s guide to API tokens")}
							<ExternalLink size={12} aria-hidden="true" />
						</a>
						<span className="flex-1" />
						{editing ? (
							<Button
								type="button"
								variant="ghost"
								onClick={() => setEditing(false)}
							>
								{__("Cancel")}
							</Button>
						) : null}
						<Button type="submit" icon={PlugZap} loading={isSaving}>
							{configured ? __("Save") : __("Connect cPanel")}
						</Button>
					</div>
				</form>
			) : null}

			<ConfirmDialog
				open={confirmDisconnect}
				onClose={() => setConfirmDisconnect(false)}
				title={__("Disconnect cPanel?")}
				description={__(
					"Your domains keep working. New domains will need to be added in cPanel by hand until you reconnect."
				)}
				confirmText={__("Disconnect")}
				confirmVariant="danger"
				loading={isDisconnecting}
				onConfirm={async () => {
					try {
						await disconnectCpanel().unwrap();
						notification.success(__("cPanel disconnected"));
					} catch (error) {
						notification.error(
							__("Couldn’t disconnect"),
							getErrorMessage(error, __("Please try again."))
						);
					} finally {
						setConfirmDisconnect(false);
					}
				}}
			/>
		</section>
	);
}
