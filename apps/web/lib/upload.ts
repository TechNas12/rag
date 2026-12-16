import { api, ApiError, post, type Document } from "./api";

type Upload = { id: string; part_size: number; received: number };
type Finished = { document: Document; already_there: boolean };

const TRIES = 8;

/** The files an upload button offers. */
export const ACCEPTED = ".pdf,.docx,.md,.markdown,.txt,.html,.htm";

const pause = (tries: number) => new Promise((done) => setTimeout(done, Math.min(1000 * 2 ** tries, 15_000)));

/** Trouble on the way rather than an answer from the server: worth another try. */
const passing = (error: unknown) => error instanceof ApiError && (error.status === 0 || error.status >= 500);

/**
 * Sends a file in parts. After a lost connection it asks what arrived and goes on from there.
 * `replaces` is a document that goes away once this one is ready.
 */
export async function uploadFile(
  spaceId: string,
  file: File,
  onProgress: (share: number) => void,
  { replaces, wait = pause }: { replaces?: string; wait?: (tries: number) => Promise<unknown> } = {},
): Promise<Finished> {
  const started = await post<Upload>(`/spaces/${spaceId}/documents`, {
    name: file.name,
    size: file.size,
    replaces_id: replaces,
  });
  const path = `/documents/${started.id}`;
  let received = 0;
  let tries = 0;
  for (;;) {
    try {
      if (tries > 0) received = (await api<Upload>(`${path}/upload`)).received;
      while (received < file.size) {
        const part = file.slice(received, received + started.part_size);
        const sent = await api<Upload>(`${path}/upload?offset=${received}`, { method: "PUT", body: part });
        received = sent.received;
        tries = 0;
        onProgress(received / file.size);
      }
      return await post<Finished>(`${path}/finish`);
    } catch (error) {
      const outOfStep = error instanceof ApiError && error.code === "wrong_offset";
      if ((!passing(error) && !outOfStep) || ++tries >= TRIES) throw error;
      await wait(tries);
    }
  }
}
