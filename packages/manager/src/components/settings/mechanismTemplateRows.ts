import type { MechanismTemplateRow } from '../../api/mechanismTemplate';

export interface TemplateCatalogRow {
    [key: string]: unknown;
    id: string;
    name: string;
    number: string;
    documentKinds: string;
    mechanics: string;
    statusCode: string;
    status: string;
    version: number;
    controlLevel: string;
    roles: string;
}

export interface TemplateRowLabels {
    templateName: (tpl: { key: string; name?: string | null }) => string;
    code: (group: string, code: string) => string;
    list: (group: string, codes: readonly string[]) => string;
    roleName: (code: string) => string;
    number: (value: string) => string;
}

export function mechanismTemplateRows(
    templates: readonly MechanismTemplateRow[],
    labels: TemplateRowLabels,
): TemplateCatalogRow[] {
    return templates
        .map(tpl => ({
            id: tpl.uuid,
            name: labels.templateName(tpl),
            number: tpl.number ? labels.number(tpl.number) : '—',
            documentKinds: labels.list('documentKind', tpl.documentKinds),
            mechanics: labels.list('mechanic', tpl.mechanics),
            statusCode: tpl.status,
            status: labels.code('status', tpl.status),
            version: tpl.version,
            controlLevel: labels.code('controlLevel', tpl.controlLevel),
            roles: tpl.allowedRoles.map(labels.roleName).join(', ') || '—',
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
}

// The search box matches the name or the number as typed or as shown.
export function filterTemplateRows(
    rows: readonly TemplateCatalogRow[],
    search: string,
    status: string,
): TemplateCatalogRow[] {
    const needle = search.trim().toLocaleLowerCase();
    const digits = needle.replace(/-/g, '');
    return rows.filter(
        row =>
            (status === 'all' || row.statusCode === status) &&
            (row.name.toLocaleLowerCase().includes(needle) ||
                (/^\d+$/.test(digits) && row.number.replace(/-/g, '').includes(digits))),
    );
}
