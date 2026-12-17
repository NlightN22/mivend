import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// A named product selection shared by territories and plans; its meaning lives in immutable versions.
@Entity('product_scope')
@Index('IDX_product_scope_number', ['number'], { unique: true })
@Index('IDX_product_scope_status', ['status'])
export class ProductScope extends UuidEntity {
    constructor(input?: DeepPartial<ProductScope>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    number!: string;

    @Column({ type: 'varchar' })
    name!: string;

    @Column({ type: 'varchar', default: 'active' })
    status!: 'active' | 'retired';

    @Column({ type: 'int', nullable: true })
    createdByUserId!: number | null;
}
