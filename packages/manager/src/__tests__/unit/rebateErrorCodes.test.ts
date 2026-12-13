import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../i18n/en/partnerRebate';
import ru from '../../i18n/ru/partnerRebate';

const SERVER = resolve(__dirname, '../../../../plugins/rebate/src/rebate-agreement.service.ts');

// The screen must say something specific for every refusal the server can give.
function serverCodes(): string[] {
    const source = readFileSync(SERVER, 'utf8');
    const union = /readonly code:([\s\S]*?),\s*readonly issues/.exec(source)?.[1] ?? '';
    return [...union.matchAll(/'([A-Z_]+)'/g)].map(m => m[1]);
}

describe('rebate error codes', () => {
    it('reads the code list of the server', () => {
        expect(serverCodes()).toContain('OVERLAP');
        expect(serverCodes().length).toBeGreaterThan(8);
    });

    it.each([
        ['en', en],
        ['ru', ru],
    ])('has a %s text for every server code', (_name, texts) => {
        for (const code of serverCodes()) expect(Object.keys(texts.errors), code).toContain(code);
    });
});
