package com.carogame.backend.service;

import com.carogame.backend.model.Room;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

@Service
public class RoomService {
    private static final long STALE_ROOM_MS = 30 * 60 * 1000L; // 30 phút

    private final Map<String, Room> rooms = new ConcurrentHashMap<>();

    @Autowired(required = false)
    private RoomTimerService roomTimerService;

    public Room createRoom(String playerName, int maxPlayers, int boardSize) {
        return createRoom(playerName, maxPlayers, boardSize, false, 60, null);
    }

    public Room createRoom(String playerName, int maxPlayers, int boardSize, boolean blockTwoEnds, int turnTimeSeconds) {
        return createRoom(playerName, maxPlayers, boardSize, blockTwoEnds, turnTimeSeconds, null);
    }

    public Room createRoom(
            String playerName,
            int maxPlayers,
            int boardSize,
            boolean blockTwoEnds,
            int turnTimeSeconds,
            String password
    ) {
        String cleanName = playerName == null ? "" : playerName.trim();
        if (cleanName.isEmpty()) {
            throw new IllegalArgumentException("Tên người chơi không được để trống!");
        }

        int validMaxPlayers = (maxPlayers == 3) ? 3 : 2;
        int validBoardSize = (boardSize == 20 || boardSize == 25) ? boardSize : 15;
        int validTurnTime = Math.max(15, Math.min(180, turnTimeSeconds > 0 ? turnTimeSeconds : 60));

        String roomId = UUID.randomUUID().toString().substring(0, 6).toUpperCase();
        Room room = new Room(roomId, validMaxPlayers, validBoardSize, blockTwoEnds, validTurnTime, password);
        room.setPlayerX(cleanName);

        rooms.put(roomId, room);
        return room;
    }

    public Room createAiRoom(
            String playerName,
            int boardSize,
            boolean blockTwoEnds,
            String difficulty,
            String playerSymbol
    ) {
        String cleanName = (playerName == null || playerName.trim().isEmpty()) ? "Người chơi" : playerName.trim();
        int validBoardSize = (boardSize == 20 || boardSize == 25) ? boardSize : 15;
        String diff = (difficulty == null || difficulty.isBlank()) ? "hard" : difficulty.trim().toLowerCase();
        String botName = "Caro Bot (" + diff.toUpperCase() + ")";

        String roomId = "AI" + UUID.randomUUID().toString().substring(0, 4).toUpperCase();
        Room room = new Room(roomId, 2, validBoardSize, blockTwoEnds, 120, null);
        room.setAiRoom(true);
        room.setAiDifficulty(diff);
        if ("O".equalsIgnoreCase(playerSymbol)) {
            room.setPlayerX(botName);
            room.setPlayerO(cleanName);
        } else {
            room.setPlayerX(cleanName);
            room.setPlayerO(botName);
        }

        rooms.put(roomId, room);
        return room;
    }

    public Room joinRoom(String roomId, String playerName) {
        return joinRoom(roomId, playerName, false, null);
    }

    public Room joinRoom(String roomId, String playerName, boolean asSpectator) {
        return joinRoom(roomId, playerName, asSpectator, null);
    }

    public Room joinRoom(String roomId, String playerName, boolean asSpectator, String password) {
        if (roomId == null || playerName == null || playerName.trim().isEmpty()) {
            throw new IllegalArgumentException("Thiếu mã phòng hoặc tên người chơi!");
        }
        String normalizedRoomId = roomId.trim().toUpperCase();
        String cleanName = playerName.trim();

        Room room = rooms.get(normalizedRoomId);
        if (room == null) {
            throw new IllegalArgumentException("Phòng không tồn tại hoặc đã kết thúc!");
        }

        synchronized (room) {
            room.touch();

            if (cleanName.equals(room.getPlayerX())
                    || cleanName.equals(room.getPlayerO())
                    || cleanName.equals(room.getPlayerY())) {
                return room;
            }

            if (room.isHasPassword() && !asSpectator) {
                String provided = password == null ? "" : password.trim();
                if (!room.getPassword().equals(provided)) {
                    throw new IllegalArgumentException("Mật khẩu phòng không chính xác!");
                }
            }

            if (asSpectator) {
                if (!room.getSpectators().contains(cleanName)) {
                    room.getSpectators().add(cleanName);
                }
                return room;
            }

            if (room.getPlayerX() == null) {
                room.setPlayerX(cleanName);
            } else if (room.getPlayerO() == null) {
                room.setPlayerO(cleanName);
            } else if (room.getMaxPlayers() == 3 && room.getPlayerY() == null) {
                room.setPlayerY(cleanName);
            } else {
                throw new IllegalStateException("Phòng đã đủ người chơi!");
            }
            return room;
        }
    }

    public Room quickMatch(String playerName) {
        String cleanName = playerName == null ? "" : playerName.trim();
        if (cleanName.isEmpty()) {
            throw new IllegalArgumentException("Tên người chơi không được để trống!");
        }

        for (Room candidate : rooms.values()) {
            synchronized (candidate) {
                if (!candidate.isGameOver()
                        && !candidate.isHasPassword()
                        && candidate.getMaxPlayers() == 2
                        && countActivePlayers(candidate) < 2
                        && !cleanName.equals(candidate.getPlayerX())) {
                    if (candidate.getPlayerX() == null) {
                        candidate.setPlayerX(cleanName);
                    } else if (candidate.getPlayerO() == null) {
                        candidate.setPlayerO(cleanName);
                    }
                    candidate.touch();
                    return candidate;
                }
            }
        }

        return createRoom(cleanName, 2, 15, false, 60, null);
    }

    public Room getRoom(String roomId) {
        if (roomId == null) return null;
        return rooms.get(roomId.trim().toUpperCase());
    }

    public List<Map<String, Object>> getPublicRooms() {
        return rooms.values().stream()
                .filter(r -> !r.isGameOver())
                .map(r -> {
                    int activePlayers = countActivePlayers(r);
                    return Map.<String, Object>ofEntries(
                            Map.entry("roomId", r.getRoomId()),
                            Map.entry("host", r.getPlayerX() != null ? r.getPlayerX() : "Ẩn danh"),
                            Map.entry("activePlayers", activePlayers),
                            Map.entry("maxPlayers", r.getMaxPlayers()),
                            Map.entry("boardSize", r.getBoardSize()),
                            Map.entry("blockTwoEnds", r.isBlockTwoEnds()),
                            Map.entry("turnTimeSeconds", r.getTurnTimeSeconds()),
                            Map.entry("hasPassword", r.isHasPassword()),
                            Map.entry("spectators", r.getSpectators().size()),
                            Map.entry("aiRoom", r.isAiRoom()),
                            Map.entry("aiDifficulty", r.getAiDifficulty() != null ? r.getAiDifficulty() : ""),
                            Map.entry("status", (r.isAiRoom() || activePlayers >= r.getMaxPlayers()) ? "PLAYING" : "WAITING")
                    );
                })
                .collect(Collectors.toList());
    }

    public Room leaveRoom(String roomId, String playerName) {
        if (roomId == null) return null;
        String normalizedRoomId = roomId.trim().toUpperCase();
        Room room = rooms.get(normalizedRoomId);
        if (room == null || playerName == null) return null;

        synchronized (room) {
            if (room.getSpectators().remove(playerName)) {
                return room;
            }

            boolean wasPlayer = false;
            if (playerName.equals(room.getPlayerX())) {
                room.setPlayerX(null);
                wasPlayer = true;
            } else if (playerName.equals(room.getPlayerO())) {
                room.setPlayerO(null);
                wasPlayer = true;
            } else if (playerName.equals(room.getPlayerY())) {
                room.setPlayerY(null);
                wasPlayer = true;
            }

            if (!wasPlayer) {
                return room;
            }

            int activePlayers = countActivePlayers(room);
            if (activePlayers == 0) {
                rooms.remove(normalizedRoomId);
                if (roomTimerService != null) roomTimerService.cancelTimer(normalizedRoomId);
                return null;
            }

            if (activePlayers < 2) {
                room.setGameOver(true);
                room.setWinner("CANCELLED");
                rooms.remove(normalizedRoomId);
                if (roomTimerService != null) roomTimerService.cancelTimer(normalizedRoomId);
            }

            return room;
        }
    }

    @Scheduled(fixedRate = 300_000)
    public void cleanupStaleRooms() {
        long cutoff = System.currentTimeMillis() - STALE_ROOM_MS;
        rooms.entrySet().removeIf(entry -> {
            if (entry.getValue().getLastActivityEpochMs() < cutoff) {
                if (roomTimerService != null) roomTimerService.cancelTimer(entry.getKey());
                return true;
            }
            return false;
        });
    }

    public int countActivePlayers(Room room) {
        int count = 0;
        if (room.getPlayerX() != null) count++;
        if (room.getPlayerO() != null) count++;
        if (room.getMaxPlayers() == 3 && room.getPlayerY() != null) count++;
        return count;
    }
}
