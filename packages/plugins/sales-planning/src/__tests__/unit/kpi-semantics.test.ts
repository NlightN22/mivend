import { describe, expect, it } from 'vitest';

import { kpiSemantics } from '../../kpi-semantics';

describe('KPI definition semantics', () => {
    it('takes the defaults on create', () => {
        expect(kpiSemantics({})).toEqual({
            timeSemantics: 'business_date',
            attributionPolicy: 'primary_owner_by_date',
            supportedDimensions: ['partner', 'territory', 'manager'],
        });
    });

    it('keeps the current values on an edit that gives none', () => {
        const current = {
            timeSemantics: 'business_date',
            attributionPolicy: 'primary_owner_by_date',
            supportedDimensions: ['partner'],
        };
        expect(kpiSemantics({}, current)).toEqual(current);
        expect(
            kpiSemantics({ supportedDimensions: ['manager', 'manager'] }, current)
                .supportedDimensions,
        ).toEqual(['manager']);
    });

    it('refuses an unknown value and an empty dimension list', () => {
        expect(() => kpiSemantics({ timeSemantics: 'posted_at' })).toThrow(
            'Unknown time semantics',
        );
        expect(() => kpiSemantics({ attributionPolicy: 'x' })).toThrow(
            'Unknown attribution policy',
        );
        expect(() => kpiSemantics({ supportedDimensions: ['brand'] })).toThrow(
            'Unknown KPI dimension',
        );
        expect(() => kpiSemantics({ supportedDimensions: [] })).toThrow('Unknown KPI dimension');
    });
});
