import { fetchDepartments } from '../api/team';
import { sharedFilterOptions } from './sharedFilterOptions';

// Departments are filtered by their ERP id, like the administrator's own department field.
export const useDepartmentFilterOptions = sharedFilterOptions('departments', async () =>
    (await fetchDepartments()).map(d => ({ value: d.erpId, label: d.name })),
);
