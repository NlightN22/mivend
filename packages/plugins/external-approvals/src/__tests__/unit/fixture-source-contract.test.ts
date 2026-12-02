import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = join(__dirname, '..', 'fixtures');
const contractDir = join(__dirname, '..', '..', 'request-contract');
const schemas = [dir, contractDir].flatMap(d =>
    readdirSync(d)
        .filter(name => name.endsWith('.schema.json'))
        .map(name => join(d, name)),
);

describe('contract fixtures', () => {
    it('finds the published-contract fixtures', () => {
        expect(schemas).toHaveLength(5);
    });

    it.each(schemas)('%s names the published file and the hash it was derived from', name => {
        const schema = JSON.parse(readFileSync(name, 'utf8')) as {
            'x-source-contract'?: { file?: unknown; sha256?: unknown };
        };
        const header = schema['x-source-contract'];
        expect(typeof header?.file === 'string' && header.file.length > 0).toBe(true);
        expect(header?.sha256).toMatch(/^[0-9a-f]{64}$/);
    });
});
