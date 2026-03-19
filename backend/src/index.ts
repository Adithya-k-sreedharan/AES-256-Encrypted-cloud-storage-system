import express from 'express';
import cors from 'cors';
import { PORT } from './config/env';
import 'express-async-errors';

import { authRouter } from './routes/auth';
import { adminRouter } from './routes/admin';
import { fileRouter } from './routes/files';
import { sharingRouter } from './routes/sharing';
import { directShareRouter } from './routes/shareRoutes';

const app = express();

app.use(cors());
app.use(express.json());

app.get('/health', (req, res) => {
    res.json({ status: 'ok', message: 'Secure Cloud Platform Backend is running' });
});

app.use('/api/auth', authRouter);
app.use('/api/admin', adminRouter);
app.use('/api/files', fileRouter);
app.use('/api/sharing', sharingRouter);
app.use('/api/share', directShareRouter);

app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error(err);
    res.status(500).json({ error: 'Internal Server Error' });
});

// Start server
const start = async () => {
    try {
        app.listen(PORT, () => {
            console.log(`Backend Server running on port ${PORT}`);
        });
    } catch (err) {
        console.error('Failed to start server:', err);
        process.exit(1);
    }
};

start();
