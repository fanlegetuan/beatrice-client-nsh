import { Scroll, Text, View } from "nsh";
import { Button, Dialog, Input } from "nsh/base";
import { tr } from "../i18n";
import {
  activeTeamNav,
  appMode,
  createSoloSession,
  ensureRightSidebarVisible,
  isRightSidebarCurrentlyVisible,
  openIssue,
  openSettingsAt,
  selectSoloSession,
  selectWorkspace,
  sessions,
  settingsTab,
  toggleRightSidebarOrDetachedWindow,
  workspaces,
} from "../state/appStore";
import {
  closeCommandPalette,
  commandPaletteOpen,
  commandPaletteQuery,
  searchCommandPaletteItems,
  type CommandPaletteItem,
} from "../state/commandPaletteStore";
import { openFindBar } from "../state/findInPageStore";
import { soloView } from "../state/m3Store";
import { tagsForSession } from "../state/taskTagsStore";
import {
  selectedSkillId,
  spaceEmployees,
  spaceGoals,
  spaceIssues,
  spaceProjects,
  spaceSkills,
  spaceSquads,
} from "../state/teamStore";
import { activeTheme } from "../theme/themeStore";
import { Icon } from "./Icon";
import { modalOverlayColor, themeShadow } from "../theme/elevation";

/** Global Ctrl/Cmd+K Command Palette & cross-mode Team search modal. */
export function CommandPalette() {
  const tokens = () => activeTheme().tokens;

  const allItems = (): CommandPaletteItem[] => {
    const out: CommandPaletteItem[] = [];

    // 1. Quick actions
    out.push(
      {
        id: "act-new-solo-session",
        group: "action",
        title: tr("solo.newSession"),
        subtitle: tr("cmdPalette.actNewSessionSub"),
        icon: "circle-plus",
        keywords: "new session chat solo",
        run: () => {
          appMode.set("solo");
          soloView.set("chat");
          createSoloSession();
        },
      },
      {
        id: "act-toggle-mode",
        group: "action",
        title: appMode() === "solo" ? tr("cmdPalette.switchToTeam") : tr("cmdPalette.switchToSolo"),
        subtitle: `${tr("app.mode.solo")} ↔ ${tr("app.mode.team")}`,
        icon: "users",
        keywords: "mode solo team switch",
        run: () => {
          appMode.set(appMode() === "solo" ? "team" : "solo");
        },
      },
      {
        id: "act-find-in-page",
        group: "action",
        title: tr("tooltip.findInPage"),
        subtitle: "Mod+F",
        icon: "search",
        keywords: "find search message page",
        run: () => {
          appMode.set("solo");
          soloView.set("chat");
          openFindBar();
        },
      },
      {
        id: "act-toggle-right-sidebar",
        group: "action",
        title: isRightSidebarCurrentlyVisible() ? tr("rsb.toggleHide") : tr("rsb.toggleShow"),
        subtitle: "Mod+J",
        icon: "panel-right",
        keywords: "sidebar right terminal diff files",
        run: () => {
          toggleRightSidebarOrDetachedWindow();
        },
      },
      {
        id: "act-open-resource-usage",
        group: "action",
        title: tr("rightSidebar.tabs.kinds.resourceUsage"),
        subtitle: tr("rightSidebar.resourceUsage.tableLabel"),
        icon: "activity",
        keywords: "resource usage cpu memory process pid 资源用量 进程",
        run: () => {
          appMode.set("solo");
          soloView.set("chat");
          ensureRightSidebarVisible("resource-usage");
        },
      },
      {
        id: "act-open-settings",
        group: "action",
        title: tr("settings.title"),
        subtitle: "Mod+,",
        icon: "settings",
        keywords: "settings preferences theme appearance",
        run: () => {
          openSettingsAt(settingsTab());
        },
      },
      {
        id: "act-team-settings",
        group: "action",
        title: tr("team.nav.settings"),
        subtitle: tr("cmdPalette.teamSettingsSub"),
        icon: "sliders",
        keywords: "team space settings members labels mcp quick actions",
        run: () => {
          appMode.set("team");
          activeTeamNav.set("settings");
        },
      },
    );

    // 2. Workspaces
    for (const ws of workspaces()) {
      out.push({
        id: `ws-${ws.id}`,
        group: "workspace",
        title: ws.name,
        subtitle: ws.rootUri,
        icon: ws.kind === "ssh" ? "server" : "folder",
        keywords: `workspace ${ws.kind} ${ws.rootUri}`,
        run: () => {
          appMode.set("solo");
          selectWorkspace(ws.id);
        },
      });
    }

    // 3. Sessions (including assigned task tag names in keywords)
    for (const s of sessions()) {
      const tagNames = tagsForSession(s.id)
        .map((t) => t.name)
        .join(" ");
      out.push({
        id: `sess-${s.id}`,
        group: "session",
        title: s.title,
        subtitle: `${s.engine} · ${s.model}${tagNames ? ` · ${tagNames}` : ""}`,
        icon: "message-square",
        keywords: `session ${s.engine} ${s.model} ${tagNames}`,
        run: () => {
          appMode.set("solo");
          selectSoloSession(s.id);
        },
      });
    }

    // 4. Team Issues
    for (const issue of spaceIssues()) {
      out.push({
        id: `issue-${issue.id}`,
        group: "issue",
        title: `${issue.identifier} ${issue.title}`,
        subtitle: `${issue.status_name} · ${issue.priority} · ${issue.assignee_name}`,
        icon: "list-todo",
        keywords: `issue ${issue.identifier} ${issue.status_name} ${issue.priority} ${issue.assignee_name}`,
        run: () => {
          appMode.set("team");
          activeTeamNav.set("issues");
          void openIssue(issue.id);
        },
      });
    }

    // 5. Team Goals, Projects, Employees, Squads, Skills
    for (const goal of spaceGoals()) {
      out.push({
        id: `goal-${goal.id}`,
        group: "team",
        title: goal.title,
        subtitle: `${tr("team.nav.goals")} · ${goal.progress}%`,
        icon: "target",
        keywords: `goal ${goal.status} ${goal.owner_name}`,
        run: () => {
          appMode.set("team");
          activeTeamNav.set("goals");
        },
      });
    }
    for (const proj of spaceProjects()) {
      out.push({
        id: `proj-${proj.id}`,
        group: "team",
        title: proj.name,
        subtitle: `${tr("team.nav.projects")} · ${proj.status}`,
        icon: "folder-kanban",
        keywords: `project ${proj.lead_name} ${proj.summary}`,
        run: () => {
          appMode.set("team");
          activeTeamNav.set("projects");
        },
      });
    }
    for (const emp of spaceEmployees()) {
      out.push({
        id: `emp-${emp.id}`,
        group: "team",
        title: emp.display_name,
        subtitle: `${tr("team.nav.employees")} · ${emp.engine} / ${emp.model}`,
        icon: "bot",
        keywords: `employee ${emp.name} ${emp.role} ${emp.engine}`,
        run: () => {
          appMode.set("team");
          activeTeamNav.set("employees");
        },
      });
    }
    for (const sq of spaceSquads()) {
      out.push({
        id: `squad-${sq.id}`,
        group: "team",
        title: sq.name,
        subtitle: `${tr("team.nav.squads")} · ${sq.member_ids.length}`,
        icon: "users",
        keywords: `squad ${sq.description}`,
        run: () => {
          appMode.set("team");
          activeTeamNav.set("squads");
        },
      });
    }
    for (const sk of spaceSkills()) {
      out.push({
        id: `skill-${sk.id}`,
        group: "team",
        title: sk.name,
        subtitle: `${tr("team.nav.skills")} · ${sk.description}`,
        icon: "book-open",
        keywords: `skill ${sk.description}`,
        run: () => {
          appMode.set("team");
          selectedSkillId.set(sk.id);
          activeTeamNav.set("skills");
        },
      });
    }

    return out;
  };

  const results = () => searchCommandPaletteItems(commandPaletteQuery(), allItems());

  function executeItem(item: CommandPaletteItem): void {
    closeCommandPalette();
    item.run();
  }

  return (
    <Dialog
      testID="command-palette"
      open={commandPaletteOpen()}
      role="dialog"
      animation="fade"
      accessibilityLabel={tr("cmdPalette.quickJump")}
      onOpenChange={({ open }) => {
        if (!open) closeCommandPalette();
      }}
      backdropStyle={{ backgroundColor: modalOverlayColor() }}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        alignItems: "center",
        justifyContent: "flex-start",
        paddingTop: 72,
        paddingHorizontal: 20,
        pointerEvents: "box-none",
      }}
    >
        <View
          style={{
            width: 580,
            maxWidth: "94%",
            maxHeight: 480,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: tokens().borderDefault,
            backgroundColor: tokens().surfaceElevated,
            overflow: "hidden",
            pointerEvents: "auto",
            boxShadow: themeShadow("softPanel"),
          }}
        >
          <View
            style={{
              height: 46,
              paddingHorizontal: 14,
              borderBottomWidth: 1,
              borderColor: tokens().borderSubtle,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
            }}
          >
            <Icon name="search" size={15} color={tokens().textTertiary} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Input
                testID="command-palette-input"
                value={commandPaletteQuery()}
                placeholder={tr("cmdPalette.placeholder").replace("{app}", tr("app.title"))}
                onChange={({ value }) => commandPaletteQuery.set(value)}
                onSubmit={() => {
                  const first = results()[0];
                  if (first) executeItem(first);
                }}
                style={{
                  backgroundColor: "transparent",
                  borderWidth: 0,
                  paddingVertical: 4,
                  fontSize: 13,
                  color: tokens().textPrimary,
                  placeholderColor: tokens().textTertiary,
                  caretColor: tokens().accentBg,
                }}
              />
            </View>
            <Button
              testID="command-palette-close"
              onPress={() => closeCommandPalette()}
              hoverStyle={{ backgroundColor: tokens().surfaceHover }}
              style={{
                width: 24,
                height: 24,
                borderRadius: 6,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="x" size={13} color={tokens().textTertiary} />
            </Button>
          </View>

          <Scroll style={{ maxHeight: 400 }} contentStyle={{ padding: 8, gap: 4 }}>
            <If when={results().length === 0}>
              <View style={{ padding: 20, alignItems: "center" }}>
                <Text style={{ fontSize: 12, color: tokens().textTertiary }}>
                  {tr("cmdPalette.empty")}
                </Text>
              </View>
            </If>
            <Each of={results()} key={(item) => item.id}>
              {(item) => (
                <Button
                  testID={`command-palette-item-${item().id}`}
                  onPress={() => executeItem(item())}
                  hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 8,
                    borderRadius: 8,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                  }}
                >
                  <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 9 }}>
                    <Icon name={item().icon} size={14} color={tokens().accentBg} />
                    <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "600",
                          color: tokens().textPrimary,
                          numberOfLines: 1,
                          textOverflow: "ellipsis",
                        }}
                      >
                        {item().title}
                      </Text>
                      <If when={Boolean(item().subtitle)}>
                        <Text
                          style={{
                            fontSize: 10,
                            color: tokens().textSecondary,
                            numberOfLines: 1,
                            textOverflow: "ellipsis",
                          }}
                        >
                          {item().subtitle}
                        </Text>
                      </If>
                    </View>
                  </View>
                  <View
                    style={{
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                      borderRadius: 6,
                      backgroundColor: tokens().surfaceCard,
                      borderWidth: 1,
                      borderColor: tokens().borderSubtle,
                    }}
                  >
                    <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().textTertiary }}>
                      {item().group}
                    </Text>
                  </View>
                </Button>
              )}
            </Each>
          </Scroll>
        </View>
    </Dialog>
  );
}
