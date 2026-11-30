import { Injectable } from '@nestjs/common';
import { Administrator, RequestContext, TransactionalConnection } from '@vendure/core';
import { getManyBounded } from 'shared';

import type { EscalationRecipients } from './escalation-rules';

// Default role codes (access-control default roles); an administrator holds the role through the user.
const DEPARTMENT_HEAD_ROLE = 'department-head';
const GENERAL_DIRECTOR_ROLE = 'general-director';
const RECIPIENTS_CEILING = 5_000;

@Injectable()
export class EscalationRecipientsService {
    constructor(private readonly connection: TransactionalConnection) {}

    async resolve(
        ctx: RequestContext,
        departmentErpIds: readonly string[],
    ): Promise<EscalationRecipients> {
        const heads = new Map<string, string[]>();
        if (departmentErpIds.length > 0) {
            for (const person of await this.holders(ctx, DEPARTMENT_HEAD_ROLE, departmentErpIds)) {
                const department = (person.customFields as { departmentId?: string | null })
                    .departmentId;
                if (department)
                    heads.set(department, [...(heads.get(department) ?? []), String(person.id)]);
            }
        }
        const directors = (await this.holders(ctx, GENERAL_DIRECTOR_ROLE, null)).map(person =>
            String(person.id),
        );
        return { heads, directors };
    }

    private holders(
        ctx: RequestContext,
        roleCode: string,
        departmentErpIds: readonly string[] | null,
    ): Promise<Administrator[]> {
        const qb = this.connection
            .getRepository(ctx, Administrator)
            .createQueryBuilder('a')
            .innerJoin('a.user', 'u')
            .innerJoin('u.roles', 'r')
            .where('r.code = :roleCode', { roleCode })
            .andWhere('a.deletedAt IS NULL');
        if (departmentErpIds) {
            qb.andWhere('a.customFields.departmentId IN (:...escalationDepartments)', {
                escalationDepartments: departmentErpIds,
            });
        }
        return getManyBounded(qb, RECIPIENTS_CEILING);
    }
}
