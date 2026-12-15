import { Router } from 'express'
import { z } from 'zod'

import { requireMfaVerifiedAdmin } from '../middleware/auth.middleware'
import { requireModerator } from '../middleware/require-moderator'

import {
  ReportWatchlistError,
  updateReportWatchlist,
} from './report-watchlist.service'

const router = Router()

async function handleReportWatchlist(
  req: import('express').Request,
  res: import('express').Response,
  next: import('express').NextFunction,
  watchlisted: boolean,
) {
  try {
    const parsedId = z.string().uuid().safeParse(req.params.reportId)

    if (!parsedId.success) {
      return res.status(400).json({
        error: 'Invalid report ID.',
      })
    }

    if (!req.adminAuth) {
      return res.status(401).json({
        error: 'Authentication required.',
      })
    }

    const result = await updateReportWatchlist({
      reportId: parsedId.data,
      adminId: req.adminAuth.adminId,
      watchlisted,
    })

    return res.json({
      success: true,
      ...result,
    })
  } catch (error) {
    if (error instanceof ReportWatchlistError) {
      return res.status(error.statusCode).json({
        error: error.message,
      })
    }

    next(error)
  }
}

router.post(
  '/reports/:reportId/watchlist',
  requireMfaVerifiedAdmin,
  requireModerator,
  (req, res, next) => handleReportWatchlist(req, res, next, true),
)

router.delete(
  '/reports/:reportId/watchlist',
  requireMfaVerifiedAdmin,
  requireModerator,
  (req, res, next) => handleReportWatchlist(req, res, next, false),
)

export default router
