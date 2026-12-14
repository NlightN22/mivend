import type { SelectOption } from '@mivend/ui-kit';

type Translate = (key: string) => string;

export const scopeOptions = (t: Translate): SelectOption[] =>
    ['contract', 'brand', 'category'].map(value => ({
        value,
        label: t(`partnerCommitmentTree.scope.${value}`),
    }));
