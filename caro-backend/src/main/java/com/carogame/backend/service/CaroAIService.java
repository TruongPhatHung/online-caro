package com.carogame.backend.service;

import com.carogame.backend.entity.AiLesson;
import com.carogame.backend.repository.AiLessonRepository;
import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class CaroAIService {

    private static final int[][] DIRECTIONS = {{0, 1}, {1, 0}, {1, 1}, {1, -1}};
    private static final long TIME_BUDGET_MS = 450L;
    private static final int MAX_BOARD = 25;

    private final long[][][] zobrist = new long[MAX_BOARD][MAX_BOARD][2];
    private final Map<String, Integer> learnedPatterns = new ConcurrentHashMap<>();

    @Autowired
    private GameLogicService gameLogicService;

    @Autowired(required = false)
    private AiLessonRepository aiLessonRepo;

    public CaroAIService() {
        Random rng = new Random(20261213L);
        for (int r = 0; r < MAX_BOARD; r++) {
            for (int c = 0; c < MAX_BOARD; c++) {
                zobrist[r][c][0] = rng.nextLong();
                zobrist[r][c][1] = rng.nextLong();
            }
        }
    }

    @PostConstruct
    public void loadLearnedLessons() {
        if (aiLessonRepo == null) return;
        try {
            for (AiLesson lesson : aiLessonRepo.findAll()) {
                learnedPatterns.put(lesson.getPatternSignature(), lesson.getDangerWeight());
            }
        } catch (Exception ignored) {
            // Bỏ qua nếu bảng chưa sẵn sàng
        }
    }

    public record AiMoveResult(
            int row,
            int col,
            int[] predictedHumanMove,
            int searchDepth,
            long nodesEvaluated,
            int learnedLessons
    ) {}

    public int getLearnedLessonCount() {
        return learnedPatterns.size();
    }

    /**
     * Học hỏi kinh nghiệm từ trận thua: trích xuất mẫu hình 7x7 quanh các nước ngoặt của đối thủ
     * để các trận sau tự động nhận diện và chặn trước.
     */
    public int learnFromLoss(
            int boardSize,
            List<Map<String, Object>> moveHistory,
            String aiSymbol,
            String humanSymbol
    ) {
        if (moveHistory == null || moveHistory.isEmpty()) return 0;

        int size = Math.max(15, Math.min(MAX_BOARD, boardSize));
        String[][] board = new String[size][size];
        List<int[]> humanMoveCoords = new ArrayList<>();
        List<String> capturedSignatures = new ArrayList<>();

        for (Map<String, Object> m : moveHistory) {
            int r = ((Number) m.get("row")).intValue();
            int c = ((Number) m.get("col")).intValue();
            String sym = m.get("symbol").toString();
            if (r < 0 || r >= size || c < 0 || c >= size) continue;

            if (humanSymbol.equals(sym)) {
                String sig = extractLocalSignature(board, r, c, humanSymbol, aiSymbol);
                humanMoveCoords.add(new int[]{r, c});
                capturedSignatures.add(sig);
            }
            board[r][c] = sym;
        }

        // Lưu 3 nước ngoặt cuối cùng dẫn tới thất bại
        int startIdx = Math.max(0, capturedSignatures.size() - 3);
        int learnedCount = 0;
        for (int i = startIdx; i < capturedSignatures.size(); i++) {
            String sig = capturedSignatures.get(i);
            int weightGain = (i == capturedSignatures.size() - 1) ? 2 : 1;
            int newWeight = learnedPatterns.merge(sig, weightGain, Integer::sum);
            learnedCount++;

            if (aiLessonRepo != null) {
                try {
                    AiLesson lesson = aiLessonRepo.findByPatternSignature(sig).orElseGet(() -> {
                        AiLesson l = new AiLesson();
                        l.setPatternSignature(sig);
                        l.setDangerWeight(0);
                        return l;
                    });
                    lesson.setDangerWeight(newWeight);
                    lesson.setUpdatedAt(LocalDateTime.now());
                    aiLessonRepo.save(lesson);
                } catch (Exception ignored) {
                    // ignore DB errors
                }
            }
        }
        return learnedCount;
    }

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
            return new AiMoveResult(mid, mid, null, 0, 1, learnedPatterns.size());
        }

        int[] predictedHuman = predictBestHumanMove(board, humanSymbol, aiSymbol, blockTwoEnds, candidates);

        // 1. Thắng ngay trong 1 nước
        for (int[] cell : candidates) {
            board[cell[0]][cell[1]] = aiSymbol;
            boolean win = gameLogicService.checkWin(board, cell[0], cell[1], aiSymbol, blockTwoEnds) != null;
            board[cell[0]][cell[1]] = null;
            if (win) {
                return new AiMoveResult(cell[0], cell[1], predictedHuman, 1, candidates.size(), learnedPatterns.size());
            }
        }

        // 2. Chặn nước thắng ngay trong 1 nước của người chơi
        for (int[] cell : candidates) {
            board[cell[0]][cell[1]] = humanSymbol;
            boolean lose = gameLogicService.checkWin(board, cell[0], cell[1], humanSymbol, blockTwoEnds) != null;
            board[cell[0]][cell[1]] = null;
            if (lose) {
                return new AiMoveResult(cell[0], cell[1], predictedHuman, 1, candidates.size(), learnedPatterns.size());
            }
        }

        long deadline = System.currentTimeMillis() + TIME_BUDGET_MS;
        int stoneCount = countStones(board);

        // 3. Tìm chuỗi chiếu thắng liên hoàn (VCF) cho AI
        int[] vcfWin = stoneCount >= 6
                ? findVcfMove(board, aiSymbol, humanSymbol, blockTwoEnds, 6, deadline)
                : null;
        if (vcfWin != null) {
            return new AiMoveResult(vcfWin[0], vcfWin[1], predictedHuman, 6, 120, learnedPatterns.size());
        }

        // 4. Chặn nước tạo Live-4 hoặc Fork nguy hiểm (>= 45,000) nếu AI không có Live-4
        int[] urgentDefense = findUrgentDefense(board, candidates, aiSymbol, humanSymbol, blockTwoEnds);
        if (urgentDefense != null) {
            return new AiMoveResult(urgentDefense[0], urgentDefense[1], predictedHuman, 2, candidates.size(), learnedPatterns.size());
        }

        // 5. Kiểm tra nếu người chơi sắp có chuỗi VCF
        int[] humanVcfThreat = stoneCount >= 6
                ? findVcfMove(board, humanSymbol, aiSymbol, blockTwoEnds, 4, deadline)
                : null;

        // 6. Iterative Deepening Alpha-Beta + Zobrist + Kinh nghiệm đã học
        Map<Long, Integer> transposition = new HashMap<>(8192);
        long[] nodes = {0};
        long initialHash = computeInitialHash(board, aiSymbol);

        List<ScoredMove> topMoves = rankMoves(
                board, candidates, aiSymbol, humanSymbol, blockTwoEnds, predictedHuman, humanVcfThreat, 10
        );
        int[] bestMove = {topMoves.get(0).r, topMoves.get(0).c};
        int achievedDepth = 1;

        for (int depth = 2; depth <= 4; depth++) {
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
                long nextHash = initialHash ^ zobrist[m.r][m.c][0];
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
                        nextHash,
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
                if (currentBestVal >= 1_500_000) break;
            }
        }

        return new AiMoveResult(bestMove[0], bestMove[1], predictedHuman, achievedDepth, nodes[0], learnedPatterns.size());
    }

    private int[] findUrgentDefense(
            String[][] board,
            List<int[]> candidates,
            String aiSymbol,
            String humanSymbol,
            boolean blockTwoEnds
    ) {
        int bestAiAttack = 0;
        int[] bestAiCell = null;
        int maxHumanThreat = 0;
        int[] worstHumanCell = null;

        for (int[] c : candidates) {
            int atk = analyzePointFull(board, c[0], c[1], aiSymbol, blockTwoEnds);
            if (atk > bestAiAttack) {
                bestAiAttack = atk;
                bestAiCell = c;
            }
            int def = analyzePointFull(board, c[0], c[1], humanSymbol, blockTwoEnds);
            if (def > maxHumanThreat) {
                maxHumanThreat = def;
                worstHumanCell = c;
            }
        }

        if (bestAiAttack >= 95_000) {
            return bestAiCell; // AI có Live-4 thắng không thể cản -> đánh luôn
        }
        if (maxHumanThreat >= 45_000) {
            return worstHumanCell; // Người chơi sắp tạo Live-4 hoặc Fork đôi 3/4-3 -> chặn ngay
        }
        return null;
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
            int score = analyzePointFull(board, c[0], c[1], humanSymbol, blockTwoEnds)
                    + (int) (analyzePointFull(board, c[0], c[1], aiSymbol, blockTwoEnds) * 0.65);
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
            int maxDepth,
            long deadline
    ) {
        if (maxDepth <= 0 || System.currentTimeMillis() > deadline) return null;
        List<int[]> candidates = getCandidateMoves(board, 2);
        int tried = 0;

        for (int[] c : candidates) {
            if (System.currentTimeMillis() > deadline || tried >= 4) break;
            int threat = analyzePointFull(board, c[0], c[1], attacker, blockTwoEnds);
            if (threat >= 9000) {
                tried++;
                board[c[0]][c[1]] = attacker;
                if (gameLogicService.checkWin(board, c[0], c[1], attacker, blockTwoEnds) != null) {
                    board[c[0]][c[1]] = null;
                    return c;
                }
                if (threat >= 95000) {
                    board[c[0]][c[1]] = null;
                    return c;
                }
                int[] forcedBlock = findImmediateWinCell(board, attacker, blockTwoEnds);
                if (forcedBlock != null) {
                    board[forcedBlock[0]][forcedBlock[1]] = defender;
                    boolean defenderWins = gameLogicService.checkWin(
                            board, forcedBlock[0], forcedBlock[1], defender, blockTwoEnds
                    ) != null;
                    boolean continuesWin = !defenderWins
                            && findVcfMove(board, attacker, defender, blockTwoEnds, maxDepth - 2, deadline) != null;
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
        List<int[]> candidates = getCandidateMoves(board, 2);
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
            long hash,
            Map<Long, Integer> transposition,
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

        long ttKey = hash ^ ((long) depth << 56) ^ (isMax ? 0x9E3779B97F4A7C15L : 0L);
        Integer cached = transposition.get(ttKey);
        if (cached != null) return cached;

        List<int[]> candidates = getCandidateMoves(board, 2);
        if (candidates.isEmpty()) return 0;

        List<ScoredMove> ranked = rankMoves(board, candidates, aiSymbol, humanSymbol, blockTwoEnds, null, null, 7);
        int best;

        if (isMax) {
            best = Integer.MIN_VALUE;
            for (ScoredMove m : ranked) {
                board[m.r][m.c] = aiSymbol;
                long nextHash = hash ^ zobrist[m.r][m.c][0];
                int ev = alphaBeta(board, depth - 1, alpha, beta, false, aiSymbol, humanSymbol, blockTwoEnds, m.r, m.c, aiSymbol, nextHash, transposition, deadline, nodes);
                board[m.r][m.c] = null;
                if (ev > best) best = ev;
                if (ev > alpha) alpha = ev;
                if (beta <= alpha) break;
            }
        } else {
            best = Integer.MAX_VALUE;
            for (ScoredMove m : ranked) {
                board[m.r][m.c] = humanSymbol;
                long nextHash = hash ^ zobrist[m.r][m.c][1];
                int ev = alphaBeta(board, depth - 1, alpha, beta, true, aiSymbol, humanSymbol, blockTwoEnds, m.r, m.c, humanSymbol, nextHash, transposition, deadline, nodes);
                board[m.r][m.c] = null;
                if (ev < best) best = ev;
                if (ev < beta) beta = ev;
                if (beta <= alpha) break;
            }
        }

        if (transposition.size() < 120_000) {
            transposition.put(ttKey, best);
        }
        return best;
    }

    private List<ScoredMove> rankMoves(
            String[][] board,
            List<int[]> candidates,
            String aiSymbol,
            String humanSymbol,
            boolean blockTwoEnds,
            int[] predictedHuman,
            int[] humanVcfThreat,
            int limit
    ) {
        int mid = board.length / 2;
        List<ScoredMove> list = new ArrayList<>(candidates.size());
        for (int[] c : candidates) {
            int attack = analyzePointFull(board, c[0], c[1], aiSymbol, blockTwoEnds);
            int defense = analyzePointFull(board, c[0], c[1], humanSymbol, blockTwoEnds);
            int predictBonus = (predictedHuman != null && predictedHuman[0] == c[0] && predictedHuman[1] == c[1]) ? 4500 : 0;
            int vcfBlockBonus = (humanVcfThreat != null && humanVcfThreat[0] == c[0] && humanVcfThreat[1] == c[1]) ? 65000 : 0;

            int lessonBonus = 0;
            if (!learnedPatterns.isEmpty()) {
                String sig = extractLocalSignature(board, c[0], c[1], humanSymbol, aiSymbol);
                Integer weight = learnedPatterns.get(sig);
                if (weight != null) {
                    lessonBonus = Math.min(60_000, weight * 15_000);
                }
            }

            int centerBias = Math.max(0, 12 - (Math.abs(c[0] - mid) + Math.abs(c[1] - mid)));
            int total = (int) (attack * 1.15) + defense + predictBonus + vcfBlockBonus + lessonBonus + centerBias;
            list.add(new ScoredMove(c[0], c[1], total));
        }
        list.sort((a, b) -> Integer.compare(b.score, a.score));
        return list.size() > limit ? list.subList(0, limit) : list;
    }

    private int evaluateBoard(String[][] board, String aiSymbol, String humanSymbol, boolean blockTwoEnds) {
        List<int[]> near = getCandidateMoves(board, 1);
        int limit = Math.min(16, near.size());
        int score = 0;
        for (int i = 0; i < limit; i++) {
            int[] c = near.get(i);
            score += (int) (analyzePointFull(board, c[0], c[1], aiSymbol, blockTwoEnds) * 0.42);
            score -= (int) (analyzePointFull(board, c[0], c[1], humanSymbol, blockTwoEnds) * 0.55);
        }
        return score;
    }

    private String extractLocalSignature(String[][] board, int row, int col, String humanSymbol, String aiSymbol) {
        int size = board.length;
        StringBuilder sb = new StringBuilder(49);
        for (int dr = -3; dr <= 3; dr++) {
            for (int dc = -3; dc <= 3; dc++) {
                int r = row + dr;
                int c = col + dc;
                if (r < 0 || r >= size || c < 0 || c >= size) {
                    sb.append('#');
                } else if (humanSymbol.equals(board[r][c])) {
                    sb.append('H');
                } else if (aiSymbol.equals(board[r][c])) {
                    sb.append('A');
                } else {
                    sb.append('.');
                }
            }
        }
        return sb.toString();
    }

    private int analyzePointFull(String[][] board, int row, int col, String symbol, boolean blockTwoEnds) {
        int size = board.length;
        int score = 0;
        int liveThrees = 0;
        int deadFours = 0;
        int liveFours = 0;

        for (int[] d : DIRECTIONS) {
            int count = 1;
            int openEnds = 0;
            int jumpAfterForward = 0;
            int jumpAfterBackward = 0;

            int f = 1;
            while (true) {
                int r = row + d[0] * f;
                int c = col + d[1] * f;
                if (r < 0 || r >= size || c < 0 || c >= size) break;
                if (symbol.equals(board[r][c])) {
                    count++;
                    f++;
                } else {
                    if (board[r][c] == null) {
                        openEnds++;
                        int j = 1;
                        while (true) {
                            int jr = row + d[0] * (f + j);
                            int jc = col + d[1] * (f + j);
                            if (jr < 0 || jr >= size || jc < 0 || jc >= size || !symbol.equals(board[jr][jc])) break;
                            jumpAfterForward++;
                            j++;
                        }
                    }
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
                    if (board[r][c] == null) {
                        openEnds++;
                        int j = 1;
                        while (true) {
                            int jr = row - d[0] * (b + j);
                            int jc = col - d[1] * (b + j);
                            if (jr < 0 || jr >= size || jc < 0 || jc >= size || !symbol.equals(board[jr][jc])) break;
                            jumpAfterBackward++;
                            j++;
                        }
                    }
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
                    score += 9_500;
                }
            } else if (count == 3) {
                if (jumpAfterForward >= 1 || jumpAfterBackward >= 1) {
                    deadFours++;
                    score += 9_000;
                } else if (openEnds == 2) {
                    liveThrees++;
                    score += 7_500;
                } else if (openEnds == 1) {
                    score += 520;
                }
            } else if (count == 2) {
                int maxJump = Math.max(jumpAfterForward, jumpAfterBackward);
                if (maxJump >= 2) {
                    deadFours++;
                    score += 8_800;
                } else if (maxJump == 1 && openEnds >= 1) {
                    liveThrees++;
                    score += 6_200;
                } else {
                    score += openEnds == 2 ? 300 : openEnds == 1 ? 55 : 0;
                }
            } else {
                int maxJump = Math.max(jumpAfterForward, jumpAfterBackward);
                if (maxJump >= 3) {
                    deadFours++;
                    score += 8_600;
                } else if (maxJump == 2 && openEnds >= 1) {
                    liveThrees++;
                    score += 5_800;
                } else {
                    score += openEnds == 2 ? 22 : 4;
                }
            }
        }

        if (liveFours > 0 || (deadFours >= 1 && liveThrees >= 1) || deadFours >= 2) {
            score += 85_000;
        } else if (liveThrees >= 2) {
            score += 50_000;
        }

        return score;
    }

    private int countStones(String[][] board) {
        int count = 0;
        for (String[] row : board) {
            for (String cell : row) {
                if (cell != null) count++;
            }
        }
        return count;
    }

    private long computeInitialHash(String[][] board, String aiSymbol) {
        long h = 0L;
        for (int r = 0; r < board.length && r < MAX_BOARD; r++) {
            for (int c = 0; c < board[r].length && c < MAX_BOARD; c++) {
                if (board[r][c] != null) {
                    int idx = board[r][c].equals(aiSymbol) ? 0 : 1;
                    h ^= zobrist[r][c][idx];
                }
            }
        }
        return h;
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

    private record ScoredMove(int r, int c, int score) {}
}
