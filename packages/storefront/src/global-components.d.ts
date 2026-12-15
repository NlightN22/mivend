// Components registered on the app in main.ts; keep in step with it.
export {};

declare module 'vue' {
    interface GlobalComponents {
        MvButton: (typeof import('@mivend/ui-kit'))['MvButton'];
        MvStatusTag: (typeof import('@mivend/ui-kit'))['MvStatusTag'];
        MvAmountDisplay: (typeof import('@mivend/ui-kit'))['MvAmountDisplay'];
        MvSearchInput: (typeof import('@mivend/ui-kit'))['MvSearchInput'];
        MvTable: (typeof import('@mivend/ui-kit'))['MvTable'];
        MvPageHeader: (typeof import('@mivend/ui-kit'))['MvPageHeader'];
        MvFormField: (typeof import('@mivend/ui-kit'))['MvFormField'];
        MvInput: (typeof import('@mivend/ui-kit'))['MvInput'];
        MvPasswordInput: (typeof import('@mivend/ui-kit'))['MvPasswordInput'];
        MvNotice: (typeof import('@mivend/ui-kit'))['MvNotice'];
        MvLogo: (typeof import('@mivend/ui-kit'))['MvLogo'];
        MvProductCard: (typeof import('@mivend/ui-kit'))['MvProductCard'];
        MvProductRow: (typeof import('@mivend/ui-kit'))['MvProductRow'];
        MvStockBadge: (typeof import('@mivend/ui-kit'))['MvStockBadge'];
        MvQtyStepper: (typeof import('@mivend/ui-kit'))['MvQtyStepper'];
        MvCard: (typeof import('@mivend/ui-kit'))['MvCard'];
        MvBreadcrumbs: (typeof import('@mivend/ui-kit'))['MvBreadcrumbs'];
        MvCatalogDropdown: (typeof import('@mivend/ui-kit'))['MvCatalogDropdown'];
    }
}
