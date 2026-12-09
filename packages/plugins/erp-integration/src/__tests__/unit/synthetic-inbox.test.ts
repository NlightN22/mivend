import { fromBinary, toJson } from '@bufbuild/protobuf';
import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import type { IntegrationInboxService } from '../../integration-inbox.service';
import { SCHEMA_BY_STREAM } from '../../kafka-consumer-schemas';
import {
    classifySyntheticMessage,
    deliverSyntheticMessages,
    drainInbox,
    encodeSyntheticMessage,
} from '../../synthetic-inbox';

const ctx = {} as RequestContext;
const warehouse = {
    stream: 'warehouse',
    entityId: 'wh-1',
    version: '3',
    fields: { name: 'Main', departmentId: 'branch-a', isActive: true },
} as const;

describe('synthetic inbox messages', () => {
    it('encodes a message that decodes to the same fields through the real schema', () => {
        const bytes = encodeSyntheticMessage(warehouse);
        const json = toJson(
            SCHEMA_BY_STREAM.warehouse,
            fromBinary(SCHEMA_BY_STREAM.warehouse, bytes),
        );
        expect(json).toMatchObject({
            entityId: 'wh-1',
            version: '3',
            name: 'Main',
            departmentId: 'branch-a',
        });
    });

    it('classifies into the same inbox input the consumer would store', () => {
        const classified = classifySyntheticMessage(warehouse);
        expect(classified.kind).toBe('enqueue');
        if (classified.kind !== 'enqueue') return;
        expect(classified.input).toMatchObject({
            stream: 'warehouse',
            entityId: 'wh-1',
            version: '3',
            sourceEventId: 'synthetic-warehouse-wh-1-3',
        });
    });

    it('wraps an envelope stream in its changed member', () => {
        const classified = classifySyntheticMessage({
            stream: 'order-state',
            entityId: 'order-1',
            fields: {},
        });
        expect(classified.kind).toBe('enqueue');
    });

    it('rejects an unknown field instead of dropping it silently', () => {
        expect(() =>
            encodeSyntheticMessage({ ...warehouse, fields: { noSuchField: 'x' } }),
        ).toThrow();
    });

    it('enqueues every message and drains until nothing is claimed', async () => {
        const enqueue = vi.fn().mockResolvedValue({});
        const processPendingBatch = vi
            .fn()
            .mockResolvedValueOnce({ processed: 1, failed: 1, claimed: 2 })
            .mockResolvedValueOnce({ processed: 1, failed: 0, claimed: 1 })
            .mockResolvedValue({ processed: 0, failed: 0, claimed: 0 });
        const result = await deliverSyntheticMessages(
            { enqueue } as unknown as IntegrationInboxService,
            { processPendingBatch },
            ctx,
            [warehouse, { ...warehouse, entityId: 'wh-2' }],
        );
        expect(enqueue).toHaveBeenCalledTimes(2);
        expect(result).toEqual({ processed: 2, failed: 1 });
    });

    it('fails loudly when the inbox never drains', async () => {
        const processPendingBatch = vi
            .fn()
            .mockResolvedValue({ processed: 1, failed: 0, claimed: 1 });
        await expect(drainInbox({ processPendingBatch })).rejects.toThrow('did not drain');
    });
});
