import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export type TableColumns = Map<string, Set<string>>;

const SKIP_DIRS = new Set(['node_modules', 'dist', '__tests__', 'migrations']);
const VENDURE_BASE = ['id', 'createdAt', 'updatedAt'];

export function sourceFiles(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
        if (SKIP_DIRS.has(name)) continue;
        const full = join(dir, name);
        if (statSync(full).isDirectory()) sourceFiles(full, out);
        else if (name.endsWith('.ts') && !name.endsWith('.test.ts')) out.push(full);
    }
    return out;
}

interface ParsedClass {
    table: string | null;
    parent: string | null;
    columns: string[];
}

const snake = (s: string): string => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
const COLUMN_DECORATOR = /^(?!Join)\w*(?:Col|Column)$/;
const RELATION_DECORATOR = /^(ManyToOne|OneToOne)$/;

function memberColumns(chunk: string, prop: string): string[] {
    const names = new Set([...chunk.matchAll(/@(\w+)/g)].map(m => m[1]));
    const out: string[] = [];
    if ([...names].some(n => COLUMN_DECORATOR.test(n))) {
        const renamed = /@(?!Join)\w*Col(?:umn)?\([^)]*?\bname:\s*'(\w+)'/.exec(chunk);
        out.push(renamed ? renamed[1] : prop);
    }
    if ([...names].some(n => RELATION_DECORATOR.test(n)) && !names.has('OneToMany')) {
        const named = /@JoinColumn\(\s*\{\s*name:\s*'(\w+)'/.exec(chunk);
        if (named) out.push(named[1]);
        else if (names.has('JoinColumn') || names.has('ManyToOne')) out.push(`${prop}Id`);
    }
    return out;
}

function parseClasses(source: string): Map<string, ParsedClass> {
    const result = new Map<string, ParsedClass>();
    const lines = source.split('\n');
    const header = /^(?:export\s+)?(?:abstract\s+)?class\s+(\w+)(?:\s+extends\s+(\w+))?/;
    for (let i = 0; i < lines.length; i++) {
        const m = header.exec(lines[i]);
        if (!m) continue;
        let end = i + 1;
        while (end < lines.length && lines[end] !== '}') end++;
        let top = i;
        while (top > 0 && lines[top - 1] !== '' && !/^(\}$|import |.*;$)/.test(lines[top - 1]))
            top--;
        const pre = lines.slice(top, i).join('\n');
        const entity = /@Entity\(\s*(?:'(\w+)'|\{\s*name:\s*'(\w+)')?/.exec(pre);
        const columns: string[] = [];
        let chunk = '';
        for (const line of lines.slice(i + 1, end)) {
            const p = /^ {4}(?:readonly\s+)?(\w+)[!?]?\s*(?::|=)/.exec(line);
            if (p) {
                columns.push(...memberColumns(chunk, p[1]));
                chunk = '';
            } else chunk += `${line}\n`;
        }
        const table = entity ? (entity[1] ?? entity[2] ?? snake(m[1])) : null;
        result.set(m[1], { table, parent: m[2] ?? null, columns });
    }
    return result;
}

export function loadEntityColumns(roots: string[]): TableColumns {
    const classes = new Map<string, ParsedClass>();
    for (const root of roots) {
        for (const file of sourceFiles(root)) {
            const source = readFileSync(file, 'utf8');
            if (!/Col(umn)?\b/.test(source)) continue;
            for (const [k, v] of parseClasses(source)) classes.set(k, v);
        }
    }
    const tables: TableColumns = new Map();
    for (const cls of classes.values()) {
        if (!cls.table) continue;
        const cols = new Set<string>();
        for (
            let c: ParsedClass | undefined = cls;
            c;
            c = c.parent ? classes.get(c.parent) : undefined
        ) {
            c.columns.forEach(x => cols.add(x));
            if (c.parent === 'VendureEntity') VENDURE_BASE.forEach(x => cols.add(x));
        }
        const prev = tables.get(cls.table);
        tables.set(cls.table, prev ? new Set([...prev, ...cols]) : cols);
    }
    return tables;
}
