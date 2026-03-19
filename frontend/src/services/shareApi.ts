import axios from 'axios';

const API_URL = 'http://localhost:4000/api/share';

const getAuthHeaders = () => {
    const token = localStorage.getItem('token');
    return { headers: { Authorization: `Bearer ${token}` } };
};

export const sendShareOtp = async (fileId: string, email: string) => {
    const res = await axios.post(`${API_URL}/send-otp`, { fileId, email }, getAuthHeaders());
    return res.data;
};

export const accessSharedFile = async (fileId: string, otp: string) => {
    const res = await axios.post(`${API_URL}/access`, { fileId, otp }, { 
        ...getAuthHeaders(), 
        responseType: 'blob' 
    });
    return res.data;
};

export const getReceivedShares = async () => {
    const res = await axios.get(`${API_URL}/received`, getAuthHeaders());
    return res.data;
};
