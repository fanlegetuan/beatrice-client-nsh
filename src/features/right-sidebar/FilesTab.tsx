import { Clipboard, Image, Picker, Scroll, Text, View, effect, signal } from "nsh";
import { Button, Editor, Input, TextView } from "nsh/base";
import { Mermaid } from "beatrice-native";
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
import { openImageLightbox, openMermaidLightbox } from "../../state/lightboxStore";
import { soloView } from "../../state/m3Store";
import {
  gitIgnoredPathsByWorkspace,
  refreshGitIgnoredForWorkspaceAction,
  transferSshFileChunkedAction,
  writeBinaryWorkspaceFileAction,
} from "../../state/p2NodeStore";
import { activeTheme } from "../../theme/themeStore";
import { DEMO_FILE_CONTENTS } from "../../transport/mockScenario";
import { listWorkspaceDir, writeWorkspaceFile } from "../../transport/nodeClient";
import {
  createWorkspaceDir,
  deleteWorkspacePath,
  downloadWorkspaceFile,
  extractWorkspaceArchive,
  grepWorkspaceFiles,
  renameWorkspacePath,
  uploadWorkspaceFile,
} from "../../transport/nodeM3Client";
import { parseSshProjectWorkingDir } from "../../protocol/awbProfile";
import type { WorkspaceGrepMatch } from "../../transport/types";

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

type FilePreviewKind = "code" | "markdown" | "svg" | "image" | "pdf" | "drawio";

function classifyFileKind(path: string): FilePreviewKind {
  const lower = path.toLowerCase();
  if (lower.endsWith(".md") || lower.endsWith(".markdown") || lower.endsWith(".mdx")) return "markdown";
  if (lower.endsWith(".svg")) return "svg";
  if (/\.(png|jpe?g|gif|webp|bmp|ico)$/.test(lower)) return "image";
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".drawio")) return "drawio";
  return "code";
}

function drawioXmlToMermaid(xml: string): string {
  const labels = [...xml.matchAll(/value="([^"]+)"/g)]
    .map((m) => m[1].replace(/<[^>]+>/g, "").trim())
    .filter((v) => v.length > 0 && v.length < 48)
    .slice(0, 8);
  if (labels.length === 0) return "flowchart LR\n  A[Drawio Diagram] --> B[XML Source]";
  const lines = ["flowchart LR"];
  labels.forEach((lbl, i) => {
    const safe = lbl.replace(/["[\]]/g, "");
    if (i === 0) lines.push(`  N${i}["${safe}"]`);
    else lines.push(`  N${i - 1} --> N${i}["${safe}"]`);
  });
  return lines.join("\n");
}

/** Right Sidebar workspace browser with Code Editor, dirty-save, Markdown/SVG/PDF/Drawio previews, grep, rename, delete, download, upload, and mkdir. */
export function FilesTab() {
  const tokens = () => activeTheme().tokens;
  const newDirDraft = signal("");
  const archiveMsg = signal<string | null>(null);
  const grepDraft = signal("");
  const grepMatches = signal<WorkspaceGrepMatch[]>([]);
  const grepActive = signal(false);
  const renamingPath = signal<string | null>(null);
  const renameDraft = signal("");
  const editorDraft = signal("");
  const editorBaseline = signal("");
  const renderPreviewMode = signal(false);
  const savingFile = signal(false);

  effect(() => {
    const content = selectedFileContent();
    const path = selectedFilePath();
    editorDraft.set(content);
    editorBaseline.set(content);
    const kind = classifyFileKind(path);
    renderPreviewMode.set(kind === "svg" || kind === "image" || kind === "pdf" || kind === "drawio");
  });

  const isDirty = () => Boolean(selectedFilePath()) && editorDraft() !== editorBaseline();
  const fileKind = () => classifyFileKind(selectedFilePath());

  async function safeOpenFile(relPath: string): Promise<void> {
    if (isDirty() && selectedFilePath() !== relPath) {
      const ok = await requestConfirm({
        testID: "confirm-dialog",
        title: tr("browse.unsavedTitle"),
        description: `${selectedFilePath()} — ${tr("browse.unsavedDesc")}`,
        destructive: true,
      });
      if (!ok) return;
    }
    await openWorkspaceFile(relPath);
  }

  async function handleSaveEditor(): Promise<void> {
    const target = selectedFilePath();
    if (!target || !isDirty()) return;
    savingFile.set(true);
    try {
      const nextText = editorDraft();
      if (connectionMode() === "real") {
        const creds = credentials();
        const ws = activeWorkspace();
        if (creds && ws) {
          await writeWorkspaceFile(creds, ws.rootUri, target, nextText, refreshCurrentCredentials);
        }
      }
      selectedFileContent.set(nextText);
      editorBaseline.set(nextText);
      showToast({ title: `${tr("browse.saved")}: ${target}`, tone: "success" });
    } catch (err) {
      showToast({ title: err instanceof Error ? err.message : String(err), tone: "error" });
    } finally {
      savingFile.set(false);
    }
  }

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

  function triggerBrowserDownload(
    filename: string,
    bytes: Uint8Array,
    contentType = "application/octet-stream",
  ): boolean {
    try {
      const g = globalThis as unknown as {
        document?: {
          createElement?: (tag: string) => {
            href: string;
            download: string;
            style?: { display?: string };
            click: () => void;
            remove?: () => void;
          };
          body?: { appendChild?: (node: unknown) => void };
        };
        URL?: { createObjectURL?: (b: Blob) => string; revokeObjectURL?: (u: string) => void };
      };
      if (!g.document?.createElement || !g.URL?.createObjectURL || typeof Blob === "undefined") {
        return false;
      }
      const normalized = new Uint8Array(bytes.byteLength);
      normalized.set(bytes);
      const blob = new Blob([normalized], { type: contentType });
      const blobUrl = g.URL.createObjectURL(blob);
      const anchor = g.document.createElement("a");
      anchor.href = blobUrl;
      anchor.download = filename;
      if (anchor.style) anchor.style.display = "none";
      g.document.body?.appendChild?.(anchor);
      anchor.click();
      anchor.remove?.();
      setTimeout(() => {
        try {
          g.URL?.revokeObjectURL?.(blobUrl);
        } catch {
          // Ignore URL cleanup error
        }
      }, 1500);
      return true;
    } catch {
      return false;
    }
  }

  async function handleDownloadSelected(): Promise<void> {
    const target = selectedFilePath();
    if (!target) return;
    if (connectionMode() === "demo") {
      const text = editorDraft();
      const parts = target.split("/");
      const filename = parts[parts.length - 1] || "download.txt";
      const downloaded = triggerBrowserDownload(
        filename,
        new TextEncoder().encode(text),
        "text/plain;charset=utf-8",
      );
      if (!downloaded) {
        void Clipboard.writeText(text).catch(() => undefined);
      }
      showToast({ title: `${tr("rsb.files.downloaded")}: ${filename}`, tone: "success" });
      return;
    }
    const creds = credentials();
    const ws = activeWorkspace();
    if (!creds || !ws) return;
    try {
      const res = await downloadWorkspaceFile(creds, ws.rootUri, target, refreshCurrentCredentials);
      const downloaded = triggerBrowserDownload(res.filename, res.bytes, res.contentType);
      if (!downloaded) {
        void Clipboard.writeText(res.content).catch(() => undefined);
      }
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
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: tokens().surfaceCard,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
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
        <View style={{ flexDirection: "row", gap: 4, flexShrink: 0 }}>
          <If when={Boolean(filesDirPath())}>
            <Button testID="rsb-files-up-btn" onPress={navigateUp} style={chipBtnStyle()}>
              <Icon name="folder-up" size={12} color={tokens().textPrimary} />
            </Button>
          </If>
          <Button
            testID="rsb-files-open-browse"
            onPress={() => soloView.set("workdir-browse")}
            style={chipBtnStyle()}
          >
            <Icon name="maximize-2" size={11} color={tokens().accentBg} />
          </Button>
          <Button
            testID="rsb-files-upload-btn"
            onPress={() => {
              void handleUploadToWorkspace();
            }}
            style={chipBtnStyle()}
          >
            <Icon name="upload" size={12} color={tokens().textPrimary} />
            <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{tr("rsb.upload")}</Text>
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
                      void safeOpenFile(m().path);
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

      <View style={{ flexDirection: "row", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
        <Button
          testID="rsb-files-gitignore-btn"
          onPress={() => {
            const wsUri = activeWorkspace()?.rootUri ?? "";
            const paths = filesEntries().map((e) => e.path);
            void refreshGitIgnoredForWorkspaceAction(
              connectionMode(),
              credentials(),
              wsUri,
              paths,
              refreshCurrentCredentials,
            );
          }}
          style={{ ...chipBtnStyle(), paddingVertical: 3 }}
        >
          <Text style={{ fontSize: 10, color: tokens().textSecondary }}>
            {`${tr("rsb.files.gitIgnore")} (${(gitIgnoredPathsByWorkspace()[activeWorkspace()?.rootUri ?? ""] ?? []).length})`}
          </Text>
        </Button>
        <If when={activeWorkspace()?.kind === "ssh"}>
          <Button
            testID="rsb-files-ssh-chunk-read-btn"
            onPress={async () => {
              const ws = activeWorkspace();
              const relPath = selectedFilePath() || "";
              if (!ws || !relPath) {
                showToast({ title: tr("rsb.files.selectFirst"), tone: "info" });
                return;
              }
              const parsed = parseSshProjectWorkingDir(ws.rootUri);
              if (!parsed) return;
              const absRemotePath = relPath.startsWith("/")
                ? relPath
                : `${parsed.dir.replace(/\/+$/, "")}/${relPath.replace(/^\/+/, "")}`;
              const readRes = await transferSshFileChunkedAction(
                connectionMode(),
                credentials(),
                { kind: "read", host: parsed.host, remotePath: absRemotePath },
                refreshCurrentCredentials,
              );
              if (readRes.bytes) {
                const text = new TextDecoder().decode(readRes.bytes);
                selectedFileContent.set(text);
                editorDraft.set(text);
                editorBaseline.set(text);
              }
              showToast({ title: `${tr("rsb.files.sshChunkRead")} (${readRes.size ?? 0} B)`, tone: "info" });
            }}
            style={{ ...chipBtnStyle(), paddingVertical: 3 }}
          >
            <Text style={{ fontSize: 10, color: tokens().textSecondary }}>{tr("rsb.files.sshChunkRead")}</Text>
          </Button>
        </If>
        <Button
          testID="rsb-files-chunk-sync-btn"
          onPress={async () => {
            const ws = activeWorkspace();
            if (!ws) return;
            const relPath = selectedFilePath() || "";
            if (!relPath) {
              showToast({ title: tr("rsb.files.selectFirst"), tone: "info" });
              return;
            }
            const currentDraft = editorDraft() ?? selectedFileContent() ?? "";
            if (ws.kind === "ssh") {
              const parsed = parseSshProjectWorkingDir(ws.rootUri);
              if (!parsed) {
                showToast({ title: tr("rsb.files.invalidSshUri"), tone: "error" });
                return;
              }
              const cleanRel = relPath
                .replace(/\\/g, "/")
                .split("/")
                .filter((seg) => seg && seg !== "." && seg !== "..")
                .join("/");
              const baseDir = parsed.dir.replace(/\\/g, "/").replace(/\/+$/, "");
              const absRemotePath = baseDir ? `${baseDir}/${cleanRel}` : `/${cleanRel}`;
              const payloadBytes = new TextEncoder().encode(currentDraft);
              await transferSshFileChunkedAction(
                connectionMode(),
                credentials(),
                { kind: "write", host: parsed.host, remotePath: absRemotePath, bytes: payloadBytes },
                refreshCurrentCredentials,
              );
              selectedFileContent.set(currentDraft);
              editorBaseline.set(currentDraft);
              showToast({ title: `${tr("rsb.files.sshChunkSaved")} (${payloadBytes.length} B)`, tone: "success" });
            } else {
              const res = await writeBinaryWorkspaceFileAction(
                connectionMode(),
                credentials(),
                ws.rootUri,
                relPath,
                encodeUtf8Base64(currentDraft),
                refreshCurrentCredentials,
              );
              selectedFileContent.set(currentDraft);
              editorBaseline.set(currentDraft);
              showToast({ title: `${tr("rsb.files.binarySaved")}: ${res.path} (${res.size} B)`, tone: "success" });
            }
          }}
          style={{ ...chipBtnStyle(), paddingVertical: 3 }}
        >
          <Text style={{ fontSize: 10, color: tokens().textSecondary }}>
            {activeWorkspace()?.kind === "ssh" ? tr("rsb.files.sshChunkSave") : tr("rsb.files.binarySave")}
          </Text>
        </Button>
      </View>

      <Scroll style={{ flex: 1, minHeight: 0 }}>
        <View style={{ gap: 6 }}>
          <If when={filesEntries().length === 0}>
            <Text style={{ fontSize: 12, color: tokens().textTertiary }}>{tr("rsb.filesEmpty")}</Text>
          </If>
          <Each of={filesEntries()} key={(entry) => entry.path}>
            {(entry) => {
              const isIgnored = () =>
                (gitIgnoredPathsByWorkspace()[activeWorkspace()?.rootUri ?? ""] ?? []).includes(
                  entry().path,
                );
              return (
              <Button
                testID={`rsb-file-${entry().name}`}
                onPress={() => {
                  if (entry().type === "dir") {
                    void navigateFilesDir(entry().path);
                  } else {
                    void safeOpenFile(entry().path);
                  }
                }}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  borderRadius: 7,
                  borderWidth: 1,
                  borderColor:
                    selectedFilePath() === entry().path ? tokens().accentBg : tokens().borderSubtle,
                  backgroundColor:
                    selectedFilePath() === entry().path ? tokens().accentSoft : tokens().surfaceCard,
                  opacity: isIgnored() ? 0.55 : 1,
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
                        color: isIgnored() ? tokens().textTertiary : tokens().textPrimary,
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
              );
            }}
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
        <Button
          testID="rsb-files-newfile-btn"
          onPress={async () => {
            const raw = newDirDraft().trim().replace(/^\/+|\/+$/g, "");
            if (!raw) return;
            const rel = filesDirPath() ? `${filesDirPath()}/${raw}` : raw;
            if (connectionMode() === "demo") {
              if (filesEntries().some((e) => e.path === rel || e.name === raw)) {
                showToast({ title: `${raw} already exists`, tone: "error" });
                return;
              }
              newDirDraft.set("");
              filesEntries.update((list) => [
                { name: raw, path: rel, type: "file", size: 0 },
                ...list,
              ]);
              selectedFilePath.set(rel);
              selectedFileContent.set("");
              showToast({ title: `${tr("rsb.newFile")}: ${raw}`, tone: "success" });
              return;
            }
            const creds = credentials();
            const ws = activeWorkspace();
            if (!creds || !ws) return;
            try {
              const parentDir = rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "";
              const fileName = rel.includes("/") ? rel.slice(rel.lastIndexOf("/") + 1) : rel;
              const existingEntries = await listWorkspaceDir(creds, ws.rootUri, parentDir, refreshCurrentCredentials).catch(() => filesEntries());
              if (existingEntries.some((e) => e.name === fileName || e.path === rel)) {
                showToast({ title: `${fileName} already exists`, tone: "error" });
                return;
              }
              newDirDraft.set("");
              await writeWorkspaceFile(creds, ws.rootUri, rel, "", refreshCurrentCredentials);
              showToast({ title: `${tr("rsb.newFile")}: ${raw}`, tone: "success" });
              await navigateFilesDir(filesDirPath());
              await safeOpenFile(rel);
            } catch (err) {
              showToast({ title: err instanceof Error ? err.message : String(err), tone: "error" });
            }
          }}
          style={{ ...chipBtnStyle(), paddingVertical: 5 }}
        >
          <Icon name="plus" size={12} color={tokens().textPrimary} />
          <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{tr("rsb.newFile")}</Text>
        </Button>
      </View>

      <View
        testID="rsb-file-preview"
        style={{
          height: 220,
          padding: 8,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: isDirty() ? tokens().warning : tokens().borderSubtle,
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
            {`${selectedFilePath() || "-"}${isDirty() ? " •" : ""}`}
          </Text>
          <If when={Boolean(selectedFilePath())}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
              <If when={isDirty()}>
                <Button
                  testID="rsb-file-save-btn"
                  onPress={() => {
                    void handleSaveEditor();
                  }}
                  style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 5, backgroundColor: tokens().accentBg }}
                >
                  <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().accentFg }}>
                    {savingFile() ? "…" : tr("team.settings.save")}
                  </Text>
                </Button>
              </If>
              <If when={fileKind() === "markdown" || fileKind() === "svg" || fileKind() === "drawio"}>
                <Button
                  testID="rsb-file-preview-toggle"
                  onPress={() => renderPreviewMode.set(!renderPreviewMode())}
                  style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
                >
                  <Text style={{ fontSize: 10, color: tokens().textSecondary }}>
                    {renderPreviewMode() ? tr("solo.plan.mode.edit") : tr("browse.preview")}
                  </Text>
                </Button>
              </If>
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

        <View style={{ flex: 1, minHeight: 0 }}>
          <If
            when={renderPreviewMode() && fileKind() === "pdf"}
            else={
              <If
                when={renderPreviewMode() && (fileKind() === "svg" || fileKind() === "image")}
                else={
                  <If
                    when={renderPreviewMode() && fileKind() === "drawio"}
                    else={
                      <If
                        when={renderPreviewMode() && fileKind() === "markdown"}
                        else={
                          <Editor
                            testID="rsb-file-code-editor"
                            value={editorDraft()}
                            language={selectedFilePath() || "plaintext"}
                            lineNumbers
                            onChange={({ value }) => editorDraft.set(value)}
                            style={{ flex: 1 }}
                          />
                        }
                      >
                        <Scroll style={{ flex: 1 }}>
                          <TextView markdown={editorDraft()} options={{ math: true, alerts: true }} selectable />
                        </Scroll>
                      </If>
                    }
                  >
                    <View testID="rsb-drawio-preview" style={{ flex: 1, gap: 4 }}>
                      <Button
                        onPress={() => {
                          const mmd = drawioXmlToMermaid(editorDraft());
                          openMermaidLightbox(Mermaid.renderDataUri(mmd), mmd, selectedFilePath());
                        }}
                        style={{ flex: 1 }}
                      >
                        <Image
                          src={Mermaid.renderDataUri(drawioXmlToMermaid(editorDraft()))}
                          style={{ width: "100%", height: 150, objectFit: "contain" }}
                        />
                      </Button>
                    </View>
                  </If>
                }
              >
                <Button
                  testID="rsb-image-preview-btn"
                  onPress={() => {
                    const uri =
                      fileKind() === "svg"
                        ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(editorDraft())}`
                        : editorDraft();
                    openImageLightbox(uri, selectedFilePath());
                  }}
                  style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
                >
                  <Image
                    src={
                      fileKind() === "svg"
                        ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(editorDraft())}`
                        : editorDraft()
                    }
                    style={{ width: "100%", height: 150, objectFit: "contain" }}
                  />
                </Button>
              </If>
            }
          >
            <View
              testID="rsb-pdf-preview-card"
              style={{
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                padding: 10,
                borderRadius: 6,
                backgroundColor: tokens().surfaceElevated,
              }}
            >
              <Icon name="file-text" size={20} color={tokens().accentBg} />
              <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textPrimary }}>
                {`PDF Document · ${selectedFilePath()}`}
              </Text>
              <Text style={{ fontSize: 10, color: tokens().textTertiary }}>
                {`${editorDraft().length} bytes loaded · Click download to inspect full PDF stream`}
              </Text>
            </View>
          </If>
        </View>
      </View>
    </View>
  );
}
