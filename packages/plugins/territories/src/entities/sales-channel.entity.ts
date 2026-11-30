import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity } from 'typeorm';

// A sales channel of the directory in system settings; names are unique ignoring case (index on lower("name")).
@Entity()
export class SalesChannel extends UuidEntity {
    constructor(input?: DeepPartial<SalesChannel>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    name!: string;

    @Column({ type: 'boolean', default: true })
    active!: boolean;
}
