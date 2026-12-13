/**
 * AtMentionPanel — Unified `@` resource picker & `+` composer actions menu.
 *
 * Ported from upstream `components/new-chat/AtMentionPanel.tsx`:
 *   - Standalone (`@` in composer): `width: 480`, `RADIUS.xl`, `cmd-palette-bg` / `cmd-palette-border`,
 *     `themeShadow("menu")`, `p-[6px]`.
 *   - Embedded (inside `ExtraDirsButton` `+` popover): `w-full`, pill search input (`h-8 rounded-full`)
 *     with ArrowUp/ArrowDown/Enter & empty-Backspace close, plus Reference directories (read-only) section.
 *   - Row height: `44px`, `px-[10px]`, `gap-2`, `16px` `cmd-palette-item-icon`, `cmd-palette-item-text`,
 *     right-aligned `cmd-palette-item-meta` (`maxWidth: 240`).
 *   - Full state coverage: loading 3-row skeleton, error + Retry button, empty state, truncated hint,
 *     and parent-directory confirmation guard (`isAncestorOrSameDir`) when adding reference dirs.
 */
import { Scroll, signal, Text, View } from "nsh";
import { Button, Input } from "nsh/base";
import { tr, trVars } from "../../i18n";
import { themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { AwbPluginItem, SoloSessionItem, WorkspaceFsEntry } from "../../transport/types";
import { Icon } from "../Icon";
import { beatriceTooltip, requestConfirm } from "../ui";
import {
  buildAtMentionView,
  classifyExtraDirRelation,
  extraDirBasename,
  isAtMentionEntryDisabled,
  MAX_EXTRA_DIRS,
  nextEnabledMentionIndex,
  type AtMentionEntry,
} from "./composerPalettesModel";

export type AtMentionLoadState =
  | { kind: "ready"; searching?: boolean; truncated?: boolean }
  | { kind: "loading" }
  | { kind: "error"; message: string };

export interface AtMentionPanelProps {
  embedded?: boolean;
  query: () => string;
  onQueryChange?: (next: string) => void;
  files: () => readonly WorkspaceFsEntry[];
  plugins: () => readonly AwbPluginItem[];
  sessions: () => readonly SoloSessionItem[];
  activeSessionId?: () => string | null;
  workingDir?: () => string;
  loadState?: () => AtMentionLoadState;
  referenceDirs?: () => readonly string[];
  onAddReferenceDir?: (dirPath: string) => void;
  onRemoveReferenceDir?: (dirPath: string) => void;
  onAttachFiles: () => void;
  onSelectFile: (relPath: string) => void;
  onSelectSession?: (session: { sessionId: string; title: string }) => void;
  onSelectPlugin?: (pluginName: string) => void;
  onRetry?: () => void;
  onClose: () => void;
  /** Optional controlled focus index (shared with standalone Composer keyboard navigation). */
  focusedIndex?: () => number;
  onFocusedIndexChange?: (index: number) => void;
  maxHeight?: number;
  testID?: string;
}

export function AtMentionPanel(props: AtMentionPanelProps) {
  const tokens = () => activeTheme().tokens;
  const localFocusedIndex = signal(0);
  const imeComposing = signal(false);
  const dirImeComposing = signal(false);
  const addingDirMode = signal(false);
  const dirDraft = signal("");
  const hoveredRefDir = signal<string | null>(null);

  const focusedIndex = () =>
    props.focusedIndex ? props.focusedIndex() : localFocusedIndex();
  const setFocusedIndex = (idx: number) => {
    if (props.onFocusedIndexChange) {
      props.onFocusedIndexChange(idx);
    } else {
      localFocusedIndex.set(idx);
    }
  };

  const embedded = () => Boolean(props.embedded);
  const refDirs = () => props.referenceDirs?.() ?? [];
  const loadState = (): AtMentionLoadState => props.loadState?.() ?? { kind: "ready" };

  const view = () =>
    buildAtMentionView({
      query: props.query(),
      embedded: embedded(),
      files: props.files(),
      plugins: props.plugins(),
      sessions: props.sessions(),
      activeSessionId: props.activeSessionId?.() ?? null,
      referenceDirsCount: refDirs().length,
      disabledPluginsLabel: tr("extraDirs.pluginDisabled"),
      atLimitLabel: trVars("extraDirs.atLimit", { max: MAX_EXTRA_DIRS }),
    });

  async function submitNewReferenceDir(): Promise<void> {
    if (dirImeComposing()) return;
    const raw = dirDraft().trim();
    if (!raw || !props.onAddReferenceDir) {
      addingDirMode.set(false);
      dirDraft.set("");
      return;
    }
    const cwd = props.workingDir?.() ?? "";
    const relation = cwd ? classifyExtraDirRelation(raw, cwd) : "disjoint";
    if (relation === "same-or-descendant") {
      // Upstream extraDirsActions.ts: workspace itself or a subdirectory is already readable — skip quietly.
      addingDirMode.set(false);
      dirDraft.set("");
      return;
    }
    if (relation === "strict-ancestor") {
      const ok = await requestConfirm({
        testID: "extra-dirs-parent-confirm",
        title: tr("extraDirs.parentConfirmTitle"),
        description: trVars("extraDirs.parentConfirmDescription", { path: raw }),
        confirmLabel: tr("extraDirs.parentConfirmAccept"),
        cancelLabel: tr("extraDirs.parentConfirmCancel"),
      });
      if (!ok) return;
    }
    props.onAddReferenceDir(raw);
    addingDirMode.set(false);
    dirDraft.set("");
  }

  function handleSelectEntry(entry: AtMentionEntry): void {
    if (isAtMentionEntryDisabled(entry)) return;
    if (entry.kind === "action") {
      if (entry.id === "add-files") {
        props.onClose();
        props.onAttachFiles();
        return;
      }
      if (entry.id === "add-ref-dir") {
        addingDirMode.set(true);
        return;
      }
    }
    if (entry.kind === "file") {
      props.onSelectFile(entry.relPath);
      return;
    }
    if (entry.kind === "session") {
      props.onSelectSession?.({ sessionId: entry.sessionId, title: entry.title });
      return;
    }
    if (entry.kind === "plugin") {
      props.onSelectPlugin?.(entry.name);
    }
  }

  function renderSectionHeader(title: string) {
    return (
      <View style={{ paddingHorizontal: 10, paddingTop: 6, paddingBottom: 4 }}>
        <Text
          style={{
            fontSize: FONT.xs,
            fontWeight: WEIGHT.medium,
            lineHeight: 16,
            color: themeColor("cmd-palette-item-meta", tokens().textTertiary),
          }}
        >
          {title}
        </Text>
      </View>
    );
  }

  function renderEntryRow(entry: AtMentionEntry, flatIdx: number) {
    const isFocused = () => focusedIndex() === flatIdx;
    const disabled = isAtMentionEntryDisabled(entry);

    const iconName =
      entry.kind === "action"
        ? entry.id === "add-files"
          ? "paperclip"
          : "folder-plus"
        : entry.kind === "plugin"
          ? "plug"
          : entry.kind === "session"
            ? "history"
            : entry.isDir
              ? "folder"
              : "file-code";

    const label =
      entry.kind === "action"
        ? tr(entry.labelKey)
        : entry.kind === "plugin"
          ? entry.name
          : entry.kind === "session"
            ? entry.title
            : entry.isDir
              ? `${entry.name}/`
              : entry.name;

    const meta =
      entry.kind === "action"
        ? entry.disabledReason ?? ""
        : entry.kind === "plugin"
          ? entry.disabledReason ?? tr("extraDirs.pluginAgentInvoked")
          : entry.kind === "session"
            ? tr("newChat.atMention.task")
            : (() => {
                const slash = entry.relPath.lastIndexOf("/");
                return slash >= 0 ? entry.relPath.slice(0, slash) : "";
              })();

    const testId =
      entry.kind === "file"
        ? `composer-mention-item-${entry.name}`
        : entry.kind === "action"
          ? `at-mention-action-${entry.id}`
          : entry.kind === "plugin"
            ? `at-mention-plugin-${entry.name}`
            : `at-mention-session-${entry.sessionId}`;

    return (
      <Button
        testID={testId}
        disabled={disabled}
        onMouseEnter={() => {
          if (!disabled) setFocusedIndex(flatIdx);
        }}
        onPress={() => handleSelectEntry(entry)}
        hoverStyle={
          disabled
            ? undefined
            : { backgroundColor: themeColor("cmd-palette-item-hover", tokens().surfaceHover) }
        }
        activeStyle={disabled ? undefined : { opacity: 0.78 }}
        style={{
          width: "100%",
          height: 44,
          paddingHorizontal: 10,
          borderRadius: RADIUS.lg,
          backgroundColor:
            !disabled && isFocused()
              ? themeColor("cmd-palette-item-hover", tokens().surfaceHover)
              : "transparent",
          opacity: disabled ? 0.45 : 1,
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["2"],
        }}
      >
        <Icon
          name={iconName}
          size={16}
          color={themeColor("cmd-palette-item-icon", tokens().textSecondary)}
        />
        <Text
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: FONT["13"],
            fontWeight: WEIGHT.normal,
            color: themeColor("cmd-palette-item-text", tokens().textPrimary),
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {label}
        </Text>
        <If when={Boolean(meta)}>
          <Text
            style={{
              maxWidth: 220,
              flexShrink: 0,
              fontSize: FONT.xs,
              fontWeight: WEIGHT.normal,
              color: themeColor("cmd-palette-item-meta", tokens().textTertiary),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {meta}
          </Text>
        </If>
      </Button>
    );
  }

  const showSkeleton = () => loadState().kind === "loading" && view().flatNavigable.length === 0;
  const showError = () => loadState().kind === "error" && view().flatNavigable.length === 0;
  const showInlineError = () => loadState().kind === "error" && view().flatNavigable.length > 0;
  const showInlineLoading = () => loadState().kind === "loading" && view().flatNavigable.length > 0;
  const showEmpty = () => !showSkeleton() && !showError() && view().flatNavigable.length === 0;

  return (
    <View
      testID={props.testID ?? (embedded() ? "extra-dirs-at-mention-panel" : "composer-mention-palette")}
      style={{
        width: embedded() ? "100%" : 480,
        maxWidth: "100%",
        padding: 6,
        borderRadius: embedded() ? 0 : RADIUS.xl,
        borderWidth: embedded() ? 0 : 1,
        borderColor: embedded()
          ? "transparent"
          : themeColor("cmd-palette-border", tokens().borderDefault),
        backgroundColor: embedded()
          ? "transparent"
          : themeColor("cmd-palette-bg", tokens().surfaceElevated),
        boxShadow: embedded() ? undefined : themeShadow("menu"),
      }}
    >
      {/* Embedded pill search box (upstream AtMentionPanel.tsx:549-578) */}
      <If when={embedded() && Boolean(props.onQueryChange)}>
        <View style={{ paddingHorizontal: 4, paddingBottom: 6 }}>
          <View
            style={{
              height: SPACE["8"],
              borderRadius: RADIUS.full,
              borderWidth: 1,
              borderColor: themeColor("cmd-palette-border", tokens().borderDefault),
              paddingHorizontal: SPACE["2.5"],
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE["1.5"],
            }}
            onKeyDown={(e) => {
              if (imeComposing()) return;
              const list = view().flatNavigable;
              if (e.key === "ArrowDown") {
                setFocusedIndex(nextEnabledMentionIndex(list, focusedIndex(), 1));
              } else if (e.key === "ArrowUp") {
                setFocusedIndex(nextEnabledMentionIndex(list, focusedIndex(), -1));
              } else if (e.key === "Backspace" && !props.query()) {
                props.onClose();
              }
            }}
          >
            <Icon
              name="search"
              size={12}
              color={themeColor("cmd-palette-item-meta", tokens().textTertiary)}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Input
                testID="at-mention-search-input"
                autoFocus
                value={props.query()}
                placeholder={tr("newChat.atMention.typeToSearchFiles")}
                onChange={({ value }) => {
                  props.onQueryChange?.(value);
                  setFocusedIndex(0);
                }}
                onCompositionChange={({ composing }) => imeComposing.set(composing)}
                onSubmit={() => {
                  if (imeComposing()) return;
                  const target = view().flatNavigable[focusedIndex()];
                  if (target) handleSelectEntry(target);
                }}
                style={{
                  width: "100%",
                  backgroundColor: "transparent",
                  borderWidth: 0,
                  paddingHorizontal: 0,
                  paddingVertical: 0,
                  fontSize: FONT["13"],
                  color: themeColor("cmd-palette-item-text", tokens().textPrimary),
                  placeholderColor: themeColor("text-placeholder", tokens().textTertiary),
                }}
              />
            </View>
          </View>
        </View>
      </If>

      <Scroll style={{ maxHeight: props.maxHeight ?? 340 }}>
        <View style={{ width: "100%", gap: 2 }}>
          {/* Loading 3-row skeleton (upstream AtMentionPanel.tsx:579-588) */}
          <If when={showSkeleton()}>
            <View testID="at-mention-loading" style={{ padding: 4, gap: 4 }}>
              <Each of={[0, 1, 2]} key={(i) => i}>
                {() => (
                  <View
                    style={{
                      height: 44,
                      borderRadius: RADIUS.lg,
                      backgroundColor: themeColor("cmd-palette-item-hover", tokens().surfaceHover),
                      opacity: 0.4,
                    }}
                  />
                )}
              </Each>
            </View>
          </If>

          {/* Error + Retry (upstream AtMentionPanel.tsx:589-613) */}
          <If when={showError()}>
            <View
              testID="at-mention-error"
              style={{
                paddingVertical: SPACE["4"],
                alignItems: "center",
                justifyContent: "center",
                gap: SPACE["2.5"],
              }}
            >
              <Text style={{ fontSize: FONT["13"], color: themeColor("destructive", tokens().destructive) }}>
                {tr("newChat.atMention.scanFailed")}
              </Text>
              <If when={loadState().kind === "error" && Boolean((loadState() as { message?: string }).message)}>
                <Text
                  style={{
                    fontSize: FONT.xs,
                    color: themeColor("cmd-palette-item-meta", tokens().textSecondary),
                    paddingHorizontal: SPACE["3"],
                  }}
                >
                  {(loadState() as { kind: "error"; message: string }).message}
                </Text>
              </If>
              <If when={Boolean(props.onRetry)}>
                <Button
                  testID="at-mention-retry-btn"
                  onPress={() => props.onRetry?.()}
                  hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                  activeStyle={{ opacity: 0.78 }}
                  style={{
                    height: 28,
                    paddingHorizontal: SPACE["3"],
                    borderRadius: RADIUS.full,
                    backgroundColor: themeColor("cmd-palette-item-hover", tokens().surfaceHover),
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={{
                      fontSize: FONT.xs,
                      fontWeight: WEIGHT.medium,
                      color: themeColor("cmd-palette-item-text", tokens().textPrimary),
                    }}
                  >
                    {tr("newChat.atMention.retry")}
                  </Text>
                </Button>
              </If>
            </View>
          </If>

          {/* Empty state (upstream AtMentionPanel.tsx:615-629) */}
          <If when={showEmpty() && (!embedded() || !view().isEmptyRootQuery)}>
            <View
              testID="at-mention-empty"
              style={{ height: 40, alignItems: "center", justifyContent: "center" }}
            >
              <Text
                style={{
                  fontSize: FONT["13"],
                  color: themeColor("cmd-palette-empty", tokens().textTertiary),
                }}
              >
                {loadState().kind === "ready" && (loadState() as { searching?: boolean }).searching
                  ? tr("newChat.atMention.searching")
                  : view().isEmptyRootQuery
                    ? tr("newChat.atMention.typeToSearchFiles")
                    : tr("newChat.atMention.noMatch")}
              </Text>
            </View>
          </If>

          {/* Populated rows */}
          <If when={view().isEmptyRootQuery} else={
            <View style={{ gap: 2 }}>
              <Each of={view().searchEntries} key={(e) => e.id}>
                {(entry, idx) => renderEntryRow(entry(), idx())}
              </Each>
              <If when={view().truncated || (loadState().kind === "ready" && Boolean((loadState() as { truncated?: boolean }).truncated))}>
                <View style={{ paddingHorizontal: 10, paddingVertical: 8 }}>
                  <Text
                    style={{
                      fontSize: FONT.xs,
                      color: themeColor("cmd-palette-item-meta", tokens().textTertiary),
                    }}
                  >
                    {tr("newChat.atMention.keepTyping")}
                  </Text>
                </View>
              </If>
            </View>
          }>
            {/* Empty-root Add section */}
            <If when={view().addEntries.length > 0}>
              {renderSectionHeader(tr("newChat.atMention.add"))}
              <Each of={view().addEntries} key={(e) => e.id}>
                {(entry, idx) => renderEntryRow(entry(), idx())}
              </Each>
            </If>

            {/* Empty-root Plugins section */}
            <If when={view().pluginEntries.length > 0}>
              {renderSectionHeader(tr("extraDirs.pluginsTitle"))}
              <Each of={view().pluginEntries} key={(e) => e.id}>
                {(entry, idx) => renderEntryRow(entry(), view().addEntries.length + idx())}
              </Each>
            </If>

            {/* Empty-root Reference directories section (embedded mode, upstream line 638-684) */}
            <If when={embedded() && Boolean(props.onAddReferenceDir)}>
              {renderSectionHeader(tr("extraDirs.sectionTitle"))}
              <If
                when={refDirs().length > 0}
                else={
                  <View style={{ paddingHorizontal: 10, paddingVertical: 8 }}>
                    <Text
                      style={{
                        fontSize: FONT.xs,
                        color: themeColor("cmd-palette-item-meta", tokens().textTertiary),
                      }}
                    >
                      {tr("extraDirs.empty")}
                    </Text>
                  </View>
                }
              >
                <View style={{ gap: 2 }}>
                  <Each of={refDirs()} key={(p) => p}>
                    {(dirPath) => {
                      const hovered = () => hoveredRefDir() === dirPath();
                      return (
                        <View
                          testID={`extra-dir-row-${extraDirBasename(dirPath())}`}
                          onMouseEnter={() => hoveredRefDir.set(dirPath())}
                          onMouseLeave={() => {
                            if (hoveredRefDir() === dirPath()) hoveredRefDir.set(null);
                          }}
                          style={{
                            height: 44,
                            paddingHorizontal: 10,
                            borderRadius: RADIUS.lg,
                            backgroundColor: hovered()
                              ? themeColor("cmd-palette-item-hover", tokens().surfaceHover)
                              : "transparent",
                            flexDirection: "row",
                            alignItems: "center",
                            gap: SPACE["2"],
                          }}
                        >
                          <Icon
                            name="folder-plus"
                            size={16}
                            color={themeColor("text-tertiary", tokens().textTertiary)}
                          />
                          <View
                            tooltip={beatriceTooltip(dirPath(), undefined, "top")}
                            style={{ flex: 1, minWidth: 0 }}
                          >
                            <Text
                              style={{
                                fontSize: FONT["13"],
                                color: themeColor("cmd-palette-item-text", tokens().textPrimary),
                                numberOfLines: 1,
                                textOverflow: "ellipsis",
                              }}
                            >
                              {extraDirBasename(dirPath())}
                            </Text>
                          </View>
                          <If when={Boolean(props.onRemoveReferenceDir) && hovered()}>
                            <Button
                              testID={`extra-dir-remove-${extraDirBasename(dirPath())}`}
                              accessibilityLabel={trVars("extraDirs.remove", {
                                name: extraDirBasename(dirPath()),
                              })}
                              onPress={() => props.onRemoveReferenceDir?.(dirPath())}
                              hoverStyle={{
                                backgroundColor: themeColor("surface-hover", tokens().surfaceHover),
                              }}
                              activeStyle={{ opacity: 0.75 }}
                              style={{
                                width: 22,
                                height: 22,
                                borderRadius: RADIUS.full,
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              <Icon
                                name="x"
                                size={12}
                                color={themeColor("cmd-palette-item-text", tokens().textPrimary)}
                              />
                            </Button>
                          </If>
                        </View>
                      );
                    }}
                  </Each>
                </View>
              </If>

              <If
                when={addingDirMode()}
                else={
                  <If when={Boolean(view().addDirEntry)}>
                    {() =>
                      renderEntryRow(
                        view().addDirEntry!,
                        view().addEntries.length + view().pluginEntries.length,
                      )
                    }
                  </If>
                }
              >
                <View
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 6,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: SPACE["1.5"],
                  }}
                >
                  <View
                    style={{
                      flex: 1,
                      minWidth: 0,
                      height: 30,
                      borderRadius: RADIUS.full,
                      borderWidth: 1,
                      borderColor: themeColor("cmd-palette-border", tokens().borderDefault),
                      paddingHorizontal: SPACE["2.5"],
                      justifyContent: "center",
                    }}
                  >
                    <Input
                      testID="extra-dir-add-input"
                      autoFocus
                      value={dirDraft()}
                      placeholder={tr("extraDirs.addPromptPlaceholder")}
                      onChange={({ value }) => dirDraft.set(value)}
                      onCompositionChange={({ composing }) => dirImeComposing.set(composing)}
                      onSubmit={() => void submitNewReferenceDir()}
                      style={{
                        width: "100%",
                        backgroundColor: "transparent",
                        borderWidth: 0,
                        paddingHorizontal: 0,
                        paddingVertical: 0,
                        fontSize: FONT.xs,
                        color: themeColor("cmd-palette-item-text", tokens().textPrimary),
                        placeholderColor: themeColor("text-placeholder", tokens().textTertiary),
                      }}
                    />
                  </View>
                  <Button
                    testID="extra-dir-add-confirm-btn"
                    onPress={() => void submitNewReferenceDir()}
                    hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                    activeStyle={{ opacity: 0.75 }}
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: RADIUS.full,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name="check" size={13} color={themeColor("cmd-palette-item-text", tokens().textPrimary)} />
                  </Button>
                  <Button
                    testID="extra-dir-add-cancel-btn"
                    onPress={() => {
                      addingDirMode.set(false);
                      dirDraft.set("");
                    }}
                    hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                    activeStyle={{ opacity: 0.75 }}
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: RADIUS.full,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name="x" size={13} color={themeColor("cmd-palette-item-meta", tokens().textSecondary)} />
                  </Button>
                </View>
              </If>
            </If>

            {/* Standalone empty-root hint (upstream AtMentionPanel.tsx:689-698) */}
            <If when={!embedded()}>
              <View style={{ paddingHorizontal: 10, paddingVertical: 8 }}>
                <Text
                  style={{
                    fontSize: FONT.xs,
                    color: themeColor("cmd-palette-item-meta", tokens().textTertiary),
                  }}
                >
                  {tr("newChat.atMention.typeToSearchFiles")}
                </Text>
              </View>
            </If>
          </If>

          {/* Bottom inline loading / error+retry bar when static rows (e.g. add-files) are already present (upstream AtMentionPanel.tsx:709-727) */}
          <If when={showInlineLoading()}>
            <View testID="at-mention-inline-loading" style={{ paddingHorizontal: 10, paddingVertical: 6 }}>
              <Text
                style={{
                  fontSize: FONT.xs,
                  color: themeColor("cmd-palette-item-meta", tokens().textTertiary),
                }}
              >
                {tr("newChat.atMention.searching")}
              </Text>
            </View>
          </If>
          <If when={showInlineError()}>
            <View
              testID="at-mention-inline-error"
              style={{
                paddingHorizontal: 10,
                paddingVertical: 6,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: SPACE["2"],
              }}
            >
              <Text
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: FONT.xs,
                  color: themeColor("destructive", tokens().destructive),
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {tr("newChat.atMention.scanFailed")}
              </Text>
              <If when={Boolean(props.onRetry)}>
                <Button
                  testID="at-mention-inline-retry-btn"
                  onPress={() => props.onRetry?.()}
                  hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                  activeStyle={{ opacity: 0.78 }}
                  style={{
                    height: 24,
                    paddingHorizontal: SPACE["2.5"],
                    borderRadius: RADIUS.full,
                    backgroundColor: themeColor("cmd-palette-item-hover", tokens().surfaceHover),
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={{
                      fontSize: FONT.xs,
                      fontWeight: WEIGHT.medium,
                      color: themeColor("cmd-palette-item-text", tokens().textPrimary),
                    }}
                  >
                    {tr("newChat.atMention.retry")}
                  </Text>
                </Button>
              </If>
            </View>
          </If>
        </View>
      </Scroll>
    </View>
  );
}
