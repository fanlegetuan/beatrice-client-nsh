/**
 * ToolPayloadLightbox — full-screen overlay for inspecting tool payloads in 3 modes:
 * - `diff`: multi-file edit diffs via `MarkdownDiffBlock`
 * - `json`: formatted `Input` JSON + optional `Result` output
 * - `text`: plain text viewer or opt-in editor (`textEdit` with Cancel / Save footer)
 *
 * Upstream source: `components/chat/ToolPayloadLightbox.tsx` (80vw/80vh card, max 1600x1200,
 * `h-14` 56px toolbar, backdrop/Esc close, bottom Esc hint footer).
 */
import { Clipboard, Scroll, Text, View, effect, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { tr, trVars } from "../../i18n";
import { reportSilentError } from "../../state/diagnosticsStore";
import {
  closeToolPayloadLightbox,
  toolPayloadLightboxState,
} from "../../state/lightboxStore";
import { lightboxOverlayColor, themeShadow } from "../../theme/elevation";
import { FONT, FONT_CODE, LINE_HEIGHT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { beatriceTooltip, showToast } from "../ui";
import { MarkdownDiffBlock } from "./MarkdownDiffBlock";
import {
  buildUnifiedDiffFromStrings,
  fileBasename,
  formatToolPayloadCopyText,
} from "./chatMediaModel";

export function ToolPayloadLightbox() {
  const tokens = () => activeTheme().tokens;
  const state = () => toolPayloadLightboxState();
  const draftText = signal("");

  effect(() => {
    const st = state();
    if (st && st.payload.kind === "text") {
      draftText.set(st.payload.text);
    } else {
      draftText.set("");
    }
  });

  const cardBg = () => themeColor("msg-tool-card-bg", tokens().surfaceCard);
  const cardBorder = () => themeColor("msg-tool-card-border", tokens().borderDefault);
  const cardText = () => themeColor("msg-tool-card-text", tokens().textPrimary);
  const cardMuted = () => themeColor("msg-tool-card-chevron", tokens().textSecondary);
  const inlineHover = () => themeColor("msg-code-inline-bg", tokens().surfaceHover);
  const codeBg = () => themeColor("msg-code-block-bg", tokens().surfaceElevated);
  const codeBorder = () => themeColor("msg-code-block-border", tokens().borderSubtle);
  const toolbarFg = () => themeColor("lightbox-toolbar-fg", tokens().textSecondary);
  const toolbarBorder = () => themeColor("lightbox-toolbar-border", tokens().borderDefault);

  const iconBtnStyle = {
    width: SPACE["8"],
    height: SPACE["8"],
    borderRadius: RADIUS.full,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  };

  return (
    <If when={state()}>
      {(st) => {
        const payload = () => st().payload;
        const diffFiles = () => {
          const p = payload();
          return p.kind === "diff" ? p.files : [];
        };
        const singleDiffFile = () => (diffFiles().length === 1 ? diffFiles()[0] : null);
        const isEditingText = () => payload().kind === "text" && st().textEdit !== undefined;

        const displayName = () => {
          const p = payload();
          if (p.kind === "diff") {
            const single = singleDiffFile();
            return single
              ? fileBasename(single.filePath)
              : trVars("chat.agentActionRow.fileChange.files", { count: p.files.length });
          }
          return p.title;
        };

        const fullTitle = () => {
          const p = payload();
          return p.kind === "diff" ? p.files.map((f) => f.filePath).join("\n") : p.title;
        };

        const handleCopyTitle = () => {
          void Clipboard.writeText(fullTitle())
            .then(() =>
              showToast({
                title:
                  payload().kind === "diff"
                    ? tr("chat.lightbox.pathCopied")
                    : tr("chat.lightbox.copied"),
                tone: "success",
              }),
            )
            .catch((err) => {
              reportSilentError("ToolPayloadLightbox.copyTitle", err);
              showToast({ title: tr("chat.media.copyFailed"), tone: "error" });
            });
        };

        const handleCopyContent = () => {
          const text = formatToolPayloadCopyText(
            payload(),
            isEditingText() ? draftText() : undefined,
          );
          void Clipboard.writeText(text)
            .then(() => showToast({ title: tr("chat.lightbox.contentCopied"), tone: "success" }))
            .catch((err) => {
              reportSilentError("ToolPayloadLightbox.copyContent", err);
              showToast({ title: tr("chat.media.copyFailed"), tone: "error" });
            });
        };

        const handleRevealFile = () => {
          const single = singleDiffFile();
          const cb = st().onRevealFile;
          if (!single || !cb) return;
          closeToolPayloadLightbox();
          cb(single.filePath);
        };

        const handleSaveText = () => {
          const editCfg = st().textEdit;
          if (!editCfg || payload().kind !== "text") return;
          editCfg.onSave(draftText());
          closeToolPayloadLightbox();
        };

        const jsonInputText = () => {
          const p = payload();
          if (p.kind !== "json") return "";
          try {
            return JSON.stringify(p.toolInput, null, 2) ?? String(p.toolInput);
          } catch {
            return String(p.toolInput);
          }
        };

        return (
          <View
            testID="tool-payload-lightbox"
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: lightboxOverlayColor(),
              alignItems: "center",
              justifyContent: "center",
              padding: SPACE["6"],
              zIndex: 82,
            }}
          >
            {/* Backdrop click-to-close layer */}
            <Button
              testID="tool-payload-lightbox-backdrop"
              accessibilityLabel={tr("chat.lightbox.close")}
              onPress={closeToolPayloadLightbox}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                backgroundColor: "transparent",
              }}
            >
              <View />
            </Button>

            {/* Doc Card: 80% x 80%, max 1600 x 1200 */}
            <View
              testID="tool-payload-lightbox-card"
              style={{
                width: "80%",
                height: "80%",
                maxWidth: 1600,
                maxHeight: 1200,
                borderRadius: RADIUS.xl,
                borderWidth: 1,
                borderColor: cardBorder(),
                backgroundColor: cardBg(),
                overflow: "hidden",
                boxShadow: themeShadow("softPanel"),
              }}
            >
              {/* Toolbar: h-14 (56px) px-5 */}
              <View
                style={{
                  height: 56,
                  flexShrink: 0,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingHorizontal: SPACE["5"],
                  borderBottomWidth: 1,
                  borderBottomColor: cardBorder(),
                  gap: SPACE["3"],
                }}
              >
                <Button
                  testID="tool-payload-lightbox-title-btn"
                  tooltip={beatriceTooltip(
                    payload().kind === "diff"
                      ? tr("chat.lightbox.clickToCopyPath")
                      : tr("chat.lightbox.clickToCopy"),
                  )}
                  onPress={handleCopyTitle}
                  hoverStyle={{ backgroundColor: inlineHover() }}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: SPACE["2"],
                    borderRadius: RADIUS.full,
                    paddingHorizontal: SPACE["1.5"],
                    paddingVertical: SPACE["0.5"],
                  }}
                >
                  <Icon
                    name={singleDiffFile() ? "file-code" : "file-text"}
                    size={16}
                    color={cardMuted()}
                  />
                  <Text
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: FONT.sm,
                      fontWeight: WEIGHT.semibold,
                      color: cardText(),
                      numberOfLines: 1,
                      textOverflow: "ellipsis",
                    }}
                  >
                    {displayName()}
                  </Text>
                </Button>

                <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"], flexShrink: 0 }}>
                  <If
                    when={
                      st().allowRevealFile !== false &&
                      Boolean(singleDiffFile()) &&
                      Boolean(st().onRevealFile)
                    }
                  >
                    <Button
                      testID="tool-payload-lightbox-reveal-btn"
                      tooltip={beatriceTooltip(tr("chat.lightbox.openInExplorer"))}
                      onPress={handleRevealFile}
                      hoverStyle={{ backgroundColor: inlineHover() }}
                      style={iconBtnStyle}
                    >
                      <Icon name="folder" size={18} color={cardMuted()} />
                    </Button>
                  </If>

                  <Button
                    testID="tool-payload-lightbox-copy-btn"
                    tooltip={beatriceTooltip(tr("chat.lightbox.copyContent"))}
                    onPress={handleCopyContent}
                    hoverStyle={{ backgroundColor: inlineHover() }}
                    style={iconBtnStyle}
                  >
                    <Icon name="copy" size={18} color={cardMuted()} />
                  </Button>

                  <Button
                    testID="tool-payload-lightbox-close-btn"
                    tooltip={beatriceTooltip(tr("chat.lightbox.close"))}
                    onPress={closeToolPayloadLightbox}
                    hoverStyle={{ backgroundColor: inlineHover() }}
                    style={iconBtnStyle}
                  >
                    <Icon name="x" size={20} color={cardMuted()} />
                  </Button>
                </View>
              </View>

              {/* Body */}
              <View style={{ flex: 1, minHeight: 0, paddingHorizontal: SPACE["5"], paddingVertical: SPACE["4"] }}>
                {/* Mode 1: diff */}
                <If when={payload().kind === "diff"}>
                  <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ gap: SPACE["3"] }}>
                    <Each of={diffFiles()} key={(f) => f.key}>
                      {(file) => (
                        <View style={{ gap: SPACE["2"], minWidth: 0 }}>
                          <If when={diffFiles().length > 1}>
                            <Text
                              style={{
                                fontSize: FONT.sm,
                                fontWeight: WEIGHT.medium,
                                color: cardText(),
                                numberOfLines: 1,
                                textOverflow: "ellipsis",
                              }}
                            >
                              {fileBasename(file().filePath)}
                            </Text>
                          </If>
                          <If
                            when={file().diffs.length > 0}
                            else={
                              <Text style={{ fontSize: FONT["13"], color: cardMuted() }}>
                                {tr("chat.agentActionRow.noContent")}
                              </Text>
                            }
                          >
                            <Each
                              of={file().diffs.map((diff, index) => ({ diff, index }))}
                              key={(entry) => entry.diff.key}
                            >
                              {(entry) => {
                                const rawDiffText = () => {
                                  const d = entry().diff;
                                  return "rawDiff" in d
                                    ? d.rawDiff
                                    : buildUnifiedDiffFromStrings(d.oldString, d.newString);
                                };
                                return (
                                  <View style={{ gap: SPACE["1"], minWidth: 0 }}>
                                    <If when={file().diffs.length > 1}>
                                      <Text style={{ fontSize: FONT.xs, color: cardMuted() }}>
                                        {entry().diff.label ??
                                          trVars("chat.lightbox.editIndex", {
                                            index: entry().index + 1,
                                            total: file().diffs.length,
                                          })}
                                      </Text>
                                    </If>
                                    <MarkdownDiffBlock raw={rawDiffText()} />
                                  </View>
                                );
                              }}
                            </Each>
                          </If>
                          <If when={Boolean(file().omittedDiffCount)}>
                            <Text style={{ fontSize: FONT.xs, color: cardMuted() }}>
                              {trVars("chat.lightbox.omittedDiffSegments", {
                                count: file().omittedDiffCount ?? 0,
                              })}
                            </Text>
                          </If>
                        </View>
                      )}
                    </Each>
                  </Scroll>
                </If>

                {/* Mode 2: text (read-only or opt-in editable) */}
                <If when={payload().kind === "text"}>
                  <If
                    when={isEditingText()}
                    else={
                      <Scroll
                        style={{
                          flex: 1,
                          minHeight: 0,
                          borderRadius: RADIUS.lg,
                          borderWidth: 1,
                          borderColor: codeBorder(),
                          backgroundColor: codeBg(),
                          padding: SPACE["3"],
                        }}
                      >
                        <Text
                          testID="tool-payload-lightbox-text-readonly"
                          style={{
                            fontFamily: FONT_CODE,
                            fontSize: FONT["13"],
                            lineHeight: LINE_HEIGHT.sm,
                            color: cardText(),
                          }}
                        >
                          {payload().kind === "text" ? (payload() as { kind: "text"; text: string }).text : ""}
                        </Text>
                      </Scroll>
                    }
                  >
                    <Input
                      testID="tool-payload-lightbox-text-editor"
                      multiline
                      value={draftText()}
                      onChange={({ value }) => draftText.set(value)}
                      style={{
                        flex: 1,
                        minHeight: 0,
                        width: "100%",
                        borderRadius: RADIUS.lg,
                        borderWidth: 1,
                        borderColor: codeBorder(),
                        backgroundColor: codeBg(),
                        padding: SPACE["3"],
                        fontFamily: FONT_CODE,
                        fontSize: FONT["13"],
                        lineHeight: LINE_HEIGHT.sm,
                        color: cardText(),
                      }}
                    />
                  </If>
                </If>

                {/* Mode 3: json */}
                <If when={payload().kind === "json"}>
                  <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ gap: SPACE["4"] }}>
                    <View style={{ gap: SPACE["1"] }}>
                      <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: cardMuted() }}>
                        Input
                      </Text>
                      <View
                        style={{
                          borderRadius: RADIUS.xl,
                          borderWidth: 1,
                          borderColor: codeBorder(),
                          backgroundColor: codeBg(),
                          padding: SPACE["3"],
                        }}
                      >
                        <Text
                          testID="tool-payload-lightbox-json-input"
                          style={{
                            fontFamily: FONT_CODE,
                            fontSize: FONT["13"],
                            lineHeight: LINE_HEIGHT.sm,
                            color: cardText(),
                          }}
                        >
                          {jsonInputText()}
                        </Text>
                      </View>
                    </View>
                    <If
                      when={
                        payload().kind === "json" &&
                        Boolean((payload() as { kind: "json"; toolResult?: string }).toolResult)
                      }
                    >
                      <View style={{ gap: SPACE["1"] }}>
                        <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: cardMuted() }}>
                          Result
                        </Text>
                        <View
                          style={{
                            borderRadius: RADIUS.xl,
                            borderWidth: 1,
                            borderColor: codeBorder(),
                            backgroundColor: codeBg(),
                            padding: SPACE["3"],
                          }}
                        >
                          <Text
                            testID="tool-payload-lightbox-json-result"
                            style={{
                              fontFamily: FONT_CODE,
                              fontSize: FONT["13"],
                              lineHeight: LINE_HEIGHT.sm,
                              color: cardText(),
                            }}
                          >
                            {payload().kind === "json"
                              ? (payload() as { kind: "json"; toolResult?: string }).toolResult ?? ""
                              : ""}
                          </Text>
                        </View>
                      </View>
                    </If>
                  </Scroll>
                </If>
              </View>

              {/* Optional edit footer */}
              <If when={isEditingText() && Boolean(st().textEdit)}>
                <View
                  style={{
                    flexShrink: 0,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "flex-end",
                    gap: SPACE["2"],
                    paddingHorizontal: SPACE["5"],
                    paddingVertical: SPACE["3"],
                    borderTopWidth: 1,
                    borderTopColor: cardBorder(),
                  }}
                >
                  <Button
                    testID="tool-payload-lightbox-cancel-btn"
                    onPress={closeToolPayloadLightbox}
                    hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                    style={{
                      height: SPACE["8"],
                      borderRadius: RADIUS.full,
                      borderWidth: 1,
                      borderColor: themeColor("border-default", tokens().borderDefault),
                      backgroundColor: themeColor("surface-elevated", tokens().surfaceCard),
                      paddingHorizontal: SPACE["4"],
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: FONT.xs,
                        fontWeight: WEIGHT.medium,
                        color: themeColor("text-secondary", tokens().textSecondary),
                      }}
                    >
                      {st().textEdit?.cancelLabel ?? ""}
                    </Text>
                  </Button>
                  <Button
                    testID="tool-payload-lightbox-save-btn"
                    onPress={handleSaveText}
                    hoverStyle={{ opacity: 0.9 }}
                    style={{
                      height: SPACE["8"],
                      borderRadius: RADIUS.full,
                      backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                      paddingHorizontal: SPACE["4"],
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: FONT.xs,
                        fontWeight: WEIGHT.medium,
                        color: themeColor("accent-pure-cta-fg", tokens().accentFg),
                      }}
                    >
                      {st().textEdit?.saveLabel ?? ""}
                    </Text>
                  </Button>
                </View>
              </If>
            </View>

            {/* Bottom Esc hint footer */}
            <View
              style={{
                marginTop: SPACE["5"],
                flexDirection: "row",
                alignItems: "center",
                gap: SPACE["2"],
              }}
            >
              <View
                style={{
                  borderRadius: RADIUS.sm,
                  borderWidth: 1,
                  borderColor: toolbarBorder(),
                  paddingHorizontal: SPACE["1.5"],
                  paddingVertical: 2,
                }}
              >
                <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: toolbarFg() }}>
                  Esc
                </Text>
              </View>
              <Text style={{ fontSize: FONT.xs, color: toolbarFg() }}>
                {tr("chat.textLightbox.closeHint")}
              </Text>
            </View>
          </View>
        );
      }}
    </If>
  );
}
