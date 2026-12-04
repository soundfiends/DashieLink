/**
 * Dashboard RTK Query API exports.
 *
 * Domain slices stay in separate files, while app code imports generated hooks
 * and shared DTO types from this single API barrel.
 */

export { analyticsApi } from "./analytics";
export {
	useBulkDeleteActivityLogsMutation,
	useClearActivityLogsMutation,
	useDeleteActivityLogMutation,
	useGetActivityQuery,
	useGetActivityHistoryQuery,
	useGetAnalyticsQuery,
	useGetRecentClicksQuery,
	useGetLinkLocationQuery,
	useGetLinkStatsQuery,
	useRestoreActivityLinkMutation,
} from "./analytics";
export { default as baseApi } from "./base";
export { rolesApi } from "./roles";
export {
	useGetRolesQuery,
	useCreateRoleMutation,
	useUpdateRoleCapabilitiesMutation,
	useResetRoleCapabilitiesMutation,
	useDeleteRoleMutation,
} from "./roles";
export { systemApi } from "./system";
export {
	useApplyUpdateMutation,
	useCheckForUpdatesMutation,
	useDownloadGeoipDatabaseMutation,
	useGetAdminNoticesQuery,
	useGetGeneralSettingsQuery,
	useGetGeoipStatusQuery,
	useGetCaptchaStatusQuery,
	useGetCacheStatusQuery,
	useGetMailStatusQuery,
	useGetSystemStatusQuery,
	useGetUpdateStatusQuery,
	useReinstallUpdateMutation,
	useSaveGeneralSettingsMutation,
	useSaveCacheConfigurationMutation,
	useClearCacheMutation,
	useSaveGeoipConfigurationMutation,
	useSaveCaptchaConfigurationMutation,
	useSaveMailConfigurationMutation,
	useSendTestEmailMutation,
	useUpgradeDatabaseSchemaMutation,
	useGetCronStatusQuery,
	useRunDueJobsMutation,
	useRunCronJobMutation,
	useClearCronHistoryMutation,
	useUpdateCronJobScheduleMutation,
	useResetCronJobScheduleMutation,
	useUpdateCronSettingsMutation,
	useGetMcpSettingsQuery,
	useUpdateMcpSettingsMutation,
	useGetMcpConnectionsQuery,
	useRevokeMcpConnectionMutation,
	useRevokeAllMcpConnectionsMutation,
	useGetMcpToolsQuery,
} from "./system";
export * from "./types";
export { urlsApi } from "./urls";
export {
	useBulkCreateUrlMutation,
	useBulkDeleteUrlMutation,
	useBulkRestoreUrlsMutation,
	useCheckLinkHealthMutation,
	useDeleteAllUrlsMutation,
	useCreateUrlMutation,
	useDeleteUrlMutation,
	useEmptyTrashMutation,
	useGetUrlQuery,
	useGetUrlsQuery,
	useLazyGetUrlsExportQuery,
	useRestoreUrlMutation,
	useUpdateUrlMutation,
} from "./urls";
export { userApi } from "./user";
export {
	selectSessionUser,
	useAuthCheckQuery,
	useCheckPasswordResetTokenQuery,
	useCreateUserMutation,
	useDeleteApiKeyMutation,
	useDeleteUserMutation,
	useResendUserInviteMutation,
	useDisableTwoFactorMutation,
	useDownloadBackupCodesMutation,
	useForgotPasswordMutation,
	useGenerateApiKeyMutation,
	useGetAllUsersQuery,
	useGetSecuritySettingsQuery,
	useGetUserProfileQuery,
	useLoginMutation,
	useLogoutMutation,
	useRegenerateBackupCodesMutation,
	useResetPasswordMutation,
	useRevokeOtherSessionsMutation,
	useRevokeSessionMutation,
	useResendVerificationEmailMutation,
	useRegisterMutation,
	useStartTwoFactorSetupMutation,
	useUpdateUserMutation,
	useUpdateUserProfileMutation,
	useVerifyEmailMutation,
	useVerifyTwoFactorLoginMutation,
	useVerifyTwoFactorMutation,
} from "./user";
export { webhookApi } from "./webhook";
export {
	useCreateWebhookMutation,
	useDeleteWebhookMutation,
	useGetWebhookDeliveriesQuery,
	useGetWebhookEventsQuery,
	useGetWebhooksQuery,
	useRetryWebhookDeliveryMutation,
	useDeleteWebhookDeliveryMutation,
	useClearWebhookDeliveriesMutation,
	useRotateWebhookSecretMutation,
	useTestWebhookMutation,
	useUpdateWebhookMutation,
} from "./webhook";

// DashieLink: short domains.
export { domainsApi } from "./domains";
export {
	useGetDomainsQuery,
	useCreateDomainMutation,
	useUpdateDomainMutation,
	useDeleteDomainMutation,
	useGetUserDomainsQuery,
	useSetUserDomainsMutation,
	useSaveCpanelMutation,
	useTestCpanelMutation,
	useDisconnectCpanelMutation,
	useCheckDomainMutation,
	useSetupDomainMutation,
} from "./domains";
export type {
	ShortDomain,
	DomainsList,
	UserDomains,
	SaveDomainPayload,
	DomainSetup,
	DomainSetupStatus,
	CpanelConnection,
} from "./domains";

// DashieLink: link health centre.
export {
	healthCenterApi,
	useGetHealthOverviewQuery,
	useGetHealthSummaryQuery,
	useUpdateHealthScheduleMutation,
	useUpdateHealthAlertsMutation,
	useStartHealthRunMutation,
	useContinueHealthRunMutation,
	useCancelHealthRunMutation,
} from "./healthCenter";
export type {
	HealthAttentionLink,
	HealthOverview,
	HealthRun,
	HealthRunScope,
} from "./healthCenter";

// DashieLink: insights.
export { insightsApi, useGetInsightsQuery } from "./insights";
export type {
	InsightsData,
	InsightsFilterKey,
	InsightsFilters,
	InsightsItem,
	InsightsRange,
} from "./insights";

// DashieLink: team directory.
export { teamApi, useGetTeamQuery } from "./team";

// DashieLink: link tags.
export { linkTagsApi } from "./linkTags";
export {
	useGetLinkTagsQuery,
	useCreateLinkTagMutation,
	useUpdateLinkTagMutation,
	useDeleteLinkTagMutation,
	useUpdateLinkTagSettingsMutation,
	useCreateBrandMutation,
	useUpdateBrandMutation,
	useDeleteBrandMutation,
} from "./linkTags";
export type {
	ManagedTag,
	TagsList,
	SaveTagPayload,
	SaveBrandPayload,
} from "./linkTags";

// DashieLink: link builder.
export { linkBuilderApi, useFetchLinkMetadataMutation } from "./linkBuilder";
export type { LinkMetadata } from "./linkBuilder";
