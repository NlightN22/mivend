// Dark values of the PrimeVue tokens the tables, paginator, filters and checkboxes use: roles only.
const panel = {
    background: 'var(--el-bg-color-overlay)',
    borderColor: 'var(--app-nav-border-strong)',
    color: 'var(--app-nav-text-body)',
};

export const primeDarkScheme = {
    content: {
        background: 'var(--app-surface)',
        hoverBackground: 'var(--app-row-hover)',
        borderColor: 'var(--app-nav-border)',
        color: 'var(--app-nav-text-body)',
        hoverColor: 'var(--app-nav-text-strong)',
    },
    text: {
        color: 'var(--app-nav-text-body)',
        hoverColor: 'var(--app-nav-text-strong)',
        mutedColor: 'var(--app-nav-label)',
        hoverMutedColor: 'var(--app-nav-text)',
    },
    formField: {
        background: 'var(--app-fill-soft)',
        disabledBackground: 'var(--app-nav-border)',
        borderColor: 'var(--app-nav-border-strong)',
        hoverBorderColor: 'var(--app-nav-text-faint)',
        color: 'var(--app-nav-text-body)',
        placeholderColor: 'var(--app-text-placeholder)',
        iconColor: 'var(--app-nav-label)',
    },
    overlay: { select: panel, popover: panel, modal: panel },
    list: {
        option: { focusBackground: 'var(--app-row-hover)', color: 'var(--app-nav-text-body)' },
    },
};

export const primeDarkTable = {
    root: { borderColor: 'var(--app-row-border)' },
    row: { stripedBackground: 'var(--app-row-head)' },
    bodyCell: { selectedBorderColor: 'var(--app-nav-border-strong)' },
};
