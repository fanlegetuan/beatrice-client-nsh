/**
 * Headless test harness for M5 Batch 3 Settings components:
 *   - `CompactionSection` (50-95% Slider, Claude Code only badge, Rule-20 reset)
 *   - `QuotaRetrySection` (solo & team modes + simulated error toast branch)
 *   - `TipsSection` (PromptRecommendation + SilentEncryptedRetry + MessageNavRail, zero ChatEmbedding)
 *   - `AwbSshBrowseDialog` (single-host auto-list, multi-host pick-first, show/hide hidden, stat/add)
 */
import { mount, Scroll, signal, Storage, Text, View } from "nsh";
import { Button } from "nsh/base";
import { AppToastHost } from "../../components/ui";
import {
  AwbSshBrowseDialog,
  type AwbSshBrowseRpcAdapter,
} from "../../features/settings/AwbSshBrowseDialog";
import { CompactionSection } from "../../features/settings/CompactionSection";
import { QuotaRetrySection } from "../../features/settings/QuotaRetrySection";
import { TipsSection } from "../../features/settings/TipsSection";
import type { AwbSshBrowseHost } from "../../features/settings/awbSshBrowseModel";
import {
  flushCompactionPctPersist,
  resetSettingsAdvancedBatchPrefs,
  setCompactionPctPref,
} from "../../features/settings/settingsAdvancedBatchModel";
import { scopedStorageKey } from "../../state/persistence";

resetSettingsAdvancedBatchPrefs();

const UNMOUNT_OWNER = "cp.test|harness-unmount";
const UNMOUNT_STORAGE_KEY = scopedStorageKey("pref.compaction.claudeAutoCompactPct", UNMOUNT_OWNER)!;

const HOST_ONE: AwbSshBrowseHost = {
  id: "prod-web-1",
  host: "10.0.0.12",
  port: 22,
  user: "deploy",
  projects: [{ dir: "/home/deploy/already-added" }],
};

const HOST_TWO: AwbSshBrowseHost = {
  id: "gpu-box-2",
  host: "10.0.0.22",
  port: 2222,
  user: "ops",
  projects: [],
};

function HarnessRoot() {
  const quotaFail = signal(false);
  const dialogOpen = signal(false);
  const dialogMultiHost = signal(false);
  const addedLog = signal("");
  const compactionMounted = signal(true);
  const unmountSaved = signal("init");

  const adapter: AwbSshBrowseRpcAdapter = {
    listDir: async (_hostId, targetPath) => {
      if (targetPath === "~" || targetPath === "/home/deploy") {
        return {
          path: "/home/deploy",
          entries: [
            { name: "epm-platform", type: "dir" },
            { name: "already-added", type: "dir" },
            { name: "current", type: "link" },
            { name: ".secret-dir", type: "dir" },
            { name: "readme.md", type: "file" },
          ],
        };
      }
      if (targetPath === "/home/deploy/epm-platform") {
        return {
          path: "/home/deploy/epm-platform",
          entries: [{ name: "apps", type: "dir" }],
        };
      }
      return { path: targetPath, entries: [] };
    },
    statPath: async (_hostId, targetPath) => {
      if (targetPath.endsWith(".md")) return { type: "file", path: targetPath };
      return { type: "dir", path: targetPath };
    },
    addProject: async (hostId, dir) => {
      addedLog.set(`${hostId}:${dir}`);
    },
  };

  return (
    <View testID="m5-batch3-harness" style={{ width: "100%", height: "100%" }}>
      <Scroll style={{ flex: 1 }}>
        <View style={{ padding: 14, gap: 14 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
            <Button
              testID="harness-set-compaction-85"
              onPress={() => setCompactionPctPref(85, undefined, 0)}
            >
              <Text>set-85</Text>
            </Button>
            <Button
              testID="harness-set-compaction-debounced"
              onPress={() => {
                void Storage.removeItem(UNMOUNT_STORAGE_KEY).then(() => {
                  setCompactionPctPref(89, UNMOUNT_OWNER, 5000);
                  unmountSaved.set("debounced-ready");
                });
              }}
            >
              <Text>set-89-debounced</Text>
            </Button>
            <Button
              testID="harness-toggle-compaction-mount"
              onPress={() => compactionMounted.set(!compactionMounted())}
            >
              <Text>{compactionMounted() ? "unmount-compaction" : "mount-compaction"}</Text>
            </Button>
            <Button
              testID="harness-check-unmount-storage"
              onPress={() => {
                void flushCompactionPctPersist()
                  .then(() => Storage.getItem(UNMOUNT_STORAGE_KEY))
                  .then((val) => unmountSaved.set(`stored:${val ?? "null"}`));
              }}
            >
              <Text>check-storage</Text>
            </Button>
            <Button
              testID="harness-check-raw-storage"
              onPress={() => {
                void Storage.getItem(UNMOUNT_STORAGE_KEY).then((val) =>
                  unmountSaved.set(`raw:${val ?? "null"}`),
                );
              }}
            >
              <Text>check-raw</Text>
            </Button>
            <Button
              testID="harness-toggle-quota-fail"
              onPress={() => quotaFail.set(!quotaFail())}
            >
              <Text>{quotaFail() ? "qfail:on" : "qfail:off"}</Text>
            </Button>
            <Button
              testID="harness-open-browse-single"
              onPress={() => {
                dialogMultiHost.set(false);
                dialogOpen.set(true);
              }}
            >
              <Text>open-single</Text>
            </Button>
            <Button
              testID="harness-open-browse-multi"
              onPress={() => {
                dialogMultiHost.set(true);
                dialogOpen.set(true);
              }}
            >
              <Text>open-multi</Text>
            </Button>
            <Text testID="harness-added-log">{addedLog()}</Text>
            <Text testID="harness-unmount-storage">{unmountSaved()}</Text>
          </View>

          <QuotaRetrySection
            mode="solo"
            onSaveOverride={
              quotaFail()
                ? async () => {
                    throw new Error("Quota API 500");
                  }
                : undefined
            }
          />

          <If when={compactionMounted()}>
            <CompactionSection />
          </If>

          <TipsSection />
        </View>
      </Scroll>

      <AwbSshBrowseDialog
        open={dialogOpen()}
        host={dialogMultiHost() ? null : HOST_ONE}
        hosts={dialogMultiHost() ? [HOST_ONE, HOST_TWO] : undefined}
        adapter={adapter}
        onOpenChange={(next) => dialogOpen.set(next)}
      />

      <AppToastHost />
    </View>
  );
}

mount(() => <HarnessRoot />);
