import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../i18n/en/rebateProgram';
import ru from '../../i18n/ru/rebateProgram';

const PLUGIN = resolve(__dirname, '../../../../plugins/rebate/src');
const read = (file: string): string => readFileSync(resolve(PLUGIN, file), 'utf8');

const serverCodes = (): string[] => {
    const union = /export type RebateProgramErrorCode =([\s\S]*?);/.exec(
        read('rebate-program-error.ts'),
    )?.[1];
    return [...(union ?? '').matchAll(/'([A-Z_]+)'/g)].map(m => m[1]);
};

const serverIssues = (): string[] => {
    const validate = read('rebate-program-validate.ts');
    const union = /export type ProgramIssue =([\s\S]*?);/.exec(validate)?.[1] ?? '';
    return [...union.matchAll(/'([A-Z_]+)'/g)].map(m => m[1]);
};

describe('rebate program texts', () => {
    it('reads the server code lists', () => {
        expect(serverCodes()).toContain('OUT_OF_SCOPE');
        expect(serverIssues()).toContain('BUDGET_POLICY_NOT_ALLOWED');
    });

    it.each([
        ['en', en],
        ['ru', ru],
    ])('has a %s text for every server code and program issue', (_name, texts) => {
        for (const code of serverCodes()) expect(Object.keys(texts.errors), code).toContain(code);
        for (const code of serverIssues()) expect(Object.keys(texts.issues), code).toContain(code);
    });

    it('keeps the two languages on the same keys', () => {
        const keys = (o: object, prefix = ''): string[] =>
            Object.entries(o).flatMap(([k, v]) =>
                typeof v === 'object' ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
            );
        expect(keys(ru).sort()).toEqual(keys(en).sort());
    });
});
