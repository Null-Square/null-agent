ALTER TABLE "scope_targets" ADD COLUMN "proof_domain" text;--> statement-breakpoint
ALTER TABLE "scope_targets" ADD COLUMN "proof_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "scope_targets" ADD COLUMN "proof_missing_since" timestamp with time zone;--> statement-breakpoint
-- A subdomain verified through its parent now says which DNS record it rests on, so that record can be checked again.
UPDATE "scope_targets" AS "child"
SET "verification_method" = 'dns_txt', "verification_token" = "parent"."verification_token", "proof_domain" = "parent"."value"
FROM "scope_targets" AS "parent"
WHERE "child"."type" = 'domain' AND "child"."verified" AND "child"."verification_method" = 'none'
	AND "parent"."scope_id" = "child"."scope_id" AND "parent"."type" = 'domain' AND "parent"."verified"
	AND "parent"."verification_method" = 'dns_txt' AND "child"."value" LIKE '%.' || "parent"."value";--> statement-breakpoint
-- The others were verified by a file on their parent, or their parent is gone. Neither says anything about them.
UPDATE "scope_targets"
SET "verified" = false, "verified_at" = NULL, "verification_method" = 'dns_txt', "verification_token" = replace(gen_random_uuid()::text, '-', '')
WHERE "type" = 'domain' AND "verification_method" = 'none';--> statement-breakpoint
-- A single public address waited for a review nobody could give. It can now prove itself with a file.
UPDATE "scope_targets"
SET "verification_method" = 'http_well_known', "verification_token" = replace(gen_random_uuid()::text, '-', '')
WHERE "type" = 'cidr' AND NOT "verified" AND "verification_method" = 'manual_review' AND "value" LIKE '%/32';
