import type { DataSource } from 'typeorm';

const FUNCTION_SQL = `CREATE OR REPLACE FUNCTION test_mirror_territory_member() RETURNS trigger AS $$
DECLARE
    old_partner int;
    new_partner int;
BEGIN
    IF TG_OP <> 'INSERT' THEN
        SELECT "partnerId" INTO old_partner FROM partner_counterparty
            WHERE "counterpartyId" = OLD."counterpartyId" AND "validFrom" = DATE '1970-01-01';
    END IF;
    IF TG_OP = 'DELETE' THEN
        DELETE FROM partner_territory_member WHERE "partnerId" = old_partner
            AND "territoryId" = OLD."territoryId" AND "validFrom" = OLD."validFrom";
        RETURN OLD;
    END IF;
    SELECT "partnerId" INTO new_partner FROM partner_counterparty
        WHERE "counterpartyId" = NEW."counterpartyId" AND "validFrom" = DATE '1970-01-01';
    IF new_partner IS NULL THEN
        INSERT INTO partner (uuid, number, name, status)
            VALUES (gen_random_uuid(), '7' || lpad(NEW."counterpartyId"::text, 8, '0'), 'mirror', 'active')
            RETURNING id INTO new_partner;
        INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom")
            VALUES (new_partner, NEW."counterpartyId", DATE '1970-01-01');
    END IF;
    IF TG_OP = 'INSERT' THEN
        INSERT INTO partner_territory_member (uuid, "partnerId", "territoryId", "channelId", kind, "validFrom", "validTo")
            VALUES (gen_random_uuid(), new_partner, NEW."territoryId", NEW."channelId", NEW.kind, NEW."validFrom", NEW."validTo");
    ELSE
        UPDATE partner_territory_member SET "territoryId" = NEW."territoryId", "channelId" = NEW."channelId",
            kind = NEW.kind, "validFrom" = NEW."validFrom", "validTo" = NEW."validTo"
            WHERE "partnerId" = old_partner AND "territoryId" = OLD."territoryId" AND "validFrom" = OLD."validFrom";
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql`;

// Test seam of the territory read switch (#471 P3.2): every stored counterparty member written by a legacy writer
// or a seed also lands in the partner tables, one mirror partner per counterparty, so derived readers see it.
export async function installPartnerMemberMirror(dataSource: DataSource): Promise<void> {
    await dataSource.query(FUNCTION_SQL);
    await dataSource.query(
        `CREATE TRIGGER test_mirror_territory_member AFTER INSERT OR UPDATE OR DELETE ON territory_member
         FOR EACH ROW EXECUTE FUNCTION test_mirror_territory_member()`,
    );
}
