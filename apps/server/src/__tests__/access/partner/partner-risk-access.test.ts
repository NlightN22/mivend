import { afterAll, beforeAll, describe, expect, it, inject } from 'vitest';

import { DENIED, admin, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { SEED_PARTNER_NAME } from '../seed/partner-seed';

const FIND = `query($n: String!) { partners(options: { take: 1, filter: { name: { eq: $n } } }) { items { id } } }`;
const RISK = `query($p: ID!) { partnerRisk(partnerId: $p) { effectiveLevel } }`;
const BLOCKS = `query($p: ID!) { partnerBlocks(partnerId: $p) { mySetLevel items { id active } } }`;
const RAISE = `mutation($p: ID!) { raisePartnerRisk(partnerId: $p, level: "medium", reason: "access probe") { effectiveLevel expertUntil } }`;
const LOWER = `mutation($p: ID!) { lowerPartnerRisk(partnerId: $p, level: "low", reason: "access probe") { effectiveLevel } }`;
const SET = `mutation($p: ID!) { setPartnerBlock(partnerId: $p, reason: "access probe") { id number level } }`;
const REMOVE = `mutation($b: ID!) { removePartnerBlock(blockId: $b, reason: "access probe") { active removedByLevel } }`;

// Role x operation matrix of the partner risk reads and writes; the derived level itself is proved on Postgres.
describe('partner risk and blocks', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'partner-risk-pass-1';
    const suffix = Math.random().toString(36).slice(2, 10);
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let root: string;
    let partnerId: string;

    async function actor(label: string, permissions: string[]): Promise<string> {
        const code = `probe-partner-risk-${label}-${suffix}`;
        const call = <T>(query: string, variables: Record<string, unknown>): Promise<T> =>
            gqlOk<T>(base(), 'admin-api', query, variables, root);
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            { i: { code, description: code, permissions } },
        );
        created.roles.push(role.createRole.id);
        await call(
            `mutation($r: String!, $c: String!) { setRoleAccessScopeConfig(roleCode: $r, accessScopeConfig: $c) }`,
            { r: code, c: JSON.stringify({ partner: 'all', counterparty: 'all' }) },
        );
        const email = `${code}@access.test`;
        const account = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Risk',
                    lastName: label,
                    emailAddress: email,
                    password,
                    roleIds: [role.createRole.id],
                },
            },
        );
        created.admins.push(account.createAdministrator.id);
        return login(base(), 'admin-api', email, password);
    }

    beforeAll(async () => {
        root = await staffToken('superadmin');
        const found = await admin<{ partners: { items: { id: string }[] } }>(root, FIND, {
            n: SEED_PARTNER_NAME,
        });
        partnerId = found.data!.partners.items[0].id;
    });

    afterAll(async () => {
        for (const id of created.admins)
            await admin(root, `mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, {
                id,
            });
        for (const id of created.roles)
            await admin(root, `mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
    });

    it('refuses every operation without ReadPartners or the write right', async () => {
        const noRead = await actor('no-read', [
            'SetPartnerBlock',
            'RemovePartnerBlock',
            'ManagePartnerRisk',
        ]);
        expect((await admin(noRead, RISK, { p: partnerId })).errors.join()).toMatch(DENIED);
        expect((await admin(noRead, BLOCKS, { p: partnerId })).errors.join()).toMatch(DENIED);
        const reader = await actor('reader', ['ReadPartners']);
        expect((await admin(reader, RISK, { p: partnerId })).errors).toEqual([]);
        expect((await admin(reader, BLOCKS, { p: partnerId })).errors).toEqual([]);
        for (const [query, variables] of [
            [RAISE, { p: partnerId }],
            [LOWER, { p: partnerId }],
            [SET, { p: partnerId }],
            [REMOVE, { b: '1' }],
        ] as const) {
            expect((await admin(reader, query, variables)).errors.join()).toMatch(DENIED);
        }
    });

    it('lets a holder of the right who is neither owner, head nor security fail with a clear code', async () => {
        const token = await actor('setter', ['ReadPartners', 'SetPartnerBlock']);
        const result = await admin(token, SET, { p: partnerId });
        expect(result.errors.join()).toMatch(/not the manager of this partner/i);
    });

    it('lets security set and remove a block and a risk holder raise and lower the level', async () => {
        const security = await actor('security', [
            'ReadPartners',
            'SetPartnerBlock',
            'RemovePartnerBlock',
            'PartnerSecurityLevel',
            'ManagePartnerRisk',
        ]);
        const set = await admin<{ setPartnerBlock: { id: string; number: string; level: string } }>(
            security,
            SET,
            { p: partnerId },
        );
        expect(set.errors).toEqual([]);
        expect(set.data!.setPartnerBlock.level).toBe('security');
        expect(set.data!.setPartnerBlock.number).toMatch(/^\d+$/);
        const removed = await admin<{
            removePartnerBlock: { active: boolean; removedByLevel: string };
        }>(security, REMOVE, { b: set.data!.setPartnerBlock.id });
        expect(removed.data!.removePartnerBlock).toEqual({
            active: false,
            removedByLevel: 'security',
        });
        for (const [ruleKey, value] of [
            ['duration.min-days', 7],
            ['duration.max-days', 90],
            ['duration.default-days', 30],
        ] as const) {
            const rule = await admin(
                root,
                `mutation($k: String!, $v: Float!) { updatePartnerRiskRule(ruleKey: $k, value: $v) { value } }`,
                { k: ruleKey, v: value },
            );
            expect(rule.errors).toEqual([]);
        }
        const raised = await admin<{ raisePartnerRisk: { effectiveLevel: string } }>(
            security,
            RAISE,
            { p: partnerId },
        );
        expect(raised.errors).toEqual([]);
        expect(raised.data!.raisePartnerRisk.effectiveLevel).toBe('medium');
        const lowered = await admin<{ lowerPartnerRisk: { effectiveLevel: string } }>(
            security,
            LOWER,
            { p: partnerId },
        );
        expect(lowered.data!.lowerPartnerRisk.effectiveLevel).toBe('low');
    });
});
