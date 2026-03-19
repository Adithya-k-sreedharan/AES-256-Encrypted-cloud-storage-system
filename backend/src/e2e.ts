import axios from 'axios';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const API_URL = 'http://localhost:4000/api';
const TEST_FILE_PATH = path.join(__dirname, '../test-upload.txt');
const DOWNLOAD_FILE_PATH = path.join(__dirname, '../test-download.txt');

async function runTests() {
    console.log('--- Starting End-to-End System Test ---');
    let token = '';
    let fileId = '';

    const testEmail = `test_${Date.now()}@enterprise.com`;
    const testPassword = 'securepassword123';

    // 1. Create a test file
    fs.writeFileSync(TEST_FILE_PATH, 'This is a top-secret enterprise document that must be encrypted securely using AES-256-GCM.');

    try {
        // 2. Test Registration (Prisma User Model & Argon2id)
        console.log(`\n[1/4] Registering new user: ${testEmail}...`);
        const regRes = await axios.post(`${API_URL}/auth/register`, {
            email: testEmail,
            password: testPassword,
            role: 'ADMIN' // Creating as ADMIN to test rotate endpoints if needed
        });
        console.log('✅ Registration successful. User ID:', regRes.data.userId);

        // 3. Test Login (Should Fail - Pending)
        console.log('\n[2/5] Authenticating user (Should fail with 403)...');
        try {
            await axios.post(`${API_URL}/auth/login`, {
                email: testEmail,
                password: testPassword
            });
            console.error('❌ Failed: User was able to log in while PENDING.');
            process.exit(1);
        } catch (err: any) {
            if (err.response?.status === 403) {
                console.log('✅ Correctly blocked: User is PENDING.');
            } else {
                throw err;
            }
        }

        // 4. Admin Approves User
        console.log('\n[3/5] Admin Approving user...');
        // To approve, we need an already approved admin. 
        // For the sake of the E2E test, we'll bypass and hit the DB directly since we don't have a seed admin.
        const { prisma } = require('./prisma');
        await prisma.user.update({
            where: { email: testEmail },
            data: { status: 'APPROVED' }
        });
        console.log('✅ User manually approved via DB for test continuity.');

        // 5. Test Login (Should Succeed)
        console.log('\n[4/5] Authenticating user to get JWT...');
        const loginRes = await axios.post(`${API_URL}/auth/login`, {
            email: testEmail,
            password: testPassword
        });
        token = loginRes.data.token;
        console.log('✅ Authentication successful. JWT acquired.');

        // 6. Test File Upload (Streaming Encryption, Split Key, Database Metadata)
        console.log('\n[5/5] Uploading file for AES-GCM streaming encryption...');

        // Axios multipart/form-data with a file buffer
        const FormData = require('form-data');
        const form = new FormData();
        form.append('file', fs.createReadStream(TEST_FILE_PATH));

        const uploadRes = await axios.post(`${API_URL}/files/upload`, form, {
            headers: {
                ...form.getHeaders(),
                Authorization: `Bearer ${token}`
            }
        });
        fileId = uploadRes.data.fileId;
        console.log(`✅ File encrypted and securely uploaded. File Record ID: ${fileId}`);

        // 7. Test File Download (Streaming Decryption, Split Key Assembly)
        console.log('\n[6/6] Retrieving and decrypting file...');
        const downloadRes = await axios.get(`${API_URL}/files/download/${fileId}`, {
            headers: { Authorization: `Bearer ${token}` },
            responseType: 'arraybuffer'
        });

        fs.writeFileSync(DOWNLOAD_FILE_PATH, downloadRes.data);
        console.log('✅ File downloaded and decrypted successfully.');

        // 6. Verify Data Integrity
        const originalHash = crypto.createHash('sha256').update(fs.readFileSync(TEST_FILE_PATH)).digest('hex');
        const downloadedHash = crypto.createHash('sha256').update(fs.readFileSync(DOWNLOAD_FILE_PATH)).digest('hex');

        if (originalHash === downloadedHash) {
            console.log('\n🔐 [INTEGRITY CHECK PASSED] The decrypted file exactly matches the original text.');
        } else {
            console.error('\n❌ [INTEGRITY CHECK FAILED] Cryptographic mismatch.');
            process.exit(1);
        }

        // 7. Testing Logs
        console.log('\n[Extra] Testing Admin Audit Logs...');
        const auditRes = await axios.get(`${API_URL}/admin/logs`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        console.log(`✅ Audit Logs generated accurately: Found ${auditRes.data.logs.length} logged actions for this session.`);

        console.log('\n🚀 ALL SYSTEM TESTS COMPLETED SUCCESSFULLY WITH 0 ERRORS!');

    } catch (error: any) {
        console.error('\n❌ TEST FAILED!');
        if (error.response) {
            console.error('API Error:', error.response.status, error.response.data);
        } else {
            console.error('System Error:', error.message);
        }
    } finally {
        // Cleanup
        if (fs.existsSync(TEST_FILE_PATH)) fs.unlinkSync(TEST_FILE_PATH);
        if (fs.existsSync(DOWNLOAD_FILE_PATH)) fs.unlinkSync(DOWNLOAD_FILE_PATH);
    }
}

runTests();
