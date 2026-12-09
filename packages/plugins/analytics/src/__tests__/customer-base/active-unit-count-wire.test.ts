import { describe, expect, it } from 'vitest';

import { activeUnitCountWire } from '../../customer-base/active-unit-count-wire';
import { noUnitFilters } from '../../customer-base/customer-base.types';
import type { ActiveUnitCountRequest } from '../../customer-base/customer-base.types';

const base: ActiveUnitCountRequest = {
    from: new Date('2026-11-01T00:00:00Z'),
    to: new Date('2026-12-01T00:00:00Z'),
    timeZone: 'UTC',
    threshold: '',
    filters: noUnitFilters(),
    sets: [],
};

const criteria = (request: ActiveUnitCountRequest): Record<string, unknown> =>
    (activeUnitCountWire(request) as { criteria: Record<string, unknown> }).criteria;

describe('activeUnitCountWire unit', () => {
    it('defaults to counterparty units with no single-unit ids', () => {
        expect(criteria(base)).toMatchObject({
            unit: 'ACTIVITY_UNIT_COUNTERPARTY',
            singleUnitCounterpartyIds: [],
        });
    });

    it('sends delivery-point units with the flagged counterparties', () => {
        expect(
            criteria({ ...base, unit: 'DELIVERY_POINT', singleUnitCounterpartyIds: ['a', 'b'] }),
        ).toMatchObject({
            unit: 'ACTIVITY_UNIT_DELIVERY_POINT',
            singleUnitCounterpartyIds: ['a', 'b'],
        });
    });
});
