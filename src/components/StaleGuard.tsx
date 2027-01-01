"use client";
import { useEffect, useState } from "react";

/** Hides the approve button once a day in the form below (`form`: its id) was changed: what is approved is what was checked. */
export function StaleGuard({ form, note, children }: { form: string; note: string; children: React.ReactNode }) {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    const el = document.getElementById(form);
    const changed = () => setStale(true);
    el?.addEventListener("input", changed);
    return () => el?.removeEventListener("input", changed);
  }, [form]);
  return <div role="status">{stale ? <p className="banner">{note}</p> : children}</div>;
}
