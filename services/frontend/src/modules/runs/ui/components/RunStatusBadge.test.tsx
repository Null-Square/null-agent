import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
// The component moved to the kit; the test stays here because the kit has no
// vitest project of its own and a test that does not run is worse than a test
// filed in the wrong directory.
import { RunStatusBadge } from "@null-ai/design-tokens/ui";

describe("RunStatusBadge", () => {
  it("labels recoverable system pauses clearly", () => {
    render(<RunStatusBadge status="paused" pauseReason="system" interactionType="none" />);

    expect(screen.getByText("Paused, can resume")).toBeInTheDocument();
  });

  it("says who a pause waits for, also when the status comes as it is stored", () => {
    const { rerender } = render(<RunStatusBadge status="paused" pauseReason="awaiting_user" />);
    expect(screen.getByText("Waiting for you")).toBeInTheDocument();

    for (const [status, label] of [
      ["awaiting_user", "Waiting for you"],
      ["awaiting_approval", "Waiting for approval"],
      ["credits_exhausted", "Model credit used up"],
      ["runner_unavailable", "Runner offline"],
      ["system_paused", "Paused, can resume"],
      ["user_paused", "Paused"],
    ]) {
      rerender(<RunStatusBadge status={status} />);
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });
});
