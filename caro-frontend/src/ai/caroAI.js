const DIRECTIONS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

export function checkWinLocal(board, row, col, symbol, blockTwoEnds = false) {
  const size = board.length;
  for (const [dr, dc] of DIRECTIONS) {
    const line = [[row, col]];

    let f = 1;
    while (true) {
      const r = row + dr * f;
      const c = col + dc * f;
      if (r < 0 || r >= size || c < 0 || c >= size || board[r][c] !== symbol) break;
      line.push([r, c]);
      f++;
    }

    let b = 1;
    while (true) {
      const r = row - dr * b;
      const c = col - dc * b;
      if (r < 0 || r >= size || c < 0 || c >= size || board[r][c] !== symbol) break;
      line.push([r, c]);
      b++;
    }

    if (line.length >= 5) {
      if (blockTwoEnds && line.length === 5) {
        const er1 = row + dr * f;
        const ec1 = col + dc * f;
        const er2 = row - dr * b;
        const ec2 = col - dc * b;
        const blocked1 = er1 >= 0 && er1 < size && ec1 >= 0 && ec1 < size && board[er1][ec1] && board[er1][ec1] !== symbol;
        const blocked2 = er2 >= 0 && er2 < size && ec2 >= 0 && ec2 < size && board[er2][ec2] && board[er2][ec2] !== symbol;
        if (blocked1 && blocked2) continue;
      }
      return line;
    }
  }
  return null;
}

export function isBoardFullLocal(board) {
  return board.every((row) => row.every((cell) => cell !== null));
}

export function isFiveBlockedBothEnds(board, row, col, symbol) {
  return (
    checkWinLocal(board, row, col, symbol, false) !== null &&
    checkWinLocal(board, row, col, symbol, true) === null
  );
}

function getCandidateMoves(board, radius = 2) {
  const size = board.length;
  const visited = new Set();
  const candidates = [];
  let hasStone = false;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (board[r][c] !== null) {
        hasStone = true;
        for (let dr = -radius; dr <= radius; dr++) {
          for (let dc = -radius; dc <= radius; dc++) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr][nc] === null) {
              const key = (nr << 6) | nc;
              if (!visited.has(key)) {
                visited.add(key);
                candidates.push([nr, nc]);
              }
            }
          }
        }
      }
    }
  }

  if (!hasStone) {
    const mid = Math.floor(size / 2);
    return [[mid, mid]];
  }

  return candidates;
}

/**
 * Phân tích mẫu hình tại (row, col) cho quân symbol:
 * Nhận diện Live-4, Dead-4, Live-3, Fork (Double-3 / Four-Three)
 */
function analyzePoint(board, row, col, symbol, blockTwoEnds) {
  const size = board.length;
  let score = 0;
  let liveThrees = 0;
  let deadFours = 0;
  let liveFours = 0;

  for (const [dr, dc] of DIRECTIONS) {
    let count = 1;
    let openEnds = 0;

    let f = 1;
    while (true) {
      const r = row + dr * f;
      const c = col + dc * f;
      if (r < 0 || r >= size || c < 0 || c >= size) break;
      if (board[r][c] === symbol) {
        count++;
        f++;
      } else {
        if (board[r][c] === null) openEnds++;
        break;
      }
    }

    let b = 1;
    while (true) {
      const r = row - dr * b;
      const c = col - dc * b;
      if (r < 0 || r >= size || c < 0 || c >= size) break;
      if (board[r][c] === symbol) {
        count++;
        b++;
      } else {
        if (board[r][c] === null) openEnds++;
        break;
      }
    }

    if (count >= 5) {
      if (blockTwoEnds && count === 5 && openEnds === 0) {
        score += 15;
      } else {
        score += 500000;
      }
    } else if (count === 4) {
      if (openEnds === 2) {
        liveFours++;
        score += 90000;
      } else if (openEnds === 1) {
        deadFours++;
        score += 8500;
      }
    } else if (count === 3) {
      if (openEnds === 2) {
        liveThrees++;
        score += 6500;
      } else if (openEnds === 1) {
        score += 450;
      }
    } else if (count === 2) {
      score += openEnds === 2 ? 260 : openEnds === 1 ? 45 : 0;
    } else {
      score += openEnds === 2 ? 18 : 3;
    }
  }

  // Phát hiện thế cờ đôi (Fork): 4-3 hoặc đôi 3 mở
  if (liveFours > 0 || (deadFours >= 1 && liveThrees >= 1) || deadFours >= 2) {
    score += 75000;
  } else if (liveThrees >= 2) {
    score += 40000;
  }

  return score;
}

function evaluateBoard(board, aiSymbol, humanSymbol, blockTwoEnds) {
  let score = 0;
  const candidates = getCandidateMoves(board, 1);
  for (const [r, c] of candidates) {
    score += analyzePoint(board, r, c, aiSymbol, blockTwoEnds) * 0.42;
    score -= analyzePoint(board, r, c, humanSymbol, blockTwoEnds) * 0.48;
  }
  return score;
}

function scoreMove(board, r, c, aiSymbol, humanSymbol, blockTwoEnds) {
  const attack = analyzePoint(board, r, c, aiSymbol, blockTwoEnds);
  const defense = analyzePoint(board, r, c, humanSymbol, blockTwoEnds);
  return attack * 1.12 + defense;
}

function boardKey(board, isMax) {
  let key = isMax ? '1:' : '0:';
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      if (board[r][c] !== null) {
        key += `${r},${c}${board[r][c]};`;
      }
    }
  }
  return key;
}

function minimax(
  board,
  depth,
  alpha,
  beta,
  isMaximizing,
  aiSymbol,
  humanSymbol,
  blockTwoEnds,
  lastR,
  lastC,
  lastSym,
  transposition,
  deadlineMs
) {
  if (lastR !== -1 && checkWinLocal(board, lastR, lastC, lastSym, blockTwoEnds)) {
    return lastSym === aiSymbol ? 2000000 + depth * 500 : -2000000 - depth * 500;
  }
  if (depth === 0 || Date.now() > deadlineMs) {
    return evaluateBoard(board, aiSymbol, humanSymbol, blockTwoEnds);
  }

  const key = boardKey(board, isMaximizing) + depth;
  if (transposition.has(key)) {
    return transposition.get(key);
  }

  const candidates = getCandidateMoves(board, 2);
  if (candidates.length === 0) return 0;

  const ranked = candidates
    .map(([r, c]) => ({
      r,
      c,
      s: scoreMove(board, r, c, aiSymbol, humanSymbol, blockTwoEnds),
    }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 10);

  let result;
  if (isMaximizing) {
    let maxEval = -Infinity;
    for (const { r, c } of ranked) {
      board[r][c] = aiSymbol;
      const ev = minimax(
        board,
        depth - 1,
        alpha,
        beta,
        false,
        aiSymbol,
        humanSymbol,
        blockTwoEnds,
        r,
        c,
        aiSymbol,
        transposition,
        deadlineMs
      );
      board[r][c] = null;
      if (ev > maxEval) maxEval = ev;
      if (ev > alpha) alpha = ev;
      if (beta <= alpha) break;
    }
    result = maxEval;
  } else {
    let minEval = Infinity;
    for (const { r, c } of ranked) {
      board[r][c] = humanSymbol;
      const ev = minimax(
        board,
        depth - 1,
        alpha,
        beta,
        true,
        aiSymbol,
        humanSymbol,
        blockTwoEnds,
        r,
        c,
        humanSymbol,
        transposition,
        deadlineMs
      );
      board[r][c] = null;
      if (ev < minEval) minEval = ev;
      if (ev < beta) beta = ev;
      if (beta <= alpha) break;
    }
    result = minEval;
  }

  transposition.set(key, result);
  return result;
}

export function getAIMove(board, aiSymbol, humanSymbol, difficulty = 'hard', blockTwoEnds = false) {
  const candidates = getCandidateMoves(board, difficulty === 'easy' ? 1 : 2);
  if (candidates.length === 0) return null;

  if (difficulty === 'easy') {
    const idx = Math.floor(Math.random() * candidates.length);
    return candidates[idx];
  }

  // 1. Thắng ngay lập tức
  for (const [r, c] of candidates) {
    board[r][c] = aiSymbol;
    const win = checkWinLocal(board, r, c, aiSymbol, blockTwoEnds);
    board[r][c] = null;
    if (win) return [r, c];
  }

  // 2. Chặn thắng ngay lập tức của đối thủ
  for (const [r, c] of candidates) {
    board[r][c] = humanSymbol;
    const lose = checkWinLocal(board, r, c, humanSymbol, blockTwoEnds);
    board[r][c] = null;
    if (lose) return [r, c];
  }

  const ranked = candidates
    .map(([r, c]) => ({
      r,
      c,
      s: scoreMove(board, r, c, aiSymbol, humanSymbol, blockTwoEnds),
    }))
    .sort((a, b) => b.s - a.s);

  if (difficulty === 'medium') {
    return [ranked[0].r, ranked[0].c];
  }

  // 3. Khó: Minimax + Alpha-Beta + Transposition Table với ngân sách thời gian 320ms
  const topMoves = ranked.slice(0, 10);
  const transposition = new Map();
  const deadlineMs = Date.now() + 320;
  let bestMove = [topMoves[0].r, topMoves[0].c];
  let bestVal = -Infinity;

  for (const { r, c } of topMoves) {
    board[r][c] = aiSymbol;
    const val = minimax(
      board,
      3,
      -Infinity,
      Infinity,
      false,
      aiSymbol,
      humanSymbol,
      blockTwoEnds,
      r,
      c,
      aiSymbol,
      transposition,
      deadlineMs
    );
    board[r][c] = null;
    if (val > bestVal) {
      bestVal = val;
      bestMove = [r, c];
    }
    if (Date.now() > deadlineMs) break;
  }

  return bestMove;
}
