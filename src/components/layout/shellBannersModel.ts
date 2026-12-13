/**
 * Pure logic and constants for M1 Batch 3 global shell banners:
 *   - `CredentialStoreBanner` (`components/layout/CredentialStoreBanner.tsx`)
 *   - `AwbOfflineBanner` (`components/layout/AwbOfflineBanner.tsx`, `shared/macLocalNetwork.ts`)
 */
import { signal } from "nsh";
import type { ConnectionMode } from "../../transport/types";

/** Upstream `shared/macLocalNetwork.ts:1-2`: macOS System Settings Local Network privacy pane URI. */
export const MAC_LOCAL_NETWORK_SETTINGS_URL =
  "x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?privacy-localnetwork";

/**
 * Upstream `CredentialStoreBanner.tsx:29-36`:
 * Process-level dismiss memory so route switches / remounts do not resurrect the banner,
 * while credential store recovery (`credentialStoreUnavailable -> false`) clears it.
 */
export const credentialStoreDismissedInProcess = signal(false);

/** Shared open state for the CredentialStoreBanner recovery dialog (wired into hasOpenModal & Escape). */
export const credentialStoreHelpOpen = signal(false);

export function closeCredentialStoreHelpDialog(): void {
  credentialStoreHelpOpen.set(false);
}

/** Test hook mirroring upstream `__resetCredentialStoreBannerDismissForTest`. */
export function __resetCredentialStoreBannerDismissForTest(): void {
  credentialStoreDismissedInProcess.set(false);
  credentialStoreHelpOpen.set(false);
}

/** Transient dismiss state for AwbOfflineBanner (auto-clears when connectivity recovers or on logout). */
export const awbOfflineBannerDismissed = signal(false);

/** Resets transient banner dismiss and dialog flags on logout / account switch. */
export function resetShellBannersTransientState(): void {
  awbOfflineBannerDismissed.set(false);
  credentialStoreDismissedInProcess.set(false);
  credentialStoreHelpOpen.set(false);
}

export type NodeConnectionState = "connected" | "reconnecting" | "offline";

export type CredentialStoreStepKey =
  | "credentialStore.dialog.stepMacKeychain"
  | "credentialStore.dialog.stepRestart"
  | "credentialStore.dialog.stepRelogin";

/**
 * Upstream `CredentialStoreBanner.tsx:61-65`:
 * macOS prepends Keychain Access inspection; all platforms end with Restart -> Relogin.
 */
export function resolveCredentialStoreStepKeys(isMac: boolean): readonly CredentialStoreStepKey[] {
  return isMac
    ? [
        "credentialStore.dialog.stepMacKeychain",
        "credentialStore.dialog.stepRestart",
        "credentialStore.dialog.stepRelogin",
      ]
    : ["credentialStore.dialog.stepRestart", "credentialStore.dialog.stepRelogin"];
}

/** Upstream `CredentialStoreBanner.tsx:52`: banner renders only when unavailable and not dismissed in-process. */
export function shouldShowCredentialStoreBanner(
  unavailable: boolean,
  dismissedInProcess: boolean,
): boolean {
  return unavailable && !dismissedInProcess;
}

/**
 * Upstream `AwbOfflineBanner.tsx:27-35, 68`:
 * Banner is visible in Real mode while connection is offline/reconnecting and not dismissed.
 */
export function shouldShowAwbOfflineBanner(opts: {
  mode: ConnectionMode;
  connectionState: NodeConnectionState;
  dismissed: boolean;
}): boolean {
  if (opts.mode !== "real") return false;
  if (opts.connectionState === "connected") return false;
  return !opts.dismissed;
}

/** Upstream `AwbOfflineBanner.tsx:34`: dismissed state resets automatically when connectivity recovers. */
export function shouldResetOfflineBannerDismiss(connectionState: NodeConnectionState): boolean {
  return connectionState === "connected";
}

/**
 * Distinguishes OS/Storage I/O credential store failures from malformed JSON payloads so corrupted
 * JSON does not falsely accuse the OS keychain/credential store.
 */
export function isStorageErrorLikelyCredentialFailure(err: unknown): boolean {
  if (err instanceof SyntaxError) return false;
  return err !== null && err !== undefined;
}
