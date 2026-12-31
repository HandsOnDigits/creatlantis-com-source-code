import { Router } from 'express'
import { z } from 'zod'

import { db } from '../../src/prisma/db'
import { requireAuth } from '../auth/auth.middleware'
import { LEGAL_DOCUMENTS } from './legal-documents'

const router = Router()

const acknowledgeSchema = z.object({
  acknowledgments: z
    .array(
      z.object({
        document: z.enum(['TERMS_OF_USE', 'PRIVACY_POLICY']),
        version: z.string().trim().min(1).max(20),
      }),
    )
    .min(1)
    .max(2),
})

router.get('/documents', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store')

  res.json({
    data: {
      documents: LEGAL_DOCUMENTS,
    },
  })
})

router.get('/updates', requireAuth, async (req, res, next) => {
  try {
    const userId = req.auth!.userId

    const pendingDocuments = await Promise.all(
      LEGAL_DOCUMENTS.map(async (document) => {
        const acknowledgment =
          await db.orm.public.LegalDocumentAcknowledgment.where({
            userId,
            document: document.document,
            version: document.version,
          }).first()

        return acknowledgment ? null : document
      }),
    )

    res.setHeader('Cache-Control', 'no-store')

    res.json({
      data: {
        documents: pendingDocuments.filter((document) => document !== null),
      },
    })
  } catch (error) {
    next(error)
  }
})

router.post('/acknowledgments', requireAuth, async (req, res, next) => {
  try {
    const parsed = acknowledgeSchema.safeParse(req.body)

    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid legal acknowledgment data.',
        details: parsed.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      })
      return
    }

    const { acknowledgments } = parsed.data
    const userId = req.auth!.userId

    // Reject duplicate document entries.
    const submittedDocuments = acknowledgments.map(
      (acknowledgment) => acknowledgment.document,
    )

    if (new Set(submittedDocuments).size !== submittedDocuments.length) {
      res.status(400).json({
        error: 'Each legal document may only be acknowledged once.',
      })
      return
    }

    // Verify every submitted version before writing anything.
    for (const acknowledgment of acknowledgments) {
      const currentDocument = LEGAL_DOCUMENTS.find(
        (document) => document.document === acknowledgment.document,
      )

      if (
        !currentDocument ||
        currentDocument.version !== acknowledgment.version
      ) {
        res.status(409).json({
          error:
            'A legal document has been updated. Please reload and review the current version.',
        })
        return
      }
    }

    for (const acknowledgment of acknowledgments) {
      const existing = await db.orm.public.LegalDocumentAcknowledgment.where({
        userId,
        document: acknowledgment.document,
        version: acknowledgment.version,
      }).first()

      if (!existing) {
        await db.orm.public.LegalDocumentAcknowledgment.create({
          userId,
          document: acknowledgment.document,
          version: acknowledgment.version,
        })
      }
    }

    res.json({
      message: 'Legal documents acknowledged successfully.',
    })
  } catch (error) {
    next(error)
  }
})

export default router
