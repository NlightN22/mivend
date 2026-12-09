import { MigrationInterface, QueryRunner } from 'typeorm';

// The provider access token, its expiry and the refresh token of an administrator, for calls to the approvals service.
export class OidcSessionAccessToken1791803700000 implements MigrationInterface {
    name = 'OidcSessionAccessToken1791803700000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "oidc_session_token" ADD "accessToken" text`);
        await queryRunner.query(
            `ALTER TABLE "oidc_session_token" ADD "accessTokenExpiresAt" TIMESTAMP WITH TIME ZONE`,
        );
        await queryRunner.query(`ALTER TABLE "oidc_session_token" ADD "refreshToken" text`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "oidc_session_token" DROP COLUMN "refreshToken"`);
        await queryRunner.query(
            `ALTER TABLE "oidc_session_token" DROP COLUMN "accessTokenExpiresAt"`,
        );
        await queryRunner.query(`ALTER TABLE "oidc_session_token" DROP COLUMN "accessToken"`);
    }
}
