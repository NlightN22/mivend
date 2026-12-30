import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../../../../..');

// Every REST controller needs a key guard and flag gate; new ones must be listed here with a reason.
// Portal downloads marked session are authorized per row by the caller's Vendure session, not a key.
const ALLOW_LIST: Record<string, { reason: string; session?: true }> = {
    'packages/plugins/documents/src/document-pdf.controller.ts': {
        reason: 'Vendure session + DocumentPdfAccessService scope check; 404 for guest/hidden/missing',
        session: true,
    },
    'packages/plugins/counterparty/src/contract-file/contract-file.controller.ts': {
        reason: 'Vendure session + ContractFileReadService scope check; 404 for guest/hidden/missing',
        session: true,
    },
    'packages/plugins/documents/src/contract-forms/contract-document.controller.ts': {
        reason: 'Vendure session + ReadCounterparty and contract visibility in ContractDocumentService; 404 for guest/hidden/missing',
        session: true,
    },
    'packages/plugins/price-entry/src/special-terms-form/special-terms-form.controller.ts': {
        reason: 'Vendure session + RequestDiscountGrantApproval and visibility of the terms in the service; 404 for guest/hidden/missing',
        session: true,
    },
    'packages/plugins/rebate/src/documents/rebate-agreement-document.controller.ts': {
        reason: 'Vendure session + ReadRebate and partner scope check in the service; 404 for guest/hidden/missing',
        session: true,
    },
    'packages/plugins/sync/src/erp-callback.controller.ts': {
        reason: 'ErpCallbackApiKeyGuard + ERP_CALLBACK_ENABLED gate in sync.plugin.ts',
    },
    'packages/plugins/sync/src/erp-order-status.controller.ts': {
        reason: 'ErpCallbackApiKeyGuard + ERP_CALLBACK_ENABLED gate in sync.plugin.ts',
    },
    'packages/plugins/erp-integration/src/kafka-status.controller.ts': {
        reason: 'KafkaStatusApiKeyGuard + ERP_CALLBACK_ENABLED gate in erp-integration.plugin.ts',
    },
};

function walk(dir: string, out: string[]): string[] {
    for (const name of readdirSync(dir)) {
        if (name === 'node_modules' || name === 'dist' || name === '__tests__') continue;
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full, out);
        else if (name.endsWith('.ts') && !name.endsWith('.test.ts')) out.push(full);
    }
    return out;
}

describe('REST controllers', () => {
    const files = [...walk(join(ROOT, 'packages'), []), ...walk(join(ROOT, 'apps'), [])];
    const withController = files
        .filter(f => /@Controller\(/.test(readFileSync(f, 'utf8')))
        .map(f => relative(ROOT, f));

    it('are all on the explicit allow-list', () => {
        expect(withController.filter(f => !(f in ALLOW_LIST)).sort()).toEqual([]);
    });

    it('allow-list has no stale entries', () => {
        expect(Object.keys(ALLOW_LIST).filter(f => !withController.includes(f))).toEqual([]);
    });

    it('every allow-listed controller declares a guard', () => {
        for (const [f, entry] of Object.entries(ALLOW_LIST)) {
            expect(readFileSync(join(ROOT, f), 'utf8'), f).toMatch(
                entry.session ? /@Allow\(/ : /@UseGuards\(/,
            );
        }
    });
});
