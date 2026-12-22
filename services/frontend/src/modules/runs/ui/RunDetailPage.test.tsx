import { describe, expect, it, beforeEach, vi } from "vitest";
import { fireEvent, render as renderPlain, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import RunDetailPage from "./RunDetailPage";

const mockSessionActionButtons = vi.fn();
const mockActivityTab = vi.fn();
const confirmMock = vi.hoisted(() => vi.fn());
const permissionMocks = vi.hoisted(() => ({
  has: vi.fn((_capability: string) => true),
  hasAny: vi.fn(() => true),
}));

const Address = () => {
  const { pathname, search } = useLocation();
  return <span data-testid="address">{pathname}{search}</span>;
};

const inApp = (page: React.ReactNode, address = "/runs/run-1") => (
  <MemoryRouter initialEntries={[address]}>
    <Routes>
      <Route path="/runs/:id" element={page} />
      <Route path="*" element={null} />
    </Routes>
    <Address />
  </MemoryRouter>
);
const render = (page: React.ReactNode, address?: string) => renderPlain(inApp(page, address));

vi.mock("@shared/services/confirmAction", () => ({ confirmAction: confirmMock }));

vi.mock("@/modules/security-ops/api", () => ({
  useRunDetailQuery: vi.fn(),
  useRunFindingsQuery: vi.fn(),
  useRunInventoryDiffQuery: vi.fn(),
  useRunComplianceReadinessQuery: vi.fn(),
  useRunCodeReviewQuery: vi.fn(),
  useRunPhasesQuery: vi.fn(),
  useRunHelpersQuery: vi.fn(),
  useComplianceReadinessQuery: vi.fn(() => ({ data: undefined })),
  useCancelRunMutation: vi.fn(),
  useApproveRunMutation: vi.fn(),
  useRejectRunMutation: vi.fn(),
  useRequestPlanFeedbackMutation: vi.fn(),
  useRequestCodeReviewFixMutation: vi.fn(),
}));

vi.mock("@modules/sessions", () => ({
  useSessionDetailsQuery: vi.fn(),
  useSessionArtifactsQuery: vi.fn(),
  useSessionArtifactContentQuery: vi.fn(),
  useSessionActions: vi.fn(),
  useSessionImages: () => () => null,
}));

vi.mock("./components/ActivityTab", () => ({
  ActivityTab: (props: Record<string, unknown>) => {
    mockActivityTab(props);
    return <div data-testid="activity-tab" />;
  },
}));

vi.mock("@shared/ui/TimeAgo", () => ({
  TimeAgo: ({ date }: { date: string | number | Date }) => (
    <span>{String(date)}</span>
  ),
}));

vi.mock("@modules/sessions/ui/SessionActionButtons", () => ({
  SessionActionButtons: (props: Record<string, unknown>) => {
    mockSessionActionButtons(props);
    return <div data-testid="session-action-buttons" />;
  },
}));

vi.mock("@shared/api", () => ({
  apiBaseUrl: "http://api.test",
  fetchApi: {
    get: vi.fn(),
  },
}));

vi.mock("@modules/permissions", () => ({
  useOrgPermissions: () => ({
    has: permissionMocks.has,
    hasAny: permissionMocks.hasAny,
  }),
}));

vi.mock("@shared/services/toastService", () => ({
  toastService: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

// The design system is NOT mocked — RunDetailPage is composition over the
// shared kit, so these tests render the real Button, ListNotice and friends.

const securityOpsApi = await import("@/modules/security-ops/api");
const sessionsApi = await import("@modules/sessions");

const mockRun = {
  id: "run-1",
  displayId: "#r1",
  status: "paused",
  pauseReason: "manual",
  interactionType: "none",
  goal: "Assess API auth flow",
  title: "Untitled assessment run",
  scopeId: "scope-1",
  scopeName: "Internal Scope",
  trigger: "manual",
  startedAt: "2026-03-19T00:00:00.000Z",
  sessionId: "session-executor",
  activeSessionId: "session-executor",
  plannerSessionId: "session-planner",
  executorSessionId: "session-executor",
  runnerName: "Private Runner",
  plan: "# Plan",
  awaitingPlanApproval: false,
};

describe("RunDetailPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    permissionMocks.has.mockReturnValue(true);
    permissionMocks.hasAny.mockReturnValue(true);

    vi.mocked(securityOpsApi.useRunDetailQuery).mockReturnValue({
      data: mockRun,
      isLoading: false,
    } as never);
    vi.mocked(securityOpsApi.useRunFindingsQuery).mockReturnValue({
      data: [],
    } as never);
    vi.mocked(securityOpsApi.useRunInventoryDiffQuery).mockReturnValue({
      data: { added: [], removed: [] },
    } as never);
    vi.mocked(securityOpsApi.useRunComplianceReadinessQuery).mockReturnValue({
      data: null,
    } as never);
    vi.mocked(securityOpsApi.useRunCodeReviewQuery).mockReturnValue({
      data: undefined,
    } as never);
    vi.mocked(securityOpsApi.useRunPhasesQuery).mockReturnValue({ data: undefined } as never);
    vi.mocked(securityOpsApi.useRunHelpersQuery).mockReturnValue({ data: undefined } as never);
    vi.mocked(securityOpsApi.useCancelRunMutation).mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
    } as never);
    vi.mocked(securityOpsApi.useApproveRunMutation).mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
    } as never);
    vi.mocked(securityOpsApi.useRejectRunMutation).mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
    } as never);
    vi.mocked(securityOpsApi.useRequestPlanFeedbackMutation).mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
    } as never);
    vi.mocked(securityOpsApi.useRequestCodeReviewFixMutation).mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
    } as never);

    vi.mocked(sessionsApi.useSessionDetailsQuery).mockReturnValue({
      data: {
        id: "session-executor",
        desiredExecution: "stopped",
        condition: "idle",
        status: "paused",
        pause_reason: "manual",
        interaction_type: "none",
        blocked_reason: "manual_pause",
        artifacts: [],
      },
    } as never);
    vi.mocked(sessionsApi.useSessionArtifactsQuery).mockReturnValue({
      data: undefined,
    } as never);
    vi.mocked(sessionsApi.useSessionArtifactContentQuery).mockReturnValue({
      data: undefined,
    } as never);
    vi.mocked(sessionsApi.useSessionActions).mockReturnValue({
      stopSession: vi.fn(),
      startSession: vi.fn(),
      isStopping: false,
      isStarting: false,
    } as never);

  });

  it("shows semantic session controls instead of planner approval buttons for manual pauses", () => {
    render(<RunDetailPage />);

    expect(screen.queryByRole("button", { name: /approve/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /ask for changes/i })).toBeNull();
    expect(screen.getByTestId("session-action-buttons")).toBeInTheDocument();
    expect(mockSessionActionButtons).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "paused",
        pauseReason: "manual",
        interactionType: "none",
      }),
    );
  });

  it("says where it runs, since when, and for which scope", () => {
    render(<RunDetailPage />);

    const facts = screen.getByRole("heading", { level: 1 }).closest("header")!;
    expect(within(facts).getByRole("link", { name: "Internal Scope" })).toHaveAttribute("href", "/scopes/scope-1");
    expect(facts).toHaveTextContent("On this computer");
    expect(facts).toHaveTextContent(/Started/);
    // Paused, it is not running for anything.
    expect(facts).not.toHaveTextContent(/Running for/);
    expect(screen.queryByText("CREDITS")).toBeNull();
    expect(screen.getByRole("tab", { name: /activity/i })).toBeInTheDocument();
    expect(screen.getByTestId("session-action-buttons")).toBeInTheDocument();
  });

  it("opens the tab that its address names, and keeps the address up to date", () => {
    render(<RunDetailPage />, "/runs/run-1?tab=activity");

    expect(screen.getByRole("tab", { name: "Activity" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("activity-tab")).toBeInTheDocument();
    expect(mockActivityTab).toHaveBeenCalledWith(expect.objectContaining({ runId: "run-1", isSettled: false }));

    fireEvent.click(screen.getByRole("tab", { name: "Plan" }));
    expect(screen.getByTestId("address")).toHaveTextContent("/runs/run-1?tab=plan");

    // The arrow keys move along the tabs.
    fireEvent.keyDown(screen.getByRole("tab", { name: "Plan" }), { key: "ArrowLeft" });
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveFocus();
    expect(screen.getByTestId("address")).toHaveTextContent(/run-1$/);
  });

  it("falls back to the overview when the address names a tab it does not have", () => {
    render(<RunDetailPage />, "/runs/run-1?tab=report");

    expect(screen.queryByRole("tab", { name: "Report" })).toBeNull();
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  });

  it("uses the shared blue Low severity color in the run summary", () => {
    vi.mocked(securityOpsApi.useRunFindingsQuery).mockReturnValue({
      data: [{ id: "finding-low", severity: "low" }],
    } as never);

    const { container } = render(<RunDetailPage />);

    const lowDot = container.querySelector(".bg-low");
    expect(lowDot).toBeInTheDocument();
    expect(container.querySelector(".bg-info")).toBeNull();
  });

  it('offers no report for a run that never produced one', () => {
    vi.mocked(securityOpsApi.useRunDetailQuery).mockReturnValue({
      data: { ...mockRun, status: 'failed' },
      isLoading: false,
    } as never);

    render(<RunDetailPage />);

    // A failed run has no deliverable, whatever partial markdown survived.
    expect(screen.queryByRole('button', { name: /read the report/i })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Report' })).toBeNull();
    expect(screen.getByText(/this assessment did not finish/i)).toBeInTheDocument();
  });

  it("falls back to run pause state when session details have not hydrated yet", () => {
    vi.mocked(sessionsApi.useSessionDetailsQuery).mockReturnValue({
      data: {
        id: "session-executor",
        artifacts: [],
      },
    } as never);

    render(<RunDetailPage />);

    expect(mockSessionActionButtons).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "paused",
        pauseReason: "manual",
        interactionType: "none",
      }),
    );
  });

  it("uses the executor session as the canonical parent even if the active session still points at planner state", () => {
    vi.mocked(securityOpsApi.useRunDetailQuery).mockReturnValue({
      data: {
        ...mockRun,
        status: "running",
        activeSessionId: "session-planner",
        sessionId: "session-planner",
        plannerSessionId: "session-planner",
        executorSessionId: "session-executor",
      },
      isLoading: false,
    } as never);

    render(<RunDetailPage />);

    expect(vi.mocked(sessionsApi.useSessionDetailsQuery)).toHaveBeenCalledWith(
      "session-executor",
      expect.objectContaining({
        refetchInterval: 5_000,
        staleTime: 0,
        refetchOnMount: "always",
      }),
    );
  });

  it("shows planner approval controls only for explicit plan approval state", () => {
    vi.mocked(securityOpsApi.useRunDetailQuery).mockReturnValue({
      data: {
        ...mockRun,
        status: "paused",
        pauseReason: "approval",
        interactionType: "plan_approval",
        executorSessionId: null,
        activeSessionId: "session-planner",
        sessionId: "session-planner",
        awaitingPlanApproval: true,
      },
      isLoading: false,
    } as never);
    vi.mocked(sessionsApi.useSessionDetailsQuery).mockReturnValue({
      data: {
        id: "session-planner",
        status: "paused",
        pause_reason: "approval",
        interaction_type: "none",
        blocked_reason: "awaiting_approval",
        artifacts: [],
      },
    } as never);

    render(<RunDetailPage />);

    expect(
      screen.getByRole("button", { name: /approve/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /ask for changes/i })).toBeInTheDocument();
    expect(screen.queryByTestId("session-action-buttons")).toBeNull();
  });

  describe("a plan that waits for a decision", () => {
    const awaiting = {
      ...mockRun,
      status: "paused",
      pauseReason: "approval",
      interactionType: "plan_approval",
      executorSessionId: null,
      activeSessionId: "session-planner",
      sessionId: "session-planner",
      awaitingPlanApproval: true,
    };
    const decide = { approve: vi.fn(), discard: vi.fn(), change: vi.fn() };
    beforeEach(() => {
      vi.mocked(securityOpsApi.useRunDetailQuery).mockReturnValue({ data: awaiting, isLoading: false } as never);
      vi.mocked(securityOpsApi.useApproveRunMutation).mockReturnValue({ mutate: decide.approve, isPending: false } as never);
      vi.mocked(securityOpsApi.useRejectRunMutation).mockReturnValue({ mutate: decide.discard, isPending: false } as never);
      vi.mocked(securityOpsApi.useRequestPlanFeedbackMutation).mockReturnValue({ mutate: decide.change, isPending: false } as never);
    });

    it("is discarded only after a question", async () => {
      confirmMock.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
      render(<RunDetailPage />);

      fireEvent.click(screen.getByRole("button", { name: "Discard" }));
      await waitFor(() => expect(confirmMock).toHaveBeenCalledTimes(1));
      expect(decide.discard).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: "Discard" }));
      await waitFor(() => expect(decide.discard).toHaveBeenCalledWith("run-1", expect.anything()));
    });

    it("can be read from the notice and sent back with what should change", () => {
      render(<RunDetailPage />);
      fireEvent.click(screen.getByRole("button", { name: "Read the plan" }));
      expect(screen.getByRole("tab", { name: "Plan" })).toHaveAttribute("aria-selected", "true");

      fireEvent.click(screen.getByRole("button", { name: "Ask for changes" }));
      expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
      fireEvent.change(screen.getByLabelText("What should be different?"), { target: { value: " Leave out /pay " } });
      fireEvent.click(screen.getByRole("button", { name: "Send" }));

      expect(decide.change).toHaveBeenCalledWith({ runId: "run-1", feedback: "Leave out /pay" }, expect.anything());
    });

    it("offers no decision to somebody who may not make it", () => {
      permissionMocks.has.mockImplementation((capability) => capability !== "org.run.approve");
      render(<RunDetailPage />);

      expect(screen.queryByRole("button", { name: /approve/i })).toBeNull();
      expect(screen.getByText("The plan waits for approval")).toBeInTheDocument();
    });
  });

  it("keeps plan approval controls visible even when the planner session itself is already completed", () => {
    vi.mocked(securityOpsApi.useRunDetailQuery).mockReturnValue({
      data: {
        ...mockRun,
        status: "paused",
        pauseReason: "approval",
        interactionType: "plan_approval",
        executorSessionId: null,
        activeSessionId: "session-planner",
        sessionId: "session-planner",
        awaitingPlanApproval: true,
      },
      isLoading: false,
    } as never);
    vi.mocked(sessionsApi.useSessionDetailsQuery).mockReturnValue({
      data: {
        id: "session-planner",
        status: "completed",
        pause_reason: null,
        interaction_type: "none",
        blocked_reason: null,
        artifacts: [],
      },
    } as never);

    render(<RunDetailPage />);

    expect(
      screen.getByRole("button", { name: /approve/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /ask for changes/i })).toBeInTheDocument();
    expect(screen.getByText("Plan to approve")).toBeInTheDocument();
    expect(screen.queryByText(/changing the plan/i)).toBeNull();
  });

  it("hides execution controls for a terminal cancelled run", () => {
    vi.mocked(securityOpsApi.useRunDetailQuery).mockReturnValue({
      data: {
        ...mockRun,
        status: "cancelled",
        pauseReason: "manual",
        interactionType: "none",
      },
      isLoading: false,
    } as never);
    vi.mocked(sessionsApi.useSessionDetailsQuery).mockReturnValue({
      data: {
        id: "session-executor",
        status: "paused",
        pause_reason: "manual",
        interaction_type: "none",
        blocked_reason: "aborted_by_user",
        artifacts: [],
      },
    } as never);

    render(<RunDetailPage />);

    expect(screen.queryByTestId("session-action-buttons")).toBeNull();
    expect(mockSessionActionButtons).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /cancel run/i })).toBeNull();
    // How the assessment ended counts, not in which state its session was left behind.
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
    expect(screen.queryByText(/^Stopped$/i)).toBeNull();
    expect(screen.getByRole("button", { name: "Open workbench" })).toBeInTheDocument();
  });

  it("surfaces system recovery on Run Detail as read-only progress", () => {
    vi.mocked(securityOpsApi.useRunDetailQuery).mockReturnValue({
      data: {
        ...mockRun,
        status: "paused",
        pauseReason: "system",
        interactionType: "none",
      },
      isLoading: false,
    } as never);
    vi.mocked(sessionsApi.useSessionDetailsQuery).mockReturnValue({
      data: {
        id: "session-executor",
        desiredExecution: "running",
        condition: "recovering",
        status: "paused",
        pause_reason: "system",
        interaction_type: "none",
        blocked_reason: "system_paused",
        blocked_meta: { code: "closeout_pending" },
        artifacts: [],
      },
    } as never);

    render(<RunDetailPage />);

    expect(screen.getByText(/recovering automatically/i)).toBeInTheDocument();
    expect(screen.getByText(/the report is still being finished/i)).toBeInTheDocument();
    expect(screen.getByText(/you do not have to do anything/i)).toBeInTheDocument();
    expect(screen.queryByText(/resume action/i)).toBeNull();
    expect(mockSessionActionButtons).toHaveBeenCalledWith(
      expect.objectContaining({
        desiredExecution: "running",
        condition: "recovering",
        status: "running",
        pauseReason: "system",
        blockedReason: "system_paused",
      }),
    );
  });

  it("follows the session for a moment after the assessment ended, then leaves it", () => {
    const finishedAt = (completedAt: string) => {
      vi.mocked(securityOpsApi.useRunDetailQuery).mockReturnValue({
        data: { ...mockRun, status: "completed", completedAt },
        isLoading: false,
      } as never);
      render(<RunDetailPage />);
      return vi.mocked(sessionsApi.useSessionDetailsQuery).mock.lastCall?.[1];
    };

    // The report arrives in the last moments.
    expect(finishedAt(new Date(Date.now() - 5_000).toISOString())).toMatchObject({ refetchInterval: 5_000 });
    expect(finishedAt(new Date(Date.now() - 3_600_000).toISOString())).toMatchObject({ refetchInterval: false });
  });

  it("stops run-detail polling as soon as the cached run becomes terminal", () => {
    render(<RunDetailPage />);

    const options = vi.mocked(securityOpsApi.useRunDetailQuery).mock.calls[0]?.[1];
    expect(typeof options?.refetchInterval).toBe("function");
    const interval = options?.refetchInterval as (query: unknown) => number | false;

    expect(interval({ state: { data: { status: "running" } } })).toBe(5_000);
    expect(interval({ state: { data: { status: "completed" } } })).toBe(false);
  });

  it("shows run-owned replan recovery when the session has no system block", () => {
    vi.mocked(securityOpsApi.useRunDetailQuery).mockReturnValue({
      data: {
        ...mockRun,
        status: "paused",
        pauseReason: "system",
        interactionType: "none",
      },
      isLoading: false,
    } as never);
    vi.mocked(sessionsApi.useSessionDetailsQuery).mockReturnValue({
      data: {
        id: "session-executor",
        status: "error",
        pause_reason: null,
        interaction_type: "none",
        blocked_reason: "error",
        blocked_meta: null,
        artifacts: [],
      },
    } as never);

    render(<RunDetailPage />);

    expect(screen.getByText(/recovering automatically/i)).toBeInTheDocument();
    expect(screen.getByText(/it was interrupted/i)).toBeInTheDocument();
    expect(screen.getByText(/you do not have to do anything/i)).toBeInTheDocument();
  });

  it("prefers active session state over a stale system-paused run row", () => {
    vi.mocked(securityOpsApi.useRunDetailQuery).mockReturnValue({
      data: {
        ...mockRun,
        status: "paused",
        pauseReason: "system",
        interactionType: "none",
      },
      isLoading: false,
    } as never);
    vi.mocked(sessionsApi.useSessionDetailsQuery).mockReturnValue({
      data: {
        id: "session-executor",
        status: "running",
        pause_reason: null,
        interaction_type: "none",
        blocked_reason: null,
        blocked_meta: null,
        artifacts: [],
      },
    } as never);

    render(<RunDetailPage />);

    // The real badge from the kit renders the word, not a testid the old local
    // mock invented.
    expect(screen.getAllByText(/^Running$/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/recovering automatically/i)).toBeNull();
    expect(mockSessionActionButtons).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "running",
        pauseReason: null,
        blockedReason: null,
      }),
    );
  });

  it("does not let legacy isProcessing override the canonical recovery condition", () => {
    vi.mocked(securityOpsApi.useRunDetailQuery).mockReturnValue({
      data: {
        ...mockRun,
        status: "paused",
        pauseReason: "system",
        interactionType: "none",
      },
      isLoading: false,
    } as never);
    vi.mocked(sessionsApi.useSessionDetailsQuery).mockReturnValue({
      data: {
        id: "session-executor",
        desiredExecution: "running",
        condition: "recovering",
        status: "paused",
        pause_reason: "system",
        interaction_type: "none",
        blocked_reason: "system_paused",
        blocked_meta: { code: "worker_interrupted" },
        isProcessing: true,
        artifacts: [],
      },
    } as never);

    render(<RunDetailPage />);

    // The canonical condition is presented directly; legacy isProcessing
    // cannot flatten recovery back into a generic Running badge.
    expect(screen.getAllByText(/^Recovering$/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/recovering automatically/i)).toBeInTheDocument();
    expect(mockSessionActionButtons).toHaveBeenCalledWith(
      expect.objectContaining({
        desiredExecution: "running",
        condition: "recovering",
        status: "running",
        pauseReason: "system",
        blockedReason: "system_paused",
      }),
    );
  });

  it("hides execution controls for a completed run's preserved session", () => {
    vi.mocked(securityOpsApi.useRunDetailQuery).mockReturnValue({
      data: {
        ...mockRun,
        status: "completed",
        pauseReason: null,
        interactionType: "none",
      },
      isLoading: false,
    } as never);
    vi.mocked(sessionsApi.useSessionDetailsQuery).mockReturnValue({
      data: {
        id: "session-executor",
        status: "paused",
        pause_reason: "manual",
        interaction_type: "none",
        blocked_reason: "manual_pause",
        artifacts: [],
      },
    } as never);

    render(<RunDetailPage />);

    expect(screen.queryByTestId("session-action-buttons")).toBeNull();
    expect(mockSessionActionButtons).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /cancel run/i })).toBeNull();
  });

  it("can transition from loading to loaded without changing hook order", () => {
    let isLoading = true;
    vi.mocked(securityOpsApi.useRunDetailQuery).mockImplementation(
      () =>
        ({
          data: isLoading
            ? undefined
            : {
                ...mockRun,
                status: "completed",
                pauseReason: null,
                interactionType: "none",
              },
          isLoading,
        }) as never,
    );

    const view = render(<RunDetailPage />);

    expect(screen.getByRole("status")).toHaveTextContent("Reading this assessment");

    isLoading = false;
    view.rerender(inApp(<RunDetailPage />));

    expect(screen.getByText(/untitled assessment/i)).toBeInTheDocument();
  });

  it("opens the report in its own tab and offers it as a PDF", async () => {
    vi.mocked(securityOpsApi.useRunDetailQuery).mockReturnValue({
      data: { ...mockRun, status: "completed", pauseReason: null },
      isLoading: false,
    } as never);
    vi.mocked(sessionsApi.useSessionDetailsQuery).mockReturnValue({
      data: { id: "session-executor", status: "completed", artifacts: [], report: "# Durable report" },
    } as never);

    render(<RunDetailPage />);
    fireEvent.click(screen.getByRole("button", { name: "Read the report" }));

    expect(screen.getByRole("tab", { name: "Report" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { name: "Durable report" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeInTheDocument();
    // The one who reads it needs no button that leads to it.
    expect(screen.queryByRole("button", { name: "Read the report" })).toBeNull();
  });

  it("does not expose raw session artifacts on the run overview", () => {
    vi.mocked(securityOpsApi.useRunDetailQuery).mockReturnValue({
      data: {
        ...mockRun,
        status: "completed",
        pauseReason: null,
        interactionType: "none",
      },
      isLoading: false,
    } as never);
    vi.mocked(sessionsApi.useSessionDetailsQuery).mockReturnValue({
      data: {
        id: "session-executor",
        status: "completed",
        artifacts: [],
        summary: "# Summary",
        report: "# Durable report",
      },
    } as never);
    vi.mocked(sessionsApi.useSessionArtifactsQuery).mockReturnValue({
      data: [
        {
          id: "a-report",
          originalName: "report.md",
          fileType: "md",
          filePath: "session-executor/report.md",
          sizeBytes: 100,
          createdAt: Date.now(),
        },
        {
          id: "a-context",
          originalName: ".artifacts/report/context.json",
          fileType: "json",
          filePath: "session-executor/.artifacts/report/context.json",
          sizeBytes: 200,
          createdAt: Date.now(),
        },
        {
          id: "a-scan",
          originalName: ".artifacts/broad/httpx.jsonl",
          fileType: "jsonl",
          filePath: "session-executor/.artifacts/broad/httpx.jsonl",
          sizeBytes: 300,
          createdAt: Date.now(),
        },
        {
          id: "a-browser-bundle",
          originalName: ".artifacts/browser/bundles/challenge-evidence-bundle.json",
          fileType: "json",
          filePath: "session-executor/.artifacts/browser/bundles/challenge-evidence-bundle.json",
          sizeBytes: 400,
          createdAt: Date.now(),
        },
        {
          id: "a-browser-shot",
          originalName: ".artifacts/browser/screenshots/login.png",
          fileType: "png",
          filePath: "session-executor/.artifacts/browser/screenshots/login.png",
          sizeBytes: 600,
          createdAt: Date.now(),
        },
        {
          id: "a-command",
          originalName: ".artifacts/shell-jobs/job-1/command.sh",
          fileType: "sh",
          filePath: "session-executor/.artifacts/shell-jobs/job-1/command.sh",
          sizeBytes: 40,
          createdAt: Date.now(),
        },
      ],
    } as never);

    render(<RunDetailPage />);

    expect(screen.getByRole("button", { name: "Read the report" })).not.toBeDisabled();
    expect(sessionsApi.useSessionArtifactsQuery).not.toHaveBeenCalled();
    expect(sessionsApi.useSessionArtifactContentQuery).not.toHaveBeenCalled();
    expect(screen.queryByText("Artifacts")).toBeNull();
    expect(screen.queryByText("Scanner outputs")).toBeNull();
    expect(screen.queryByText("Browser evidence")).toBeNull();
    expect(screen.queryByText("report.md")).toBeNull();
    expect(screen.queryByText(".artifacts/report/context.json")).toBeNull();
    expect(screen.queryByText(".artifacts/broad/httpx.jsonl")).toBeNull();
    expect(screen.queryByText(".artifacts/browser/bundles/challenge-evidence-bundle.json")).toBeNull();
    expect(screen.queryByText(".artifacts/browser/screenshots/login.png")).toBeNull();
    expect(screen.queryByText(".artifacts/shell-jobs/job-1/command.sh")).toBeNull();
  });
  it("lists who worked on it in a tab of its own, over all its phases", () => {
    vi.mocked(securityOpsApi.useRunPhasesQuery).mockReturnValue({
      data: [
        { id: "p1", phase: "recon", label: "Recon", ordinal: 1, status: "completed", sessionId: "session-recon" },
        { id: "p2", phase: "validation", label: "Validation", ordinal: 2, status: "running", sessionId: "session-executor" },
      ],
    } as never);
    vi.mocked(securityOpsApi.useRunHelpersQuery).mockReturnValue({
      data: [{
        taskId: "t1", parentSessionId: "session-recon", workerSessionId: "helper-1", workerType: "recon_worker",
        status: "completed", task: "List the hosts", createdAt: 1, completedAt: 2,
      }],
    } as never);

    render(<RunDetailPage />);
    expect(screen.queryByText("List the hosts")).toBeNull();

    // The planner, two leads and one helper.
    fireEvent.click(screen.getByRole("tab", { name: /^Agents\s*4$/ }));
    expect(screen.getAllByText("List the hosts").length).toBeGreaterThan(0);
    expect(screen.getByText("Wrote the plan")).toBeInTheDocument();
  });

  it("has no agents to show before one was started", () => {
    vi.mocked(securityOpsApi.useRunDetailQuery).mockReturnValue({
      data: { ...mockRun, status: "queued", sessionId: null, activeSessionId: null, plannerSessionId: null, executorSessionId: null },
      isLoading: false,
    } as never);

    render(<RunDetailPage />);

    expect(screen.queryByRole("tab", { name: /agents/i })).toBeNull();
  });

  it("does not show compliance readiness on assessment details", () => {
    vi.mocked(securityOpsApi.useRunComplianceReadinessQuery).mockReturnValue({
      data: {
        frameworks: [
          {
            key: "soc2",
            label: "SOC 2",
            supported: true,
            coverageLimitations: [],
            statusCounts: { passing: 1 },
            controls: [
              {
                id: "CC6.1",
                title: "Logical access",
                theme: "Access",
                rationale: "Evidence exists",
                status: "passing",
                supportLevel: "automated_testable",
                evidence: [],
              },
            ],
          },
        ],
      },
    } as never);

    render(<RunDetailPage />);

    expect(
      securityOpsApi.useRunComplianceReadinessQuery,
    ).not.toHaveBeenCalled();
    expect(screen.queryByRole("tab", { name: /readiness/i })).toBeNull();
    expect(screen.queryByText(/soc 2/i)).toBeNull();
  });

  it("lists the risks worst first", () => {
    vi.mocked(securityOpsApi.useRunFindingsQuery).mockReturnValue({
      data: [
        { id: "f1", severity: "low", title: "Versions are shown" },
        { id: "f2", severity: "critical", title: "Sign-in without a password" },
      ],
    } as never);

    render(<RunDetailPage />, "/runs/run-1?tab=findings");

    const [first, second] = [screen.getByText("Sign-in without a password"), screen.getByText("Versions are shown")];
    expect(first.compareDocumentPosition(second)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("keeps what a code review could not prove apart from its risks", () => {
    vi.mocked(securityOpsApi.useRunDetailQuery).mockReturnValue({
      data: { ...mockRun, status: "completed", pauseReason: null, workflowDiscipline: "code_review" },
      isLoading: false,
    } as never);
    const finding = (id: string, state: string, title: string) => ({
      id, state, title, severity: "high", locations: [{ filePath: `${id}.ts` }], repositoryFullName: "acme/shop",
    });
    vi.mocked(securityOpsApi.useRunCodeReviewQuery).mockReturnValue({
      data: {
        findings: [
          finding("a", "candidate", "Maybe no owner check"),
          finding("b", "validated", "Query from user input"),
          finding("c", "rejected", "Turned out to be fine"),
        ],
      },
    } as never);

    render(<RunDetailPage />, "/runs/run-1?tab=findings");

    expect(screen.getByRole("tab", { name: /^Risks\s*1$/ })).toBeInTheDocument();
    const notProven = screen.getByRole("heading", { name: "Not proven" }).closest("section")!;
    expect(within(notProven).getByText("Maybe no owner check")).toBeInTheDocument();
    expect(within(notProven).queryByText("Query from user input")).toBeNull();
    expect(screen.getByText("Query from user input")).toBeInTheDocument();
    expect(screen.queryByText("Turned out to be fine")).toBeNull();
  });

  it("hides the internal mission envelope from the plan tab", () => {
    vi.mocked(securityOpsApi.useRunDetailQuery).mockReturnValue({
      data: {
        ...mockRun,
        plan: `# Mission Plan

## Phase 1

- Baseline the target.

## Mission Envelope
\`\`\`json
{
  "missions": [
    {
      "id": "task-1",
      "question": "What services are reachable?"
    }
  ]
}
\`\`\``,
      },
      isLoading: false,
    } as never);

    render(<RunDetailPage />);

    fireEvent.click(screen.getByRole("tab", { name: /plan/i }));

    expect(screen.getByText(/baseline the target/i)).toBeInTheDocument();
    expect(screen.queryByText(/mission envelope/i)).toBeNull();
    expect(screen.queryByText(/"missions"/i)).toBeNull();
  });
});
