-- Assessments run on the computer that runs Null AI, so nothing waits for a runner or for capacity any more.
-- One that never started, or that waited for a private runner, is closed. What it found stays.
UPDATE "runs"
SET "status" = 'cancelled', "completed_at" = COALESCE("completed_at", now())
WHERE "status" IN ('queued', 'runner_unavailable');--> statement-breakpoint
-- An automation that waited for a runner to go offline can never start again.
DELETE FROM "automations" WHERE "trigger_type" = 'event' AND "trigger_config"->>'eventType' = 'runner_offline';--> statement-breakpoint
ALTER TABLE "capacity_leases" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "runner_scope_assignments" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "runner_tokens" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "runners" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "capacity_leases" CASCADE;--> statement-breakpoint
DROP TABLE "runner_scope_assignments" CASCADE;--> statement-breakpoint
DROP TABLE "runner_tokens" CASCADE;--> statement-breakpoint
DROP TABLE "runners" CASCADE;--> statement-breakpoint
ALTER TABLE "scopes" DROP CONSTRAINT "scopes_execution_network_check";--> statement-breakpoint
ALTER TABLE "runs" DROP CONSTRAINT "runs_admission_purpose_check";--> statement-breakpoint
ALTER TABLE "runs" DROP CONSTRAINT "runs_scheduling_class_check";--> statement-breakpoint
ALTER TABLE "runs" DROP CONSTRAINT "runs_capacity_profile_check";--> statement-breakpoint
ALTER TABLE "runs" DROP CONSTRAINT "runs_status_check";--> statement-breakpoint
DROP INDEX "runs_admission_queue_idx";--> statement-breakpoint
DROP INDEX "runs_admission_claim_idx";--> statement-breakpoint
ALTER TABLE "runs" ALTER COLUMN "status" SET DEFAULT 'running';--> statement-breakpoint
ALTER TABLE "scopes" DROP COLUMN "execution_network";--> statement-breakpoint
ALTER TABLE "runs" DROP COLUMN "execution_target";--> statement-breakpoint
ALTER TABLE "runs" DROP COLUMN "runner_id";--> statement-breakpoint
ALTER TABLE "runs" DROP COLUMN "admission_epoch";--> statement-breakpoint
ALTER TABLE "runs" DROP COLUMN "admission_purpose";--> statement-breakpoint
ALTER TABLE "runs" DROP COLUMN "scheduling_class";--> statement-breakpoint
ALTER TABLE "runs" DROP COLUMN "queued_at";--> statement-breakpoint
ALTER TABLE "runs" DROP COLUMN "eligible_at";--> statement-breakpoint
ALTER TABLE "runs" DROP COLUMN "not_before_at";--> statement-breakpoint
ALTER TABLE "runs" DROP COLUMN "capacity_wait_reason";--> statement-breakpoint
ALTER TABLE "runs" DROP COLUMN "claim_owner";--> statement-breakpoint
ALTER TABLE "runs" DROP COLUMN "claim_expires_at";--> statement-breakpoint
ALTER TABLE "runs" DROP COLUMN "admission_attempt_count";--> statement-breakpoint
ALTER TABLE "runs" DROP COLUMN "admission_last_error";--> statement-breakpoint
ALTER TABLE "runs" DROP COLUMN "capacity_profile";--> statement-breakpoint
ALTER TABLE "runs" DROP COLUMN "capacity_profile_version";--> statement-breakpoint
ALTER TABLE "runs" DROP COLUMN "admitted_at";--> statement-breakpoint
ALTER TABLE "runs" DROP COLUMN "epoch_started_at";--> statement-breakpoint
ALTER TABLE "automations" DROP COLUMN "execution_target";--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_status_check" CHECK ("runs"."status" IN ('running', 'credits_exhausted', 'user_paused', 'awaiting_user', 'awaiting_approval', 'system_paused', 'completed', 'failed', 'cancelled'));