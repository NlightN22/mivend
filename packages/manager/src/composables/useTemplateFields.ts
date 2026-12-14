import { useI18n } from 'vue-i18n';
import { fieldView, type FieldView, type TemplateRule } from '../utils/templateTerms';

// What the chosen template says about each field, with the range hint in words.
export function useTemplateFields(rules: () => TemplateRule[] | undefined) {
    const { t } = useI18n();
    const view = (field: string): FieldView => fieldView(rules() ?? [], field);
    function hint(field: string): string {
        const { min, max } = view(field);
        if (min && max) return t('rebateTerms.range.both', { min, max });
        if (min) return t('rebateTerms.range.min', { min });
        return max ? t('rebateTerms.range.max', { max }) : '';
    }
    return { view, hint };
}
