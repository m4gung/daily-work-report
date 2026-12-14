import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WebAutomationPage } from "./WebAutomationPage";

describe("WebAutomationPage", () => {
  it("requires confirmation dialog before executing auto_submit profile", () => {
    const onRunAutomation = vi.fn();
    render(
      <WebAutomationPage
        profiles={[
          {
            id: "wp-1",
            name: "HR Daily Portal",
            targetUrl: "https://hr.example.com/report",
            browserProfileKey: "hr-portal",
            submitMode: "auto_submit",
            submitSelector: "#submit-btn",
            loginCheckSelector: null,
            isEnabled: true,
            hasLoginCredentials: false,
            loginUsername: null,
            mappings: [
              {
                id: "m1",
                profileId: "wp-1",
                sourceField: "report.full_text",
                targetSelector: "#body",
                actionType: "fill",
                staticValue: null,
                sortOrder: 0,
              },
            ],
            createdAt: "2026-12-13T10:00:00Z",
            updatedAt: "2026-12-13T10:00:00Z",
          },
        ]}
        reports={[
          {
            id: "rep-1",
            title: "Daily Report Dec 13",
            periodId: null,
            templateId: null,
            status: "ready_to_send",
            generatedContentJson: null,
            editedContentJson: null,
            language: "id",
            style: "formal",
            createdAt: "2026-12-13T10:00:00Z",
            updatedAt: "2026-12-13T10:00:00Z",
            sections: [],
            activities: [],
          },
        ]}
        runs={[]}
        onSaveProfile={vi.fn()}
        onDeleteProfile={vi.fn()}
        onOpenBrowserPicker={vi.fn()}
        onRunAutomation={onRunAutomation}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /auto-fill & submit/i }));
    expect(screen.getByText("Confirm Auto-Submit")).toBeInTheDocument();
    expect(onRunAutomation).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /confirm & submit/i }));
    expect(onRunAutomation).toHaveBeenCalledWith({
      profileId: "wp-1",
      reportId: "rep-1",
      confirmed: true,
    });
  });
});
