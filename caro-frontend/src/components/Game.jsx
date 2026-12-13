import { useEffect, useState, useRef } from 'react';
import { Stomp } from '@stomp/stompjs';
import SockJS from 'sockjs-client';
import Confetti from 'react-confetti';
import {
  Trophy,
  Skull,
  RotateCcw,
  LogOut,
  Users,
  AlertCircle,
  Hourglass,
  X,
  AlertTriangle,
  CheckCircle2,
  Info,
  Copy,
  Check,
  Flag,
  Handshake,
  Eye,
  Volume2,
  VolumeX,
  Layers,
  ChevronLeft,
  ChevronRight,
  SkipBack,
  SkipForward,
  Undo2,
} from 'lucide-react';
import Board from './Board';
import ChatBox from './ChatBox';
import { WS_URL } from '../config';
import { playSound } from '../utils/sound';
import './GameArena.css';

export default function Game({ roomInfo, currentPlayer, onLeaveRoom }) {
  const [room, setRoom] = useState(roomInfo);
  const stompClientRef = useRef(null);
  const [timeLeft, setTimeLeft] = useState(roomInfo.turnTimeSeconds || 60);
  const [droppedPlayer, setDroppedPlayer] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [copied, setCopied] = useState(false);
  const [muted, setMuted] = useState(false);
  const [toast, setToast] = useState(null);
  const [replayStep, setReplayStep] = useState(null);

  const toastTimerRef = useRef(null);
  const prevPlayersRef = useRef(
    [roomInfo.playerX, roomInfo.playerO, roomInfo.playerY].filter(Boolean)
  );
  const prevMoveCountRef = useRef(roomInfo.moveCount || 0);
  const prevWinnerRef = useRef(roomInfo.winner || null);

  const showToast = (message, type = 'warning') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  };

  const mySymbol =
    currentPlayer === room.playerX
      ? 'X'
      : currentPlayer === room.playerO
      ? 'O'
      : room.maxPlayers === 3 && currentPlayer === room.playerY
      ? 'Y'
      : 'SPECTATOR';

  const isSpectator = mySymbol === 'SPECTATOR';
  const isMyTurn = !isSpectator && room.currentTurn === mySymbol;
  const activePlayers = [room.playerX, room.playerO, room.playerY].filter(Boolean);
  const activePlayersCount = activePlayers.length;
  const isGameStarted =
    (room.moveCount || 0) > 0 || room.board.some((row) => row.some((c) => c !== null));
  const turnLimit = room.turnTimeSeconds || 60;

  useEffect(() => {
    let cancelled = false;
    const socket = new SockJS(WS_URL);
    const client = Stomp.over(socket);
    client.debug = () => {};

    client.connect({}, () => {
      if (cancelled) {
        try {
          client.disconnect();
        } catch {
          // ignore
        }
        return;
      }

      stompClientRef.current = client;
      client.send(
        '/app/game.register',
        {},
        JSON.stringify({ roomId: roomInfo.roomId, playerName: currentPlayer })
      );

      client.subscribe(`/topic/room/${roomInfo.roomId}`, (message) => {
        if (cancelled) return;
        const updated = JSON.parse(message.body);
        setRoom(updated);
        if (!updated.winner) {
          setReplayStep(null);
        }
        if (updated.winner === 'CANCELLED') {
          setTimeLeft(0);
        } else if (updated.turnDeadlineEpochMs > 0) {
          const remaining = Math.max(
            0,
            Math.ceil((updated.turnDeadlineEpochMs - Date.now()) / 1000)
          );
          setTimeLeft(remaining);
        } else {
          setTimeLeft(updated.turnTimeSeconds || 60);
        }
      });

      client.subscribe(`/topic/room/${roomInfo.roomId}/system`, (message) => {
        if (!cancelled) showToast(message.body, 'info');
      });

      client.subscribe(`/topic/room/${roomInfo.roomId}/chat`, (message) => {
        if (cancelled) return;
        const chatMsg = JSON.parse(message.body);
        setChatMessages((prev) => [...prev, chatMsg]);
      });
    });

    return () => {
      cancelled = true;
      stompClientRef.current = null;
      if (client && client.connected) {
        try {
          client.disconnect();
        } catch {
          // ignore
        }
      }
    };
  }, [roomInfo.roomId, currentPlayer]);

  useEffect(() => {
    if ((room.moveCount || 0) > prevMoveCountRef.current && !room.winner) {
      playSound('move', muted);
    }
    prevMoveCountRef.current = room.moveCount || 0;

    if (room.winner && room.winner !== prevWinnerRef.current) {
      if (room.winner === mySymbol) {
        playSound('win', muted);
      } else if (room.winner === 'DRAW') {
        playSound('notify', muted);
      } else {
        playSound('lose', muted);
      }
    }
    prevWinnerRef.current = room.winner;
  }, [room.moveCount, room.winner, mySymbol, muted]);

  useEffect(() => {
    const currentPlayers = [room.playerX, room.playerO, room.playerY].filter(Boolean);
    const prevPlayers = prevPlayersRef.current;

    const leftPlayer = prevPlayers.find((p) => !currentPlayers.includes(p));
    if (leftPlayer) {
      setDroppedPlayer(leftPlayer);
      showToast(`Người chơi ${leftPlayer} đã rời phòng!`, 'error');
    }
    prevPlayersRef.current = currentPlayers;
  }, [room.playerX, room.playerO, room.playerY]);

  useEffect(() => {
    if (room.winner || room.isGameOver || !isGameStarted) return;
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          if (stompClientRef.current && stompClientRef.current.connected && isMyTurn) {
            stompClientRef.current.send('/app/game.timeout', {}, room.roomId);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [room.currentTurn, room.winner, room.isGameOver, isGameStarted, room.roomId, isMyTurn]);

  const sendAction = (destination, payload) => {
    if (stompClientRef.current && stompClientRef.current.connected) {
      stompClientRef.current.send(destination, {}, JSON.stringify(payload));
      return true;
    }
    showToast('Chưa kết nối được máy chủ WebSocket, vui lòng thử lại!', 'error');
    return false;
  };

  const handleSquareClick = (row, col) => {
    if (isSpectator) {
      showToast('Bạn đang ở chế độ khán giả!', 'info');
      return;
    }
    if (room.winner || room.isGameOver || room.board[row][col]) return;

    if (activePlayersCount < room.maxPlayers) {
      showToast(
        `Chưa đủ ${room.maxPlayers} người chơi để bắt đầu (${activePlayersCount}/${room.maxPlayers}).`,
        'warning'
      );
      return;
    }

    if (!isMyTurn) {
      showToast('Chưa tới lượt của bạn!', 'warning');
      return;
    }

    sendAction('/app/game.move', {
      roomId: room.roomId,
      playerName: currentPlayer,
      row,
      col,
    });
  };

  const handleLeave = () => {
    sendAction('/app/game.leave', { roomId: room.roomId, playerName: currentPlayer });
    if (onLeaveRoom) onLeaveRoom();
  };

  const handleCopyRoomId = () => {
    navigator.clipboard?.writeText(room.roomId);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSendChat = (content) => {
    sendAction('/app/game.chat', {
      roomId: room.roomId,
      sender: currentPlayer,
      content,
    });
  };

  const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const getWinnerName = (symbol) => {
    if (symbol === 'X') return room.playerX || 'X';
    if (symbol === 'O') return room.playerO || 'O';
    if (symbol === 'Y') return room.playerY || 'Y';
    return symbol;
  };

  const isCancelled = room.winner === 'CANCELLED';
  const isDraw = room.winner === 'DRAW';
  const timerPercent = Math.max(0, Math.min(100, Math.round((timeLeft / turnLimit) * 100)));

  const moveHistory = room.moveHistory || [];
  const isReplaying = Boolean(room.winner) && replayStep !== null && moveHistory.length > 0;

  let displayedBoard = room.board;
  let displayedLastMove = room.lastMove;
  if (isReplaying) {
    displayedBoard = Array.from({ length: room.boardSize }, () => Array(room.boardSize).fill(null));
    for (let i = 0; i < replayStep; i++) {
      const m = moveHistory[i];
      displayedBoard[m.row][m.col] = m.symbol;
    }
    displayedLastMove =
      replayStep > 0
        ? [moveHistory[replayStep - 1].row, moveHistory[replayStep - 1].col]
        : null;
  }

  const playerSlots = [
    { symbol: 'X', name: room.playerX },
    { symbol: 'O', name: room.playerO },
  ];
  if (room.maxPlayers === 3) {
    playerSlots.push({ symbol: 'Y', name: room.playerY });
  }

  return (
    <div className="arena-page">
      {toast && (
        <div className="toast-container">
          <div className={`toast-card ${toast.type}`}>
            <div className="toast-icon">
              {toast.type === 'error' && <AlertCircle size={18} />}
              {toast.type === 'warning' && <AlertTriangle size={18} />}
              {toast.type === 'success' && <CheckCircle2 size={18} />}
              {toast.type === 'info' && <Info size={18} />}
            </div>
            <span className="toast-message">{toast.message}</span>
            <button className="toast-close" onClick={() => setToast(null)}>
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      {room.seriesWinner === mySymbol && (
        <Confetti
          width={window.innerWidth}
          height={window.innerHeight}
          recycle={false}
          numberOfPieces={450}
          gravity={0.15}
        />
      )}

      <header className="arena-topbar modern-card">
        <button className="modern-btn ghost-btn" onClick={handleLeave}>
          <LogOut size={17} /> Thoát Phòng
        </button>

        <div className="arena-badges">
          <button
            className="modern-badge copy-badge"
            onClick={handleCopyRoomId}
            title="Sao chép mã phòng"
          >
            <span>
              Phòng: <strong>{room.roomId}</strong>
            </span>
            {copied ? <Check size={14} className="text-win" /> : <Copy size={14} />}
          </button>

          <span className="modern-badge">
            <Users size={15} /> {activePlayersCount}/{room.maxPlayers}
          </span>

          <span className="modern-badge">
            <Layers size={15} /> {room.boardSize}x{room.boardSize} •{' '}
            {room.blockTwoEnds ? 'Chặn 2 đầu' : 'Tự do'}
          </span>

          {room.aiRoom && (
            <span className="modern-badge">
              Đấu AI ({room.aiDifficulty?.toUpperCase()})
            </span>
          )}

          <span className="modern-badge spectator-badge" title="Số khán giả đang xem">
            <Eye size={15} /> {room.spectators?.length || 0}{' '}
            {isSpectator ? 'Đang xem (Bạn)' : 'Đang xem'}
          </span>
        </div>

        <button
          className="modern-btn icon-only-btn"
          onClick={() => setMuted((m) => !m)}
          title={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
        >
          {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
      </header>

      <div className="arena-layout">
        <div className="arena-board-col">
          {isCancelled ? (
            <div className="result-banner modern-card lose-banner">
              <div className="result-title">
                <AlertCircle size={26} />
                <span>TRẬN ĐẤU BỊ HỦY ({droppedPlayer || 'Đối thủ'} đã rời phòng)</span>
              </div>
              <button onClick={handleLeave} className="modern-btn primary-btn">
                <LogOut size={17} /> Quay Lại Sảnh
              </button>
            </div>
          ) : room.winner ? (
            <div
              className={`result-banner modern-card ${
                (room.seriesWinner || room.winner) === 'DRAW'
                  ? 'draw-banner'
                  : (room.seriesWinner || room.winner) === mySymbol
                  ? 'win-banner'
                  : 'lose-banner'
              }`}
            >
              <div className="result-title">
                {room.seriesWinner ? (
                  room.seriesWinner === 'DRAW' ? (
                    <>
                      <Handshake size={26} />
                      <span>CHUNG CUỘC HÒA ({room.scoreX || 0} - {room.scoreO || 0})!</span>
                    </>
                  ) : room.seriesWinner === mySymbol ? (
                    <>
                      <Trophy size={26} className="bounce-icon" />
                      <span>
                        VÔ ĐỊCH CHUNG CUỘC ({room.scoreX || 0} - {room.scoreO || 0})!
                      </span>
                    </>
                  ) : (
                    <>
                      <Skull size={26} />
                      <span>
                        {getWinnerName(room.seriesWinner).toUpperCase()} THẮNG CHUNG CUỘC!
                      </span>
                    </>
                  )
                ) : isDraw ? (
                  <>
                    <Handshake size={24} />
                    <span>HIỆP {room.roundNumber || 1}/3 HÒA!</span>
                  </>
                ) : room.winner === mySymbol ? (
                  <>
                    <Trophy size={24} className="bounce-icon" />
                    <span>BẠN THẮNG HIỆP {room.roundNumber || 1}/3!</span>
                  </>
                ) : (
                  <>
                    <Skull size={24} />
                    <span>
                      {getWinnerName(room.winner).toUpperCase()} THẮNG HIỆP{' '}
                      {room.roundNumber || 1}/3!
                    </span>
                  </>
                )}
              </div>

              {!isSpectator && (
                <div className="rematch-controls">
                  {!room.seriesWinner ? (
                    <button
                      onClick={() =>
                        sendAction('/app/game.nextRound', {
                          roomId: room.roomId,
                          playerName: currentPlayer,
                        })
                      }
                      className="modern-btn success-btn"
                    >
                      <RotateCcw size={17} /> Hiệp Tiếp Theo ({(room.roundNumber || 1) + 1}/3)
                    </button>
                  ) : room.rematchRequestedBy ? (
                    room.rematchRequestedBy === currentPlayer ? (
                      <span className="pending-note">Đang chờ đối thủ đồng ý chơi lại...</span>
                    ) : (
                      <div className="rematch-prompt">
                        <span>{room.rematchRequestedBy} muốn chơi ván mới:</span>
                        <button
                          className="modern-btn success-btn"
                          onClick={() =>
                            sendAction('/app/game.rematch.accept', {
                              roomId: room.roomId,
                              playerName: currentPlayer,
                            })
                          }
                        >
                          Đồng ý
                        </button>
                        <button
                          className="modern-btn ghost-btn"
                          onClick={() =>
                            sendAction('/app/game.rematch.decline', {
                              roomId: room.roomId,
                              playerName: currentPlayer,
                            })
                          }
                        >
                          Từ chối
                        </button>
                      </div>
                    )
                  ) : (
                    <button
                      onClick={() =>
                        sendAction('/app/game.rematch.request', {
                          roomId: room.roomId,
                          playerName: currentPlayer,
                        })
                      }
                      className="modern-btn success-btn"
                    >
                      <RotateCcw size={17} /> Yêu Cầu Chơi Lại
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <>
              {room.drawRequestedBy && !isSpectator && (
                <div className="result-banner modern-card draw-banner">
                  {room.drawRequestedBy === currentPlayer ? (
                    <span className="pending-note">
                      Bạn đã gửi lời đề nghị hòa. Đang chờ đối thủ...
                    </span>
                  ) : (
                    <div className="rematch-prompt">
                      <span>{room.drawRequestedBy} đề nghị hòa ván này:</span>
                      <button
                        className="modern-btn success-btn"
                        onClick={() =>
                          sendAction('/app/game.draw.accept', {
                            roomId: room.roomId,
                            playerName: currentPlayer,
                          })
                        }
                      >
                        Đồng ý Hòa
                      </button>
                      <button
                        className="modern-btn ghost-btn"
                        onClick={() =>
                          sendAction('/app/game.draw.decline', {
                            roomId: room.roomId,
                            playerName: currentPlayer,
                          })
                        }
                      >
                        Từ chối
                      </button>
                    </div>
                  )}
                </div>
              )}

              {room.undoRequestedBy && !isSpectator && (
                <div className="result-banner modern-card draw-banner">
                  {room.undoRequestedBy === currentPlayer ? (
                    <span className="pending-note">
                      Bạn đã xin đi lại nước vừa đánh. Đang chờ đối thủ...
                    </span>
                  ) : (
                    <div className="rematch-prompt">
                      <span>{room.undoRequestedBy} xin đi lại nước vừa đánh:</span>
                      <button
                        className="modern-btn success-btn"
                        onClick={() =>
                          sendAction('/app/game.undo.accept', {
                            roomId: room.roomId,
                            playerName: currentPlayer,
                          })
                        }
                      >
                        Đồng ý
                      </button>
                      <button
                        className="modern-btn ghost-btn"
                        onClick={() =>
                          sendAction('/app/game.undo.decline', {
                            roomId: room.roomId,
                            playerName: currentPlayer,
                          })
                        }
                      >
                        Từ chối
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {room.winner && moveHistory.length > 0 && (
            <div className="replay-bar modern-card">
              <span className="replay-label">
                Xem lại ({replayStep === null ? moveHistory.length : replayStep}/
                {moveHistory.length} nước)
              </span>
              <div className="replay-buttons">
                <button
                  className="modern-btn ghost-btn"
                  onClick={() => setReplayStep(0)}
                  title="Về đầu trận"
                >
                  <SkipBack size={15} />
                </button>
                <button
                  className="modern-btn ghost-btn"
                  onClick={() =>
                    setReplayStep((s) => Math.max(0, (s === null ? moveHistory.length : s) - 1))
                  }
                  title="Nước trước"
                >
                  <ChevronLeft size={15} />
                </button>
                <button
                  className="modern-btn ghost-btn"
                  onClick={() =>
                    setReplayStep((s) =>
                      Math.min(moveHistory.length, (s === null ? moveHistory.length : s) + 1)
                    )
                  }
                  title="Nước sau"
                >
                  <ChevronRight size={15} />
                </button>
                <button
                  className="modern-btn ghost-btn"
                  onClick={() => setReplayStep(null)}
                  title="Về cuối trận"
                >
                  <SkipForward size={15} />
                </button>
              </div>
            </div>
          )}

          <Board
            board={displayedBoard}
            onSquareClick={handleSquareClick}
            winningLine={isReplaying && replayStep < moveHistory.length ? null : room.winningLine}
            lastMove={displayedLastMove}
            hoverSymbol={!isSpectator && isMyTurn && !room.winner ? mySymbol : ''}
            disabled={
              isSpectator ||
              Boolean(room.winner) ||
              !isMyTurn ||
              activePlayersCount < room.maxPlayers
            }
          />
        </div>

        <aside className="arena-side-col">
          <div className="modern-card players-panel">
            <div className="series-scoreboard">
              <span className="series-round-pill">HIỆP {room.roundNumber || 1}/3</span>
              <div className="series-scores">
                <span className="score-x">X: {room.scoreX || 0}</span>
                <span className="score-sep">—</span>
                <span className="score-o">O: {room.scoreO || 0}</span>
                {room.maxPlayers === 3 && (
                  <>
                    <span className="score-sep">—</span>
                    <span className="score-y">Y: {room.scoreY || 0}</span>
                  </>
                )}
              </div>
            </div>

            {playerSlots.map((slot) => {
              const isTurn =
                !room.winner &&
                room.currentTurn === slot.symbol &&
                activePlayersCount >= room.maxPlayers;
              const isMe = slot.name === currentPlayer;
              return (
                <div key={slot.symbol} className={`player-card ${isTurn ? 'active-turn' : ''}`}>
                  <div className={`player-avatar symbol-${slot.symbol.toLowerCase()}`}>
                    {slot.symbol}
                  </div>
                  <div className="player-meta">
                    <div className="player-name">
                      {slot.name || 'Đang chờ người chơi...'} {isMe ? '(Bạn)' : ''}
                    </div>
                    <div className="player-status">
                      {!slot.name
                        ? 'Chưa vào phòng'
                        : isTurn
                        ? 'Đang tới lượt'
                        : 'Đang chờ'}
                    </div>
                  </div>
                </div>
              );
            })}

            <div className="timer-panel">
              <div className="timer-header">
                <span>
                  <Hourglass size={15} />{' '}
                  {isGameStarted && !room.winner ? `Lượt ${room.currentTurn}` : 'Chờ nước đầu tiên'}
                </span>
                <strong className={timeLeft <= 15 && isGameStarted ? 'text-lose' : 'text-win'}>
                  {formatTime(timeLeft)}
                </strong>
              </div>
              <progress
                className={`timer-progress ${timeLeft <= 15 ? 'danger' : ''}`}
                value={isGameStarted && !room.winner ? timerPercent : 100}
                max="100"
              />
            </div>

            <div className="match-metrics">
              <div className="metric-box">
                <span className="metric-label">Số nước đi</span>
                <span className="metric-value">{room.moveCount || 0}</span>
              </div>
              <div className="metric-box">
                <span className="metric-label">
                  <Eye size={13} /> Khán giả
                </span>
                <span className="metric-value">{room.spectators?.length || 0}</span>
              </div>
            </div>

            {!isSpectator && !room.winner && isGameStarted && (
              <div className="side-actions-3">
                <button
                  className="modern-btn secondary-btn"
                  disabled={Boolean(room.undoRequestedBy) || moveHistory.length === 0}
                  onClick={() =>
                    sendAction('/app/game.undo.request', {
                      roomId: room.roomId,
                      playerName: currentPlayer,
                    })
                  }
                  title="Xin đi lại nước vừa đánh"
                >
                  <Undo2 size={15} /> Đi lại
                </button>
                <button
                  className="modern-btn secondary-btn"
                  disabled={Boolean(room.drawRequestedBy)}
                  onClick={() =>
                    sendAction('/app/game.draw.request', {
                      roomId: room.roomId,
                      playerName: currentPlayer,
                    })
                  }
                >
                  <Handshake size={15} /> Cầu hòa
                </button>
                <button
                  className="modern-btn danger-btn"
                  onClick={() =>
                    sendAction('/app/game.surrender', {
                      roomId: room.roomId,
                      playerName: currentPlayer,
                    })
                  }
                >
                  <Flag size={15} /> Xin thua
                </button>
              </div>
            )}
          </div>

          <ChatBox
            messages={chatMessages}
            onSendMessage={handleSendChat}
            currentPlayer={currentPlayer}
          />
        </aside>
      </div>
    </div>
  );
}
