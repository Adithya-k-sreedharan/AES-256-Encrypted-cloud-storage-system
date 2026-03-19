import { Router, Response } from 'express';
import { prisma } from '../prisma';
import { requireAuth, AuthRequest } from '../middleware/auth';
import { otpService } from '../services/otp';
import { emailService } from '../services/email';

const router = Router();

// Request access to a file
router.post('/request/:fileId', requireAuth, async (req: AuthRequest, res: Response) => {
    const fileId = req.params.fileId;
    const userId = req.user!.userId;

    const file = await prisma.file.findUnique({ where: { id: fileId } });
    if (!file) return res.status(404).json({ error: 'File not found' });
    if (file.userId === userId) return res.status(400).json({ error: 'You own this file' });

    // Check existing request
    const existing = await prisma.fileAccessRequest.findUnique({
        where: { fileId_requesterId: { fileId, requesterId: userId } }
    });

    if (existing) {
        return res.status(400).json({ error: `Request already exists with status: ${existing.status}` });
    }

    const request = await prisma.fileAccessRequest.create({
        data: { fileId, requesterId: userId }
    });

    await prisma.auditLog.create({
        data: { action: 'FILE_ACCESS_REQUESTED', userId, ipAddress: req.ip }
    });

    res.status(201).json({ message: 'Access requested successfully', request });
});

// View pending requests for my files (Owner View)
router.get('/pending-requests', requireAuth, async (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;

    const requests = await prisma.fileAccessRequest.findMany({
        where: {
            file: { userId: userId },
            status: 'PENDING'
        },
        include: {
            requester: { select: { email: true } },
            file: { select: { filename: true } }
        }
    });

    res.json({ requests });
});

// Approve a request
router.post('/approve/:requestId', requireAuth, async (req: AuthRequest, res: Response) => {
    const requestId = req.params.requestId;
    const userId = req.user!.userId;

    const request = await prisma.fileAccessRequest.findUnique({
        where: { id: requestId },
        include: { file: true, requester: true }
    });

    if (!request || request.file.userId !== userId) {
        return res.status(404).json({ error: 'Request not found or unauthorized' });
    }
    if (request.status !== 'PENDING') {
        return res.status(400).json({ error: 'Request is no longer pending' });
    }

    // Mark approved
    await prisma.fileAccessRequest.update({
        where: { id: requestId },
        data: { status: 'APPROVED' }
    });

    // Create SharedAccess
    await prisma.sharedAccess.upsert({
        where: { fileId_grantedToId: { fileId: request.fileId, grantedToId: request.requesterId } },
        create: { fileId: request.fileId, grantedToId: request.requesterId, grantedById: userId },
        update: {}
    });

    // Generate and send OTP
    const otp = await otpService.issueOTP(request.requesterId, request.fileId);
    await emailService.sendOTPEmail(request.requester.email, request.file.filename, otp);

    await prisma.auditLog.create({
        data: { action: 'FILE_ACCESS_APPROVED', userId, ipAddress: req.ip }
    });

    res.json({ message: 'Access approved and OTP sent to user.' });
});

// Deny a request
router.post('/deny/:requestId', requireAuth, async (req: AuthRequest, res: Response) => {
    const requestId = req.params.requestId;
    const userId = req.user!.userId;

    const request = await prisma.fileAccessRequest.findUnique({
        where: { id: requestId },
        include: { file: true }
    });

    if (!request || request.file.userId !== userId) {
        return res.status(404).json({ error: 'Request not found or unauthorized' });
    }

    await prisma.fileAccessRequest.update({
        where: { id: requestId },
        data: { status: 'DENIED' }
    });

    await prisma.auditLog.create({
        data: { action: 'FILE_ACCESS_DENIED', userId, ipAddress: req.ip }
    });

    res.json({ message: 'Access denied.' });
});

// View files shared with me (Requester View)
router.get('/shared-with-me', requireAuth, async (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;

    const requests = await prisma.fileAccessRequest.findMany({
        where: { requesterId: userId },
        include: {
            file: { select: { filename: true, id: true, user: { select: { email: true } } } },
            requester: {
                select: {
                    grantedAccesses: { select: { fileId: true } }
                }
            }
        }
    });
    
    const sharedFiles = requests.map(r => ({
        requestId: r.id,
        fileId: r.fileId,
        filename: r.file.filename,
        ownerEmail: r.file.user.email,
        status: r.status,
        hasActiveAccess: r.requester.grantedAccesses.some(ga => ga.fileId === r.fileId),
        createdAt: r.createdAt
    }));

    res.json({ sharedFiles });
});

// Resend OTP for a shared file
router.post('/resend-otp/:fileId', requireAuth, async (req: AuthRequest, res: Response) => {
    const fileId = req.params.fileId;
    const userId = req.user!.userId;

    const access = await prisma.sharedAccess.findUnique({
        where: { fileId_grantedToId: { fileId, grantedToId: userId } },
        include: { file: true, grantedTo: true }
    });

    if (!access) {
        return res.status(403).json({ error: 'You do not have approved access to this file' });
    }

    const otp = await otpService.issueOTP(userId, fileId);
    await emailService.sendOTPEmail(access.grantedTo.email, access.file.filename, otp);

    res.json({ message: 'New OTP sent to your email.' });
});

// Global file search/explore
router.get('/explore', requireAuth, async (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;
    const exploreFiles = await prisma.file.findMany({
        where: { userId: { not: userId } },
        select: { id: true, filename: true, user: { select: { email: true } } },
        take: 50
    });
    res.json({ files: exploreFiles });
});

export const sharingRouter = router;
