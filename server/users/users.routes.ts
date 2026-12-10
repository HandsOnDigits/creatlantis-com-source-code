import { Router } from 'express'
import { z } from 'zod'
import { Temporal } from 'temporal-polyfill'

import { db } from '../../src/prisma/db'
import { requireAuth } from '../auth/auth.middleware'

import relationshipsRouter from './users.relationships.routes'
import directoryRouter from './users.directory.routes'
import avatarRouter from './users.avatar.routes'

const router = Router()

router.use('/', avatarRouter)
router.use('/directory', directoryRouter)
router.use('/', relationshipsRouter)

const favoritesVisibilitySchema = z.object({
  favoritesArePublic: z.boolean(),
})

function isValidDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false
  }

  const date = new Date(`${value}T00:00:00.000Z`)

  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  )
}

// Validation
const updateUserSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email()
      .max(254)
      .transform((value) => value.toLowerCase())
      .optional(),

    username: z
      .string()
      .trim()
      .min(3)
      .max(50)
      .regex(
        /^[a-zA-Z0-9_]+$/,
        'Username can only contain letters, numbers and underscores',
      )
      .optional(),

    name: z.string().trim().min(1).max(100).optional(),

    nameIsPublic: z.boolean().optional(),

    birthDate: z
      .string()
      .refine(isValidDateOnly, 'Invalid date of birth')
      .nullable()
      .optional(),

    birthDateIsPublic: z.boolean().optional(),

    gender: z.string().trim().min(1).max(100).nullable().optional(),

    genderIsPublic: z.boolean().optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'At least one field must be provided',
  })

// Helpers

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'sqlState' in error &&
    error.sqlState === '23505'
  )
}

function parseUserId(value: string | string[] | undefined): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    return null
  }

  const id = Number(value)

  return Number.isSafeInteger(id) ? id : null
}

// List users (only the authenticated user's own record)
router.get('/', requireAuth, async (req, res) => {
  const users = await db.orm.public.User.where({ id: req.auth!.userId })
    .select(
      'id',
      'email',
      'username',
      'name',
      'nameIsPublic',
      'birthDate',
      'birthDateIsPublic',
      'gender',
      'genderIsPublic',
      'createdAt',
    )
    .all()

  res.json({ data: users })
})

// Get user
router.get('/:id', requireAuth, async (req, res) => {
  const id = parseUserId(req.params.id)

  if (id === null) {
    res.status(400).json({ error: 'Invalid user ID' })
    return
  }

  if (id !== req.auth!.userId) {
    res.status(404).json({ error: 'User not found' })
    return
  }

  const user = await db.orm.public.User.where({ id })
    .select(
      'id',
      'email',
      'username',
      'name',
      'nameIsPublic',
      'birthDate',
      'birthDateIsPublic',
      'gender',
      'genderIsPublic',
      'createdAt',
    )
    .first()

  if (!user) {
    res.status(404).json({ error: 'User not found' })
    return
  }

  res.json({ data: user })
})

// Update user
router.patch('/:id', requireAuth, async (req, res) => {
  const id = parseUserId(req.params.id)

  if (id === null) {
    res.status(400).json({ error: 'Invalid user ID' })
    return
  }

  if (id !== req.auth!.userId) {
    res.status(404).json({ error: 'User not found' })
    return
  }

  const parsed = updateUserSchema.safeParse(req.body)

  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid user data',
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    })
    return
  }

  let user

  try {
    const { birthDate, ...otherData } = parsed.data

    const updateData = {
      ...otherData,
      ...(birthDate !== undefined
        ? {
            birthDate:
              birthDate === null ? null : Temporal.PlainDate.from(birthDate),
          }
        : {}),
    }

    user = await db.orm.public.User.where({ id }).update(updateData)
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      res.status(409).json({
        error: 'Email or username is already taken',
      })
      return
    }

    throw error
  }

  if (!user) {
    res.status(404).json({ error: 'User not found' })
    return
  }

  res.json({
    data: {
      id: user.id,
      email: user.email,
      username: user.username,
      name: user.name,
      nameIsPublic: user.nameIsPublic,
      birthDate: user.birthDate,
      birthDateIsPublic: user.birthDateIsPublic,
      gender: user.gender,
      genderIsPublic: user.genderIsPublic,
      createdAt: user.createdAt,
    },
  })
})

// Update favorite visibility.
router.patch('/:id/favorites-visibility', requireAuth, async (req, res) => {
  const id = parseUserId(req.params.id)

  if (id === null) {
    return res.status(400).json({ error: 'Invalid user ID' })
  }

  if (id !== req.auth!.userId) {
    return res.status(404).json({ error: 'User not found' })
  }

  const parsed = favoritesVisibilitySchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid favorites visibility setting',
    })
  }

  const user = await db.orm.public.User.where({ id }).update({
    favoritesArePublic: parsed.data.favoritesArePublic,
  })

  if (!user) {
    return res.status(404).json({ error: 'User not found' })
  }

  return res.json({
    data: {
      favoritesArePublic: user.favoritesArePublic,
    },
  })
})

// Delete user
router.delete('/:id', requireAuth, async (req, res) => {
  const id = parseUserId(req.params.id)

  if (id === null) {
    res.status(400).json({ error: 'Invalid user ID' })
    return
  }

  if (id !== req.auth!.userId) {
    res.status(404).json({ error: 'User not found' })
    return
  }

  const user = await db.orm.public.User.where({ id }).delete()

  if (!user) {
    res.status(404).json({ error: 'User not found' })
    return
  }

  res.status(204).send()
})

export default router
