import { QualifyingLinesService } from '../qualifying-lines';

// Free units per variant in one warehouse; a variant not listed is fully in stock.
export const freeStock = new Map<string, number>();

export function stubQualifyingLines(): QualifyingLinesService {
    return new QualifyingLinesService({
        snapshot: async (_ctx: unknown, _order: unknown, variantIds: string[]) => ({
            free: new Map(
                variantIds.map(id => [
                    id,
                    new Map([['1', freeStock.get(id) ?? Number.MAX_SAFE_INTEGER]]),
                ]),
            ),
            held: new Map<string, number>(),
            reserved: new Set<string>(),
            caps: new Map(),
        }),
    } as never);
}
