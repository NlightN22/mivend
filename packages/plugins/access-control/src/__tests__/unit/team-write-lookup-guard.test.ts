import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';

const plugins = join(__dirname, '../../../..');

// Files whose lookup precedes a write: the hierarchy never grants a write on an order or a customer (#522).
const WRITE_LOOKUPS = [
    'reservation/src/order-cancel-entry.service.ts',
    'reservation/src/order-delivery-edit.service.ts',
    'reservation/src/order-line-edit.service.ts',
    'reservation/src/order-contract.service.ts',
    'acquiring/src/payment-received.service.ts',
    'acquiring/src/proforma-invoice-request.resolver.ts',
    'external-approvals/src/resend/approval-resend.service.ts',
    'external-approvals/src/prepayment/prepayment-approval.service.ts',
    'erp-order/src/draft-order-delivery.service.ts',
    'counterparty/src/counterparty-manager-reassign.executor.ts',
    'counterparty/src/counterparty-manager-remove.executor.ts',
    'counterparty/src/counterparty-bulk-targets.ts',
];

describe('a write lookup never asks for the reporting team (#522)', () => {
    it.each(WRITE_LOOKUPS)('%s uses the default clause', file => {
        const source = readFileSync(join(plugins, file), 'utf8');
        expect(source).not.toMatch(/buildReadableOrdersQuery|withTeam|teamManagerIds/);
        expect(source).not.toMatch(/findOneVisible\([^)]*,\s*true\)/);
        expect(source).not.toMatch(/applyCounterpartyVisibilityScope\([^)]*,\s*true\)/);
    });
});
