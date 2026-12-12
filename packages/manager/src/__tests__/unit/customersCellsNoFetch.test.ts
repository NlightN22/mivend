import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(__dirname, '../../components/customers');
const cells = readdirSync(dir).filter(f => /^Customer.*Cell\.vue$/.test(f));

describe('customers list row cells', () => {
    it('finds the cell components', () => {
        expect(cells).toEqual(
            expect.arrayContaining([
                'CustomerCreditCell.vue',
                'CustomerDiscountsCell.vue',
                'CustomerPartnerCell.vue',
            ]),
        );
    });

    it.each(cells)(
        '%s imports no composable, store or api module that could fetch per row',
        file => {
            const source = readFileSync(join(dir, file), 'utf8');
            expect(source).not.toMatch(/from\s+'(\.\.\/)+(composables|stores|api)\//);
        },
    );
});
