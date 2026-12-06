import { useState, useEffect, useRef, useCallback } from 'react';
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
} from 'lucide-react';
import Board from './Board';
import { checkWinLocal, isBoardFullLocal, getAIMove } from '../ai/caroAI';
import { statsApi, aiApi } from '../services/api';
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

  const createEmptyBoard = () =>
    Array.from({ length: boardSize }, () => Array(boardSize).fill(null));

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
  const savedRef = useRef(false);

  const aiThinking = !winner && currentTurn === aiSymbol;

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

  const applyMove = useCallback(
    (row, col, symbol) => {
      setHintCell(null);
      setBoard((prev) => {
        const next = prev.map((r) => [...r]);
        if (next[row][col] !== null) return prev;
        next[row][col] = symbol;

        const winLine = checkWinLocal(next, row, col, symbol, blockTwoEnds);
        if (winLine) {
          setWinner(symbol);
          setWinningLine(winLine);
          playSound(symbol === playerSymbol ? 'win' : 'lose', muted);
          saveMatch(symbol, moveHistory.length + 1);
        } else if (isBoardFullLocal(next)) {
          setWinner('DRAW');
          playSound('notify', muted);
          saveMatch('DRAW', moveHistory.length + 1);
        } else {
          playSound('move', muted);
          setCurrentTurn(symbol === 'X' ? 'O' : 'X');
        }
        return next;
      });

      setLastMove([row, col]);
      setMoveHistory((prev) => [...prev, { row, col, symbol }]);
    },
    [blockTwoEnds, moveHistory.length, muted, playerSymbol, saveMatch]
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
            });
            applyMove(res.row, res.col, aiSymbol);
            return;
          }
        } catch {
          // Fallback về AI local nếu backend chưa bật
        }
      }

      if (cancelled) return;
      const move = getAIMove(cloned, aiSymbol, playerSymbol, difficulty === 'ultimate' ? 'hard' : difficulty, blockTwoEnds);
      if (move) {
        applyMove(move[0], move[1], aiSymbol);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [aiSymbol, applyMove, blockTwoEnds, board, currentTurn, difficulty, playerSymbol, winner]);

  const handleSquareClick = (row, col) => {
    if (winner || aiThinking || currentTurn !== playerSymbol || board[row][col] !== null) {
      return;
    }
    applyMove(row, col, playerSymbol);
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
    const last = trimmed.length > 0 ? [trimmed[trimmed.length - 1].row, trimmed[trimmed.length - 1].col] : null;
    setBoard(rebuilt);
    setMoveHistory(trimmed);
    setLastMove(last);
    setHintCell(null);
    setCurrentTurn(playerSymbol);
  };

  const handleReset = () => {
    savedRef.current = false;
    setBoard(createEmptyBoard());
    setCurrentTurn('X');
    setWinner(null);
    setWinningLine(null);
    setLastMove(null);
    setHintCell(null);
    setMoveHistory([]);
    setElapsedSeconds(0);
    setReplayStep(null);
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
      {winner === playerSymbol && (
        <Confetti width={window.innerWidth} height={window.innerHeight} recycle={false} numberOfPieces={400} />
      )}

      <header className="arena-topbar modern-card">
        <button className="modern-btn ghost-btn" onClick={onLeave}>
          <LogOut size={17} /> Thoát về sảnh
        </button>

        <div className="arena-badges">
          <span className="modern-badge">
            <Bot size={16} /> Chế độ AI: {DIFFICULTY_LABELS[difficulty]}
          </span>
          <span className="modern-badge">
            <Layers size={16} /> {boardSize}x{boardSize} • {blockTwoEnds ? 'Chặn 2 đầu' : 'Tự do'}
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
                winner === playerSymbol ? 'win-banner' : winner === 'DRAW' ? 'draw-banner' : 'lose-banner'
              }`}
            >
              <div className="result-title">
                {winner === playerSymbol ? (
                  <>
                    <Trophy size={26} className="bounce-icon" />
                    <span>CHIẾN THẮNG! BẠN ĐÃ ĐÁNH BẠI AI!</span>
                  </>
                ) : winner === 'DRAW' ? (
                  <>
                    <Handshake size={26} />
                    <span>HÒA NHAU! TRẬN ĐẤU CÂN TÀI CÂN SỨC!</span>
                  </>
                ) : (
                  <>
                    <Skull size={26} />
                    <span>AI ĐÃ CHIẾN THẮNG! THỬ LẠI NHÉ!</span>
                  </>
                )}
              </div>
              <button className="modern-btn success-btn" onClick={handleReset}>
                <RotateCcw size={17} /> Chơi Lại Ngay
              </button>
            </div>
          )}

          {winner && moveHistory.length > 0 && (
            <div className="replay-bar modern-card">
              <span className="replay-label">
                Xem lại ({replayStep === null ? moveHistory.length : replayStep}/{moveHistory.length} nước)
              </span>
              <div className="replay-buttons">
                <button className="modern-btn ghost-btn" onClick={() => setReplayStep(0)} title="Về đầu trận">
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
                <button className="modern-btn ghost-btn" onClick={() => setReplayStep(null)} title="Về cuối trận">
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
                    ? `Độ sâu ${aiTelemetry.depth} • ${aiTelemetry.nodes} thế cờ`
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
        </aside>
      </div>
    </div>
  );
}
