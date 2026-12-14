import { evaluateLimitChange } from './contract-limit-caps';
import type { ContractLimitRequest, ContractLimitState, PartnerCaps } from './contract-limit-caps';

export interface MainContractStep {
    contractId: number;
    requiredDebtDays: number;
}

export interface UpperLevelNeed {
    main: MainContractStep | null;
    daysBlock: 'NO_MAIN_CONTRACT' | 'MAIN_LOWERED' | null;
    partner: { amountMinor: number | null; termDays: number | null } | null;
}

// What must change above the requested lines; the partner figures are judged with the main contract already raised.
export function upperLevelNeed(
    contracts: ContractLimitState[],
    requests: ContractLimitRequest[],
    partner: PartnerCaps | null,
): UpperLevelNeed {
    const overDays = evaluateLimitChange(contracts, requests, null).violations;
    const required = Math.max(0, ...overDays.map(v => v.requested ?? 0));
    const main = contracts.find(c => c.isMain && c.isActive && c.erpId !== null) ?? null;
    let step: MainContractStep | null = null;
    let daysBlock: UpperLevelNeed['daysBlock'] = null;
    let raised = requests;
    if (overDays.length > 0) {
        if (!main) daysBlock = 'NO_MAIN_CONTRACT';
        else if (required <= main.debtDays) daysBlock = 'MAIN_LOWERED';
        else {
            step = { contractId: main.id, requiredDebtDays: required };
            const own = requests.find(r => r.contractId === main.id);
            raised = [
                ...requests.filter(r => r.contractId !== main.id),
                { ...own, contractId: main.id, debtDays: required },
            ];
        }
    }
    const found = evaluateLimitChange(contracts, raised, partner).violations;
    const amount = found.find(v => v.code === 'PARTNER_AMOUNT_EXCEEDED');
    const term = found.find(v => v.code === 'PARTNER_TERM_EXCEEDED');
    return {
        main: step,
        daysBlock,
        partner:
            amount || term
                ? {
                      amountMinor: amount
                          ? (partner?.amountMinor ?? 0) + Math.round(amount.exceededBy * 100)
                          : null,
                      termDays: term ? (partner?.termDays ?? 0) + term.exceededBy : null,
                  }
                : null,
    };
}
