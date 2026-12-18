package ua.fulla.questions;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * {@code fulla.questions.*} (ADR-0035).
 *
 * @param maxQuestionsPerHour new questions per buyer and hour; above it → 429
 * @param maxMessagesPerHour  follow-up messages per buyer and hour; above it → 429
 * @param answerHours         an OPEN thread waiting longer than this is highlighted in the cabinet
 */
@ConfigurationProperties("fulla.questions")
record QuestionProperties(
        @DefaultValue("5") int maxQuestionsPerHour,
        @DefaultValue("30") int maxMessagesPerHour,
        @DefaultValue("24") int answerHours) {}
