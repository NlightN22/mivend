import { Injectable } from '@nestjs/common';
import { Administrator, RequestContext, TransactionalConnection } from '@vendure/core';

// undefined = no such administrator; null = the administrator has no department.
@Injectable()
export class AdministratorDirectory {
    constructor(private readonly connection: TransactionalConnection) {}

    async departmentOf(
        ctx: RequestContext,
        administratorId: string,
    ): Promise<string | null | undefined> {
        const person = await this.connection
            .getRepository(ctx, Administrator)
            .findOneBy({ id: administratorId });
        if (!person) return undefined;
        return (person.customFields as { departmentId?: string | null }).departmentId ?? null;
    }

    async erpIdOf(ctx: RequestContext, administratorId: string): Promise<string | null> {
        const person = await this.connection
            .getRepository(ctx, Administrator)
            .findOneBy({ id: administratorId });
        return (person?.customFields as { erpId?: string | null } | undefined)?.erpId ?? null;
    }
}
