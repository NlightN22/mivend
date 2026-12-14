import { useI18n } from 'vue-i18n';
import { codeLabeler } from '../components/settings/commercialCatalogRows';
import { useRoleLabels } from './useRoleLabels';

type Named = { key: string; name?: string | null; purpose?: string | null };

// Server codes and built-in template names are translated here; names people typed are shown as they are.
export function useMechanismTemplateLabels() {
    const { t, te } = useI18n();
    const roles = useRoleLabels();
    const code = codeLabeler(t, te, 'mechanismTemplate.codes');
    const builtIn = (group: string, key: string): string | null =>
        te(`mechanismTemplate.${group}.${key}`) ? t(`mechanismTemplate.${group}.${key}`) : null;
    return {
        code,
        list: (group: string, codes: readonly string[]): string =>
            codes.map(c => code(group, c)).join(', ') || '—',
        roleName: (value: string): string => roles.roleName(value),
        templateName: (tpl: Named): string => tpl.name ?? builtIn('names', tpl.key) ?? tpl.key,
        templatePurpose: (tpl: Named): string => tpl.purpose ?? builtIn('purposes', tpl.key) ?? '',
    };
}
