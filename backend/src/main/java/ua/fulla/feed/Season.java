package ua.fulla.feed;

import java.time.LocalDate;
import java.time.Month;

/** The season of a date in Ukraine (ADR-0031 п. 4): December–February winter, and so on. */
enum Season {
    WINTER, SPRING, SUMMER, AUTUMN;

    static Season of(LocalDate date) {
        Month month = date.getMonth();
        return switch (month) {
            case DECEMBER, JANUARY, FEBRUARY -> WINTER;
            case MARCH, APRIL, MAY -> SPRING;
            case JUNE, JULY, AUGUST -> SUMMER;
            default -> AUTUMN;
        };
    }
}
