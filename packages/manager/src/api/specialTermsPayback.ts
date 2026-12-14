import { adminApi } from './client';
import {
    SpecialTermsPaybackDocument,
    type SpecialTermsEconomicsInput,
    type SpecialTermsPaybackQuery,
} from './generated/graphql';

export type PaybackAnswer = SpecialTermsPaybackQuery['specialTermsPayback'];

export async function fetchSpecialTermsPayback(
    input: SpecialTermsEconomicsInput,
): Promise<PaybackAnswer> {
    return (await adminApi(SpecialTermsPaybackDocument, { input })).specialTermsPayback;
}
