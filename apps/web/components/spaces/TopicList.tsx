import type { ReactNode } from "react";
import { TOPICS, type Topic } from "@/lib/settingsTopics";

const ICONS: Record<Topic, ReactNode> = {
  about: <path d="M3 6.5V15a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V7.5a1 1 0 0 0-1-1H9.5L8 4.5H4a1 1 0 0 0-1 1z" />,
  models: <path d="M4 5.5 10 10l6-4.5M4 14.5l6-4.5 6 4.5M4 5.5v9M16 5.5v9" />,
  search: <path d="M9 14.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM13 13l4 4" />,
  answers: <path d="M3 4.5h14v9H9l-3.5 3v-3H3zM6.5 8h7M6.5 10.5h4" />,
  documents: <path d="M5 3h7l3 3v11H5zM12 3v3h3M7.5 9.5h5M7.5 12.5h5" />,
  media: <path d="M3 4.5h14v11H3zM3 13l4-4 3.5 3.5L13 10l4 4M13 7.5h.01" />,
};

/** Every topic with what it is set to now. On a phone it is a row to swipe through. */
export function TopicList({ current, now }: { current: Topic; now: Record<Topic, string> }) {
  return (
    <ul className="settings-topics">
      {(Object.keys(TOPICS) as Topic[]).map((topic) => (
        <li key={topic}>
          <a
            href={`#${topic}`}
            aria-current={topic === current ? "true" : undefined}
            className="flex min-h-11 items-center gap-3.5 rounded-xl px-3 py-2.5 transition-colors hover:bg-white/5 aria-[current]:bg-sage/20"
          >
            <svg
              viewBox="0 0 20 20"
              aria-hidden
              className={`size-5 shrink-0 ${topic === current ? "text-sage" : "text-muted"}`}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {ICONS[topic]}
            </svg>
            <span className="min-w-0">
              <span className="block whitespace-nowrap">{TOPICS[topic].title}</span>
              <span className="settings-now">{now[topic]}</span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
