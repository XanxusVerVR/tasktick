import { useFlash } from "./useFlash";

type Props = {
  title: string;
  text: string;
};

/** Copy and Share buttons for a block of text, with a confirmation toast. */
export function ShareActions({ title, text }: Props) {
  const { message, flash } = useFlash();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      flash("Copied");
    } catch {
      flash("Copy failed");
    }
  };

  const share = async () => {
    if (!navigator.share) return copy();
    try {
      await navigator.share({ title, text });
    } catch {
      // user dismissed the share sheet
    }
  };

  return (
    <>
      <div className="actions">
        <button type="button" className="btn ghost" onClick={copy}>
          Copy
        </button>
        <button type="button" className="btn primary" onClick={share}>
          Share
        </button>
      </div>
      {message && <div className="toast">{message}</div>}
    </>
  );
}
