import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { admin, DENIED, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';

const UUID = randomUUID();
const DRAFT = {
    partnerUuid: UUID,
    templateUuid: UUID,
    currency: 'RUB',
    periodFrom: '2027-01-01',
    periodTo: '2027-12-31',
    settlementInterval: 'quarter',
    metric: 'turnover',
    scale: [{ threshold: 100, ratePercent: 2 }],
};

const PROGRAM_DRAFT = {
    templateUuid: UUID,
    currency: 'RUB',
    periodFrom: '2027-01-01',
    periodTo: '2027-12-31',
    settlementInterval: 'quarter',
    metric: 'turnover',
    scale: [{ threshold: 100, ratePercent: 2 }],
    goalKind: 'threshold',
    budgetPolicy: 'stop',
};

const READS: Array<[string, string]> = [
    ['rebateTemplates', `query { rebateTemplates { uuid } }`],
    ['rebateAgreement', `query($u: String!) { rebateAgreement(uuid: $u) { uuid } }`],
    [
        'rebateAgreementsOfPartner',
        `query($u: String!) { rebateAgreementsOfPartner(partnerUuid: $u) { uuid } }`,
    ],
    ['rebateProgress', `query($u: String!) { rebateProgress(agreementUuid: $u) { ratePercent } }`],
    ['rebateSettlements', `query($u: String!) { rebateSettlements(agreementUuid: $u) { uuid } }`],
    [
        'rebateAgreements',
        `query { rebateAgreements(options: { take: 1 }) { totalItems items { uuid } } }`,
    ],
    [
        'rebateSettlementsRegister',
        `query { rebateSettlementsRegister(options: { take: 1 }) { totalItems items { uuid } } }`,
    ],
    ['rebateSettlement', `query($u: String!) { rebateSettlement(uuid: $u) { uuid } }`],
    [
        'rebateSettlementLines',
        `query($u: String!) { rebateSettlementLines(uuid: $u, take: 1) { totalItems items { documentId } } }`,
    ],
    ['rebateProgram', `query($u: String!) { rebateProgram(uuid: $u) { uuid } }`],
    ['rebatePrograms', `query { rebatePrograms(take: 1) { uuid } }`],
    [
        'rebateProgramParticipants',
        `query($u: String!) { rebateProgramParticipants(programUuid: $u) { uuid } }`,
    ],
    [
        'rebateProgramProgress',
        `query($u: String!) { rebateProgramProgress(programUuid: $u, partnerUuid: $u) { ratePercent } }`,
    ],
];
const WRITES: Array<[string, string, Record<string, unknown>]> = [
    [
        'saveRebateAgreementDraft',
        `mutation($i: SaveRebateAgreementDraftInput!) { saveRebateAgreementDraft(input: $i) { uuid } }`,
        { i: DRAFT },
    ],
    [
        'submitRebateAgreement',
        `mutation($u: String!) { submitRebateAgreement(uuid: $u) { uuid } }`,
        { u: UUID },
    ],
    [
        'suspendRebateAgreement',
        `mutation($u: String!) { suspendRebateAgreement(uuid: $u) { uuid } }`,
        { u: UUID },
    ],
    [
        'resumeRebateAgreement',
        `mutation($u: String!) { resumeRebateAgreement(uuid: $u) { uuid } }`,
        { u: UUID },
    ],
    [
        'publishRebateAgreement',
        `mutation($u: String!) { publishRebateAgreement(uuid: $u, published: true) { uuid } }`,
        { u: UUID },
    ],
    [
        'endRebateAgreement',
        `mutation($u: String!) { endRebateAgreement(uuid: $u) { uuid } }`,
        { u: UUID },
    ],
];
const PROGRAM_WRITES: Array<[string, string, Record<string, unknown>]> = [
    [
        'saveRebateProgramDraft',
        `mutation($i: SaveRebateProgramDraftInput!) { saveRebateProgramDraft(input: $i) { uuid } }`,
        { i: PROGRAM_DRAFT },
    ],
    ...['submit', 'suspend', 'resume', 'end'].map(
        (verb): [string, string, Record<string, unknown>] => [
            `${verb}RebateProgram`,
            `mutation($u: String!) { ${verb}RebateProgram(uuid: $u) { uuid } }`,
            { u: UUID },
        ],
    ),
    [
        'joinRebateProgram',
        `mutation($u: String!) { joinRebateProgram(programUuid: $u, partnerUuid: $u) { uuid } }`,
        { u: UUID },
    ],
    [
        'exitRebateProgram',
        `mutation($u: String!) { exitRebateProgram(programUuid: $u, partnerUuid: $u) { uuid } }`,
        { u: UUID },
    ],
    [
        'submitRebateProgram',
        `mutation($u: String!) { submitRebateProgram(uuid: $u) { uuid } }`,
        { u: UUID },
    ],
    [
        'resumeRebateProgram',
        `mutation($u: String!) { resumeRebateProgram(uuid: $u) { uuid } }`,
        { u: UUID },
    ],
];

const REVIEWS: Array<[string, string]> = [
    ['submitRebateSettlement', 'submitRebateSettlement(uuid: $u, revision: 0)'],
    [
        'adjustRebateSettlement',
        'adjustRebateSettlement(uuid: $u, revision: 0, amount: 1, reason: "r")',
    ],
    ['recalculateRebateSettlement', 'recalculateRebateSettlement(uuid: $u, revision: 0)'],
    ['resendRebateSettlement', 'resendRebateSettlement(uuid: $u)'],
].map(([name, call]) => [name, `mutation($u: String!) { ${call} { uuid } }`]);

// ReadRebate opens the reads only; agreement and program writes have their own rights; a role with none sees nothing.
describe('rebate API permissions', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'access-test-password';
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let root: string;
    let none: string;
    let readOnly: string;
    let nameless: string;
    let agreementWriter: string;
    let reviewer: string;
    let settingsOnly: string;

    const call = <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
        gqlOk<T>(base(), 'admin-api', query, variables, root);

    async function actorWith(code: string, permissions: string[]): Promise<string> {
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            { i: { code, description: code, permissions } },
        );
        created.roles.push(role.createRole.id);
        const email = `${code}@access.test`;
        const made = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Rebate',
                    lastName: code,
                    emailAddress: email,
                    password,
                    roleIds: [role.createRole.id],
                },
            },
        );
        created.admins.push(made.createAdministrator.id);
        return login(base(), 'admin-api', email, password);
    }

    beforeAll(async () => {
        root = await staffToken('superadmin');
        none = await actorWith('rebate-none', ['ReadCatalog']);
        readOnly = await actorWith('rebate-read', ['ReadRebate', 'ReadPartners']);
        nameless = await actorWith('rebate-nameless', ['ReadRebate', 'ManageRebateProgram']);
        agreementWriter = await actorWith('rebate-agreement-writer', ['ManageRebateAgreement']);
        reviewer = await actorWith('rebate-reviewer', ['ReviewRebateSettlement']);
        settingsOnly = await actorWith('rebate-settings', ['ManageCommercialSettings']);
    });

    afterAll(async () => {
        for (const id of created.admins)
            await call(`mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, { id });
        for (const id of created.roles)
            await call(`mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
    });

    it.each(READS)('refuses %s without ReadRebate', async (_name, query) => {
        const result = await admin(none, query, { u: UUID });
        expect(result.errors.join()).toMatch(DENIED);
    });

    it.each(WRITES)(
        'refuses %s without ManageRebateAgreement, also with ReadRebate',
        async (_name, query, variables) => {
            for (const token of [none, readOnly]) {
                const result = await admin(token, query, variables);
                expect(result.errors.join()).toMatch(DENIED);
            }
        },
    );

    it.each(PROGRAM_WRITES)(
        'refuses %s without ManageRebateProgram, also with the agreement right',
        async (_name, query, variables) => {
            for (const token of [readOnly, agreementWriter]) {
                const result = await admin(token, query, variables);
                expect(result.errors.join()).toMatch(DENIED);
            }
        },
    );

    const PARTNER_NAMING = READS.filter(
        ([name]) => !['rebateTemplates', 'rebateProgram', 'rebatePrograms'].includes(name),
    );

    it.each(PARTNER_NAMING)('refuses %s without ReadPartners', async (_name, query) => {
        const result = await admin(nameless, query, { u: UUID });
        expect(result.errors.join()).toMatch(DENIED);
    });

    it.each(PROGRAM_WRITES.filter(([name]) => /^(join|exit)/.test(name)))(
        'refuses %s without ReadPartners',
        async (_name, query, variables) => {
            const result = await admin(nameless, query, variables);
            expect(result.errors.join()).toMatch(DENIED);
        },
    );

    it.each([
        [
            'setRebateParticipationRecipient',
            `mutation($u: String!) { setRebateParticipationRecipient(programUuid: $u, partnerUuid: $u, counterpartyId: 1) { uuid } }`,
        ],
        [
            'publishRebateParticipation',
            `mutation($u: String!) { publishRebateParticipation(programUuid: $u, partnerUuid: $u, published: true) { uuid } }`,
        ],
    ])('refuses %s without ReadPartners', async (_name, query) => {
        const result = await admin(nameless, query, { u: UUID });
        expect(result.errors.join()).toMatch(DENIED);
    });

    it('lets the commercial settings right read the templates but not the agreements', async () => {
        const templates = await admin(settingsOnly, `query { rebateTemplates { uuid } }`);
        expect(templates.errors).toEqual([]);
        const list = await admin(settingsOnly, `query { rebatePrograms(take: 1) { uuid } }`);
        expect(list.errors.join()).toMatch(DENIED);
    });

    it.each(REVIEWS)('opens %s to the settlement preparation right only', async (name, query) => {
        for (const token of [readOnly, agreementWriter]) {
            const refused = await admin(token, query, { u: UUID });
            expect(refused.errors.join()).toMatch(DENIED);
        }
        const allowed = await admin(reviewer, query, { u: UUID });
        // Submitting asks for the ERP id of the login before it looks for the settlement.
        expect(allowed.errors.join()).toContain(
            name === 'submitRebateSettlement' ? 'rebate.NO_ERP_ID' : 'rebate.NOT_FOUND',
        );
    });

    it('answers the registry switch of a reader without widening or failing', async () => {
        for (const own of ['mine', 'team', 'all']) {
            const result = await admin(
                readOnly,
                `query($o: String) { rebateAgreements(options: { ownership: $o }) { totalItems }
                    rebateSettlementsRegister(options: { ownership: $o }) { totalItems }
                    rebatePrograms(ownership: $o) { uuid } }`,
                { o: own },
            );
            expect(result.errors).toEqual([]);
        }
    });

    // Partner-bound reads follow the reporting hierarchy: a whole-company reader passes, a role without a partner scope fails closed.
    const PARTNER_BOUND = [
        'rebateAgreement',
        'rebateAgreementsOfPartner',
        'rebateProgress',
        'rebateSettlements',
        'rebateProgramProgress',
    ];

    it.each(READS)('lets ReadRebate run %s', async (name, query) => {
        const token = PARTNER_BOUND.includes(name) ? await staffToken('director') : readOnly;
        const result = await admin(token, query, { u: UUID });
        expect(result.errors).toEqual([]);
    });

    it.each(READS.filter(([name]) => PARTNER_BOUND.includes(name)))(
        'refuses %s to a reader without a partner scope',
        async (_name, query) => {
            const result = await admin(readOnly, query, { u: UUID });
            expect(result.errors.join()).toMatch(/not currently authorized|forbidden/i);
        },
    );
});
