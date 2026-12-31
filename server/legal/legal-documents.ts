export const LEGAL_DOCUMENTS = [
  {
    document: 'TERMS_OF_USE',
    version: '1.0',
    title: 'Terms of Use',
    url: '/themes-of-service.html',
    effectiveAt: '2026-12-31',
    summary: 'Please review the current Terms of Use.',
  },
  {
    document: 'PRIVACY_POLICY',
    version: '1.0',
    title: 'Privacy Policy',
    url: '/private-policy.html',
    effectiveAt: '2026-12-31',
    summary: 'Please review the current Privacy Policy.',
  },
] as const

export type LegalDocumentType = (typeof LEGAL_DOCUMENTS)[number]['document']
