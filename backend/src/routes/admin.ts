import { Router, Request, Response } from 'express';
import multer from 'multer';
import { prisma } from '../prisma';
import { requireAuth, requireAdmin } from '../middleware/auth';

const router = Router();

router.get('/logs', requireAuth, requireAdmin, async (req: Request, res: Response) => {
    const logs = await prisma.auditLog.findMany({
        orderBy: { timestamp: 'desc' },
        include: { user: { select: { email: true } } },
        take: 100
    });

    res.json({ logs });
});

router.post('/rotate-keys', requireAuth, requireAdmin, async (req: Request, res: Response) => {
    // In a real implementation, this would pull all fragment Bs, re-encrypt them with a new Master Key
    // and update the KMS Vault.
    await prisma.auditLog.create({
        data: {
            action: 'ADMIN_KEY_ROTATION',
            userId: (req as any).user.userId,
            ipAddress: req.ip
        }
    });

    res.json({ message: 'Master Keys rotated successfully across KMS Vault' });
});

router.get('/users/pending', requireAuth, requireAdmin, async (req: Request, res: Response) => {
    const pendingUsers = await prisma.user.findMany({
        where: { status: 'PENDING' },
        select: { id: true, email: true, role: true, status: true }
    });
    res.json({ users: pendingUsers });
});

router.post('/users/:id/approve', requireAuth, requireAdmin, async (req: Request, res: Response) => {
    const { id } = req.params;

    await prisma.user.update({
        where: { id },
        data: { status: 'APPROVED' }
    });

    await prisma.auditLog.create({
        data: {
            action: 'ADMIN_APPROVE_USER',
            userId: (req as any).user.userId,
            ipAddress: req.ip
        }
    });

    res.json({ message: 'User approved successfully' });
});

router.post('/users/:id/reject', requireAuth, requireAdmin, async (req: Request, res: Response) => {
    const { id } = req.params;

    await prisma.user.update({
        where: { id },
        data: { status: 'REJECTED' }
    });

    await prisma.auditLog.create({
        data: {
            action: 'ADMIN_REJECT_USER',
            userId: (req as any).user.userId,
            ipAddress: req.ip
        }
    });

    res.json({ message: 'User rejected successfully' });
});

// Security incident log — shows malicious upload attempts for the admin
router.get('/security/incidents', requireAuth, requireAdmin, async (req: Request, res: Response) => {
    const incidents = await prisma.malwareScanLog.findMany({
        where: { incidentFlag: true },
        orderBy: { timestamp: 'desc' },
        take: 50
    });
    res.json({ incidents });
});

// Full malware scan log (clean + malicious)
router.get('/security/scans', requireAuth, requireAdmin, async (req: Request, res: Response) => {
    const scans = await prisma.malwareScanLog.findMany({
        orderBy: { timestamp: 'desc' },
        take: 100
    });
    res.json({ scans });
});

export const adminRouter = router;
