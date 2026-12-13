import { useState, useEffect, useRef, useCallback } from 'react';
import { Stomp } from '@stomp/stompjs';
import SockJS from 'sockjs-client';
import Confetti from 'react-confetti';
import {
  Bot,
  Cpu,
  LogOut,
  RotateCcw,
  Undo2,
  Trophy,
  Skull,
  Handshake,
  Volume2,
  VolumeX,
  Clock,
  Layers,
  ChevronLeft,
  ChevronRight,
  SkipBack,
  SkipForward,
  Lightbulb,
  Eye,
  Copy,
  Check,
  Info,
} from 'lucide-react';
import Board from './Board';
import ChatBox from './ChatBox';
import {
  checkWinLocal,
  isBoardFullLocal,
  isFiveBlockedBothEnds,
  getAIMove,
} from '../ai/caroAI';
import { statsApi, aiApi, roomApi } from '../services/api';
import { WS_URL } from '../config';
import { playSound } from '../utils/sound';
import './GameArena.css';

const DIFFICULTY_LABELS = {
  easy: 'Dễ',
  medium: 'Trung bình',
  hard: 'Khó (Minimax)',
  ultimate: 'Siêu Cấp Pro (Ultimate)',
};

export default function AIGame({ config, playerName, onLeave }) {
  const { boardSize, difficulty, playerSymbol, blockTwoEnds } = config;
  const aiSymbol = playerSymbol === 'X' ? 'O' : 'X';

  const createEmptyBoard = useCallback(
    () => Array.from({ length: boardSize }, () => Array(boardSize).fill(null)),
    [boardSize]
  );

  const [board, setBoard] = useState(createEmptyBoard);
  const [currentTurn, setCurrentTurn] = useState('X');
  const [winner, setWinner] = useState(null);
  const [winningLine, setWinningLine] = useState(null);
  const [lastMove, setLastMove] = useState(null);
  const [hintCell, setHintCell] = useState(null);
  const [moveHistory, setMoveHistory] = useState([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [muted, setMuted] = useState(false);
  const [replayStep, setReplayStep] = useState(null);
  const [aiTelemetry, setAiTelemetry] = useState(null);
  const [roundNumber, setRoundNumber] = useState(1);
  const [playerScore, setPlayerScore] = useState(0);
  const [aiScore, setAiScore] = useState(0);
  const [seriesWinner, setSeriesWinner] = useState(null);
  const [liveRoomId, setLiveRoomId] = useState(null);
  const [spectatorsCount, setSpectatorsCount] = useState(0);
  const [chatMessages, setChatMessages] = useState([]);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState(null);

  const savedRef = useRef(false);
  const stompClientRef = useRef(null);
  const liveRoomIdRef = useRef(null);
  const noticeTimerRef = useRef(null);

  const showNotice = useCallback((msg) => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    setNotice(msg);
    noticeTimerRef.current = setTimeout(() => setNotice(null), 4000);
  }, []);

  const aiThinking = !winner && currentTurn === aiSymbol;

  // Đăng ký phòng AI live để khán giả có thể vào xem & chat
  useEffect(() => {
    let cancelled = false;
    let client = null;

    roomApi
      .createAiRoom({
        playerName,
        boardSize,
        blockTwoEnds,
        difficulty,
        playerSymbol,
      })
      .then((room) => {
        if (cancelled) return;
        setLiveRoomId(room.roomId);
        liveRoomIdRef.current = room.roomId;

        const socket = new SockJS(WS_URL);
        client = Stomp.over(socket);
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
            JSON.stringify({ roomId: room.roomId, playerName })
          );

          client.subscribe(`/topic/room/${room.roomId}`, (msg) => {
            if (cancelled) return;
            const updated = JSON.parse(msg.body);
            setSpectatorsCount(updated.spectators?.length || 0);
          });

          client.subscribe(`/topic/room/${room.roomId}/chat`, (msg) => {
            if (cancelled) return;
            const chatMsg = JSON.parse(msg.body);
            setChatMessages((prev) => [...prev, chatMsg]);
          });
        });
      })
      .catch(() => {
        // Offline standalone vẫn chơi AI bình thường
      });

    return () => {
      cancelled = true;
      if (stompClientRef.current && stompClientRef.current.connected && liveRoomIdRef.current) {
        try {
          stompClientRef.current.send(
            '/app/game.leave',
            {},
            JSON.stringify({ roomId: liveRoomIdRef.current, playerName })
          );
          stompClientRef.current.disconnect();
        } catch {
          // ignore
        }
      }
      stompClientRef.current = null;
    };
  }, [boardSize, blockTwoEnds, difficulty, playerName, playerSymbol]);

  const syncToSpectators = useCallback(
    (nextBoard, nextTurn, nextWinner, nextWinLine, nextLastMove, nextMoveCount) => {
      if (stompClientRef.current && stompClientRef.current.connected && liveRoomIdRef.current) {
        stompClientRef.current.send(
          '/app/ai.sync',
          {},
          JSON.stringify({
            roomId: liveRoomIdRef.current,
            board: nextBoard,
            currentTurn: nextTurn,
            winner: nextWinner,
            winningLine: nextWinLine,
            lastMove: nextLastMove,
            moveCount: nextMoveCount,
          })
        );
      }
    },
    []
  );

  const saveMatch = useCallback(
    (winSymbol, totalMoves) => {
      if (savedRef.current) return;
      savedRef.current = true;
      const winnerName =
        winSymbol === 'DRAW'
          ? 'DRAW'
          : winSymbol === playerSymbol
          ? playerName
          : `Bot (${DIFFICULTY_LABELS[difficulty]})`;

      statsApi
        .recordAiMatch({
          playerName,
          aiLevel: difficulty,
          winner: winnerName,
          moveCount: totalMoves,
          durationSeconds: elapsedSeconds,
        })
        .catch(() => {});
    },
    [difficulty, elapsedSeconds, playerName, playerSymbol]
  );

  // Xử lý nước đi đồng bộ & thuần khiết (không gọi setState lồng trong updater)
  const applyMove = useCallback(
    (row, col, symbol, baseBoard = board, baseCount = moveHistory.length) => {
      if (baseBoard[row][col] !== null) return;

      const nextBoard = baseBoard.map((r) => [...r]);
      nextBoard[row][col] = symbol;
      const nextCount = baseCount + 1;
      const nextLast = [row, col];
      const nextHistory = [...moveHistory, { row, col, symbol }];

      setHintCell(null);
      setBoard(nextBoard);
      setLastMove(nextLast);
      setMoveHistory(nextHistory);

      const winLine = checkWinLocal(nextBoard, row, col, symbol, blockTwoEnds);
      if (winLine) {
        const nextPScore = symbol === playerSymbol ? playerScore + 1 : playerScore;
        const nextAScore = symbol === aiSymbol ? aiScore + 1 : aiScore;
        if (symbol === playerSymbol) setPlayerScore(nextPScore);
        else setAiScore(nextAScore);

        let nextSeriesWin = null;
        if (nextPScore >= 2) nextSeriesWin = playerSymbol;
        else if (nextAScore >= 2) nextSeriesWin = aiSymbol;
        else if (roundNumber >= 3) {
          nextSeriesWin =
            nextPScore > nextAScore ? playerSymbol : nextAScore > nextPScore ? aiSymbol : 'DRAW';
        }
        if (nextSeriesWin) setSeriesWinner(nextSeriesWin);

        setWinner(symbol);
        setWinningLine(winLine);
        playSound(symbol === playerSymbol ? 'win' : 'lose', muted);
        saveMatch(symbol, nextCount);
        syncToSpectators(nextBoard, symbol, symbol, winLine, nextLast, nextCount);

        // Nếu người chơi thắng AI, gửi lịch sử ván đấu để AI rút kinh nghiệm
        if (symbol === playerSymbol) {
          aiApi
            .learnFromLoss({
              boardSize,
              moveHistory: nextHistory,
              aiSymbol,
              humanSymbol: playerSymbol,
            })
            .then((res) => {
              if (res?.learned > 0) {
                showNotice(
                  `AI Siêu Cấp Pro đã rút kinh nghiệm ${res.learned} nước ngoặt từ ván thua này (Tổng: ${res.totalLessons} mẫu)!`
                );
              }
            })
            .catch(() => {});
        }
        return;
      }

      if (blockTwoEnds && isFiveBlockedBothEnds(nextBoard, row, col, symbol)) {
        showNotice('5 quân liên tiếp đã bị chặn 2 đầu — chưa tính thắng (Luật Caro VN)!');
      }

      if (isBoardFullLocal(nextBoard)) {
        if (roundNumber >= 3) {
          const nextSeriesWin =
            playerScore > aiScore ? playerSymbol : aiScore > playerScore ? aiSymbol : 'DRAW';
          setSeriesWinner(nextSeriesWin);
        }
        setWinner('DRAW');
        playSound('notify', muted);
        saveMatch('DRAW', nextCount);
        syncToSpectators(nextBoard, symbol, 'DRAW', null, nextLast, nextCount);
        return;
      }

      const nextTurn = symbol === 'X' ? 'O' : 'X';
      playSound('move', muted);
      setCurrentTurn(nextTurn);
      syncToSpectators(nextBoard, nextTurn, null, null, nextLast, nextCount);
    },
    [aiScore, aiSymbol, blockTwoEnds, board, boardSize, moveHistory, muted, playerScore, playerSymbol, roundNumber, saveMatch, showNotice, syncToSpectators]
  );

  useEffect(() => {
    if (winner) return;
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [winner]);

  useEffect(() => {
    if (winner || currentTurn !== aiSymbol) return;

    let cancelled = false;
    const timeout = setTimeout(async () => {
      const cloned = board.map((r) => [...r]);

      if (difficulty === 'ultimate') {
        try {
          const res = await aiApi.getUltimateMove({
            board: cloned,
            aiSymbol,
            humanSymbol: playerSymbol,
            blockTwoEnds,
          });
          if (!cancelled && typeof res.row === 'number' && typeof res.col === 'number') {
            setAiTelemetry({
              depth: res.searchDepth,
              nodes: res.nodesEvaluated,
              lessons: res.learnedLessons || 0,
            });
            applyMove(res.row, res.col, aiSymbol, cloned, moveHistory.length);
            return;
          }
        } catch {
          // Fallback về AI local nếu backend chưa bật
        }
      }

      if (cancelled) return;
      const move = getAIMove(
        cloned,
        aiSymbol,
        playerSymbol,
        difficulty === 'ultimate' ? 'hard' : difficulty,
        blockTwoEnds
      );
      if (move) {
        applyMove(move[0], move[1], aiSymbol, cloned, moveHistory.length);
      }
    }, difficulty === 'ultimate' ? 40 : 180);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [aiSymbol, applyMove, blockTwoEnds, board, currentTurn, difficulty, moveHistory.length, playerSymbol, winner]);

  const handleSquareClick = (row, col) => {
    if (winner || aiThinking || currentTurn !== playerSymbol || board[row][col] !== null) {
      return;
    }
    applyMove(row, col, playerSymbol, board, moveHistory.length);
  };

  const handleHint = () => {
    if (winner || aiThinking || currentTurn !== playerSymbol) return;
    const cloned = board.map((r) => [...r]);
    const suggested = getAIMove(cloned, playerSymbol, aiSymbol, 'hard', blockTwoEnds);
    if (suggested) {
      setHintCell(suggested);
      playSound('notify', muted);
    }
  };

  const handleUndo = () => {
    if (winner || aiThinking || moveHistory.length < 2) return;
    const trimmed = moveHistory.slice(0, moveHistory.length - 2);
    const rebuilt = createEmptyBoard();
    trimmed.forEach((m) => {
      rebuilt[m.row][m.col] = m.symbol;
    });
    const last =
      trimmed.length > 0
        ? [trimmed[trimmed.length - 1].row, trimmed[trimmed.length - 1].col]
        : null;
    setBoard(rebuilt);
    setMoveHistory(trimmed);
    setLastMove(last);
    setHintCell(null);
    setCurrentTurn(playerSymbol);
    syncToSpectators(rebuilt, playerSymbol, null, null, last, trimmed.length);
  };

  const handleNextRound = () => {
    savedRef.current = false;
    const fresh = createEmptyBoard();
    setRoundNumber((r) => r + 1);
    setBoard(fresh);
    setCurrentTurn('X');
    setWinner(null);
    setWinningLine(null);
    setLastMove(null);
    setHintCell(null);
    setMoveHistory([]);
    setElapsedSeconds(0);
    setReplayStep(null);
    syncToSpectators(fresh, 'X', null, null, null, 0);
  };

  const handleReset = () => {
    savedRef.current = false;
    const fresh = createEmptyBoard();
    setRoundNumber(1);
    setPlayerScore(0);
    setAiScore(0);
    setSeriesWinner(null);
    setBoard(fresh);
    setCurrentTurn('X');
    setWinner(null);
    setWinningLine(null);
    setLastMove(null);
    setHintCell(null);
    setMoveHistory([]);
    setElapsedSeconds(0);
    setReplayStep(null);
    setAiTelemetry(null);
    syncToSpectators(fresh, 'X', null, null, null, 0);
  };

  const handleSendChat = (content) => {
    if (stompClientRef.current && stompClientRef.current.connected && liveRoomIdRef.current) {
      stompClientRef.current.send(
        '/app/game.chat',
        {},
        JSON.stringify({
          roomId: liveRoomIdRef.current,
          sender: playerName,
          content,
        })
      );
    }
  };

  const handleCopyRoomId = () => {
    if (!liveRoomId) return;
    navigator.clipboard?.writeText(liveRoomId);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const isReplaying = Boolean(winner) && replayStep !== null && moveHistory.length > 0;
  let displayedBoard = board;
  let displayedLastMove = lastMove;
  if (isReplaying) {
    displayedBoard = createEmptyBoard();
    for (let i = 0; i < replayStep; i++) {
      const m = moveHistory[i];
      displayedBoard[m.row][m.col] = m.symbol;
    }
    displayedLastMove =
      replayStep > 0
        ? [moveHistory[replayStep - 1].row, moveHistory[replayStep - 1].col]
        : null;
  }

  const formatTime = (sec) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <div className="arena-page">
      {notice && (
        <div className="toast-container">
          <div className="toast-card info">
            <div className="toast-icon">
              <Info size={18} />
            </div>
            <span className="toast-message">{notice}</span>
          </div>
        </div>
      )}

      {seriesWinner === playerSymbol && (
        <Confetti
          width={window.innerWidth}
          height={window.innerHeight}
          recycle={false}
          numberOfPieces={400}
        />
      )}

      <header className="arena-topbar modern-card">
        <button className="modern-btn ghost-btn" onClick={onLeave}>
          <LogOut size={17} /> Thoát về sảnh
        </button>

        <div className="arena-badges">
          {liveRoomId && (
            <button
              className="modern-badge copy-badge"
              onClick={handleCopyRoomId}
              title="Sao chép mã phòng cho khán giả vào xem"
            >
              <span>
                Phòng AI: <strong>{liveRoomId}</strong>
              </span>
              {copied ? <Check size={14} className="text-win" /> : <Copy size={14} />}
            </button>
          )}
          <span className="modern-badge">
            <Bot size={16} /> {DIFFICULTY_LABELS[difficulty]}
          </span>
          <span className="modern-badge">
            <Layers size={16} /> {boardSize}x{boardSize} • {blockTwoEnds ? 'Chặn 2 đầu' : 'Tự do'}
          </span>
          <span className="modern-badge spectator-badge" title="Số khán giả đang xem">
            <Eye size={15} /> {spectatorsCount} Đang xem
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
          {winner && (
            <div
              className={`result-banner modern-card ${
                winner === playerSymbol
                  ? 'win-banner'
                  : winner === 'DRAW'
                  ? 'draw-banner'
                  : 'lose-banner'
              }`}
            >
              <div className="result-title">
                {seriesWinner ? (
                  seriesWinner === playerSymbol ? (
                    <>
                      <Trophy size={26} className="bounce-icon" />
                      <span>VÔ ĐỊCH CHUNG CUỘC ({playerScore} - {aiScore})!</span>
                    </>
                  ) : seriesWinner === 'DRAW' ? (
                    <>
                      <Handshake size={26} />
                      <span>CHUNG CUỘC HÒA ({playerScore} - {aiScore})!</span>
                    </>
                  ) : (
                    <>
                      <Skull size={26} />
                      <span>AI THẮNG CHUNG CUỘC ({aiScore} - {playerScore})!</span>
                    </>
                  )
                ) : winner === playerSymbol ? (
                  <>
                    <Trophy size={24} className="bounce-icon" />
                    <span>BẠN THẮNG HIỆP {roundNumber}/3!</span>
                  </>
                ) : winner === 'DRAW' ? (
                  <>
                    <Handshake size={24} />
                    <span>HIỆP {roundNumber}/3 HÒA!</span>
                  </>
                ) : (
                  <>
                    <Skull size={24} />
                    <span>AI THẮNG HIỆP {roundNumber}/3!</span>
                  </>
                )}
              </div>
              {!seriesWinner ? (
                <button className="modern-btn success-btn" onClick={handleNextRound}>
                  <RotateCcw size={17} /> Hiệp Tiếp Theo ({roundNumber + 1}/3)
                </button>
              ) : (
                <button className="modern-btn success-btn" onClick={handleReset}>
                  <RotateCcw size={17} /> Đấu Loạt Mới
                </button>
              )}
            </div>
          )}

          {winner && moveHistory.length > 0 && (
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
            winningLine={isReplaying && replayStep < moveHistory.length ? null : winningLine}
            lastMove={displayedLastMove}
            hintCell={hintCell}
            hoverSymbol={currentTurn === playerSymbol && !winner ? playerSymbol : ''}
            disabled={Boolean(winner) || aiThinking || currentTurn !== playerSymbol}
          />
        </div>

        <aside className="arena-side-col">
          <div className="modern-card players-panel">
            <div className="series-scoreboard">
              <span className="series-round-pill">HIỆP {roundNumber}/3</span>
              <div className="series-scores">
                <span className="score-x">Bạn: {playerScore}</span>
                <span className="score-sep">—</span>
                <span className="score-o">Bot: {aiScore}</span>
              </div>
            </div>

            <div className={`player-card ${currentTurn === playerSymbol && !winner ? 'active-turn' : ''}`}>
              <div className={`player-avatar symbol-${playerSymbol.toLowerCase()}`}>{playerSymbol}</div>
              <div className="player-meta">
                <div className="player-name">{playerName} (Bạn)</div>
                <div className="player-status">
                  {currentTurn === playerSymbol && !winner ? 'Đang tới lượt bạn' : 'Đang chờ'}
                </div>
              </div>
            </div>

            <div className={`player-card ${currentTurn === aiSymbol && !winner ? 'active-turn' : ''}`}>
              <div className={`player-avatar symbol-${aiSymbol.toLowerCase()}`}>
                <Cpu size={18} />
              </div>
              <div className="player-meta">
                <div className="player-name">Caro Bot ({aiSymbol})</div>
                <div className="player-status">
                  {aiThinking
                    ? difficulty === 'ultimate'
                      ? 'Đang phán đoán & tính VCF...'
                      : 'Đang tính nước đi...'
                    : aiTelemetry && difficulty === 'ultimate'
                    ? `Sâu ${aiTelemetry.depth} • ${aiTelemetry.nodes} thế • ${aiTelemetry.lessons} kinh nghiệm`
                    : currentTurn === aiSymbol && !winner
                    ? 'Tới lượt Bot'
                    : 'Sẵn sàng'}
                </div>
              </div>
            </div>

            <div className="match-metrics">
              <div className="metric-box">
                <span className="metric-label">Số nước</span>
                <span className="metric-value">{moveHistory.length}</span>
              </div>
              <div className="metric-box">
                <span className="metric-label">
                  <Clock size={13} /> Thời gian
                </span>
                <span className="metric-value">{formatTime(elapsedSeconds)}</span>
              </div>
            </div>

            <div className="side-actions-3">
              <button
                className="modern-btn secondary-btn"
                onClick={handleHint}
                disabled={Boolean(winner) || aiThinking || currentTurn !== playerSymbol}
                title="Gợi ý nước đi tốt nhất"
              >
                <Lightbulb size={16} /> Gợi ý
              </button>
              <button
                className="modern-btn secondary-btn"
                onClick={handleUndo}
                disabled={Boolean(winner) || aiThinking || moveHistory.length < 2}
              >
                <Undo2 size={16} /> Đi lại
              </button>
              <button className="modern-btn primary-btn" onClick={handleReset}>
                <RotateCcw size={16} /> Ván mới
              </button>
            </div>
          </div>

          <ChatBox
            messages={chatMessages}
            onSendMessage={handleSendChat}
            currentPlayer={playerName}
          />
        </aside>
      </div>
    </div>
  );
}
