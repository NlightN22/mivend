import type { PopulationComponent } from './partner-population';
import { STRUCTURE_BATCH_MAX } from './partner-rules';

export const POPULATION_REASON = 'population';
export const OVERSIZED_REVIEW = 'oversized';
export const APPLY_BATCH_MAX = 2000;
const NAME_MAX = 200;

export interface ComponentWrite {
    partner: {
        name: string;
        status: 'active' | 'inactive';
        responsibleAdministratorId: string | null;
        reviewReason: string | null;
    };
    counterpartyIds: number[];
}

export function planComponent(component: PopulationComponent): ComponentWrite {
    const oversized = component.reviews.some(review => review.flag === 'oversized');
    return {
        partner: {
            name: component.name.trim().slice(0, NAME_MAX) || `Partner ${component.key}`,
            status: component.status,
            responsibleAdministratorId: component.responsibleManagerId,
            reviewReason: oversized ? OVERSIZED_REVIEW : null,
        },
        counterpartyIds: [...component.memberIds].sort((a, b) => a - b),
    };
}

export function planBatch(
    components: readonly PopulationComponent[],
    maxComponents: number,
): { batch: PopulationComponent[]; rest: number } {
    const ordered = [...components].sort((a, b) => a.key - b.key);
    return {
        batch: ordered.slice(0, maxComponents),
        rest: Math.max(ordered.length - maxComponents, 0),
    };
}

export function splitByCap(components: readonly PopulationComponent[]): {
    fits: PopulationComponent[];
    tooLarge: number;
} {
    const fits = components.filter(c => c.memberIds.length <= STRUCTURE_BATCH_MAX);
    return { fits, tooLarge: components.length - fits.length };
}
