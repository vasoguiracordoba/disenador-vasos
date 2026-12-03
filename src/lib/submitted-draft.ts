import { DRAFT_STORAGE_KEY } from "./design";
import { writeDraftImages } from "./image-processing/draft-images";

const cleanupKey = "vaso-guira:submitted-draft-cleanup";
let cleanup: Promise<void> | undefined;

export async function resumeSubmittedDraftCleanup() {
  const pending = localStorage.getItem(cleanupKey);
  if (!pending || localStorage.getItem(DRAFT_STORAGE_KEY) !== null) return;

  cleanup ??= writeDraftImages({}).then(() => {
    if (localStorage.getItem(cleanupKey) === pending) localStorage.removeItem(cleanupKey);
  }).finally(() => { cleanup = undefined; });
  return cleanup;
}

export async function discardSubmittedDraft(submissionKey: string) {
  localStorage.setItem(cleanupKey, submissionKey);
  localStorage.removeItem(DRAFT_STORAGE_KEY);
  localStorage.removeItem(submissionKey);
  return resumeSubmittedDraftCleanup();
}
