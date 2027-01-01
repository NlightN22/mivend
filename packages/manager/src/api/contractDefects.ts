import { adminApi } from './client';
import {
    ContractDefectRulesDocument,
    ContractDefectsPageDocument,
    type ContractDefectRulesQuery,
    type ContractDefectsPageQuery,
    type ContractDefectListOptions,
} from './generated/graphql';

export type ContractDefectItem = ContractDefectsPageQuery['contractDefects']['items'][number];
export type ContractDefectRuleItem = ContractDefectRulesQuery['contractDefectRules'][number];

export const CONTRACT_DEFECT_SORT_FIELDS = ['termEnd', 'number'];

export const contractDefectRuleKey = (code: string): string => `contractDefects.rule.${code}`;

export async function fetchContractDefects(
    options: ContractDefectListOptions,
): Promise<ContractDefectsPageQuery['contractDefects']> {
    return (await adminApi(ContractDefectsPageDocument, { options })).contractDefects;
}

export async function fetchContractDefectRules(): Promise<ContractDefectRuleItem[]> {
    return (await adminApi(ContractDefectRulesDocument)).contractDefectRules;
}

export async function fetchContractDefectCount(): Promise<number> {
    return (await fetchContractDefects({ take: 0, skip: 0 })).totalItems;
}
