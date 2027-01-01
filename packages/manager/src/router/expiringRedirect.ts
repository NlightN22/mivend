import type { LocationQuery, RouteLocationRaw } from 'vue-router';

const HORIZON_DAYS = 30;

const isoDay = (date: Date): string => date.toISOString().slice(0, 10);

// The old worklist link opens the register with the term filter preset and the soonest end first.
export function expiringRedirect(to: { query: LocationQuery }, now = new Date()): RouteLocationRaw {
    const horizon = new Date(now);
    horizon.setUTCDate(horizon.getUTCDate() + HORIZON_DAYS);
    return {
        path: '/contracts',
        query: {
            ...to.query,
            filters: `validTo:before:${isoDay(horizon)}`,
            sortField: 'validTo',
            sortDir: 'ASC',
        },
    };
}
