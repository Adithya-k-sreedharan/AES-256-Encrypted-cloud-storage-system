import crypto from 'crypto';
import stream from 'stream';

const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32; // 256 bits
const IV_LENGTH = 12; // 96 bits for GCM

export interface EncryptionResult {
    iv: string;
    authTag: string;
    keyFragmentA: string;
    keyFragmentB: string;
}

export class SecureCryptoEngine {
    /**
     * Generates a random 256-bit Document Encryption Key (DEK).
     */
    public generateDEK(): Buffer {
        return crypto.randomBytes(KEY_LENGTH);
    }

    /**
     * Generates a 96-bit IV for AES-GCM.
     */
    public generateIV(): Buffer {
        return crypto.randomBytes(IV_LENGTH);
    }

    /**
     * Splits a 256-bit key into two XOR fragments.
     * Fragment A XOR Fragment B = Original Key.
     */
    public splitKey(key: Buffer): { fragmentA: Buffer; fragmentB: Buffer } {
        const fragmentA = crypto.randomBytes(KEY_LENGTH);
        const fragmentB = Buffer.alloc(KEY_LENGTH);

        for (let i = 0; i < KEY_LENGTH; i++) {
            fragmentB[i] = key[i] ^ fragmentA[i];
        }

        return { fragmentA, fragmentB };
    }

    /**
     * Reconstructs the original key from two XOR fragments.
     */
    public reconstructKey(fragmentA: Buffer, fragmentB: Buffer): Buffer {
        const key = Buffer.alloc(KEY_LENGTH);
        for (let i = 0; i < KEY_LENGTH; i++) {
            key[i] = fragmentA[i] ^ fragmentB[i];
        }
        return key;
    }

    /**
     * Encrypts a stream of data using AES-256-GCM and splits the key in real-time.
     * Returns a PassThrough stream that outputs the ciphertext,
     * alongside a Promise that resolves with the metadata.
     */
    public encryptStream(inputStream: stream.Readable): {
        cipherStream: stream.Readable;
        metadataPromise: Promise<EncryptionResult>;
    } {
        const dek = this.generateDEK();
        const iv = this.generateIV();

        // Create GCM cipher
        const cipher = crypto.createCipheriv(ALGORITHM, dek, iv);

        // Promisify the extraction of AuthTag once stream finishes
        const metadataPromise = new Promise<EncryptionResult>((resolve, reject) => {
            cipher.on('finish', () => {
                try {
                    const authTag = cipher.getAuthTag();
                    const { fragmentA, fragmentB } = this.splitKey(dek);

                    resolve({
                        iv: iv.toString('hex'),
                        authTag: authTag.toString('hex'),
                        keyFragmentA: fragmentA.toString('hex'),
                        keyFragmentB: fragmentB.toString('hex')
                    });
                } catch (err) {
                    reject(err);
                }
            });
            cipher.on('error', reject);
        });

        const cipherStream = inputStream.pipe(cipher);

        return { cipherStream, metadataPromise };
    }

    /**
     * Decrypts a stream of data using AES-256-GCM.
     */
    public decryptStream(
        inputStream: stream.Readable,
        keyFragmentA: string,
        keyFragmentB: string,
        ivHex: string,
        authTagHex: string
    ): stream.Readable {
        const fragmentA = Buffer.from(keyFragmentA, 'hex');
        const fragmentB = Buffer.from(keyFragmentB, 'hex');

        const dek = this.reconstructKey(fragmentA, fragmentB);
        const iv = Buffer.from(ivHex, 'hex');
        const authTag = Buffer.from(authTagHex, 'hex');

        const decipher = crypto.createDecipheriv(ALGORITHM, dek, iv);
        decipher.setAuthTag(authTag);

        return inputStream.pipe(decipher);
    }
}

export const cryptoEngine = new SecureCryptoEngine();
