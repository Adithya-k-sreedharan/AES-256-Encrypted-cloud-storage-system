import { Response } from 'express';
import { prisma } from '../prisma';
import { AuthRequest } from '../middleware/auth';
import { generateNumericOTP } from '../utils/otpGenerator';
import { sendOTP } from '../services/emailService';
import * as argon2 from 'argon2';
import { cryptoEngine } from '../crypto';
import { kmsVault } from '../kms';
import { cloudStorage } from '../storage';

export const sendShareOtp = async (req: AuthRequest, res: Response) => {
    const { fileId, email } = req.body;
    const ownerId = req.user!.userId;

    try {
        const file = await prisma.file.findUnique({ where: { id: fileId } });
        if (!file || file.userId !== ownerId) {
            return res.status(403).json({ error: 'Not authorized to share this file' });
        }

        const recipient = await prisma.user.findUnique({ where: { email } });
        if (!recipient) {
            return res.status(404).json({ error: 'Recipient email not found in system' });
        }
        if (recipient.id === ownerId) {
            return res.status(400).json({ error: 'Cannot share with yourself' });
        }

        const otp = generateNumericOTP(6);
        const otpHash = await argon2.hash(otp);

        const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

        await prisma.sharedFile.create({
            data: {
                fileId,
                ownerId,
                recipientEmail: email,
                otpHash,
                expiresAt,
                maxAttempts: 5
            }
        });

        await sendOTP(email, otp);

        await prisma.auditLog.create({
            data: { action: 'OTP_SENT', userId: ownerId, ipAddress: req.ip }
        });
        await prisma.auditLog.create({
            data: { action: 'FILE_SHARED', userId: ownerId, ipAddress: req.ip }
        });

        res.json({ message: 'OTP sent successfully' });
    } catch (error: any) {
        res.status(500).json({ error: error.message || 'Server error' });
    }
};

export const accessSharedFile = async (req: AuthRequest, res: Response) => {
    const { fileId, otp } = req.body;
    const recipientId = req.user!.userId;

    try {
        const recipient = await prisma.user.findUnique({ where: { id: recipientId } });
        if (!recipient) return res.status(404).json({ error: 'User not found' });

        const sharedRecords = await prisma.sharedFile.findMany({
            where: {
                fileId,
                recipientEmail: recipient.email
            },
            orderBy: { createdAt: 'desc' }
        });

        if (sharedRecords.length === 0) {
            return res.status(404).json({ error: 'No share record found' });
        }

        const record = sharedRecords[0];

        if (new Date() > record.expiresAt) {
            await prisma.auditLog.create({
                data: { action: 'SHARE_ACCESS_FAILED', userId: recipientId, ipAddress: req.ip }
            });
            return res.status(400).json({ error: 'OTP has expired' });
        }

        if (record.attempts >= record.maxAttempts) {
            await prisma.auditLog.create({
                data: { action: 'SHARE_ACCESS_FAILED', userId: recipientId, ipAddress: req.ip }
            });
            return res.status(400).json({ error: 'Maximum attempts reached' });
        }

        const isMatch = await argon2.verify(record.otpHash, otp);
        if (!isMatch) {
            await prisma.sharedFile.update({
                where: { id: record.id },
                data: { attempts: record.attempts + 1 }
            });
            await prisma.auditLog.create({
                data: { action: 'SHARE_ACCESS_FAILED', userId: recipientId, ipAddress: req.ip }
            });
            return res.status(400).json({ error: 'Invalid OTP' });
        }

        // Access Granted - Decrypt and stream
        await prisma.auditLog.create({
            data: { action: 'SHARE_ACCESS_GRANTED', userId: recipientId, ipAddress: req.ip }
        });

        const fileRecord = await prisma.file.findUnique({
            where: { id: fileId },
            include: { metadata: true, keyFragment: true }
        });

        if (!fileRecord || !fileRecord.metadata || !fileRecord.keyFragment) {
            return res.status(500).json({ error: 'File data corrupt' });
        }

        const fragmentBHex = await kmsVault.retrieveFragmentB(fileRecord.keyFragment.kmsReferenceB);
        const readStream = cloudStorage.createDownloadStream(fileRecord.cloudStorageKey);
        
        const decryptStream = cryptoEngine.decryptStream(
            readStream,
            fileRecord.keyFragment.fragmentA,
            fragmentBHex,
            fileRecord.metadata.iv,
            fileRecord.metadata.authTag
        );

        res.setHeader('Content-Disposition', `attachment; filename="${fileRecord.filename}"`);
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');

        decryptStream.pipe(res);

    } catch (error: any) {
        console.error('Decryption streaming error:', error);
        if (!res.headersSent) {
            res.status(500).json({ error: error.message || 'Server error during decryption' });
        } else {
            res.end();
        }
    }
};

export const getReceivedShares = async (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;
    try {
        const user = await prisma.user.findUnique({ where: { id: userId } });
        if (!user) return res.status(404).json({ error: 'User not found' });

        // Get unique files shared with this email
        const shares = await prisma.sharedFile.findMany({
            where: { recipientEmail: user.email },
            include: {
                file: true,
                owner: { select: { email: true } }
            },
            distinct: ['fileId'],
            orderBy: { createdAt: 'desc' }
        });

        const formatted = shares.map(s => ({
            fileId: s.fileId,
            filename: s.file.filename,
            ownerEmail: s.owner.email,
            createdAt: s.createdAt
        }));

        res.json({ sharedFiles: formatted });
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch shares' });
    }
};
