import { te, tr } from './lazyLabels';

// Default roles are translated by code; a custom role shows its own name.
export function roleBadgeLabel(code: string): string {
    const key = `roleLabels.${code}.name`;
    if (te(key)) return tr(key);
    return code
        .split('-')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}
