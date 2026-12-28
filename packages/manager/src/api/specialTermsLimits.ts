import { adminApi } from './client';
import {
    SetSpecialTermsLimitDocument,
    SpecialTermsLimitsDocument,
    type SpecialTermsLimitsQuery,
} from './generated/graphql';

export type SpecialTermsLimit = SpecialTermsLimitsQuery['specialTermsLimits'][number];

export async function fetchSpecialTermsLimits(): Promise<SpecialTermsLimit[]> {
    return (await adminApi(SpecialTermsLimitsDocument)).specialTermsLimits;
}

export async function saveSpecialTermsLimit(
    code: string,
    value: number,
): Promise<SpecialTermsLimit> {
    return (await adminApi(SetSpecialTermsLimitDocument, { code, value })).setSpecialTermsLimit;
}
