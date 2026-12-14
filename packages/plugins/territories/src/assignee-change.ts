import { findBounded } from 'shared';
import type { Repository } from 'typeorm';

import { TerritoryAssignee } from './entities/territory-assignee.entity';

const RECORD_CEILING = 10_000;

// Under the territory lock: the person or position is the assignee from the day on, nothing before the day changes.
export async function assignFromDay(
    repo: Repository<TerritoryAssignee>,
    territoryId: number,
    holder: { administratorId: string | null; positionId: number | null },
    day: string,
): Promise<TerritoryAssignee> {
    const records = await findBounded(repo, { where: { territoryId } }, RECORD_CEILING);
    const scheduled = records.filter(r => r.validFrom > day);
    const running = records.find(
        r => r.validFrom <= day && (r.validTo === null || r.validTo > day),
    );
    const unchanged =
        running?.administratorId === holder.administratorId &&
        (running?.positionId ?? null) === holder.positionId;
    if (running && unchanged) {
        if (scheduled.length > 0) await repo.remove(scheduled);
        if (running.validTo === null) return running;
        running.validTo = null;
        return repo.save(running);
    }
    if (scheduled.length > 0) await repo.remove(scheduled);
    if (running) {
        // A record of the same day is corrected, an older one ends where the new one starts.
        if (running.validFrom === day) await repo.remove(running);
        else await repo.save(Object.assign(running, { validTo: day }));
    }
    return repo.save(
        new TerritoryAssignee({ territoryId, ...holder, validFrom: day, validTo: null }),
    );
}

// Under the territory lock: from the day on, records of the position carry its new holder; earlier days keep theirs.
export async function syncHolderFromDay(
    repo: Repository<TerritoryAssignee>,
    territoryId: number,
    positionId: number,
    administratorId: string | null,
    day: string,
): Promise<void> {
    const records = await findBounded(repo, { where: { territoryId } }, RECORD_CEILING);
    for (const record of records) {
        if (record.positionId !== positionId || record.administratorId === administratorId)
            continue;
        if (record.validTo !== null && record.validTo <= day) continue;
        if (record.validFrom >= day) {
            await repo.save(Object.assign(record, { administratorId }));
            continue;
        }
        const end = record.validTo;
        await repo.save(Object.assign(record, { validTo: day }));
        await repo.save(
            new TerritoryAssignee({
                territoryId,
                positionId,
                administratorId,
                validFrom: day,
                validTo: end,
            }),
        );
    }
}
