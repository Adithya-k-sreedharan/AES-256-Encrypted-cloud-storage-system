import dotenv from 'dotenv';
dotenv.config();

export const MOCK_CLOUD_PATH = process.env.MOCK_CLOUD_PATH || './cloud_storage_mock';
export const KMS_VAULT_PATH = process.env.KMS_VAULT_PATH || './kms_vault_mock';
export const PORT = process.env.PORT || 4000;
export const JWT_SECRET = process.env.JWT_SECRET || 'super-secure-secret-need-to-change-in-prod';
export const VIRUSTOTAL_API_KEY = process.env.VIRUSTOTAL_API_KEY || '';
export const QUARANTINE_PATH = process.env.QUARANTINE_PATH || './quarantine';
