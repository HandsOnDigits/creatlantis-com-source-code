import { z } from 'zod'

export const registerSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((value) => value.toLowerCase()),

  inviteKey: z
    .string()
    .trim()
    .length(43)
    .regex(/^[A-Za-z0-9_-]{43}$/, 'Invalid invite key format'),

  password: z.string().min(12).max(128),

  username: z
    .string()
    .trim()
    .min(3)
    .max(50)
    .regex(
      /^[a-zA-Z0-9_]+$/,
      'Username can only contain letters, numbers and underscores',
    ),

  name: z.string().trim().min(1).max(100).optional(),

  disabledTriggerWarningCategories: z
    .array(
      z.enum([
        'VIOLENCE',
        'GORE',
        'NUDITY',
        'SEXUAL_CONTENT',
        'SELF_HARM',
        'SUICIDE',
        'DRUGS',
        'ALCOHOL',
        'FLASHING_LIGHTS',
        'PHOBIAS',
      ]),
    )
    .max(10)
    .default([])
    .refine(
      (categories) => new Set(categories).size === categories.length,
      'Duplicate trigger warning categories are not allowed',
    ),
})

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(128),
})

export const verifyEmailSchema = z.object({
  token: z.string().min(1).max(128),
})

export const resendVerificationSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((value) => value.toLowerCase()),
})

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(12).max(128),
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: 'New password must be different from current password',
    path: ['newPassword'],
  })

export type RegisterInput = z.infer<typeof registerSchema>
export type LoginInput = z.infer<typeof loginSchema>

export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>
export type ResendVerificationInput = z.infer<typeof resendVerificationSchema>
