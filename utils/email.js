const nodemailer = require('nodemailer');

let transporter = null;

const getEmailConfig = () => {
  const user = process.env.EMAIL_USER || process.env.SMTP_USER;
  const pass = process.env.EMAIL_PASS || process.env.SMTP_PASS;
  if (!user || !pass) {
    const error = new Error('Email service is not configured');
    error.code = 'EMAIL_NOT_CONFIGURED';
    throw error;
  }

  const host = process.env.SMTP_HOST;
  if (!host && user.endsWith('@gmail.com')) {
    return { service: 'gmail', auth: { user, pass } };
  }
  if (!host) {
    const error = new Error('SMTP_HOST is required for non-Gmail email accounts');
    error.code = 'EMAIL_NOT_CONFIGURED';
    throw error;
  }

  const port = Number(process.env.SMTP_PORT) || 587;
  return { host, port, secure: port === 465, auth: { user, pass } };
};

const getTransporter = () => {
  if (!transporter) transporter = nodemailer.createTransport(getEmailConfig());
  return transporter;
};

const sendEmail = async ({ to, subject, html }) => {
  try {
    await getTransporter().sendMail({
      from: process.env.FROM_EMAIL || process.env.EMAIL_USER || process.env.SMTP_USER,
      to,
      subject,
      html,
    });
    if (process.env.NODE_ENV !== 'production') console.log('[Email] Message accepted by provider');
  } catch (error) {
    transporter = null;
    const safeError = new Error('Email delivery failed');
    safeError.code = error.code === 'EMAIL_NOT_CONFIGURED' ? error.code : 'EMAIL_DELIVERY_FAILED';
    throw safeError;
  }
};

const otpEmailHtml = (otp, purpose = 'verification') => `
  <div style="font-family:Inter,sans-serif;max-width:480px;margin:0 auto;padding:32px;background:#f9fafb;border-radius:16px;">
    <div style="background:#2563eb;border-radius:12px;padding:20px;text-align:center;margin-bottom:24px;">
      <h1 style="color:#fff;margin:0;font-size:22px;font-weight:700;">Alumni Bridge</h1>
    </div>
    <h2 style="color:#111827;font-size:18px;margin:0 0 8px;">Your OTP Code</h2>
    <p style="color:#6b7280;font-size:14px;margin:0 0 24px;">
      Use the code below for ${purpose}. It expires in <strong>${process.env.OTP_EXPIRES_MIN || 10} minutes</strong>.
    </p>
    <div style="background:#fff;border:2px dashed #2563eb;border-radius:12px;padding:24px;text-align:center;margin-bottom:24px;">
      <span style="font-size:36px;font-weight:700;letter-spacing:12px;color:#2563eb;">${otp}</span>
    </div>
    <p style="color:#9ca3af;font-size:12px;text-align:center;margin:0;">
      If you didn't request this, you can safely ignore this email.
    </p>
  </div>
`;

module.exports = { sendEmail, otpEmailHtml };
