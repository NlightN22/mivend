// The one active root row of the reporting hierarchy (the general director); nothing when there is no single top.
export const TOP_ERP_ID_SQL = `(SELECT MIN(em."erpId") FROM "employee_manager" em
    WHERE em."absenceReason" = 'EMPLOYEE_MANAGER_ABSENCE_REASON_ROOT_ROW' AND em."isActive" = true AND em."isDeleted" = false
    HAVING COUNT(*) = 1)`;
