import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "RezPoint MCP: your Apple apps, run by Claude";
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
          background: "linear-gradient(135deg, #f5f8ff 0%, #dbeaff 100%)",
          color: "#0d1526",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} width={96} height={96} alt="" style={{ borderRadius: 48 }} />
          <div style={{ display: "flex", fontSize: 44, fontWeight: 700 }}>
            <span>Rez</span>
            <span style={{ color: "#0099ff" }}>Point</span>
            <span style={{ marginLeft: 14 }}>MCP</span>
          </div>
        </div>
        <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.1, marginTop: 48 }}>
          Your Apple apps, run by Claude.
        </div>
        <div style={{ fontSize: 34, color: "#3a4a6b", marginTop: 28 }}>
          Calendar · Reminders · Notes · Contacts
        </div>
      </div>
    ),
    size,
  );
}
