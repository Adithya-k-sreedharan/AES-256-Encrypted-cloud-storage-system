import { Router } from 'express';
import * as argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { prisma } from '../prisma';
import { JWT_SECRET } from '../config/env';

const router = Router();

router.post('/register', async (req, res) => {
    const { email, password, role } = req.body;

    if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
    }

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
        return res.status(409).json({ error: 'User already exists' });
    }

    // Phase 1 Req: Argon2id implementation
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

    const userCount = await prisma.user.count();
    const isFirstUser = userCount === 0;

    const assignedRole = isFirstUser ? 'ADMIN' : (role === 'ADMIN' ? 'ADMIN' : 'USER');
    const assignedStatus = isFirstUser ? 'APPROVED' : 'PENDING';

    const user = await prisma.user.create({
        data: {
            email,
            passwordHash,
            role: assignedRole,
            // First user bypasses the PENDING lock to avoid chicken-and-egg
            status: assignedStatus
        }
    });

    await prisma.auditLog.create({
        data: {
            action: 'USER_REGISTER',
            userId: user.id,
            ipAddress: req.ip
        }
    });

    res.status(201).json({ message: 'User registered successfully', userId: user.id });
});

router.post('/login', async (req, res) => {
    const { email, password } = req.body;

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
        return res.status(401).json({ error: 'Invalid credentials' });
    }

    const validPassword = await argon2.verify(user.passwordHash, password);
    if (!validPassword) {
        return res.status(401).json({ error: 'Invalid credentials' });
    }

    if (user.status === 'PENDING') {
        return res.status(403).json({ error: 'Account pending Admin approval' });
    }

    if (user.status === 'REJECTED') {
        return res.status(403).json({ error: 'Account has been rejected' });
    }

    const token = jwt.sign(
        { userId: user.id, role: user.role },
        JWT_SECRET,
        { expiresIn: '1h' }
    );

    await prisma.auditLog.create({
        data: {
            action: 'USER_LOGIN',
            userId: user.id,
            ipAddress: req.ip
        }
    });

    res.json({ token, user: { id: user.id, email: user.email, role: user.role } });
});

export const authRouter = router;
