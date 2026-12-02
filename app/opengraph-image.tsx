import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "RezPoint MCP: a Claude connector for Apple Calendar, Reminders, Notes and Contacts";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpengraphImage() {
  const icon = await readFile(join(process.cwd(), "app/icon.png"));
  const src = `data:image/png;base64,${icon.toString("base64")}`;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "80px",
          background: "#0e131d",
          color: "#eef2f8",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} width={96} height={96} alt="" style={{ borderRadius: 48 }} />
          <div style={{ display: "flex", fontSize: 44, fontWeight: 600 }}>
            <span>RezPoint</span>
            <span style={{ marginLeft: 14, color: "#93a0b8" }}>MCP</span>
          </div>
        </div>
        <div style={{ fontSize: 68, fontWeight: 600, lineHeight: 1.12, marginTop: 48, maxWidth: 980 }}>
          Ask Claude to handle your Apple Calendar, Reminders, Notes and Contacts.
        </div>
        <div style={{ fontSize: 30, color: "#c3cbda", marginTop: 32 }}>A connector for Claude, by RezPoint</div>
      </div>
    ),
    size,
  );
}
