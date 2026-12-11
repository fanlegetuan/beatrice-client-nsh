import { Clipboard, Picker, Scroll, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { requestConfirm, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeWorkspace,
  connectionMode,
  credentials,
  filesDirPath,
  filesEntries,
  navigateFilesDir,
  openWorkspaceFile,
  refreshCurrentCredentials,
  selectedFileContent,
  selectedFilePath,
} from "../../state/appStore";
import { activeTheme } from "../../theme/themeStore";
import { DEMO_FILE_CONTENTS } from "../../transport/mockScenario";
import {
  createWorkspaceDir,
  deleteWorkspacePath,
  downloadWorkspaceFile,
  extractWorkspaceArchive,
  grepWorkspaceFiles,
  renameWorkspacePath,
  uploadWorkspaceFile,
} from "../../transport/nodeM3Client";
import type { WorkspaceGrepMatch } from "../../transport/types";

/** Right Sidebar workspace browser with grep search, rename, delete, download, upload, mkdir, and preview. */
export function FilesTab() {
  const tokens = () => activeTheme().tokens;
  const newDirDraft = signal("");
  const archiveMsg = signal<string | null>(null);
  const grepDraft = signal("");
  const grepMatches = signal<WorkspaceGrepMatch[]>([]);
  const grepActive = signal(false);
  const renamingPath = signal<string | null>(null);
  const renameDraft = signal("");

  function navigateUp(): void {
    const cur = filesDirPath();
    if (!cur) return;
    const parts = cur.split("/").filter(Boolean);
    parts.pop();
    void navigateFilesDir(parts.join("/"));
  }

  async function handleGrep(): Promise<void> {
    const q = grepDraft().trim();
    if (!q) {
      grepActive.set(false);
      grepMatches.set([]);
      return;
    }
    grepActive.set(true);
    if (connectionMode() === "demo") {
      const needle = q.toLowerCase();
      const hits: WorkspaceGrepMatch[] = [];
      for (const [path, content] of Object.entries(DEMO_FILE_CONTENTS)) {
        const lines = content.split("\n");
        lines.forEach((lineText, idx) => {
          if (lineText.toLowerCase().includes(needle)) {
            hits.push({ path, line: idx + 1, text: lineText.trim() });
          }
        });
      }
      grepMatches.set(hits);
      return;
    }
    const creds = credentials();
    const ws = activeWorkspace();
    if (!creds || !ws) return;
    try {
      const hits = await grepWorkspaceFiles(creds, ws.rootUri, q, { maxMatches: 40 }, refreshCurrentCredentials);
      grepMatches.set(hits);
    } catch (err) {
      grepMatches.set([]);
      showToast({ title: err instanceof Error ? err.message : String(err), tone: "error" });
    }
  }

  function startRenameSelected(): void {
    const cur = selectedFilePath();
    if (!cur) return;
    renamingPath.set(cur);
    renameDraft.set(cur);
  }

  async function commitRename(): Promise<void> {
    const from = renamingPath();
    const to = renameDraft().trim().replace(/^\/+|\/+$/g, "");
    renamingPath.set(null);
    if (!from || !to || from === to) return;
    if (connectionMode() === "demo") {
      const nextName = to.split("/").pop() || to;
      filesEntries.update((list) =>
        list.map((e) => (e.path === from ? { ...e, path: to, name: nextName } : e)),
      );
      if (selectedFilePath() === from) {
        selectedFilePath.set(to);
      }
      showToast({ title: `${tr("rsb.files.renamed")}: ${nextName}`, tone: "success" });
      return;
    }
    const creds = credentials();
    const ws = activeWorkspace();
    if (!creds || !ws) return;
    try {
      await renameWorkspacePath(creds, ws.rootUri, from, to, refreshCurrentCredentials);
      if (selectedFilePath() === from) selectedFilePath.set(to);
      showToast({ title: `${tr("rsb.files.renamed")}: ${to}`, tone: "success" });
      await navigateFilesDir(filesDirPath());
    } catch (err) {
      showToast({ title: err instanceof Error ? err.message : String(err), tone: "error" });
    }
  }

  async function handleDeleteSelected(): Promise<void> {
    const target = selectedFilePath();
    if (!target) return;
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("dialog.deleteFileTitle"),
      description: `${target} — ${tr("dialog.deleteFileDesc")}`,
      destructive: true,
    });
    if (!ok) return;
    if (connectionMode() === "demo") {
      filesEntries.update((list) => list.filter((e) => e.path !== target));
      selectedFilePath.set("");
      selectedFileContent.set("");
      showToast({ title: `${tr("rsb.files.deleted")}: ${target}`, tone: "info" });
      return;
    }
    const creds = credentials();
    const ws = activeWorkspace();
    if (!creds || !ws) return;
    try {
      await deleteWorkspacePath(creds, ws.rootUri, target, refreshCurrentCredentials);
      selectedFilePath.set("");
      selectedFileContent.set("");
      showToast({ title: `${tr("rsb.files.deleted")}: ${target}`, tone: "info" });
      await navigateFilesDir(filesDirPath());
    } catch (err) {
      showToast({ title: err instanceof Error ? err.message : String(err), tone: "error" });
    }
  }

  async function handleDownloadSelected(): Promise<void> {
    const target = selectedFilePath();
    if (!target) return;
    if (connectionMode() === "demo") {
      void Clipboard.writeText(selectedFileContent()).catch(() => undefined);
      showToast({ title: `${tr("rsb.files.downloaded")}: ${target}`, tone: "success" });
      return;
    }
    const creds = credentials();
    const ws = activeWorkspace();
    if (!creds || !ws) return;
    try {
      const res = await downloadWorkspaceFile(creds, ws.rootUri, target, refreshCurrentCredentials);
      void Clipboard.writeText(res.content).catch(() => undefined);
      showToast({
        title: `${tr("rsb.files.downloaded")}: ${res.filename} (${res.size} B)`,
        tone: "success",
      });
    } catch (err) {
      showToast({ title: err instanceof Error ? err.message : String(err), tone: "error" });
    }
  }

  async function handleMkdir(): Promise<void> {
    const clean = newDirDraft().trim().replace(/^\/+|\/+$/g, "");
    if (!clean) return;
    const target = filesDirPath() ? `${filesDirPath()}/${clean}` : clean;
    newDirDraft.set("");
    if (connectionMode() === "demo") {
      filesEntries.update((list) => [
        { name: clean, path: target, type: "dir", size: 0 },
        ...list.filter((e) => e.path !== target),
      ]);
      showToast({ title: `${tr("rsb.mkdir")}: ${clean}`, tone: "success" });
      return;
    }
    const creds = credentials();
    const ws = activeWorkspace();
    if (!creds || !ws) return;
    await createWorkspaceDir(creds, ws.rootUri, target, refreshCurrentCredentials);
    showToast({ title: `${tr("rsb.mkdir")}: ${clean}`, tone: "success" });
    await navigateFilesDir(filesDirPath());
  }

  async function handleExtractSelected(): Promise<void> {
    const rel = selectedFilePath();
    if (!rel.toLowerCase().endsWith(".zip")) return;
    if (connectionMode() === "demo") {
      archiveMsg.set(`已模拟解压 ${rel}`);
      showToast({ title: `已模拟解压 ${rel}`, tone: "info" });
      return;
    }
    const creds = credentials();
    const ws = activeWorkspace();
    if (!creds || !ws) return;
    const res = await extractWorkspaceArchive(creds, ws.rootUri, rel, "", refreshCurrentCredentials);
    const msg = `已解压 ${res.files_extracted ?? 0} 个文件`;
    archiveMsg.set(msg);
    showToast({ title: msg, tone: "success" });
    await navigateFilesDir(filesDirPath());
  }

  async function handleUploadToWorkspace(): Promise<void> {
    const picked = await Picker.pickFiles({ multiple: true }).catch(() => []);
    if (!picked.length) return;
    let uploaded = 0;
    for (const item of picked) {
      if (!item.file || item.status === "tooLarge") continue;
      if (connectionMode() === "demo") {
        filesEntries.update((list) => [
          { name: item.name, path: `uploads/${item.name}`, type: "file", size: item.size },
          ...list,
        ]);
        uploaded += 1;
        continue;
      }
      const creds = credentials();
      const ws = activeWorkspace();
      if (!creds || !ws) continue;
      const buf = new Uint8Array(await item.file.arrayBuffer());
      await uploadWorkspaceFile(creds, ws.rootUri, item.name, buf, item.type, refreshCurrentCredentials);
      uploaded += 1;
    }
    if (uploaded > 0) {
      showToast({ title: `${tr("rsb.upload")} (${uploaded})`, tone: "success" });
    }
    if (connectionMode() === "real") {
      await navigateFilesDir(filesDirPath());
    }
  }

  const chipBtnStyle = () => ({
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: tokens().surfaceCard,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
  });

  return (
    <View testID="right-sidebar-files" style={{ flex: 1, minHeight: 0, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <Text
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: 11,
            fontWeight: "600",
            color: tokens().textSecondary,
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {filesDirPath() ? `/${filesDirPath()}` : "/"}
        </Text>
        <View style={{ flexDirection: "row", gap: 5, flexShrink: 0 }}>
          <If when={Boolean(filesDirPath())}>
            <Button testID="rsb-files-up-btn" onPress={navigateUp} style={chipBtnStyle()}>
              <Icon name="folder-up" size={12} color={tokens().textPrimary} />
              <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{tr("rsb.filesUp")}</Text>
            </Button>
          </If>
          <Button
            testID="rsb-files-upload-btn"
            onPress={() => {
              void handleUploadToWorkspace();
            }}
            style={chipBtnStyle()}
          >
            <Icon name="upload" size={12} color={tokens().textPrimary} />
            <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{tr("rsb.upload")}</Text>
          </Button>
          <Button
            testID="rsb-files-refresh-btn"
            onPress={() => {
              void navigateFilesDir(filesDirPath());
            }}
            style={chipBtnStyle()}
          >
            <Icon name="refresh-cw" size={12} color={tokens().textSecondary} />
          </Button>
        </View>
      </View>

      <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Input
            testID="rsb-files-grep-input"
            value={grepDraft()}
            placeholder={tr("rsb.files.grepPlaceholder")}
            onChange={({ value }) => {
              grepDraft.set(value);
              if (!value.trim()) {
                grepActive.set(false);
                grepMatches.set([]);
              }
            }}
            onSubmit={() => {
              void handleGrep();
            }}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 5,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 11,
              color: tokens().textPrimary,
              placeholderColor: tokens().textTertiary,
            }}
          />
        </View>
        <Button
          testID="rsb-files-grep-btn"
          onPress={() => {
            void handleGrep();
          }}
          style={{ ...chipBtnStyle(), paddingVertical: 5 }}
        >
          <Icon name="search" size={12} color={tokens().textPrimary} />
          <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{tr("rsb.files.grepBtn")}</Text>
        </Button>
      </View>

      <If when={grepActive()}>
        <View
          testID="rsb-files-grep-results"
          style={{
            maxHeight: 110,
            padding: 8,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: tokens().borderDefault,
            backgroundColor: tokens().surfaceCard,
            gap: 4,
          }}
        >
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ fontSize: 10, fontWeight: "700", color: tokens().textSecondary }}>
              {`${tr("rsb.files.grepMatches")} (${grepMatches().length})`}
            </Text>
            <Button
              testID="rsb-files-grep-clear"
              onPress={() => {
                grepDraft.set("");
                grepActive.set(false);
                grepMatches.set([]);
              }}
              style={{ paddingHorizontal: 4, paddingVertical: 1 }}
            >
              <Icon name="x" size={11} color={tokens().textTertiary} />
            </Button>
          </View>
          <Scroll style={{ maxHeight: 78 }}>
            <View style={{ gap: 3 }}>
              <If when={grepMatches().length === 0}>
                <Text style={{ fontSize: 11, color: tokens().textTertiary }}>{tr("find.noMatches")}</Text>
              </If>
              <Each of={grepMatches()} key={(m) => `${m.path}:${m.line}`}>
                {(m, idx) => (
                  <Button
                    testID={`rsb-grep-result-${idx()}`}
                    onPress={() => {
                      void openWorkspaceFile(m().path);
                    }}
                    style={{
                      paddingHorizontal: 6,
                      paddingVertical: 4,
                      borderRadius: 5,
                      backgroundColor: tokens().surfaceElevated,
                      alignItems: "flex-start",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 10,
                        fontWeight: "600",
                        color: tokens().accentBg,
                        numberOfLines: 1,
                        textOverflow: "ellipsis",
                      }}
                    >
                      {`${m().path}:${m().line}`}
                    </Text>
                    <Text
                      style={{
                        fontSize: 10,
                        color: tokens().textSecondary,
                        numberOfLines: 1,
                        textOverflow: "ellipsis",
                      }}
                    >
                      {m().text}
                    </Text>
                  </Button>
                )}
              </Each>
            </View>
          </Scroll>
        </View>
      </If>

      <Scroll style={{ flex: 1, minHeight: 0 }}>
        <View style={{ gap: 6 }}>
          <If when={filesEntries().length === 0}>
            <Text style={{ fontSize: 12, color: tokens().textTertiary }}>{tr("rsb.filesEmpty")}</Text>
          </If>
          <Each of={filesEntries()} key={(entry) => entry.path}>
            {(entry) => (
              <Button
                testID={`rsb-file-${entry().name}`}
                onPress={() => {
                  if (entry().type === "dir") {
                    void navigateFilesDir(entry().path);
                  } else {
                    void openWorkspaceFile(entry().path);
                  }
                }}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  borderRadius: 7,
                  borderWidth: 1,
                  borderColor:
                    selectedFilePath() === entry().path ? tokens().accentBg : tokens().borderSubtle,
                  backgroundColor:
                    selectedFilePath() === entry().path ? tokens().accentSoft : tokens().surfaceCard,
                  alignItems: "flex-start",
                }}
              >
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1, minWidth: 0 }}>
                    <Icon
                      name={entry().type === "dir" ? "folder" : "file-code"}
                      size={14}
                      color={tokens().textSecondary}
                    />
                    <Text
                      style={{
                        flex: 1,
                        minWidth: 0,
                        fontSize: 12,
                        fontWeight: "500",
                        color: tokens().textPrimary,
                        numberOfLines: 1,
                        textOverflow: "ellipsis",
                      }}
                    >
                      {entry().name}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 10, color: tokens().textTertiary }}>
                    {entry().type === "dir" ? "DIR" : `${entry().size} B`}
                  </Text>
                </View>
              </Button>
            )}
          </Each>
        </View>
      </Scroll>

      <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Input
            testID="rsb-files-mkdir-input"
            value={newDirDraft()}
            placeholder={tr("rsb.mkdirPlaceholder")}
            onChange={({ value }) => newDirDraft.set(value)}
            onSubmit={() => {
              void handleMkdir();
            }}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 5,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 11,
              color: tokens().textPrimary,
            }}
          />
        </View>
        <Button
          testID="rsb-files-mkdir-btn"
          onPress={() => {
            void handleMkdir();
          }}
          style={{ ...chipBtnStyle(), paddingVertical: 5 }}
        >
          <Icon name="folder-plus" size={12} color={tokens().textPrimary} />
          <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{tr("rsb.mkdir")}</Text>
        </Button>
      </View>

      <View
        testID="rsb-file-preview"
        style={{
          height: 165,
          padding: 10,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: tokens().borderSubtle,
          backgroundColor: tokens().surfaceCard,
          gap: 6,
        }}
      >
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
          <Text
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: 11,
              fontWeight: "700",
              color: tokens().textSecondary,
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {selectedFilePath() || "-"}
          </Text>
          <If when={Boolean(selectedFilePath())}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
              <If when={selectedFilePath().toLowerCase().endsWith(".zip")}>
                <Button
                  testID="rsb-files-extract-btn"
                  onPress={() => {
                    void handleExtractSelected();
                  }}
                  style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 5, backgroundColor: tokens().accentSoft }}
                >
                  <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().accentBg }}>
                    {tr("rsb.extractZip")}
                  </Text>
                </Button>
              </If>
              <Button
                testID="rsb-file-rename-btn"
                onPress={startRenameSelected}
                style={{ width: 22, height: 22, borderRadius: 5, backgroundColor: tokens().surfaceElevated, alignItems: "center", justifyContent: "center" }}
              >
                <Icon name="pencil" size={11} color={tokens().textSecondary} />
              </Button>
              <Button
                testID="rsb-file-download-btn"
                onPress={() => {
                  void handleDownloadSelected();
                }}
                style={{ width: 22, height: 22, borderRadius: 5, backgroundColor: tokens().surfaceElevated, alignItems: "center", justifyContent: "center" }}
              >
                <Icon name="download" size={11} color={tokens().textSecondary} />
              </Button>
              <Button
                testID="rsb-file-delete-btn"
                onPress={() => {
                  void handleDeleteSelected();
                }}
                style={{ width: 22, height: 22, borderRadius: 5, backgroundColor: tokens().surfaceElevated, alignItems: "center", justifyContent: "center" }}
              >
                <Icon name="trash-2" size={11} color={tokens().destructive} />
              </Button>
            </View>
          </If>
        </View>

        <If when={Boolean(renamingPath())}>
          <View style={{ flexDirection: "row", gap: 4, alignItems: "center" }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Input
                testID="rsb-file-rename-input"
                value={renameDraft()}
                onChange={({ value }) => renameDraft.set(value)}
                onSubmit={() => {
                  void commitRename();
                }}
                style={{
                  paddingHorizontal: 7,
                  paddingVertical: 3,
                  borderRadius: 5,
                  borderWidth: 1,
                  borderColor: tokens().accentBg,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 11,
                  color: tokens().textPrimary,
                }}
              />
            </View>
            <Button
              testID="rsb-file-rename-submit"
              onPress={() => {
                void commitRename();
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().accentBg }}
            >
              <Icon name="check" size={11} color={tokens().accentFg} />
            </Button>
          </View>
        </If>

        <If when={archiveMsg()}>
          {(m) => <Text style={{ fontSize: 10, color: tokens().success }}>{m()}</Text>}
        </If>
        <Scroll style={{ flex: 1, minHeight: 0 }}>
          <Text style={{ fontSize: 11, color: tokens().textPrimary }}>
            {selectedFileContent()}
          </Text>
        </Scroll>
      </View>
    </View>
  );
}
