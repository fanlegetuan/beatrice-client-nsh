import { Image, Scroll, Text, View } from "nsh";
import { Button, Editor, Input, TextView } from "nsh/base";
import { Mermaid } from "beatrice-native";
import { Icon } from "../../components/Icon";
import { tr } from "../../i18n";
import { openImageLightbox, openMermaidLightbox } from "../../state/lightboxStore";
import { activeTheme } from "../../theme/themeStore";
import { InlineHtmlPreview } from "./files/InlineHtmlPreview";
import { isHtmlFilePath } from "./files/fileBrowserViewsModel";

export type FilePreviewKind = "code" | "markdown" | "html" | "svg" | "image" | "pdf" | "drawio";

export function classifyFileKind(path: string): FilePreviewKind {
  const lower = path.toLowerCase();
  if (lower.endsWith(".md") || lower.endsWith(".markdown") || lower.endsWith(".mdx")) return "markdown";
  if (isHtmlFilePath(lower)) return "html";
  if (lower.endsWith(".svg")) return "svg";
  if (/\.(png|jpe?g|gif|webp|bmp|ico)$/.test(lower)) return "image";
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".drawio")) return "drawio";
  return "code";
}

export function drawioXmlToMermaid(xml: string): string {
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

export interface FilePreviewPaneProps {
  selectedFilePath: () => string;
  editorDraft: () => string;
  onChangeDraft: (next: string) => void;
  isDirty: () => boolean;
  savingFile: () => boolean;
  renderPreviewMode: () => boolean;
  previewActive?: boolean;
  onTogglePreviewMode: () => void;
  renamingPath: () => string | null;
  renameDraft: () => string;
  onChangeRenameDraft: (next: string) => void;
  archiveMsg: () => string | null;
  onSave: () => void;
  onExtract: () => void;
  onStartRename: () => void;
  onCommitRename: () => void;
  onDownload: () => void;
  onDelete: () => void;
}

/** Right Sidebar file preview & inline code editor pane supporting Markdown, HTML, SVG, Image, PDF, and Draw.io diagrams. */
export function FilePreviewPane(props: FilePreviewPaneProps) {
  const tokens = () => activeTheme().tokens;
  const fileKind = () => classifyFileKind(props.selectedFilePath());

  return (
    <View
      testID="rsb-file-preview"
      style={{
        height: 220,
        padding: 8,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: props.isDirty() ? tokens().warning : tokens().borderSubtle,
        backgroundColor: tokens().surfaceCard,
        gap: 6,
      }}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
        <Text
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: 12,
            fontWeight: "700",
            color: tokens().textSecondary,
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {`${props.selectedFilePath() || "-"}${props.isDirty() ? " •" : ""}`}
        </Text>
        <If when={Boolean(props.selectedFilePath())}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
            <If when={props.isDirty()}>
              <Button
                testID="rsb-file-save-btn"
                onPress={() => props.onSave()}
                style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, backgroundColor: tokens().accentBg }}
              >
                <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>
                  {props.savingFile() ? "…" : tr("team.settings.save")}
                </Text>
              </Button>
            </If>
            <If when={fileKind() === "markdown" || fileKind() === "html" || fileKind() === "svg" || fileKind() === "drawio"}>
              <Button
                testID="rsb-file-preview-toggle"
                onPress={() => props.onTogglePreviewMode()}
                style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
              >
                <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                  {props.renderPreviewMode() ? tr("solo.plan.mode.edit") : tr("browse.preview")}
                </Text>
              </Button>
            </If>
            <If when={props.selectedFilePath().toLowerCase().endsWith(".zip")}>
              <Button
                testID="rsb-files-extract-btn"
                onPress={() => props.onExtract()}
                style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, backgroundColor: tokens().accentSoft }}
              >
                <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentBg }}>
                  {tr("rsb.extractZip")}
                </Text>
              </Button>
            </If>
            <Button
              testID="rsb-file-rename-btn"
              onPress={() => props.onStartRename()}
              style={{ width: 22, height: 22, borderRadius: 6, backgroundColor: tokens().surfaceElevated, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="pencil" size={11} color={tokens().textSecondary} />
            </Button>
            <Button
              testID="rsb-file-download-btn"
              onPress={() => props.onDownload()}
              style={{ width: 22, height: 22, borderRadius: 6, backgroundColor: tokens().surfaceElevated, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="download" size={11} color={tokens().textSecondary} />
            </Button>
            <Button
              testID="rsb-file-delete-btn"
              onPress={() => props.onDelete()}
              style={{ width: 22, height: 22, borderRadius: 6, backgroundColor: tokens().surfaceElevated, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="trash-2" size={11} color={tokens().destructive} />
            </Button>
          </View>
        </If>
      </View>

      <If when={Boolean(props.renamingPath())}>
        <View style={{ flexDirection: "row", gap: 4, alignItems: "center" }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Input
              testID="rsb-file-rename-input"
              value={props.renameDraft()}
              onChange={({ value }) => props.onChangeRenameDraft(value)}
              onSubmit={() => props.onCommitRename()}
              style={{
                paddingHorizontal: 7,
                paddingVertical: 3,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: tokens().accentBg,
                backgroundColor: tokens().chatInputBg,
                fontSize: 12,
                color: tokens().textPrimary,
              }}
            />
          </View>
          <Button
            testID="rsb-file-rename-submit"
            onPress={() => props.onCommitRename()}
            style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().accentBg }}
          >
            <Icon name="check" size={11} color={tokens().accentFg} />
          </Button>
        </View>
      </If>

      <If when={props.archiveMsg()}>
        {(m) => <Text style={{ fontSize: 11, color: tokens().success }}>{m()}</Text>}
      </If>

      <View style={{ flex: 1, minHeight: 0 }}>
        <If
          when={props.renderPreviewMode() && fileKind() === "pdf"}
          else={
            <If
              when={props.renderPreviewMode() && fileKind() === "html"}
              else={
                <If
                  when={props.renderPreviewMode() && (fileKind() === "svg" || fileKind() === "image")}
                  else={
                    <If
                      when={props.renderPreviewMode() && fileKind() === "drawio"}
                      else={
                        <If
                          when={props.renderPreviewMode() && fileKind() === "markdown"}
                          else={
                            <Editor
                              testID="rsb-file-code-editor"
                              value={props.editorDraft()}
                              language={props.selectedFilePath() || "plaintext"}
                              lineNumbers
                              onChange={({ value }) => props.onChangeDraft(value)}
                              style={{ flex: 1 }}
                            />
                          }
                        >
                          <Scroll style={{ flex: 1 }}>
                            <TextView markdown={props.editorDraft()} options={{ math: true, alerts: true }} selectable />
                          </Scroll>
                        </If>
                      }
                    >
                      <View testID="rsb-drawio-preview" style={{ flex: 1, gap: 4 }}>
                        <Button
                          onPress={() => {
                            const mmd = drawioXmlToMermaid(props.editorDraft());
                            openMermaidLightbox(Mermaid.renderDataUri(mmd), mmd, props.selectedFilePath());
                          }}
                          style={{ flex: 1 }}
                        >
                          <Image
                            src={Mermaid.renderDataUri(drawioXmlToMermaid(props.editorDraft()))}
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
                          ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(props.editorDraft())}`
                          : props.editorDraft();
                      openImageLightbox(uri, props.selectedFilePath());
                    }}
                    style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
                  >
                    <Image
                      src={
                        fileKind() === "svg"
                          ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(props.editorDraft())}`
                          : props.editorDraft()
                      }
                      style={{ width: "100%", height: 150, objectFit: "contain" }}
                    />
                  </Button>
                </If>
              }
            >
              <InlineHtmlPreview
                relPath={props.selectedFilePath()}
                htmlContent={props.editorDraft()}
                active={props.previewActive}
              />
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
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
              {`PDF Document · ${props.selectedFilePath()}`}
            </Text>
            <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
              {`${props.editorDraft().length} bytes loaded · Click download to inspect full PDF stream`}
            </Text>
          </View>
        </If>
      </View>
    </View>
  );
}
