import { useCallback, useEffect, useRef, useState } from "react";

/** A short-lived message (for toasts). A new flash restarts the timer. */
export function useFlash(durationMs = 2200) {
  const [message, setMessage] = useState("");
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const flash = useCallback(
    (next: string) => {
      window.clearTimeout(timer.current);
      setMessage(next);
      timer.current = window.setTimeout(() => setMessage(""), durationMs);
    },
    [durationMs]
  );

  return { message, flash };
}
