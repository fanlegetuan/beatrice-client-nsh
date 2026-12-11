import { Scroll, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { requestConfirm, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import { isSavepointSupportedForWorkdir } from "../../protocol/capabilityGates";
import {
  activeSession,
  activeWorkspace,
  captureActiveSavepoint,
  deleteActiveSavepoint,
  previewActiveSavepoint,
  restoreActiveSavepoint,
} from "../../state/appStore";
import {
  savepointPreview,
  savepointsBySession,
  savepointStatusMessage,
} from "../../state/m3Store";
import { activeTheme } from "../../theme/themeStore";

/** Right Sidebar Savepoints / Rewind tab (enabled on awb://, cleanly gated on ssh://). */
export function SavepointsTab() {
  const tokens = () => activeTheme().tokens;
  const labelDraft = signal("");

  const support = () =>
    isSavepointSupportedForWorkdir(activeWorkspace()?.rootUri ?? "");
  const list = () => {
    const sid = activeSession()?.id;
    return sid ? (savepointsBySession()[sid] ?? []) : [];
  };

  async function handleCapture(): Promise<void> {
    const label = labelDraft().trim();
    await captureActiveSavepoint(label);
    labelDraft.set("");
    showToast({ title: tr("toast.savepointCaptured"), description: label || undefined, tone: "success" });
  }

  async function handleConfirmRestore(commit: string, label?: string | null): Promise<void> {
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("dialog.restoreSavepointTitle"),
      description: `${label || commit} — ${tr("dialog.restoreSavepointDesc")}`,
      destructive: true,
    });
    if (!ok) return;
    await restoreActiveSavepoint(commit);
    showToast({ title: tr("toast.savepointRestored"), description: label || commit, tone: "warning" });
  }

  async function handleConfirmDelete(commit: string, label?: string | null): Promise<void> {
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("dialog.deleteSavepointTitle"),
      description: `${label || commit} — ${tr("dialog.deleteSavepointDesc")}`,
      destructive: true,
    });
    if (!ok) return;
    await deleteActiveSavepoint(commit);
    showToast({ title: tr("toast.savepointDeleted"), description: label || commit, tone: "info" });
  }

  return (
    <View testID="right-sidebar-savepoints" style={{ flex: 1, minHeight: 0, gap: 10 }}>
      <If
        when={support().supported}
        else={
          <View
            testID="savepoints-ssh-gated"
            style={{
              padding: 14,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: tokens().borderSubtle,
              backgroundColor: tokens().surfaceCard,
              gap: 6,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("rsb.savepointsUnavailableTitle")}
            </Text>
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
              {support().reason}
            </Text>
          </View>
        }
      >
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
            <View style={{ flex: 1 }}>
              <Input
                testID="savepoint-label-input"
                value={labelDraft()}
                placeholder={tr("rsb.savepointLabelPlaceholder")}
                onChange={({ value }) => labelDraft.set(value)}
                onSubmit={() => {
                  void handleCapture();
                }}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 12,
                  color: tokens().textPrimary,
                }}
              />
            </View>
            <Button
              testID="savepoint-capture-btn"
              onPress={() => {
                void handleCapture();
              }}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 8,
                backgroundColor: tokens().accentBg,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>
                {tr("rsb.savepointCapture")}
              </Text>
            </Button>
          </View>

          <If when={savepointStatusMessage()}>
            {(msg) => (
              <Text testID="savepoint-status-msg" style={{ fontSize: 11, color: tokens().success }}>
                {msg()}
              </Text>
            )}
          </If>
        </View>

        <If when={savepointPreview()}>
          {(prev) => (
            <View
              testID="savepoint-preview-card"
              style={{
                padding: 10,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: tokens().info,
                backgroundColor: tokens().surfaceCard,
                gap: 6,
              }}
            >
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().info }}>
                  {`回退影响预览 (${prev().commit}): +${prev().diff.insertions} / -${prev().diff.deletions}`}
                </Text>
                <Button
                  testID="savepoint-preview-close"
                  onPress={() => savepointPreview.set(null)}
                  style={{ padding: 2 }}
                >
                  <Icon name="x" size={11} color={tokens().textTertiary} />
                </Button>
              </View>
              <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                {prev().diff.paths.join(", ") || "无差异"}
              </Text>
              <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                <Button
                  testID="savepoint-preview-confirm-restore"
                  onPress={() => {
                    void handleConfirmRestore(prev().commit);
                  }}
                  style={{
                    paddingHorizontal: 9,
                    paddingVertical: 4,
                    borderRadius: 6,
                    backgroundColor: tokens().accentBg,
                  }}
                >
                  <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().accentFg }}>
                    {tr("rsb.savepointRestore")}
                  </Text>
                </Button>
              </View>
            </View>
          )}
        </If>

        <Scroll style={{ flex: 1, minHeight: 0 }}>
          <View style={{ gap: 8 }}>
            <Each of={list()} key={(sp) => sp.commit}>
              {(sp) => (
                <View
                  testID={`savepoint-item-${sp().commit}`}
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: tokens().borderSubtle,
                    backgroundColor: tokens().surfaceCard,
                    gap: 6,
                  }}
                >
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                      {sp().label || sp().commit}
                    </Text>
                    <Text style={{ fontSize: 10, color: tokens().textTertiary }}>
                      {sp().created_at}
                    </Text>
                  </View>
                  <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                    <Button
                      testID={`savepoint-preview-${sp().commit}`}
                      onPress={() => {
                        void previewActiveSavepoint(sp().commit);
                      }}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: 6,
                        borderWidth: 1,
                        borderColor: tokens().borderSubtle,
                        backgroundColor: tokens().surfaceElevated,
                      }}
                    >
                      <Text style={{ fontSize: 11, color: tokens().textPrimary }}>
                        {tr("rsb.savepointPreview")}
                      </Text>
                    </Button>
                    <Button
                      testID={`savepoint-restore-${sp().commit}`}
                      onPress={() => {
                        void handleConfirmRestore(sp().commit, sp().label);
                      }}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: 6,
                        backgroundColor: tokens().accentSoft,
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentBg }}>
                        {tr("rsb.savepointRestore")}
                      </Text>
                    </Button>
                    <Button
                      testID={`savepoint-delete-${sp().commit}`}
                      onPress={() => {
                        void handleConfirmDelete(sp().commit, sp().label);
                      }}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 6,
                        borderWidth: 1,
                        borderColor: tokens().borderSubtle,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Icon name="trash-2" size={11} color={tokens().destructive} />
                    </Button>
                  </View>
                </View>
              )}
            </Each>
          </View>
        </Scroll>
      </If>
    </View>
  );
}
