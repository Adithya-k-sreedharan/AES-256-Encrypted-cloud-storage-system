export class EmailService {
    /**
     * Sends an OTP email successfully. (Mock implementation)
     */
    public async sendOTPEmail(email: string, filename: string, otp: string): Promise<void> {
        console.log(`\n==================================================`);
        console.log(`✉️  EMAIL SENT TO: ${email}`);
        console.log(`SUBJECT: Access Granted - Your Secure OTP for ${filename}`);
        console.log(`--------------------------------------------------`);
        console.log(`You have been granted access to download ${filename}.`);
        console.log(`Your secure OTP is: ${otp}`);
        console.log(`This code will expire in 10 minutes (Max 3 attempts).`);
        console.log(`Do not share this code with anyone.`);
        console.log(`==================================================\n`);
    }
}

export const emailService = new EmailService();
