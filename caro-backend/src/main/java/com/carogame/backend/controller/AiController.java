package com.carogame.backend.controller;

import com.carogame.backend.service.CaroAIService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/ai")
@CrossOrigin(origins = "*")
public class AiController {

    @Autowired
    private CaroAIService caroAIService;

    @PostMapping("/move")
    public ResponseEntity<?> getUltimateMove(@RequestBody Map<String, Object> payload) {
        @SuppressWarnings("unchecked")
        List<List<String>> rawBoard = (List<List<String>>) payload.get("board");
        if (rawBoard == null || rawBoard.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Bàn cờ không hợp lệ"));
        }

        int size = rawBoard.size();
        String[][] board = new String[size][size];
        for (int r = 0; r < size; r++) {
            List<String> row = rawBoard.get(r);
            for (int c = 0; c < size; c++) {
                board[r][c] = row.get(c);
            }
        }

        String aiSymbol = payload.getOrDefault("aiSymbol", "O").toString();
        String humanSymbol = payload.getOrDefault("humanSymbol", "X").toString();
        boolean blockTwoEnds = Boolean.TRUE.equals(payload.get("blockTwoEnds"));

        CaroAIService.AiMoveResult result = caroAIService.computeUltimateMove(
                board,
                aiSymbol,
                humanSymbol,
                blockTwoEnds
        );

        return ResponseEntity.ok(Map.of(
                "row", result.row(),
                "col", result.col(),
                "predictedHumanMove", result.predictedHumanMove() != null ? result.predictedHumanMove() : new int[0],
                "searchDepth", result.searchDepth(),
                "nodesEvaluated", result.nodesEvaluated(),
                "learnedLessons", result.learnedLessons()
        ));
    }

    @PostMapping("/learn")
    @SuppressWarnings("unchecked")
    public ResponseEntity<?> learnFromLoss(@RequestBody Map<String, Object> payload) {
        int boardSize = ((Number) payload.getOrDefault("boardSize", 15)).intValue();
        List<Map<String, Object>> moveHistory = (List<Map<String, Object>>) payload.get("moveHistory");
        String aiSymbol = payload.getOrDefault("aiSymbol", "O").toString();
        String humanSymbol = payload.getOrDefault("humanSymbol", "X").toString();

        int learned = caroAIService.learnFromLoss(boardSize, moveHistory, aiSymbol, humanSymbol);
        return ResponseEntity.ok(Map.of(
                "learned", learned,
                "totalLessons", caroAIService.getLearnedLessonCount()
        ));
    }

    @GetMapping("/lessons-count")
    public Map<String, Integer> getLessonsCount() {
        return Map.of("totalLessons", caroAIService.getLearnedLessonCount());
    }
}
