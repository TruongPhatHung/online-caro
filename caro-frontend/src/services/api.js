import axios from 'axios';
import { BACKEND_URL } from '../config';

const api = axios.create({
  baseURL: `${BACKEND_URL}/api`,
  timeout: 10000,
  headers: {
    'X-Tunnel-Skip-AntiPhishing-Page': 'true',
  },
});

export const roomApi = {
  createRoom: (payload) => api.post('/rooms/create', payload).then((r) => r.data),
  createAiRoom: (payload) => api.post('/rooms/create-ai', payload).then((r) => r.data),
  joinRoom: (payload) => api.post('/rooms/join', payload).then((r) => r.data),
  quickMatch: (payload) => api.post('/rooms/quick-match', payload).then((r) => r.data),
  getRoom: (roomId) => api.get(`/rooms/${roomId}`).then((r) => r.data),
  listRooms: () => api.get('/rooms/list').then((r) => r.data),
};

export const statsApi = {
  getLeaderboard: () => api.get('/stats/leaderboard').then((r) => r.data),
  getHistory: () => api.get('/stats/history').then((r) => r.data),
  getSummary: () => api.get('/stats/summary').then((r) => r.data),
  getAiStats: () => api.get('/stats/ai-stats').then((r) => r.data),
  recordAiMatch: (payload) => api.post('/stats/ai-match', payload).then((r) => r.data),
};

export const aiApi = {
  getUltimateMove: (payload) => api.post('/ai/move', payload).then((r) => r.data),
  learnFromLoss: (payload) => api.post('/ai/learn', payload).then((r) => r.data),
};
