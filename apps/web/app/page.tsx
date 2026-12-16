import { cookies } from "next/headers";
import Link from "next/link";
import { Story } from "@/components/landing/Story";

// Only decides which links to show. The API checks the session itself before it returns anything.
const SESSION_COOKIE = "__Host-rag_session";

const primary =
  "inline-flex min-h-12 shrink-0 items-center rounded-lg bg-sage px-6 font-medium text-on-sage transition hover:brightness-110 active:scale-[.98]";

export default async function LandingPage() {
  const signedIn = (await cookies()).has(SESSION_COOKIE);
  return (
    <div className="[--color-ground:#000]">
      <div aria-hidden className="night fixed inset-0 -z-10" />
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 bg-linear-to-b from-black via-black/70 to-transparent pb-6">
        <div className="flex min-h-16 items-center justify-between px-6 *:pointer-events-auto sm:px-10">
          <p className="text-lg font-medium tracking-tight">Sourcebook</p>
          <Link
            href={signedIn ? "/spaces" : "/login"}
            className="inline-flex min-h-11 items-center font-medium text-soft hover:text-ink"
          >
            {signedIn ? "Your spaces" : "Sign in"}
          </Link>
        </div>
      </header>

      <main>
        <Story
          opening={
            <>
              <p className="mb-5 text-lg text-soft">
                Scroll down and follow one question, from your files to an answer you can check.
              </p>
              <Link href="/spaces" className={primary}>
                Open your spaces
              </Link>
            </>
          }
          closing={
            <>
              <p className="mb-5 text-lg text-soft">
                Open a number in the answer, and you land on the passage it came from.
              </p>
              <Link href="/spaces" className={primary}>
                Open your spaces
              </Link>
            </>
          }
        />

        <section className="relative z-10 border-t border-line">
          <div className="mx-auto grid max-w-[1320px] gap-x-16 gap-y-10 px-6 py-20 sm:px-10 lg:grid-cols-[1.2fr_1fr_1fr] lg:py-32">
            <div>
              <h2 className="mb-5 text-3xl lg:text-5xl">What stays with you, and what is sent</h2>
              <p className="text-muted">
                Accounts work today. Adding documents and asking questions come next.
              </p>
            </div>
            <div>
              <h3 className="mb-3 text-xl font-medium">Stays on your server</h3>
              <p className="text-lg text-soft">
                Your original files, the points made from them, your conversations and your account. Only
                you can see your spaces.
              </p>
            </div>
            <div>
              <h3 className="mb-3 text-xl font-medium">Goes to the AI provider you choose</h3>
              <p className="text-lg text-soft">
                The text of your documents, your recordings, your question and the passages picked for it.
                Pictures go only if you allow it for that space.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
