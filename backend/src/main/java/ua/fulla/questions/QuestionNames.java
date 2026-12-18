package ua.fulla.questions;

import java.util.Locale;

/** How a buyer is named to a brand and in the public Q&A: never the full name, e-mail or phone. */
final class QuestionNames {

    private QuestionNames() {}

    /**
     * «Олена Коваль» → «Олена К.», «Олена» → «Олена», nothing → null (the frontend shows
     * «Покупець»). Only letters start the initial: «Олена 123» → «Олена».
     */
    static String shortName(String displayName) {
        if (displayName == null || displayName.isBlank()) {
            return null;
        }
        String[] words = displayName.strip().split("\\s+");
        String first = words[0];
        if (words.length > 1) {
            int initial = words[1].codePointAt(0);
            if (Character.isLetter(initial)) {
                return first + " " + new String(Character.toChars(initial)).toUpperCase(Locale.ROOT) + ".";
            }
        }
        return first;
    }
}
