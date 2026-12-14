// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { counterpartyRegistryGuard } from '../../router/counterpartyRegistryGuard';
import { counterpartyListPath } from '../../utils/counterpartyRegistry';

const granted = new Set<string>();
vi.mock('../../stores/auth', () => ({
    useAuthStore: () => ({
        authStatus: 'authenticated',
        hasPermission: (p: string) => granted.has(p),
    }),
}));

async function open(url: string): Promise<string> {
    const blank = { render: () => null };
    const router: Router = createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/', component: blank },
            { path: '/partners', component: blank },
            { path: '/customers', component: blank, beforeEnter: counterpartyRegistryGuard },
        ],
    });
    await router.push(url);
    return router.currentRoute.value.fullPath;
}

beforeEach(() => granted.clear());

describe('counterparty registry entry', () => {
    it('opens the list only with the registry right', async () => {
        granted.add('ReadCounterpartyRegistry').add('ReadPartners');
        expect(await open('/customers?managerId=__unassigned__')).toBe(
            '/customers?managerId=__unassigned__',
        );
    });

    it('sends a partner reader to partners, keeping the unassigned view', async () => {
        granted.add('ReadPartners').add('ReadCustomer');
        expect(await open('/customers')).toBe('/partners');
        expect(await open('/customers?search=x')).toBe('/partners');
        expect(await open('/customers?managerId=__unassigned__')).toMatch(/^\/partners\?pfilters=/);
    });

    it('sends everybody else to the dashboard', async () => {
        granted.add('ReadCustomer');
        expect(await open('/customers')).toBe('/');
    });

    it('names the list a breadcrumb may lead to', () => {
        const path = (...rights: string[]): string | undefined =>
            counterpartyListPath(p => rights.includes(p));
        expect(path('ReadCounterpartyRegistry', 'ReadPartners')).toBe('/customers');
        expect(path('ReadPartners')).toBe('/partners');
        expect(path('ReadCustomer')).toBeUndefined();
    });
});
