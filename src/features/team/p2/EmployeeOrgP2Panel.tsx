import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { requestConfirm, showToast } from "../../../components/ui";
import { currentLocale, tr } from "../../../i18n";
import {
  capabilitiesByEngine,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
  resolveActiveSpaceId,
} from "../../../state/appStore";
import { activeDraftSession, employeeDiskUsageById, employeeDraftSessions, manageEmployeeP2Action } from "../../../state/teamP2Store";
import { spaceEmployees } from "../../../state/teamStore";
import { activeTheme } from "../../../theme/themeStore";

/** Employee P2 lifecycle actions: Disk Usage, Cancel Tasks, Transfer, Delete, Default Assistant Setup & AI Draft Sessions. */
export function EmployeeOrgP2Actions(props: { employeeId: string }) {
  const tokens = () => activeTheme().tokens;
  const transferUidDraft = signal("");
  const draftPrompt = signal("");
  const diskBytes = () => employeeDiskUsageById()[props.employeeId];

  return (
    <View testID={`emp-p2-actions-${props.employeeId}`} style={{ gap: 8, padding: 10, borderRadius: 8, backgroundColor: tokens().surfaceElevated }}>
      <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().textSecondary }}>
        {tr("team.p2.empOpsTitle")}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
        <Button
          testID="emp-p2-disk-usage-btn"
          onPress={async () => {
            const msg = await manageEmployeeP2Action(connectionMode(), credentials(), { kind: "disk-usage", employeeId: props.employeeId }, refreshCurrentCredentials);
            showToast({ title: `${tr("team.p2.diskUsage")}: ${msg}`, tone: "info" });
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
        >
          <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
            {diskBytes() != null
              ? `${tr("team.p2.diskLabel")}: ${(diskBytes()! / 1_048_576).toFixed(1)} MB`
              : tr("team.p2.diskUsage")}
          </Text>
        </Button>
        <Button
          testID="emp-p2-cancel-tasks-btn"
          onPress={async () => {
            const msg = await manageEmployeeP2Action(connectionMode(), credentials(), { kind: "cancel-tasks", employeeId: props.employeeId }, refreshCurrentCredentials);
            showToast({ title: msg, tone: "info" });
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
        >
          <Text style={{ fontSize: 12, color: tokens().warning }}>{tr("team.p2.cancelTasks")}</Text>
        </Button>
        <Button
          testID="emp-p2-ensure-default-btn"
          onPress={async () => {
            const sp = resolveActiveSpaceId();
            if (!sp) return;
            const lang = currentLocale().startsWith("en") ? "en" : "zh";
            const msg = await manageEmployeeP2Action(
              connectionMode(),
              credentials(),
              { kind: "ensure-beatrice", spaceId: sp, engine: "claude", language: lang },
              refreshCurrentCredentials,
            );
            showToast({ title: msg, tone: "success" });
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().accentSoft }}
        >
          <Text style={{ fontSize: 12, color: tokens().accentBg }}>
            {`${tr("team.p2.setupDefaultAgent")} ${tr("app.title")}`}
          </Text>
        </Button>
        <Button
          testID="emp-p2-detail-btn"
          onPress={() => void manageEmployeeP2Action(connectionMode(), credentials(), { kind: "detail", employeeId: props.employeeId }, refreshCurrentCredentials)}
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
        >
          <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("team.p2.refreshDetail")}</Text>
        </Button>
        <Button
          testID="emp-p2-delete-btn"
          onPress={async () => {
            const emp = spaceEmployees().find((e) => e.id === props.employeeId);
            const ok = await requestConfirm({
              testID: "confirm-dialog",
              title: tr("team.p2.deleteEmployeeConfirm"),
              description: emp?.display_name || props.employeeId,
              destructive: true,
            });
            if (!ok) return;
            const msg = await manageEmployeeP2Action(connectionMode(), credentials(), { kind: "delete", employeeId: props.employeeId }, refreshCurrentCredentials);
            spaceEmployees.set(spaceEmployees().filter((e) => e.id !== props.employeeId));
            showToast({ title: msg, tone: "info" });
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
        >
          <Text style={{ fontSize: 12, color: tokens().destructive }}>{tr("team.p2.delete")}</Text>
        </Button>
      </View>

      <View style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <Input
            testID="emp-p2-transfer-input"
            value={transferUidDraft()}
            placeholder={tr("team.p2.transferOwnerPlaceholder")}
            onChange={({ value }) => transferUidDraft.set(value)}
            style={{
              paddingHorizontal: 7,
              paddingVertical: 4,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 12,
              color: tokens().textPrimary,
            }}
          />
        </View>
        <Button
          testID="emp-p2-transfer-btn"
          onPress={async () => {
            if (!transferUidDraft().trim()) return;
            const msg = await manageEmployeeP2Action(
              connectionMode(),
              credentials(),
              { kind: "transfer", employeeId: props.employeeId, ownerId: transferUidDraft().trim() },
              refreshCurrentCredentials,
            );
            transferUidDraft.set("");
            showToast({ title: msg, tone: "success" });
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
        >
          <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p2.transfer")}</Text>
        </Button>
      </View>

      <View style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <Input
            testID="emp-p2-draft-input"
            value={draftPrompt()}
            placeholder={tr("team.p2.aiDraftPlaceholder")}
            onChange={({ value }) => draftPrompt.set(value)}
            style={{
              paddingHorizontal: 7,
              paddingVertical: 4,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 12,
              color: tokens().textPrimary,
            }}
          />
        </View>
        <Button
          testID="emp-p2-draft-send-btn"
          onPress={async () => {
            const sp = resolveActiveSpaceId();
            if (!sp || !draftPrompt().trim()) return;
            const defaultModel =
              capabilitiesByEngine()["claude-code"]?.defaultModel || "claude-sonnet-4-6";
            await manageEmployeeP2Action(
              connectionMode(),
              credentials(),
              {
                kind: "draft-send",
                spaceId: sp,
                message: draftPrompt().trim(),
                engine: "claude",
                model: defaultModel,
                sessionId: activeDraftSession()?.id,
              },
              refreshCurrentCredentials,
            );
            draftPrompt.set("");
          }}
          style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().accentBg }}
        >
          <Text style={{ fontSize: 12, color: tokens().accentFg }}>{tr("team.p2.aiDraft")}</Text>
        </Button>
        <Button
          testID="emp-p2-draft-list-btn"
          onPress={() => {
            const sp = resolveActiveSpaceId();
            if (!sp) return;
            void manageEmployeeP2Action(connectionMode(), credentials(), { kind: "draft-list", spaceId: sp }, refreshCurrentCredentials);
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
        >
          <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
            {`${tr("team.p2.draftSessions")} (${employeeDraftSessions().length})`}
          </Text>
        </Button>
      </View>

      <If when={activeDraftSession()}>
        {(ds) => (
          <View style={{ padding: 6, borderRadius: 6, backgroundColor: tokens().surfaceCard, gap: 4 }}>
            <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{ds().reply || `#${ds().id}`}</Text>
            <View style={{ flexDirection: "row", gap: 5 }}>
              <Button
                onPress={() => void manageEmployeeP2Action(connectionMode(), credentials(), { kind: "draft-save", sessionId: ds().id, draft: ds().draft }, refreshCurrentCredentials)}
                style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().accentSoft }}
              >
                <Text style={{ fontSize: 11, color: tokens().accentBg }}>{tr("team.p2.saveDraft")}</Text>
              </Button>
              <Button
                onPress={() => {
                  const sp = resolveActiveSpaceId();
                  if (!sp) return;
                  void manageEmployeeP2Action(connectionMode(), credentials(), { kind: "draft-cancel", spaceId: sp, turnId: ds().turnId || ds().id }, refreshCurrentCredentials);
                }}
                style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceElevated }}
              >
                <Text style={{ fontSize: 11, color: tokens().warning }}>{tr("team.p2.cancelTurn")}</Text>
              </Button>
              <Button
                onPress={() => void manageEmployeeP2Action(connectionMode(), credentials(), { kind: "draft-open", sessionId: ds().id }, refreshCurrentCredentials)}
                style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceElevated }}
              >
                <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{tr("common.refresh")}</Text>
              </Button>
              <Button
                onPress={() => void manageEmployeeP2Action(connectionMode(), credentials(), { kind: "draft-delete", sessionId: ds().id }, refreshCurrentCredentials)}
                style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceElevated }}
              >
                <Text style={{ fontSize: 11, color: tokens().destructive }}>{tr("team.p2.delete")}</Text>
              </Button>
            </View>
          </View>
        )}
      </If>
    </View>
  );
}
