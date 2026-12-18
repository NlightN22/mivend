import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../i18n/en/partners';
import ru from '../../i18n/ru/partners';

const dir = resolve(__dirname, '../../components/partners/credit');
const keys = readdirSync(dir).flatMap(file =>
    [...readFileSync(resolve(dir, file), 'utf8').matchAll(/\bt\(\s*'(partners\.[\w.]+)'/g)].map(
        match => match[1],
    ),
);

const lookup = (messages: unknown, key: string): unknown =>
    key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], {
        ...(messages as object),
        partners: (messages as { partners?: unknown }).partners ?? messages,
    });

describe('partner credit dialog texts', () => {
    it.each([
        ['en', en],
        ['ru', ru],
    ])('has every key the credit components use in %s', (_, messages) => {
        expect(keys.length).toBeGreaterThan(30);
        expect(keys.filter(key => typeof lookup(messages, key) !== 'string')).toEqual([]);
    });
});
