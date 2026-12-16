import { useEffect, type RefObject } from "react";

const NEAR = 160; // pixels

/** Keeps the newest words in view while an answer grows, unless the person has scrolled away. */
export function useStayAtTheEnd(end: RefObject<HTMLElement | null>, active: boolean, questions: number) {
  useEffect(() => {
    if (!active) return;
    const follow = () => end.current?.scrollIntoView({ block: "end" });
    let following = true;
    const look = () =>
      requestAnimationFrame(() => {
        const bottom = end.current?.getBoundingClientRect().bottom ?? 0;
        following = bottom - innerHeight < NEAR;
      });
    const growth = new ResizeObserver(() => following && follow());
    follow();
    growth.observe(document.body);
    addEventListener("wheel", look, { passive: true });
    addEventListener("touchmove", look, { passive: true });
    return () => {
      growth.disconnect();
      removeEventListener("wheel", look);
      removeEventListener("touchmove", look);
    };
  }, [end, active, questions]);
}
