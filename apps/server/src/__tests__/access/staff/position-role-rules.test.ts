import { describe, expect, it } from 'vitest';

import { admin, DENIED, staffToken } from '../harness/actors';
import type { ActorKey } from '../seed/fixture-plan';

const LIST = `query { positionRoleRules { id kind keyword roleCode priority matchCount } }`;
const PROPOSAL = `query { positionRoleProposal { positions { positionErpId } conflicts { positionErpId } keywords { keyword } } }`;
const TEST_NAME = `query($name: String!) { positionRoleSuggestionForName(name: $name) { status roleCode } }`;
const SET = `mutation($input: PositionRoleRuleInput!) { setPositionRoleRule(input: $input) }`;
const DELETE = `mutation($id: ID!) { deletePositionRoleRule(id: $id) }`;

describe('position role rules access', () => {
    it.each<ActorKey>(['manager-a', 'head-a', 'operator-a'])(
        '%s cannot read or change the rules',
        async actor => {
            const token = await staffToken(actor);
            for (const [query, variables] of [
                [LIST, undefined],
                [PROPOSAL, undefined],
                [TEST_NAME, { name: 'x' }],
                [SET, { input: { kind: 'keyword', keyword: 'x', roleCode: 'manager' } }],
                [DELETE, { id: '1' }],
            ] as const) {
                const result = await admin(token, query, variables);
                expect(result.errors?.[0]).toMatch(DENIED);
            }
        },
    );

    it('the director saves, resolves and deletes a keyword rule', async () => {
        const token = await staffToken('director');
        const keyword = 'access-test-keyword';
        const saved = await admin(token, SET, {
            input: {
                kind: 'keyword',
                keyword: keyword.toUpperCase(),
                roleCode: 'manager',
                priority: 3,
            },
        });
        expect(saved.errors ?? []).toEqual([]);
        const list = await admin<{ positionRoleRules: { id: string; keyword: string }[] }>(
            token,
            LIST,
        );
        const row = list.data!.positionRoleRules.find(r => r.keyword === keyword)!;
        expect(row).toBeDefined();
        try {
            const test = await admin<{ positionRoleSuggestionForName: { roleCode: string } }>(
                token,
                TEST_NAME,
                { name: `Senior ${keyword}` },
            );
            expect(test.data!.positionRoleSuggestionForName.roleCode).toBe('manager');
            const proposal = await admin(token, PROPOSAL);
            expect(proposal.errors ?? []).toEqual([]);
            const empty = await admin(token, SET, {
                input: { kind: 'keyword', keyword: ' ', roleCode: 'manager' },
            });
            expect(empty.errors?.length).toBeGreaterThan(0);
        } finally {
            await admin(token, DELETE, { id: row.id });
        }
        const after = await admin<{ positionRoleRules: { keyword: string }[] }>(token, LIST);
        expect(after.data!.positionRoleRules.some(r => r.keyword === keyword)).toBe(false);
    });
});
