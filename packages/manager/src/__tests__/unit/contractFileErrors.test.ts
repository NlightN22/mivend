import { describe, expect, it } from 'vitest';
import { AdminApiError } from '../../api/client';
import { CONTRACT_FILE_ERROR_KEYS, contractFileErrorMessage } from '../../api/contractFileErrors';
import en from '../../i18n/en/customers';
import ru from '../../i18n/ru/customers';

function lookup(tree: unknown, key: string): unknown {
    return key
        .split('.')
        .slice(1)
        .reduce<unknown>(
            (node, part) => (node as Record<string, unknown> | undefined)?.[part],
            tree,
        );
}

describe('contractFileErrorMessage', () => {
    it('has every key in both languages', () => {
        for (const key of CONTRACT_FILE_ERROR_KEYS) {
            expect(typeof lookup(en, key), key).toBe('string');
            expect(typeof lookup(ru, key), key).toBe('string');
        }
    });

    it('translates a known code', () => {
        const e = new AdminApiError('Not found', { code: 'CONTRACT_FILE_NOT_FOUND' });
        expect(contractFileErrorMessage(e, (key, params) => `t:${key}:${params.limitMb}`)).toBe(
            't:customers.contracts.errors.fileNotFound:0',
        );
    });

    it('uses the text without a number when the limit is missing', () => {
        const e = new AdminApiError('x', { code: 'CONTRACT_FILE_TOO_LARGE' });
        expect(contractFileErrorMessage(e, key => key)).toBe(
            'customers.contracts.errors.tooLargeNoLimit',
        );
    });

    it('passes the server limit in megabytes to the text', () => {
        const e = new AdminApiError('x', {
            code: 'CONTRACT_FILE_TOO_LARGE',
            maxBytes: 5 * 1024 * 1024,
        });
        expect(contractFileErrorMessage(e, (_key, params) => String(params.limitMb))).toBe('5');
    });

    it('does not hand-write the size limit in the texts', () => {
        for (const tree of [en, ru]) {
            const text = String(lookup(tree, 'customers.contracts.errors.tooLarge'));
            expect(text).toContain('{limitMb}');
            expect(text).not.toMatch(/\d+\s*(MB|МБ)/);
        }
    });

    it('keeps the server text for an unknown code', () => {
        const e = new AdminApiError('Something else', { code: 'NEW_CODE' });
        expect(contractFileErrorMessage(e, key => key)).toBe('Something else');
    });

    it('keeps the text of an error without a code', () => {
        expect(contractFileErrorMessage(new Error('Network down'), key => key)).toBe(
            'Network down',
        );
    });
});
