ALTER TABLE "runs" DROP CONSTRAINT "runs_session_id_agent_sessions_id_fk";
--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_session_id_agent_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."agent_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Null AI 3.2.2 and earlier shipped with "delete everything older than 30 days" switched on, and settings
-- are only seeded once, so an update alone would keep deleting. Only the untouched defaults change.
UPDATE "settings" SET "value" = "value" || '{"retentionEnabled": false, "maxAgeDays": 0}'::jsonb, "updated_at" = now()
WHERE "key" = 'session_lifecycle' AND "value" = '{"maxAgeDays": 30, "maxCountPerUser": 0, "retentionEnabled": true}'::jsonb;--> statement-breakpoint
UPDATE "settings" SET "value" = "value" || '{"traceRetentionDays": 0}'::jsonb, "updated_at" = now()
WHERE "key" = 'trace' AND "value" ->> 'traceRetentionDays' = '14';
