import { MigrationInterface, QueryRunner } from 'typeorm';

import { partnerLifecycleDown, partnerLifecycleUp } from './wave180/partner-lifecycle';
import { partnerFollowupTaskDown, partnerFollowupTaskUp } from './wave180/partner-followup-task';
import { staffPositionHoldersDown, staffPositionHoldersUp } from './wave180/staff-position-holders';
import {
    planAllocationReserveDown,
    planAllocationReserveUp,
} from './wave180/plan-allocation-reserve';
import {
    compositionPolicyDown,
    compositionPolicyUp,
} from './wave180/planning-model-composition-policy';

// #471: the schema of release 1.1.180 as one migration, one section per package.
export class PartnerPlanningWave1791807000000 implements MigrationInterface {
    name = 'PartnerPlanningWave1791807000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await partnerLifecycleUp(queryRunner);
        await partnerFollowupTaskUp(queryRunner);
        await staffPositionHoldersUp(queryRunner);
        await planAllocationReserveUp(queryRunner);
        await compositionPolicyUp(queryRunner);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await compositionPolicyDown(queryRunner);
        await planAllocationReserveDown(queryRunner);
        await staffPositionHoldersDown(queryRunner);
        await partnerFollowupTaskDown(queryRunner);
        await partnerLifecycleDown(queryRunner);
    }
}
