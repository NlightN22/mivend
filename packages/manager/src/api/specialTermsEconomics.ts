import { adminApi } from './client';
import {
    SpecialTermsEconomicsDocument,
    type SpecialTermsEconomicsInput,
    type SpecialTermsEconomicsQuery,
} from './generated/graphql';

export type EconomicsAnswer = SpecialTermsEconomicsQuery['specialTermsEconomics'];

export async function fetchSpecialTermsEconomics(
    input: SpecialTermsEconomicsInput,
): Promise<EconomicsAnswer> {
    return (await adminApi(SpecialTermsEconomicsDocument, { input })).specialTermsEconomics;
}
