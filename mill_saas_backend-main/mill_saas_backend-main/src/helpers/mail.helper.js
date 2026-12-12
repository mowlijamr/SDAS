import 'dotenv/config';
import formData from 'form-data';
import Mailgun from 'mailgun.js';
import logger from './logger.js';

const mailgun = new Mailgun(formData);

const MAILGUN_API_BASE = process.env.MAILGUN_API_BASE || 'https://api.eu.mailgun.net';
const MAILGUN_API_KEY = process.env.MAILGUN_API_KEY || '';
const MAILGUN_DOMAIN = process.env.MAILGUN_DOMAIN || '';
const MAILGUN_FROM = process.env.MAILGUN_FROM || 'SDAS <no-reply@example.com>';
let mg = null;
if (!MAILGUN_API_KEY || !MAILGUN_DOMAIN) {
  logger.warn(
    {
      hasKey: !!MAILGUN_API_KEY,
      hasDomain: !!MAILGUN_DOMAIN
    },
    'MAILGUN_API_KEY or MAILGUN_DOMAIN not set – email sending will be disabled.'
  );
} else {
  mg = mailgun.client({
    username: 'api',
    key: MAILGUN_API_KEY,
    url: MAILGUN_API_BASE
  });
  logger.info({ baseUrl: MAILGUN_API_BASE, domain: MAILGUN_DOMAIN }, 'Mailgun client initialised');
}

export async function sendMail({ to, subject, text }) {
  if (!mg) {
    logger.error({ to, subject }, 'Mail could not be sent – Mailgun not configured (missing key/domain)');
    return;
  }

  const recipients = Array.isArray(to) ? to.filter(Boolean) : [to].filter(Boolean);
  if (!recipients.length) {
    logger.warn('sendMail called with empty recipients');
    return;
  }

  logger.info({ to: recipients, subject }, 'Sending email via Mailgun');

  const res = await mg.messages.create(MAILGUN_DOMAIN, {
    from: MAILGUN_FROM,
    to: recipients,
    subject,
    text
  });

  logger.info({ to: recipients, subject, id: res.id, message: res.message }, 'Mail sent via Mailgun');
}
