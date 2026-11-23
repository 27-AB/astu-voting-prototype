// useStatus.js: polls GET /api/election/status and keeps a clock based on the
// SERVER time (never trust the browser clock for election phases).
import { useEffect, useRef, useState } from "react";
import { getStatus } from "./api";

export function useStatus() {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState("");
  const [, setTick] = useState(0);
  const offset = useRef(0);

  useEffect(() => {
    let alive = true;
    const load = () =>
      getStatus()
        .then((s) => {
          if (!alive) return;
          offset.current = Date.parse(s.server_time) - Date.now();
          setStatus(s);
          setError("");
        })
        .catch((e) => alive && setError(e.message));
    load();
    const poll = setInterval(load, 30000);
    const clock = setInterval(() => setTick((t) => t + 1), 1000);
    return () => {
      alive = false;
      clearInterval(poll);
      clearInterval(clock);
    };
  }, []);

  return { status, error, serverNow: Date.now() + offset.current };
}

export function formatCountdown(ms) {
  if (ms <= 0) return "00:00:00";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const pad = (n) => String(n).padStart(2, "0");
  const hms = `${pad(Math.floor((s % 86400) / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  return d > 0 ? `${d}d ${hms}` : hms;
}

export const POSITIONS = ["President", "Vice President", "Secretary"];
export const formatDate = (iso) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
