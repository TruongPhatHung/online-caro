package com.carogame.backend.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.*;

class CaroAIServiceTest {

    private CaroAIService aiService;

    @BeforeEach
    void setup() {
        aiService = new CaroAIService();
        ReflectionTestUtils.setField(aiService, "gameLogicService", new GameLogicService());
    }

    @Test
    void takesWinningMoveImmediately() {
        String[][] board = new String[15][15];
        for (int c = 4; c <= 7; c++) {
            board[7][c] = "O";
        }
        CaroAIService.AiMoveResult move = aiService.computeUltimateMove(board, "O", "X", false);
        assertEquals(7, move.row());
        assertTrue(move.col() == 3 || move.col() == 8);
    }

    @Test
    void blocksHumanOpenThreeAndPredictsThreat() {
        String[][] board = new String[15][15];
        board[7][6] = "X";
        board[7][7] = "X";
        board[7][8] = "X";

        CaroAIService.AiMoveResult move = aiService.computeUltimateMove(board, "O", "X", false);
        assertEquals(7, move.row());
        assertTrue(move.col() == 5 || move.col() == 9);
        assertNotNull(move.predictedHumanMove());
    }

    @Test
    void detectsJumpFourThreatToWin() {
        String[][] board = new String[15][15];
        // O O _ O O -> đánh vào (7,7) thắng ngay
        board[7][5] = "O";
        board[7][6] = "O";
        board[7][8] = "O";
        board[7][9] = "O";

        CaroAIService.AiMoveResult move = aiService.computeUltimateMove(board, "O", "X", false);
        assertEquals(7, move.row());
        assertEquals(7, move.col());
    }

    @Test
    void learnsFromLostMatchToImproveFutureDefense() {
        java.util.List<java.util.Map<String, Object>> history = java.util.List.of(
                java.util.Map.of("row", 7, "col", 7, "symbol", "X"),
                java.util.Map.of("row", 8, "col", 8, "symbol", "O"),
                java.util.Map.of("row", 7, "col", 8, "symbol", "X"),
                java.util.Map.of("row", 8, "col", 7, "symbol", "O"),
                java.util.Map.of("row", 7, "col", 9, "symbol", "X"),
                java.util.Map.of("row", 8, "col", 9, "symbol", "O"),
                java.util.Map.of("row", 7, "col", 10, "symbol", "X")
        );

        int learned = aiService.learnFromLoss(15, history, "O", "X");
        assertTrue(learned >= 1);
        assertTrue(aiService.getLearnedLessonCount() >= 2);
    }

    @Test
    void canonicalSignatureMatchesRotatedPatterns() {
        String[][] horizontal = new String[15][15];
        horizontal[7][6] = "X";
        horizontal[7][7] = "X";
        horizontal[7][8] = "X";

        String[][] vertical = new String[15][15];
        vertical[6][7] = "X";
        vertical[7][7] = "X";
        vertical[8][7] = "X";

        String sigH = aiService.extractCanonicalSignature(horizontal, 7, 9, "X", "O", 2);
        String sigV = aiService.extractCanonicalSignature(vertical, 9, 7, "X", "O", 2);
        assertEquals(sigH, sigV);
    }
}
