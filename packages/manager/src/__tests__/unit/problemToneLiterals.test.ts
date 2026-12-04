import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = resolve(__dirname, '../..');
// Order problem code: a hand-set tone here would stop following the policy.
const GOVERNED =
    /(utils\/order[A-Za-z]*(Problems|Notes|Flags|Checks|Rows)\.ts|OrderLineStock[A-Za-z]*\.vue)$/;

function files(dir: string): string[] {
    return readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? files(path) : [path];
    });
}

describe('problem tones', () => {
    it('are never written by hand in order problem code', () => {
        const governed = files(SRC).filter(f => GOVERNED.test(f) && !f.includes('__tests__'));
        expect(governed.length).toBeGreaterThan(5);
        const offenders = governed.filter(f =>
            /tone:\s*'|tone="(danger|orange|warning)"|--el-color-danger/.test(
                readFileSync(f, 'utf8'),
            ),
        );
        expect(offenders).toEqual([]);
    });
});
