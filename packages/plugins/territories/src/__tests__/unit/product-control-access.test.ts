import { PERMISSIONS_METADATA_KEY } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { describe, expect, it } from 'vitest';

import { TerritoryProductControlResolver } from '../../territory-product-control.resolver';
import { TerritoryProductPassResolver } from '../../territory-product-pass.resolver';

const allowed = (method: keyof TerritoryProductControlResolver): string[] =>
    Reflect.getMetadata(
        PERMISSIONS_METADATA_KEY,
        TerritoryProductControlResolver.prototype[method],
    );

describe('product control access', () => {
    it('lets only the holder of the controlled-groups right write or preview the control', () => {
        const manage = [CustomPermission.ManageSalesChannels.Permission];
        expect(allowed('setProductControlRules')).toEqual(manage);
        expect(allowed('previewProductControlRules')).toEqual(manage);
        expect(allowed('previewProductControlList')).toEqual(manage);
    });

    it('lets the readers of territories read what the background pass did', () => {
        for (const method of ['productControlRefreshStates', 'territoryProductSize'] as const) {
            expect(
                Reflect.getMetadata(
                    PERMISSIONS_METADATA_KEY,
                    TerritoryProductPassResolver.prototype[method],
                ),
            ).toEqual([CustomPermission.ReadTerritories.Permission]);
        }
    });

    it('lets the readers of territories read the control and the uncovered list', () => {
        const read = [CustomPermission.ReadTerritories.Permission];
        for (const method of [
            'productControlRules',
            'productControlSummary',
            'productUncoveredCustomers',
            'productUncoveredProducts',
        ] as const) {
            expect(allowed(method)).toEqual(read);
        }
    });
});
