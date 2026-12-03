import type { ChangeEvent, SubmitEvent } from "react";
import { useMemo, useState } from "react";
import {
	Dialog,
	DialogBackdrop,
	DialogPanel,
	DialogTitle,
} from "@headlessui/react";
import { KeyRound, Mail, UserRound, UserRoundPlus, X } from "lucide-react";

import { Button, Input, SelectField, type SelectOption } from "@/components";
import { __ } from "@/i18n";
import { isDocumentRtl } from "@/i18n/direction";
import { getErrorMessage } from "@/shared/errors";
import {
	useGetRolesQuery,
	useSetUserDomainsMutation,
} from "@/state/slices/api";
import { UserDomainsField } from "../UserDomainsField";

import { getInitialFormState, getRoleMeta } from "../../lib";
import type {
	UserDialogFormState,
	UserDialogPayload,
	UserDialogProps,
	UserRole,
} from "../../types";

export function UserDialog({
	open,
	mode,
	currentUser,
	initialUser,
	onClose,
	onSubmit,
	isSubmitting,
}: UserDialogProps) {
	const isRtl = isDocumentRtl();
	const roleMeta = getRoleMeta();
	const { data: roles = [] } = useGetRolesQuery(undefined, { skip: !open });

	const roleOptions = useMemo<SelectOption<UserRole>[]>(() => {
		if (roles.length > 0) {
			return roles.map((r) => ({
				value: r.id,
				label: r.name,
			}));
		}
		return [
			{ value: "admin", label: __("Admin") },
			{ value: "editor", label: __("Editor") },
		];
	}, [roles]);

	const [form, setForm] = useState<UserDialogFormState>(() =>
		getInitialFormState(mode, initialUser)
	);
	const [formError, setFormError] = useState("");
	const [domainIds, setDomainIds] = useState<string[] | null>(null);
	const [setUserDomains, { isLoading: isSavingDomains }] =
		useSetUserDomainsMutation();

	const [prevSyncKey, setPrevSyncKey] = useState(() =>
		open ? `${mode}-${initialUser?.id ?? "new"}` : ""
	);

	const currentSyncKey = open ? `${mode}-${initialUser?.id ?? "new"}` : "";

	if (currentSyncKey !== prevSyncKey) {
		setPrevSyncKey(currentSyncKey);
		if (open) {
			setForm(getInitialFormState(mode, initialUser));
			setFormError("");
			setDomainIds(null);
		}
	}

	const handleChange =
		(key: keyof UserDialogFormState) =>
		(event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
			const value =
				"username" === key
					? event.target.value.toLowerCase()
					: event.target.value;
			setForm((previous) => ({
				...previous,
				[key]: value,
			}));
		};

	const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();
		setFormError("");

		const payload: UserDialogPayload = {
			firstName: form.firstName.trim(),
			lastName: form.lastName.trim(),
			displayName: form.displayName.trim(),
			username: form.username.trim().toLowerCase(),
			email: form.email.trim(),
			role: form.role as UserRole,
		};

		const isInvite = "create" === mode && "invite" === form.accessMode;

		if (isInvite) {
			payload.sendInvite = true;
		} else if ("create" === mode || "" !== form.password.trim()) {
			if (form.password.length < 8) {
				setFormError(__("Use at least 8 characters."));
				return;
			}

			if (form.password !== form.confirmPassword) {
				setFormError(__("Passwords do not match."));
				return;
			}

			payload.password = form.password;
		}

		try {
			await onSubmit(payload);
			if (
				"edit" === mode &&
				initialUser?.id &&
				null !== domainIds &&
				"admin" !== form.role
			) {
				await setUserDomains({
					userId: String(initialUser.id),
					domainIds,
				}).unwrap();
			}
			onClose();
		} catch (error) {
			setFormError(
				getErrorMessage(error, __("Unable to save the user."))
			);
		}
	};

	const isInviteMode = "create" === mode && "invite" === form.accessMode;
	const setAccessMode = (accessMode: UserDialogFormState["accessMode"]) =>
		setForm((previous) => ({ ...previous, accessMode }));

	/* DashieLink: only administrators choose roles. */
	const canChooseRole = "admin" === currentUser?.role;

	const isEditingSelf =
		"edit" === mode && initialUser?.id === currentUser?.id;

	return (
		<Dialog open={open} onClose={onClose} className="users-page-dialog">
			<DialogBackdrop transition className="dialog-backdrop" />
			<div className="users-page-dialog-wrapper">
				<DialogPanel
					transition
					className="users-page-dialog-panel dialog-transition"
				>
					<div className="users-page-dialog-header">
						<div className="users-page-dialog-heading">
							<span
								className="users-page-dialog-icon"
								aria-hidden="true"
							>
								{mode === "create" ? (
									<UserRoundPlus size={20} />
								) : (
									<UserRound size={20} />
								)}
							</span>
							<div>
								<DialogTitle className="users-page-dialog-title">
									{"create" === mode
										? __("Add User")
										: __("Edit User")}
								</DialogTitle>
								<p className="users-page-dialog-summary">
									{"create" === mode
										? __(
												"Invite someone by email or create their account directly."
											)
										: __(
												"Update the account details and role for this user."
											)}
								</p>
							</div>
						</div>
						<button
							type="button"
							onClick={onClose}
							className="users-page-dialog-close"
							aria-label={__("Close dialog")}
						>
							<X size={17} />
						</button>
					</div>

					<form
						onSubmit={handleSubmit}
						className="users-page-dialog-form"
					>
						{formError && (
							<div className="users-page-dialog-error">
								{formError}
							</div>
						)}

						<div className="users-page-dialog-grid">
							<Input
								label={__("First Name")}
								value={form.firstName}
								onChange={handleChange("firstName")}
								required
							/>
							<Input
								label={__("Last Name")}
								value={form.lastName}
								onChange={handleChange("lastName")}
								required
							/>
						</div>

						<div className="users-page-dialog-row">
							<Input
								label={__("Display Name")}
								value={form.displayName}
								onChange={handleChange("displayName")}
								placeholder={`${form.firstName} ${form.lastName}`.trim()}
							/>
						</div>

						<div className="users-page-dialog-grid">
							<Input
								label={__("Username")}
								valueDirection="ltr"
								autoCapitalize="off"
								spellCheck={false}
								value={form.username}
								onChange={handleChange("username")}
								required
							/>
							<Input
								label={__("Email")}
								type="email"
								value={form.email}
								onChange={handleChange("email")}
								required
							/>
						</div>
						{"create" === mode && (
							<div
								className="users-page-access-choice"
								role="radiogroup"
								aria-label={__("How should this user sign in?")}
							>
								<button
									type="button"
									role="radio"
									aria-checked={isInviteMode}
									onClick={() => setAccessMode("invite")}
									className={`users-page-access-option${
										isInviteMode ? " is-active" : ""
									}`}
								>
									<Mail size={16} aria-hidden="true" />
									<span>
										<strong>{__("Email an invite")}</strong>
										<small>
											{__(
												"Recommended. They choose their own password."
											)}
										</small>
									</span>
								</button>
								<button
									type="button"
									role="radio"
									aria-checked={!isInviteMode}
									onClick={() => setAccessMode("password")}
									className={`users-page-access-option${
										!isInviteMode ? " is-active" : ""
									}`}
								>
									<KeyRound size={16} aria-hidden="true" />
									<span>
										<strong>
											{__("Set a password now")}
										</strong>
										<small>
											{__(
												"You share the password with them yourself."
											)}
										</small>
									</span>
								</button>
							</div>
						)}

						{isInviteMode ? (
							<p className="users-page-invite-note">
								{__(
									"We'll email an invitation link to the address above. The link expires in 7 days, and you can resend it from the users list."
								)}
							</p>
						) : (
							<div className="users-page-dialog-grid">
								<Input
									label={
										"create" === mode
											? __("Password")
											: __("New Password")
									}
									type="password"
									value={form.password}
									onChange={handleChange("password")}
									required={"create" === mode}
									autoComplete="new-password"
									helperText={
										"create" === mode
											? __("Use at least 8 characters.")
											: __(
													"Leave blank to keep the current password."
												)
									}
								/>
								<Input
									label={
										"create" === mode
											? __("Confirm Password")
											: __("Confirm New Password")
									}
									type="password"
									value={form.confirmPassword}
									onChange={handleChange("confirmPassword")}
									required={
										"create" === mode ||
										"" !== form.password.trim()
									}
									autoComplete="new-password"
									helperText={
										"create" === mode
											? __(
													"Re-enter the password to confirm it."
												)
											: __(
													"Re-enter the new password to confirm it."
												)
									}
								/>
							</div>
						)}

						<div className="users-page-dialog-row">
							<SelectField
								label={__("Role")}
								value={form.role}
								onChange={(value) =>
									setForm((previous) => ({
										...previous,
										role: value,
									}))
								}
								options={roleOptions}
								disabled={isEditingSelf || !canChooseRole}
								ariaLabel={__("User role")}
								helperText={
									(roles.find((role) => role.id === form.role)
										?.description ||
										roleMeta[form.role]?.description ||
										__(
											"User role with custom configured permissions."
										)) +
									(isEditingSelf
										? ` ${__("Your own role is locked here.")}`
										: !canChooseRole
											? ` ${__("Only administrators can change roles.")}`
											: "")
								}
							/>
						</div>

						{"edit" === mode &&
							initialUser?.id &&
							"admin" === currentUser?.role &&
							"admin" !== form.role && (
								<div className="users-page-dialog-row">
									<UserDomainsField
										userId={String(initialUser.id)}
										value={domainIds}
										onChange={setDomainIds}
									/>
								</div>
							)}

						<div
							className={`users-page-dialog-actions ${
								isRtl
									? "users-page-dialog-actions-start"
									: "users-page-dialog-actions-end"
							}`}
						>
							<Button
								type="button"
								variant="secondary"
								onClick={onClose}
							>
								{__("Cancel")}
							</Button>
							<Button
								type="submit"
								loading={isSubmitting || isSavingDomains}
							>
								{"create" === mode
									? isInviteMode
										? __("Send Invite")
										: __("Create User")
									: __("Save Changes")}
							</Button>
						</div>
					</form>
				</DialogPanel>
			</div>
		</Dialog>
	);
}
