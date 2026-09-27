"use client";

import { useState } from "react";

export default function CopyField({ value, label, multiline }: { value: string; label?: string; multiline?: boolean }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable: the text is still selectable.
    }
  }

  return (
    <div className="copy-field">
      {label && <span className="copy-label">{label}</span>}
      <div className="copy-row">
        <code className={multiline ? "copy-value multiline" : "copy-value"}>{value}</code>
        <button type="button" className="btn btn-small" onClick={copy} aria-live="polite">
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}
