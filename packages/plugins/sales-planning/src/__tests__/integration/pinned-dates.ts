import { AsyncLocalStorage } from 'node:async_hooks';
import { EffectiveDateService } from '@mivend/plugin-territories';

// Test seam: sets up history by pinning the day.
export class PinnedDates extends EffectiveDateService {
    private readonly pinned = new AsyncLocalStorage<string>();

    on<T>(day: string, work: () => Promise<T>): Promise<T> {
        return this.pinned.run(day, work);
    }

    override today(): string {
        return this.pinned.getStore() ?? super.today();
    }
}
