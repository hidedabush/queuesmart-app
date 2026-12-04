import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as db from '../fakes/db.js';

// The email channel (src/api/notifications/email.js) with nodemailer
// replaced, so nothing leaves the machine.
const mail = vi.hoisted(() => ({
  sendMail: vi.fn(),
  createTransport: vi.fn(),
}));

vi.mock('nodemailer', () => ({
  default: { createTransport: mail.createTransport },
}));

const email = await import('../../src/api/notifications/email.js');
const notifications = await import('../../src/api/notifications/notificationService.js');

const SMTP = {
  SMTP_HOST: 'smtp.example.com',
  SMTP_USER: 'clinic@example.com',
  SMTP_PASS: 'app-password',
};

function setSmtp(settings) {
  for (const [key, value] of Object.entries(settings)) vi.stubEnv(key, value);
}

beforeEach(() => {
  mail.sendMail.mockReset().mockResolvedValue({ messageId: 'm1' });
  mail.createTransport.mockReset().mockReturnValue({ sendMail: mail.sendMail });
  email.resetEmailTransport();
  setSmtp({ SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', SMTP_PORT: '', MAIL_FROM: '' });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const notice = { title: 'Sick Visit: it’s your turn', message: 'Please come to the front desk now.' };

describe('emailEnabled', () => {
  it('is off until host, user and password are all set', () => {
    expect(email.emailEnabled()).toBe(false);
    setSmtp({ SMTP_HOST: 'smtp.example.com', SMTP_USER: 'clinic@example.com' });
    expect(email.emailEnabled()).toBe(false);
    setSmtp(SMTP);
    expect(email.emailEnabled()).toBe(true);
  });
});

describe('sendEmail', () => {
  it('does nothing while email is off', async () => {
    expect(await email.sendEmail('ana@example.com', notice)).toBe(false);
    expect(mail.createTransport).not.toHaveBeenCalled();
  });

  it('does nothing without an address', async () => {
    setSmtp(SMTP);
    expect(await email.sendEmail('', notice)).toBe(false);
    expect(mail.sendMail).not.toHaveBeenCalled();
  });

  it('sends the title as the subject over an encrypted port 465 by default', async () => {
    setSmtp(SMTP);

    expect(await email.sendEmail('ana@example.com', notice)).toBe(true);
    expect(mail.createTransport).toHaveBeenCalledWith({
      host: 'smtp.example.com',
      port: 465,
      secure: true,
      auth: { user: 'clinic@example.com', pass: 'app-password' },
    });
    expect(mail.sendMail).toHaveBeenCalledWith({
      from: 'QueueSmart <clinic@example.com>',
      to: 'ana@example.com',
      subject: notice.title,
      text: `${notice.message}\n\nQueueSmart`,
    });
  });

  it('uses STARTTLS on another port and the MAIL_FROM sender', async () => {
    setSmtp({ ...SMTP, SMTP_PORT: '587', MAIL_FROM: 'Clinic <desk@example.com>' });

    await email.sendEmail('ana@example.com', notice);
    expect(mail.createTransport).toHaveBeenCalledWith(expect.objectContaining({ port: 587, secure: false }));
    expect(mail.sendMail).toHaveBeenCalledWith(expect.objectContaining({ from: 'Clinic <desk@example.com>' }));
  });

  it('builds the connection once and reuses it', async () => {
    setSmtp(SMTP);
    await email.sendEmail('ana@example.com', notice);
    await email.sendEmail('ben@example.com', notice);
    expect(mail.createTransport).toHaveBeenCalledTimes(1);
    expect(mail.sendMail).toHaveBeenCalledTimes(2);
  });

  it('logs a failure with the address masked instead of throwing', async () => {
    setSmtp(SMTP);
    mail.sendMail.mockRejectedValue(new Error('Invalid login'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(await email.sendEmail('ana@example.com', notice)).toBe(false);
    expect(log).toHaveBeenCalledWith('[email -> an***@example.com] not sent: Invalid login');
  });
});

describe('notifications with email set up', () => {
  const patientEntry = () => ({ ...db.find('queueEntries', 'q-seed-1'), id: 'q-test', userId: 'u-patient' });
  const sickVisit = { id: 's1', name: 'Sick Visit' };

  it('emails the patient and records the email channel', async () => {
    setSmtp(SMTP);

    const sent = await notifications.notifyCalled(patientEntry(), sickVisit);

    expect(sent.channels).toEqual(['in-app', 'sms', 'email']);
    expect(mail.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'patient@queuesmart.test', subject: 'Sick Visit: it’s your turn' })
    );
  });

  it('never puts the visit reason in the email', async () => {
    setSmtp(SMTP);
    const entry = patientEntry();
    await notifications.notifyJoined(entry, sickVisit, 2, { low: 5, high: 10 });

    expect(mail.sendMail).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(mail.sendMail.mock.calls)).not.toContain(entry.reason);
  });

  it('still saves the in-app notice when the mail server fails', async () => {
    setSmtp(SMTP);
    mail.sendMail.mockRejectedValue(new Error('Connection timeout'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    const sent = await notifications.notifyCalled(patientEntry(), sickVisit);

    expect(sent.type).toBe('called');
    expect(db.all('notifications')).toHaveLength(1);
    await vi.waitFor(() => expect(log).toHaveBeenCalledTimes(1));
  });

  it('sends nothing and keeps the old channels while email is off', async () => {
    const sent = await notifications.notifyCalled(patientEntry(), sickVisit);

    expect(sent.channels).toEqual(['in-app', 'sms']);
    expect(mail.sendMail).not.toHaveBeenCalled();
  });
});
