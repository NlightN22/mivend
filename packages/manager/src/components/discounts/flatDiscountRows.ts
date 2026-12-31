import { i18n } from '../../i18n';
import type { FlatDiscountPartner } from '../../api/flatDiscountReport';

export type FlatDiscountRow = {
    id: string;
    kind: 'partner' | 'line';
    name: string;
    partnerId: string | null;
    customer: string;
    percent: string;
    source: string;
    validFrom: string | null;
    lastOrderAt: string | null;
};

const tr = (key: string, named?: Record<string, unknown>): string =>
    named ? i18n.global.t(key, named) : i18n.global.t(key);
const percentLabel = (value: number): string => `${Number(value.toFixed(2))}%`;

// A partner row followed by its counterparties; the page is counted in partners, the rows are the display.
export function toFlatDiscountRows(partners: FlatDiscountPartner[]): FlatDiscountRow[] {
    return partners.flatMap(p => {
        const key = p.partnerId ?? 'none';
        const head: FlatDiscountRow = {
            id: `p:${key}`,
            kind: 'partner',
            name: p.partnerName ?? tr('discounts.flat.rows.noPartner'),
            partnerId: p.partnerId ?? null,
            customer: tr('discounts.flat.rows.counterparties', { count: p.counterpartyCount }),
            percent: tr('discounts.flat.rows.upTo', { percent: percentLabel(p.maxPercent) }),
            source: tr('discounts.flat.rows.discounts', { count: p.discountCount }),
            validFrom: null,
            lastOrderAt: p.lastOrderAt ?? null,
        };
        const lines = p.lines.map(
            (l): FlatDiscountRow => ({
                id: `l:${key}:${l.setupId}:${l.counterpartyId}`,
                kind: 'line',
                name: l.counterpartyName,
                partnerId: null,
                customer: '',
                percent: percentLabel(l.percent),
                source: tr('discounts.flat.rows.erpSetup', { number: l.documentNumber }),
                validFrom: String(l.validFrom),
                lastOrderAt: l.lastOrderAt ?? null,
            }),
        );
        const more = p.discountCount - p.lines.length;
        const tail: FlatDiscountRow[] =
            more > 0
                ? [
                      {
                          id: `m:${key}`,
                          kind: 'line',
                          name: tr('discounts.flat.rows.more', { count: more }),
                          partnerId: null,
                          customer: '',
                          percent: '',
                          source: '',
                          validFrom: null,
                          lastOrderAt: null,
                      },
                  ]
                : [];
        return [head, ...lines, ...tail];
    });
}
