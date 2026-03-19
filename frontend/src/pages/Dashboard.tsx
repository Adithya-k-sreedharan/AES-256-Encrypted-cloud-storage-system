import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { ShareModal } from '../components/ShareModal';
import { UploadCloud, LogOut, FileText, Download, ShieldCheck, Activity, KeyRound, RefreshCw, AlertTriangle, CheckCircle2, Search, Users, Share2, Key } from 'lucide-react';

interface FileRecord { id: string; filename: string; }
interface ExploreFile { id: string; filename: string; user: { email: string }; }
interface SharingRequest { id: string; requester: { email: string }; file: { filename: string }; }
interface SharedFile { requestId: string; fileId: string; filename: string; ownerEmail: string; status: string; hasActiveAccess: boolean; }
interface AuditLog { id: string; action: string; timestamp: string; user: { email: string } | null; }
interface PendingUser { id: string; email: string; role: string; status: string; }
interface SecurityIncident { id: string; fileHash: string; fileName: string | null; detectionCount: number; scanStatus: string; timestamp: string; userId: string | null; }

type UploadStage = 'idle' | 'uploading' | 'scanning' | 'success' | 'malicious' | 'error';

export default function Dashboard() {
    const navigate = useNavigate();
    
    // Auth & Identity
    const token = localStorage.getItem('token');
    const [isAdmin, setIsAdmin] = useState(false);
    const [currentUserEmail, setCurrentUserEmail] = useState('');

    // Tabs
    const [activeTab, setActiveTab] = useState<'vault' | 'explore' | 'shared'>('vault');

    // Data State
    const [files, setFiles] = useState<FileRecord[]>([]);
    const [exploreFiles, setExploreFiles] = useState<ExploreFile[]>([]);
    const [sharingRequests, setSharingRequests] = useState<SharingRequest[]>([]);
    const [sharedWithMe, setSharedWithMe] = useState<SharedFile[]>([]);
    const [logs, setLogs] = useState<AuditLog[]>([]);
    const [pendingUsers, setPendingUsers] = useState<PendingUser[]>([]);
    const [incidents, setIncidents] = useState<SecurityIncident[]>([]);

    // Upload & OTP State
    const [uploadStage, setUploadStage] = useState<UploadStage>('idle');
    const [uploadMessage, setUploadMessage] = useState('');
    const [otpModalOpen, setOtpModalOpen] = useState(false);
    const [selectedSharedFile, setSelectedSharedFile] = useState<{id: string, name: string} | null>(null);
    const [otpInput, setOtpInput] = useState('');
    const [shareModalFile, setShareModalFile] = useState<{id: string, name: string} | null>(null);

    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!token) {
            navigate('/login');
            return;
        }
        try {
            const payload = JSON.parse(atob(token.split('.')[1]));
            setIsAdmin(payload.role === 'ADMIN');
        } catch (e) {
            console.error('Invalid token payload');
        }

        fetchAllData();
    }, [token, isAdmin]);

    const fetchAllData = () => {
        fetchFiles();
        fetchExploreFiles();
        fetchSharingRequests();
        fetchSharedWithMe();
        if (isAdmin) {
            fetchLogs();
            fetchPendingUsers();
            fetchIncidents();
        }
    };

    const fetchFiles = async () => {
        try { const res = await axios.get('http://localhost:4000/api/files', { headers: { Authorization: `Bearer ${token}` } }); setFiles(res.data.files); } catch (e) {}
    };

    const fetchExploreFiles = async () => {
        try { const res = await axios.get('http://localhost:4000/api/sharing/explore', { headers: { Authorization: `Bearer ${token}` } }); setExploreFiles(res.data.files); } catch (e) {}
    };

    const fetchSharingRequests = async () => {
        try { const res = await axios.get('http://localhost:4000/api/sharing/pending-requests', { headers: { Authorization: `Bearer ${token}` } }); setSharingRequests(res.data.requests || []); } catch (e) { console.error(e) }
    };

    const fetchSharedWithMe = async () => {
        try { const res = await axios.get('http://localhost:4000/api/sharing/shared-with-me', { headers: { Authorization: `Bearer ${token}` } }); setSharedWithMe(res.data.sharedFiles || []); } catch (e) { console.error(e) }
    };

    const fetchLogs = async () => {
        try { const res = await axios.get('http://localhost:4000/api/admin/logs', { headers: { Authorization: `Bearer ${token}` } }); setLogs(res.data.logs); } catch (e) {}
    };

    const fetchPendingUsers = async () => {
        try { const res = await axios.get('http://localhost:4000/api/admin/users/pending', { headers: { Authorization: `Bearer ${token}` } }); setPendingUsers(res.data.users); } catch (e) {}
    };

    const fetchIncidents = async () => {
        try { const res = await axios.get('http://localhost:4000/api/admin/security/incidents', { headers: { Authorization: `Bearer ${token}` } }); setIncidents(res.data.incidents); } catch (e) {}
    };

    // --- Actions ---

    const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        if (!e.target.files?.length) return;
        const file = e.target.files[0];
        const formData = new FormData();
        formData.append('file', file);

        setUploadStage('uploading'); setUploadMessage('Uploading file...');
        const scanTimeout = setTimeout(() => { setUploadStage('scanning'); setUploadMessage('Authenticating...'); }, 600);

        try {
            const res = await axios.post('http://localhost:4000/api/files/upload', formData, { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'multipart/form-data' } });
            clearTimeout(scanTimeout);
            if (res.data.status === 'malicious') {
                setUploadStage('malicious'); setUploadMessage('❌ File malicious. Blocked.');
            } else {
                setUploadStage('success'); setUploadMessage('✅ Upload successful');
                fetchFiles(); if (isAdmin) { fetchLogs(); fetchIncidents(); }
            }
        } catch (err: any) {
            clearTimeout(scanTimeout);
            if (err.response?.data?.status === 'malicious') {
                setUploadStage('malicious'); setUploadMessage('❌ File malicious. Blocked.');
                if (isAdmin) fetchIncidents();
            } else {
                setUploadStage('error'); setUploadMessage(`Error: ${err.response?.data?.error || 'Failed'}`);
            }
        } finally {
            if (fileInputRef.current) fileInputRef.current.value = '';
            setTimeout(() => { setUploadStage(prev => (prev === 'success' ? 'idle' : prev)); }, 4000);
        }
    };

    const handleDownload = async (fileId: string, filename: string) => {
        try {
            const res = await axios.get(`http://localhost:4000/api/files/download/${fileId}`, { headers: { Authorization: `Bearer ${token}` }, responseType: 'blob' });
            triggerDownload(res.data, filename);
            if (isAdmin) fetchLogs();
        } catch (err) { alert('Download failed. Incorrect or tampered data.'); }
    };

    const handleDownloadShared = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedSharedFile || !otpInput) return;
        try {
            const res = await axios.get(`http://localhost:4000/api/files/download/${selectedSharedFile.id}?otp=${otpInput}`, { headers: { Authorization: `Bearer ${token}` }, responseType: 'blob' });
            triggerDownload(res.data, selectedSharedFile.name);
            setOtpModalOpen(false); setOtpInput('');
            if (isAdmin) fetchLogs();
        } catch (err: any) { alert(err.response?.data?.error || 'Download failed. Incorrect or expired OTP.'); }
    };

    const triggerDownload = (blobData: any, filename: string) => {
        const url = window.URL.createObjectURL(new Blob([blobData]));
        const link = document.createElement('a'); link.href = url; link.setAttribute('download', filename);
        document.body.appendChild(link); link.click(); link.remove();
    };

    const handleRequestAccess = async (fileId: string) => {
        try {
            await axios.post(`http://localhost:4000/api/sharing/request/${fileId}`, {}, { headers: { Authorization: `Bearer ${token}` } });
            alert('Access requested successfully');
            fetchSharedWithMe();
        } catch (e: any) { alert(e.response?.data?.error || 'Request failed'); }
    };

    const handleApproveRequest = async (requestId: string) => {
        try {
            await axios.post(`http://localhost:4000/api/sharing/approve/${requestId}`, {}, { headers: { Authorization: `Bearer ${token}` } });
            fetchSharingRequests();
            if (isAdmin) fetchLogs();
        } catch (e: any) { alert(e.response?.data?.error || 'Approval failed'); }
    };

    const handleDenyRequest = async (requestId: string) => {
        try {
            await axios.post(`http://localhost:4000/api/sharing/deny/${requestId}`, {}, { headers: { Authorization: `Bearer ${token}` } });
            fetchSharingRequests();
            if (isAdmin) fetchLogs();
        } catch (e: any) { alert(e.response?.data?.error || 'Denial failed'); }
    };

    const handleResendOtp = async (fileId: string) => {
        try {
            await axios.post(`http://localhost:4000/api/sharing/resend-otp/${fileId}`, {}, { headers: { Authorization: `Bearer ${token}` } });
            alert('New OTP sent to your email.');
        } catch (e: any) { alert(e.response?.data?.error || 'Failed to resend OTP'); }
    };

    const handleApproveUser = async (userId: string) => {
        try { await axios.post(`http://localhost:4000/api/admin/users/${userId}/approve`, {}, { headers: { Authorization: `Bearer ${token}` } }); fetchPendingUsers(); fetchLogs(); } catch (err) { alert('Approval failed'); }
    };

    const handleRejectUser = async (userId: string) => {
        try { await axios.post(`http://localhost:4000/api/admin/users/${userId}/reject`, {}, { headers: { Authorization: `Bearer ${token}` } }); fetchPendingUsers(); fetchLogs(); } catch (err) { alert('Rejection failed'); }
    };

    const handleRotateKeys = async () => {
        try { await axios.post('http://localhost:4000/api/admin/rotate-keys', {}, { headers: { Authorization: `Bearer ${token}` } }); alert('Master keys rotated successfully.'); fetchLogs(); } catch (err) { alert('Key rotation failed'); }
    };

    const handleLogout = () => { localStorage.removeItem('token'); navigate('/login'); };

    return (
        <div className="min-h-screen p-8 ml-auto mr-auto max-w-7xl relative z-10 flex flex-col gap-8">
            {/* Header */}
            <header className="glass flex justify-between items-center px-8 py-5">
                <div className="flex items-center gap-3">
                    <ShieldCheck className="text-primary" size={28} />
                    <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-white to-slate-400"> Secure Cloud Vault </h1>
                </div>
                
                {/* Navigation Tabs */}
                <div className="flex bg-slate-800/50 p-1 rounded-lg border border-slate-700/50">
                    <button onClick={() => setActiveTab('vault')} className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all flex items-center gap-2 ${activeTab === 'vault' ? 'bg-primary/20 text-white shadow' : 'text-slate-400 hover:text-slate-200'}`}>
                        <FileText size={16} /> My Vault
                    </button>
                    <button onClick={() => setActiveTab('shared')} className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all flex items-center gap-2 ${activeTab === 'shared' ? 'bg-primary/20 text-white shadow' : 'text-slate-400 hover:text-slate-200'}`}>
                        <Share2 size={16} /> Shared With Me
                    </button>
                    <button onClick={() => setActiveTab('explore')} className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all flex items-center gap-2 ${activeTab === 'explore' ? 'bg-primary/20 text-white shadow' : 'text-slate-400 hover:text-slate-200'}`}>
                        <Search size={16} /> Explore
                    </button>
                </div>

                <div className="flex gap-4">
                    <button onClick={handleLogout} className="flex items-center gap-2 text-slate-400 hover:text-white transition-colors"> <LogOut size={18} /> Logout </button>
                </div>
            </header>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Main Area */}
                <main className="lg:col-span-2 flex flex-col gap-8">
                    <div className="glass p-8 relative overflow-hidden group min-h-[500px]">
                        <div className="absolute top-0 right-0 w-64 h-64 bg-primary/5 rounded-full blur-[80px] -mt-20 -mr-20 pointer-events-none transition-opacity group-hover:bg-primary/10"></div>

                        {/* VAULT TAB */}
                        {activeTab === 'vault' && (
                            <>
                                <div className="flex justify-between items-end mb-8 relative z-10">
                                    <div>
                                        <h2 className="text-2xl font-semibold mb-2">Encrypted Storage</h2>
                                        <p className="text-slate-400 text-sm">Your files are secured with AES-256-GCM and split-key architecture.</p>
                                    </div>
                                    <input type="file" className="hidden" ref={fileInputRef} onChange={handleUpload} />
                                    <button onClick={() => fileInputRef.current?.click()} disabled={uploadStage === 'uploading' || uploadStage === 'scanning'} className="btn-primary flex items-center gap-2 whitespace-nowrap">
                                        {(uploadStage === 'uploading' || uploadStage === 'scanning') ? <RefreshCw className="animate-spin" size={20} /> : <UploadCloud size={20} />}
                                        {uploadStage === 'uploading' ? 'Uploading...' : uploadStage === 'scanning' ? 'Scanning...' : 'Secure Upload'}
                                    </button>
                                </div>

                                {uploadStage !== 'idle' && (
                                    <div className={`mb-4 px-4 py-3 rounded-xl text-sm font-medium flex items-center gap-2 ${uploadStage === 'success' ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400' : uploadStage === 'malicious' ? 'bg-red-500/10 border border-red-500/20 text-red-400' : uploadStage === 'error' ? 'bg-orange-500/10 border border-orange-500/20 text-orange-400' : 'bg-primary/10 border border-primary/20 text-primary' }`}>
                                        {(uploadStage === 'uploading' || uploadStage === 'scanning') && <RefreshCw className="animate-spin" size={16} />}
                                        {uploadStage === 'success' && <CheckCircle2 size={16} />}
                                        {uploadMessage}
                                    </div>
                                )}

                                {files.length === 0 ? (
                                    <div className="border border-dashed border-slate-700/50 rounded-2xl p-12 text-center text-slate-500">
                                        <FileText size={48} className="mx-auto mb-4 opacity-30" />
                                        <p>Vault is empty. Upload a file to encrypt.</p>
                                    </div>
                                ) : (
                                    <div className="space-y-3 relative z-10">
                                        {files.map(file => (
                                            <div key={file.id} className="bg-slate-800/40 border border-slate-700/50 p-4 rounded-xl flex justify-between items-center hover:bg-slate-800/60 transition-colors">
                                                <div className="flex items-center gap-4">
                                                    <div className="bg-primary/20 p-2 rounded-lg text-primary"><FileText size={20} /></div>
                                                    <span className="font-medium text-slate-200">{file.filename}</span>
                                                </div>
                                                <div className="flex gap-2">
                                                    <button onClick={() => setShareModalFile({id: file.id, name: file.filename})} className="text-primary hover:text-white p-2 rounded-lg hover:bg-primary/20 transition-all" title="Share via Email">
                                                        <Share2 size={20} />
                                                    </button>
                                                    <button onClick={() => handleDownload(file.id, file.filename)} className="text-emerald-400 hover:text-white p-2 rounded-lg hover:bg-emerald-500/20 transition-all" title="Decrypt & Download">
                                                        <Download size={20} />
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </>
                        )}

                        {/* EXPLORE TAB */}
                        {activeTab === 'explore' && (
                            <>
                                <div className="mb-8 relative z-10">
                                    <h2 className="text-2xl font-semibold mb-2">Explore Files</h2>
                                    <p className="text-slate-400 text-sm">Discover and request access to files owned by other users.</p>
                                </div>
                                {exploreFiles.length === 0 ? (
                                    <div className="border border-dashed border-slate-700/50 rounded-2xl p-12 text-center text-slate-500">
                                        <Search size={48} className="mx-auto mb-4 opacity-30" />
                                        <p>No other files available on the network.</p>
                                    </div>
                                ) : (
                                    <div className="space-y-3 relative z-10">
                                        {exploreFiles.map(file => {
                                            const existingRequest = sharedWithMe.find(r => r.fileId === file.id);
                                            return (
                                            <div key={file.id} className="bg-slate-800/40 border border-slate-700/50 p-4 rounded-xl flex justify-between items-center hover:bg-slate-800/60 transition-colors">
                                                <div className="flex items-center gap-4">
                                                    <div className="bg-slate-700 p-2 rounded-lg text-slate-300"><FileText size={20} /></div>
                                                    <div>
                                                        <div className="font-medium text-slate-200">{file.filename}</div>
                                                        <div className="text-xs text-slate-500">Owner: {file.user.email}</div>
                                                    </div>
                                                </div>
                                                {!existingRequest ? (
                                                    <button onClick={() => handleRequestAccess(file.id)} className="text-xs bg-primary/20 hover:bg-primary/40 text-primary border border-primary/30 py-1.5 px-3 rounded transition-colors">
                                                        Request Access
                                                    </button>
                                                ) : (
                                                    <span className="text-xs text-slate-500 border border-slate-700 px-2 py-1 flex items-center gap-1 rounded uppercase"> {existingRequest.status} </span>
                                                )}
                                            </div>
                                        )})}
                                    </div>
                                )}
                            </>
                        )}

                        {/* SHARED WITH ME TAB */}
                        {activeTab === 'shared' && (
                            <>
                                <div className="mb-8 relative z-10">
                                    <h2 className="text-2xl font-semibold mb-2">Shared With Me</h2>
                                    <p className="text-slate-400 text-sm">Files you have requested access to.</p>
                                </div>
                                {sharedWithMe.length === 0 ? (
                                    <div className="border border-dashed border-slate-700/50 rounded-2xl p-12 text-center text-slate-500">
                                        <Share2 size={48} className="mx-auto mb-4 opacity-30" />
                                        <p>You haven't requested access to any files yet.</p>
                                    </div>
                                ) : (
                                    <div className="space-y-3 relative z-10">
                                        {sharedWithMe.map(req => (
                                            <div key={req.requestId} className="bg-slate-800/40 border border-slate-700/50 p-4 rounded-xl flex justify-between items-center hover:bg-slate-800/60 transition-colors">
                                                <div className="flex items-center gap-4">
                                                    <div className={`p-2 rounded-lg ${req.status === 'APPROVED' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-700 text-slate-400'}`}><FileText size={20} /></div>
                                                    <div>
                                                        <div className="font-medium text-slate-200">{req.filename}</div>
                                                        <div className="text-xs text-slate-500">From: {req.ownerEmail}</div>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-3">
                                                    {req.status === 'APPROVED' ? (
                                                        <>
                                                            <button onClick={() => handleResendOtp(req.fileId)} className="text-xs text-slate-400 hover:text-white underline">Resend OTP</button>
                                                            <button onClick={() => { setSelectedSharedFile({id: req.fileId, name: req.filename}); setOtpModalOpen(true); }} className="text-xs bg-emerald-500/20 hover:bg-emerald-500/40 text-emerald-400 border border-emerald-500/30 py-1.5 px-3 rounded transition-colors flex items-center gap-1">
                                                                <Key size={14} /> Provide OTP & Decrypt
                                                            </button>
                                                        </>
                                                    ) : (
                                                        <span className={`text-xs px-2 py-1 rounded uppercase border ${req.status === 'PENDING' ? 'text-yellow-400 border-yellow-400/30 bg-yellow-400/10' : 'text-red-400 border-red-400/30 bg-red-400/10'}`}>
                                                            {req.status}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                </main>

                {/* Sidebar */}
                <aside className="flex flex-col gap-8">
                    {/* Sharing Requests Panel (For Owner) */}
                    <div className="glass p-6">
                        <div className="flex items-center gap-3 mb-4">
                            <Users className="text-primary" size={24} />
                            <h2 className="text-lg font-semibold">Access Requests</h2>
                        </div>
                        <div className="space-y-3 max-h-[250px] overflow-y-auto pr-2">
                            {sharingRequests.length === 0 && <p className="text-xs text-slate-500">No pending access requests.</p>}
                            {sharingRequests.map(req => (
                                <div key={req.id} className="bg-slate-800/60 p-3 rounded-lg flex flex-col gap-2">
                                    <div className="text-sm truncate">User: <span className="font-medium">{req.requester.email}</span></div>
                                    <div className="text-xs text-slate-400 truncate">File: {req.file.filename}</div>
                                    <div className="flex gap-2 mt-1">
                                        <button onClick={() => handleApproveRequest(req.id)} className="flex-1 bg-emerald-500/20 hover:bg-emerald-500/40 text-emerald-400 border border-emerald-500/30 text-xs py-1.5 rounded transition-colors"> Approve </button>
                                        <button onClick={() => handleDenyRequest(req.id)} className="flex-1 bg-red-500/20 hover:bg-red-500/40 text-red-400 border border-red-500/30 text-xs py-1.5 rounded transition-colors"> Deny </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {isAdmin && (
                        <div className="glass p-6">
                            <div className="flex items-center gap-3 mb-6">
                                <KeyRound className="text-accent" size={24} />
                                <h2 className="text-lg font-semibold">Admin Controls</h2>
                            </div>
                            <button onClick={handleRotateKeys} className="w-full bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-medium rounded-xl px-4 py-3 mb-6 transition-colors flex items-center justify-center gap-2 shadow-lg">
                                <RefreshCw size={18} /> Rotate Master Keys
                            </button>
                            <div className="border-t border-white/10 pt-6">
                                <h3 className="text-sm font-medium text-slate-300 mb-4">Pending Approvals ({pendingUsers.length})</h3>
                                <div className="space-y-3 max-h-[300px] overflow-y-auto">
                                    {pendingUsers.length === 0 && <p className="text-xs text-slate-500">No users pending approval.</p>}
                                    {pendingUsers.map(u => (
                                        <div key={u.id} className="bg-slate-800/60 p-3 rounded-lg flex flex-col gap-2">
                                            <div className="text-sm truncate">{u.email}</div>
                                            <div className="text-xs text-slate-400">Role: {u.role}</div>
                                            <div className="flex gap-2 mt-1">
                                                <button onClick={() => handleApproveUser(u.id)} className="flex-1 bg-emerald-500/20 hover:bg-emerald-500/40 text-emerald-400 border border-emerald-500/30 text-xs py-1.5 rounded transition-colors">Approve</button>
                                                <button onClick={() => handleRejectUser(u.id)} className="flex-1 bg-red-500/20 hover:bg-red-500/40 text-red-400 border border-red-500/30 text-xs py-1.5 rounded transition-colors">Reject</button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="glass p-6 flex-1 flex flex-col">
                        <div className="flex items-center gap-3 mb-6">
                            <Activity className="text-emerald-400" size={24} />
                            <h2 className="text-lg font-semibold">Audit Logs</h2>
                        </div>
                        <div className="flex-1 overflow-y-auto pr-2 space-y-4 text-sm max-h-[250px]">
                            {logs.length === 0 && <p className="text-slate-500">No logs generated yet.</p>}
                            {logs.map(log => (
                                <div key={log.id} className="border-l-2 border-emerald-500/30 pl-3 py-1">
                                    <div className="flex justify-between items-start mb-1">
                                        <span className="font-medium text-slate-300">{log.action.replace(/_/g, ' ')}</span>
                                        <span className="text-xs text-slate-500">{new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                    </div>
                                    <p className="text-slate-400 text-xs">{log.user?.email || 'System'}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                </aside>
            </div>

            {/* OTP Modal */}
            {otpModalOpen && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="glass p-8 max-w-md w-full relative">
                        <button onClick={() => setOtpModalOpen(false)} className="absolute top-4 right-4 text-slate-400 hover:text-white text-xl">&times;</button>
                        <h3 className="text-xl font-semibold mb-2 flex items-center gap-2"> <Key className="text-primary" /> Enter Secure OTP</h3>
                        <p className="text-sm text-slate-400 mb-6">Enter the 6-digit OTP sent to your email to decrypt <span className="text-white font-medium">{selectedSharedFile?.name}</span>.</p>
                        
                        <form onSubmit={handleDownloadShared}>
                            <input 
                                type="text" 
                                placeholder="000000" 
                                maxLength={6}
                                value={otpInput}
                                onChange={e => setOtpInput(e.target.value)}
                                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 mb-6 font-mono text-center text-2xl tracking-[0.5em] text-white focus:outline-none focus:border-primary"
                                autoFocus
                            />
                            <div className="flex gap-3">
                                <button type="button" onClick={() => setOtpModalOpen(false)} className="flex-1 px-4 py-2 border border-slate-700 text-slate-300 rounded-xl hover:bg-slate-800 transition-colors">Cancel</button>
                                <button type="submit" disabled={otpInput.length < 6} className="btn-primary flex-1">Decrypt File</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {shareModalFile && (
                <ShareModal 
                    fileId={shareModalFile.id} 
                    filename={shareModalFile.name} 
                    onClose={() => setShareModalFile(null)} 
                />
            )}
        </div>
    );
}
