import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..', '..');

function sources(dir: string): string[] {
    return readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sources(path);
        return name.endsWith('.ts') ? [path] : [];
    });
}

describe('constructor injection tokens', () => {
    it('are never imported type-only, which erases the Nest token at runtime', () => {
        const offenders: string[] = [];
        for (const file of sources(SRC)) {
            const text = readFileSync(file, 'utf8');
            if (!text.includes('@Injectable')) continue;
            const ctor = (/constructor\(([\s\S]*?)\)\s*\{/.exec(text)?.[1] ?? '').replace(
                /@Inject\([^)]*\)[^,]*/g,
                '',
            );
            for (const m of text.matchAll(/^import type \{([^}]+)\}/gm)) {
                for (const name of m[1].split(',').map(s => s.trim())) {
                    if (name && new RegExp(`:\\s*${name}\\b`).test(ctor))
                        offenders.push(`${file}: ${name}`);
                }
            }
        }
        expect(offenders).toEqual([]);
    });
});
