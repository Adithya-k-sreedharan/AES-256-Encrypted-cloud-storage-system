import fs from 'fs';
import path from 'path';
import { MOCK_CLOUD_PATH } from '../config/env';
import { v4 as uuidv4 } from 'uuid';
import stream from 'stream';

/**
 * Mock Cloud Storage for Channel 3
 * Represents AWS S3, Google Cloud Storage, or Azure Blob Storage.
 * Stores fully encrypted ciphertext blobs.
 */
class CloudStorage {
    constructor() {
        if (!fs.existsSync(MOCK_CLOUD_PATH)) {
            fs.mkdirSync(MOCK_CLOUD_PATH, { recursive: true });
        }
    }

    /**
     * Returns a writable stream to store a new file in the cloud.
     */
    public createUploadStream(): { cloudKey: string; writeStream: stream.Writable } {
        const cloudKey = uuidv4();
        const filePath = path.join(MOCK_CLOUD_PATH, cloudKey);
        const writeStream = fs.createWriteStream(filePath);

        return { cloudKey, writeStream };
    }

    /**
     * Returns a readable stream for retrieving a file from the cloud.
     */
    public createDownloadStream(cloudKey: string): stream.Readable {
        const filePath = path.join(MOCK_CLOUD_PATH, cloudKey);
        if (!fs.existsSync(filePath)) {
            throw new Error(`Cloud Storage: File not found for key ${cloudKey}`);
        }
        return fs.createReadStream(filePath);
    }

    public async deleteFile(cloudKey: string): Promise<void> {
        const filePath = path.join(MOCK_CLOUD_PATH, cloudKey);
        if (fs.existsSync(filePath)) {
            await fs.promises.unlink(filePath);
        }
    }
}

export const cloudStorage = new CloudStorage();
