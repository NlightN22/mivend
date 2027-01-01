import { describe, expect, it } from 'vitest';
import { CheckRegistry } from '@mivend/plugin-checks';
import type { OrderCheckSubject } from '@mivend/plugin-reservation';

import {
    CONTRACT_SIGNED_COPY_REQUIRED,
    evaluateContractSignedCopy,
} from '../../order-checks/contract-signed-copy.check';
import type { OrderCheckData } from '../../order-checks/order-check-data';
import type { OrderCheckDataService } from '../../order-checks/order-check-data.service';
import { OrderCheckProvidersRegistrar } from '../../order-checks/order-check-providers.registrar';

const subject = {} as OrderCheckSubject;
const data = (verified: boolean | null): OrderCheckData =>
    ({ orderContractErpId: 'c-1', orderContractSignedCopyVerified: verified }) as OrderCheckData;

describe('contract.signed-copy-required', () => {
    it('flags a contract without a confirmed signed copy, and only that', () => {
        expect(evaluateContractSignedCopy(subject, data(false))).toMatchObject([
            {
                severity: 'error',
                facts: { reason: 'no-verified-signed-copy', contractErpId: 'c-1' },
            },
        ]);
        expect(evaluateContractSignedCopy(subject, data(true))).toEqual([]);
        expect(evaluateContractSignedCopy(subject, data(null))).toEqual([]);
    });

    it('is off at every stage until a policy turns it on, and holds only the manager stages when on', () => {
        const registry = new CheckRegistry();
        new OrderCheckProvidersRegistrar(registry, {} as OrderCheckDataService).onModuleInit();
        const check = registry.getCheck(CONTRACT_SIGNED_COPY_REQUIRED)!;
        expect(check.stages.map(s => registry.defaultEnabled(check, s))).toEqual([
            false,
            false,
            false,
            false,
        ]);
        expect(
            Object.fromEntries(check.stages.map(s => [s, registry.defaultConsequence(check, s)])),
        ).toEqual({
            checkout: 'warn',
            'pre-reserve': 'hold',
            'pre-send-to-erp': 'hold',
            'on-edit': 'warn',
        });
    });
});
