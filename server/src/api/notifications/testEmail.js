import { emailEnabled, sendEmail } from './email.js';

// npm run email:test -- you@example.com
// Sends one sample notification, to check the SMTP settings in .env.

const to = process.argv[2];

if (!to) {
  console.error('Give an address: npm run email:test -- you@example.com');
  process.exit(1);
}
if (!emailEnabled()) {
  console.error('Email is off: set SMTP_HOST, SMTP_USER and SMTP_PASS in server/.env (see .env.example).');
  process.exit(1);
}

const sent = await sendEmail(to, {
  title: 'QueueSmart: test email',
  message: 'Email notifications are working. Patients will get their check-in, head-to-the-office and your-turn notices here.',
});

console.log(sent ? `Sent to ${to}.` : 'Not sent: see the error above.');
process.exit(sent ? 0 : 1);
