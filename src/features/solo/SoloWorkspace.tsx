import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { tr } from "../../i18n";
import {
  activeMessages,
  activeSession,
  activeWorkspace,
  leftSidebarCollapsed,
  renameSession,
  rightSidebarOpen,
  rightSidebarTab,
  setSessionGoal,
} from "../../state/appStore";
import { soloView } from "../../state/m3Store";
import { activeTheme } from "../../theme/themeStore";
import { AutomationsView } from "./AutomationsView";
import { BeatriceComposer } from "./BeatriceComposer";
import { NewChatHomeView } from "./NewChatHomeView";
import { PluginsSkillsView } from "./PluginsSkillsView";
import { SoloMessageStream } from "./SoloMessageStream";

/** Solo workspace main area routing Chat, Automations, and Plugins/Skills with Session Goal & Rename header controls. */
export function SoloWorkspace() {
  const tokens = () => activeTheme().tokens;
  const hasMessages = () => activeMessages().length > 0;
  const editingTitle = signal(false);
  const titleDraft = signal("");
  const editingGoal = signal(false);
  const goalDraft = signal("");

  function startRename(): void {
    const cur = activeSession();
    if (!cur) return;
    titleDraft.set(cur.title);
    editingTitle.set(true);
  }

  function commitRename(): void {
    const cur = activeSession();
    if (cur && titleDraft().trim()) {
      renameSession(cur.id, titleDraft());
    }
    editingTitle.set(false);
  }

  function startGoalEdit(): void {
    goalDraft.set(activeSession()?.goal?.objective ?? "");
    editingGoal.set(!editingGoal());
  }

  function commitGoal(): void {
    const cur = activeSession();
    if (cur && goalDraft().trim()) {
      setSessionGoal(cur.id, goalDraft(), "active");
    }
    editingGoal.set(false);
  }

  return (
    <View testID="solo-workspace" style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
      <View
        style={{
          height: 46,
          paddingHorizontal: 16,
          borderBottomWidth: soloView() !== "chat" || hasMessages() ? 1 : 0,
          borderColor: tokens().borderSubtle,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 }}>
          <If when={leftSidebarCollapsed()}>
            <Button
              testID="toggle-left-sidebar-btn"
              onPress={() => leftSidebarCollapsed.set(false)}
              hoverStyle={{ backgroundColor: tokens().surfaceHover }}
              style={{
                width: 28,
                height: 28,
                borderRadius: 7,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="panel-left" size={15} color={tokens().textSecondary} />
            </Button>
          </If>

          <If when={soloView() === "automations"}>
            <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("solo.nav.automations")}
            </Text>
          </If>

          <If when={soloView() === "plugins"}>
            <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("solo.nav.plugins")}
            </Text>
          </If>

          <If when={soloView() === "chat" && hasMessages()}>
            <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 }}>
              <If
                when={editingTitle()}
                else={
                  <Button
                    testID="solo-rename-btn"
                    onPress={startRename}
                    hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                    style={{
                      paddingHorizontal: 6,
                      paddingVertical: 3,
                      borderRadius: 6,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                      maxWidth: 320,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 14,
                        fontWeight: "600",
                        color: tokens().textPrimary,
                        numberOfLines: 1,
                        textOverflow: "ellipsis",
                      }}
                    >
                      {activeSession()?.title ?? tr("app.mode.solo")}
                    </Text>
                    <Icon name="pencil" size={12} color={tokens().textTertiary} />
                  </Button>
                }
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4, width: 240 }}>
                  <Input
                    testID="solo-rename-input"
                    value={titleDraft()}
                    onChange={({ value }) => titleDraft.set(value)}
                    onSubmit={commitRename}
                    style={{
                      flex: 1,
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: tokens().accentBg,
                      backgroundColor: tokens().chatInputBg,
                      fontSize: 13,
                      color: tokens().textPrimary,
                    }}
                  />
                  <Button
                    testID="solo-rename-save-btn"
                    onPress={commitRename}
                    style={{ padding: 4, borderRadius: 6, backgroundColor: tokens().accentBg }}
                  >
                    <Icon name="check" size={12} color={tokens().accentFg} />
                  </Button>
                </View>
              </If>

              <If when={activeWorkspace()}>
                {(ws) => (
                  <View
                    style={{
                      height: 22,
                      paddingHorizontal: 8,
                      borderRadius: 11,
                      backgroundColor: tokens().surfaceCard,
                      borderWidth: 1,
                      borderColor: tokens().borderSubtle,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 5,
                    }}
                  >
                    <Icon
                      name={ws().kind === "ssh" ? "server" : "folder"}
                      size={11}
                      color={tokens().textTertiary}
                    />
                    <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
                      {ws().rootUri}
                    </Text>
                  </View>
                )}
              </If>

              <If when={activeSession()?.worktreeBranch}>
                {(br) => (
                  <View
                    testID="solo-session-wt-badge"
                    style={{
                      height: 22,
                      paddingHorizontal: 8,
                      borderRadius: 11,
                      backgroundColor: tokens().accentSoft,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <Icon name="git-branch" size={11} color={tokens().info} />
                    <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textPrimary }}>
                      {br()}
                    </Text>
                  </View>
                )}
              </If>
            </View>
          </If>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <If when={soloView() === "chat"}>
            <Button
              testID="solo-goal-btn"
              onPress={startGoalEdit}
              hoverStyle={{ backgroundColor: tokens().surfaceHover }}
              style={{
                height: 28,
                paddingHorizontal: 8,
                borderRadius: 7,
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
              }}
            >
              <Icon name="target" size={14} color={activeSession()?.goal ? tokens().accentBg : tokens().textSecondary} />
              <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{tr("solo.goalAction")}</Text>
            </Button>

            <Button
              testID="solo-savepoints-btn"
              onPress={() => {
                rightSidebarTab.set("savepoints");
                rightSidebarOpen.set(true);
              }}
              hoverStyle={{ backgroundColor: tokens().surfaceHover }}
              style={{
                width: 28,
                height: 28,
                borderRadius: 7,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="history" size={15} color={tokens().textSecondary} />
            </Button>
          </If>

          <Button
            onPress={() => {
              rightSidebarTab.set("terminal");
              rightSidebarOpen.set(true);
            }}
            hoverStyle={{ backgroundColor: tokens().surfaceHover }}
            style={{
              width: 28,
              height: 28,
              borderRadius: 7,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="terminal" size={15} color={tokens().textSecondary} />
          </Button>
          <Button
            testID="toggle-right-sidebar-btn"
            onPress={() => rightSidebarOpen.set(!rightSidebarOpen())}
            hoverStyle={{ backgroundColor: tokens().surfaceHover }}
            style={{
              width: 28,
              height: 28,
              borderRadius: 7,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon
              name="panel-right"
              size={15}
              color={rightSidebarOpen() ? tokens().textPrimary : tokens().textSecondary}
            />
          </Button>
        </View>
      </View>

      <If when={soloView() === "chat" && editingGoal()}>
        <View
          testID="solo-goal-editor"
          style={{
            paddingHorizontal: 16,
            paddingVertical: 8,
            borderBottomWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Icon name="target" size={14} color={tokens().accentBg} />
          <View style={{ flex: 1 }}>
            <Input
              testID="solo-goal-input"
              value={goalDraft()}
              placeholder={tr("solo.goalPlaceholder")}
              onChange={({ value }) => goalDraft.set(value)}
              onSubmit={commitGoal}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 7,
                borderWidth: 1,
                borderColor: tokens().chatInputBorder,
                backgroundColor: tokens().chatInputBg,
                fontSize: 12,
                color: tokens().textPrimary,
              }}
            />
          </View>
          <Button
            testID="solo-goal-save-btn"
            onPress={commitGoal}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 5,
              borderRadius: 7,
              backgroundColor: tokens().accentBg,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
              {tr("solo.goalSave")}
            </Text>
          </Button>
        </View>
      </If>

      <If when={soloView() === "chat" ? activeSession()?.goal : null}>
        {(g) => (
          <View
            testID="solo-goal-banner"
            style={{
              paddingHorizontal: 16,
              paddingVertical: 7,
              borderBottomWidth: 1,
              borderColor: tokens().borderSubtle,
              backgroundColor: tokens().accentSoft,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1, minWidth: 0 }}>
              <Icon name="target" size={13} color={tokens().accentBg} />
              <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                {g().objective}
              </Text>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Button
                testID="solo-goal-achieve-btn"
                onPress={() => {
                  const cur = activeSession();
                  if (cur) setSessionGoal(cur.id, g().objective, g().status === "achieved" ? "active" : "achieved");
                }}
                style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
              >
                <Text style={{ fontSize: 11, color: g().status === "achieved" ? tokens().success : tokens().textSecondary }}>
                  {g().status === "achieved" ? tr("solo.goalAchieved") : tr("solo.goalMarkAchieved")}
                </Text>
              </Button>
              <Button
                onPress={() => {
                  const cur = activeSession();
                  if (cur) setSessionGoal(cur.id, null);
                }}
                style={{ padding: 3 }}
              >
                <Icon name="x" size={12} color={tokens().textTertiary} />
              </Button>
            </View>
          </View>
        )}
      </If>

      <If when={soloView() === "automations"}>
        <AutomationsView />
      </If>

      <If when={soloView() === "plugins"}>
        <PluginsSkillsView />
      </If>

      <If when={soloView() === "chat"}>
        <If when={hasMessages()} else={<NewChatHomeView />}>
          <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
            <SoloMessageStream />
            <View style={{ paddingHorizontal: 24, paddingTop: 6, paddingBottom: 18 }}>
              <BeatriceComposer variant="chat" />
            </View>
          </View>
        </If>
      </If>
    </View>
  );
}
