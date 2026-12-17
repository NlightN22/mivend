import { toAlphaCurrency } from 'shared';

import type { PartnerCreditChangeLine } from '../entities/partner-credit-change-request.entity';
import { MAX_TERM_DAYS } from './partner-credit-plan';
import { PartnerCreditLineError } from './partner-credit-errors';
import { evaluateThreeLevels } from './partner-credit-levels';
import type {
    ContractFigureRequest,
    LevelViolation,
    PartnerFigures,
} from './partner-credit-levels';
import type { LoadedLevels } from './partner-credit-levels.service';

export interface PartnerCreditContractLineInput {
    contractId: string;
    requestedLimit?: string | null;
    requestedTermDays?: number | null;
}

export const MAX_CREDIT_CONTRACT_LINES = 150;
const LIMIT_FORMAT = /^[0-9]{1,15}(\.[0-9]{1,2})?$/;
const money = (minor: number): string => (minor / 100).toFixed(2);

export function parseContractLines(
    lines: PartnerCreditContractLineInput[],
): ContractFigureRequest[] {
    if (lines.length > MAX_CREDIT_CONTRACT_LINES) {
        throw new PartnerCreditLineError(
            'CREDIT_LINE_TOO_MANY',
            `A request carries up to ${MAX_CREDIT_CONTRACT_LINES} contract lines`,
        );
    }
    const parsed = lines.map(line => {
        const limit = line.requestedLimit ?? null;
        const days = line.requestedTermDays ?? null;
        const badLimit = limit !== null && !LIMIT_FORMAT.test(limit);
        const badDays =
            days !== null && !(Number.isInteger(days) && days >= 0 && days <= MAX_TERM_DAYS);
        if ((limit === null && days === null) || badLimit || badDays) {
            throw new PartnerCreditLineError(
                'CREDIT_LINE_INVALID_FIGURE',
                'Each contract line needs a limit of up to 2 decimals or a term of 0 to 36500 days',
            );
        }
        return {
            contractId: Number(line.contractId),
            ...(limit !== null && { limitMinor: Math.round(Number(limit) * 100) }),
            ...(days !== null && { debtDays: days }),
        };
    });
    if (new Set(parsed.map(r => r.contractId)).size !== parsed.length) {
        throw new PartnerCreditLineError(
            'CREDIT_LINE_DUPLICATE_CONTRACT',
            'A contract appears in the request more than once',
        );
    }
    return parsed;
}

export interface LinesPlan {
    lines: PartnerCreditChangeLine[];
    violations: LevelViolation[];
    currency: string | null;
    changesContract: boolean;
}

function assertCreditContracts(
    loaded: LoadedLevels,
    requests: ContractFigureRequest[],
): string | null {
    const currencies = new Set<string>();
    for (const r of requests) {
        const row = loaded.rows.get(r.contractId);
        const level = loaded.contracts.find(c => c.id === r.contractId);
        if (!row || !level) {
            throw new PartnerCreditLineError(
                'CREDIT_LINE_CONTRACT_NOT_FOUND',
                'Contract not found',
            );
        }
        if (!row.erpId) {
            throw new PartnerCreditLineError(
                'CREDIT_LINE_NO_ERP_ID',
                `Contract "${level.name}" awaits the ERP`,
            );
        }
        if (!level.isActive || level.nonCredit) {
            throw new PartnerCreditLineError(
                'CREDIT_LINE_CONTRACT_NOT_CREDIT',
                `Contract "${level.name}" is terminated or has no credit figures`,
            );
        }
        if (row.currency) currencies.add(toAlphaCurrency(row.currency));
    }
    if (currencies.size > 1) {
        throw new PartnerCreditLineError(
            'CREDIT_LINE_CURRENCY_MIXED',
            'The contracts of one request must share one currency',
        );
    }
    return [...currencies][0] ?? null;
}

export function buildLinesPlan(
    loaded: LoadedLevels,
    requests: ContractFigureRequest[],
    partnerNow: PartnerFigures,
    partnerRequested: PartnerFigures,
): LinesPlan {
    const currency = assertCreditContracts(loaded, requests);
    const { violations, counterparties } = evaluateThreeLevels({
        contracts: loaded.contracts,
        requests,
        untouched: loaded.untouched,
        partnerNow,
        partnerRequested,
    });
    if (
        partnerRequested.amountMinor === null &&
        counterparties.some(c => c.requested.poolMinor > 0)
    ) {
        violations.push({
            code: 'PARTNER_AMOUNT_REQUIRED',
            figure: 'amount',
            subject: 'partner',
            exceededBy: 0,
            message: 'The partner has no amount; request one together with the lower levels',
        });
    }
    if (partnerRequested.termDays === null && counterparties.some(c => c.requested.days > 0)) {
        violations.push({
            code: 'PARTNER_TERM_REQUIRED',
            figure: 'days',
            subject: 'partner',
            exceededBy: 0,
            message: 'The partner has no term; request one together with the lower levels',
        });
    }
    const byId = new Map(requests.map(r => [r.contractId, r]));
    const lines: PartnerCreditChangeLine[] = counterparties.map(o => {
        const c = loaded.counterparties.get(o.counterpartyId);
        return {
            kind: 'counterparty',
            subjectId: o.counterpartyId,
            externalId: c?.erpId ?? '',
            counterpartyExternalId: c?.erpId ?? '',
            number: (c?.inn || c?.erpId || '').slice(0, 64),
            name: (c?.shortName || c?.legalName || c?.erpId || '').slice(0, 200),
            currentAmount: money(o.current.poolMinor),
            requestedAmount: money(o.requested.poolMinor),
            currentTermDays: o.current.days,
            requestedTermDays: o.requested.days,
        };
    });
    let changesContract = false;
    for (const level of loaded.contracts.filter(c => byId.has(c.id))) {
        const r = byId.get(level.id) as ContractFigureRequest;
        const row = loaded.rows.get(level.id);
        const owner = loaded.counterparties.get(level.counterpartyId);
        const limit = r.limitMinor ?? level.limitMinor;
        const days = r.debtDays ?? level.debtDays;
        changesContract ||= limit !== level.limitMinor || days !== level.debtDays;
        lines.push({
            kind: 'contract',
            subjectId: level.id,
            externalId: row?.erpId ?? '',
            counterpartyExternalId: owner?.erpId ?? '',
            number: (row?.number ?? '').slice(0, 64),
            name: level.name.slice(0, 200),
            currentAmount: money(level.limitMinor),
            requestedAmount: money(limit),
            currentTermDays: level.debtDays,
            requestedTermDays: days,
        });
    }
    return { lines, violations, currency, changesContract };
}
