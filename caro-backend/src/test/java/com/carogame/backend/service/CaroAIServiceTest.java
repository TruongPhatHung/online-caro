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
}
