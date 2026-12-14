import { partnerOwnerSql } from 'shared';

// The one place that names who gets the task: the effective owner of the partner, else the manager who wrote the record.
export const FOLLOWUP_ASSIGNEE_ERP_ID_SQL = `COALESCE(owner."customFieldsErpid", author."customFieldsErpid")`;

export const FOLLOWUP_ASSIGNEE_JOINS = `
    LEFT JOIN administrator owner ON owner.id::text = ${partnerOwnerSql('p."id"')} AND owner."deletedAt" IS NULL
    LEFT JOIN administrator author ON author.id::text = r."authorAdministratorId" AND author."deletedAt" IS NULL`;
