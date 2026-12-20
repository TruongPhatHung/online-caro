import { useState, useEffect, useCallback, useRef } from 'react';
import {
  User,
  Key,
  Users,
  Grid,
  PlusCircle,
  LogIn,
  Trophy,
  Swords,
  BarChart3,
  Clock,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  X,
  Bot,
  RefreshCw,
  Eye,
  Shield,
  Sparkles,
  Lock,
  Zap,
  Crown,
  Medal,
  Award,
  TrendingUp,
  Activity,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  AreaChart,
  Area,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { roomApi, statsApi } from '../services/api';
import './Lobby.css';

const DEFAULT_AI_STATS = {
  total: 0,
  wins: 0,
  draws: 0,
  losses: 0,
  winRate: 0,
  breakdown: [
    { name: 'Dễ', Thắng: 0, Hòa: 0, Thua: 0, winRate: 0 },
    { name: 'Trung bình', Thắng: 0, Hòa: 0, Thua: 0, winRate: 0 },
    { name: 'Khó', Thắng: 0, Hòa: 0, Thua: 0, winRate: 0 },
    { name: 'Siêu Cấp Pro', Thắng: 0, Hòa: 0, Thua: 0, winRate: 0 },
  ],
  radar: [
    { metric: 'Nhãn quan chiến thuật', player: 0, ai: 0 },
    { metric: 'Tỉ lệ đọc trận', player: 0, ai: 0 },
    { metric: 'Tốc độ ra đòn', player: 0, ai: 0 },
    { metric: 'Bản lĩnh đối đầu', player: 0, ai: 0 },
    { metric: 'Tỉ lệ thắng', player: 0, ai: 0 },
  ],
};

const DEFAULT_SUMMARY = {
  totalMatches: 0,
  totalPlayers: 0,
  topElo: 1000,
  topPlayer: '-',
  avgWinRate: 0,
};

function isPlainObject(val) {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

function CustomChartTooltip({ active, payload, label }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="custom-tooltip">
      <div className="tooltip-title">{label}</div>
      {payload.map((entry) => (
        <div key={entry.dataKey} className="tooltip-row">
          <span>{entry.name}</span>
          <strong>
            {entry.value}
            {entry.dataKey === 'winRate' ? '%' : ''}
          </strong>
        </div>
      ))}
    </div>
  );
}

function getTierInfo(elo = 1000) {
  if (elo >= 1300) return { label: 'Grandmaster', cls: 'tier-gm' };
  if (elo >= 1150) return { label: 'Master', cls: 'tier-master' };
  if (elo >= 1050) return { label: 'Diamond', cls: 'tier-diamond' };
  return { label: 'Challenger', cls: 'tier-challenger' };
}

function RankIcon({ rank }) {
  if (rank === 1) return <Crown size={13} />;
  if (rank === 2) return <Medal size={13} />;
  if (rank === 3) return <Award size={13} />;
  return null;
}

function HeroDuelScene() {
  const gridLines = [26, 52, 78, 104, 130];
  return (
    <div className="hero-duel-stage" aria-hidden="true">
      <svg className="hero-duel-svg" viewBox="0 0 380 164" fill="none">
        {/* Đường kết nối năng lượng giữa Người chơi - Bàn cờ - Ultimate AI */}
        <path className="duel-link link-player" d="M74 82 H112" stroke="#00e5ff" strokeWidth="1.8" strokeDasharray="4 4" />
        <path className="duel-link link-ai" d="M268 82 H306" stroke="#ff2e63" strokeWidth="1.8" strokeDasharray="4 4" />

        {/* Node Người chơi (Bên trái) */}
        <g transform="translate(40, 82)">
          <circle className="duel-ring-pulse" r="28" stroke="rgba(0,229,255,0.45)" strokeWidth="1.5" />
          <circle r="21" fill="rgba(0,229,255,0.1)" stroke="#00e5ff" strokeWidth="1.8" />
          <path d="M-7 -7L7 7M7 -7L-7 7" stroke="#00e5ff" strokeWidth="2.8" strokeLinecap="round" />
          <text y="38" textAnchor="middle" fill="#94a3b8" fontSize="9" fontWeight="700" letterSpacing="1">
            PLAYER
          </text>
        </g>

        {/* Bàn cờ đối kháng trung tâm */}
        <g transform="translate(112, 4)">
          <rect x="0" y="0" width="156" height="156" rx="10" fill="rgba(5,8,17,0.92)" stroke="rgba(56,189,248,0.35)" strokeWidth="1.4" />
          {gridLines.map((pos) => (
            <g key={pos}>
              <line x1={pos} y1="4" x2={pos} y2="152" stroke="rgba(148,163,184,0.16)" strokeWidth="1" />
              <line x1="4" y1={pos} x2="152" y2={pos} stroke="rgba(148,163,184,0.16)" strokeWidth="1" />
            </g>
          ))}

          {/* Các nước đấu trí */}
          <g className="matrix-stone ms-1">
            <path d="M33 33L45 45M45 33L33 45" stroke="#00e5ff" strokeWidth="2.8" strokeLinecap="round" />
          </g>
          <g className="matrix-stone ms-2">
            <circle cx="65" cy="39" r="6.2" stroke="#ff2e63" strokeWidth="2.8" />
          </g>
          <g className="matrix-stone ms-3">
            <path d="M59 59L71 71M71 59L59 71" stroke="#00e5ff" strokeWidth="2.8" strokeLinecap="round" />
          </g>
          <g className="matrix-stone ms-4">
            <circle cx="91" cy="65" r="6.2" stroke="#ff2e63" strokeWidth="2.8" />
          </g>
          <g className="matrix-stone ms-5">
            <path d="M85 85L97 97M97 85L85 97" stroke="#00e5ff" strokeWidth="2.8" strokeLinecap="round" />
          </g>
          <g className="matrix-stone ms-6">
            <circle cx="117" cy="91" r="6.2" stroke="#ff2e63" strokeWidth="2.8" />
          </g>
          <g className="matrix-stone ms-7">
            <path d="M111 111L123 123M123 111L111 123" stroke="#00e5ff" strokeWidth="2.8" strokeLinecap="round" />
          </g>
          <g className="matrix-stone ms-8">
            <circle cx="143" cy="117" r="6.2" stroke="#ff2e63" strokeWidth="2.8" />
          </g>

          {/* Khung ngắm AI phán đoán vị trí sắp đánh */}
          <rect
            className="prediction-reticle"
            x="106"
            y="106"
            width="22"
            height="22"
            rx="4"
            stroke="#fbbf24"
            strokeWidth="1.6"
            strokeDasharray="4 2"
          />

          <line
            className="matrix-win-beam"
            x1="36"
            y1="36"
            x2="120"
            y2="120"
            stroke="#fbbf24"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>

        {/* Node Ultimate AI (Bên phải) */}
        <g transform="translate(340, 82)">
          <circle className="duel-orbit" r="29" stroke="rgba(168,85,247,0.55)" strokeWidth="1.4" strokeDasharray="10 6" />
          <circle r="21" fill="rgba(255,46,99,0.12)" stroke="#ff2e63" strokeWidth="1.8" />
          <circle r="7.5" stroke="#ff2e63" strokeWidth="2.8" />
          <text y="38" textAnchor="middle" fill="#fb7185" fontSize="9" fontWeight="700" letterSpacing="1">
            ULTIMATE AI
          </text>
        </g>
      </svg>
    </div>
  );
}

function formatDuration(sec) {
  if (!sec || sec <= 0) return '--';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}p${s}s` : `${s}s`;
}

function Lobby({ onRoomJoined, onStartAI }) {
  const [playerName, setPlayerName] = useState(
    () => localStorage.getItem('caro_player_name') || ''
  );
  const [activeTab, setActiveTab] = useState('pvp');
  const [chartTab, setChartTab] = useState('wdl'); // 'wdl' | 'winrate' | 'ai' | 'radar'

  // PvP state
  const [roomId, setRoomId] = useState('');
  const [roomPassword, setRoomPassword] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [maxPlayers, setMaxPlayers] = useState(2);
  const [boardSize, setBoardSize] = useState(15);
  const [turnTimeSeconds, setTurnTimeSeconds] = useState(60);
  const [blockTwoEnds, setBlockTwoEnds] = useState(false);
  const [openRooms, setOpenRooms] = useState([]);

  // AI state
  const [aiDifficulty, setAiDifficulty] = useState('hard');
  const [aiBoardSize, setAiBoardSize] = useState(15);
  const [aiSymbol, setAiSymbol] = useState('X');
  const [aiBlockTwoEnds, setAiBlockTwoEnds] = useState(false);

  // Stats state
  const [leaderboard, setLeaderboard] = useState([]);
  const [history, setHistory] = useState([]);
  const [aiStats, setAiStats] = useState(DEFAULT_AI_STATS);
  const [summary, setSummary] = useState(DEFAULT_SUMMARY);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const showToast = (message, type = 'warning') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    localStorage.setItem('caro_player_name', playerName);
  }, [playerName]);

  const fetchOpenRooms = useCallback(async () => {
    try {
      const rooms = await roomApi.listRooms();
      if (Array.isArray(rooms)) {
        setOpenRooms(rooms);
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchLobbyData = useCallback(async () => {
    const results = await Promise.allSettled([
      statsApi.getLeaderboard(),
      statsApi.getHistory(),
      roomApi.listRooms(),
      statsApi.getSummary(),
      statsApi.getAiStats(),
    ]);

    const [lbRes, histRes, roomsRes, sumRes, aiRes] = results;

    if (lbRes.status === 'fulfilled' && Array.isArray(lbRes.value)) {
      setLeaderboard(lbRes.value);
    }
    if (histRes.status === 'fulfilled' && Array.isArray(histRes.value)) {
      setHistory(histRes.value);
    }
    if (roomsRes.status === 'fulfilled' && Array.isArray(roomsRes.value)) {
      setOpenRooms(roomsRes.value);
    }
    if (sumRes.status === 'fulfilled' && isPlainObject(sumRes.value)) {
      setSummary((prev) => ({ ...prev, ...sumRes.value }));
    }
    if (aiRes.status === 'fulfilled' && isPlainObject(aiRes.value)) {
      setAiStats({
        ...DEFAULT_AI_STATS,
        ...aiRes.value,
        breakdown: Array.isArray(aiRes.value.breakdown)
          ? aiRes.value.breakdown
          : DEFAULT_AI_STATS.breakdown,
        radar: Array.isArray(aiRes.value.radar)
          ? aiRes.value.radar
          : DEFAULT_AI_STATS.radar,
      });
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchLobbyData();
    const roomsInterval = setInterval(fetchOpenRooms, 5000);
    const statsInterval = setInterval(fetchLobbyData, 15000);
    return () => {
      clearInterval(roomsInterval);
      clearInterval(statsInterval);
    };
  }, [fetchLobbyData, fetchOpenRooms]);

  const handleCreateRoom = async () => {
    const clean = playerName.trim();
    if (!clean) return showToast('Vui lòng nhập tên của bạn!', 'warning');
    try {
      const room = await roomApi.createRoom({
        playerName: clean,
        maxPlayers,
        boardSize,
        blockTwoEnds,
        turnTimeSeconds,
        password: roomPassword.trim() || null,
      });
      if (!isPlainObject(room) || !room.roomId) {
        return showToast('Máy chủ trả về dữ liệu không hợp lệ. Kiểm tra lại kết nối Backend!', 'error');
      }
      onRoomJoined(room, clean);
    } catch (error) {
      showToast(error.response?.data?.message || 'Không thể kết nối máy chủ!', 'error');
    }
  };

  const handleQuickMatch = async () => {
    const clean = playerName.trim();
    if (!clean) return showToast('Vui lòng nhập tên của bạn!', 'warning');
    try {
      const room = await roomApi.quickMatch({ playerName: clean });
      if (!isPlainObject(room) || !room.roomId) {
        return showToast('Máy chủ trả về dữ liệu không hợp lệ. Kiểm tra lại kết nối Backend!', 'error');
      }
      onRoomJoined(room, clean);
    } catch (error) {
      showToast(error.response?.data?.message || 'Không thể tìm trận nhanh!', 'error');
    }
  };

  const handleJoinRoom = async (targetRoomId = roomId, spectator = false, pwd = joinPassword) => {
    const cleanName = playerName.trim();
    const cleanRoom = targetRoomId.trim().toUpperCase();
    if (!cleanName || !cleanRoom) {
      return showToast('Vui lòng nhập tên và mã phòng!', 'warning');
    }
    try {
      const room = await roomApi.joinRoom({
        roomId: cleanRoom,
        playerName: cleanName,
        spectator,
        password: pwd || null,
      });
      if (!isPlainObject(room) || !room.roomId) {
        return showToast('Máy chủ trả về dữ liệu không hợp lệ. Kiểm tra lại kết nối Backend!', 'error');
      }
      onRoomJoined(room, cleanName);
    } catch (error) {
      showToast(
        error.response?.data?.message || 'Không tìm thấy phòng hoặc phòng đã đầy!',
        'error'
      );
    }
  };

  const handleStartAiGame = () => {
    const cleanName = playerName.trim() || 'Người chơi';
    onStartAI(
      {
        difficulty: aiDifficulty,
        boardSize: aiBoardSize,
        playerSymbol: aiSymbol,
        blockTwoEnds: aiBlockTwoEnds,
      },
      cleanName
    );
  };

  const calcWinRateNum = (p) => {
    const total = (p.wins || 0) + (p.draws || 0) + (p.losses || 0);
    if (total === 0) return 0;
    return Math.round(((p.wins || 0) / total) * 100);
  };

  const safeLeaderboard = Array.isArray(leaderboard) ? leaderboard : [];
  const safeHistory = Array.isArray(history) ? history : [];
  const safeOpenRooms = Array.isArray(openRooms) ? openRooms : [];
  const safeBreakdown = Array.isArray(aiStats?.breakdown)
    ? aiStats.breakdown
    : DEFAULT_AI_STATS.breakdown;

  const chartData = safeLeaderboard.slice(0, 6).map((p) => ({
    name: p.playerName,
    Thắng: p.wins || 0,
    Hòa: p.draws || 0,
    Thua: p.losses || 0,
    winRate: calcWinRateNum(p),
    elo: p.elo ?? 1000,
  }));

  const aiPieData = [
    { name: 'Thắng', value: aiStats?.wins || 0, color: '#00f0ff' },
    { name: 'Hòa', value: aiStats?.draws || 0, color: '#fbbf24' },
    { name: 'Thua', value: aiStats?.losses || 0, color: '#ff003c' },
  ].filter((d) => d.value > 0);

  const radarData =
    Array.isArray(aiStats?.radar) && aiStats.radar.length > 0
      ? aiStats.radar
      : DEFAULT_AI_STATS.radar;

  return (
    <div className="lobby-page">
      <div className="lobby-ambient" aria-hidden="true">
        <div className="cyber-grid-bg" />
        <div className="ambient-orb orb-cyan" />
        <div className="ambient-orb orb-purple" />
        <div className="ambient-orb orb-crimson" />
      </div>

      {toast && (
        <div className="toast-container">
          <div className={`toast-card ${toast.type}`}>
            <div className="toast-icon">
              {toast.type === 'error' && <AlertCircle size={18} />}
              {toast.type === 'warning' && <AlertTriangle size={18} />}
              {toast.type === 'success' && <CheckCircle2 size={18} />}
            </div>
            <span>{toast.message}</span>
            <button className="toast-close" onClick={() => setToast(null)}>
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      <header className="hero-showcase">
        <div className="hero-copy">
          <div className="hero-badge">
            <span className="live-dot" />
            <Sparkles size={14} /> REALTIME MULTIPLAYER &amp; MINIMAX AI
          </div>
          <h1 className="hero-title hero-title-shimmer">CARO ARENA</h1>
          <p className="hero-subtitle">
            Đấu trí trực tuyến thời gian thực qua WebSocket hoặc thử thách bản thân với Bot AI
          </p>
          <div className="hero-specs">
            <span className="hero-spec-pill">
              <Zap size={13} className="text-primary" /> Đồng bộ STOMP Realtime
            </span>
            <span className="hero-spec-pill">
              <Bot size={13} className="text-win" /> Minimax + Alpha-Beta
            </span>
            <span className="hero-spec-pill">
              <Trophy size={13} className="text-draw" /> Hệ thống Elo K=32
            </span>
          </div>
        </div>

        <HeroDuelScene />
      </header>

      <div className="lobby-wrapper">
        {/* CỘT TRÁI: TẠO / VÀO PHÒNG & ĐẤU AI */}
        <div className="lobby-main modern-card">
          <div className="input-group">
            <User size={18} className="input-icon" />
            <input
              type="text"
              placeholder="Nhập tên hiển thị của bạn..."
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              maxLength={24}
            />
          </div>

          <div className="mode-tabs">
            <button
              type="button"
              className={`mode-tab ${activeTab === 'pvp' ? 'active' : ''}`}
              onClick={() => setActiveTab('pvp')}
            >
              <Swords size={17} /> Chơi Online (PvP)
            </button>
            <button
              type="button"
              className={`mode-tab ${activeTab === 'ai' ? 'active' : ''}`}
              onClick={() => setActiveTab('ai')}
            >
              <Bot size={17} /> Đấu với AI (PvE)
            </button>
          </div>

          {activeTab === 'pvp' ? (
            <div className="tab-panel">
              <button onClick={handleQuickMatch} className="action-btn quick-btn">
                <Zap size={18} /> Tìm Trận Nhanh (2P)
              </button>

              <div className="divider">
                <span>HOẶC TẠO PHÒNG TÙY CHỈNH</span>
              </div>

              <div className="room-settings">
                <div className="select-wrapper">
                  <Users size={15} className="select-icon" />
                  <select
                    value={maxPlayers}
                    onChange={(e) => setMaxPlayers(Number(e.target.value))}
                  >
                    <option value={2}>2 Người chơi</option>
                    <option value={3}>3 Người (X-O-Y)</option>
                  </select>
                </div>

                <div className="select-wrapper">
                  <Grid size={15} className="select-icon" />
                  <select
                    value={boardSize}
                    onChange={(e) => setBoardSize(Number(e.target.value))}
                  >
                    <option value={15}>Bàn 15x15</option>
                    <option value={20}>Bàn 20x20</option>
                    <option value={25}>Bàn 25x25</option>
                  </select>
                </div>
              </div>

              <div className="room-settings">
                <div className="select-wrapper">
                  <Clock size={15} className="select-icon" />
                  <select
                    value={turnTimeSeconds}
                    onChange={(e) => setTurnTimeSeconds(Number(e.target.value))}
                  >
                    <option value={30}>30 giây / lượt</option>
                    <option value={60}>60 giây / lượt</option>
                    <option value={90}>90 giây / lượt</option>
                    <option value={120}>120 giây / lượt</option>
                  </select>
                </div>

                <label className="rule-toggle">
                  <input
                    type="checkbox"
                    checked={blockTwoEnds}
                    onChange={(e) => setBlockTwoEnds(e.target.checked)}
                  />
                  <Shield size={15} />
                  <span>Chặn 2 đầu</span>
                </label>
              </div>

              <div className="input-group">
                <Lock size={17} className="input-icon" />
                <input
                  type="password"
                  placeholder="Mật khẩu phòng (bỏ trống nếu công khai)"
                  value={roomPassword}
                  onChange={(e) => setRoomPassword(e.target.value)}
                  maxLength={20}
                />
              </div>

              <button onClick={handleCreateRoom} className="action-btn create-btn">
                <PlusCircle size={18} /> Tạo Phòng Mới
              </button>

              <div className="divider">
                <span>HOẶC VÀO BẰNG MÃ</span>
              </div>

              <div className="join-group">
                <div className="input-group flex-1">
                  <Key size={17} className="input-icon" />
                  <input
                    type="text"
                    placeholder="Mã phòng (VD: AB12CD)"
                    value={roomId}
                    onChange={(e) => setRoomId(e.target.value.toUpperCase())}
                  />
                </div>
                <button
                  onClick={() => handleJoinRoom(roomId, false, joinPassword)}
                  className="action-btn join-btn"
                >
                  <LogIn size={17} /> Vào
                </button>
              </div>
              <div className="input-group">
                <Lock size={17} className="input-icon" />
                <input
                  type="password"
                  placeholder="Mật khẩu (nếu phòng có khóa)"
                  value={joinPassword}
                  onChange={(e) => setJoinPassword(e.target.value)}
                  maxLength={20}
                />
              </div>

              <div className="open-rooms-box">
                <div className="open-rooms-header">
                  <span>
                    <span className="live-dot" /> Phòng đang hoạt động ({safeOpenRooms.length})
                  </span>
                  <button
                    type="button"
                    className="icon-refresh-btn"
                    onClick={fetchOpenRooms}
                    title="Làm mới danh sách"
                  >
                    <RefreshCw size={14} />
                  </button>
                </div>
                {safeOpenRooms.length === 0 ? (
                  <div className="empty-rooms">Chưa có phòng nào. Hãy tạo phòng mới!</div>
                ) : (
                  <div className="open-rooms-list">
                    {safeOpenRooms.map((r) => (
                      <div key={r.roomId} className="open-room-item">
                        <div>
                          <div className="open-room-id">
                            {r.hasPassword && <Lock size={13} className="text-draw" />}
                            {r.aiRoom && <Bot size={13} className="text-primary" />}
                            <strong>{r.roomId}</strong> • {r.host}
                            {r.aiRoom && <span className="mode-pill">AI {r.aiDifficulty}</span>}
                          </div>
                          <div className="open-room-meta">
                            {r.activePlayers}/{r.maxPlayers} người • {r.boardSize}x{r.boardSize}
                            {r.spectators > 0 && (
                              <>
                                {' • '}
                                <Eye size={12} /> {r.spectators}
                              </>
                            )}
                          </div>
                        </div>
                        <div className="open-room-actions">
                          {r.status === 'WAITING' ? (
                            <button
                              type="button"
                              className="mini-btn join-mini"
                              onClick={() => {
                                if (r.hasPassword) {
                                  const pwd = window.prompt(`Nhập mật khẩu phòng ${r.roomId}:`);
                                  if (pwd !== null) handleJoinRoom(r.roomId, false, pwd);
                                } else {
                                  handleJoinRoom(r.roomId, false, '');
                                }
                              }}
                            >
                              Vào
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="mini-btn watch-mini"
                              onClick={() => handleJoinRoom(r.roomId, true, '')}
                              title="Vào xem trận đấu"
                            >
                              <Eye size={13} /> Xem
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="tab-panel">
              <div className="ai-field">
                <label className="field-label">Độ khó AI</label>
                <div className="pill-group pill-group-4">
                  {[
                    { id: 'easy', label: 'Dễ' },
                    { id: 'medium', label: 'Trung bình' },
                    { id: 'hard', label: 'Khó' },
                    { id: 'ultimate', label: 'Siêu Cấp Pro' },
                  ].map((lvl) => (
                    <button
                      key={lvl.id}
                      type="button"
                      className={`pill-btn ${lvl.id === 'ultimate' ? 'pill-ultimate' : ''} ${
                        aiDifficulty === lvl.id ? 'active' : ''
                      }`}
                      onClick={() => setAiDifficulty(lvl.id)}
                    >
                      {lvl.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="room-settings">
                <div className="select-wrapper">
                  <Grid size={15} className="select-icon" />
                  <select
                    value={aiBoardSize}
                    onChange={(e) => setAiBoardSize(Number(e.target.value))}
                  >
                    <option value={15}>Bàn 15x15</option>
                    <option value={20}>Bàn 20x20</option>
                    <option value={25}>Bàn 25x25</option>
                  </select>
                </div>

                <div className="select-wrapper">
                  <Swords size={15} className="select-icon" />
                  <select value={aiSymbol} onChange={(e) => setAiSymbol(e.target.value)}>
                    <option value="X">Đi trước (Quân X)</option>
                    <option value="O">Đi sau (Quân O)</option>
                  </select>
                </div>
              </div>

              <label className="rule-toggle full-width">
                <input
                  type="checkbox"
                  checked={aiBlockTwoEnds}
                  onChange={(e) => setAiBlockTwoEnds(e.target.checked)}
                />
                <Shield size={15} />
                <span>Áp dụng luật chặn 2 đầu (Caro VN)</span>
              </label>

              <button onClick={handleStartAiGame} className="action-btn ai-start-btn">
                <Bot size={18} /> Bắt Đầu Đấu Với AI
              </button>
            </div>
          )}
        </div>

        {/* CỘT PHẢI: KPI STRIP, BIỂU ĐỒ NÂNG CẤP & BẢNG XẾP HẠNG */}
        <div className="lobby-stats">
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-icon kpi-cyan">
                <Activity size={18} />
              </div>
              <div>
                <div className="kpi-label">Tổng trận đấu</div>
                <div className="kpi-value">{summary.totalMatches ?? 0}</div>
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-icon kpi-purple">
                <Users size={18} />
              </div>
              <div>
                <div className="kpi-label">Cao thủ xếp hạng</div>
                <div className="kpi-value">{summary.totalPlayers ?? 0}</div>
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-icon kpi-gold">
                <Crown size={18} />
              </div>
              <div>
                <div className="kpi-label">Elo đỉnh cao</div>
                <div className="kpi-value">{summary.topElo ?? 1000}</div>
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-icon kpi-green">
                <TrendingUp size={18} />
              </div>
              <div>
                <div className="kpi-label">
                  {(summary.totalPlayers ?? 0) > 0 ? 'Tỉ lệ thắng PvP' : 'Tỉ lệ thắng AI'}
                </div>
                <div className="kpi-value">
                  {(summary.totalPlayers ?? 0) > 0 ? summary.avgWinRate ?? 0 : aiStats?.winRate ?? 0}%
                </div>
              </div>
            </div>
          </div>

          <div className="stats-section modern-card">
            <div className="section-header-row">
              <h3>
                <BarChart3 size={20} className="text-primary" />{' '}
                {chartTab === 'ai'
                  ? `Thống Kê Đấu AI (${aiStats?.total ?? 0} trận • Thắng ${aiStats?.winRate ?? 0}%)`
                  : chartTab === 'radar'
                  ? 'Radar Phân Tích Chiến Thuật'
                  : 'Phân Tích Hiệu Suất Cao Thủ'}
              </h3>
              <div className="chart-tabs">
                <button
                  type="button"
                  className={`chart-tab-btn ${chartTab === 'wdl' ? 'active' : ''}`}
                  onClick={() => setChartTab('wdl')}
                >
                  PvP W/D/L
                </button>
                <button
                  type="button"
                  className={`chart-tab-btn ${chartTab === 'winrate' ? 'active' : ''}`}
                  onClick={() => setChartTab('winrate')}
                >
                  Tỉ lệ (%)
                </button>
                <button
                  type="button"
                  className={`chart-tab-btn ${chartTab === 'ai' ? 'active' : ''}`}
                  onClick={() => setChartTab('ai')}
                >
                  Đấu với AI
                </button>
                <button
                  type="button"
                  className={`chart-tab-btn ${chartTab === 'radar' ? 'active' : ''}`}
                  onClick={() => setChartTab('radar')}
                >
                  Radar ROG
                </button>
              </div>
            </div>

            <div className="chart-box">
              {chartTab === 'ai' ? (
                <div className="ai-charts-split">
                  <ResponsiveContainer width="66%" height="100%">
                    <BarChart data={safeBreakdown}>
                      <defs>
                        <linearGradient id="gradAiWin" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#00f0ff" stopOpacity={0.95} />
                          <stop offset="100%" stopColor="#0284c7" stopOpacity={0.65} />
                        </linearGradient>
                        <linearGradient id="gradAiDraw" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#fbbf24" stopOpacity={0.95} />
                          <stop offset="100%" stopColor="#d97706" stopOpacity={0.65} />
                        </linearGradient>
                        <linearGradient id="gradAiLoss" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#ff003c" stopOpacity={0.95} />
                          <stop offset="100%" stopColor="#9f1239" stopOpacity={0.65} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" vertical={false} />
                      <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} tickLine={false} />
                      <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} tickLine={false} axisLine={false} />
                      <Tooltip content={<CustomChartTooltip />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
                      <Legend />
                      <Bar dataKey="Thắng" fill="url(#gradAiWin)" radius={[4, 4, 0, 0]} barSize={16} />
                      <Bar dataKey="Hòa" fill="url(#gradAiDraw)" radius={[4, 4, 0, 0]} barSize={16} />
                      <Bar dataKey="Thua" fill="url(#gradAiLoss)" radius={[4, 4, 0, 0]} barSize={16} />
                    </BarChart>
                  </ResponsiveContainer>
                  <ResponsiveContainer width="34%" height="100%">
                    <PieChart>
                      <Pie
                        data={aiPieData.length > 0 ? aiPieData : [{ name: 'Chưa có trận', value: 1, color: '#1e293b' }]}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius="52%"
                        outerRadius="80%"
                        paddingAngle={3}
                        stroke="none"
                      >
                        {(aiPieData.length > 0 ? aiPieData : [{ color: '#1e293b' }]).map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip content={<CustomChartTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <ResponsiveContainer>
                  {chartTab === 'wdl' ? (
                    <BarChart data={chartData}>
                      <defs>
                        <linearGradient id="gradWin" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#2ed573" stopOpacity={0.95} />
                          <stop offset="100%" stopColor="#059669" stopOpacity={0.65} />
                        </linearGradient>
                        <linearGradient id="gradDraw" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#fbbf24" stopOpacity={0.95} />
                          <stop offset="100%" stopColor="#d97706" stopOpacity={0.65} />
                        </linearGradient>
                        <linearGradient id="gradLoss" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#ff003c" stopOpacity={0.95} />
                          <stop offset="100%" stopColor="#9f1239" stopOpacity={0.65} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" vertical={false} />
                      <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} tickLine={false} />
                      <YAxis stroke="#94a3b8" fontSize={12} allowDecimals={false} tickLine={false} axisLine={false} />
                      <Tooltip content={<CustomChartTooltip />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
                      <Legend />
                      <Bar dataKey="Thắng" fill="url(#gradWin)" radius={[5, 5, 0, 0]} barSize={18} />
                      <Bar dataKey="Hòa" fill="url(#gradDraw)" radius={[5, 5, 0, 0]} barSize={18} />
                      <Bar dataKey="Thua" fill="url(#gradLoss)" radius={[5, 5, 0, 0]} barSize={18} />
                    </BarChart>
                  ) : chartTab === 'radar' ? (
                    <RadarChart data={radarData} cx="50%" cy="50%" outerRadius="70%">
                      <PolarGrid stroke="rgba(255, 0, 60, 0.25)" />
                      <PolarAngleAxis dataKey="metric" stroke="#cbd5e1" fontSize={11} />
                      <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                      <Radar
                        name="Người chơi"
                        dataKey="player"
                        stroke="#00f0ff"
                        strokeWidth={2}
                        fill="#00f0ff"
                        fillOpacity={0.25}
                      />
                      <Radar
                        name="Caro AI"
                        dataKey="ai"
                        stroke="#ff003c"
                        strokeWidth={2}
                        fill="#ff003c"
                        fillOpacity={0.25}
                      />
                      <Legend />
                      <Tooltip content={<CustomChartTooltip />} />
                    </RadarChart>
                  ) : (
                    <AreaChart data={chartData}>
                      <defs>
                        <linearGradient id="gradRate" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#00f0ff" stopOpacity={0.45} />
                          <stop offset="95%" stopColor="#00f0ff" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" vertical={false} />
                      <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} tickLine={false} />
                      <YAxis stroke="#94a3b8" fontSize={12} domain={[0, 100]} tickLine={false} axisLine={false} />
                      <Tooltip content={<CustomChartTooltip />} />
                      <Area
                        type="monotone"
                        dataKey="winRate"
                        name="Tỉ lệ thắng"
                        stroke="#00f0ff"
                        strokeWidth={2.5}
                        fill="url(#gradRate)"
                      />
                    </AreaChart>
                  )}
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="stats-row">
            <div className="stats-section modern-card">
              <h3>
                <Trophy size={19} className="text-win" /> Bảng Xếp Hạng Elo
              </h3>
              <div className="table-scroll">
                <table className="stats-table">
                  <thead>
                    <tr>
                      <th>Hạng</th>
                      <th>Người chơi</th>
                      <th>Elo</th>
                      <th>Tỉ lệ thắng</th>
                      <th>W/D/L</th>
                    </tr>
                  </thead>
                  <tbody>
                    {safeLeaderboard.length === 0 ? (
                      <tr>
                        <td colSpan="5" className="text-muted">
                          Chưa có dữ liệu xếp hạng
                        </td>
                      </tr>
                    ) : (
                      safeLeaderboard.slice(0, 8).map((player, index) => {
                        const rank = index + 1;
                        const tier = getTierInfo(player.elo ?? 1000);
                        const winRate = calcWinRateNum(player);
                        return (
                          <tr key={player.playerName}>
                            <td>
                              <span className={`rank-badge rank-${rank}`}>
                                <RankIcon rank={rank} /> #{rank}
                              </span>
                            </td>
                            <td className="fw-bold">
                              {player.playerName}
                              <span className={`tier-tag ${tier.cls}`}>{tier.label}</span>
                            </td>
                            <td className="elo-cell">{player.elo ?? 1000}</td>
                            <td>
                              <div className="winrate-cell">
                                <progress className="winrate-progress" value={winRate} max="100" />
                                <span>{winRate}%</span>
                              </div>
                            </td>
                            <td>
                              <span className="text-win">{player.wins || 0}</span>/
                              <span className="text-draw">{player.draws || 0}</span>/
                              <span className="text-lose">{player.losses || 0}</span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="stats-section modern-card">
              <h3>
                <Clock size={19} className="text-primary" /> Lịch Sử Trận Đấu
              </h3>
              <div className="table-scroll">
                <table className="stats-table">
                  <thead>
                    <tr>
                      <th>Chế độ</th>
                      <th>Trận đấu</th>
                      <th>Kết quả</th>
                    </tr>
                  </thead>
                  <tbody>
                    {safeHistory.length === 0 ? (
                      <tr>
                        <td colSpan="3" className="text-muted">
                          Chưa có trận đấu nào
                        </td>
                      </tr>
                    ) : (
                      safeHistory.slice(0, 8).map((match) => (
                        <tr key={match.id}>
                          <td>
                            <span className="mode-pill">{match.mode || '2P'}</span>
                          </td>
                          <td>
                            <div>
                              {match.playerX} vs {match.playerO}
                              {match.playerY ? ` vs ${match.playerY}` : ''}
                            </div>
                            <div className="history-meta">
                              {match.moveCount || 0} nước • {formatDuration(match.durationSeconds)}
                            </div>
                          </td>
                          <td>
                            <span
                              className={
                                match.winner === 'CANCELLED'
                                  ? 'text-lose'
                                  : match.winner === 'DRAW'
                                  ? 'text-draw'
                                  : 'text-win'
                              }
                            >
                              {match.winner === 'CANCELLED'
                                ? 'Hủy'
                                : match.winner === 'DRAW'
                                ? 'Hòa'
                                : match.winner}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Lobby;