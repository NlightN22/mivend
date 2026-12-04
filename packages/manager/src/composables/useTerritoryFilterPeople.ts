import { fetchTerritoryFilterPeople } from '../api/territories';
import { sharedFilterOptions } from './sharedFilterOptions';

let request: ReturnType<typeof fetchTerritoryFilterPeople> | null = null;
// Both lists come from one read; a failed read is asked for again.
const people = (): ReturnType<typeof fetchTerritoryFilterPeople> =>
    (request ??= fetchTerritoryFilterPeople().catch(e => {
        request = null;
        throw e;
    }));

const forget = (): void => {
    request = null;
};

// Head and assignee filter options: the persons of the territories the caller sees.
export const useTerritoryHeadFilterOptions = sharedFilterOptions(
    'territory heads',
    async () => (await people()).heads,
    forget,
);
export const useTerritoryAssigneeFilterOptions = sharedFilterOptions(
    'territory assignees',
    async () => (await people()).assignees,
    forget,
);

// Assignments change during a session: the territory list reads its people again each time it opens.
export function refreshTerritoryFilterPeople(): void {
    useTerritoryHeadFilterOptions.reset();
    useTerritoryAssigneeFilterOptions.reset();
}
