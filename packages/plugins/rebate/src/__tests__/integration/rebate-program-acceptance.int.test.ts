import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
    PARTNER_A,
    PARTNER_B,
    acceptances,
    activeProgram,
    code,
    ctx,
    db,
    input,
    join,
    programs,
    reads,
    resetProgramHarness,
    startProgramHarness,
    stopProgramHarness,
} from './rebate-program-harness';
import type { AcceptanceActor } from '../../rebate-program-acceptance.service';

// Real Postgres: consent to a terms version is write-once, idempotent, bound to the partner and to the version.

const CLIENT: AcceptanceActor = { channel: 'client', userId: 100, note: null };
const MANAGER: AcceptanceActor = { channel: 'manager-on-behalf', userId: 7, note: 'by phone' };
const count = async (): Promise<number> =>
    Number((await db.query(`SELECT count(*) AS n FROM rebate_program_acceptance`))[0].n);
const publish = async (uuid: string): Promise<void> => {
    await db.query(`UPDATE rebate_program SET "publishedToClient" = true WHERE uuid = $1`, [uuid]);
    await db.query(
        `UPDATE rebate_program_participation SET "publishedToClient" = true WHERE "programUuid" = $1`,
        [uuid],
    );
};
const setUp = async (published = true): Promise<string> => {
    const uuid = await activeProgram({ requiresAcceptance: true });
    await join(uuid);
    if (published) await publish(uuid);
    return uuid;
};
const accept = (uuid: string, actor = CLIENT, version = 1, partner = PARTNER_A): Promise<string> =>
    code(acceptances.accept(ctx, uuid, partner, version, actor));

beforeAll(() => startProgramHarness('rebate_program_acceptance'));
afterAll(stopProgramHarness);
beforeEach(async () => {
    await resetProgramHarness();
    await db.query(
        `INSERT INTO customer ("userId", "firstName", "lastName") VALUES (100, 'Ann', 'Buyer')`,
    );
    await db.query(
        `INSERT INTO administrator ("userId", "firstName", "lastName") VALUES (7, 'Max', 'Manager')`,
    );
});

describe('RebateProgramAcceptanceService on real Postgres', () => {
    it('keeps the flag of a draft and shows it with the terms version and the participation state', async () => {
        const draft = await programs.saveDraft(ctx, input({ requiresAcceptance: true }), 1);
        expect(await reads.program(ctx, draft)).toMatchObject({
            requiresAcceptance: true,
            termsVersion: 1,
        });
        const other = await programs.saveDraft(ctx, input(), 1);
        expect((await reads.program(ctx, other))?.requiresAcceptance).toBe(false);
    });

    it('records the consent with a number and the name of the signer, once', async () => {
        const uuid = await setUp();
        const row = await acceptances.accept(ctx, uuid, PARTNER_A, 1, CLIENT);
        expect(row).toMatchObject({
            programUuid: uuid,
            partnerUuid: PARTNER_A,
            termsVersion: 1,
            channel: 'client',
            acceptedByName: 'Ann Buyer',
        });
        expect(row.number).toMatch(/^\d+$/);
        const again = await acceptances.accept(ctx, uuid, PARTNER_A, 1, CLIENT);
        expect(again.uuid).toBe(row.uuid);
        expect(await count()).toBe(1);
        expect((await reads.participation(ctx, uuid, PARTNER_A))?.needsAcceptance).toBe(false);
    });

    it('gives one row for parallel accepts of one partner and version', async () => {
        const uuid = await setUp();
        const results = await Promise.all(
            [CLIENT, CLIENT, MANAGER, CLIENT].map(actor =>
                acceptances.accept(ctx, uuid, PARTNER_A, 1, actor),
            ),
        );
        expect(new Set(results.map(r => r.uuid)).size).toBe(1);
        expect(await count()).toBe(1);
    });

    it('shows the participation as needing acceptance until it is given', async () => {
        const uuid = await setUp();
        expect(await reads.participation(ctx, uuid, PARTNER_A)).toMatchObject({
            needsAcceptance: true,
            acceptedTermsVersion: null,
        });
        await acceptances.accept(ctx, uuid, PARTNER_A, 1, CLIENT);
        expect(await reads.participation(ctx, uuid, PARTNER_A)).toMatchObject({
            needsAcceptance: false,
            acceptedTermsVersion: 1,
        });
    });

    it('refuses a stale terms version and accepts the current one, and an older acceptance does not satisfy it', async () => {
        const uuid = await setUp();
        await acceptances.accept(ctx, uuid, PARTNER_A, 1, CLIENT);
        await db.query(`UPDATE rebate_program SET version = 2`);
        expect(await accept(uuid, CLIENT, 1)).toBe('TERMS_VERSION_CHANGED');
        expect((await reads.participation(ctx, uuid, PARTNER_A))?.needsAcceptance).toBe(true);
        expect(await accept(uuid, CLIENT, 2)).toBe('ok');
        expect(await count()).toBe(2);
        expect((await reads.participation(ctx, uuid, PARTNER_A))?.needsAcceptance).toBe(false);
    });

    it('refuses a program that asks for none', async () => {
        const uuid = await activeProgram();
        await join(uuid);
        await publish(uuid);
        expect(await accept(uuid)).toBe('ACCEPTANCE_NOT_REQUIRED');
    });

    it('hides an unpublished program or participation from the client, not from a manager', async () => {
        const uuid = await setUp(false);
        expect(await accept(uuid)).toBe('NOT_FOUND');
        await db.query(`UPDATE rebate_program SET "publishedToClient" = true`);
        expect(await accept(uuid)).toBe('NOT_FOUND');
        expect(await count()).toBe(0);
        expect(await accept(uuid, MANAGER)).toBe('ok');
        const [row] = await db.query(
            `SELECT channel, "acceptedByName", "acceptedByUserId", note FROM rebate_program_acceptance`,
        );
        expect(row).toEqual({
            channel: 'manager-on-behalf',
            acceptedByName: 'Max Manager',
            acceptedByUserId: 7,
            note: 'by phone',
        });
    });

    it('refuses a partner that did not join, one that left, and a program that is not running', async () => {
        const uuid = await setUp();
        expect(await accept(uuid, CLIENT, 1, PARTNER_B)).toBe('NOT_FOUND');
        expect(await accept(uuid, MANAGER, 1, PARTNER_B)).toBe('NOT_FOUND');
        await db.query(`UPDATE rebate_program_participation SET status = 'exited'`);
        expect(await accept(uuid)).toBe('NOT_FOUND');
        await db.query(`UPDATE rebate_program_participation SET status = 'joined'`);
        await db.query(`UPDATE rebate_program SET status = 'ended'`);
        expect(await accept(uuid)).toBe('NOT_FOUND');
        expect(await accept('99999999-9999-4999-8999-999999999999')).toBe('NOT_FOUND');
        expect(await count()).toBe(0);
    });

    it('lists only the acceptances of the partners the caller owns', async () => {
        const uuid = await setUp();
        await join(uuid, PARTNER_B);
        await db.query(`UPDATE rebate_program_participation SET "publishedToClient" = true`);
        await acceptances.accept(ctx, uuid, PARTNER_A, 1, CLIENT);
        await acceptances.accept(ctx, uuid, PARTNER_B, 1, MANAGER);
        expect(await acceptances.list(ctx, uuid, null, { owners: null }, 10)).toHaveLength(2);
        expect(await acceptances.list(ctx, uuid, PARTNER_B, { owners: null }, 10)).toHaveLength(1);
        expect(await acceptances.list(ctx, uuid, null, { owners: [] }, 10)).toEqual([]);
        expect(await acceptances.list(ctx, uuid, null, { owners: ['no-such-owner'] }, 10)).toEqual(
            [],
        );
    });
});
