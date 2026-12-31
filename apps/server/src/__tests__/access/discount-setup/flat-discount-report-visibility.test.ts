import { expect, it } from 'vitest';

import { admin, staffToken } from '../harness/actors';
import { SETUPS, VISIBLE_SETUPS, type SetupKey } from '../seed/discount-setup-seed';
import { counterpartyName, type ActorKey } from '../seed/fixture-plan';

const REPORT = `{ flatDiscountReport(options: { take: 100 }) { totalItems items {
    partnerId counterpartyCount discountCount lines { counterpartyName percent documentNumber } } } }`;
const ACTORS = Object.keys(VISIBLE_SETUPS) as ActorKey[];

type Report = {
    items: { counterpartyCount: number; lines: { counterpartyName: string; percent: number }[] }[];
};

async function names(actor: ActorKey): Promise<string[]> {
    const res = await admin<{ flatDiscountReport: Report }>(await staffToken(actor), REPORT);
    expect(res.errors).toEqual([]);
    const items = res.data!.flatDiscountReport.items;
    for (const item of items)
        expect(item.counterpartyCount).toBe(new Set(item.lines.map(l => l.counterpartyName)).size);
    return items.flatMap(i => i.lines.map(l => l.counterpartyName)).sort();
}

// Setups that name a counterparty and are open-ended and unconditional; the ones for everyone are not in the report.
const flat = (key: SetupKey): boolean =>
    SETUPS[key].recipients.some(Boolean) && SETUPS[key].percent > 0;

for (const actor of ACTORS) {
    it(`${actor} gets flat discounts only of counterparties of its scope`, async () => {
        const allowed = new Set(
            (Object.keys(SETUPS) as SetupKey[])
                .filter(k => flat(k) && VISIBLE_SETUPS[actor].includes(k))
                .flatMap(k => SETUPS[k].recipients.filter(Boolean))
                .map(r => counterpartyName(r as Exclude<typeof r, ''>)),
        );
        const seen = await names(actor);
        for (const name of seen) expect(allowed.has(name), `${actor} saw ${name}`).toBe(true);
    });
}

it('manager-a sees its own counterparty and never the other branch', async () => {
    const seen = await names('manager-a');
    expect(seen).toContain(counterpartyName('a-own'));
    expect(JSON.stringify(seen)).not.toContain(counterpartyName('b-own'));
});

it('head-default sees no flat discount: only the ones for everyone are in its scope', async () => {
    expect(await names('head-default')).toEqual([]);
});

it('the director sees every counterparty named by a flat discount', async () => {
    const seen = await names('director');
    for (const key of ['a-own', 'b-own', 'none'] as const) {
        expect(seen).toContain(counterpartyName(key));
    }
});
