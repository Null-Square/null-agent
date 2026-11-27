/**
 * Common OpenAPI schemas used across multiple endpoints
 */

import { registry, z } from './registry';

// ============================================================================
// Common Parameter Schemas
// ============================================================================

export const SessionIdParamSchema = z.object({
    sessionId: z.string().uuid(),
});

export const RequestIdParamSchema = z.object({
    requestId: z.string(),
});

// ============================================================================
// Common Response Schemas
// ============================================================================

export const ErrorResponseSchema = z.object({
    error: z.string(),
    code: z.string().optional(),
    message: z.string().optional(),
});

export const SuccessResponseSchema = z.object({
    success: z.boolean(),
});

// Session Status - canonical values from contracts
// See packages/contracts/src/session/types.ts for canonical values
import { SESSION_STATUSES } from '@null-ai/contracts';

export const SessionStatusSchema = z.enum([
    ...SESSION_STATUSES,
]);

// ============================================================================
// Message Schema
// ============================================================================

export const MessageRoleSchema = z.enum(['user', 'assistant', 'tool']);

export const MessageSchema = z.object({
    id: z.string(),
    role: MessageRoleSchema,
    content: z.string(),
    timestamp: z.number(),
    toolName: z.string().optional(),
    toolCallId: z.string().optional(),
    metadata: z.record(z.unknown()).optional(),
    status: z.enum(['sending', 'sent', 'error']).optional(),
    createdAt: z.string().optional(),
});

// ============================================================================
// Plan Item Schema
// ============================================================================

export const PlanItemStatusSchema = z.enum([
    'pending',
    'running',
    'completed',
    'blocked',
    'error',
]);

export const PlanItemSchema = z.object({
    id: z.string(),
    title: z.string(),
    status: PlanItemStatusSchema,
    notes: z.string().optional(),
    blockedReason: z.string().optional(),
    startedAt: z.number().optional(),
    completedAt: z.number().optional(),
});

// ============================================================================
// Usage Schema
// ============================================================================

export const SessionUsageSchema = z.object({
    promptTokens: z.number(),
    cachedPromptTokens: z.number().optional(),
    completionTokens: z.number(),
    totalTokens: z.number(),
    lastTurnInputTokens: z.number().optional(),
    contextWindow: z.number().nullable().optional(),
    contextRemaining: z.number().nullable().optional(),
    cost: z.number().optional(),
    model: z.string().optional(),
});

// ============================================================================
// Sandbox Images
// ============================================================================

export const SandboxImageSchema = z.object({
    id: z.string().uuid(),
    name: z.string(),
    imageTag: z.string(),
    description: z.string().nullable().optional(),
    isDefault: z.boolean(),
    dockerProfileId: z.string().uuid().nullable().optional(),
    createdAt: z.string(),
    updatedAt: z.string(),
});

// Register schemas with the registry
registry.register('SessionIdParam', SessionIdParamSchema);
registry.register('RequestIdParam', RequestIdParamSchema);
registry.register('ErrorResponse', ErrorResponseSchema);
registry.register('SuccessResponse', SuccessResponseSchema);
registry.register('Message', MessageSchema);
registry.register('PlanItem', PlanItemSchema);
registry.register('SessionUsage', SessionUsageSchema);
registry.register('SandboxImage', SandboxImageSchema);
