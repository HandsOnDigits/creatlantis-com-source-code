import { db } from '../../src/prisma/db'

export class ReportWatchlistError extends Error {
  constructor(
    message: string,
    public readonly statusCode: 404,
  ) {
    super(message)
    this.name = 'ReportWatchlistError'
  }
}

export interface UpdateReportWatchlistInput {
  reportId: string
  adminId: string
  watchlisted: boolean
}

export interface UpdateReportWatchlistResult {
  reportId: string
  watchlisted: boolean
  watchlistedAt: string | null
}

export async function updateReportWatchlist(
  input: UpdateReportWatchlistInput,
): Promise<UpdateReportWatchlistResult> {
  return db.transaction(async (tx) => {
    const report = await tx.orm.public.Report.whereUnique({
      id: input.reportId,
    })
      .forUpdate()
      .first()

    if (!report) {
      throw new ReportWatchlistError('Report not found.', 404)
    }

    const watchlistedAt = input.watchlisted ? new Date().toISOString() : null

    await tx.orm.public.Report.whereUnique({
      id: input.reportId,
    }).update({
      watchlistedAt,
    })

    await tx.orm.public.AdminAuditLog.create({
      adminId: input.adminId,
      event: input.watchlisted
        ? 'REPORT_ADDED_TO_WATCHLIST'
        : 'REPORT_REMOVED_FROM_WATCHLIST',
      targetType: 'REPORT',
      targetId: input.reportId,
      metadata: {
        watchlisted: input.watchlisted,
      },
    })

    return {
      reportId: input.reportId,
      watchlisted: input.watchlisted,
      watchlistedAt,
    }
  })
}
