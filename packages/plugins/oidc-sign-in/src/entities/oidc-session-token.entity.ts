import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

// The newest provider tokens of an administrator: the ID token is the sign-out hint, the access and refresh tokens serve the
// administrator's own calls to the approvals service.
@Entity()
export class OidcSessionToken extends UuidEntity {
    constructor(input?: DeepPartial<OidcSessionToken>) {
        super(input);
    }

    @Index({ unique: true })
    @Column({ type: 'int' })
    userId!: number;

    @Column({ type: 'text' })
    idToken!: string;

    @Column({ type: 'text', nullable: true })
    accessToken!: string | null;

    @Column({ type: 'timestamptz', nullable: true })
    accessTokenExpiresAt!: Date | null;

    @Column({ type: 'text', nullable: true })
    refreshToken!: string | null;
}
