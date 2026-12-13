import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Check, Column, Entity, Index } from 'typeorm';

// One row is one method version; the current one is the single row with isCurrent, an edit is a new version.
@Entity()
@Check(
    'CHK_partner_lifecycle_method_ranges',
    `"windowDays" BETWEEN 7 AND 365 AND "lostAfterDays" > "windowDays" AND "lostAfterDays" <= 730 AND "newWithinDays" BETWEEN 1 AND 730 AND "decliningPercent" BETWEEN 1 AND 99 AND "recoveredHoldDays" BETWEEN 0 AND 730`,
)
@Index('IDX_partner_lifecycle_method_version', ['version'], { unique: true })
@Index('IDX_partner_lifecycle_method_current', ['isCurrent'], {
    unique: true,
    where: '"isCurrent" = true',
})
export class PartnerLifecycleMethod extends UuidEntity {
    constructor(input?: DeepPartial<PartnerLifecycleMethod>) {
        super(input);
    }

    @Column({ type: 'int' })
    version!: number;

    @Column({ type: 'boolean', default: false })
    isCurrent!: boolean;

    // Days of the purchase-activity window: positive net sales inside it make the partner active.
    @Column({ type: 'int' })
    windowDays!: number;

    // No shipment for this many days means lost; between the window and this it is fading.
    @Column({ type: 'int' })
    lostAfterDays!: number;

    @Column({ type: 'int' })
    newWithinDays!: number;

    // Sales of the window below this percent of the window before it mean declining.
    @Column({ type: 'int' })
    decliningPercent!: number;

    // A partner back from lost stays recovered this many days, then is judged as any other.
    @Column({ type: 'int' })
    recoveredHoldDays!: number;

    @Column({ type: 'text', nullable: true })
    note!: string | null;
}
