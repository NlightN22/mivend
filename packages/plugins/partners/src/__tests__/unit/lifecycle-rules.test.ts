import { describe, expect, it } from 'vitest';

import {
    computeLifecycleState,
    decimalToMinor,
    rollUpPartnerFacts,
    type LifecycleMethodParams,
} from '../../lifecycle/lifecycle-rules';
import type { PartnerLifecycleFacts } from '../../lifecycle/lifecycle-states';

const method: LifecycleMethodParams = {
    windowDays: 90,
    lostAfterDays: 365,
    newWithinDays: 90,
    decliningPercent: 50,
    recoveredHoldDays: 90,
};
const TODAY = '2026-12-13';
const facts = (over: Partial<PartnerLifecycleFacts> = {}): PartnerLifecycleFacts => ({
    daysSinceLast: 10,
    firstShipmentDaysAgo: 500,
    amountCurrentMinor: 100_00,
    amountPreviousMinor: 100_00,
    ...over,
});

describe('computeLifecycleState', () => {
    it('is active for sales in the window and a steady previous window', () => {
        expect(computeLifecycleState(facts(), method, null, TODAY)).toBe('active');
    });
    it('is new when the first shipment is inside the new window', () => {
        expect(
            computeLifecycleState(facts({ firstShipmentDaysAgo: 30 }), method, null, TODAY),
        ).toBe('new');
    });
    it('is declining below the percent of the previous window, not at it', () => {
        const below = facts({ amountCurrentMinor: 49_99 });
        expect(computeLifecycleState(below, method, null, TODAY)).toBe('declining');
        const at = facts({ amountCurrentMinor: 50_00 });
        expect(computeLifecycleState(at, method, null, TODAY)).toBe('active');
    });
    it('is not declining when there was nothing in the previous window', () => {
        expect(computeLifecycleState(facts({ amountPreviousMinor: 0 }), method, null, TODAY)).toBe(
            'active',
        );
    });
    it('is fading without positive net sales in the window, and for returns only', () => {
        expect(
            computeLifecycleState(
                facts({ amountCurrentMinor: 0, daysSinceLast: 120 }),
                method,
                null,
                TODAY,
            ),
        ).toBe('fading');
        expect(
            computeLifecycleState(facts({ amountCurrentMinor: -5_00 }), method, null, TODAY),
        ).toBe('fading');
    });
    it('is lost beyond the lost threshold, whatever the window sales', () => {
        expect(
            computeLifecycleState(
                facts({ daysSinceLast: 366, amountCurrentMinor: 0 }),
                method,
                null,
                TODAY,
            ),
        ).toBe('lost');
        expect(
            computeLifecycleState(
                facts({ daysSinceLast: 365, amountCurrentMinor: 0 }),
                method,
                null,
                TODAY,
            ),
        ).toBe('fading');
    });
    it('has no state without any shipment and no earlier state, and is lost with one', () => {
        const none = facts({
            daysSinceLast: null,
            firstShipmentDaysAgo: null,
            amountCurrentMinor: 0,
        });
        expect(computeLifecycleState(none, method, null, TODAY)).toBeNull();
        expect(computeLifecycleState(none, method, { state: 'active', since: TODAY }, TODAY)).toBe(
            'lost',
        );
    });
    it('is recovered only after lost, not after fading', () => {
        expect(
            computeLifecycleState(facts(), method, { state: 'lost', since: '2026-01-01' }, TODAY),
        ).toBe('recovered');
        expect(
            computeLifecycleState(facts(), method, { state: 'fading', since: '2026-11-01' }, TODAY),
        ).toBe('active');
    });
    it('keeps recovered for the hold days and then judges as any other', () => {
        expect(
            computeLifecycleState(
                facts(),
                method,
                { state: 'recovered', since: '2026-10-15' },
                TODAY,
            ),
        ).toBe('recovered');
        expect(
            computeLifecycleState(
                facts(),
                method,
                { state: 'recovered', since: '2026-09-13' },
                TODAY,
            ),
        ).toBe('active');
    });
    it('drops recovered to fading when the sales stop during the hold', () => {
        expect(
            computeLifecycleState(
                facts({ amountCurrentMinor: 0 }),
                method,
                { state: 'recovered', since: '2026-12-01' },
                TODAY,
            ),
        ).toBe('fading');
    });
});

describe('rollUpPartnerFacts', () => {
    const at = (iso: string): Date => new Date(`${iso}T00:00:00Z`);
    it('takes the latest shipment, the earliest first shipment and sums the sales', () => {
        const rolled = rollUpPartnerFacts(
            [
                {
                    lastShipmentDate: at('2026-12-03'),
                    firstShipmentDate: at('2025-01-01'),
                    amountCurrentMinor: 10_00,
                    amountPreviousMinor: 5_00,
                },
                {
                    lastShipmentDate: at('2026-06-01'),
                    firstShipmentDate: at('2024-01-01'),
                    amountCurrentMinor: 0,
                    amountPreviousMinor: 7_00,
                },
            ],
            TODAY,
        );
        expect(rolled).toEqual({
            daysSinceLast: 10,
            firstShipmentDaysAgo: daysFrom('2024-01-01'),
            amountCurrentMinor: 10_00,
            amountPreviousMinor: 12_00,
        });
    });
    it('is active through one active counterparty although the other is lost', () => {
        const rolled = rollUpPartnerFacts(
            [
                {
                    lastShipmentDate: at('2026-12-10'),
                    firstShipmentDate: at('2020-01-01'),
                    amountCurrentMinor: 1_00,
                    amountPreviousMinor: 1_00,
                },
                {
                    lastShipmentDate: at('2024-01-01'),
                    firstShipmentDate: at('2020-01-01'),
                    amountCurrentMinor: 0,
                    amountPreviousMinor: 0,
                },
            ],
            TODAY,
        );
        expect(computeLifecycleState(rolled, method, null, TODAY)).toBe('active');
    });
    it('has no dates without shipments', () => {
        expect(rollUpPartnerFacts([], TODAY)).toMatchObject({
            daysSinceLast: null,
            firstShipmentDaysAgo: null,
        });
    });
});

function daysFrom(iso: string): number {
    return Math.round((Date.parse(TODAY) - Date.parse(iso)) / 86_400_000);
}

describe('decimalToMinor', () => {
    it('reads exact decimals', () => {
        expect(decimalToMinor('-12.50')).toBe(-1250);
        expect(decimalToMinor('3')).toBe(300);
        expect(decimalToMinor('0.5')).toBe(50);
    });
    it('refuses unreadable text', () => {
        expect(() => decimalToMinor('1e3')).toThrow();
    });
});
