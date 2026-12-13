package com.carogame.backend.repository;

import com.carogame.backend.entity.AiLesson;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;

public interface AiLessonRepository extends JpaRepository<AiLesson, Long> {
    Optional<AiLesson> findByPatternSignature(String patternSignature);
}
