import type { RebateGrowthInput } from '../api/generated/graphql';

export const GROWTH_METRIC = 'growth';
export const BASE_PERIODS = ['year-before', 'previous'] as const;

export interface GrowthForm {
    basePeriod: string;
    // Whole currency units; empty means the agreement stores no minimum base.
    minimumBase: string;
}

export const emptyGrowth = (): GrowthForm => ({ basePeriod: 'year-before', minimumBase: '' });

export function growthFormFrom(
    document: { basePeriod: string; minimumBase?: number | null } | null | undefined,
): GrowthForm {
    if (!document) return emptyGrowth();
    return {
        basePeriod: document.basePeriod,
        minimumBase: document.minimumBase ? String(document.minimumBase / 100) : '',
    };
}

const toMinorUnits = (text: string): number | null => {
    const clean = text.replace(/\s/g, '').replace(',', '.');
    return /^\d+(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : null;
};

export function growthToInput(form: GrowthForm): RebateGrowthInput | null {
    const text = form.minimumBase.trim();
    const minimum = text === '' ? null : toMinorUnits(text);
    return text !== '' && minimum === null
        ? null
        : { basePeriod: form.basePeriod, minimumBase: minimum };
}

// Growth steps are whole percents, never money.
export const growthStepInput = (text: string): number | null =>
    /^\d+$/.test(text.trim()) ? Number(text.trim()) : null;

export function growthInputIssues(form: GrowthForm): Array<{ field: string; code: string }> {
    const issues: Array<{ field: string; code: string }> = [];
    if (!form.basePeriod) issues.push({ field: 'growthBasePeriod', code: 'REQUIRED' });
    if (form.minimumBase.trim() !== '' && toMinorUnits(form.minimumBase) === null) {
        issues.push({ field: 'growthMinimumBase', code: 'AMOUNT_UNREADABLE' });
    }
    return issues;
}
