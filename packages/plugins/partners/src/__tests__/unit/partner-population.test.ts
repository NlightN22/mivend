import { describe, expect, it } from 'vitest';

import {
    buildPopulation,
    hasValidTaxId,
    taxIdDefect,
    type PopulationCounterparty,
    type PopulationFlag,
} from '../../partner-population';

const cp = (over: Partial<PopulationCounterparty> & { id: number }): PopulationCounterparty => ({
    erpId: `e${over.id}`,
    name: `Name ${over.id}`,
    taxId: null,
    registrationCode: null,
    holdingErpId: null,
    managerId: null,
    isActive: true,
    createdAt: new Date(2024, 0, 1 + over.id),
    ...over,
});
const members = (input: PopulationCounterparty[], limit?: number): number[][] =>
    buildPopulation(input, limit).map(c => c.memberIds);
const flags = (input: PopulationCounterparty[], limit?: number): PopulationFlag[] =>
    buildPopulation(input, limit).flatMap(c => c.reviews.map(r => r.flag));

describe('partner population algorithm', () => {
    it('joins a chain of heads into one component named after the most referenced head', () => {
        const input = [
            cp({ id: 1, holdingErpId: 'e2' }),
            cp({ id: 2, holdingErpId: 'e3' }),
            cp({ id: 3 }),
            cp({ id: 4, holdingErpId: 'e3' }),
        ];
        const [only, ...rest] = buildPopulation(input);
        expect(rest).toEqual([]);
        expect(only.memberIds).toEqual([1, 2, 3, 4]);
        expect(only.name).toBe('Name 3');
    });

    it('joins components that share a tax id across different heads', () => {
        const input = [
            cp({ id: 1, taxId: '7700000000', holdingErpId: 'e2' }),
            cp({ id: 2, taxId: '7700000001' }),
            cp({ id: 3, taxId: '7700000000', holdingErpId: 'e4' }),
            cp({ id: 4, taxId: '7700000002' }),
        ];
        expect(members(input)).toEqual([[1, 2, 3, 4]]);
    });

    it('treats a self reference and an empty head as no head', () => {
        const input = [cp({ id: 1, holdingErpId: 'e1' }), cp({ id: 2, holdingErpId: '  ' })];
        expect(members(input)).toEqual([[1], [2]]);
        expect(flags(input)).toEqual([]);
    });

    it('never matches an empty tax id and keeps singles apart', () => {
        const input = [
            cp({ id: 1, taxId: '' }),
            cp({ id: 2, taxId: null }),
            cp({ id: 3, taxId: ' ' }),
        ];
        expect(members(input)).toEqual([[1], [2], [3]]);
    });

    it('names a headless component after its oldest counterparty', () => {
        const input = [
            cp({ id: 1, taxId: '7700000005', name: 'Newer', createdAt: new Date(2024, 5, 1) }),
            cp({ id: 2, taxId: '7700000005', name: 'Older', createdAt: new Date(2020, 5, 1) }),
        ];
        expect(buildPopulation(input)[0].name).toBe('Older');
    });

    it('is active when any member is active and picks the most frequent manager, lowest id on a tie', () => {
        const input = [
            cp({ id: 1, taxId: '7700000005', isActive: false, managerId: '9' }),
            cp({ id: 2, taxId: '7700000005', isActive: false, managerId: '10' }),
            cp({ id: 3, taxId: '7700000005', isActive: false, managerId: '10' }),
            cp({ id: 4, taxId: '7700000005', isActive: false, managerId: '9' }),
        ];
        expect(buildPopulation(input)[0]).toMatchObject({
            status: 'inactive',
            responsibleManagerId: '9',
        });
        expect(buildPopulation([...input, cp({ id: 5, taxId: '7700000005' })])[0].status).toBe(
            'active',
        );
        expect(buildPopulation([cp({ id: 1 })])[0].responsibleManagerId).toBeNull();
    });

    it('flags a head that is not among the live counterparties', () => {
        const result = buildPopulation([cp({ id: 1, holdingErpId: 'gone' })]);
        expect(result[0].memberIds).toEqual([1]);
        expect(result[0].reviews).toEqual([{ flag: 'head-missing', counterpartyId: 1 }]);
    });

    it('flags a head link with a different tax id only when both are set', () => {
        expect(
            flags([
                cp({ id: 1, taxId: '7700000011', holdingErpId: 'e2' }),
                cp({ id: 2, taxId: '7700000012' }),
            ]),
        ).toEqual(['head-other-tax-id']);
        expect(
            flags([cp({ id: 1, taxId: '7700000011', holdingErpId: 'e2' }), cp({ id: 2 })]),
        ).toEqual([]);
    });

    it('flags the same tax id with another registration code, not with the same code', () => {
        const differ = [
            cp({ id: 1, taxId: '7700000005', registrationCode: 'k1' }),
            cp({ id: 2, taxId: '7700000005', registrationCode: 'k2' }),
        ];
        expect(flags(differ)).toEqual([
            'same-tax-id-other-registration',
            'same-tax-id-other-registration',
        ]);
        expect(members(differ)).toEqual([[1, 2]]);
        expect(flags(differ.map(c => ({ ...c, registrationCode: 'k1' })))).toEqual([]);
    });

    it('flags a component above the size limit, a parameter with a default of 50', () => {
        const input = Array.from({ length: 51 }, (_, i) => cp({ id: i + 1, taxId: '7700000005' }));
        expect(flags(input)).toEqual(['oversized']);
        expect(flags(input, 51)).toEqual([]);
        expect(flags(input.slice(0, 50))).toEqual([]);
        expect(flags(input.slice(0, 3), 2)).toEqual(['oversized']);
    });

    it('gives the same result for any input order', () => {
        const input = [
            cp({ id: 1, taxId: '7700000007', holdingErpId: 'e2', managerId: '3' }),
            cp({ id: 2, taxId: '7700000008', managerId: '4' }),
            cp({ id: 3, taxId: '7700000007', registrationCode: 'x', managerId: '4' }),
            cp({ id: 4, holdingErpId: 'gone' }),
            cp({ id: 5, taxId: '7700000009', holdingErpId: 'e2' }),
            cp({ id: 6 }),
        ];
        const expected = JSON.stringify(buildPopulation(input));
        for (let round = 0; round < 25; round++) {
            const shuffled = [...input].sort(() => Math.random() - 0.5);
            expect(JSON.stringify(buildPopulation(shuffled))).toBe(expected);
        }
    });

    it.each(['0', '000000000', '0000000000', '1111111111', '123456789', '12345678901', 'n/a'])(
        'never joins on the invalid tax id %s',
        taxId => {
            const input = [cp({ id: 1, taxId }), cp({ id: 2, taxId })];
            expect(members(input)).toEqual([[1], [2]]);
            expect(flags(input)).toEqual([]);
        },
    );

    it('joins valid 10 and 12 digit tax ids, ignoring spaces and separators', () => {
        const input = [
            cp({ id: 1, taxId: ' 7700 000001 ' }),
            cp({ id: 2, taxId: '7700000001' }),
            cp({ id: 3, taxId: '770000000099' }),
            cp({ id: 4, taxId: '7700-0000-0099' }),
        ];
        expect(members(input)).toEqual([
            [1, 2],
            [3, 4],
        ]);
        expect(flags(input)).toEqual([]);
    });

    it('does not report a head tax id mismatch against an invalid tax id', () => {
        const input = [
            cp({ id: 1, taxId: '7700000001', holdingErpId: 'e2' }),
            cp({ id: 2, taxId: '0' }),
        ];
        expect(flags(input)).toEqual([]);
    });

    it('builds a 20000 counterparty single tax id group quickly', () => {
        const input = Array.from({ length: 20000 }, (_, i) =>
            cp({ id: i + 1, taxId: '7700000001' }),
        );
        const started = Date.now();
        const result = buildPopulation(input);
        expect(Date.now() - started).toBeLessThan(5000);
        expect(result).toHaveLength(1);
        expect(result[0].memberIds).toHaveLength(20000);
        expect(result[0].reviews).toEqual([{ flag: 'oversized', counterpartyId: null }]);
    });
});

describe('hasValidTaxId', () => {
    it.each([
        ['7700001111', true],
        [' 770000111122 ', true],
        ['77-00001111', true],
        ['1111111111', false],
        ['12345', false],
        ['', false],
        [null, false],
    ] as const)('%s -> %s', (value, expected) => {
        expect(hasValidTaxId(value)).toBe(expected);
    });
});

describe('taxIdDefect', () => {
    it.each([
        [null, 'EMPTY'],
        ['', 'EMPTY'],
        ['  - ', 'EMPTY'],
        ['12345', 'WRONG_LENGTH'],
        ['77000011112', 'WRONG_LENGTH'],
        ['1111111111', 'REPEATED_DIGIT'],
        ['000000000000', 'REPEATED_DIGIT'],
        ['77-00001111', null],
        ['770000111122', null],
    ] as const)('%s -> %s', (value, expected) => {
        expect(taxIdDefect(value)).toBe(expected);
    });
});
