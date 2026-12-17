"use client";

import { DocumentList } from "@/components/documents/DocumentList";
import { EmbeddingFix } from "@/components/documents/EmbeddingFix";
import { Uploader } from "@/components/documents/Uploader";
import { Synopsis } from "@/components/spaces/Synopsis";
import { Button, FormError } from "@/components/ui";
import { post } from "@/lib/api";
import { useSubmit } from "@/lib/useSubmit";
import { readiness, useWorkspace } from "@/lib/workspace";

export function DocumentsPanel() {
  const workspace = useWorkspace();
  const { space, setSpace, connections, setConnections, documents, refreshDocuments } = workspace;
  const { chat, embedding, unfit } = readiness(workspace);
  const outdated = documents.filter((one) => one.outdated && one.status === "ready").length;
  return (
    <>
      {chat !== "missing" && <Synopsis spaceId={space.id} documents={documents} />}
      <section>
        <h2 className="mb-4 text-xl">Documents</h2>
        {outdated > 0 && <Rebuild spaceId={space.id} count={outdated} onStarted={refreshDocuments} />}
        {embedding === "missing" ? (
          <p className="text-muted">Choose an embedding model first. It’s what makes documents searchable.</p>
        ) : unfit ? (
          <EmbeddingFix
            space={space}
            connections={connections}
            documents={documents}
            onFixed={(changed, checked) => {
              setSpace(changed);
              setConnections(checked);
              void refreshDocuments();
            }}
          />
        ) : (
          <Uploader spaceId={space.id} onAdded={refreshDocuments} />
        )}
        {documents.length > 0 && (
          <div className="mt-3">
            <DocumentList spaceId={space.id} documents={documents} onChange={refreshDocuments} />
          </div>
        )}
      </section>
    </>
  );
}

function Rebuild({ spaceId, count, onStarted }: { spaceId: string; count: number; onStarted: () => void }) {
  const { sending, failure, submit } = useSubmit();
  return (
    <div className="mb-5 rounded-2xl border border-sage/50 bg-sage/10 p-5">
      <p className="mb-4">
        The settings changed since {count === 1 ? "a document was" : `${count} documents were`} prepared.
        Preparing {count === 1 ? "it" : "them"} again sends the text to your embedding provider once more.
      </p>
      <FormError>{failure?.message}</FormError>
      <Button
        disabled={sending}
        onClick={() =>
          submit(async () => {
            await post(`/spaces/${spaceId}/rebuild`);
            onStarted();
          })
        }
      >
        Prepare again
      </Button>
    </div>
  );
}
