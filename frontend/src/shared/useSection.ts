import { useCallback, useEffect } from "react";
import { useSearchParams } from "react-router";
import { GENDER_PARAM } from "./filterLinks";
import {
  rememberedSection,
  saveSectionChoice,
  sectionInUrl,
  useSectionChoice,
  withSection,
  type Section,
  type SectionChoice,
} from "./genders";

/**
 * The section of the page (?gender=) and the buyer's remembered choice. With
 * `applyRemembered`, a page opened without ?gender= opens in the remembered section (the URL
 * gets it, replacing the entry). `select` changes the section and remembers the choice; null =
 * all cards, remembered as «Все».
 */
export function useSection({ applyRemembered }: { applyRemembered: boolean }): {
  section: Section | null;
  choice: SectionChoice | null;
  select: (section: Section | null) => void;
} {
  const [params, setParams] = useSearchParams();
  const choice = useSectionChoice();
  const section = sectionInUrl(params);
  const remembered = rememberedSection(choice);
  const missing = !params.has(GENDER_PARAM);
  useEffect(() => {
    if (applyRemembered && missing && remembered !== null) {
      // Only the section is added: the categories of a link («/?category=dresses») stay.
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          next.set(GENDER_PARAM, remembered);
          return next;
        },
        { replace: true },
      );
    }
  }, [applyRemembered, missing, remembered, setParams]);
  const select = useCallback(
    (next: Section | null) => {
      saveSectionChoice(next ?? "all");
      setParams((current) => withSection(current, next));
    },
    [setParams],
  );
  return { section, choice, select };
}
