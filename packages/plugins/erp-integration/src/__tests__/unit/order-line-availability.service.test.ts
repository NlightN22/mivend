import { describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { OrderLineAvailabilityService } from '../../order-checks/order-line-availability.service';
import type { OrderCheckData } from '../../order-checks/order-check-data';
import { LineAvailability } from '@mivend/plugin-reservation';

const ctx = {} as RequestContext;

function build(options: {
    warehouseFree: number;
    ownStock: number;
    otherStock?: number;
    quantity?: number;
    ratio?: number;
    notControlled?: boolean;
    ignoredGlobally?: boolean;
    obtainable?: number;
}): Promise<LineAvailability[]> {
    const data: OrderCheckData = {
        storageOrganizations: new Map([['p1', ['org-own', 'org-other']]]),
        contractOrganizations: new Set(['org-own']),
        contractTerms: new Map(),
        orderDay: '2026-06-15',
        orderContractErpId: null,
        orderContractSignedCopyVerified: null,
        stockByProduct: new Map([
            [
                'p1',
                new Map([
                    ['org-own', options.ownStock],
                    ['org-other', options.otherStock ?? 0],
                ]),
            ],
        ]),
        organizationNames: new Map([
            ['org-own', 'Own'],
            ['org-other', 'Other'],
        ]),
        storageUnitRatios: new Map(options.ratio ? [['p1', options.ratio]] : []),
        organizationControlsStock: new Map(options.notControlled ? [['org-own', false]] : []),
        organizationStockIgnoredGlobally: options.ignoredGlobally ?? false,
    };
    const subject = {
        orderId: '1',
        warehouseErpId: 'wh-1',
        lines: [
            {
                lineId: 'l1',
                productVariantId: 'v1',
                sku: 's',
                productErpId: 'p1',
                organizationErpId: 'org-own',
                quantity: options.quantity ?? 10,
            },
        ],
    };
    const service = new OrderLineAvailabilityService(
        {
            getRepository: (_c: unknown, entity: { name: string }) =>
                entity.name === 'Order'
                    ? { findOne: async () => ({ customFields: { branchId: 'b1' } }) }
                    : {
                          find: async () => [
                              { id: 'loc1', customFields: { warehouseErpId: 'wh-1' } },
                          ],
                      },
        } as never,
        { load: async () => subject } as never,
        { load: async () => data } as never,
        {
            findBranchStockLocationIds: async () => ['loc1'],
            getFreeByLocation: async () =>
                new Map([['v1', new Map([['loc1', options.warehouseFree]])]]),
        } as never,
        { findAll: async () => [{ erpId: 'wh-1', name: 'Main' }] } as never,
        { register: () => undefined } as never,
        {
            obtainable: async () =>
                new Map(options.obtainable === undefined ? [] : [['l1', options.obtainable]]),
        } as never,
    );
    return service.forOrder(ctx, '1');
}

describe('OrderLineAvailabilityService', () => {
    it('is covered when warehouse and own organization both hold enough', async () => {
        const [line] = await build({ warehouseFree: 20, ownStock: 15 });
        expect(line.fitting).toBe(10);
        expect(line.limitedBy).toBeNull();
    });

    it('flags a warehouse shortage only for a known obtainable quantity below the line', async () => {
        const [short] = await build({ warehouseFree: 4, ownStock: 15, obtainable: 4 });
        expect(short.warehouseShort).toBe(true);
        const [enough] = await build({ warehouseFree: 20, ownStock: 15, obtainable: 10 });
        expect(enough.warehouseShort).toBe(false);
        const [unknown] = await build({ warehouseFree: 20, ownStock: 15 });
        expect(unknown.warehouseShort).toBe(false);
    });

    it('is limited by the warehouse', async () => {
        const [line] = await build({ warehouseFree: 4, ownStock: 15 });
        expect(line).toMatchObject({ fitting: 4, limitedBy: 'warehouse' });
        expect(line.warehouses).toEqual([{ warehouseErpId: 'wh-1', name: 'Main', free: 4 }]);
    });

    it('is limited by the own organization, other organizations never rescue it', async () => {
        const [line] = await build({ warehouseFree: 20, ownStock: 3, otherStock: 100 });
        expect(line).toMatchObject({ fitting: 3, limitedBy: 'organization' });
        expect(line.organizations.find(o => o.selling)?.id).toBe('org-own');
        expect(line.organizations.find(o => o.id === 'org-other')?.stock).toBe(100);
    });

    it('treats a negative organization balance as nothing available', async () => {
        const [line] = await build({ warehouseFree: 20, ownStock: -5 });
        expect(line.fitting).toBe(0);
    });

    it('converts the own organization stock from the storage unit with the product ratio', async () => {
        const [line] = await build({ warehouseFree: 20, ownStock: 3, ratio: 2 });
        expect(line).toMatchObject({ available: 6, limitedBy: 'organization' });
    });

    it('does not cap by the own organization when the ERP does not control its stock', async () => {
        const [line] = await build({ warehouseFree: 20, ownStock: 3, notControlled: true });
        expect(line).toMatchObject({ fitting: 10, limitedBy: null });
    });

    it('does not cap by the own organization under the global ignore switch', async () => {
        const [line] = await build({ warehouseFree: 20, ownStock: 3, ignoredGlobally: true });
        expect(line).toMatchObject({ fitting: 10, limitedBy: null });
    });
});
