import { describe, expect, it } from 'vitest';

import type { PartnerCreditChangeLine } from '../../entities/partner-credit-change-request.entity';
import { evaluateThreeLevels } from '../../credit-change/partner-credit-levels';
import type { LevelContract } from '../../credit-change/partner-credit-levels';
import { partnerCreditLinesStaleReason } from '../../credit-change/partner-credit-lines-stale';
import { parseContractLines } from '../../credit-change/partner-credit-lines-plan';

const contract = (over: Partial<LevelContract> = {}): LevelContract => ({
    id: 1,
    counterpartyId: 10,
    name: 'main',
    isActive: true,
    isMain: true,
    nonCredit: false,
    controlledIndividually: false,
    limitMinor: 100_000,
    debtDays: 30,
    ...over,
});
const second = contract({ id: 2, name: 'extra', isMain: false, limitMinor: 50_000, debtDays: 20 });
const partner = (
    amountMinor: number | null,
    termDays: number | null,
): { amountMinor: number | null; termDays: number | null } => ({
    amountMinor,
    termDays,
});
const run = (
    requests: Array<{ contractId: number; limitMinor?: number; debtDays?: number }>,
    now = partner(500_000, 60),
    requested = now,
    untouched = { poolsMinor: 100_000, maxDays: 30 },
    contracts = [contract(), second],
): ReturnType<typeof evaluateThreeLevels> =>
    evaluateThreeLevels({
        contracts,
        requests,
        untouched,
        partnerNow: now,
        partnerRequested: requested,
    });
const codes = (r: ReturnType<typeof run>): string[] => r.violations.map(v => v.code);

describe('evaluateThreeLevels', () => {
    it('passes a request whose levels nest, and derives the counterparty figures', () => {
        const r = run([{ contractId: 1, limitMinor: 120_000, debtDays: 45 }]);
        expect(r.violations).toEqual([]);
        expect(r.counterparties).toEqual([
            {
                counterpartyId: 10,
                current: { poolMinor: 150_000, days: 30 },
                requested: { poolMinor: 170_000, days: 45 },
            },
        ]);
    });

    it('refuses a contract term above the counterparty (main) term', () => {
        expect(codes(run([{ contractId: 2, debtDays: 31 }]))).toEqual([
            'CONTRACT_DAYS_ABOVE_COUNTERPARTY',
        ]);
    });

    it('refuses lowering the main term below an untouched contract term', () => {
        expect(codes(run([{ contractId: 1, debtDays: 10 }]))).toEqual([
            'CONTRACT_DAYS_ABOVE_COUNTERPARTY',
        ]);
    });

    it('lowering the main term together with the contract term passes', () => {
        const r = run([
            { contractId: 1, debtDays: 10 },
            { contractId: 2, debtDays: 10 },
        ]);
        expect(r.violations).toEqual([]);
    });

    it('refuses an individually controlled contract limit above the counterparty pool', () => {
        const controlled = contract({
            id: 3,
            name: 'solo',
            isMain: false,
            controlledIndividually: true,
            limitMinor: 0,
        });
        const r = run(
            [{ contractId: 3, limitMinor: 900_000 }],
            partner(5_000_000, 60),
            undefined,
            undefined,
            [contract(), controlled],
        );
        expect(codes(r)).toEqual(['CONTRACT_AMOUNT_ABOVE_COUNTERPARTY']);
        expect(r.violations[0].exceededBy).toBe(8000);
    });

    it('refuses the sum of the counterparties above the partner amount, by how much', () => {
        const r = run([{ contractId: 1, limitMinor: 500_000 }]);
        expect(codes(r)).toEqual(['COUNTERPARTY_AMOUNT_ABOVE_PARTNER']);
        expect(r.violations[0].exceededBy).toBe(1500);
    });

    it('raising the partner amount in the same request makes the counterparty raise pass', () => {
        expect(
            run(
                [{ contractId: 1, limitMinor: 500_000 }],
                partner(500_000, 60),
                partner(800_000, 60),
            ).violations,
        ).toEqual([]);
    });

    it('lowering the partner amount below the pools is refused even with no contract line change of amount', () => {
        expect(
            codes(
                run([{ contractId: 2, debtDays: 5 }], partner(500_000, 60), partner(200_000, 60)),
            ),
        ).toEqual(['COUNTERPARTY_AMOUNT_ABOVE_PARTNER']);
    });

    it('refuses a counterparty term above the partner term and a partner term below an untouched counterparty', () => {
        expect(codes(run([{ contractId: 1, debtDays: 90 }]))).toEqual([
            'COUNTERPARTY_DAYS_ABOVE_PARTNER',
        ]);
        expect(
            codes(
                run([{ contractId: 2, debtDays: 5 }], partner(500_000, 60), partner(500_000, 20), {
                    poolsMinor: 0,
                    maxDays: 40,
                }),
            ),
        ).toEqual(['COUNTERPARTY_DAYS_ABOVE_PARTNER']);
    });

    it('an unchanged partner term does not judge an untouched legacy counterparty above it, but a listed counterparty is judged', () => {
        const low = [contract({ debtDays: 10 }), { ...second, debtDays: 5 }];
        const legacy = { poolsMinor: 0, maxDays: 40 };
        expect(
            run(
                [{ contractId: 2, limitMinor: 60_000 }],
                partner(500_000, 20),
                partner(500_000, 20),
                legacy,
                low,
            ).violations,
        ).toEqual([]);
        expect(
            codes(
                run(
                    [{ contractId: 2, limitMinor: 60_000 }],
                    partner(500_000, 20),
                    partner(500_000, 20),
                    legacy,
                ),
            ),
        ).toEqual(['COUNTERPARTY_DAYS_ABOVE_PARTNER']);
    });

    it('a partner with no figure sets no cap', () => {
        expect(
            run([{ contractId: 1, limitMinor: 9_000_000, debtDays: 400 }], partner(null, null))
                .violations,
        ).toEqual([]);
    });

    it('reports every broken level, amount and days together', () => {
        expect(codes(run([{ contractId: 1, limitMinor: 900_000, debtDays: 90 }])).sort()).toEqual([
            'COUNTERPARTY_AMOUNT_ABOVE_PARTNER',
            'COUNTERPARTY_DAYS_ABOVE_PARTNER',
        ]);
    });
});

describe('parseContractLines', () => {
    const code = (lines: never): string | undefined => {
        try {
            parseContractLines(lines);
        } catch (e) {
            return (e as { extensions: { code: string } }).extensions.code;
        }
    };
    it('refuses a duplicate contract, an empty line, a bad figure and too many lines', () => {
        expect(
            code([
                { contractId: '1', requestedLimit: '1' },
                { contractId: '1', requestedTermDays: 3 },
            ] as never),
        ).toBe('CREDIT_LINE_DUPLICATE_CONTRACT');
        expect(code([{ contractId: '1' }] as never)).toBe('CREDIT_LINE_INVALID_FIGURE');
        expect(code([{ contractId: '1', requestedLimit: '-1' }] as never)).toBe(
            'CREDIT_LINE_INVALID_FIGURE',
        );
        expect(code([{ contractId: '1', requestedTermDays: 36_501 }] as never)).toBe(
            'CREDIT_LINE_INVALID_FIGURE',
        );
        expect(
            code(
                Array.from({ length: 151 }, (_, i) => ({
                    contractId: String(i),
                    requestedTermDays: 1,
                })) as never,
            ),
        ).toBe('CREDIT_LINE_TOO_MANY');
    });
});

describe('partnerCreditLinesStaleReason', () => {
    const line = (over = {}): PartnerCreditChangeLine => ({
        kind: 'contract' as const,
        subjectId: 1,
        externalId: 'k1',
        counterpartyExternalId: 'c1',
        number: 'N1',
        name: 'main',
        currentAmount: '1000.00',
        requestedAmount: '1200.00',
        currentTermDays: 30,
        requestedTermDays: 30,
        ...over,
    });
    const payload = (l = line()): never =>
        ({ requestedAmount: '5000.00', requestedTermDays: 60, lines: [l] }) as never;
    const levels = { contracts: [contract(), second], untouched: { poolsMinor: 0, maxDays: 0 } };
    const now = partner(500_000, 60);

    it('accepts a request whose baseline and caps still hold', () => {
        expect(partnerCreditLinesStaleReason(levels, 1, 1, now, payload())).toBeNull();
    });
    it('goes stale when the contract limit or term moved, or the contract is gone', () => {
        expect(
            partnerCreditLinesStaleReason(
                levels,
                1,
                1,
                now,
                payload(line({ currentAmount: '900.00' })),
            )?.code,
        ).toBe('BASELINE_CHANGED');
        expect(
            partnerCreditLinesStaleReason(
                levels,
                1,
                1,
                now,
                payload(line({ requestedTermDays: 40, currentTermDays: 29 })),
            )?.facts,
        ).toEqual([{ contractNumber: 'N1', figure: 'days' }]);
        expect(
            partnerCreditLinesStaleReason({ ...levels, contracts: [second] }, 1, 1, now, payload())
                ?.code,
        ).toBe('CONTRACT_MISSING');
    });
    it('goes stale when a counterparty left the partner', () => {
        expect(partnerCreditLinesStaleReason(levels, 0, 1, now, payload())?.code).toBe(
            'CONTRACT_MISSING',
        );
    });
    it('goes stale as CAP_EXCEEDED when the partner amount now sits below the pools', () => {
        const out = partnerCreditLinesStaleReason(
            { ...levels, untouched: { poolsMinor: 450_000, maxDays: 0 } },
            1,
            1,
            now,
            payload(),
        );
        expect(out).toMatchObject({
            code: 'CAP_EXCEEDED',
            facts: [{ figure: 'amount', capLevel: 'partner' }],
        });
    });
});
