/**
 * «Запитати бренд» (ADR-0035): the requests (all through api/client.ts) and their TanStack Query
 * keys, for the card (the public Q&A, the question dialog), «Мої питання», the brand cabinet and
 * the administrator's «Скарги на питання».
 */
import { apiGet, apiPost, apiPut } from "../../api/client";
import type {
  AskQuestionRequest,
  BrandQuestionCounts,
  BrandQuestionFilter,
  ProductQaPage,
  QuestionReport,
  QuestionReportAction,
  QuestionReportStatus,
  QuestionSummary,
  QuestionThread,
} from "../../api/types";

/** The longest message (the server's limit). */
export const QUESTION_TEXT_MAX = 1000;

const id = (value: string) => encodeURIComponent(value);

/* ---------- Everyone ---------- */

export const productQaKey = (productId: string) =>
  ["product-qa", productId] as const;

export function getProductQa(productId: string): Promise<ProductQaPage> {
  return apiGet<ProductQaPage>(`/api/products/${id(productId)}/qa`);
}

/* ---------- The buyer ---------- */

export const myQuestionsKey = ["my-questions"] as const;
export const myQuestionKey = (questionId: string) =>
  ["my-questions", "one", questionId] as const;
export const myQuestionsUnreadKey = ["my-questions", "unread"] as const;

export function askQuestion(body: AskQuestionRequest): Promise<QuestionThread> {
  return apiPost<QuestionThread>("/api/questions", body);
}

export function getMyQuestions(): Promise<QuestionSummary[]> {
  return apiGet<QuestionSummary[]>("/api/questions");
}

export function getMyQuestion(questionId: string): Promise<QuestionThread> {
  return apiGet<QuestionThread>(`/api/questions/${id(questionId)}`);
}

export function getMyQuestionsUnread(): Promise<{ count: number }> {
  return apiGet<{ count: number }>("/api/questions/unread-count");
}

export function writeMyQuestion(
  questionId: string,
  text: string,
): Promise<QuestionThread> {
  return apiPost<QuestionThread>(`/api/questions/${id(questionId)}/messages`, {
    text,
  });
}

export function reportAsBuyer(messageId: string): Promise<void> {
  return apiPost<void>(`/api/questions/messages/${id(messageId)}/report`, {});
}

/* ---------- The brand ---------- */

export const brandQuestionsKey = ["brand", "questions"] as const;
export const brandQuestionsListKey = (filter: BrandQuestionFilter) =>
  ["brand", "questions", "list", filter] as const;
export const brandQuestionKey = (questionId: string) =>
  ["brand", "questions", "one", questionId] as const;
export const brandQuestionCountsKey = ["brand", "questions", "counts"] as const;

export function getBrandQuestions(
  filter: BrandQuestionFilter,
): Promise<QuestionSummary[]> {
  return apiGet<QuestionSummary[]>(
    `/api/cabinet/questions?${new URLSearchParams({ filter }).toString()}`,
  );
}

export function getBrandQuestionCounts(): Promise<BrandQuestionCounts> {
  return apiGet<BrandQuestionCounts>("/api/cabinet/questions/counts");
}

export function getBrandQuestion(questionId: string): Promise<QuestionThread> {
  return apiGet<QuestionThread>(`/api/cabinet/questions/${id(questionId)}`);
}

export function answerQuestion(
  questionId: string,
  text: string,
): Promise<QuestionThread> {
  return apiPost<QuestionThread>(
    `/api/cabinet/questions/${id(questionId)}/messages`,
    { text },
  );
}

export function closeQuestion(questionId: string): Promise<QuestionThread> {
  return apiPost<QuestionThread>(
    `/api/cabinet/questions/${id(questionId)}/close`,
  );
}

export function setQuestionPublic(
  questionId: string,
  isPublic: boolean,
): Promise<QuestionThread> {
  return apiPut<QuestionThread>(
    `/api/cabinet/questions/${id(questionId)}/public`,
    { isPublic },
  );
}

export function reportAsBrand(messageId: string): Promise<void> {
  return apiPost<void>(
    `/api/cabinet/questions/messages/${id(messageId)}/report`,
    {},
  );
}

/* ---------- The administrator ---------- */

export const adminQuestionReportsKey = ["admin-question-reports"] as const;

export function getQuestionReports(
  status: QuestionReportStatus,
): Promise<QuestionReport[]> {
  return apiGet<QuestionReport[]>(
    `/api/admin/question-reports?${new URLSearchParams({ status }).toString()}`,
  );
}

export function resolveQuestionReport(
  reportId: string,
  action: QuestionReportAction,
): Promise<void> {
  return apiPost<void>(`/api/admin/question-reports/${id(reportId)}/resolve`, {
    action,
  });
}
