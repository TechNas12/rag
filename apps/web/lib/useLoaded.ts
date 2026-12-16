"use client";

import { useEffect, useState } from "react";
import { api } from "./api";

/** Loads something when the page opens. `null` as the path means there is nothing to load yet. */
export function useLoaded<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    if (path === null) return;
    let current = true;
    setProblem("");
    api<T>(path).then(
      (loaded) => current && setData(loaded),
      (error: Error) => current && setProblem(error.message),
    );
    return () => {
      current = false;
    };
  }, [path]);
  return { data, setData, problem };
}
