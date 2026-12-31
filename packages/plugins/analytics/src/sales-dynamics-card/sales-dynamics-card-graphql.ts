import type { SalesDynamicsCard } from './sales-dynamics-card.service';

// An empty percent (no base) is null on the wire, never 0.
export function toGraphqlCard(card: SalesDynamicsCard, partiallyVisible = false): unknown {
    const change = (c: { amount: string; delta: string; percent: string }): object => ({
        ...c,
        percent: c.percent === '' ? null : c.percent,
    });
    return {
        ...card,
        partiallyVisible,
        currencies: card.currencies.map(c => ({
            ...c,
            tile: c.tile
                ? { ...c.tile, previous: change(c.tile.previous), yearAgo: change(c.tile.yearAgo) }
                : null,
        })),
    };
}
