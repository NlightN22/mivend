import { DeepPartial } from '@vendure/common/lib/shared-types';
import { VendureEntity } from '@vendure/core';
import { Column, Entity, Index } from 'typeorm';

// A notification type a plugin registered; enabledFrom null means nothing of this type is sent.
@Entity('notification_type_setting')
export class NotificationTypeSetting extends VendureEntity {
    constructor(input?: DeepPartial<NotificationTypeSetting>) {
        super(input);
    }

    @Index({ unique: true })
    @Column({ type: 'uuid' })
    uuid!: string;

    @Index({ unique: true })
    @Column({ type: 'varchar' })
    code!: string;

    @Column({ type: 'date', nullable: true })
    enabledFrom!: string | null;
}
