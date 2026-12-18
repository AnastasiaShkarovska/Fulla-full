import { describe, expect, it } from "vitest";
import { renderToString as render } from "react-dom/server";

const renderToString = (node: Parameters<typeof render>[0]) =>
  render(node).replaceAll("<!-- -->", "");
import type { QuestionReport } from "../../api/types";
import { QuestionReportCard, reportTabOf } from "./QuestionReportsPage";

function report(over: Partial<QuestionReport> = {}): QuestionReport {
  return {
    id: "r1",
    status: "OPEN",
    resolution: null,
    reporterType: "BUYER",
    reason: "Образа",
    createdAt: "2026-12-10T10:00:00Z",
    resolvedAt: null,
    message: {
      id: "m1",
      author: "BRAND",
      text: "<script>x</script> пишіть на +380501234567",
      hiddenAt: null,
      createdAt: "2026-12-10T09:00:00Z",
    },
    questionId: "q1",
    topic: "SIZE",
    productId: "p1",
    productName: "Светр",
    brandName: "Lileya",
    reportsCount: 2,
    ...over,
  };
}

describe("«Скарги на питання»", () => {
  it("shows the reported message as text with who reported it, and the decisions", () => {
    const html = renderToString(
      <QuestionReportCard
        report={report()}
        busy={false}
        onResolve={() => {}}
      />,
    );
    expect(html).toContain("Светр · Lileya");
    expect(html).toContain("Повідомлення бренду");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain("+380501234567");
    expect(html).toContain("Причина: Образа");
    expect(html).toContain("Скарг на це повідомлення: 2");
    expect(html).toContain("Приховати повідомлення");
    expect(html).toContain("Відхилити скаргу");
  });

  it("has no decision buttons for a resolved report", () => {
    const html = renderToString(
      <QuestionReportCard
        report={report({ status: "RESOLVED", resolution: "HIDDEN" })}
        busy={false}
        onResolve={() => {}}
      />,
    );
    expect(html).toContain("Повідомлення приховано");
    expect(html).not.toContain("Відхилити скаргу");
  });

  it("has the tabs «Нові» and «Розглянуті»", () => {
    expect(reportTabOf(null)).toBe("OPEN");
    expect(reportTabOf("RESOLVED")).toBe("RESOLVED");
    expect(reportTabOf("x")).toBe("OPEN");
  });
});
