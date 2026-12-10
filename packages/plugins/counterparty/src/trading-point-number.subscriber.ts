import { EntitySubscriberInterface, EventSubscriber, InsertEvent } from 'typeorm';

import { TradingPoint } from './entities/trading-point.entity';

// Same transaction as the insert, so every ORM-created site gets its number from the sequence.
@EventSubscriber()
export class TradingPointNumberSubscriber implements EntitySubscriberInterface<TradingPoint> {
    listenTo(): typeof TradingPoint {
        return TradingPoint;
    }

    async beforeInsert(event: InsertEvent<TradingPoint>): Promise<void> {
        if (event.entity.number) return;
        const rows: Array<{ n: string }> = await event.manager.query(
            `SELECT nextval('mivend_number_seq_site') AS n`,
        );
        event.entity.number = String(rows[0].n).padStart(7, '0');
    }
}
