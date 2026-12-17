"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, FormError } from "@/components/ui";
import { patch, post, type CheckResult, type Connection, type Document, type Space } from "@/lib/api";
import { DEFAULTS } from "@/lib/providers";
import { useSubmit } from "@/lib/useSubmit";

/** Swaps an embedding model that doesn't work for the provider's default, and tries failed files again. */
export function EmbeddingFix({
  space,
  connections,
  documents,
  onFixed,
}: {
  space: Space;
  connections: Connection[];
  documents: Document[];
  onFixed: (space: Space, connections: Connection[]) => void;
}) {
  const { sending, failure, submit } = useSubmit();
  const [problem, setProblem] = useState("");
  const used = space.models.embedding!;
  const connection = connections.find(({ id }) => id === used.connection_id);
  const better = connection && DEFAULTS[connection.preset].embedding_model;
  const failed = documents.filter(({ status }) => status === "failed");

  const fix = (provider: Connection, model: string) =>
    submit(async () => {
      setProblem("");
      const path = `/connections/${provider.id}`;
      await patch<Connection>(path, { embedding_model: model });
      const result = await post<CheckResult>(`${path}/checks/embedding`);
      if (!result.ok) return setProblem(`${model} didn’t work either. ${result.message}`);
      const changed = await patch<Space>(`/spaces/${space.id}`, {
        models: { ...space.models, embedding: { connection_id: provider.id, model } },
      });
      for (const { id } of failed) await post(`/documents/${id}/retry`);
      const checked = { ...provider, embedding_model: model, checks: { ...provider.checks, embedding: result } };
      onFixed(changed, connections.map((one) => (one.id === provider.id ? checked : one)));
    });

  return (
    <div className="rounded-2xl border border-alert/50 bg-alert/10 p-5">
      <h3 className="mb-1.5 text-lg font-medium">{used.model} can’t prepare documents</h3>
      <p className="text-soft">
        Documents need an embedding model, which is a different kind from the one that writes answers.
      </p>
      {connection && better && better !== used.model ? (
        <div className="mt-4">
          <FormError>{problem || failure?.message}</FormError>
          <Button disabled={sending} onClick={() => fix(connection, better)}>
            {sending ? "Switching…" : `Use ${better}`}
          </Button>
          {failed.length > 0 && (
            <p className="mt-3 text-sm text-muted">
              Then tries {failed.length === 1 ? "the failed document" : `the ${failed.length} failed documents`} again.
            </p>
          )}
        </div>
      ) : (
        <p className="mt-3">
          <Link href={`/spaces/${space.id}/settings#models`} className="text-link">
            Choose another in settings
          </Link>
        </p>
      )}
    </div>
  );
}
