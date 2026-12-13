package com.carogame.backend.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import lombok.Data;

@Entity
@Data
public class Player {
    @Id
    private String playerName;

    @Column(columnDefinition = "integer default 0")
    private Integer wins = 0;

    @Column(columnDefinition = "integer default 0")
    private Integer draws = 0;

    @Column(columnDefinition = "integer default 0")
    private Integer losses = 0;

    @Column(columnDefinition = "integer default 1000")
    private Integer elo = 1000;

    public int getWins() {
        return wins != null ? wins : 0;
    }

    public int getDraws() {
        return draws != null ? draws : 0;
    }

    public int getLosses() {
        return losses != null ? losses : 0;
    }

    public int getElo() {
        return elo != null ? elo : 1000;
    }
}
