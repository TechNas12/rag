"use client";

import { useCallback, useEffect, useState } from "react";
import { SecretLink, when } from "@/components/SecretLink";
import { Button, FormError } from "@/components/ui";
import { api, post, remove, type Invite, type SecretLink as Link, type User } from "@/lib/api";
import { useUser } from "@/lib/session";
import { useSubmit } from "@/lib/useSubmit";

export default function PeoplePage() {
  const me = useUser();
  return (
    <div className="panel mx-auto max-w-[728px] p-6 sm:p-10">
      <title>People | Sourcebook</title>
      <h1 className="mb-10 text-3xl">People</h1>
      {me.is_admin ? <People me={me} /> : <p>Only the admin can manage people.</p>}
    </div>
  );
}

function People({ me }: { me: User }) {
  const [users, setUsers] = useState<User[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [newInvite, setNewInvite] = useState<(Link & { id: string }) | null>(null);
  const [resetLink, setResetLink] = useState<{ userId: string; link: Link } | null>(null);
  const { sending, failure, submit } = useSubmit();

  const load = useCallback(async () => {
    const [people, open] = await Promise.all([
      api<User[]>("/admin/users"),
      api<Invite[]>("/admin/invites"),
    ]);
    setUsers(people);
    setInvites(open);
  }, []);

  useEffect(() => {
    void submit(load);
    // Only on opening the page: submit is a new function on every render.
  }, [load]);

  const invite = () =>
    submit(async () => {
      setNewInvite(await post<Link & { id: string }>("/admin/invites"));
      await load();
    });

  const cancel = (id: string) =>
    submit(async () => {
      await remove(`/admin/invites/${id}`);
      if (newInvite?.id === id) setNewInvite(null);
      await load();
    });

  const reset = (userId: string) =>
    submit(async () => {
      setResetLink({ userId, link: await post<Link>(`/admin/users/${userId}/reset-link`) });
    });

  return (
    <>
      <FormError>{failure?.message}</FormError>
      <ul className="border-t border-line">
        {users.map((user) => (
          <li key={user.id} className="border-b border-line py-4">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <div className="min-w-0">
                <p className="font-medium">
                  {user.username}
                  {user.is_admin && <span className="font-normal text-muted">, admin</span>}
                </p>
                <p className="break-words text-muted">{user.email}</p>
              </div>
              {user.id !== me.id && (
                <Button
                  quiet
                  disabled={sending}
                  aria-label={`Create reset link for ${user.username}`}
                  onClick={() => reset(user.id)}
                >
                  Create reset link
                </Button>
              )}
            </div>
            {resetLink && resetLink.userId === user.id && (
              <SecretLink
                key={resetLink.link.url}
                link={resetLink.link}
                label={`Password reset link for ${user.username}`}
              />
            )}
          </li>
        ))}
      </ul>

      <h2 className="mt-14 mb-2 text-xl">Invites</h2>
      <p className="mb-6 text-muted">Each link lets one person create an account.</p>
      <Button disabled={sending} onClick={invite}>
        Create invite link
      </Button>
      {newInvite && <SecretLink key={newInvite.id} link={newInvite} label="Invite link" />}
      {invites.length > 0 && (
        <ul className="mt-6 border-t border-line">
          {invites.map((open) => (
            <li
              key={open.id}
              className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-line py-4"
            >
              <p>Unused invite, works until {when(open.expires_at)}</p>
              <Button
                quiet
                disabled={sending}
                aria-label={`Cancel the invite that works until ${when(open.expires_at)}`}
                onClick={() => cancel(open.id)}
              >
                Cancel
              </Button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
