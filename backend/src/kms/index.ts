import fs from 'fs';
import path from 'path';
import { KMS_VAULT_PATH } from '../config/env';
import { v4 as uuidv4 } from 'uuid';

/**
 * Mock KMS Vault for Channel 2
 * In a real implementation, this would be AWS KMS, HashiCorp Vault, etc.
 * Stores the Fragment B of the AES-256 Key.
 */
class KMSVault {
    constructor() {
        if (!fs.existsSync(KMS_VAULT_PATH)) {
            fs.mkdirSync(KMS_VAULT_PATH, { recursive: true });
        }
    }

    /**
     * Securely stores key fragment B and returns a reference string.
     */
    public async storeFragmentB(fragmentBHex: string): Promise<string> {
        const reference = uuidv4();
        const filePath = path.join(KMS_VAULT_PATH, `${reference}.key`);

        // In a real system, we would encrypt fragmentB with a Master Key before storing.
        await fs.promises.writeFile(filePath, fragmentBHex, 'utf8');

        return reference;
    }

    /**
     * Retrieves Key Fragment B via reference.
     */
    public async retrieveFragmentB(reference: string): Promise<string> {
        const filePath = path.join(KMS_VAULT_PATH, `${reference}.key`);
        if (!fs.existsSync(filePath)) {
            throw new Error(`KMS Vault: Key fragment not found for reference ${reference}`);
        }

        const fragmentBHex = await fs.promises.readFile(filePath, 'utf8');
        return fragmentBHex;
    }

    /**
     * Deletes the fragment securely (key shredding for rotation or file deletion).
     */
    public async deleteFragmentB(reference: string): Promise<void> {
        const filePath = path.join(KMS_VAULT_PATH, `${reference}.key`);
        if (fs.existsSync(filePath)) {
            await fs.promises.unlink(filePath);
        }
    }
}

export const kmsVault = new KMSVault();
