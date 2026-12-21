import { create, toBinary } from '@bufbuild/protobuf';
import { timestampFromDate } from '@bufbuild/protobuf/wkt';
import { ContractFileChangedSchema } from '@nlightn22/event-contracts';
import type { KafkaMessage } from 'kafkajs';
import { describe, expect, it } from 'vitest';

import { classifyStreamMessage } from '../../kafka-consumer-classify';

const message = (eventId: string): KafkaMessage =>
    ({
        offset: '1',
        key: Buffer.from('file-1'),
        value: Buffer.from(
            toBinary(
                ContractFileChangedSchema,
                create(ContractFileChangedSchema, {
                    eventId,
                    entityId: 'file-1',
                    version: '2',
                    contractId: 'contract-1',
                    sizeBytes: 12n,
                    downloadUrlExpiresAt: timestampFromDate(new Date('2026-01-08T00:00:00Z')),
                }),
            ),
        ),
    }) as KafkaMessage;

describe('contract-file message', () => {
    it('dedups by eventId, so later events of one file are not dropped', () => {
        expect(classifyStreamMessage('contract-file', message('e-1'), 0)).toMatchObject({
            kind: 'enqueue',
            input: {
                entityId: 'file-1',
                version: '2',
                sourceEventId: 'e-1',
                payload: {
                    contractId: 'contract-1',
                    sizeBytes: '12',
                    downloadUrlExpiresAt: '2026-01-08T00:00:00Z',
                },
            },
        });
    });
});
