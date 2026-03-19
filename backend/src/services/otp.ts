import crypto from 'crypto';
import * as argon2 from 'argon2';
import { prisma } from '../prisma';

const OTP_EXPIRY_MINUTES = 10;
const MAX_ATTEMPTS = 3;

export class OTPService {
    /**
     * Generates a 6-digit secure numeric OTP.
     */
    public generateOTP(): string {
        return crypto.randomInt(100000, 999999).toString();
    }

    /**
     * Issues an OTP for a user and file, hashes it, and stores it in OtpCache.
     */
    public async issueOTP(userId: string, fileId: string): Promise<string> {
        // Clear old OTPs for this user/file combo
        await prisma.otpCache.deleteMany({
            where: { userId, fileId }
        });

        const otp = this.generateOTP();
        const otpHash = await argon2.hash(otp);

        const expiresAt = new Date();
        expiresAt.setMinutes(expiresAt.getMinutes() + OTP_EXPIRY_MINUTES);

        await prisma.otpCache.create({
            data: {
                userId,
                fileId,
                otpHash,
                expiresAt,
                attempts: 0
            }
        });

        return otp;
    }

    /**
     * Validates an OTP against the DB. Returns true if valid, false otherwise.
     */
    public async validateOTP(userId: string, fileId: string, otpInput: string): Promise<boolean> {
        const cache = await prisma.otpCache.findFirst({
            where: { userId, fileId },
            orderBy: { expiresAt: 'desc' }
        });

        if (!cache) return false;

        // Check expiry
        if (new Date() > cache.expiresAt) {
            await prisma.otpCache.delete({ where: { id: cache.id } });
            return false;
        }

        // Check attempts
        if (cache.attempts >= MAX_ATTEMPTS) {
            await prisma.otpCache.delete({ where: { id: cache.id } });
            return false;
        }

        // Verify hash
        const isValid = await argon2.verify(cache.otpHash, otpInput);

        if (!isValid) {
            await prisma.otpCache.update({
                where: { id: cache.id },
                data: { attempts: { increment: 1 } }
            });
            return false;
        }

        // Valid OTP -> Burn it (single-use)
        await prisma.otpCache.delete({ where: { id: cache.id } });
        return true;
    }
}

export const otpService = new OTPService();
