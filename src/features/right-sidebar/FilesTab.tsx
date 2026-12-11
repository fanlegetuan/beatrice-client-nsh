import { Picker, Scroll, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { showToast } from "../../components/ui";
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
import {
  createWorkspaceDir,
  extractWorkspaceArchive,
  uploadWorkspaceFile,
} from "../../transport/nodeM3Client";

/** Right Sidebar workspace browser with upload, mkdir, zip extract, and file preview. */
export function FilesTab() {
  const tokens = () => activeTheme().tokens;
  const newDirDraft = signal("");
  const archiveMsg = signal<string | null>(null);

  function navigateUp(): void {
    const cur = filesDirPath();
    if (!cur) return;
    const parts = cur.split("/").filter(Boolean);
    parts.pop();
    void navigateFilesDir(parts.join("/"));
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
        <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textSecondary }}>
          {filesDirPath() ? `/${filesDirPath()}` : "/"}
        </Text>
        <View style={{ flexDirection: "row", gap: 6 }}>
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
            <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{tr("rsb.refresh")}</Text>
          </Button>
        </View>
      </View>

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
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                    <Icon
                      name={entry().type === "dir" ? "folder" : "file-code"}
                      size={14}
                      color={tokens().textSecondary}
                    />
                    <Text style={{ fontSize: 12, fontWeight: "500", color: tokens().textPrimary }}>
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
        <View style={{ flex: 1 }}>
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
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textSecondary }}>
            {selectedFilePath()}
          </Text>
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
        </View>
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
