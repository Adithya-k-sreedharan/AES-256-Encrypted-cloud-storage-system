import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { sendShareOtp, accessSharedFile, getReceivedShares } from '../controllers/shareController';

const router = Router();

router.post('/send-otp', requireAuth, sendShareOtp);
router.post('/access', requireAuth, accessSharedFile);
router.get('/received', requireAuth, getReceivedShares);

export const directShareRouter = router;
