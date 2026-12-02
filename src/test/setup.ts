import { afterEach } from "vitest";

// Unmount rendered components between tests (only where there is a DOM).
if (typeof document !== "undefined") {
  const { cleanup } = await import("@testing-library/react");
  afterEach(cleanup);
}
