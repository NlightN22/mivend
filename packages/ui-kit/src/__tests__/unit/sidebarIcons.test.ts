import { describe, it, expect } from 'vitest';
import { IconApps } from '@tabler/icons-vue';
import { sidebarIcon } from '../../components/MvAppSidebar/sidebar-icons';

const KEYS = [
    'dashboard',
    'customers',
    'documents',
    'orders',
    'proformaInvoices',
    'discounts',
    'customerClaim',
    'salesCorrection',
    'orderCorrection',
    'powerOfAttorney',
    'settlements',
    'planning',
    'salesPlans',
    'planKpis',
    'planTotals',
    'sliceSets',
    'planningModels',
    'salesChannels',
    'territories',
    'territoryCoverage',
    'territoryProductCoverage',
    'approvals',
    'team',
    'bulkOperations',
    'analytics',
    'changeJournal',
    'settings',
    'clientBase',
    'sites',
    'dataQuality',
    'commercialTerms',
    'rebates',
];

describe('sidebar icons', () => {
    it('gives every navigation key its own icon', () => {
        for (const key of KEYS) expect(sidebarIcon(key)).not.toBe(IconApps);
    });

    it('never reuses one icon for two keys', () => {
        expect(new Set(KEYS.map(sidebarIcon)).size).toBe(KEYS.length);
    });

    it('falls back to the generic icon for a missing or unknown key', () => {
        expect(sidebarIcon(undefined)).toBe(IconApps);
        expect(sidebarIcon('nope')).toBe(IconApps);
    });
});
