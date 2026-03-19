import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, LogOut, FileText, Key, ArrowLeft } from 'lucide-react';
import { getReceivedShares, accessSharedFile } from '../services/shareApi';

interface SharedFileRow {
    fileId: string;
    filename: string;
    ownerEmail: string;
    createdAt: string;
}

export default function SharedWithMe() {
    const navigate = useNavigate();
    const token = localStorage.getItem('token');
    
    const [sharedFiles, setSharedFiles] = useState<SharedFileRow[]>([]);
    const [otpModalOpen, setOtpModalOpen] = useState(false);
    const [selectedFile, setSelectedFile] = useState<{id: string, name: string} | null>(null);
    const [otpInput, setOtpInput] = useState('');
    const [errorMsg, setErrorMsg] = useState('');

    useEffect(() => {
        if (!token) {
            navigate('/login');
            return;
        }
        fetchShares();
    }, [token]);

    const fetchShares = async () => {
        try {
            const data = await getReceivedShares();
            setSharedFiles(data.sharedFiles);
        } catch (e) {
            console.error('Failed to fetch received shares');
        }
    };

    const handleAccess = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedFile || !otpInput) return;
        setErrorMsg('');
        
        try {
            const blobData = await accessSharedFile(selectedFile.id, otpInput);
            
            const url = window.URL.createObjectURL(new Blob([blobData]));
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', selectedFile.name);
            document.body.appendChild(link);
            link.click();
            link.remove();
            
            setOtpModalOpen(false);
            setOtpInput('');
        } catch (err: any) {
            setErrorMsg('Download failed. Incorrect, expired, or exhausted OTP.');
        }
    };

    const handleLogout = () => { localStorage.removeItem('token'); navigate('/login'); };

    return (
        <div className="min-h-screen p-8 ml-auto mr-auto max-w-7xl relative z-10 flex flex-col gap-8">
            <header className="glass flex justify-between items-center px-8 py-5">
                <div className="flex items-center gap-3">
                    <ShieldCheck className="text-primary" size={28} />
                    <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-white to-slate-400"> Secure Cloud Vault </h1>
                </div>
                <div className="flex gap-4">
                    <button onClick={() => navigate('/dashboard')} className="flex items-center gap-2 text-slate-400 hover:text-white transition-colors">
                        <ArrowLeft size={18} /> Back to Dashboard
                    </button>
                    <button onClick={handleLogout} className="flex items-center gap-2 text-slate-400 hover:text-white transition-colors ml-4 pl-4 border-l border-slate-700">
                        <LogOut size={18} /> Logout
                    </button>
                </div>
            </header>

            <main className="glass p-8 relative overflow-hidden group min-h-[500px]">
                <div className="absolute top-0 right-0 w-64 h-64 bg-primary/5 rounded-full blur-[80px] -mt-20 -mr-20 pointer-events-none transition-opacity group-hover:bg-primary/10"></div>
                
                <div className="mb-8 relative z-10">
                    <h2 className="text-2xl font-semibold mb-2">Direct Shared With Me</h2>
                    <p className="text-slate-400 text-sm">Files shared directly to your email via OTP.</p>
                </div>

                {sharedFiles.length === 0 ? (
                    <div className="border border-dashed border-slate-700/50 rounded-2xl p-12 text-center text-slate-500 relative z-10">
                        <FileText size={48} className="mx-auto mb-4 opacity-30" />
                        <p>No files have been directly shared with your email.</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto relative z-10">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-slate-700 text-slate-400 text-sm">
                                    <th className="pb-3 pl-4">File Name</th>
                                    <th className="pb-3">Owner</th>
                                    <th className="pb-3">Date Shared</th>
                                    <th className="pb-3 pr-4 text-right">Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {sharedFiles.map(file => (
                                    <tr key={file.fileId} className="border-b border-slate-800/50 hover:bg-slate-800/30 transition-colors">
                                        <td className="py-4 pl-4 font-medium text-slate-200 flex items-center gap-3">
                                            <div className="p-2 bg-slate-800 rounded-lg text-primary"><FileText size={16} /></div>
                                            {file.filename}
                                        </td>
                                        <td className="py-4 text-slate-400">{file.ownerEmail}</td>
                                        <td className="py-4 text-slate-500 text-sm">{new Date(file.createdAt).toLocaleDateString()}</td>
                                        <td className="py-4 pr-4 text-right">
                                            <button 
                                                onClick={() => { setSelectedFile({id: file.fileId, name: file.filename}); setOtpModalOpen(true); }}
                                                className="bg-primary/20 hover:bg-primary/40 text-primary border border-primary/30 px-4 py-1.5 rounded-lg text-sm transition-colors"
                                            >
                                                Access
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </main>

            {otpModalOpen && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="glass p-8 max-w-md w-full relative">
                        <button onClick={() => {setOtpModalOpen(false); setErrorMsg('');}} className="absolute top-4 right-4 text-slate-400 hover:text-white text-xl">&times;</button>
                        <h3 className="text-xl font-semibold mb-2 flex items-center gap-2"> <Key className="text-primary" /> Enter Direct OTP</h3>
                        <p className="text-sm text-slate-400 mb-6">Enter the 6-digit OTP sent to your email to decrypt <span className="text-white font-medium">{selectedFile?.name}</span>.</p>
                        
                        <form onSubmit={handleAccess}>
                            <input 
                                type="text" 
                                placeholder="000000" 
                                maxLength={6}
                                value={otpInput}
                                onChange={e => setOtpInput(e.target.value)}
                                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 mb-2 font-mono text-center text-2xl tracking-[0.5em] text-white focus:outline-none focus:border-primary"
                                autoFocus
                            />
                            {errorMsg && <p className="text-red-400 text-sm mb-4 text-center">{errorMsg}</p>}
                            <div className="flex gap-3 mt-6">
                                <button type="button" onClick={() => {setOtpModalOpen(false); setErrorMsg('');}} className="flex-1 px-4 py-2 border border-slate-700 text-slate-300 rounded-xl hover:bg-slate-800 transition-colors">Cancel</button>
                                <button type="submit" disabled={otpInput.length < 6} className="btn-primary flex-1">Decrypt File</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
