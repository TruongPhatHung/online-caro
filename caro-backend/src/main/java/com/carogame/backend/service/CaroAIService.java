package com.carogame.backend.service;

import com.carogame.backend.entity.AiLesson;
import com.carogame.backend.repository.AiLessonRepository;
import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

@Service
public class CaroAIService {

    private static final int[][] DIRECTIONS = {{0, 1}, {1, 0}, {1, 1}, {1, -1}};
    private static final long TIME_BUDGET_MS = 520L;
    private static final int MAX_BOARD = 25;

    private final long[][][] zobrist = new long[MAX_BOARD][MAX_BOARD][2];
    // Lưu cả mẫu hình chuẩn hóa xoay/lật (D4 canonical) 5x5 và 7x7 để rút kinh nghiệm tức thì
    private final Map<String, Integer> learnedPatterns = new ConcurrentHashMap<>();
    private final AtomicInteger lossStreakBias = new AtomicInteger(0);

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
     * Học nhanh & sâu từ trận thua:
     * - Chuẩn hóa xoay/lật D4 (8 phép đối xứng) nên chỉ cần thua 1 lần là nhận diện bẫy ở MỌI hướng và MỌI vị trí.
     * - Lưu cả mẫu 5x5 (tổng quát cao) lẫn 7x7 (chi tiết cao) cho tối đa 6 nước ngoặt nguy hiểm nhất.
     * - Trọng số khởi tạo cao để khắc chế NGAY ở trận kế tiếp.
     */
    public int learnFromLoss(
            int boardSize,
            List<Map<String, Object>> moveHistory,
            String aiSymbol,
            String humanSymbol
    ) {
        if (moveHistory == null || moveHistory.isEmpty()) return 0;

        lossStreakBias.updateAndGet(v -> Math.min(5, v + 1));

        int size = Math.max(15, Math.min(MAX_BOARD, boardSize));
        String[][] board = new String[size][size];
        List<String> sigs5 = new ArrayList<>();
        List<String> sigs7 = new ArrayList<>();

        for (Map<String, Object> m : moveHistory) {
            int r = ((Number) m.get("row")).intValue();
            int c = ((Number) m.get("col")).intValue();
            String sym = m.get("symbol").toString();
            if (r < 0 || r >= size || c < 0 || c >= size) continue;

            if (humanSymbol.equals(sym)) {
                sigs5.add("5:" + extractCanonicalSignature(board, r, c, humanSymbol, aiSymbol, 2));
                sigs7.add("7:" + extractCanonicalSignature(board, r, c, humanSymbol, aiSymbol, 3));
            }
            board[r][c] = sym;
        }

        int totalHumanMoves = sigs5.size();
        int startIdx = Math.max(0, totalHumanMoves - 6);
        int learnedCount = 0;

        for (int i = startIdx; i < totalHumanMoves; i++) {
            int distFromEnd = totalHumanMoves - 1 - i;
            // Nước kết liễu & nước tạo fork nhận trọng số lớn ngay lập tức
            int gain5 = distFromEnd == 0 ? 5 : distFromEnd <= 2 ? 3 : 2;
            int gain7 = distFromEnd == 0 ? 6 : distFromEnd <= 2 ? 4 : 2;

            persistLesson(sigs5.get(i), gain5);
            persistLesson(sigs7.get(i), gain7);
            learnedCount++;
        }
        return learnedCount;
    }

    private void persistLesson(String sig, int weightGain) {
        int newWeight = learnedPatterns.merge(sig, weightGain, (oldVal, g) -> Math.min(20, oldVal + g));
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

    public AiMoveResult computeUltimateMove(
            String[][] board,
            String aiSymbol,
            String humanSymbol,
            boolean blockTwoEnds
    ) {
        int size = board.length;
        int stoneCount = countStones(board);

        // Khai cuộc kiểu cao thủ: chiếm trung tâm hoặc đánh chéo sát quân đối thủ
        if (stoneCount == 0) {
            int mid = size / 2;
            return new AiMoveResult(mid, mid, null, 1, 1, learnedPatterns.size());
        }
        if (stoneCount == 1) {
            int[] opening = computeProOpeningResponse(board, size, humanSymbol);
            return new AiMoveResult(opening[0], opening[1], opening, 1, 4, learnedPatterns.size());
        }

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
                lossStreakBias.updateAndGet(v -> Math.max(0, v - 1));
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

        // 3. Tấn công chuỗi chiếu 4 liên hoàn (VCF) để kết liễu không thể đỡ
        int[] vcfWin = stoneCount >= 5
                ? findVcfMove(board, aiSymbol, humanSymbol, blockTwoEnds, 8, deadline)
                : null;
        if (vcfWin != null) {
            return new AiMoveResult(vcfWin[0], vcfWin[1], predictedHuman, 8, 160, learnedPatterns.size());
        }

        // 4. Đánh thế tấn công áp đảo (Live-4 / Fork 4-3 / Đôi 3) hoặc chặn đứng đòn nguy hiểm của người chơi
        int[] urgent = findUrgentTacticalMove(board, candidates, aiSymbol, humanSymbol, blockTwoEnds);
        if (urgent != null) {
            return new AiMoveResult(urgent[0], urgent[1], predictedHuman, 2, candidates.size(), learnedPatterns.size());
        }

        // 5. Phát hiện sớm nếu người chơi đang chuẩn bị chuỗi VCF
        int[] humanVcfThreat = stoneCount >= 5
                ? findVcfMove(board, humanSymbol, aiSymbol, blockTwoEnds, 6, deadline)
                : null;

        // 6. Iterative Deepening Alpha-Beta + Zobrist + Kinh nghiệm chuẩn hóa D4
        Map<Long, Integer> transposition = new HashMap<>(12288);
        long[] nodes = {0};
        long initialHash = computeInitialHash(board, aiSymbol);

        List<ScoredMove> topMoves = rankMoves(
                board, candidates, aiSymbol, humanSymbol, blockTwoEnds, predictedHuman, humanVcfThreat, 12
        );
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

    private int[] computeProOpeningResponse(String[][] board, int size, String humanSymbol) {
        int hr = size / 2;
        int hc = size / 2;
        for (int r = 0; r < size; r++) {
            for (int c = 0; c < size; c++) {
                if (humanSymbol.equals(board[r][c])) {
                    hr = r;
                    hc = c;
                    break;
                }
            }
        }
        int dr = hr >= size / 2 ? -1 : 1;
        int dc = hc >= size / 2 ? -1 : 1;
        int nr = Math.max(1, Math.min(size - 2, hr + dr));
        int nc = Math.max(1, Math.min(size - 2, hc + dc));
        if (board[nr][nc] == null) {
            return new int[]{nr, nc};
        }
        return new int[]{Math.min(size - 1, hr + 1), hc};
    }

    private int[] findUrgentTacticalMove(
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
            int def = analyzePointFull(board, c[0], c[1], humanSymbol, blockTwoEnds) + getLessonBonus(board, c[0], c[1], humanSymbol, aiSymbol);
            if (def > maxHumanThreat) {
                maxHumanThreat = def;
                worstHumanCell = c;
            }
        }

        // AI có Live-4 hoặc Fork thắng -> đánh luôn áp đảo!
        if (bestAiAttack >= 95_000) {
            return bestAiCell;
        }
        // Người chơi sắp tạo Live-4 / Fork 4-3 / Đôi 3 / bẫy từng thua -> bẻ gãy ngay!
        if (maxHumanThreat >= 45_000) {
            return worstHumanCell;
        }
        // Nếu AI tạo được Fork đôi 3 (>= 45k) mà người chơi chưa có Live-4 -> ra đòn rát ngay!
        if (bestAiAttack >= 45_000) {
            return bestAiCell;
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
                    + (int) (analyzePointFull(board, c[0], c[1], aiSymbol, blockTwoEnds) * 0.7)
                    + getLessonBonus(board, c[0], c[1], humanSymbol, aiSymbol);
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

        List<ScoredMove> forcingMoves = new ArrayList<>();
        for (int[] c : candidates) {
            int threat = analyzePointFull(board, c[0], c[1], attacker, blockTwoEnds);
            if (threat >= 8800) {
                forcingMoves.add(new ScoredMove(c[0], c[1], threat));
            }
        }
        forcingMoves.sort((a, b) -> Integer.compare(b.score, a.score));

        int limit = Math.min(5, forcingMoves.size());
        for (int i = 0; i < limit; i++) {
            if (System.currentTimeMillis() > deadline) break;
            ScoredMove m = forcingMoves.get(i);
            board[m.r][m.c] = attacker;
            if (gameLogicService.checkWin(board, m.r, m.c, attacker, blockTwoEnds) != null) {
                board[m.r][m.c] = null;
                return new int[]{m.r, m.c};
            }
            if (m.score >= 95_000) {
                board[m.r][m.c] = null;
                return new int[]{m.r, m.c};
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
                    board[m.r][m.c] = null;
                    return new int[]{m.r, m.c};
                }
            }
            board[m.r][m.c] = null;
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

        List<ScoredMove> ranked = rankMoves(board, candidates, aiSymbol, humanSymbol, blockTwoEnds, null, null, 8);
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

        if (transposition.size() < 150_000) {
            transposition.put(ttKey, best);
        }
        return best;
    }

    private int getLessonBonus(String[][] board, int r, int c, String humanSymbol, String aiSymbol) {
        if (learnedPatterns.isEmpty()) return 0;
        int bonus = 0;
        Integer w5 = learnedPatterns.get("5:" + extractCanonicalSignature(board, r, c, humanSymbol, aiSymbol, 2));
        if (w5 != null) bonus += Math.min(85_000, w5 * 14_000);
        Integer w7 = learnedPatterns.get("7:" + extractCanonicalSignature(board, r, c, humanSymbol, aiSymbol, 3));
        if (w7 != null) bonus += Math.min(110_000, w7 * 18_000);
        return bonus;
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
        double attackBias = 1.24 + (lossStreakBias.get() * 0.03); // Càng thua càng đánh rát hơn
        List<ScoredMove> list = new ArrayList<>(candidates.size());
        for (int[] c : candidates) {
            int attack = analyzePointFull(board, c[0], c[1], aiSymbol, blockTwoEnds);
            int defense = analyzePointFull(board, c[0], c[1], humanSymbol, blockTwoEnds);
            int predictBonus = (predictedHuman != null && predictedHuman[0] == c[0] && predictedHuman[1] == c[1]) ? 6500 : 0;
            int vcfBlockBonus = (humanVcfThreat != null && humanVcfThreat[0] == c[0] && humanVcfThreat[1] == c[1]) ? 80_000 : 0;
            int lessonBonus = getLessonBonus(board, c[0], c[1], humanSymbol, aiSymbol);
            int centerBias = Math.max(0, 14 - (Math.abs(c[0] - mid) + Math.abs(c[1] - mid)));
            int total = (int) (attack * attackBias) + defense + predictBonus + vcfBlockBonus + lessonBonus + centerBias;
            list.add(new ScoredMove(c[0], c[1], total));
        }
        list.sort((a, b) -> Integer.compare(b.score, a.score));
        return list.size() > limit ? list.subList(0, limit) : list;
    }

    /**
     * Sửa lỗi nghiêm trọng cũ: trước đây duyệt 16 ô đầu của HashSet (ngẫu nhiên).
     * Giờ chấm điểm & sắp xếp để đánh giá chính xác TOP 18 ô nóng nhất trên bàn!
     */
    private int evaluateBoard(String[][] board, String aiSymbol, String humanSymbol, boolean blockTwoEnds) {
        List<int[]> near = getCandidateMoves(board, 1);
        List<ScoredMove> hot = new ArrayList<>(near.size());
        for (int[] c : near) {
            int a = analyzePointFull(board, c[0], c[1], aiSymbol, blockTwoEnds);
            int d = analyzePointFull(board, c[0], c[1], humanSymbol, blockTwoEnds);
            hot.add(new ScoredMove(c[0], c[1], a + d));
        }
        hot.sort((x, y) -> Integer.compare(y.score, x.score));

        int limit = Math.min(18, hot.size());
        int score = 0;
        for (int i = 0; i < limit; i++) {
            ScoredMove m = hot.get(i);
            int a = analyzePointFull(board, m.r, m.c, aiSymbol, blockTwoEnds);
            int d = analyzePointFull(board, m.r, m.c, humanSymbol, blockTwoEnds);
            score += (int) (a * 0.48) - (int) (d * 0.56);
        }
        return score;
    }

    /**
     * Trích xuất mẫu hình cục bộ (2*radius+1)x(2*radius+1) và chuẩn hóa theo nhóm đối xứng D4
     * (4 phép xoay x 2 phép lật) để AI học 1 lần, nhận diện được ở MỌI hướng!
     */
    String extractCanonicalSignature(
            String[][] board,
            int row,
            int col,
            String humanSymbol,
            String aiSymbol,
            int radius
    ) {
        int size = board.length;
        int dim = 2 * radius + 1;
        char[][] grid = new char[dim][dim];
        for (int dr = -radius; dr <= radius; dr++) {
            for (int dc = -radius; dc <= radius; dc++) {
                int r = row + dr;
                int c = col + dc;
                char ch;
                if (r < 0 || r >= size || c < 0 || c >= size) ch = '#';
                else if (humanSymbol.equals(board[r][c])) ch = 'H';
                else if (aiSymbol.equals(board[r][c])) ch = 'A';
                else ch = '.';
                grid[dr + radius][dc + radius] = ch;
            }
        }

        String best = null;
        for (int sym = 0; sym < 8; sym++) {
            StringBuilder sb = new StringBuilder(dim * dim);
            for (int i = 0; i < dim; i++) {
                for (int j = 0; j < dim; j++) {
                    int ri = i;
                    int rj = j;
                    if (sym >= 4) rj = dim - 1 - rj; // mirror
                    int rot = sym % 4;
                    int ti = ri;
                    int tj = rj;
                    if (rot == 1) { ti = rj; tj = dim - 1 - ri; }
                    else if (rot == 2) { ti = dim - 1 - ri; tj = dim - 1 - rj; }
                    else if (rot == 3) { ti = dim - 1 - rj; tj = ri; }
                    sb.append(grid[ti][tj]);
                }
            }
            String candidate = sb.toString();
            if (best == null || candidate.compareTo(best) < 0) {
                best = candidate;
            }
        }
        return best;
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
                    score += 105_000;
                } else if (openEnds == 1) {
                    deadFours++;
                    score += 11_000;
                }
            } else if (count == 3) {
                if (jumpAfterForward >= 1 || jumpAfterBackward >= 1) {
                    deadFours++;
                    score += 10_500;
                } else if (openEnds == 2) {
                    liveThrees++;
                    score += 8_500;
                } else if (openEnds == 1) {
                    score += 580;
                }
            } else if (count == 2) {
                int maxJump = Math.max(jumpAfterForward, jumpAfterBackward);
                if (maxJump >= 2) {
                    deadFours++;
                    score += 9_800;
                } else if (maxJump == 1 && openEnds >= 1) {
                    liveThrees++;
                    score += 7_000;
                } else {
                    score += openEnds == 2 ? 340 : openEnds == 1 ? 65 : 0;
                }
            } else {
                int maxJump = Math.max(jumpAfterForward, jumpAfterBackward);
                if (maxJump >= 3) {
                    deadFours++;
                    score += 9_400;
                } else if (maxJump == 2 && openEnds >= 1) {
                    liveThrees++;
                    score += 6_500;
                } else {
                    score += openEnds == 2 ? 25 : 4;
                }
            }
        }

        if (liveFours > 0 || (deadFours >= 1 && liveThrees >= 1) || deadFours >= 2) {
            score += 92_000;
        } else if (liveThrees >= 2) {
            score += 58_000;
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
