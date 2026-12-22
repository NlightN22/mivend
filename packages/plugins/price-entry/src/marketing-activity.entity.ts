import { DeepPartial } from '@vendure/common/lib/shared-types';
import type { LadderScale, RebateProgram } from '@mivend/plugin-rebate';
import type { BundleMechanic, GiftMechanic } from './quantity-mechanic';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { DiscountRegistryEntry } from './discount-registry-entry.entity';

export type MarketingActivityKind = 'discount' | 'ladder' | 'gift' | 'bundle' | 'fixed-price';
// Parameters of the mechanics the registry row cannot hold; a list so that an activity may carry several later.
export type ActivityMechanic =
    | ({ type: 'volume-threshold' } & LadderScale)
    | ({ type: 'gift' } & GiftMechanic)
    | ({ type: 'bundle' } & BundleMechanic);
export type MarketingActivityScope = 'all' | 'customers';

// A named, time-bounded promotion; its mechanic is the discount grant request it filed, whose registry entry carries the status.
@Entity()
export class MarketingActivity extends UuidEntity {
    constructor(input?: DeepPartial<MarketingActivity>) {
        super(input);
    }

    @Index('IDX_marketing_activity_number', { unique: true })
    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'varchar', length: 200 })
    title!: string;

    @Column({ type: 'varchar', length: 300, nullable: true })
    goal!: string | null;

    // Planned spend in minor units; null means no budget set.
    @Column({
        type: 'bigint',
        nullable: true,
        transformer: {
            to: (v: number | null) => v,
            from: (v: string | null) => (v === null ? null : Number(v)),
        },
    })
    budget!: number | null;

    // Planned sales of the activity's goods in the period, minor units; null means no target.
    @Column({
        type: 'bigint',
        nullable: true,
        transformer: {
            to: (v: number | null) => v,
            from: (v: string | null) => (v === null ? null : Number(v)),
        },
    })
    targetSales!: number | null;

    // Set once, when the budget first cannot take an order or is spent in full; the notice goes then.
    @Column({ type: 'timestamp', nullable: true })
    budgetExhaustedAt!: Date | null;

    @Column({ type: 'varchar', default: 'discount' })
    kind!: MarketingActivityKind;

    @Column({ type: 'jsonb', default: () => "'[]'" })
    mechanics!: ActivityMechanic[];

    @Column({ type: 'timestamp' })
    periodFrom!: Date;

    @Column({ type: 'timestamp' })
    periodTo!: Date;

    @Column({ type: 'varchar' })
    scope!: MarketingActivityScope;

    @Index('IDX_marketing_activity_grant_request')
    @Column({ type: 'varchar' })
    grantRequestId!: string;

    @Index('IDX_marketing_activity_registry_entry', { unique: true })
    @Column({ type: 'int' })
    registryEntryId!: number;

    @Column({ type: 'varchar' })
    createdBy!: string;

    // The mass rebate program that belongs to this activity; it keeps its own rules, participants and accrual.
    @Index('IDX_marketing_activity_rebate_program', {
        unique: true,
        where: '"rebateProgramUuid" IS NOT NULL',
    })
    @Column({ type: 'uuid', nullable: true })
    rebateProgramUuid!: string | null;

    @Column({ type: 'boolean', default: false })
    publishedToClient!: boolean;

    registryEntry?: DiscountRegistryEntry;
    extraEntries?: DiscountRegistryEntry[];
    rebateProgram?: RebateProgram | null;
}
