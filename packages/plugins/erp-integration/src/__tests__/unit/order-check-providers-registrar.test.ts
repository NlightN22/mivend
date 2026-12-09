import { describe, expect, it } from 'vitest';
import { CheckRegistry } from '@mivend/plugin-checks';

import { CONTRACT_WITH_STORAGE_ORGANIZATION } from '../../order-checks/contract-with-storage-organization.check';
import type { OrderCheckDataService } from '../../order-checks/order-check-data.service';
import { OrderCheckProvidersRegistrar } from '../../order-checks/order-check-providers.registrar';
import { ORGANIZATION_STOCK } from '../../order-checks/organization-stock.check';

describe('OrderCheckProvidersRegistrar defaults', () => {
    const registry = new CheckRegistry();
    new OrderCheckProvidersRegistrar(registry, {} as OrderCheckDataService).onModuleInit();
    const consequences = (code: string): string[] => {
        const check = registry.getCheck(code)!;
        return check.stages.map(stage => registry.defaultConsequence(check, stage));
    };

    it('holds a missing contract at the manager stages only', () => {
        const check = registry.getCheck(CONTRACT_WITH_STORAGE_ORGANIZATION)!;
        expect(
            Object.fromEntries(check.stages.map(s => [s, registry.defaultConsequence(check, s)])),
        ).toEqual({
            checkout: 'warn',
            'pre-reserve': 'hold',
            'pre-send-to-erp': 'hold',
            'on-edit': 'warn',
        });
    });

    it('keeps the organization stock check a warning at every stage', () => {
        expect(new Set(consequences(ORGANIZATION_STOCK))).toEqual(new Set(['warn']));
    });
});
