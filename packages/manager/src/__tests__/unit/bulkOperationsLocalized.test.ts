// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { setLocale } from '../../i18n';
import { localizeOperation } from '../../api/bulkOperations';
import type { BulkOperationInfo } from '../../api/bulkOperations';
import en from '../../i18n/en/bulkOperations';
import ru from '../../i18n/ru/bulkOperations';
import { OPERATION_UI } from '../../components/bulk-operations/operationUi';

const PLUGINS = join(__dirname, '../../../../plugins');

function serverOperationTypes(): string[] {
    const types: string[] = [];
    for (const plugin of readdirSync(PLUGINS)) {
        const src = join(PLUGINS, plugin, 'src');
        let files: string[] = [];
        try {
            files = readdirSync(src).filter(f => f.endsWith('.executor.ts'));
        } catch {
            continue;
        }
        for (const file of files) {
            const text = readFileSync(join(src, file), 'utf8');
            for (const m of text.matchAll(/export const \w+_OPERATION = '([^']+)'/g))
                types.push(m[1]);
        }
    }
    return types;
}

const operations = (
    messages: typeof en,
): Record<string, { title?: string; description?: string }> =>
    messages.operations as Record<string, { title?: string; description?: string }>;

afterEach(() => setLocale('en'));

describe('bulk operation catalog translations (#438)', () => {
    const types = serverOperationTypes();

    it('finds the server operation types', () => {
        expect(types.length).toBeGreaterThan(0);
        for (const type of Object.keys(OPERATION_UI)) expect(types, type).toContain(type);
    });

    it.each(['en', 'ru'] as const)(
        'every server operation has a %s title, description and area',
        lang => {
            const messages = lang === 'en' ? en : ru;
            for (const type of types) {
                const entry = operations(messages)[type];
                expect(entry?.title, `${lang} title ${type}`).toBeTruthy();
                expect(entry?.description, `${lang} description ${type}`).toBeTruthy();
            }
            expect(messages.areas.customers).toBeTruthy();
        },
    );

    it('translates by type and keeps the server text for an unknown type', async () => {
        const known: BulkOperationInfo = {
            type: 'counterparty-manager-remove',
            title: 'Remove manager',
            description: 'server text',
            area: 'customers',
            undoable: false,
            supportsMatching: false,
            maxRecords: 1,
        };
        await setLocale('ru');
        expect(localizeOperation(known).title).toBe(
            ru.operations['counterparty-manager-remove'].title,
        );
        expect(localizeOperation(known).area).toBe(ru.areas.customers);
        const unknown = { ...known, type: 'future-op', area: 'prices' };
        expect(localizeOperation(unknown)).toMatchObject({
            title: 'Remove manager',
            description: 'server text',
            area: 'prices',
        });
    });
});
