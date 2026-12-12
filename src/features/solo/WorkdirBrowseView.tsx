import { Image, Scroll, Text, View, effect, signal } from "nsh";
import { Button, Editor, Input, TextView } from "nsh/base";
import { Icon } from "../../components/Icon";
import { requestConfirm, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeWorkspace,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
import { openImageLightbox } from "../../state/lightboxStore";
import { soloView } from "../../state/m3Store";
import { activeTheme } from "../../theme/themeStore";
import { DEMO_FILE_CONTENTS } from "../../transport/mockScenario";
import { readWorkspaceFile, writeWorkspaceFile } from "../../transport/nodeClient";
import {
  fetchWorkspaceStat,
  fetchWorkspaceTree,
  type WorkspaceTreeItem,
} from "../../transport/nodeM3Client";
import { BeatriceComposer } from "./BeatriceComposer";
import { OrcaCollabPanel } from "./OrcaCollabPanel";
import { SoloMessageStream } from "./SoloMessageStream";

interface OpenBrowseTab {
  path: string;
  content: string;
  baseline: string;
  size?: number;
  mode: "edit" | "preview";
}

function isMarkdownFile(path: string): boolean {
  return /\.(md|markdown|mdx)$/i.test(path);
}

function isImageFile(path: string): boolean {
  return /\.(png|jpe?g|gif|webp|bmp|ico|svg)$/i.test(path);
}

/** Full-Page 3-Pane Workdir Browse view (File Tree + Multi-Tab Editor/Preview + Collapsible Chat/Orca Rail). */
export function WorkdirBrowseView() {
  const tokens = () => activeTheme().tokens;
  const treeItems = signal<WorkspaceTreeItem[]>([]);
  const filterQuery = signal("");
  const openTabs = signal<OpenBrowseTab[]>([]);
  const activeTabPath = signal<string>("");
  const chatRailOpen = signal(true);
  const railMode = signal<"chat" | "orca">("chat");
  const saving = signal(false);

  const filteredTree = () => {
    const q = filterQuery().trim().toLowerCase();
    const list = treeItems();
    if (!q) return list;
    return list.filter(
      (it) => it.relPath.toLowerCase().includes(q) || it.name.toLowerCase().includes(q),
    );
  };

  const activeTab = () => openTabs().find((t) => t.path === activeTabPath()) ?? null;
  const isDirty = (tab: OpenBrowseTab | null) => Boolean(tab && tab.content !== tab.baseline);

  async function loadTree(): Promise<void> {
    if (connectionMode() === "demo") {
      const items: WorkspaceTreeItem[] = Object.keys(DEMO_FILE_CONTENTS).map((relPath) => ({
        type: "file",
        name: relPath.split("/").pop() ?? relPath,
        relPath,
      }));
      treeItems.set(items);
      if (!activeTabPath() && items[0]) {
        await openFileTab(items[0].relPath);
      }
      return;
    }
    const creds = credentials();
    const ws = activeWorkspace();
    if (!creds || !ws) return;
    try {
      const res = await fetchWorkspaceTree(creds, ws.rootUri, "", 400, refreshCurrentCredentials);
      treeItems.set(res.items);
    } catch (err) {
      showToast({ title: err instanceof Error ? err.message : String(err), tone: "error" });
    }
  }

  let lastTreeKey = "";
  effect(() => {
    const wsId = activeWorkspace()?.id ?? "";
    const mode = connectionMode();
    const key = `${wsId}|${mode}`;
    if (key !== lastTreeKey && (wsId || mode)) {
      lastTreeKey = key;
      void loadTree();
    }
  });

  async function openFileTab(relPath: string): Promise<void> {
    const existing = openTabs().find((t) => t.path === relPath);
    if (existing) {
      activeTabPath.set(relPath);
      return;
    }
    let content = "";
    let size: number | undefined;
    if (connectionMode() === "demo") {
      content = DEMO_FILE_CONTENTS[relPath] ?? `// ${relPath}\n`;
      size = content.length;
    } else {
      const creds = credentials();
      const ws = activeWorkspace();
      if (!creds || !ws) return;
      try {
        const [file, stat] = await Promise.all([
          readWorkspaceFile(creds, ws.rootUri, relPath, refreshCurrentCredentials),
          fetchWorkspaceStat(creds, ws.rootUri, relPath, refreshCurrentCredentials).catch(() => null),
        ]);
        content = file.content;
        size = stat?.size ?? file.size;
      } catch (err) {
        content = `Failed to open ${relPath}: ${err instanceof Error ? err.message : String(err)}`;
      }
    }
    const tab: OpenBrowseTab = {
      path: relPath,
      content,
      baseline: content,
      size,
      mode: isImageFile(relPath) ? "preview" : "edit",
    };
    openTabs.set([...openTabs(), tab]);
    activeTabPath.set(relPath);
  }

  async function handleSaveActive(): Promise<void> {
    const tab = activeTab();
    if (!tab || !isDirty(tab)) return;
    saving.set(true);
    try {
      if (connectionMode() === "real") {
        const creds = credentials();
        const ws = activeWorkspace();
        if (creds && ws) {
          await writeWorkspaceFile(creds, ws.rootUri, tab.path, tab.content, refreshCurrentCredentials);
        }
      }
      openTabs.set(
        openTabs().map((t) =>
          t.path === tab.path ? { ...t, baseline: t.content, size: t.content.length } : t,
        ),
      );
      showToast({ title: `${tr("browse.saved")}: ${tab.path}`, tone: "success" });
    } catch (err) {
      showToast({ title: err instanceof Error ? err.message : String(err), tone: "error" });
    } finally {
      saving.set(false);
    }
  }

  async function handleCloseTab(relPath: string): Promise<void> {
    const tab = openTabs().find((t) => t.path === relPath);
    if (tab && isDirty(tab)) {
      const ok = await requestConfirm({
        testID: "confirm-dialog",
        title: tr("browse.unsavedTitle"),
        description: `${relPath} — ${tr("browse.unsavedDesc")}`,
        destructive: true,
      });
      if (!ok) return;
    }
    const remaining = openTabs().filter((t) => t.path !== relPath);
    openTabs.set(remaining);
    if (activeTabPath() === relPath) {
      activeTabPath.set(remaining[remaining.length - 1]?.path ?? "");
    }
  }

  return (
    <View testID="solo-workdir-browse-view" style={{ flex: 1, minHeight: 0, flexDirection: "row" }}>
      {/* Left File Tree Pane */}
      <View
        style={{
          width: 220,
          borderRightWidth: 1,
          borderColor: tokens().borderSubtle,
          backgroundColor: tokens().surfaceCard,
          padding: 10,
          gap: 8,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textSecondary }}>
            {tr("browse.filesTree")}
          </Text>
          <Button
            testID="browse-back-chat-btn"
            onPress={() => soloView.set("chat")}
            style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
          >
            <Text style={{ fontSize: 11, color: tokens().accentBg }}>{tr("browse.backChat")}</Text>
          </Button>
        </View>
        <Input
          testID="browse-tree-filter"
          value={filterQuery()}
          placeholder={tr("browse.filterPlaceholder")}
          onChange={({ value }) => filterQuery.set(value)}
          style={{
            paddingHorizontal: 8,
            paddingVertical: 5,
            borderRadius: 6,
            borderWidth: 1,
            borderColor: tokens().chatInputBorder,
            backgroundColor: tokens().chatInputBg,
            fontSize: 12,
            color: tokens().textPrimary,
          }}
        />
        <Scroll style={{ flex: 1, minHeight: 0 }}>
          <View style={{ gap: 3 }}>
            <Each of={filteredTree()} key={(it) => it.relPath}>
              {(it) => (
                <Button
                  testID={`browse-tree-item-${it().name}`}
                  onPress={() => {
                    if (it().type === "file") void openFileTab(it().relPath);
                  }}
                  style={{
                    paddingHorizontal: 7,
                    paddingVertical: 5,
                    borderRadius: 6,
                    backgroundColor:
                      activeTabPath() === it().relPath ? tokens().accentSoft : "transparent",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <Icon
                    name={it().type === "dir" ? "folder" : "file-code"}
                    size={12}
                    color={tokens().textSecondary}
                  />
                  <Text
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: 12,
                      color: tokens().textPrimary,
                      numberOfLines: 1,
                      textOverflow: "ellipsis",
                    }}
                  >
                    {it().relPath}
                  </Text>
                </Button>
              )}
            </Each>
          </View>
        </Scroll>
      </View>

      {/* Center Multi-Tab Editor / Preview Pane */}
      <View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
        <View
          style={{
            height: 36,
            paddingHorizontal: 8,
            borderBottomWidth: 1,
            borderColor: tokens().borderSubtle,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <Scroll horizontal style={{ flex: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Each of={openTabs()} key={(t) => t.path}>
                {(t) => (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 6,
                      backgroundColor:
                        activeTabPath() === t().path ? tokens().accentSoft : tokens().surfaceCard,
                    }}
                  >
                    <Button onPress={() => activeTabPath.set(t().path)}>
                      <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                        {`${t().path.split("/").pop() ?? t().path}${t().content !== t().baseline ? " •" : ""}`}
                      </Text>
                    </Button>
                    <Button onPress={() => void handleCloseTab(t().path)} style={{ padding: 1 }}>
                      <Icon name="x" size={10} color={tokens().textTertiary} />
                    </Button>
                  </View>
                )}
              </Each>
            </View>
          </Scroll>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 0 }}>
            <If when={Boolean(activeTab() && isMarkdownFile(activeTab()!.path))}>
              <Button
                testID="browse-toggle-preview-btn"
                onPress={() => {
                  const cur = activeTab();
                  if (!cur) return;
                  openTabs.set(
                    openTabs().map((t) =>
                      t.path === cur.path
                        ? { ...t, mode: t.mode === "edit" ? "preview" : "edit" }
                        : t,
                    ),
                  );
                }}
                style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
              >
                <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                  {activeTab()?.mode === "preview" ? tr("solo.plan.mode.edit") : tr("browse.preview")}
                </Text>
              </Button>
            </If>
            <If when={isDirty(activeTab())}>
              <Button
                testID="browse-save-btn"
                onPress={() => void handleSaveActive()}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: 6,
                  backgroundColor: tokens().accentBg,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <Icon name="save" size={11} color={tokens().accentFg} />
                <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                  {saving() ? "…" : tr("team.settings.save")}
                </Text>
              </Button>
            </If>
            <Button
              testID="browse-toggle-rail-btn"
              onPress={() => chatRailOpen.set(!chatRailOpen())}
              style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                {chatRailOpen() ? tr("browse.hideRail") : tr("browse.showRail")}
              </Text>
            </Button>
          </View>
        </View>

        <If
          when={activeTab()}
          else={
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontSize: 13, color: tokens().textTertiary }}>{tr("browse.selectFile")}</Text>
            </View>
          }
        >
          {(tab) => (
            <View style={{ flex: 1, minHeight: 0 }}>
              <If
                when={tab().mode === "preview"}
                else={
                  <Editor
                    testID="browse-code-editor"
                    value={tab().content}
                    language={tab().path}
                    lineNumbers
                    onChange={({ value }) => {
                      openTabs.set(
                        openTabs().map((t) => (t.path === tab().path ? { ...t, content: value } : t)),
                      );
                    }}
                    style={{ flex: 1 }}
                  />
                }
              >
                <Scroll style={{ flex: 1 }} contentStyle={{ padding: 16 }}>
                  <If
                    when={isImageFile(tab().path)}
                    else={<TextView markdown={tab().content} options={{ math: true, alerts: true }} selectable />}
                  >
                    <Button
                      onPress={() => {
                        const uri = tab().path.toLowerCase().endsWith(".svg")
                          ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(tab().content)}`
                          : tab().content;
                        openImageLightbox(uri, tab().path);
                      }}
                    >
                      <Image
                        src={
                          tab().path.toLowerCase().endsWith(".svg")
                            ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(tab().content)}`
                            : tab().content
                        }
                        style={{ width: 400, height: 280, objectFit: "contain" }}
                      />
                    </Button>
                  </If>
                </Scroll>
              </If>
              <View
                style={{
                  height: 24,
                  paddingHorizontal: 10,
                  borderTopWidth: 1,
                  borderColor: tokens().borderSubtle,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Text style={{ fontSize: 11, color: tokens().textTertiary }}>{tab().path}</Text>
                <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
                  {`${tab().size ?? tab().content.length} B`}
                </Text>
              </View>
            </View>
          )}
        </If>
      </View>

      {/* Right Collapsible Chat / Orca Split Rail */}
      <If when={chatRailOpen()}>
        <View
          testID="browse-chat-rail"
          style={{
            width: 360,
            borderLeftWidth: 1,
            borderColor: tokens().borderSubtle,
            minHeight: 0,
            gap: 6,
          }}
        >
          <View
            style={{
              height: 36,
              paddingHorizontal: 10,
              borderBottomWidth: 1,
              borderColor: tokens().borderSubtle,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
            }}
          >
            <Button
              testID="browse-rail-chat"
              onPress={() => railMode.set("chat")}
              style={{
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: 6,
                backgroundColor: railMode() === "chat" ? tokens().accentSoft : tokens().surfaceCard,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>Lead</Text>
            </Button>
            <Button
              testID="browse-rail-orca"
              onPress={() => railMode.set("orca")}
              style={{
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: 6,
                backgroundColor: railMode() === "orca" ? tokens().accentSoft : tokens().surfaceCard,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                {tr("orca.title")}
              </Text>
            </Button>
          </View>
          <If
            when={railMode() === "chat"}
            else={
              <View style={{ flex: 1, minHeight: 0, padding: 10 }}>
                <OrcaCollabPanel />
              </View>
            }
          >
            <View style={{ flex: 1, minHeight: 0 }}>
              <SoloMessageStream />
              <View style={{ padding: 10 }}>
                <BeatriceComposer variant="chat" />
              </View>
            </View>
          </If>
        </View>
      </If>
    </View>
  );
}
