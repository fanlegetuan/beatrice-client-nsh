const CODEX_LEGACY_DEFAULT_SENTINEL = "gpt-5";

/**
 * Mirrors Beatrice desktop `normalizeSessionModelId`:
 * trims, lowercases, strips `[...]`, `-YYYYMMDD`, `-latest`, and `-codex` suffixes.
 */
export function normalizeSessionModelId(raw?: string | null): string | null {
  if (!raw) return null;
  let s = raw.trim().toLowerCase();
  if (!s) return null;
  s = s.replace(/\[[^\]]*\]$/g, "");
  s = s.replace(/-\d{8}$/g, "");
  s = s.replace(/-latest$/g, "");
  s = s.replace(/-codex$/g, "");
  return s.trim() || null;
}

export function reconcileSessionModel(
  modelId: string | null | undefined,
  catalogIds?: readonly string[],
): string | null {
  if (!catalogIds || catalogIds.length === 0 || !modelId) return null;
  const norm = normalizeSessionModelId(modelId);
  if (!norm) return null;
  const found = catalogIds.some((id) => normalizeSessionModelId(id) === norm);
  return found ? null : catalogIds[0] ?? null;
}

export function liveSessionNeedsModelRebuild(params: {
  liveModel?: string | null;
  desiredModel?: string | null;
  catalogIds?: readonly string[];
}): boolean {
  const liveNorm = normalizeSessionModelId(params.liveModel);
  const desiredNorm = normalizeSessionModelId(params.desiredModel);
  if (!liveNorm || !desiredNorm) return false;
  if (liveNorm === CODEX_LEGACY_DEFAULT_SENTINEL) return false;
  if (liveNorm !== desiredNorm) return true;
  if (params.catalogIds && params.catalogIds.length > 0) {
    return reconcileSessionModel(params.liveModel, params.catalogIds) !== null;
  }
  return false;
}
