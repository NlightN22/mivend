import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { freeFromSeedPartner, restoreToSeedPartner } from '../partner/free-seed-counterparty';

const CREATE = `mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id uuid } }`;
const TEMPLATES = `{ rebateTemplates { uuid kind } }`;
const SAVE = `mutation($i: SaveRebateAgreementDraftInput!) { saveRebateAgreementDraft(input: $i) { uuid } }`;
const REGISTER = `{ rebateAgreements(options: { take: 100 }) { items { partnerId } } }`;

const draft = (partnerUuid: string, templateUuid: string): Record<string, unknown> => ({
    partnerUuid,
    templateUuid,
    currency: 'RUB',
    periodFrom: '2027-01-01',
    periodTo: '2027-12-31',
    settlementInterval: 'quarter',
    metric: 'turnover',
    scale: [{ threshold: 100, ratePercent: 2 }],
});

let mixed: { id: string; uuid: string };
let hidden: { id: string; uuid: string };
let template: string;

// operator-a sees a-own (its branch) but not the branchless `none`; its partner scope is linked.
beforeAll(async () => {
    const director = await staffToken('director');
    await freeFromSeedPartner(director, ['a-own', 'none']);
    const make = async (key: 'a-own' | 'none', name: string): Promise<typeof mixed> => {
        const result = await admin<{ createPartner: typeof mixed }>(director, CREATE, {
            i: {
                counterpartyId: seed().counterparties[key],
                name,
                responsibleAdministratorId: seed().admins['manager-a'],
            },
        });
        expect(result.errors).toEqual([]);
        return result.data!.createPartner;
    };
    mixed = await make('a-own', 'Access rebate linked');
    hidden = await make('none', 'Access rebate hidden');
    const templates = await admin<{ rebateTemplates: Array<{ uuid: string; kind: string }> }>(
        await staffToken('superadmin'),
        TEMPLATES,
    );
    template = templates.data!.rebateTemplates.find(t => t.kind === 'agreement')!.uuid;
});

afterAll(async () => {
    await restoreToSeedPartner(
        await staffToken('director'),
        [mixed?.id, hidden?.id].filter(Boolean),
    );
});

describe('the operator creates a rebate agreement for a partner it reaches', () => {
    it('saves a draft for a partner linked to a counterparty it sees', async () => {
        const result = await admin(await staffToken('operator-a'), SAVE, {
            i: draft(mixed.uuid, template),
        });
        expect(result.errors).toEqual([]);
    });

    it('is refused for a partner it does not reach', async () => {
        const result = await admin(await staffToken('operator-a'), SAVE, {
            i: draft(hidden.uuid, template),
        });
        expect(result.errors.join()).toMatch(DENIED);
    });

    it('lists agreements of reached partners only', async () => {
        const result = await admin<{ rebateAgreements: { items: Array<{ partnerId: string }> } }>(
            await staffToken('operator-a'),
            REGISTER,
        );
        expect(result.errors).toEqual([]);
        const partners = result.data!.rebateAgreements.items.map(i => i.partnerId);
        expect(partners).toContain(mixed.id);
        expect(partners).not.toContain(hidden.id);
    });
});
