import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../i18n/en/rebatePages';
import ru from '../../i18n/ru/rebatePages';

const SERVER = resolve(__dirname, '../../../../plugins/rebate/src/rebate-review-error.ts');

function serverCodes(): string[] {
    const source = readFileSync(SERVER, 'utf8');
    return [...source.matchAll(/'([A-Z_]+)'/g)].map(m => m[1]);
}

describe('settlement review error codes', () => {
    it('reads the code list of the server', () => {
        expect(serverCodes()).toContain('RECOVERY_FIXED');
    });

    it.each([
        ['en', en],
        ['ru', ru],
    ])('has a %s text for every server code', (_name, texts) => {
        for (const code of serverCodes())
            expect(Object.keys(texts.review.errors), code).toContain(code);
    });

    it.each([
        ['en', en],
        ['ru', ru],
    ])('names both settlement kinds in %s', (_name, texts) => {
        expect(Object.keys(texts.settlement.kinds)).toEqual(['regular', 'recovery']);
    });
});
