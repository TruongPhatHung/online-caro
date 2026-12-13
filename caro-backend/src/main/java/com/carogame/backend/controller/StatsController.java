package com.carogame.backend.controller;

import com.carogame.backend.entity.MatchHistory;
import com.carogame.backend.entity.Player;
import com.carogame.backend.repository.MatchHistoryRepository;
import com.carogame.backend.repository.PlayerRepository;
import com.carogame.backend.service.GameHistoryService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/stats")
@CrossOrigin(origins = "*")
public class StatsController {

    @Autowired
    private PlayerRepository playerRepo;

    @Autowired
    private MatchHistoryRepository matchRepo;

    @Autowired
    private GameHistoryService gameHistoryService;

    @GetMapping("/leaderboard")
    public List<Player> getLeaderboard() {
        return playerRepo.findAll(
                PageRequest.of(0, 10, Sort.by(Sort.Order.desc("elo"), Sort.Order.desc("wins")))
        ).getContent();
    }

    @GetMapping("/history")
    public List<MatchHistory> getRecentHistory() {
        return matchRepo.findAll(
                PageRequest.of(0, 15, Sort.by(Sort.Direction.DESC, "endTime"))
        ).getContent();
    }

    @GetMapping("/summary")
    public Map<String, Object> getSummary() {
        List<Player> players = playerRepo.findAll(Sort.by(Sort.Order.desc("elo")));
        long totalMatches = matchRepo.count();
        long totalPlayers = players.size();
        int topElo = players.isEmpty() ? 1000 : players.get(0).getElo();
        String topPlayer = players.isEmpty() ? "-" : players.get(0).getPlayerName();

        long totalAiMatches = matchRepo.findAll().stream()
                .filter(m -> "AI".equalsIgnoreCase(m.getMode()))
                .count();

        int totalWins = players.stream().mapToInt(Player::getWins).sum();
        int totalGames = players.stream().mapToInt(p -> p.getWins() + p.getDraws() + p.getLosses()).sum();
        int avgWinRate = totalGames > 0 ? Math.round((totalWins * 100f) / totalGames) : 0;

        return Map.of(
                "totalMatches", totalMatches,
                "totalAiMatches", totalAiMatches,
                "totalPlayers", totalPlayers,
                "topElo", topElo,
                "topPlayer", topPlayer,
                "avgWinRate", avgWinRate
        );
    }

    @GetMapping("/ai-stats")
    public Map<String, Object> getAiStats() {
        List<MatchHistory> aiMatches = matchRepo.findAll().stream()
                .filter(m -> "AI".equalsIgnoreCase(m.getMode()))
                .toList();

        Map<String, String> labels = new LinkedHashMap<>();
        labels.put("easy", "Dễ");
        labels.put("medium", "Trung bình");
        labels.put("hard", "Khó");
        labels.put("ultimate", "Siêu Cấp Pro");

        Map<String, int[]> counts = new LinkedHashMap<>();
        labels.keySet().forEach(k -> counts.put(k, new int[3])); // [wins, draws, losses]

        for (MatchHistory m : aiMatches) {
            String roomId = m.getRoomId() == null ? "" : m.getRoomId().toLowerCase();
            String level = "hard";
            if (roomId.contains("easy")) level = "easy";
            else if (roomId.contains("medium")) level = "medium";
            else if (roomId.contains("ultimate")) level = "ultimate";

            int[] arr = counts.get(level);
            String winner = m.getWinner() == null ? "" : m.getWinner();
            if ("DRAW".equalsIgnoreCase(winner)) {
                arr[1]++;
            } else if (winner.startsWith("Bot")) {
                arr[2]++;
            } else {
                arr[0]++;
            }
        }

        List<Map<String, Object>> breakdown = labels.entrySet().stream().map(e -> {
            int[] arr = counts.get(e.getKey());
            int total = arr[0] + arr[1] + arr[2];
            int winRate = total > 0 ? Math.round((arr[0] * 100f) / total) : 0;
            return Map.<String, Object>of(
                    "level", e.getKey(),
                    "name", e.getValue(),
                    "Thắng", arr[0],
                    "Hòa", arr[1],
                    "Thua", arr[2],
                    "total", total,
                    "winRate", winRate
            );
        }).toList();

        int totalWins = counts.values().stream().mapToInt(a -> a[0]).sum();
        int totalDraws = counts.values().stream().mapToInt(a -> a[1]).sum();
        int totalLosses = counts.values().stream().mapToInt(a -> a[2]).sum();
        int total = totalWins + totalDraws + totalLosses;
        int overallWinRate = total > 0 ? Math.round((totalWins * 100f) / total) : 0;

        // Tính chỉ số Radar ROG so sánh trực tiếp Người chơi vs AI từ các trận AI
        int aiWinRate = total > 0 ? Math.round((totalLosses * 100f) / total) : 0;
        int playerReadRate = total > 0 ? Math.round(((totalWins + totalDraws) * 100f) / total) : 0;
        int aiReadRate = total > 0 ? Math.round(((totalLosses + totalDraws) * 100f) / total) : 0;

        double avgMoves = aiMatches.stream().mapToInt(MatchHistory::getMoveCount).filter(m -> m > 0).average().orElse(25.0);
        double avgDuration = aiMatches.stream().mapToLong(MatchHistory::getDurationSeconds).filter(d -> d > 0).average().orElse(60.0);
        double secPerMove = avgMoves > 0 ? avgDuration / avgMoves : 3.0;
        int playerPace = total > 0 ? Math.max(20, Math.min(100, (int) Math.round(100 - secPerMove * 8))) : 0;
        int aiPace = total > 0 ? 94 : 0;

        int[] hardArr = counts.get("hard");
        int[] ultArr = counts.get("ultimate");
        int proTotal = hardArr[0] + hardArr[1] + hardArr[2] + ultArr[0] + ultArr[1] + ultArr[2];
        int playerClutch = proTotal > 0 ? Math.round(((hardArr[0] + ultArr[0]) * 100f) / proTotal) : 0;
        int aiClutch = proTotal > 0 ? Math.round(((hardArr[2] + ultArr[2]) * 100f) / proTotal) : 0;

        int playerVision = total > 0 ? Math.min(100, Math.round(overallWinRate * 0.6f + playerClutch * 0.4f + (avgMoves < 26 ? 12 : 4))) : 0;
        int aiVision = total > 0 ? Math.min(100, Math.round(aiWinRate * 0.6f + aiClutch * 0.4f + 10)) : 0;

        List<Map<String, Object>> radar = List.of(
                Map.of("metric", "Nhãn quan chiến thuật", "player", playerVision, "ai", aiVision),
                Map.of("metric", "Tỉ lệ đọc trận", "player", playerReadRate, "ai", aiReadRate),
                Map.of("metric", "Tốc độ ra đòn", "player", playerPace, "ai", aiPace),
                Map.of("metric", "Bản lĩnh đối đầu", "player", playerClutch, "ai", aiClutch),
                Map.of("metric", "Tỉ lệ thắng", "player", overallWinRate, "ai", aiWinRate)
        );

        return Map.of(
                "total", total,
                "wins", totalWins,
                "draws", totalDraws,
                "losses", totalLosses,
                "winRate", overallWinRate,
                "breakdown", breakdown,
                "radar", radar
        );
    }

    @PostMapping("/ai-match")
    public ResponseEntity<?> recordAiMatch(@RequestBody Map<String, Object> payload) {
        String playerName = payload.getOrDefault("playerName", "Player").toString();
        String aiLabel = payload.getOrDefault("aiLevel", "AI").toString();
        String winner = payload.getOrDefault("winner", "DRAW").toString();
        int moveCount = ((Number) payload.getOrDefault("moveCount", 0)).intValue();
        long durationSeconds = ((Number) payload.getOrDefault("durationSeconds", 0)).longValue();

        gameHistoryService.saveGameResult(
                "AI-" + aiLabel.toUpperCase(),
                playerName,
                "Bot (" + aiLabel + ")",
                null,
                winner,
                moveCount,
                durationSeconds,
                "AI"
        );
        return ResponseEntity.ok(Map.of("saved", true));
    }
}
