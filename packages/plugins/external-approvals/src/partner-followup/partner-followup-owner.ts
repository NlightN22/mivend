// The one place that names who gets the task: the partner's responsible manager, else the manager who wrote the record.
// P3.3 swaps this for the effective owner of the partner.
export const FOLLOWUP_ASSIGNEE_ERP_ID_SQL = `COALESCE(owner."customFieldsErpid", author."customFieldsErpid")`;

export const FOLLOWUP_ASSIGNEE_JOINS = `
    LEFT JOIN administrator owner ON owner.id::text = p."responsibleAdministratorId" AND owner."deletedAt" IS NULL
    LEFT JOIN administrator author ON author.id::text = r."authorAdministratorId" AND author."deletedAt" IS NULL`;
