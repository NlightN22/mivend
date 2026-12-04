import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOTS = [
    resolve(__dirname, '../../../src'),
    resolve(__dirname, '../../../../storefront/src'),
];

function graphqlFiles(dir: string): string[] {
    return readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        if (name === 'node_modules' || name === 'generated') return [];
        if (statSync(path).isDirectory()) return graphqlFiles(path);
        return name.endsWith('.graphql') ? [path] : [];
    });
}

// The selection of a field: from its first "{" to the matching "}".
function selectionAfter(source: string, from: number): string {
    const open = source.indexOf('{', source.indexOf(')', from));
    let depth = 0;
    for (let i = open; i < source.length; i += 1) {
        if (source[i] === '{') depth += 1;
        if (source[i] === '}' && --depth === 0) return source.slice(open, i + 1);
    }
    return source.slice(open);
}

// Every value of every facet in one request stalled the production admin server; use the facet value picker.
describe('no facet directory with nested values', () => {
    it('never selects "values" under a "facets(...)" list', () => {
        const offenders = ROOTS.flatMap(graphqlFiles).filter(file => {
            const source = readFileSync(file, 'utf8').replace(/#.*$/gm, '');
            return [...source.matchAll(/\bfacets\s*\(/g)].some(match =>
                /\bvalues\b\s*[({]/.test(selectionAfter(source, match.index)),
            );
        });
        expect(offenders).toEqual([]);
    });
});
