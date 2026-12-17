import type { SpaceModels, SpaceSettings } from "./api";

export const TOPICS = {
  about: { title: "Name and purpose", note: "" },
  models: {
    title: "Models",
    note: "After changing the embedding model, prepare your documents again from the space’s page.",
  },
  search: { title: "Search", note: "Changes apply from your next question." },
  answers: { title: "Answers", note: "Changes apply from your next question." },
  documents: {
    title: "Documents",
    note: "Changes apply to new documents. Prepare the others again from the space’s page.",
  },
  media: { title: "Pictures and originals", note: "Matters once pictures and recordings can be added." },
};

export type Topic = keyof typeof TOPICS;

export const isTopic = (word: string): word is Topic => Object.hasOwn(TOPICS, word);

const capital = (word: string) => word[0]!.toUpperCase() + word.slice(1);

/** What each topic is set to, in a few words. */
export function summaries(name: string, models: SpaceModels, settings: SpaceSettings): Record<Topic, string> {
  const { search, answers, documents, media } = settings as Required<SpaceSettings>;
  const passages = search.passages === 1 ? "1 passage" : `${search.passages} passages`;
  return {
    about: name,
    models: models.chat?.model || "None chosen",
    search: `${capital(search.mode!)}, ${passages}`,
    answers: `${capital(answers.style!)}, ${answers.strict ? "documents only" : "general knowledge too"}`,
    documents: `${documents.chunk_tokens} tokens a passage`,
    media: media.send_images ? "Pictures may be sent" : "Pictures stay on your server",
  };
}
