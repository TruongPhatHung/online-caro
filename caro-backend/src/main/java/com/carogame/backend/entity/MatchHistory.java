package com.carogame.backend.entity;

import jakarta.persistence.*;
import lombok.Data;
import java.time.LocalDateTime;

@Entity
@Data
public class MatchHistory {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String roomId;
    private String playerX;
    private String playerO;
    private String playerY;
    private String winner;

    @Column(columnDefinition = "integer default 0")
    private Integer moveCount = 0;

    @Column(columnDefinition = "bigint default 0")
    private Long durationSeconds = 0L;

    private String mode;
    private LocalDateTime endTime;

    public int getMoveCount() {
        return moveCount != null ? moveCount : 0;
    }

    public long getDurationSeconds() {
        return durationSeconds != null ? durationSeconds : 0L;
    }
}
