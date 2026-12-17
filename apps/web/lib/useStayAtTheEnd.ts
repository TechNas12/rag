import { useEffect, useLayoutEffect, type RefObject } from "react";

const NEAR = 120; // pixels

/**
 * Starts a conversation at its newest message. While an answer is being written it keeps the
 * newest words in view, unless the person has scrolled away.
 */
export function useStayAtTheEnd(scroller: RefObject<HTMLElement | null>, writing: boolean, messages: number) {
  useLayoutEffect(() => {
    const box = scroller.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [scroller, messages]);

  useEffect(() => {
    const box = scroller.current;
    if (!box?.firstElementChild || !writing) return;
    let following = true;
    const look = () => {
      following = box.scrollHeight - box.scrollTop - box.clientHeight < NEAR;
    };
    const growth = new ResizeObserver(() => {
      if (following) box.scrollTop = box.scrollHeight;
    });
    growth.observe(box.firstElementChild);
    box.addEventListener("scroll", look, { passive: true });
    return () => {
      growth.disconnect();
      box.removeEventListener("scroll", look);
    };
  }, [scroller, writing]);
}
