import { Scroll, View, mount, signal } from "nsh";
import { Button } from "nsh/base";
import { AppToastHost, ConfirmDialogHost } from "../../components/ui";
import { activeSpaceId, connectionMode } from "../../state/appStore";
import {
  activeChatDraftRestores,
  activeChatPending,
  pinnedChatEmployeeIds,
  seedDemoTeamP2State,
  spacePendingChats,
} from "../../state/teamP2Store";
import {
  seedDemoTeamSpaceSettings,
  selectedEmployeeId,
} from "../../state/teamSpaceSettingsStore";
import {
  activeChatId,
  chatMessagesById,
  seedDemoTeamDomain,
  spaceEmployees,
  teamChats,
} from "../../state/teamStore";
import { seedDemoTeamWaveC, showArchivedChats } from "../../state/teamWaveCStore";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { EmployeeChatView } from "../../features/team/EmployeeChatView";
import { TeamEmployeesView } from "../../features/team/TeamEmployeesView";
import { resetEmployeesChatPrefs } from "../../features/team/employeesChatModel";

const mode = signal<"employees" | "chat">("employees");

function resetHarness(initialMode: "employees" | "chat" = "employees"): void {
  connectionMode.set("demo");
  activeSpaceId.set("space-eng");
  resetEmployeesChatPrefs();
  seedDemoTeamDomain("space-eng");
  seedDemoTeamSpaceSettings("space-eng");
  seedDemoTeamWaveC();
  seedDemoTeamP2State();
  selectedEmployeeId.set(null);
  showArchivedChats.set(false);
  pinnedChatEmployeeIds.set(["emp-amadeus"]);
  spacePendingChats.set([]);
  activeChatPending.set({ run_id: null, status: null, queued: [] });
  activeChatDraftRestores.set([]);
  mode.set(initialMode);
}

resetHarness("employees");

function HarnessRoot() {
  const tokens = () => activeTheme().tokens;
  const cardStyle = () => ({
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: tokens().borderSubtle,
    backgroundColor: tokens().surfaceCard,
    gap: 8,
  });
  const inputStyle = () => ({
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: tokens().chatInputBorder,
    backgroundColor: tokens().chatInputBg,
    fontSize: 13,
    color: tokens().textPrimary,
  });

  return (
    <View
      testID="h-root"
      style={{ flex: 1, minHeight: 0, backgroundColor: themeColor("content-area", tokens().surfaceElevated) }}
    >
      <View style={{ flexDirection: "row", gap: 6, padding: 8 }}>
        <Button testID="h-mode-employees" onPress={() => mode.set("employees")}>
          Employees
        </Button>
        <Button testID="h-mode-chat" onPress={() => mode.set("chat")}>
          Chat
        </Button>
        <Button
          testID="h-seed-empty-chat"
          onPress={() => {
            mode.set("chat");
            const emptyChatId = "chat-empty-demo";
            teamChats.update((list) => [
              {
                id: emptyChatId,
                employee_id: "emp-codex",
                employee_name: "Codex Worker",
                title: "Empty Onboarding Thread",
                unread_count: 0,
                status: "active",
                archived: false,
                can_invoke: true,
                updated_at: "2026-12-12T10:00:00Z",
              },
              ...list.filter((c) => c.id !== emptyChatId),
            ]);
            chatMessagesById.update((m) => ({ ...m, [emptyChatId]: [] }));
            activeChatId.set(emptyChatId);
          }}
        >
          Seed Empty Chat
        </Button>
        <Button
          testID="h-seed-running-and-restore"
          onPress={() => {
            mode.set("chat");
            const cid = activeChatId() || "chat-demo-1";
            spacePendingChats.set([
              { run_id: "run-live-1", status: "running", chat_id: cid, awaiting: false },
            ]);
            activeChatPending.set({ run_id: "run-live-1", status: "queued", queued: [] });
            activeChatDraftRestores.set([
              { id: "rest-1", content: "Recovered cancelled prompt", attachments: [] },
            ]);
          }}
        >
          Seed Live Run
        </Button>
        <Button
          testID="h-seed-audit-employees"
          onPress={() => {
            mode.set("employees");
            selectedEmployeeId.set(null);
            spaceEmployees.update((list) => [
              {
                id: "emp-builtin",
                name: "beatrice",
                display_name: "Beatrice Built-in",
                engine: "claude-code",
                model: "claude-sonnet-4-6",
                role: "assistant",
                status: "online",
                system_key: "beatrice",
                is_owner: true,
                can_manage: true,
                can_invoke: true,
                access: "space",
                created_at: "2026-12-01T00:00:00Z",
              },
              {
                id: "emp-foreign",
                name: "foreign-bot",
                display_name: "Foreign Bot",
                engine: "codex",
                model: "gpt-5.4",
                role: "reviewer",
                status: "online",
                owner_id: "usr-other",
                owner_name: "Other Owner",
                is_owner: false,
                can_manage: true,
                can_invoke: true,
                access: "members",
                access_members: ["usr-existing"],
                created_at: "2026-12-02T00:00:00Z",
              },
              ...list.filter((e) => e.id !== "emp-builtin" && e.id !== "emp-foreign"),
            ]);
          }}
        >
          Seed Audit Employees
        </Button>
      </View>

      <If when={mode() === "employees"}>
        <Scroll style={{ flex: 1, minHeight: 0, padding: 12 }}>
          <TeamEmployeesView cardStyle={cardStyle} inputStyle={inputStyle} />
        </Scroll>
      </If>

      <If when={mode() === "chat"}>
        <View style={{ flex: 1, minHeight: 0 }}>
          <EmployeeChatView />
        </View>
      </If>

      <ConfirmDialogHost />
      <AppToastHost />
    </View>
  );
}

mount(HarnessRoot);
