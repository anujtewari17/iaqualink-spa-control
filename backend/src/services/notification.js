import nodemailer from 'nodemailer';
import twilio from 'twilio';
import dotenv from 'dotenv';

dotenv.config();

class NotificationService {
  constructor() {
    this.email = process.env.NOTIFY_EMAIL;
    this.phone = process.env.NOTIFY_PHONE;

    this.resendKey = process.env.RESEND_API_KEY;
    if (this.email && !this.resendKey && process.env.SMTP_HOST) {
      this.mailTransport = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: parseInt(process.env.SMTP_PORT, 10) || 587,
        secure: process.env.SMTP_SECURE === 'true',
        auth: process.env.SMTP_USER
          ? {
              user: process.env.SMTP_USER,
              pass: process.env.SMTP_PASS,
            }
          : undefined,
      });
    }

    if (this.phone) {
      const sid = process.env.TWILIO_ACCOUNT_SID;
      const token = process.env.TWILIO_AUTH_TOKEN;
      if (sid && token) {
        this.twilioClient = twilio(sid, token);
        this.twilioFrom = process.env.TWILIO_FROM_NUMBER;
      }
    }
  }

  get channels() {
    const channels = [];
    if (this.email && (this.resendKey || this.mailTransport)) channels.push('Email');
    if (this.phone && this.twilioClient && this.twilioFrom) channels.push('SMS');
    return channels;
  }

  async sendEmail(subject, text) {
    if (!this.channels.includes('Email')) return false;
    try {
      if (this.resendKey) {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
          headers: { Authorization: 'Bearer ' + this.resendKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: process.env.RESEND_FROM || 'Spa Alerts <onboarding@resend.dev>',
            to: [this.email], subject, text
          })
        });
        if (!response.ok || !(await response.json()).id) {
          console.error('[Alerts] Resend did not accept email', response.status);
          return false;
        }
      } else {
        const result = await this.mailTransport.sendMail({
          from: process.env.SMTP_FROM || this.email, to: this.email, subject, text
        });
        if (!result.accepted?.length) return false;
      }
      console.log('[Alerts] Email accepted by provider');
      return true;
    } catch {
      console.error('[Alerts] Email submission failed');
      return false;
    }
  }

  async notify(message, subject = 'Spa Notification') {
    if (!this.channels.length) console.warn('[Alerts] No external notification channel configured');
    const emailAccepted = await this.sendEmail(subject, message);
    if (this.phone && this.twilioClient && this.twilioFrom) {
      try {
        await this.twilioClient.messages.create({
          body: message,
          from: this.twilioFrom,
          to: this.phone,
        });
        console.log('Notification SMS sent');
      } catch (err) {
        console.error('Failed to send SMS:', err.message);
      }
    }
    return emailAccepted;
  }
}

export default new NotificationService();
