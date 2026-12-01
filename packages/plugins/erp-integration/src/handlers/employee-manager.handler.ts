import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { EmployeeManager } from '@mivend/plugin-access-control';
import { shouldApplyDocument } from 'shared';

import { inboundApplied, inboundNoop } from './inbound-stream-handler';
import type { InboundOutcome, InboundStreamHandler } from './inbound-stream-handler';
import { activityFlags, optionalText } from './erp-mirror-upsert';

// `employee-manager` stream (EmployeeManagerChanged, erp.employee-manager.events.v1): the reporting hierarchy.
// Consumed: entityId (the user), version, managerUserIds, absenceReason, departmentId, positionId, validFrom, isActive, isDeleted.
// Deferred, nothing reads them yet: individualId, organizationStructureId, sourceKind, sourceDocumentId, validTo,
// managersNarrowedByDepartment, userEmail, departmentName, positionName (names come from the department and position streams).
@Injectable()
export class EmployeeManagerStreamHandler implements InboundStreamHandler {
    constructor(private readonly connection: TransactionalConnection) {}

    async apply(
        ctx: RequestContext,
        entityId: string,
        payload: Record<string, unknown>,
    ): Promise<InboundOutcome> {
        const repo = this.connection.getRepository(ctx, EmployeeManager);
        const flags = activityFlags(payload);
        const version = String(payload.version ?? '');
        const existing = await repo.findOne({ where: { erpId: entityId } });
        if (
            existing &&
            !shouldApplyDocument(
                { version, isDeleted: flags.isDeleted },
                { version: existing.sourceVersion, isDeleted: existing.isDeleted },
            )
        ) {
            return inboundNoop(`employee-manager ${entityId}: version ${version} is not newer`);
        }
        const managers = Array.isArray(payload.managerUserIds)
            ? payload.managerUserIds.map(String)
            : [];
        const validFrom = optionalText(payload.validFrom);
        await repo.save(
            Object.assign(existing ?? repo.create({ erpId: entityId }), {
                managerErpIds: managers,
                absenceReason: managers.length ? null : optionalText(payload.absenceReason),
                departmentErpId: optionalText(payload.departmentId),
                positionErpId: optionalText(payload.positionId),
                validFrom: validFrom ? new Date(validFrom) : null,
                sourceVersion: version,
                ...flags,
            }),
        );
        return inboundApplied();
    }
}
