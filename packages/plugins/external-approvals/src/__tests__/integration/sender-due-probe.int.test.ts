import type { Type } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import type { RequestContextService } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { ApprovalDueProbeService } from '../../sender-tick/approval-due-probe.service';
import { DUE_SOURCES } from '../../sender-tick/due-sources';

// Real Postgres: the probe is one UNION of EXISTS over every sender table, so a wrong column name fails here.
const { schema, extra } = testSchemaOptions('external_sender_due_probe');
const ENTITY_DIR = join(__dirname, '../../entities');
let dataSource: DataSource;
let probe: ApprovalDueProbeService;

beforeAll(async () => {
    const modules = await Promise.all(
        readdirSync(ENTITY_DIR)
            .filter(file => file.endsWith('.entity.ts'))
            .map(file => import(join(ENTITY_DIR, file)) as Promise<object>),
    );
    const entities = modules
        .flatMap(mod => Object.values(mod))
        .filter((value): value is Type<unknown> => typeof value === 'function');
    setEntityIdStrategy(new AutoIncrementIdStrategy(), entities);
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities,
        synchronize: true,
    });
    await dataSource.initialize();
    probe = new ApprovalDueProbeService(createTestConnection(dataSource), {
        create: async () => testRequestContext,
    } as unknown as RequestContextService);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    for (const source of DUE_SOURCES) await dataSource.query(`DELETE FROM ${source.table}`);
});

describe('the due probe', () => {
    it('finds nothing in empty sender tables', async () => {
        expect(await probe.hasDue(new Date())).toBe(false);
    });

    it('finds a queued grant request that is due and ignores one that waits', async () => {
        const insert = (when: string): Promise<unknown> =>
            dataSource.query(
                `INSERT INTO external_grant_approval_request
                   (uuid, "grantRequestId", "documentUuid", "documentVersion", "requestBody", "idempotencyKey", status, "nextRetryAt")
                 VALUES ($1, 1, $3, 1, '{}', $2, 'queued', now() + interval '${when}')`,
                [randomUUID(), randomUUID(), randomUUID()],
            );
        await insert('1 hour');
        expect(await probe.hasDue(new Date())).toBe(false);
        await insert('-1 minute');
        expect(await probe.hasDue(new Date())).toBe(true);
    });

    it('finds a withdrawn transfer request whose cancel is due', async () => {
        await dataSource.query(
            `INSERT INTO external_transfer_approval_request
               (uuid, "transferId", "documentUuid", "documentVersion", "requestBody", "idempotencyKey", status,
                "approvalId", "cancelRequestedAt", "cancelKey", "cancelNextAt", "nextRetryAt")
             VALUES ($1, 1, $2, 1, '{}', $3, 'accepted', $4, now(), $5, now() - interval '1 minute', now() + interval '1 day')`,
            [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()],
        );
        expect(await probe.hasDue(new Date())).toBe(true);
    });
});
