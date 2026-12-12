import { beforeEach, describe, expect, it } from 'vitest';

import {
    PORTAL_READINESS,
    portalReadinessSql,
    readinessCaseSql,
} from '../../counterparty-readiness-filter';
import { PortalPartnerGate } from '../../portal-partner.gate';

const PARTNER = 'HAS_PARTNER(c)';

beforeEach(() => {
    new PortalPartnerGate().register({
        hasCurrentPartner: async () => true,
        currentPartnerSql: alias => `HAS_PARTNER(${alias})`,
        currentPartners: async () => new Map(),
    });
});

describe('portal readiness decision order', () => {
    it('lists every state in the CASE', () => {
        const sql = readinessCaseSql();
        for (const state of PORTAL_READINESS) expect(sql).toContain(`THEN '${state}'`);
    });

    it('no-partner needs usable contacts and never looks at the INN', () => {
        const sql = portalReadinessSql('no-partner');
        expect(sql).toContain(`NOT (${PARTNER})`);
        expect(sql).not.toContain('regexp_replace');
        expect(sql).not.toContain('d.id <> c.id');
    });

    it('missing-data is missing contacts, or a missing INN once the partner exists', () => {
        const sql = portalReadinessSql('missing-data');
        expect(sql).toMatch(/NOT \(.*\) OR \(HAS_PARTNER\(c\) AND NOT \(/s);
    });

    it('ready and duplicate both require the partner', () => {
        expect(portalReadinessSql('ready')).toContain(`(${PARTNER})`);
        expect(portalReadinessSql('inn-duplicate')).toContain(`(${PARTNER})`);
    });

    it('activated and inactive ignore the partner', () => {
        expect(portalReadinessSql('activated')).not.toContain(PARTNER);
        expect(portalReadinessSql('erp-inactive')).not.toContain(PARTNER);
    });

    it('rejects an unknown state', () => {
        expect(() => portalReadinessSql('bogus')).toThrow(/Unknown readiness/);
    });
});
