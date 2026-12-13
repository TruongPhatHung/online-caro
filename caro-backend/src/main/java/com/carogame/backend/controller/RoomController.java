package com.carogame.backend.controller;

import com.carogame.backend.dto.CreateRoomRequest;
import com.carogame.backend.model.Room;
import com.carogame.backend.service.RoomService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/rooms")
@CrossOrigin(origins = "*")
public class RoomController {

    @Autowired
    private RoomService roomService;

    @Autowired
    private SimpMessagingTemplate messagingTemplate;

    @PostMapping("/create")
    public ResponseEntity<?> createRoom(@RequestBody CreateRoomRequest request) {
        try {
            Room room = roomService.createRoom(
                    request.getPlayerName(),
                    request.getMaxPlayers(),
                    request.getBoardSize(),
                    request.isBlockTwoEnds(),
                    request.getTurnTimeSeconds(),
                    request.getPassword()
            );
            return ResponseEntity.ok(room);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
    }

    @PostMapping("/create-ai")
    public ResponseEntity<?> createAiRoom(@RequestBody Map<String, Object> payload) {
        String playerName = payload.getOrDefault("playerName", "Người chơi").toString();
        int boardSize = ((Number) payload.getOrDefault("boardSize", 15)).intValue();
        boolean blockTwoEnds = Boolean.TRUE.equals(payload.get("blockTwoEnds"));
        String difficulty = payload.getOrDefault("difficulty", "hard").toString();
        String playerSymbol = payload.getOrDefault("playerSymbol", "X").toString();

        Room room = roomService.createAiRoom(playerName, boardSize, blockTwoEnds, difficulty, playerSymbol);
        return ResponseEntity.ok(room);
    }

    @PostMapping("/join")
    public ResponseEntity<?> joinRoom(@RequestBody Map<String, Object> payload) {
        try {
            String roomId = payload.get("roomId") != null ? payload.get("roomId").toString() : null;
            String playerName = payload.get("playerName") != null ? payload.get("playerName").toString() : null;
            String password = payload.get("password") != null ? payload.get("password").toString() : null;
            boolean asSpectator = Boolean.TRUE.equals(payload.get("spectator"));

            Room room = roomService.joinRoom(roomId, playerName, asSpectator, password);
            messagingTemplate.convertAndSend("/topic/room/" + room.getRoomId(), room);
            return ResponseEntity.ok(room);
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
    }

    @PostMapping("/quick-match")
    public ResponseEntity<?> quickMatch(@RequestBody Map<String, String> payload) {
        try {
            String playerName = payload.get("playerName");
            Room room = roomService.quickMatch(playerName);
            messagingTemplate.convertAndSend("/topic/room/" + room.getRoomId(), room);
            return ResponseEntity.ok(room);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
    }

    @GetMapping("/{roomId}")
    public ResponseEntity<?> getRoom(@PathVariable String roomId) {
        Room room = roomService.getRoom(roomId);
        if (room == null) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok(room);
    }

    @GetMapping("/list")
    public List<Map<String, Object>> listRooms() {
        return roomService.getPublicRooms();
    }
}
