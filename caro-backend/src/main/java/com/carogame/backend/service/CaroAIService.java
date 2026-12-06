package com.carogame.backend.service;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.*;

@Service
public class CaroAIService {

    private static final int[][] DIRECTIONS = {{0, 1}, {1, 0}, {1, 1}, {1, -1}};
    private static final long TIME_BUDGET_MS = 750L;

    @Autowired
    private GameLogicService gameLogicService;

    public record AiMoveResult(int row, int col, int[] predictedHumanMove, int searchDepth, long nodesEvaluated) {}

    public AiMoveResult computeUltimateMove(
            String[][] board,
            String aiSymbol,
            String humanSymbol,
            boolean blockTwoEnds
    ) {
        int size = board.length;
        List<int[]> candidates = getCandidateMoves(board, 2);
        if (candidates.isEmpty()) {
            int mid = size / 2;
            return new AiMoveResult(mid, mid, null, 0, 1);
        }

        // Phán đoán vị trí nguy hiểm nhất mà người chơi sắp đánh
        int[] predictedHuman = predictBestHumanMove(board, humanSymbol, aiSymbol, blockTwoEnds, candidates);

        // 1. Thắng ngay lập tức trong 1 nước
        for (int[] cell : candidates) {
            board[cell[0]][cell[1]] = aiSymbol;
            boolean win = gameLogicService.checkWin(board, cell[0], cell[1], aiSymbol, blockTwoEnds) != null;
            board[cell[0]][cell[1]] = null;
            if (win) {
                return new AiMoveResult(cell[0], cell[1], predictedHuman, 1, candidates.size());
            }
        }

        // 2. Chặn nước thắng ngay lập tức của người chơi
        for (int[] cell : candidates) {
            board[cell[0]][cell[1]] = humanSymbol;
            boolean lose = gameLogicService.checkWin(board, cell[0], cell[1], humanSymbol, blockTwoEnds) != null;
            board[cell[0]][cell[1]] = null;
            if (lose) {
                return new AiMoveResult(cell[0], cell[1], predictedHuman, 1, candidates.size());
            }
        }

        // 3. Tìm chuỗi chiếu thắng liên hoàn (VCF - Victory by Continuous Four) cho AI
        int[] vcfWin = findVcfMove(board, aiSymbol, humanSymbol, blockTwoEnds, 8);
        if (vcfWin != null) {
            return new AiMoveResult(vcfWin[0], vcfWin[1], predictedHuman, 8, 120);
        }

        // 4. Iterative Deepening Minimax + Alpha-Beta + Transposition Table
        long deadline = System.currentTimeMillis() + TIME_BUDGET_MS;
        Map<String, Integer> transposition = new HashMap<>(4096);
        long[] nodes = {0};

        List<ScoredMove> topMoves = rankMoves(board, candidates, aiSymbol, humanSymbol, blockTwoEnds, predictedHuman, 12);
        int[] bestMove = {topMoves.get(0).r, topMoves.get(0).c};
        int achievedDepth = 1;

        for (int depth = 2; depth <= 5; depth++) {
            if (System.currentTimeMillis() > deadline) break;

            int currentBestVal = Integer.MIN_VALUE;
            int[] currentBestMove = bestMove;
            boolean completedDepth = true;

            for (ScoredMove m : topMoves) {
                if (System.currentTimeMillis() > deadline) {
                    completedDepth = false;
                    break;
                }
                board[m.r][m.c] = aiSymbol;
                int val = alphaBeta(
                        board,
                        depth - 1,
                        Integer.MIN_VALUE + 1,
                        Integer.MAX_VALUE - 1,
                        false,
                        aiSymbol,
                        humanSymbol,
                        blockTwoEnds,
                        m.r,
                        m.c,
                        aiSymbol,
                        transposition,
                        deadline,
                        nodes
                );
                board[m.r][m.c] = null;

                if (val > currentBestVal) {
                    currentBestVal = val;
                    currentBestMove = new int[]{m.r, m.c};
                }
            }

            if (completedDepth) {
                bestMove = currentBestMove;
                achievedDepth = depth;
                if (currentBestVal >= 1_500_000) break; // Tìm thấy đường thắng chắc chắn
            }
        }

        return new AiMoveResult(bestMove[0], bestMove[1], predictedHuman, achievedDepth, nodes[0]);
    }

    private int[] predictBestHumanMove(
            String[][] board,
            String humanSymbol,
            String aiSymbol,
            boolean blockTwoEnds,
            List<int[]> candidates
    ) {
        int[] best = null;
        int bestScore = Integer.MIN_VALUE;
        for (int[] c : candidates) {
            int score = analyzePoint(board, c[0], c[1], humanSymbol, blockTwoEnds)
                    + (int) (analyzePoint(board, c[0], c[1], aiSymbol, blockTwoEnds) * 0.65);
            if (score > bestScore) {
                bestScore = score;
                best = c;
            }
        }
        return best;
    }

    private int[] findVcfMove(
            String[][] board,
            String attacker,
            String defender,
            boolean blockTwoEnds,
            int maxDepth
    ) {
        if (maxDepth <= 0) return null;
        List<int[]> candidates = getCandidateMoves(board, 2);

        for (int[] c : candidates) {
            int threat = analyzePoint(board, c[0], c[1], attacker, blockTwoEnds);
            if (threat >= 8500) { // Tạo nước 4 (Live-4 hoặc Dead-4) hoặc Fork
                board[c[0]][c[1]] = attacker;
                if (gameLogicService.checkWin(board, c[0], c[1], attacker, blockTwoEnds) != null) {
                    board[c[0]][c[1]] = null;
                    return c;
                }
                if (threat >= 90000) { // Live-4 không thể đỡ
                    board[c[0]][c[1]] = null;
                    return c;
                }
                // Tìm ô duy nhất đối thủ bắt buộc phải chặn
                int[] forcedBlock = findImmediateWinCell(board, attacker, blockTwoEnds);
                if (forcedBlock != null) {
                    board[forcedBlock[0]][forcedBlock[1]] = defender;
                    boolean defenderWins = gameLogicService.checkWin(board, forcedBlock[0], forcedBlock[1], defender, blockTwoEnds) != null;
                    boolean continuesWin = !defenderWins && findVcfMove(board, attacker, defender, blockTwoEnds, maxDepth - 2) != null;
                    board[forcedBlock[0]][forcedBlock[1]] = null;
                    if (continuesWin) {
                        board[c[0]][c[1]] = null;
                        return c;
                    }
                }
                board[c[0]][c[1]] = null;
            }
        }
        return null;
    }

    private int[] findImmediateWinCell(String[][] board, String symbol, boolean blockTwoEnds) {
        List<int[]> candidates = getCandidateMoves(board, 1);
        for (int[] c : candidates) {
            board[c[0]][c[1]] = symbol;
            boolean win = gameLogicService.checkWin(board, c[0], c[1], symbol, blockTwoEnds) != null;
            board[c[0]][c[1]] = null;
            if (win) return c;
        }
        return null;
    }

    private int alphaBeta(
            String[][] board,
            int depth,
            int alpha,
            int beta,
            boolean isMax,
            String aiSymbol,
            String humanSymbol,
            boolean blockTwoEnds,
            int lastR,
            int lastC,
            String lastSym,
            Map<String, Integer> transposition,
            long deadline,
            long[] nodes
    ) {
        nodes[0]++;
        if (lastR >= 0 && gameLogicService.checkWin(board, lastR, lastC, lastSym, blockTwoEnds) != null) {
            return lastSym.equals(aiSymbol) ? 2_000_000 + depth * 1000 : -2_000_000 - depth * 1000;
        }
        if (depth == 0 || System.currentTimeMillis() > deadline) {
            return evaluateBoard(board, aiSymbol, humanSymbol, blockTwoEnds);
        }

        String key = boardKey(board, isMax, depth);
        Integer cached = transposition.get(key);
        if (cached != null) return cached;

        List<int[]> candidates = getCandidateMoves(board, 2);
        if (candidates.isEmpty()) return 0;

        List<ScoredMove> ranked = rankMoves(board, candidates, aiSymbol, humanSymbol, blockTwoEnds, null, 10);
        int best;

        if (isMax) {
            best = Integer.MIN_VALUE;
            for (ScoredMove m : ranked) {
                board[m.r][m.c] = aiSymbol;
                int ev = alphaBeta(board, depth - 1, alpha, beta, false, aiSymbol, humanSymbol, blockTwoEnds, m.r, m.c, aiSymbol, transposition, deadline, nodes);
                board[m.r][m.c] = null;
                if (ev > best) best = ev;
                if (ev > alpha) alpha = ev;
                if (beta <= alpha) break;
            }
        } else {
            best = Integer.MAX_VALUE;
            for (ScoredMove m : ranked) {
                board[m.r][m.c] = humanSymbol;
                int ev = alphaBeta(board, depth - 1, alpha, beta, true, aiSymbol, humanSymbol, blockTwoEnds, m.r, m.c, humanSymbol, transposition, deadline, nodes);
                board[m.r][m.c] = null;
                if (ev < best) best = ev;
                if (ev < beta) beta = ev;
                if (beta <= alpha) break;
            }
        }

        transposition.put(key, best);
        return best;
    }

    private List<ScoredMove> rankMoves(
            String[][] board,
            List<int[]> candidates,
            String aiSymbol,
            String humanSymbol,
            boolean blockTwoEnds,
            int[] predictedHuman,
            int limit
    ) {
        List<ScoredMove> list = new ArrayList<>(candidates.size());
        for (int[] c : candidates) {
            int attack = analyzePoint(board, c[0], c[1], aiSymbol, blockTwoEnds);
            int defense = analyzePoint(board, c[0], c[1], humanSymbol, blockTwoEnds);
            int bonus = (predictedHuman != null && predictedHuman[0] == c[0] && predictedHuman[1] == c[1]) ? 3500 : 0;
            int total = (int) (attack * 1.15) + defense + bonus;
            list.add(new ScoredMove(c[0], c[1], total));
        }
        list.sort((a, b) -> Integer.compare(b.score, a.score));
        return list.size() > limit ? list.subList(0, limit) : list;
    }

    private int evaluateBoard(String[][] board, String aiSymbol, String humanSymbol, boolean blockTwoEnds) {
        int score = 0;
        for (int[] c : getCandidateMoves(board, 1)) {
            score += (int) (analyzePoint(board, c[0], c[1], aiSymbol, blockTwoEnds) * 0.42);
            score -= (int) (analyzePoint(board, c[0], c[1], humanSymbol, blockTwoEnds) * 0.50);
        }
        return score;
    }

    private int analyzePoint(String[][] board, int row, int col, String symbol, boolean blockTwoEnds) {
        int size = board.length;
        int score = 0;
        int liveThrees = 0;
        int deadFours = 0;
        int liveFours = 0;

        for (int[] d : DIRECTIONS) {
            int count = 1;
            int openEnds = 0;

            int f = 1;
            while (true) {
                int r = row + d[0] * f;
                int c = col + d[1] * f;
                if (r < 0 || r >= size || c < 0 || c >= size) break;
                if (symbol.equals(board[r][c])) {
                    count++;
                    f++;
                } else {
                    if (board[r][c] == null) openEnds++;
                    break;
                }
            }

            int b = 1;
            while (true) {
                int r = row - d[0] * b;
                int c = col - d[1] * b;
                if (r < 0 || r >= size || c < 0 || c >= size) break;
                if (symbol.equals(board[r][c])) {
                    count++;
                    b++;
                } else {
                    if (board[r][c] == null) openEnds++;
                    break;
                }
            }

            if (count >= 5) {
                if (blockTwoEnds && count == 5 && openEnds == 0) {
                    score += 15;
                } else {
                    score += 500_000;
                }
            } else if (count == 4) {
                if (openEnds == 2) {
                    liveFours++;
                    score += 95_000;
                } else if (openEnds == 1) {
                    deadFours++;
                    score += 9_000;
                }
            } else if (count == 3) {
                if (openEnds == 2) {
                    liveThrees++;
                    score += 7_000;
                } else if (openEnds == 1) {
                    score += 480;
                }
            } else if (count == 2) {
                score += openEnds == 2 ? 280 : openEnds == 1 ? 50 : 0;
            } else {
                score += openEnds == 2 ? 20 : 3;
            }
        }

        if (liveFours > 0 || (deadFours >= 1 && liveThrees >= 1) || deadFours >= 2) {
            score += 80_000;
        } else if (liveThrees >= 2) {
            score += 45_000;
        }

        return score;
    }

    private List<int[]> getCandidateMoves(String[][] board, int radius) {
        int size = board.length;
        Set<Integer> visited = new HashSet<>();
        List<int[]> candidates = new ArrayList<>();
        boolean hasStone = false;

        for (int r = 0; r < size; r++) {
            for (int c = 0; c < size; c++) {
                if (board[r][c] != null) {
                    hasStone = true;
                    for (int dr = -radius; dr <= radius; dr++) {
                        for (int dc = -radius; dc <= radius; dc++) {
                            int nr = r + dr;
                            int nc = c + dc;
                            if (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr][nc] == null) {
                                int key = (nr << 6) | nc;
                                if (visited.add(key)) {
                                    candidates.add(new int[]{nr, nc});
                                }
                            }
                        }
                    }
                }
            }
        }

        if (!hasStone) {
            int mid = size / 2;
            candidates.add(new int[]{mid, mid});
        }
        return candidates;
    }

    private String boardKey(String[][] board, boolean isMax, int depth) {
        StringBuilder sb = new StringBuilder(128);
        sb.append(isMax ? '1' : '0').append(':').append(depth).append(':');
        for (int r = 0; r < board.length; r++) {
            for (int c = 0; c < board[r].length; c++) {
                if (board[r][c] != null) {
                    sb.append(r).append(',').append(c).append(board[r][c]).append(';');
                }
            }
        }
        return sb.toString();
    }

    private record ScoredMove(int r, int c, int score) {}
}
