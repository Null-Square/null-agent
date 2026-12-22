import { TARGET_PROOF_METHODS } from '@null-ai/contracts';
import { z } from 'zod';

import { COMPLIANCE_FRAMEWORK_KEYS } from '@/domains/security-ops/compliance/frameworks';
import { normalizeComplianceFrameworkKeys } from '@/domains/security-ops/compliance/profile';

export const ScopeIdParamSchema = z.object({
  id: z.string().uuid('id must be a valid UUID'),
});

const BOUNDARY_TYPES = ['domain', 'cidr'] as const;

const TargetBodySchema = z.object({
  type: z.enum(BOUNDARY_TYPES),
  value: z.string().trim().min(1, 'Say which domain or address the target is.'),
  /** Which proof will be published. `none` is what a private range has; it is worked out when left out. */
  verificationMethod: z.enum([...TARGET_PROOF_METHODS, 'none']).optional(),
});

const ExclusionBodySchema = z.object({
  type: z.enum(BOUNDARY_TYPES),
  value: z.string().trim().min(1, 'Say which domain or address is excluded.'),
});

const ScopeNameSchema = z
  .string({ required_error: 'Give the scope a name.' })
  .trim()
  .min(1, 'Give the scope a name.')
  .max(120, 'The name can have at most 120 characters.');

/** The person accepted the authorization statement as it stands on the page. */
const AuthorizationSchema = z.object({ accepted: z.boolean() }).optional();

/** What a scope says about itself, apart from its boundary. */
const EngagementBriefSchema = z.object({
  mission: z
    .string()
    .trim()
    .max(2_000, 'What to aim at can have at most 2,000 characters.')
    .transform((text) => text || null)
    .nullish(),
  impactTolerance: z.enum(['non_destructive', 'poc', 'full']).optional(),
  complianceFrameworks: z
    .array(z.enum(COMPLIANCE_FRAMEWORK_KEYS))
    .transform(normalizeComplianceFrameworkKeys)
    .nullish(),
  authorization: AuthorizationSchema,
});

/** A new scope, with everything it may test from the start. */
export const CreateScopeBodySchema = EngagementBriefSchema.extend({
  name: ScopeNameSchema,
  targets: z.array(TargetBodySchema).default([]),
});

/**
 * Everything one Save on the scope page carries.
 *
 * The page stages every change and commits them together, so one revision of the scope is written
 * and one statement covers it. As separate requests these were separate revisions, each racing the
 * others for what the widening check compared against.
 */
export const UpdateScopeBodySchema = EngagementBriefSchema.extend({
  name: ScopeNameSchema.optional(),
  status: z
    .undefined({
      invalid_type_error:
        'Archive a scope with DELETE /api/app/scopes/:id and bring it back with POST /api/app/scopes/:id/restore.',
    })
    .optional(),
  targets: z
    .object({ add: z.array(TargetBodySchema).default([]), remove: z.array(z.string()).default([]) })
    .default({}),
  exclusions: z
    .object({ add: z.array(ExclusionBodySchema).default([]), remove: z.array(z.string()).default([]) })
    .default({}),
});

/** One more target. It widens what may be tested, so it carries its own statement. */
export const AddTargetBodySchema = TargetBodySchema.extend({ authorization: AuthorizationSchema });

export const VerifyTargetBodySchema = z.object({
  targetId: z.string({ required_error: 'Say which target to verify (targetId).' }).min(1),
  /** The proof to look for, when it is not the one chosen before. */
  method: z.enum(TARGET_PROOF_METHODS).optional(),
});

/**
 * Point a scope at its code: an absolute folder path (read in place, never
 * written) or a public https:// or ssh git URL (cloned shallow). A private
 * repository is cloned by the person and added as a folder.
 */
export const CodeSourceBodySchema = z.object({
  kind: z.enum(['folder', 'git']),
  location: z.string().trim().min(1, 'location is required').max(2_048),
  ref: z.string().trim().min(1).max(200).nullable().optional(),
  reviewBrief: z.string().max(4_000).nullable().optional(),
});

export const CodeSourceSchema = z.object({
  kind: z.enum(['folder', 'git']),
  location: z.string(),
  ref: z.string().nullable(),
  status: z.enum(['ready', 'cloning', 'failed']),
  /** A clone's commit SHA, or a folder's content hash: what a Code Review would pin. */
  headCommit: z.string().nullable(),
  error: z.string().nullable(),
  reviewBrief: z.string().nullable(),
});

export const CodeSourceResponseSchema = z.object({
  codeSource: CodeSourceSchema.nullable(),
});
