"use client";

import { createContext, useContext } from "react";
import type { Connection, Conversation, Document, Space } from "./api";
import { modelState } from "./route";

export type Side = "conversations" | "documents";

export type Workspace = {
  space: Space;
  setSpace: (space: Space) => void;
  connections: Connection[];
  setConnections: (connections: Connection[]) => void;
  documents: Document[];
  refreshDocuments: () => Promise<void>;
  conversations: Conversation[];
  setConversations: (change: (all: Conversation[]) => Conversation[]) => void;
  /** Slides a side panel in, on screens too narrow to show it all the time. */
  show: (side: Side) => void;
};

export const WorkspaceContext = createContext<Workspace | null>(null);

/** Everything the three panels of a space share. */
export function useWorkspace(): Workspace {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error("useWorkspace must be used inside a space");
  return workspace;
}

/** What the space can do right now. */
export function readiness({ space, connections, documents }: Workspace) {
  const chat = modelState(space, connections, "chat").state;
  const embedding = modelState(space, connections, "embedding").state;
  return {
    chat,
    embedding,
    // The embedding model is known not to work, or files have failed on one that was never checked.
    unfit:
      embedding === "failed" ||
      (embedding === "unchecked" && documents.some(({ status }) => status === "failed")),
    ready: documents.filter(({ searchable }) => searchable).length,
    preparing: documents.some(({ status }) => status === "waiting" || status === "working"),
  };
}
