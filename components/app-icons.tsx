"use client";

import { useEffect, useState } from "react";

// Original icons drawn in the style of Apple's apps (not Apple's artwork).

export function CalendarIcon() {
  // Shows today's date once mounted, like the real app.
  const [date, setDate] = useState<{ day: string; num: string } | null>(null);
  useEffect(() => {
    const now = new Date();
    setDate({ day: now.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase(), num: String(now.getDate()) });
  }, []);

  return (
    <svg viewBox="0 0 64 64" role="img" aria-label="Calendar">
      <rect width="64" height="64" rx="14" fill="#fff" />
      <text x="32" y="20" textAnchor="middle" fontSize="11" fontWeight="600" fill="#ff3b30" fontFamily="system-ui, sans-serif">
        {date?.day ?? "MON"}
      </text>
      <text x="32" y="50" textAnchor="middle" fontSize="30" fontWeight="400" fill="#1c1c1e" fontFamily="system-ui, sans-serif">
        {date?.num ?? "17"}
      </text>
    </svg>
  );
}

export function RemindersIcon() {
  const rows = [
    { y: 18, color: "#0a84ff" },
    { y: 32, color: "#ff3b30" },
    { y: 46, color: "#ff9f0a" },
  ];
  return (
    <svg viewBox="0 0 64 64" role="img" aria-label="Reminders">
      <rect width="64" height="64" rx="14" fill="#fff" />
      {rows.map((r) => (
        <g key={r.y}>
          <circle cx="17" cy={r.y} r="5" fill={r.color} />
          <circle cx="17" cy={r.y} r="2.2" fill="#fff" />
          <rect x="27" y={r.y - 1.5} width="25" height="3" rx="1.5" fill="#d1d1d6" />
        </g>
      ))}
    </svg>
  );
}

export function ContactsIcon() {
  return (
    <svg viewBox="0 0 64 64" role="img" aria-label="Contacts">
      <rect width="64" height="64" rx="14" fill="#d7d9de" />
      <circle cx="32" cy="25" r="10" fill="#8e9098" />
      <path d="M13 54c2.5-10 10-15 19-15s16.5 5 19 15" fill="#8e9098" />
    </svg>
  );
}

export function NotesIcon() {
  return (
    <svg viewBox="0 0 64 64" role="img" aria-label="Notes">
      <defs>
        <clipPath id="notes-clip">
          <rect width="64" height="64" rx="14" />
        </clipPath>
        <linearGradient id="notes-top" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd84d" />
          <stop offset="1" stopColor="#ffc400" />
        </linearGradient>
      </defs>
      <g clipPath="url(#notes-clip)">
        <rect width="64" height="64" fill="#fff" />
        <rect width="64" height="18" fill="url(#notes-top)" />
        <rect y="18" width="64" height="1.5" fill="#e0b400" opacity=".5" />
        {[30, 40, 50].map((y) => (
          <rect key={y} x="0" y={y} width="64" height="1.2" fill="#e5e5ea" />
        ))}
        <g fill="#b8b8bd">
          {[10, 18, 26, 34, 42, 50].map((x) => (
            <circle key={x} cx={x} cy="24.5" r="1" />
          ))}
        </g>
      </g>
    </svg>
  );
}
