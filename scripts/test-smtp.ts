import 'dotenv/config'
import { verifyEmailTransport } from '../server/email/email.service'

await verifyEmailTransport()
console.log('SMTP connection verified successfully')
