const nodemailer = require('nodemailer');

const createTransporter = () => {
  if (process.env.EMAIL_USER && process.env.EMAIL_PASS) {
    const cleanUser = process.env.EMAIL_USER.trim();
    const cleanPass = process.env.EMAIL_PASS.trim().replace(/\s+/g, '');
    return nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: cleanUser,
        pass: cleanPass
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 10000
    });
  }
  return null;
};

/**
 * Send Email Verification Link & OTP
 */
exports.sendVerificationEmail = async (toEmail, userName, verificationCode, verificationLink) => {
  console.log(`\n================== [DRIVEMATE EMAIL DISPATCH] ==================`);
  console.log(`To: ${toEmail} (${userName})`);
  console.log(`Type: Email Verification`);
  console.log(`6-Digit OTP Code: ${verificationCode}`);
  console.log(`Direct Link: ${verificationLink}`);
  console.log(`================================================================\n`);

  try {
    const transporter = createTransporter();
    if (!transporter) {
      console.warn('[DriveMate Email] No SMTP credentials. Verification Code:', verificationCode);
      return { success: true, simulated: true, otp: verificationCode };
    }

    const mailOptions = {
      from: `"DriveMate India" <${process.env.EMAIL_USER}>`,
      to: toEmail,
      subject: `Verify Your DriveMate Account (Code: ${verificationCode})`,
      html: `
        <div style="font-family: 'Plus Jakarta Sans', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #FAF8F4; padding: 24px; border-radius: 12px; border: 1px solid #EBE6DA;">
          <div style="text-align: center; margin-bottom: 20px;">
            <h1 style="color: #1E3F20; margin: 0; font-size: 26px; letter-spacing: -0.5px;">DriveMate</h1>
            <p style="color: #D4A373; font-style: italic; margin: 4px 0 0 0; font-size: 13px;">Rent the drive, own the journey.</p>
          </div>
          
          <div style="background: #FFFFFF; padding: 28px; border-radius: 10px; border: 1px solid #EBE6DA;">
            <h2 style="color: #1E3F20; font-size: 20px; margin-top: 0;">Welcome to DriveMate, ${userName}!</h2>
            <p style="color: #526354; font-size: 15px; line-height: 1.6;">
              Thank you for registering with DriveMate India. Please verify your email address to unlock self-drive car and bike bookings.
            </p>
            
            <div style="text-align: center; margin: 28px 0;">
              <div style="display: inline-block; background: #1E3F20; color: #D4A373; font-size: 28px; font-weight: 800; letter-spacing: 6px; padding: 14px 28px; border-radius: 8px;">
                ${verificationCode}
              </div>
              <p style="color: #7A8D7C; font-size: 13px; margin-top: 8px;">This verification code is valid for 1 hour.</p>
            </div>

            <div style="text-align: center; margin-top: 20px;">
              <a href="${verificationLink}" style="display: inline-block; background: #D4A373; color: #142B16; font-weight: 700; font-size: 15px; text-decoration: none; padding: 12px 28px; border-radius: 30px;">
                Click Here to Verify Instantly &rarr;
              </a>
            </div>
          </div>
          
          <div style="text-align: center; margin-top: 20px; color: #7A8D7C; font-size: 12px;">
            <p>&copy; 2026 DriveMate Mobility India Pvt. Ltd. | 24/7 Pan-India Highway Support</p>
          </div>
        </div>
      `
    };

    const sendPromise = transporter.sendMail(mailOptions);
    const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('SMTP Timeout')), 12000));
    const info = await Promise.race([sendPromise, timeoutPromise]);

    console.log('[DriveMate Email] Verification email dispatched successfully:', info?.messageId);
    return { success: true, messageId: info?.messageId, otp: verificationCode };
  } catch (error) {
    console.warn('[DriveMate Email] Live SMTP notice (fallback code active):', error.message);
    return { success: true, simulated: true, otp: verificationCode };
  }
};

/**
 * Send Password Reset Email
 */
exports.sendPasswordResetEmail = async (toEmail, userName, resetCode, resetLink) => {
  console.log(`\n============== [DRIVEMATE PASSWORD RESET DISPATCH] ==============`);
  console.log(`To: ${toEmail} (${userName})`);
  console.log(`Type: Password Reset`);
  console.log(`6-Digit Reset Code: ${resetCode}`);
  console.log(`Direct Link: ${resetLink}`);
  console.log(`=================================================================\n`);

  try {
    const transporter = createTransporter();
    if (!transporter) {
      console.warn('[DriveMate Email] No SMTP credentials. Reset Code:', resetCode);
      return { success: true, simulated: true, otp: resetCode };
    }

    const mailOptions = {
      from: `"DriveMate Support" <${process.env.EMAIL_USER}>`,
      to: toEmail,
      subject: `Reset Your DriveMate Password (Code: ${resetCode})`,
      html: `
        <div style="font-family: 'Plus Jakarta Sans', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #FAF8F4; padding: 24px; border-radius: 12px; border: 1px solid #EBE6DA;">
          <div style="text-align: center; margin-bottom: 20px;">
            <h1 style="color: #1E3F20; margin: 0; font-size: 26px;">DriveMate</h1>
            <p style="color: #D4A373; font-style: italic; margin: 4px 0 0 0; font-size: 13px;">Account Security</p>
          </div>
          
          <div style="background: #FFFFFF; padding: 28px; border-radius: 10px; border: 1px solid #EBE6DA;">
            <h2 style="color: #1E3F20; font-size: 20px; margin-top: 0;">Password Reset Request</h2>
            <p style="color: #526354; font-size: 15px; line-height: 1.6;">
              We received a request to reset your DriveMate account password. Use the verification code below or click the direct button.
            </p>
            
            <div style="text-align: center; margin: 28px 0;">
              <div style="display: inline-block; background: #1E3F20; color: #D4A373; font-size: 28px; font-weight: 800; letter-spacing: 6px; padding: 14px 28px; border-radius: 8px;">
                ${resetCode}
              </div>
              <p style="color: #7A8D7C; font-size: 13px; margin-top: 8px;">Valid for 1 hour. If you did not request this, you can safely ignore this email.</p>
            </div>

            <div style="text-align: center; margin-top: 20px;">
              <a href="${resetLink}" style="display: inline-block; background: #D4A373; color: #142B16; font-weight: 700; font-size: 15px; text-decoration: none; padding: 12px 28px; border-radius: 30px;">
                Reset Password Now &rarr;
              </a>
            </div>
          </div>
          
          <div style="text-align: center; margin-top: 20px; color: #7A8D7C; font-size: 12px;">
            <p>&copy; 2026 DriveMate Mobility India Pvt. Ltd. | 24/7 Support Hotline: +91 1800-DRIVEMATE</p>
          </div>
        </div>
      `
    };

    const sendPromise = transporter.sendMail(mailOptions);
    const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('SMTP Timeout')), 12000));
    const info = await Promise.race([sendPromise, timeoutPromise]);

    console.log('[DriveMate Email] Password reset email dispatched successfully:', info?.messageId);
    return { success: true, messageId: info?.messageId, otp: resetCode };
  } catch (error) {
    console.warn('[DriveMate Email] Live SMTP notice (fallback code active):', error.message);
    return { success: true, simulated: true, otp: resetCode };
  }
};
