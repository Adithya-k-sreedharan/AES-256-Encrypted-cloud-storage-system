import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.EMAIL_USER || '',
        pass: process.env.EMAIL_PASS || ''
    }
});

export const sendOTP = async (email: string, otp: string) => {
    const mailOptions = {
        from: '"SecureVault" <noreply@securevault.com>',
        to: email,
        subject: 'Secure File Share OTP',
        text: `You have received a secure file share.\nUse this OTP to access the file:\n\n${otp}\n\nThis OTP expires in 10 minutes.`
    };

    try {
        if (!process.env.EMAIL_USER) {
            console.log('\n--- EMAIL MOCK (No EMAIL_USER set) ---');
            console.log('To:', mailOptions.to);
            console.log('Subject:', mailOptions.subject);
            console.log('Body:\n' + mailOptions.text);
            console.log('--------------------------------------\n');
            return;
        }
        await transporter.sendMail(mailOptions);
        console.log(`[EmailService] OTP sent to ${email}`);
    } catch (error) {
        console.error('[EmailService] Failed to send email:', error);
        throw new Error('Failed to send OTP email');
    }
};
