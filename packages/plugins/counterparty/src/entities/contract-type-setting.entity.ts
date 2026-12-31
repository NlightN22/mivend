import { DeepPartial } from '@vendure/common/lib/shared-types';
import { Column, Entity, Index } from 'typeorm';
import { UuidEntity } from 'shared';

// Settings per ERP contract type value; a type without a row is an ordinary credit contract.
@Entity()
export class ContractTypeSetting extends UuidEntity {
    constructor(input?: DeepPartial<ContractTypeSetting>) {
        super(input);
    }

    @Index({ unique: true })
    @Column({ type: 'varchar' })
    code!: string;

    @Column({ type: 'boolean', default: false })
    nonCredit!: boolean;

    @Column({ type: 'boolean', default: true })
    autoRenewalAllowed!: boolean;
}
