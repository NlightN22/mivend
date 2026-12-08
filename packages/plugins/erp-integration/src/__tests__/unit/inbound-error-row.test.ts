import { describe, expect, it } from 'vitest';

import type { IntegrationInboxEvent } from '../../entities/integration-inbox-event.entity';
import { toInboundErrorRow } from '../../inbound-error-row';

const row = (patch: Partial<IntegrationInboxEvent>): IntegrationInboxEvent =>
    ({
        id: 7,
        stream: 'bank',
        entityId: 'e1',
        status: 'failed',
        ...patch,
    }) as IntegrationInboxEvent;

describe('toInboundErrorRow replayable', () => {
    it('is true only for failed rows of a replayable stream', () => {
        expect(toInboundErrorRow(row({})).replayable).toBe(true);
        expect(toInboundErrorRow(row({ stream: 'vat-rate' })).replayable).toBe(false);
        expect(toInboundErrorRow(row({ status: 'processed' })).replayable).toBe(false);
    });

    it('is false for an undecodable row even after lastError was overwritten by a failed replay', () => {
        const undecodable = row({
            undecodable: true,
            lastError: 'replay did not resolve: not_found',
        });
        expect(toInboundErrorRow(undecodable).replayable).toBe(false);
    });
});

describe('toInboundErrorRow dismissable and source', () => {
    it('is dismissable for any failed row and not once it left the failed status', () => {
        expect(toInboundErrorRow(row({})).dismissable).toBe(true);
        expect(toInboundErrorRow(row({ status: 'processed' })).dismissable).toBe(false);
    });

    it('marks the row as coming from the erp and stringifies the id', () => {
        expect(toInboundErrorRow(row({}))).toMatchObject({ source: 'erp', id: '7' });
    });
});
