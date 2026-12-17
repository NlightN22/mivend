import { parseLimitMinor } from '../limit-change/contract-limit-caps';
import type { PartnerCreditChangePayload } from '../entities/partner-credit-change-request.entity';
import type { PartnerCreditStaleOutcome } from './partner-credit-stale-check';
import { evaluateThreeLevels } from './partner-credit-levels';
import type {
    ContractFigureRequest,
    LevelContract,
    UntouchedLevels,
} from './partner-credit-levels';

// Judges the contract lines of an approved request against the figures stored now; the partner's own baseline is checked by the caller.
export function partnerCreditLinesStaleReason(
    levels: { contracts: LevelContract[]; untouched: UntouchedLevels },
    members: number,
    expectedMembers: number,
    partnerNow: { amountMinor: number | null; termDays: number | null },
    payload: PartnerCreditChangePayload,
): PartnerCreditStaleOutcome | null {
    if (members !== expectedMembers) {
        return {
            code: 'CONTRACT_MISSING',
            text: 'A counterparty of the request no longer belongs to the partner',
            facts: [],
        };
    }
    const requests: ContractFigureRequest[] = [];
    for (const line of (payload.lines ?? []).filter(l => l.kind === 'contract')) {
        const now = levels.contracts.find(c => c.id === line.subjectId);
        const fact = { contractNumber: line.number };
        if (!now || !now.isActive || now.nonCredit) {
            return {
                code: 'CONTRACT_MISSING',
                text: `Contract ${line.number} is no longer available for credit figures`,
                facts: [fact],
            };
        }
        const limit = parseLimitMinor(line.requestedAmount);
        const days = line.requestedTermDays;
        const limitChanged = line.requestedAmount !== line.currentAmount;
        const daysChanged = days !== line.currentTermDays;
        if (limitChanged && now.limitMinor !== parseLimitMinor(line.currentAmount)) {
            return {
                code: 'BASELINE_CHANGED',
                text: `The limit of contract ${line.number} changed since the request`,
                facts: [{ ...fact, figure: 'amount' }],
            };
        }
        if (daysChanged && now.debtDays !== line.currentTermDays) {
            return {
                code: 'BASELINE_CHANGED',
                text: `The term of contract ${line.number} changed since the request`,
                facts: [{ ...fact, figure: 'days' }],
            };
        }
        requests.push({
            contractId: now.id,
            ...(limitChanged && { limitMinor: limit }),
            ...(daysChanged && { debtDays: days }),
        });
    }
    const { violations } = evaluateThreeLevels({
        contracts: levels.contracts,
        requests,
        untouched: levels.untouched,
        partnerNow,
        partnerRequested: {
            amountMinor:
                payload.requestedAmount === null ? null : parseLimitMinor(payload.requestedAmount),
            termDays: payload.requestedTermDays,
        },
    });
    if (violations.length === 0) return null;
    return {
        code: 'CAP_EXCEEDED',
        text: violations.map(v => v.message).join('; '),
        facts: violations.map(v => ({
            figure: v.figure,
            capLevel: v.code.startsWith('COUNTERPARTY')
                ? ('partner' as const)
                : ('counterparty' as const),
            exceededBy: v.exceededBy,
        })),
    };
}
