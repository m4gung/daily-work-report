import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ReportHistoryPage } from "./ReportHistoryPage";

describe("ReportHistoryPage", () => {
  it("filters reports by status and triggers open action", () => {
    const onOpenReport = vi.fn().mockResolvedValue(undefined);
    render(
      <ReportHistoryPage
        isLoading={false}
        onOpenReport={onOpenReport}
        onDuplicateReport={vi.fn()}
        onDeleteReport={vi.fn()}
        reports={[
          {
            id: "r1",
            title: "Daily Report Dec 13",
            periodId: null,
            templateId: "tpl-daily",
            status: "generated",
            generatedContentJson: null,
            editedContentJson: null,
            language: "id",
            style: "formal",
            createdAt: "2026-12-13T10:00:00Z",
            updatedAt: "2026-12-13T10:00:00Z",
            sections: [],
            activities: [],
          },
          {
            id: "r2",
            title: "Sprint Summary",
            periodId: null,
            templateId: "tpl-management",
            status: "ready_to_send",
            generatedContentJson: null,
            editedContentJson: null,
            language: "en",
            style: "formal",
            createdAt: "2026-12-12T10:00:00Z",
            updatedAt: "2026-12-12T10:00:00Z",
            sections: [],
            activities: [],
          },
        ]}
      />,
    );

    expect(screen.getByText("Daily Report Dec 13")).toBeInTheDocument();
    expect(screen.getByText("Sprint Summary")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "ready to send" }));
    expect(screen.queryByText("Daily Report Dec 13")).not.toBeInTheDocument();
    expect(screen.getByText("Sprint Summary")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /open/i }));
    expect(onOpenReport).toHaveBeenCalledWith("r2");
  });
});
