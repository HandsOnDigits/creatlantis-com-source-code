import { api } from './client'

export type LegalDocumentType = 'TERMS_OF_USE' | 'PRIVACY_POLICY'

export interface PendingLegalDocument {
  document: LegalDocumentType
  version: string
  title: string
  url: string
  effectiveAt: string
  summary: string
}

interface PendingLegalDocumentsResponse {
  data: {
    documents: PendingLegalDocument[]
  }
}

export const legalApi = {
  async getPending(): Promise<PendingLegalDocument[]> {
    const response =
      await api.get<PendingLegalDocumentsResponse>('/api/legal/updates')

    return response.data.documents
  },

  async acknowledge(
    acknowledgments: {
      document: LegalDocumentType
      version: string
    }[],
  ): Promise<void> {
    await api.post('/api/legal/acknowledgments', { acknowledgments })
  },

  async getCurrent(): Promise<PendingLegalDocument[]> {
    const response = await api.get<PendingLegalDocumentsResponse>(
      '/api/legal/documents',
    )

    return response.data.documents
  },
}
