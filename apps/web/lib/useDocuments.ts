"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type Document } from "./api";

const busy = ({ status }: Document) => status === "waiting" || status === "working";

/** The space's documents, kept up to date while any of them is being prepared. */
export function useDocuments(spaceId: string) {
  const [documents, setDocuments] = useState<Document[] | null>(null);
  const [problem, setProblem] = useState("");

  const refresh = useCallback(async () => {
    try {
      setDocuments(await api<Document[]>(`/spaces/${spaceId}/documents`));
      setProblem("");
    } catch (error) {
      setProblem((error as Error).message);
    }
  }, [spaceId]);

  useEffect(() => void refresh(), [refresh]);

  const waiting = documents?.some(busy) ?? false;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => document.visibilityState === "visible" && void refresh(), 2000);
    return () => clearInterval(timer);
  }, [waiting, refresh]);

  return { documents, refresh, problem };
}
