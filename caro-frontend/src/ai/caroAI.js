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
        const blocked1 =
          er1 >= 0 && er1 < size && ec1 >= 0 && ec1 < size && board[er1][ec1] && board[er1][ec1] !== symbol;
        const blocked2 =
          er2 >= 0 && er2 < size && ec2 >= 0 && ec2 < size && board[er2][ec2] && board[er2][ec2] !== symbol;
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

function countStones(board) {
  let total = 0;
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      if (board[r][c] !== null) total++;
    }
  }
  return total;
}

/**
 * Phân tích đầy đủ mẫu hình bao gồm cả quân cách quãng:
 * Live-4, Dead-4, Jump-4 (XX_XX, X_XXX, XXX_X), Live-3, Jump-3 (X_XX, XX_X), Fork (4-3, đôi 3 mở)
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
    let jumpForward = 0;
    let jumpBackward = 0;

    let f = 1;
    while (true) {
      const r = row + dr * f;
      const c = col + dc * f;
      if (r < 0 || r >= size || c < 0 || c >= size) break;
      if (board[r][c] === symbol) {
        count++;
        f++;
      } else {
        if (board[r][c] === null) {
          openEnds++;
          let j = 1;
          while (true) {
            const jr = row + dr * (f + j);
            const jc = col + dc * (f + j);
            if (jr < 0 || jr >= size || jc < 0 || jc >= size || board[jr][jc] !== symbol) break;
            jumpForward++;
            j++;
          }
        }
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
        if (board[r][c] === null) {
          openEnds++;
          let j = 1;
          while (true) {
            const jr = row - dr * (b + j);
            const jc = col - dc * (b + j);
            if (jr < 0 || jr >= size || jc < 0 || jc >= size || board[jr][jc] !== symbol) break;
            jumpBackward++;
            j++;
          }
        }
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
        score += 100000;
      } else if (openEnds === 1) {
        deadFours++;
        score += 10500;
      }
    } else if (count === 3) {
      if (jumpForward >= 1 || jumpBackward >= 1) {
        deadFours++;
        score += 9800; // Jump-4 (XXX_X)
      } else if (openEnds === 2) {
        liveThrees++;
        score += 8000;
      } else if (openEnds === 1) {
        score += 550;
      }
    } else if (count === 2) {
      const maxJump = Math.max(jumpForward, jumpBackward);
      if (maxJump >= 2) {
        deadFours++;
        score += 9400; // Jump-4 (XX_XX)
      } else if (maxJump === 1 && openEnds >= 1) {
        liveThrees++;
        score += 6500; // Jump-3 (XX_X)
      } else {
        score += openEnds === 2 ? 320 : openEnds === 1 ? 60 : 0;
      }
    } else {
      const maxJump = Math.max(jumpForward, jumpBackward);
      if (maxJump >= 3) {
        deadFours++;
        score += 9000; // Jump-4 (X_XXX)
      } else if (maxJump === 2 && openEnds >= 1) {
        liveThrees++;
        score += 6000; // Jump-3 (X_XX)
      } else {
        score += openEnds === 2 ? 22 : 4;
      }
    }
  }

  if (liveFours > 0 || (deadFours >= 1 && liveThrees >= 1) || deadFours >= 2) {
    score += 88000;
  } else if (liveThrees >= 2) {
    score += 52000;
  }

  return score;
}

function scoreMove(board, r, c, aiSymbol, humanSymbol, blockTwoEnds, attackBias = 1.18) {
  const mid = Math.floor(board.length / 2);
  const attack = analyzePoint(board, r, c, aiSymbol, blockTwoEnds);
  const defense = analyzePoint(board, r, c, humanSymbol, blockTwoEnds);
  const center = Math.max(0, 12 - (Math.abs(r - mid) + Math.abs(c - mid)));
  return attack * attackBias + defense + center;
}

function evaluateBoard(board, aiSymbol, humanSymbol, blockTwoEnds) {
  const candidates = getCandidateMoves(board, 1);
  const hot = candidates
    .map(([r, c]) => {
      const a = analyzePoint(board, r, c, aiSymbol, blockTwoEnds);
      const d = analyzePoint(board, r, c, humanSymbol, blockTwoEnds);
      return { a, d, s: a + d };
    })
    .sort((x, y) => y.s - x.s);

  const limit = Math.min(16, hot.length);
  let score = 0;
  for (let i = 0; i < limit; i++) {
    score += hot[i].a * 0.46 - hot[i].d * 0.54;
  }
  return score;
}

function boardKey(board, isMax, depth) {
  let key = `${isMax ? 1 : 0}:${depth}:`;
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
    return lastSym === aiSymbol ? 2000000 + depth * 1000 : -2000000 - depth * 1000;
  }
  if (depth === 0 || Date.now() > deadlineMs) {
    return evaluateBoard(board, aiSymbol, humanSymbol, blockTwoEnds);
  }

  const key = boardKey(board, isMaximizing, depth);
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
    .slice(0, 8);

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

  if (transposition.size < 60000) {
    transposition.set(key, result);
  }
  return result;
}

export function getAIMove(board, aiSymbol, humanSymbol, difficulty = 'hard', blockTwoEnds = false) {
  const stones = countStones(board);
  const size = board.length;
  const mid = Math.floor(size / 2);

  if (stones === 0) return [mid, mid];
  if (stones === 1 && difficulty !== 'easy') {
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (board[r][c] === humanSymbol) {
          const nr = Math.max(1, Math.min(size - 2, r + (r >= mid ? -1 : 1)));
          const nc = Math.max(1, Math.min(size - 2, c + (c >= mid ? -1 : 1)));
          if (board[nr][nc] === null) return [nr, nc];
        }
      }
    }
  }

  const candidates = getCandidateMoves(board, difficulty === 'easy' ? 1 : 2);
  if (candidates.length === 0) return null;

  // 1. Thắng ngay lập tức (áp dụng cho cả Dễ, Trung bình, Khó)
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
      atk: analyzePoint(board, r, c, aiSymbol, blockTwoEnds),
      def: analyzePoint(board, r, c, humanSymbol, blockTwoEnds),
      s: scoreMove(board, r, c, aiSymbol, humanSymbol, blockTwoEnds, difficulty === 'hard' ? 1.22 : 1.1),
    }))
    .sort((a, b) => b.s - a.s);

  // Dễ (đã nâng cấp): biết tấn công/chặn sát nước, chọn trong top 4 ô hợp lý nhất
  if (difficulty === 'easy') {
    const pool = ranked.slice(0, Math.min(4, ranked.length));
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return [pick.r, pick.c];
  }

  // Trung bình (đã nâng cấp): phân tích Jump-4/Jump-3/Fork + chặn nước 3 mở chủ động
  if (difficulty === 'medium') {
    return [ranked[0].r, ranked[0].c];
  }

  // Khó (đã nâng cấp): chặn ngay Live-4 / Fork + Iterative Deepening Alpha-Beta (độ sâu tối đa 4)
  const bestAtk = ranked.reduce((best, cur) => (cur.atk > best.atk ? cur : best), ranked[0]);
  const worstDef = ranked.reduce((best, cur) => (cur.def > best.def ? cur : best), ranked[0]);
  if (bestAtk.atk >= 100000) return [bestAtk.r, bestAtk.c];
  if (worstDef.def >= 48000) return [worstDef.r, worstDef.c];
  if (bestAtk.atk >= 48000) return [bestAtk.r, bestAtk.c];

  const topMoves = ranked.slice(0, 10);
  const transposition = new Map();
  const deadlineMs = Date.now() + 380;
  let bestMove = [topMoves[0].r, topMoves[0].c];

  for (let depth = 2; depth <= 4; depth++) {
    if (Date.now() > deadlineMs) break;
    let currentBestVal = -Infinity;
    let currentBestMove = bestMove;
    let completed = true;

    for (const { r, c } of topMoves) {
      if (Date.now() > deadlineMs) {
        completed = false;
        break;
      }
      board[r][c] = aiSymbol;
      const val = minimax(
        board,
        depth - 1,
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
      if (val > currentBestVal) {
        currentBestVal = val;
        currentBestMove = [r, c];
      }
    }

    if (completed) {
      bestMove = currentBestMove;
      if (currentBestVal >= 1500000) break;
    }
  }

  return bestMove;
}
