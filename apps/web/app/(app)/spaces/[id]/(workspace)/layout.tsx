"use client";

import { useParams, usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Button, FormError } from "@/components/ui";
import { ConversationsPanel } from "@/components/workspace/ConversationsPanel";
import { DocumentsPanel } from "@/components/workspace/DocumentsPanel";
import { ResizeHandle } from "@/components/workspace/ResizeHandle";
import type { Connection, Conversation, Space } from "@/lib/api";
import { fit, readWidths, resize, saveWidths, type Panel } from "@/lib/panelWidths";
import { useDocuments } from "@/lib/useDocuments";
import { useLoaded } from "@/lib/useLoaded";
import { WorkspaceContext, type Side } from "@/lib/workspace";

const WIDE = "(width >= 1100px)"; // as in styles/workspace.css

/** A space: its conversations on the left, its documents on the right, and the chat between them. */
export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const space = useLoaded<Space>(`/spaces/${id}`);
  const connections = useLoaded<Connection[]>("/connections");
  const conversations = useLoaded<Conversation[]>(`/spaces/${id}/conversations`);
  const { documents, refresh, problem } = useDocuments(id);
  const { open, show, close } = useSidePanels();
  const { widths, windowWidth, change } = usePanelWidths();

  if (!space.data || !connections.data || !conversations.data || !documents) {
    return (
      <FormError>{space.problem || connections.problem || conversations.problem || problem}</FormError>
    );
  }
  return (
    <WorkspaceContext
      value={{
        space: space.data,
        setSpace: space.setData,
        connections: connections.data,
        setConnections: connections.setData,
        documents,
        refreshDocuments: refresh,
        conversations: conversations.data,
        setConversations: (change) => conversations.setData((all) => change(all ?? [])),
        show,
      }}
    >
      <div
        className="workspace"
        style={{ "--left": `${widths.left}px`, "--right": `${widths.right}px` } as CSSProperties}
      >
        <SidePanel side="conversations" label="Conversations" open={open} onClose={close}>
          <ConversationsPanel />
        </SidePanel>
        <ResizeHandle
          panel="left"
          label="Width of the conversations"
          widths={widths}
          windowWidth={windowWidth}
          onResize={(width) => change("left", width)}
        />

        <div inert={open !== null} className="workspace-middle">
          <div className="workspace-switches">
            <Button quiet aria-expanded={open === "conversations"} onClick={() => show("conversations")}>
              Conversations
            </Button>
            <Button quiet aria-expanded={open === "documents"} onClick={() => show("documents")}>
              Documents
            </Button>
          </div>
          {children}
        </div>

        <ResizeHandle
          panel="right"
          label="Width of the documents"
          widths={widths}
          windowWidth={windowWidth}
          onResize={(width) => change("right", width)}
        />
        <SidePanel side="documents" label="Documents" open={open} onClose={close}>
          <FormError>{problem}</FormError>
          <DocumentsPanel />
        </SidePanel>
        {open && <div aria-hidden onClick={close} className="workspace-shade" />}
      </div>
    </WorkspaceContext>
  );
}

/** The widths chosen in this browser, as far as the window has room for them. */
function usePanelWidths() {
  const [chosen, setChosen] = useState(readWidths);
  const [windowWidth, setWindowWidth] = useState(() => (typeof window === "undefined" ? 1280 : innerWidth));
  useEffect(() => {
    const measure = () => setWindowWidth(innerWidth);
    addEventListener("resize", measure);
    return () => removeEventListener("resize", measure);
  }, []);
  const widths = fit(chosen, windowWidth);
  function change(panel: Panel, width: number) {
    const next = resize(widths, panel, width, windowWidth);
    setChosen(next);
    saveWidths(next);
  }
  return { widths, windowWidth, change };
}

/** Which side panel has been slid in. Only narrow screens use this; wide ones show both. */
function useSidePanels() {
  const [open, setOpen] = useState<Side | null>(null);
  const before = useRef<HTMLElement | null>(null);
  const pathname = usePathname();

  const show = useCallback((side: Side) => {
    if (matchMedia(WIDE).matches) return;
    before.current = document.activeElement as HTMLElement | null;
    setOpen(side);
  }, []);
  const close = useCallback(() => setOpen(null), []);

  useEffect(close, [close, pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close();
    const wide = matchMedia(WIDE);
    addEventListener("keydown", onKey);
    wide.addEventListener("change", close);
    return () => {
      removeEventListener("keydown", onKey);
      wide.removeEventListener("change", close);
      before.current?.focus();
    };
  }, [open, close]);

  return { open, show, close };
}

function SidePanel({
  side,
  label,
  open,
  onClose,
  children,
}: {
  side: Side;
  label: string;
  open: Side | null;
  onClose: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  const shown = open === side;
  useEffect(() => {
    if (shown) panel.current?.focus({ preventScroll: true });
  }, [shown]);
  return (
    <aside ref={panel} tabIndex={-1} aria-label={label} data-side={side} data-open={shown} className="workspace-side">
      <Button quiet onClick={onClose} className="workspace-close mb-4 w-full">
        Close
      </Button>
      {children}
    </aside>
  );
}
