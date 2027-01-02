import { SEED_LOCATION } from './seed-location';

export interface PartnerSeedCounterparty {
    erpId: string;
    shortName: string;
    inn: string | null;
}

const cp = (key: string, shortName: string, inn: string | null): PartnerSeedCounterparty => ({
    erpId: `e2e-cnt-ptn-${key}`,
    shortName,
    inn,
});

export const PARTNER_ALPHA = {
    name: 'E2E Partner Alpha',
    counterparties: [
        cp('a1', 'E2E Partner Alpha One', '7710000001'),
        cp('a2', 'E2E Partner Alpha Two', '7710000002'),
    ],
};
export const PARTNER_UNMANAGED = {
    name: 'E2E Partner Unmanaged',
    counterparties: [cp('u1', 'E2E Partner Unmanaged One', '7710000003')],
};
export const PARTNER_OVERLAP_A = {
    name: 'E2E Partner Overlap A',
    counterparties: [cp('oa', 'E2E Partner Overlap One', '7710000004')],
};
export const PARTNER_OVERLAP_B = {
    name: 'E2E Partner Overlap B',
    counterparties: [cp('ob', 'E2E Partner Overlap Two', '77 10-000004')],
};
export const OVERLAP_TAX_ID = '7710000004';
export const PARTNER_EDITABLE = {
    name: 'E2E Partner Editable',
    counterparties: [cp('e1', 'E2E Partner Editable One', '7710000005')],
};
// Five partners of one counterparty each for the planning-hierarchy group; the group puts them into its own territories.
export const HIERARCHY_PARTNERS = [1, 2, 3, 4, 5].map(n => ({
    name: `E2E Hierarchy Partner ${n}`,
    counterparties: [cp(`ph${n}`, `E2E Hierarchy Partner ${n} One`, `771000010${n}`)],
}));
// One partner per territory spec: a partner sits in one primary territory for good, so the specs never share one.
export const TERRITORY_PARTNERS = {
    members: {
        name: 'E2E Territory Members Partner',
        counterparties: [cp('tm', 'E2E Territory Members One', '7710000201')],
    },
    split: {
        name: 'E2E Territory Split Partner',
        counterparties: [cp('ts', 'E2E Territory Split One', '7710000202')],
    },
    composition: {
        name: 'E2E Territory Composition Partner',
        counterparties: [cp('tc', 'E2E Territory Composition One', '7710000203')],
    },
};
export const SITE_OWNER = cp('so', 'E2E Partner Site Owner', '7710000006');
export const TAX_DEFECT_SHORT = cp('td1', 'E2E Taxdefect Short', '77100');
export const TAX_DEFECT_REPEAT = cp('td2', 'E2E Taxdefect Repeat', '1111111111');

export const SITE_OK = {
    erpId: 'e2e-tp-ptn-ok',
    name: 'E2E Partner Site Ok',
    address: 'Alpha Street 1',
};
export const SITE_NO_ADDRESS = {
    erpId: 'e2e-tp-ptn-noaddr',
    name: 'AAA E2E Partner Site No Address',
};
export const SITE_NO_LOCATION = {
    erpId: 'e2e-tp-ptn-noloc',
    name: 'AAA E2E Partner Site No Coordinates',
    address: 'Alpha Street 2',
};
export const SITE_FOREIGN = {
    erpId: 'e2e-tp-ptn-foreign',
    name: 'E2E Partner Foreign Site',
    address: 'Foreign Street 3',
};

export function partnerCounterpartyRecord(who: PartnerSeedCounterparty): {
    type: 'counterparty';
    data: Record<string, unknown>;
} {
    return {
        type: 'counterparty',
        data: {
            erpId: who.erpId,
            legalName: `${who.shortName} LLC`,
            shortName: who.shortName,
            inn: who.inn,
            phone: '+7 900 000-02-00',
            officialEmail: `${who.erpId}@test.example`,
            creditLimit: 10000,
            creditBalance: 0,
            paymentDelayDays: 7,
            priceType: 'WHOLESALE',
            isActive: true,
            departmentId: 'dept-sales',
        },
    };
}

function site(
    owner: PartnerSeedCounterparty,
    s: { erpId: string; name: string; address?: string },
    located: boolean,
): { type: 'tradingPoint'; data: Record<string, unknown> } {
    return {
        type: 'tradingPoint',
        data: {
            erpId: s.erpId,
            counterpartyErpId: owner.erpId,
            name: s.name,
            address: s.address ?? '',
            ...(located ? SEED_LOCATION : {}),
            isActive: true,
        },
    };
}

const everyone = [
    ...PARTNER_ALPHA.counterparties,
    ...PARTNER_UNMANAGED.counterparties,
    ...PARTNER_OVERLAP_A.counterparties,
    ...PARTNER_OVERLAP_B.counterparties,
    ...PARTNER_EDITABLE.counterparties,
    ...HIERARCHY_PARTNERS.flatMap(p => p.counterparties),
    ...Object.values(TERRITORY_PARTNERS).flatMap(p => p.counterparties),
    SITE_OWNER,
    TAX_DEFECT_SHORT,
    TAX_DEFECT_REPEAT,
];

// The empty-tax-id defect comes from the INN seed (INN_MISSING); partners themselves are made in seed-partners-run.
export const partnerSeedRecords = [
    ...everyone.map(partnerCounterpartyRecord),
    site(PARTNER_ALPHA.counterparties[0], SITE_OK, true),
    site(PARTNER_ALPHA.counterparties[0], SITE_NO_ADDRESS, false),
    site(PARTNER_ALPHA.counterparties[1], SITE_NO_LOCATION, false),
    site(SITE_OWNER, SITE_FOREIGN, true),
];

// A group with no counterparties, so turning the sync on for it can never create a partner.
export const SYNC_EMPTY_GROUP = { erpId: 'e2e-grp-sync-empty', name: 'E2E Sync Group Empty' };
