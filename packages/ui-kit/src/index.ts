export { default as MvAvatar } from './components/MvAvatar/MvAvatar.vue';
export type { AvatarSize } from './components/MvAvatar/MvAvatar.vue';
export { default as MvSearchInput } from './components/MvSearchInput/MvSearchInput.vue';
export type {
    SuggestionGroup,
    SuggestionGroupType,
    SuggestionItem,
} from './components/MvSearchInput/MvSearchInput.vue';

export { default as MvTable } from './components/MvTable/MvTable.vue';
export type { TableRow, RowState } from './components/MvTable/MvTable.vue';
export { default as MvMobileCardList } from './components/MvTable/MvMobileCardList.vue';
export type { MvMobileColumn, MvMobileColumnMeta } from './components/MvTable/MvMobileCardList.vue';
export type {
    MvDataTableColumn,
    DataTableColumnFilter,
    DataTableFilterKind,
} from './components/MvTable/dataTableTypes';
export { toColumnVisibilityDefs } from './components/MvTable/dataTableTypes';
export { readSiteName, readSiteIconUrl, DEFAULT_SITE_NAME } from './utils/siteName';
export { useUrlSyncedState } from './composables/useUrlSyncedState';
export type { UrlSyncMode, UrlSyncedState } from './composables/useUrlSyncedState';
export { useUrlState } from './composables/useUrlState';
export type { UseUrlStateOptions } from './composables/useUrlState';
export { useDataTableState, normalizeDataTableState } from './composables/useDataTableState';
export type {
    DataTableState,
    DataTableSortMeta,
    DataTableColumnMeta,
    UseDataTableStateOptions,
} from './composables/useDataTableState';
export { default as MvDataTableToolbar } from './components/MvDataTableToolbar/MvDataTableToolbar.vue';

export { default as MvPageHeader } from './components/MvPageHeader/MvPageHeader.vue';
export type { Breadcrumb } from './components/MvPageHeader/MvPageHeader.vue';

export { default as MvButton } from './components/MvButton/MvButton.vue';
export type { ButtonVariant, ButtonSize } from './components/MvButton/MvButton.vue';
export { default as MvPermissionButton } from './components/MvPermissionButton/MvPermissionButton.vue';

export { default as MvStatusTag } from './components/MvStatusTag/MvStatusTag.vue';
export type { StatusTagVariant } from './components/MvStatusTag/MvStatusTag.vue';

export { default as MvCopyButton } from './components/MvCopyButton/MvCopyButton.vue';
export {
    default as MvEntityActionButton,
    type EntityAction,
} from './components/MvEntityActionButton/MvEntityActionButton.vue';
export { default as MvLanguageSwitcher } from './components/MvLanguageSwitcher/MvLanguageSwitcher.vue';
export type { LanguageOption } from './components/MvLanguageSwitcher/MvLanguageSwitcher.vue';
export { default as MvIconStat } from './components/MvIconStat/MvIconStat.vue';
export { default as MvStatusBadge } from './components/MvStatusBadge/MvStatusBadge.vue';
export { CATEGORICAL_VARIANTS } from './components/MvStatusBadge/categoricalVariants';
export type { StatusBadgeVariant } from './components/MvStatusBadge/MvStatusBadge.vue';

export { default as MvDocumentTypeChip } from './components/MvDocumentTypeChip/MvDocumentTypeChip.vue';
export { resolveDocumentTypeStyle } from './components/MvDocumentTypeChip/documentTypeStyles';
export type { DocumentTypeStyle } from './components/MvDocumentTypeChip/documentTypeStyles';

export { default as MvAmountDisplay } from './components/MvAmountDisplay/MvAmountDisplay.vue';
export type { AmountSize } from './components/MvAmountDisplay/MvAmountDisplay.vue';
export { AMOUNT_FORMATTER, type AmountFormatter } from './components/MvAmountDisplay/amount-format';

export { default as MvDateTimeCell } from './components/MvDateTimeCell/MvDateTimeCell.vue';

export { default as MvFormField } from './components/MvFormField/MvFormField.vue';
export { default as MvTextarea } from './components/MvTextarea/MvTextarea.vue';

export { default as MvInput } from './components/MvInput/MvInput.vue';

export { reloadOnStaleChunk } from './utils/staleChunkReload';
export { default as MvPhoneInput } from './components/MvPhoneInput/MvPhoneInput.vue';
export { default as MvAddressInput } from './components/MvAddressInput/MvAddressInput.vue';
export { default as MvNameInput } from './components/MvNameInput/MvNameInput.vue';
export { formatPersonName } from './utils/contactFormat';
export { default as MvEmailInput } from './components/MvEmailInput/MvEmailInput.vue';
export { default as MvWorkingHoursInput } from './components/MvWorkingHoursInput/MvWorkingHoursInput.vue';
export {
    contactRowErrors,
    datePeriodError,
    formatEmail,
    isValidAddress,
    isValidEmail,
    isValidIsoDate,
    isValidPersonName,
    isValidPhone,
    isValidWorkingHours,
    tradingPointFieldErrors,
} from './utils/fieldValidation';
export type {
    DatePeriodError,
    ContactRowValues,
    TradingPointFieldKey,
    TradingPointFieldValues,
} from './utils/fieldValidation';
export { default as MvPasswordInput } from './components/MvPasswordInput/MvPasswordInput.vue';

export { default as MvNotice } from './components/MvNotice/MvNotice.vue';
export type { NoticeVariant } from './components/MvNotice/MvNotice.vue';

export { default as MvErrorSummary } from './components/MvErrorSummary/MvErrorSummary.vue';
export type { ErrorSummaryItem } from './components/MvErrorSummary/MvErrorSummary.vue';
export { focusFormField } from './utils/focusFormField';

export { default as MvConnectionBar } from './components/MvConnectionBar/MvConnectionBar.vue';

export { default as MvNotificationPopup } from './components/MvNotificationPopup/MvNotificationPopup.vue';
export { default as MvNotificationPopups } from './components/MvNotificationPopup/MvNotificationPopups.vue';
export { notify } from './composables/notify';
export type { NotifyOptions } from './composables/notifyRules';

export { default as MvNotificationBell } from './components/MvNotificationBell/MvNotificationBell.vue';
export { default as MvNotificationPanel } from './components/MvNotificationPanel/MvNotificationPanel.vue';
export { useNotifications } from './composables/useNotifications';
export type { UseNotifications } from './composables/useNotifications';
export type {
    NotificationFetchOptions,
    NotificationItem,
    NewNotification,
    NotificationKind,
    NotificationPage,
    NotificationStatus,
    NotificationTransport,
} from './composables/notificationTypes';

export { default as MvModal } from './components/MvModal/MvModal.vue';
export { default as MvLocationPicker } from './components/MvLocationPicker/MvLocationPicker.vue';
export { searchesThroughHost } from './components/MvLocationPicker/adapters';
export type {
    GeoConfig,
    GeoProviderInfo,
    GeoPoint,
    GeoSuggestion,
    LocationPickerLabels,
} from './components/MvLocationPicker/types';

export { default as MvLogo } from './components/MvLogo/MvLogo.vue';
export type { LogoSize } from './components/MvLogo/MvLogo.vue';

export { default as MvFavoriteButton } from './components/MvFavoriteButton/MvFavoriteButton.vue';

export { default as MvProductCard } from './components/MvProductCard/MvProductCard.vue';
export type { ProductCardLabels } from './components/MvProductCard/MvProductCard.vue';
export type { NotificationPanelLabels } from './components/MvNotificationPanel/MvNotificationPanel.vue';

export { default as MvProductRow } from './components/MvProductRow/MvProductRow.vue';
export type { ProductRowLabels } from './components/MvProductRow/MvProductRow.vue';

export { default as MvCatalogFacets } from './components/MvCatalogFacets/MvCatalogFacets.vue';
export type { CatalogFacetsLabels } from './components/MvCatalogFacets/MvCatalogFacets.vue';

export { default as MvCharacteristicFilters } from './components/MvCharacteristicFilters/MvCharacteristicFilters.vue';
export type {
    CharacteristicFilterField,
    CharacteristicFilterValue,
    CharacteristicFiltersLabels,
} from './components/MvCharacteristicFilters/MvCharacteristicFilters.vue';

export { default as MvProductGallery } from './components/MvProductGallery/MvProductGallery.vue';

export { default as MvProductMainCards } from './components/MvProductMainCards/MvProductMainCards.vue';
export type { ProductMainCardsLabels } from './components/MvProductMainCards/MvProductMainCards.vue';

export { default as MvStockBadge } from './components/MvStockBadge/MvStockBadge.vue';
export { default as MvErrorState } from './components/MvErrorState/MvErrorState.vue';
export { default as MvNotImplemented } from './components/MvNotImplemented/MvNotImplemented.vue';
export { default as MvHelpHint } from './components/MvHelpHint/MvHelpHint.vue';
export { default as MvInDevelopment } from './components/MvInDevelopment/MvInDevelopment.vue';
export {
    STOCK_VARIANT_LABELS,
    type StockBadgeLabels,
    type StockVariant,
    stockVariantFromLevel,
    stockVariantFromQuantity,
} from './components/MvStockBadge/stock-variant';
export { default as MvQtyStepper } from './components/MvQtyStepper/MvQtyStepper.vue';
export type { QtyStepperLabels } from './components/MvQtyStepper/MvQtyStepper.vue';
export { default as MvBlockError } from './components/MvBlockError/MvBlockError.vue';
export { default as MvCard } from './components/MvCard/MvCard.vue';
export { default as MvBreadcrumbs } from './components/MvBreadcrumbs/MvBreadcrumbs.vue';
export { default as MvIconButton } from './components/MvIconButton/MvIconButton.vue';
export type { IconButtonVariant } from './components/MvIconButton/MvIconButton.vue';
export { default as MvCategoryNav } from './components/MvCategoryNav/MvCategoryNav.vue';
export type {
    CategoryNavPanel,
    CategoryNavItem,
} from './components/MvCategoryNav/MvCategoryNav.vue';
export { default as MvCatalogDropdown } from './components/MvCatalogDropdown/MvCatalogDropdown.vue';
export type { CollectionNode } from './components/MvCatalogDropdown/MvCatalogDropdown.vue';

export { default as MvTooltip } from './components/MvTooltip/MvTooltip.vue';
export { default as MvDiscountBadge } from './components/MvDiscountBadge/MvDiscountBadge.vue';
export type { DiscountTier } from './components/MvDiscountBadge/MvDiscountBadge.vue';
export { default as MvProgressBar } from './components/MvProgressBar/MvProgressBar.vue';
export { default as MvTierLadder } from './components/MvTierLadder/MvTierLadder.vue';
export type { TierLadder } from './components/MvTierLadder/MvTierLadder.vue';
export type { ProgressBarVariant } from './components/MvProgressBar/MvProgressBar.vue';

export { default as MvKpiCard } from './components/MvKpiCard/MvKpiCard.vue';
export { default as MvAreaChart } from './components/MvAreaChart/MvAreaChart.vue';
export type { ChartSeries } from './components/MvAreaChart/chartGeometry';
export type { TrendChartLine } from './components/MvAreaChart/chartGeometry';
export { default as MvSkeleton } from './components/MvSkeleton/MvSkeleton.vue';
export { default as MvFilterChips } from './components/MvFilterChips/MvFilterChips.vue';
export type { FilterChip } from './components/MvFilterChips/MvFilterChips.vue';
export { default as MvPanel } from './components/MvPanel/MvPanel.vue';
export { default as MvCountBadge } from './components/MvCountBadge/MvCountBadge.vue';
export { default as MvAppTopbar } from './components/MvAppTopbar/MvAppTopbar.vue';
export { default as MvAppSidebar } from './components/MvAppSidebar/MvAppSidebar.vue';
export type { AppSidebarItem } from './components/MvAppSidebar/sidebar-items';
export { default as MvAppMobileNav } from './components/MvAppMobileNav/MvAppMobileNav.vue';
export type { AppMobileNavItem } from './components/MvAppMobileNav/MvAppMobileNav.vue';
export { default as MvAccountMenu } from './components/MvAccountMenu/MvAccountMenu.vue';
export { default as MvThemeSwitch } from './components/MvThemeSwitch/MvThemeSwitch.vue';
export type { ThemeOption } from './components/MvThemeSwitch/MvThemeSwitch.vue';
export type {
    AccountMenuEntry,
    AccountMenuLink,
} from './components/MvAccountMenu/MvAccountMenu.vue';
export { default as MvAccountDropdown } from './components/MvAccountDropdown/MvAccountDropdown.vue';
export { default as MvAccountSheet } from './components/MvAccountSheet/MvAccountSheet.vue';
export { default as MvFilterSheet } from './components/MvFilterSheet/MvFilterSheet.vue';
export { default as MvBottomTabBar } from './components/MvBottomTabBar/MvBottomTabBar.vue';
export type { BottomTabItem } from './components/MvBottomTabBar/MvBottomTabBar.vue';
export { default as MvAppMobileMoreSheet } from './components/MvAppMobileMoreSheet/MvAppMobileMoreSheet.vue';
export type { AppMobileSheetItem } from './components/MvAppMobileMoreSheet/MvAppMobileMoreSheet.vue';
export { default as MvFab } from './components/MvFab/MvFab.vue';
export { default as MvRoundIconButton } from './components/MvRoundIconButton/MvRoundIconButton.vue';
export { default as MvScrollNav } from './components/MvScrollNav/MvScrollNav.vue';
export { default as MvKpiCarousel } from './components/MvKpiCarousel/MvKpiCarousel.vue';

export { default as MvSelect } from './components/MvSelect/MvSelect.vue';
export type { SelectOption } from './components/MvSelect/MvSelect.vue';

export { default as MvCheckbox } from './components/MvCheckbox/MvCheckbox.vue';
export { default as MvSwitch } from './components/MvSwitch/MvSwitch.vue';
export { default as MvColumnToggle } from './components/MvColumnToggle/MvColumnToggle.vue';
export { default as MvTableViews } from './components/MvTableViews/MvTableViews.vue';
export type { TableViewItem, TableViewSaveScope } from './components/MvTableViews/MvTableViews.vue';
export { useColumnVisibility } from './composables/useColumnVisibility';
export type { ColumnVisibilityDef } from './composables/useColumnVisibility';
export { useIsMobileViewport } from './composables/useIsMobileViewport';
export { useDebouncedCallback } from './composables/useDebouncedCallback';
export { useHorizontalScrollFade } from './composables/useHorizontalScrollFade';
export type { HorizontalScrollFade } from './composables/useHorizontalScrollFade';
export { useLatestRequest } from './composables/useLatestRequest';
export type { UseLatestRequest } from './composables/useLatestRequest';
export { default as MvScrollFadeOverlay } from './components/MvScrollFadeOverlay/MvScrollFadeOverlay.vue';

export { default as MvDatePicker } from './components/MvDatePicker/MvDatePicker.vue';
export type { DatePickerLabels } from './components/MvDatePicker/MvDatePicker.vue';
export { default as MvDateField } from './components/MvDateField/MvDateField.vue';
export { default as MvMonthField } from './components/MvMonthField/MvMonthField.vue';
export { default as MvDateRangeField } from './components/MvDateRangeField/MvDateRangeField.vue';

// Every filterable column must declare its filter type explicitly; the table looks up the
// component in COLUMN_FILTER_REGISTRY instead of building its own popover/input/select.
export * from './components/MvColumnFilter/columnFilterTypes';
export {
    COLUMN_FILTER_REGISTRY,
    resolveColumnFilterComponent,
} from './components/MvColumnFilter/columnFilterRegistry';
export { default as MvColumnFilterText } from './components/MvColumnFilter/MvColumnFilterText.vue';
export { default as MvColumnFilterSelect } from './components/MvColumnFilter/MvColumnFilterSelect.vue';
export { default as MvColumnFilterBoolean } from './components/MvColumnFilter/MvColumnFilterBoolean.vue';
export { default as MvColumnFilterStatus } from './components/MvColumnFilter/MvColumnFilterStatus.vue';
export { default as MvColumnFilterEnum } from './components/MvColumnFilter/MvColumnFilterEnum.vue';
export { default as MvColumnFilterDate } from './components/MvColumnFilter/MvColumnFilterDate.vue';
export { default as MvColumnFilterDateRange } from './components/MvColumnFilter/MvColumnFilterDateRange.vue';
export {
    DATE_RANGE_PRESETS,
    resolveDateRangePreset,
} from './components/MvColumnFilter/dateRangePresets';
export { default as MvColumnFilterAmountRange } from './components/MvColumnFilter/MvColumnFilterAmountRange.vue';
export {
    closePrimeVueFilterOverlay,
    interactionMode,
    hasValue,
    describeValue,
} from './components/MvColumnFilter/columnFilterDispatch';

export { default as MvFilterBuilder } from './components/MvFilterBuilder/MvFilterBuilder.vue';
export { default as MvFilterPicker } from './components/MvFilterBuilder/MvFilterPicker.vue';
export * from './components/MvFilterBuilder/filterLogic';
export type { FilterSuggest } from './components/MvFilterBuilder/filterBuilderTypes';
export { default as MvActiveFilterChips } from './components/MvActiveFilterChips/MvActiveFilterChips.vue';
export type { ActiveFilterChip } from './components/MvActiveFilterChips/MvActiveFilterChips.vue';
export { default as MvActiveFilters } from './components/MvActiveFilters/MvActiveFilters.vue';
export type { ActiveFilter } from './components/MvActiveFilters/MvActiveFilters.vue';

// The standard desktop table for the manager portal (see the manager-portal-rules skill) — see
// MvAdvancedDataTable.vue's own doc comment for the full feature set and component boundary.
export { default as MvAdvancedDataTable } from './components/MvAdvancedDataTable/MvAdvancedDataTable.vue';
export type {
    AdvancedDataTableColumn,
    AdvancedDataTableSearchConfig,
    AdvancedDataTableRowClickPayload,
} from './components/MvAdvancedDataTable/advancedDataTableTypes';
export { toFilterColumns } from './components/MvAdvancedDataTable/advancedDataTableTypes';

export { default as MvMultiSelect } from './components/MvMultiSelect/MvMultiSelect.vue';

export { default as MvFilterBar } from './components/MvFilterBar/MvFilterBar.vue';
export { default as MvFilterField } from './components/MvFilterBar/MvFilterField.vue';
export { default as MvTableFilters } from './components/MvFilterBar/MvTableFilters.vue';
export type { TableFilterFieldDef } from './components/MvFilterBar/MvTableFilters.vue';
export {
    matchesTableFilters,
    deriveFilterSuggestions,
} from './components/MvFilterBar/tableFilterMatch';

export { default as MvPagination } from './components/MvPagination/MvPagination.vue';

export { default as MvWarningBanner } from './components/MvWarningBanner/MvWarningBanner.vue';

export { spacing, radius, shadows } from './tokens/spacing';
export type { SpacingToken, RadiusToken, ShadowToken } from './tokens/spacing';

export { typography } from './tokens/typography';
export { layers } from './tokens/layers';
export type { LayerToken } from './tokens/layers';
export type { FontSizeToken } from './tokens/typography';

export { formatDocumentNumber } from './utils/documentNumber';
export { formatCompactCount, formatExactCount } from './utils/compactCount';
export { UI_LOCALE_KEY, useUiLocale } from './utils/uiLocale';
export { default as MvInlineEditField } from './components/MvInlineEditField/MvInlineEditField.vue';
export { UI_LABELS_KEY, useUiLabels } from './utils/uiLabels';
export { COMPACT_NAV_BREAKPOINT } from './styles/breakpoints';

export { default as MvCaptchaWidget } from './components/MvCaptchaWidget/MvCaptchaWidget.vue';
export { default as MvOtpInput } from './components/MvOtpInput/MvOtpInput.vue';
export { default as MvAuthShell } from './components/MvAuthShell/MvAuthShell.vue';
export { default as MvTwoFactorEnrol } from './components/MvTwoFactorEnrol/MvTwoFactorEnrol.vue';
export { default as MvTwoFactorSignInStep } from './components/MvTwoFactorSignInStep/MvTwoFactorSignInStep.vue';
export { default as MvTwoFactorSettings } from './components/MvTwoFactorSettings/MvTwoFactorSettings.vue';
export { default as MvTwoFactorRecoveryForm } from './components/MvTwoFactorRecoveryForm/MvTwoFactorRecoveryForm.vue';
export { useSignInCaptcha } from './composables/signIn/useSignInCaptcha';
export type { CaptchaRequirement, SignInCaptcha } from './composables/signIn/useSignInCaptcha';
export {
    captchaToken,
    isSignInRequest,
    signInHeaders,
    signInUrl,
} from './composables/signIn/signInRequest';
export { useTwoFactorSignIn } from './composables/twoFactor/useTwoFactorSignIn';
export type { SignInStep } from './composables/twoFactor/useTwoFactorSignIn';
export { useTwoFactorSettings } from './composables/twoFactor/useTwoFactorSettings';
export { useTwoFactorRecovery } from './composables/twoFactor/useTwoFactorRecovery';
export { authenticationErrorToFailure } from './composables/twoFactor/twoFactorTypes';
export type {
    TwoFactorFailure,
    TwoFactorUiError,
    TwoFactorSignInApi,
    TwoFactorSettingsApi,
    TwoFactorRecoveryApi,
    TwoFactorStatusView,
    StartResult,
    CodeResult,
    EnrolmentResult,
    ConfirmResult,
} from './composables/twoFactor/twoFactorTypes';
export type { TwoFactorLabels } from './composables/twoFactor/twoFactorLabels';
export { default as MvActionMenu } from './components/MvActionMenu/MvActionMenu.vue';
export type { ActionMenuItem } from './components/MvActionMenu/MvActionMenu.vue';
export { default as MvPopover } from './components/MvPopover/MvPopover.vue';
export { default as MvFlagChip } from './components/MvFlagChip/MvFlagChip.vue';
export type { FlagChipTone } from './components/MvFlagChip/MvFlagChip.vue';
export { default as MvFlaggedValue } from './components/MvFlaggedValue/MvFlaggedValue.vue';
export type { FlagSeverity } from './components/MvFlaggedValue/MvFlaggedValue.vue';
export { default as MvDocumentLines } from './components/MvDocumentLines/MvDocumentLines.vue';
export { default as MvDocumentCell } from './components/MvDocumentLines/MvDocumentCell.vue';
export { default as MvDocumentAddButton } from './components/MvDocumentLines/MvDocumentAddButton.vue';
export { default as MvDocumentSuffixInput } from './components/MvDocumentLines/MvDocumentSuffixInput.vue';
export { default as MvDocumentTotals } from './components/MvDocumentLines/MvDocumentTotals.vue';
export type { DocTotalRow } from './components/MvDocumentLines/MvDocumentTotals.vue';
export * from './components/MvDocumentLines/documentLinesModel';
export { useLineSelection } from './composables/useLineSelection';
export { default as MvWizard } from './components/MvWizard/MvWizard.vue';
export type { WizardStep } from './components/MvWizard/wizardModel';
export { default as MvBatchResultTable } from './components/MvBatchResultTable/MvBatchResultTable.vue';
export type {
    BatchCounters,
    BatchResultMode,
    BatchResultRow,
} from './components/MvBatchResultTable/batchResultModel';
export {
    preference as themePreference,
    setThemePreference,
    initTheme,
    THEME_PREFERENCES,
    type ThemePreference,
} from './theme/theme';
export { default as MvLineChangeCell } from './components/MvLineChangeCell/MvLineChangeCell.vue';
export { formatSigned } from './components/MvLineChangeCell/lineChange';
export type { LineChangeViewEvent } from './components/MvLineChangeCell/lineChange';
export { currencySymbol } from './utils/uiFormat';
