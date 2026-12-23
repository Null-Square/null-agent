/**
 * Profile API path documentation
 */

import { registry, z } from '../registry';
import { ErrorResponseSchema } from '../schemas';

// ============================================================================
// Profile Schema
// ============================================================================

const OnboardingProgressSchema = z.object({
    version: z.literal(1),
    lastCompletedStep: z.number().int().min(0).max(5),
    formData: z.record(z.string(), z.unknown()),
    scopeId: z.string().nullable(),
    targetId: z.string().nullable(),
    updatedAt: z.string(),
});

const ProfileSchema = z.object({
    id: z.string().uuid().optional(),
    user_id: z.string().uuid(),
    full_name: z.string().optional(),
    preferences: z.object({
        theme: z.enum(['light', 'dark', 'system']).optional(),
        pushNotifications: z.boolean().optional(),
        emailNotifications: z.boolean().optional(),
        cookieConsent: z.boolean().optional(),
        language: z.string().optional(),
        onboardingWelcomeSeenAt: z.string().optional(),
        onboardingCompletedAt: z.string().optional(),
        onboardingPostponedAt: z.string().optional(),
        onboardingProgress: OnboardingProgressSchema.optional(),
    }).optional(),
    created_at: z.string().optional(),
    updated_at: z.string().optional(),
});

// ============================================================================
// GET /profile - Get profile
// ============================================================================

registry.registerPath({
    method: 'get',
    path: '/api/profile',
    tags: ['Profile'],
    summary: 'Get user profile',
    description: 'Returns the profile for the authenticated user.',
    responses: {
        200: {
            description: 'User profile',
            content: {
                'application/json': {
                    schema: z.object({
                        profile: ProfileSchema.nullable(),
                    }),
                },
            },
        },
        401: {
            description: 'Not authenticated',
            content: {
                'application/json': { schema: ErrorResponseSchema },
            },
        },
    },
});

// ============================================================================
// GET /profile/full - Get full profile
// ============================================================================

registry.registerPath({
    method: 'get',
    path: '/api/profile/full',
    tags: ['Profile'],
    summary: 'Get full profile',
    description: 'Returns the complete profile with all fields.',
    responses: {
        200: {
            description: 'Full profile',
            content: {
                'application/json': {
                    schema: z.object({
                        data: z.object({
                            profile: ProfileSchema.nullable(),
                        }),
                    }),
                },
            },
        },
    },
});

// ============================================================================
// PUT /profile - Update profile
// ============================================================================

registry.registerPath({
    method: 'put',
    path: '/api/profile',
    tags: ['Profile'],
    summary: 'Update profile',
    description: 'Updates the user profile.',
    request: {
        body: {
            content: {
                'application/json': {
                    schema: z.object({
                        full_name: z.string().optional(),
                        name: z.string().optional(),
                        preferences: z.object({
                            theme: z.enum(['light', 'dark', 'system']).optional(),
                            pushNotifications: z.boolean().optional(),
                            emailNotifications: z.boolean().optional(),
                            cookieConsent: z.boolean().optional(),
                            language: z.string().optional(),
                            onboardingWelcomeSeenAt: z.string().optional(),
                            onboardingCompletedAt: z.string().optional(),
                            onboardingPostponedAt: z.string().optional(),
                            onboardingProgress: OnboardingProgressSchema.optional(),
                        }).optional(),
                    }),
                },
            },
        },
    },
    responses: {
        200: {
            description: 'Profile updated',
            content: {
                'application/json': {
                    schema: z.object({
                        message: z.string(),
                        profile: ProfileSchema,
                    }),
                },
            },
        },
    },
});

// ============================================================================
// POST /profile - Create/update profile
// ============================================================================

registry.registerPath({
    method: 'post',
    path: '/api/profile',
    tags: ['Profile'],
    summary: 'Create or update profile',
    description: 'Creates or updates the user profile.',
    request: {
        body: {
            content: {
                'application/json': {
                    schema: z.object({
                        full_name: z.string().optional(),
                        name: z.string().optional(),
                        preferences: z.object({
                            theme: z.enum(['light', 'dark', 'system']).optional(),
                            pushNotifications: z.boolean().optional(),
                            emailNotifications: z.boolean().optional(),
                            cookieConsent: z.boolean().optional(),
                            language: z.string().optional(),
                            onboardingWelcomeSeenAt: z.string().optional(),
                            onboardingCompletedAt: z.string().optional(),
                            onboardingPostponedAt: z.string().optional(),
                            onboardingProgress: OnboardingProgressSchema.optional(),
                        }).optional(),
                    }),
                },
            },
        },
    },
    responses: {
        200: {
            description: 'Profile created/updated',
            content: {
                'application/json': {
                    schema: z.object({
                        message: z.string(),
                        profile: ProfileSchema,
                    }),
                },
            },
        },
    },
});
