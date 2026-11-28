import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = join(__dirname, '..', 'fixtures');
const schemas = readdirSync(dir).filter(name => name.endsWith('.schema.json'));

describe('contract fixtures', () => {
    it('finds the three published-contract fixtures', () => {
        expect(schemas).toHaveLength(3);
    });

    it.each(schemas)('%s names the published file and the hash it was derived from', name => {
        const schema = JSON.parse(readFileSync(join(dir, name), 'utf8')) as {
            'x-source-contract'?: { file?: unknown; sha256?: unknown };
        };
        const header = schema['x-source-contract'];
        expect(typeof header?.file === 'string' && header.file.length > 0).toBe(true);
        expect(header?.sha256).toMatch(/^[0-9a-f]{64}$/);
    });
});
