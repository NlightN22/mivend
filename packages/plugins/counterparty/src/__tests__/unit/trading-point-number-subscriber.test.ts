import { describe, expect, it } from 'vitest';
import type { InsertEvent } from 'typeorm';

import type { TradingPoint } from '../../entities/trading-point.entity';
import { TradingPointNumberSubscriber } from '../../trading-point-number.subscriber';

const event = (number: string | null, calls: string[]): InsertEvent<TradingPoint> =>
    ({
        entity: { number },
        manager: {
            query: async (sql: string) => {
                calls.push(sql);
                return [{ n: '42' }];
            },
        },
    }) as unknown as InsertEvent<TradingPoint>;

describe('TradingPointNumberSubscriber', () => {
    it('assigns a zero-padded number from the site sequence', async () => {
        const calls: string[] = [];
        const e = event(null, calls);
        await new TradingPointNumberSubscriber().beforeInsert(e);
        expect(e.entity.number).toBe('0000042');
        expect(calls[0]).toContain('mivend_number_seq_site');
    });

    it('keeps a number that is already set', async () => {
        const calls: string[] = [];
        const e = event('0000007', calls);
        await new TradingPointNumberSubscriber().beforeInsert(e);
        expect([e.entity.number, calls.length]).toEqual(['0000007', 0]);
    });
});
