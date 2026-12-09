export function getMemberDuration(createdAt: string): string {
  const joined = new Date(createdAt)
  const now = new Date()

  if (Number.isNaN(joined.getTime()) || joined > now) {
    return ''
  }

  let years = now.getFullYear() - joined.getFullYear()
  let months = now.getMonth() - joined.getMonth()
  let days = now.getDate() - joined.getDate()

  if (days < 0) {
    months--
  }

  if (months < 0) {
    years--
    months += 12
  }

  const parts: string[] = []

  if (years > 0) {
    parts.push(`${years} ${years === 1 ? 'year' : 'years'}`)
  }

  if (months > 0) {
    parts.push(`${months} ${months === 1 ? 'month' : 'months'}`)
  }

  if (parts.length === 0) {
    return 'Less than a month'
  }

  return parts.join(', ')
}
