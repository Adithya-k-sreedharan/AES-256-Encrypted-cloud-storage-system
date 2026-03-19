import { useState } from 'react';
import { sendShareOtp } from '../services/shareApi';
import { X, Send, Mail } from 'lucide-react';

interface ShareModalProps {
    fileId: string;
    filename: string;
    onClose: () => void;
}

export function ShareModal({ fileId, filename, onClose }: ShareModalProps) {
    const [email, setEmail] = useState('');
    const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
    const [message, setMessage] = useState('');

    const handleSend = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!email) return;
        
        setStatus('loading');
        setMessage('');
        try {
            await sendShareOtp(fileId, email);
            setStatus('success');
            setMessage(`Secure OTP sent to ${email}`);
            setTimeout(() => onClose(), 2000);
        } catch (error: any) {
            setStatus('error');
            setMessage(error.response?.data?.error || 'Failed to send share request');
        }
    };

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="glass border border-slate-700 p-8 rounded-xl shadow-lg max-w-md w-full relative">
                <button onClick={onClose} className="absolute top-4 right-4 text-slate-400 hover:text-white transition-colors">
                    <X size={20} />
                </button>
                <h3 className="text-xl font-semibold mb-2 flex items-center gap-2 text-white">
                    <Mail className="text-primary" /> Direct Email Share
                </h3>
                <p className="text-sm text-slate-400 mb-6">
                    Share <span className="text-white font-medium">{filename}</span> directly. The recipient will receive a 6-digit OTP to decrypt the file.
                </p>
                
                <form onSubmit={handleSend}>
                    <input 
                        type="email" 
                        placeholder="Recipient's Email Address" 
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 mb-6 text-white focus:outline-none focus:border-primary disabled:opacity-50"
                        disabled={status === 'loading' || status === 'success'}
                        required
                    />
                    
                    {message && (
                        <div className={`mb-4 text-sm p-3 rounded-lg ${status === 'success' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-red-500/10 text-red-400 border border-red-500/20'}`}>
                            {message}
                        </div>
                    )}

                    <div className="flex gap-3">
                        <button type="button" onClick={onClose} className="flex-1 px-4 py-2 border border-slate-700 text-slate-300 rounded-xl hover:bg-slate-800 transition-colors">
                            Cancel
                        </button>
                        <button 
                            type="submit" 
                            disabled={!email || status === 'loading' || status === 'success'} 
                            className="btn-primary flex-1 flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                        >
                            {status === 'loading' ? 'Sending...' : <><Send size={16} /> Send OTP</>}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
