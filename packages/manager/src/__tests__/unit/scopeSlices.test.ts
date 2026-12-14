import { readdirSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, expect, it } from 'vitest';
import { inputOf, SIMPLE_SLICES } from '../../utils/scopeSlices';
import builder from '../../i18n/en/scopeBuilder';

// The plugin sources are read as text: the portal must not import server code.
const PLUGIN = resolve(__dirname, '../../../../plugins/commercial-scope/src');
const source = (file: string): string => readFileSync(resolve(PLUGIN, file), 'utf8');
const found = (text: string, pattern: RegExp): string[] => [
    ...new Set([...text.matchAll(pattern)].map(m => m[1])),
];

const sliceKeys = found(
    readdirSync(resolve(PLUGIN, 'slices'))
        .map(file => source(`slices/${file}`))
        .join('\n'),
    /(?:key: |text\(\s*)'((?:counterparty|partner|product|order)\.\w+)'/g,
);

describe('the builder covers the slice catalogue of the server', () => {
    it('every slice has a value input, so none needs a typed id', () => {
        expect(sliceKeys.length).toBeGreaterThan(15);
        expect(sliceKeys.filter(key => !inputOf(key))).toEqual([]);
    });

    it('every simple field is a catalogued slice', () => {
        const simple = Object.values(SIMPLE_SLICES).flat();
        expect(simple.filter(key => !sliceKeys.includes(key))).toEqual([]);
    });

    it('every reason code is translated', () => {
        const codes = found(source('scope-report.ts'), /'(SCOPE_REASON_\w+)'/g);
        expect(codes.length).toBeGreaterThan(0);
        expect(codes.filter(code => !(code in builder.reason))).toEqual([]);
    });

    it('every refusal a preview or check can give is translated', () => {
        const saveOnly = [
            'SCOPE_NOT_FOUND',
            'SCOPE_VERSION_CONFLICT',
            'SCOPE_FROZEN',
            'SCOPE_TOO_LARGE_TO_FREEZE',
            'SCOPE_OWNER_MISMATCH',
        ];
        const codes = found(source('scope-errors.ts'), /'(SCOPE_\w+)'/g).filter(
            code => !saveOnly.includes(code),
        );
        expect(codes.filter(code => !(code in builder.error))).toEqual([]);
    });
});
