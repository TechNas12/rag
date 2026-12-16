import { AUTH_PAGES } from "./returnTo";
import type { components } from "./schema";

export type User = components["schemas"]["UserOut"];
export type Invite = components["schemas"]["InviteOut"];
export type SecretLink = components["schemas"]["LinkOut"];
export type SignupStatus = components["schemas"]["SignupStatus"];
export type Connection = components["schemas"]["ConnectionOut"];
export type CheckResult = components["schemas"]["CheckResult"];
export type Space = components["schemas"]["SpaceOut"];
export type SpaceSettings = components["schemas"]["SpaceSettings"];
export type SpaceModels = components["schemas"]["SpaceModels"];

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const unreachable = (status: number) =>
  new ApiError("unreachable", "Can’t reach the server. Check your connection and try again.", status);

export async function api<T = void>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, init);
  } catch {
    throw unreachable(0);
  }
  if (response.status === 204) return undefined as T;

  const body = await response.json().catch(() => null);
  if (response.ok && body !== null) return body as T;
  if (!body?.error) throw unreachable(response.status);

  if (body.error.code === "not_signed_in" && !AUTH_PAGES.includes(location.pathname)) {
    location.assign(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
  }
  throw new ApiError(body.error.code, body.error.message, response.status);
}

function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (body === undefined) return api<T>(path, { method });
  return api<T>(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export const post = <T = void>(path: string, body?: unknown) => send<T>("POST", path, body);
export const patch = <T>(path: string, body: unknown) => send<T>("PATCH", path, body);
export const remove = (path: string) => send<void>("DELETE", path);

export type Document = components["schemas"]["DocumentOut"];
export type Conversation = components["schemas"]["ConversationOut"];
export type ConversationWithMessages = components["schemas"]["ConversationWithMessages"];
export type Message = components["schemas"]["MessageOut"];
export type Step = components["schemas"]["Step"];
export type Passage = components["schemas"]["PassageOut"];
export type Synopsis = components["schemas"]["SynopsisOut"];
