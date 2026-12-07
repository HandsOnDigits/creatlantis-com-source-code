import type { ReportReason } from '../../api/index'

export interface ReportReasonOption {
  value: ReportReason
  label: string
  description: string
}

export const reportReasons: ReportReasonOption[] = [
  {
    value: 'SPAM',
    label: 'Spam or unwanted content',
    description:
      'Repeated, irrelevant, deceptive, or unwanted promotional content.',
  },
  {
    value: 'HARASSMENT',
    label: 'Harassment or bullying',
    description:
      'Targeted insults, intimidation, or repeated unwanted behaviour.',
  },
  {
    value: 'HATE_SPEECH',
    label: 'Hate speech',
    description:
      'Attacks or dehumanizing language targeting people based on protected characteristics.',
  },
  {
    value: 'INAPPROPRIATE_CONTENT',
    label: 'Inappropriate content',
    description:
      'Content that is offensive or unsuitable for the CreAtlantis community.',
  },
  {
    value: 'VIOLENCE',
    label: 'Violence or threats',
    description:
      'Threats, encouragement of violence, or graphic violent content.',
  },
  {
    value: 'IMPERSONATION',
    label: 'Impersonation',
    description: 'Someone pretending to be another person or organization.',
  },
  {
    value: 'COPYRIGHT',
    label: 'Copyright infringement',
    description:
      'Content that appears to use copyrighted work without permission.',
  },
  {
    value: 'OTHER',
    label: 'Other community guideline violation',
    description:
      'Something that violates community rules but does not fit another category.',
  },
]
