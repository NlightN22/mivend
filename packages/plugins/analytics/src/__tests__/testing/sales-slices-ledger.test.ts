import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { ledgerRows, sliceRows, type LedgerSaleLine } from '../../testing/sales-slices-ledger';

const day = (iso: string): { seconds: string; nanos: number } => ({
    seconds: String(Date.parse(iso) / 1000),
    nanos: 0,
});
const line = (productId: string, at: string, amount: string): LedgerSaleLine => ({
    customerId: 'c1',
    productId,
    at,
    amount,
    quantity: '1.000',
});
const lines = [
    line('p1', '2026-12-05T10:00:00Z', '1000.00'),
    line('p2', '2026-12-05T11:00:00Z', '500.50'),
    line('p1', '2026-11-20T10:00:00Z', '9999.00'),
    { ...line('p1', '2026-12-06T10:00:00Z', '7.00'), customerId: 'c2' },
];
const from = day('2026-12-01T00:00:00Z');
const to = day('2027-01-01T00:00:00Z');

describe('sales slices ledger', () => {
    it('counts all lines of the customer inside the period', () => {
        const rows = ledgerRows(lines, from, to, [{ sliceId: 'a0', customerIds: ['c1'] }]);
        expect(rows).toEqual([
            expect.objectContaining({ sliceId: 'a0', productAmount: '1500.50' }),
        ]);
    });

    it('counts the range products and its complement, cut by the slice validity', () => {
        const rows = ledgerRows(lines, from, to, [
            { sliceId: 'in', customerIds: ['c1'], condition: { productIds: ['p1'] } },
            {
                sliceId: 'out',
                customerIds: ['c1'],
                condition: { productIds: ['p1'] },
                negateCondition: true,
            },
            {
                sliceId: 'late',
                customerIds: ['c1'],
                validFrom: day('2026-12-06T00:00:00Z'),
            },
        ]);
        expect(rows.map(r => [r.sliceId, r.productAmount])).toEqual([
            ['in', '1000.00'],
            ['out', '500.50'],
        ]);
    });

    it('refuses a selector it cannot evaluate', () => {
        expect(() =>
            ledgerRows(lines, from, to, [
                { sliceId: 'x', customerIds: ['c1'], condition: { manufacturerIds: ['m'] } },
            ]),
        ).toThrow(/does not know/);
    });

    it('echoes the slice unless basis SALES has a ledger', () => {
        const dir = mkdtempSync(join(tmpdir(), 'ledger-'));
        const file = join(dir, 'lines.json');
        const request = { basis: 'ORDER_SLICE_BASIS_SALES', from, to, slices: [{ sliceId: 's' }] };
        expect(sliceRows(request, file)[0]).toMatchObject({ productAmount: '0.00' });
        writeFileSync(file, JSON.stringify(lines));
        const slices = [{ sliceId: 's', customerIds: ['c1'] }];
        expect(sliceRows({ ...request, slices }, file)[0]).toMatchObject({
            productAmount: '1500.50',
        });
        expect(
            sliceRows({ ...request, basis: 'ORDER_SLICE_BASIS_ORDERS', slices }, file)[0],
        ).toMatchObject({ productAmount: '0.00' });
        rmSync(dir, { recursive: true });
    });
});
