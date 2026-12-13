package com.carogame.backend.entity;

import jakarta.persistence.*;
import lombok.Data;
import java.time.LocalDateTime;

@Entity
@Data
public class AiLesson {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(unique = true, nullable = false, length = 128)
    private String patternSignature;

    private int dangerWeight = 1;
    private LocalDateTime updatedAt = LocalDateTime.now();
}
