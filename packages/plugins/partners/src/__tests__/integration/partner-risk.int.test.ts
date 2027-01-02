import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { dropTestSchema } from 'shared';

import { PartnerBlockService } from '../../risk/partner-block.service';
import { PartnerRiskRuleService } from '../../risk/partner-risk-rule.service';
import { PartnerRiskService } from '../../risk/partner-risk.service';
import type { RiskFigures } from '../../risk/risk-calculation';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';
import { setOwner } from './partner-owner-kit';

// Real Postgres: the risk level and the stop flags of a partner, each write under the partner lock.
let f: PartnerFixture;
let risk: PartnerRiskService;
let blocks: PartnerBlockService;
let rules: PartnerRiskRuleService;
const teams = new Map<string, string[]>();
let figures: RiskFigures = { utilizationPercent: null, overduePercent: null };

const SECURITY = CustomPermission.PartnerSecurityLevel.Permission;

const sql = <T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> =>
    f.dataSource.query(text, params);

// A caller: the administrator id drives the derived level, `perms` are the rights held.
function as(administratorId: number, perms: string[] = []): RequestContext {
    f.state.scope = { kind: 'all', administratorId };
    return {
        ...f.ctx,
        userHasPermissions: (p: string[]) => p.every(x => perms.includes(x)),
    } as never;
}

async function partner(owner: number): Promise<{ id: number; counterpartyId: number }> {
    const cp = await f.counterparty(`P${Math.random()}`);
    const created = await f.write.create(f.ctx, {
        counterpartyId: String(cp),
        responsibleAdministratorId: '1',
    });
    await setOwner(f.dataSource, created.id, String(owner));
    return { id: Number(created.id), counterpartyId: cp };
}

beforeAll(async () => {
    f = await createPartnerFixture('partners_risk');
    await sql(`CREATE SEQUENCE "block_test_number"`);
    rules = new PartnerRiskRuleService(f.connection);
    risk = new PartnerRiskService(f.connection, f.read, f.scopes, rules, {
        read: async () => figures,
    } as never);
    blocks = new PartnerBlockService(
        f.connection,
        f.read,
        f.scopes,
        f.lookup,
        {
            team: async (_c: unknown, id: string) => ({
                administratorIds: teams.get(String(id)) ?? [String(id)],
                erpIds: [],
            }),
        } as never,
        {
            next: async () => {
                const [{ n }] = await sql<{ n: string }>(
                    `SELECT nextval('block_test_number') AS n`,
                );
                return `1${String(n).padStart(7, '0')}`;
            },
        } as never,
    );
});
beforeEach(async () => {
    await f.reset();
    await sql(
        `TRUNCATE "partner_risk_state", "partner_risk_event", "partner_block", "partner_risk_rule" RESTART IDENTITY`,
    );
    await sql(
        `INSERT INTO "partner_risk_rule" ("uuid", "ruleKey", "value") VALUES
         (gen_random_uuid(), 'duration.min-days', 7), (gen_random_uuid(), 'duration.max-days', 90),
         (gen_random_uuid(), 'duration.default-days', 30), (gen_random_uuid(), 'utilization.medium', 70),
         (gen_random_uuid(), 'utilization.high', 90)`,
    );
    teams.clear();
    figures = { utilizationPercent: null, overduePercent: null };
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const plusDays = (days: number): string =>
    new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

describe('risk level writes', () => {
    it('a raise applies at once, ends by default in 30 days and is journaled with source and actor', async () => {
        const p = await partner(3);
        const view = await risk.raise(as(3), {
            partnerId: p.id,
            level: 'high',
            until: null,
            reason: 'late payments',
        });
        expect(view).toMatchObject({
            effectiveLevel: 'high',
            expertLevel: 'high',
            expertUntil: plusDays(30),
        });
        expect(view.events[0]).toMatchObject({
            kind: 'raise',
            source: 'manager',
            fromLevel: 'low',
            toLevel: 'high',
            actorAdministratorId: '3',
        });
        const lowered = await risk.lower(as(4, [SECURITY]), {
            partnerId: p.id,
            level: 'medium',
            reason: 'checked',
        });
        expect(lowered).toMatchObject({
            effectiveLevel: 'medium',
            expertLevel: 'medium',
            expertUntil: plusDays(30),
        });
        expect(lowered.events[0]).toMatchObject({ kind: 'lower', fromLevel: 'high' });
    });

    it('a security raise is lowered only by security; a head raise by a head; expiry clears the mark', async () => {
        const p = await partner(3);
        const args = { partnerId: p.id, reason: 'r' };
        const raised = await risk.raise(as(4, [SECURITY]), {
            ...args,
            level: 'high',
            until: null,
        });
        expect(raised.expertSetBy).toBe('security');
        await expect(risk.lower(as(3), { ...args, level: 'medium' })).rejects.toMatchObject({
            extensions: { code: 'PARTNER_RISK_LOWER_SECURITY_RAISE' },
        });
        const lowered = await risk.lower(as(4, [SECURITY]), { ...args, level: 'medium' });
        expect(lowered).toMatchObject({ effectiveLevel: 'medium', expertSetBy: 'security' });
        await sql(`UPDATE "partner_risk_state" SET "expertUntil" = CURRENT_DATE - 1`);
        await risk.expireDue(f.ctx);
        const after = await risk.read(as(3), p.id);
        expect(after.expertSetBy).toBeNull();
        const second = await partner(3);
        await risk.raise(as(3), { partnerId: second.id, level: 'high', until: null, reason: 'x' });
        expect(
            (await risk.lower(as(5), { partnerId: second.id, level: 'low', reason: 'y' }))
                .effectiveLevel,
        ).toBe('low');
    });

    it('rejects a threshold of zero or below and a medium not below the high one', async () => {
        const bad = async (key: string, value: number): Promise<unknown> =>
            expect(rules.update(as(3), key, value)).rejects.toMatchObject({
                extensions: { code: 'PARTNER_RISK_RULE_INVALID' },
            });
        await bad('utilization.medium', 0);
        await bad('utilization.high', -1);
        await bad('utilization.medium', 90);
        await bad('utilization.high', 70);
        const [row] = await sql<{ value: string }>(
            `SELECT "value"::text AS value FROM "partner_risk_rule" WHERE "ruleKey" = 'utilization.medium'`,
        );
        expect(Number(row.value)).toBe(70);
        expect((await rules.update(as(3), 'utilization.medium', 80)).value).toBe('80');
    });

    it('refuses an end date outside the rows and any raise while the rows are missing', async () => {
        const p = await partner(3);
        const args = { partnerId: p.id, level: 'medium' as const, reason: 'x' };
        await expect(risk.raise(as(3), { ...args, until: plusDays(6) })).rejects.toMatchObject({
            extensions: { code: 'PARTNER_RISK_DURATION_OUT_OF_RANGE' },
        });
        await expect(risk.raise(as(3), { ...args, until: plusDays(91) })).rejects.toMatchObject({
            extensions: { code: 'PARTNER_RISK_DURATION_OUT_OF_RANGE' },
        });
        await rules.update(as(3), 'duration.max-days', 120);
        expect((await risk.raise(as(3), { ...args, until: plusDays(100) })).expertUntil).toBe(
            plusDays(100),
        );
        await sql(`DELETE FROM "partner_risk_rule" WHERE "ruleKey" LIKE 'duration.%'`);
        await expect(
            risk.raise(as(3), { ...args, level: 'high', until: null }),
        ).rejects.toMatchObject({ extensions: { code: 'PARTNER_RISK_DURATION_RULES_MISSING' } });
    });

    it('a recalculation raises but never lowers; without threshold rows nothing changes', async () => {
        const p = await partner(3);
        figures = { utilizationPercent: 95, overduePercent: 0 };
        expect((await risk.recalculate(as(3), p.id)).effectiveLevel).toBe('high');
        figures = { utilizationPercent: 10, overduePercent: 0 };
        const after = await risk.recalculate(as(3), p.id);
        expect(after).toMatchObject({ calculatedLevel: 'low', effectiveLevel: 'high' });
        expect(
            (await risk.lower(as(3), { partnerId: p.id, level: 'low', reason: 'reviewed' }))
                .effectiveLevel,
        ).toBe('low');
        await sql(`DELETE FROM "partner_risk_rule" WHERE "ruleKey" LIKE 'utilization.%'`);
        figures = { utilizationPercent: 99, overduePercent: 99 };
        expect((await risk.recalculate(as(3), p.id)).effectiveLevel).toBe('low');
    });

    it('expiry returns to the calculated level exactly once when run twice', async () => {
        const p = await partner(3);
        await risk.raise(as(3), {
            partnerId: p.id,
            level: 'high',
            until: plusDays(10),
            reason: 'x',
        });
        await sql(`UPDATE "partner_risk_state" SET "expertUntil" = CURRENT_DATE - 1`);
        expect(await risk.expireDue(f.ctx)).toBe(1);
        expect(await risk.expireDue(f.ctx)).toBe(0);
        const view = await risk.read(as(3), p.id);
        expect(view).toMatchObject({ effectiveLevel: 'low', expertLevel: null });
        expect(view.events.filter(e => e.kind === 'expiry')).toHaveLength(1);
        expect(view.events[0]).toMatchObject({
            source: 'schedule',
            fromLevel: 'high',
            toLevel: 'low',
        });
    });

    it('concurrent raise and lower leave a consistent chain', async () => {
        const p = await partner(3);
        await risk.raise(as(3), { partnerId: p.id, level: 'medium', until: null, reason: 'x' });
        const ctx = as(3);
        await Promise.allSettled([
            risk.raise(ctx, { partnerId: p.id, level: 'high', until: null, reason: 'a' }),
            risk.lower(ctx, { partnerId: p.id, level: 'low', reason: 'b' }),
        ]);
        const events = await sql<{ fromLevel: string; toLevel: string }>(
            `SELECT "fromLevel", "toLevel" FROM "partner_risk_event" ORDER BY id`,
        );
        events.slice(1).forEach((e, i) => expect(e.fromLevel).toBe(events[i].toLevel));
        const [state] = await sql<{ effectiveLevel: string }>(
            `SELECT "effectiveLevel" FROM "partner_risk_state"`,
        );
        expect(state.effectiveLevel).toBe(events[events.length - 1].toLevel);
    });

    it('a partner outside the caller scope answers as unknown', async () => {
        const p = await partner(3);
        f.state.scope = { kind: 'department', administratorId: 9, teamManagerIds: [] };
        await expect(risk.read(f.ctx, p.id)).rejects.toMatchObject({
            extensions: { code: 'PARTNER_RISK_PARTNER_UNKNOWN' },
        });
        await expect(blocks.list(f.ctx, p.id)).rejects.toMatchObject({
            extensions: { code: 'PARTNER_RISK_PARTNER_UNKNOWN' },
        });
    });
});

describe('stop flags', () => {
    it('derive the level from the hierarchy and refuse an outsider', async () => {
        const p = await partner(3);
        teams.set('5', ['5', '3']);
        const manager = await blocks.set(as(3), p.id, 'late');
        const head = await blocks.set(as(5), p.id, 'review');
        const security = await blocks.set(as(7, [SECURITY]), p.id, 'alert');
        expect([manager.level, head.level, security.level]).toEqual([
            'manager',
            'head',
            'security',
        ]);
        expect(new Set([manager.number, head.number, security.number]).size).toBe(3);
        expect(manager.number).toMatch(/^\d+$/);
        await expect(blocks.set(as(8), p.id, 'no')).rejects.toMatchObject({
            extensions: { code: 'PARTNER_BLOCK_NOT_ALLOWED' },
        });
    });

    it('follow the removal matrix and keep the history rows', async () => {
        const p = await partner(3);
        teams.set('5', ['5', '3']);
        const byManager = await blocks.set(as(3), p.id, 'm');
        const byHead = await blocks.set(as(5), p.id, 'h');
        const bySecurity = await blocks.set(as(7, [SECURITY]), p.id, 's');
        await expect(blocks.remove(as(3), Number(byHead.id), 'x')).rejects.toMatchObject({
            extensions: { code: 'PARTNER_BLOCK_NOT_REMOVABLE' },
        });
        await expect(blocks.remove(as(5), Number(bySecurity.id), 'x')).rejects.toMatchObject({
            extensions: { code: 'PARTNER_BLOCK_NOT_REMOVABLE' },
        });
        await expect(blocks.remove(as(8), Number(byManager.id), 'x')).rejects.toBeDefined();
        expect(
            (await blocks.remove(as(5), Number(byManager.id), 'head clears')).removedByLevel,
        ).toBe('head');
        expect(
            (await blocks.remove(as(3), Number(byHead.id), 'x').catch(e => e)).extensions.code,
        ).toBe('PARTNER_BLOCK_NOT_REMOVABLE');
        await blocks.remove(as(7, [SECURITY]), Number(byHead.id), 'security clears');
        expect(
            (await blocks.remove(as(9, [SECURITY]), Number(bySecurity.id), 'another security'))
                .removedByLevel,
        ).toBe('security');
        await expect(
            blocks.remove(as(7, [SECURITY]), Number(bySecurity.id), 'again'),
        ).rejects.toMatchObject({ extensions: { code: 'PARTNER_BLOCK_ALREADY_REMOVED' } });
        const list = await blocks.list(as(7, [SECURITY]), p.id);
        expect(list.items).toHaveLength(3);
        expect(list.items.every(b => !b.active && b.removalReason)).toBe(true);
    });

    it('re-check the hierarchy under the lock: a remover who left the subtree is refused', async () => {
        const p = await partner(3);
        teams.set('5', ['5', '3']);
        const byManager = await blocks.set(as(3), p.id, 'm');
        teams.set('5', ['5']);
        await expect(blocks.remove(as(5), Number(byManager.id), 'x')).rejects.toMatchObject({
            extensions: { code: 'PARTNER_BLOCK_NOT_REMOVABLE' },
        });
    });

    it('concurrent removals end in exactly one removal; concurrent sets both persist', async () => {
        const p = await partner(3);
        const block = await blocks.set(as(3), p.id, 'm');
        const security = as(7, [SECURITY]);
        const results = await Promise.allSettled([
            blocks.remove(security, Number(block.id), 'a'),
            blocks.remove(security, Number(block.id), 'b'),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        const sets = await Promise.all([
            blocks.set(as(3), p.id, 'x'),
            blocks.set(as(3), p.id, 'y'),
        ]);
        expect(sets[0].number).not.toBe(sets[1].number);
    });

    it('a block of one partner never reaches the counterparties of another', async () => {
        const a = await partner(3);
        const b = await partner(3);
        const block = await blocks.set(as(3), a.id, 'm');
        expect(await blocks.activeBlocksOfCounterparty(f.ctx, a.counterpartyId)).toHaveLength(1);
        expect(await blocks.activeBlocksOfCounterparty(f.ctx, b.counterpartyId)).toHaveLength(0);
        await blocks.remove(as(3), Number(block.id), 'done');
        expect(await blocks.activeBlocksOfCounterparty(f.ctx, a.counterpartyId)).toHaveLength(0);
    });
});
