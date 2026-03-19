import { Router, Request, Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { prisma } from '../prisma';
import { requireAuth, AuthRequest } from '../middleware/auth';
import { cryptoEngine } from '../crypto';
import { kmsVault } from '../kms';
import { cloudStorage } from '../storage';
import { scanFile, ensureQuarantineDir } from '../malware';
import { QUARANTINE_PATH } from '../config/env';
import stream from 'stream';
import { v4 as uuidv4 } from 'uuid';

const router = Router();

// ─── Quarantine disk storage ──────────────────────────────────────────────────
// Files land here first, get scanned, and are deleted regardless of outcome.
ensureQuarantineDir();

const quarantineStorage = multer.diskStorage({
    destination: (_req, _file, cb) => {
        cb(null, path.resolve(QUARANTINE_PATH));
    },
    filename: (_req, _file, cb) => {
        cb(null, `${uuidv4()}-${Date.now()}`);
    }
});

const upload = multer({
    storage: quarantineStorage,
    limits: { fileSize: 50 * 1024 * 1024 } // 50MB
});

// ─── Upload route with mandatory malware scan ────────────────────────────────
router.post('/upload', requireAuth, upload.single('file'), async (req: AuthRequest, res: Response) => {
    if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
    }

    const userId = req.user!.userId;
    const originalName = req.file.originalname;
    const quarantinePath = req.file.path;

    try {
        // ── Stage 1: Read quarantine buffer for hashing ─────────────────
        const fileBuffer = fs.readFileSync(quarantinePath);

        // ── Stage 2: Malware Scan (BEFORE any encryption) ──────────────
        let scanDecision;
        try {
            scanDecision = await scanFile(fileBuffer, quarantinePath, originalName, userId);
        } catch (scanError: any) {
            console.error('Malware Scan Error:', scanError.message);
            if (scanError.response?.status === 429) {
                console.error('VirusTotal API Rate Limit reached (429)!');
            }
            // Fail-secure: if scanner errors, block the upload
            fs.unlinkSync(quarantinePath);
            await prisma.auditLog.create({
                data: {
                    action: 'MALWARE_SCAN_ERROR',
                    userId,
                    ipAddress: req.ip
                }
            });
            return res.status(503).json({
                error: 'Malware scan service unavailable. Upload blocked for security.',
                detail: scanError.message
            });
        }

        // ── Stage 3: Decision gate ──────────────────────────────────────
        if (scanDecision.isMalicious) {
            // Delete from quarantine immediately 
            fs.unlinkSync(quarantinePath);

            await prisma.auditLog.create({
                data: {
                    action: 'MALWARE_BLOCKED',
                    userId,
                    ipAddress: req.ip
                }
            });

            return res.status(400).json({
                status: 'malicious',
                message: 'File is found malicious',
                detectionCount: scanDecision.detectionCount
            });
        }

        // ── Stage 4: CLEAN — proceed to encryption ──────────────────────
        await prisma.auditLog.create({
            data: {
                action: 'MALWARE_SCAN_CLEAN',
                userId,
                ipAddress: req.ip
            }
        });

        // Convert quarantine buffer to readable stream for crypto engine
        const readableStream = new stream.Readable();
        readableStream.push(fileBuffer);
        readableStream.push(null);

        // Clean up quarantine file before encryption (buffer is already in memory)
        fs.unlinkSync(quarantinePath);

        const { cipherStream, metadataPromise } = cryptoEngine.encryptStream(readableStream);
        const { cloudKey, writeStream } = cloudStorage.createUploadStream();

        cipherStream.pipe(writeStream);
        const metadata = await metadataPromise;

        const kmsRef = await kmsVault.storeFragmentB(metadata.keyFragmentB);

        const fileRecord = await prisma.file.create({
            data: {
                userId,
                filename: originalName,
                cloudStorageKey: cloudKey,
                metadata: {
                    create: {
                        iv: metadata.iv,
                        authTag: metadata.authTag
                    }
                },
                keyFragment: {
                    create: {
                        fragmentA: metadata.keyFragmentA,
                        kmsReferenceB: kmsRef
                    }
                }
            }
        });

        await prisma.auditLog.create({
            data: {
                action: 'FILE_UPLOAD',
                userId,
                ipAddress: req.ip
            }
        });

        res.status(201).json({
            status: 'clean',
            message: 'Upload successful',
            fileId: fileRecord.id
        });

    } catch (error) {
        // Safety net: always remove quarantine file on unexpected error
        if (fs.existsSync(quarantinePath)) {
            fs.unlinkSync(quarantinePath);
        }
        console.error('Upload pipeline error:', error);
        res.status(500).json({ error: 'Failed to process file' });
    }
});

// ─── Download route (Updated for Sharing & OTP) ───────────────────────────────
router.get('/download/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    const fileId = req.params.id;
    const userId = req.user!.userId;
    const otpInput = req.query.otp as string | undefined;

    const fileRecord = await prisma.file.findUnique({
        where: { id: fileId },
        include: { metadata: true, keyFragment: true }
    });

    if (!fileRecord) {
        return res.status(404).json({ error: 'File not found' });
    }

    // Check authorization: Owner or Approved Shared Access
    let isAuthorized = false;

    if (fileRecord.userId === userId) {
        isAuthorized = true;
    } else {
        const sharedAccess = await prisma.sharedAccess.findUnique({
            where: { fileId_grantedToId: { fileId, grantedToId: userId } }
        });

        if (sharedAccess) {
            if (!otpInput) {
                return res.status(401).json({ error: 'OTP required to access this shared file' });
            }

            const { otpService } = await import('../services/otp');
            const isValidOtp = await otpService.validateOTP(userId, fileId, otpInput);
            
            if (!isValidOtp) {
                return res.status(401).json({ error: 'Invalid, expired, or exhausted OTP' });
            }

            isAuthorized = true; // OTP is valid!
        }
    }

    if (!isAuthorized) {
        return res.status(403).json({ error: 'Unauthorized to access this file' });
    }

    await prisma.auditLog.create({
        data: {
            action: fileRecord.userId === userId ? 'FILE_DOWNLOAD' : 'SHARED_FILE_DOWNLOAD_OTP',
            userId,
            ipAddress: req.ip
        }
    });

    const { metadata, keyFragment, cloudStorageKey } = fileRecord;

    if (!metadata || !keyFragment) {
        return res.status(500).json({ error: 'Corrupt file metadata' });
    }

    try {
        const fragmentBHex = await kmsVault.retrieveFragmentB(keyFragment.kmsReferenceB);
        const readStream = cloudStorage.createDownloadStream(cloudStorageKey);
        const decryptStream = cryptoEngine.decryptStream(
            readStream,
            keyFragment.fragmentA,
            fragmentBHex,
            metadata.iv,
            metadata.authTag
        );

        res.setHeader('Content-Disposition', `attachment; filename="${fileRecord.filename}"`);
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');

        decryptStream.pipe(res);

        decryptStream.on('error', (err) => {
            console.error('Decryption integrity check failed:', err);
            if (!res.headersSent) {
                res.status(500).json({ error: 'Decryption failed: Integrity check failed.' });
            } else {
                res.end();
            }
        });
    } catch (err) {
        console.error('Download stream setup failed:', err);
        if (!res.headersSent) {
            res.status(500).json({ error: 'Failed to retrieve file' });
        }
    }
});

// ─── List files route (unchanged) ────────────────────────────────────────────
router.get('/', requireAuth, async (req: AuthRequest, res: Response) => {
    const files = await prisma.file.findMany({
        where: { userId: req.user!.userId },
        orderBy: { filename: 'asc' },
        select: { id: true, filename: true }
    });
    res.json({ files });
});

export const fileRouter = router;
