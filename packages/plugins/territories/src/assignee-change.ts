import { findBounded } from 'shared';
import type { Repository } from 'typeorm';

import { TerritoryAssignee } from './entities/territory-assignee.entity';

const RECORD_CEILING = 10_000;

// Under the territory lock: the administrator is the assignee from the day on, nothing before the day changes.
export async function assignFromDay(
    repo: Repository<TerritoryAssignee>,
    territoryId: number,
    administratorId: string,
    day: string,
): Promise<TerritoryAssignee> {
    const records = await findBounded(repo, { where: { territoryId } }, RECORD_CEILING);
    const scheduled = records.filter(r => r.validFrom > day);
    const running = records.find(
        r => r.validFrom <= day && (r.validTo === null || r.validTo > day),
    );
    if (running?.administratorId === administratorId) {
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
        new TerritoryAssignee({ territoryId, administratorId, validFrom: day, validTo: null }),
    );
}
