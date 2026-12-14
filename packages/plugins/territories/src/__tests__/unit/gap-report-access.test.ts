import { PERMISSIONS_METADATA_KEY } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { describe, expect, it } from 'vitest';

import { GapReportResolver } from '../../gaps/gap-report.resolver';

describe('gap report access', () => {
    it('asks for the territory read right on both reports', () => {
        for (const method of ['partnerProductGaps', 'territoryProductOverlaps'] as const) {
            expect(
                Reflect.getMetadata(PERMISSIONS_METADATA_KEY, GapReportResolver.prototype[method]),
            ).toEqual([CustomPermission.ReadTerritories.Permission]);
        }
    });
});
