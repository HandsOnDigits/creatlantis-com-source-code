import nodemailer from 'nodemailer'

const smtpHost = process.env['SMTP_HOST']
const smtpPort = Number(process.env['SMTP_PORT'] ?? 587)
const smtpSecure = process.env['SMTP_SECURE'] === 'true'
const smtpUser = process.env['SMTP_USER']
const smtpPass = process.env['SMTP_PASS']
const smtpFrom = process.env['SMTP_FROM']

function getTransport() {
  if (!smtpHost || !smtpUser || !smtpPass || !smtpFrom) {
    throw new Error('SMTP configuration is incomplete')
  }

  if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
    throw new Error('SMTP_PORT must be a valid port number')
  }

  return nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpSecure,
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  })
}

export async function verifyEmailTransport(): Promise<void> {
  const transport = getTransport()
  await transport.verify()
}

export async function sendEmailVerificationMessage(
  email: string,
  verificationUrl: string,
): Promise<void> {
  const transport = getTransport()

  await transport.sendMail({
    from: smtpFrom,
    to: email,
    subject: 'Verify your CreAtlantis email address',
    text: [
      'Welcome to CreAtlantis!',
      '',
      'Please verify your email address by opening this link:',
      verificationUrl,
      '',
      'This link expires in 24 hours.',
      'If you did not create this account, you can ignore this email.',
    ].join('\n'),
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #222;">
        <h2>Welcome to CreAtlantis!</h2>
        <p>Please verify your email address by clicking the button below.</p>
        <p>
          <a
            href="${verificationUrl}"
            style="display: inline-block; padding: 12px 20px; background: #222; color: #fff; text-decoration: none; border-radius: 6px;"
          >
            Verify email address
          </a>
        </p>
        <p>This link expires in 24 hours.</p>
        <p>If you did not create this account, you can ignore this email.</p>
      </div>
    `,
  })
}
