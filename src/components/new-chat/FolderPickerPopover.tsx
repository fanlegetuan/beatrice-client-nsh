/**
 * FolderPickerPopover — Workspace & SSH project selector popover anchored to the Composer folder pill.
 *
 * Ported from upstream `components/new-chat/FolderPickerPopover.tsx`:
 *   - Panel: `width: 320`, `RADIUS.xl` (12px), `p-2`, `folder-picker-bg` / `folder-picker-border`,
 *     `themeShadow("menu")`.
 *   - Dialogue option (`MessageCircle` 20px) + Projects section with pill search box when
 *     `options.length >= 5` (`PROJECT_SEARCH_MIN_COUNT`) and `maxHeight: 252` scrollable list (4.5 rows).
 *   - Row icons: `Cloud` (20px) for SSH projects, `Folder` (20px) for AWB Server workspaces.
 *   - Hover-revealed `24x24` rounded-full `X` delete button ONLY on deletable `awb://` workspaces
 *     (never `awb://default` and never `ssh://`, matching upstream line 55 & 400-425).
 *   - Footer actions: "Choose another project folder" (AWB upload/import) and "Add remote project"
 *     (`Cloud` 20px, opens SSH-only `AddRemoteProjectDialog`; zero device-link).
 */
import { Scroll, signal, Text, View, type JSX } from "nsh";
import { Button, Input } from "nsh/base";
import { tr, trVars } from "../../i18n";
import { themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { AppPopover, requestConfirm } from "../ui";
import {
  filterFolderPickerOptions,
  isAwbWorkspaceDeletable,
  PROJECT_LIST_MAX_HEIGHT,
  PROJECT_SEARCH_MIN_COUNT,
  type FolderPickerOption,
} from "./composerPalettesModel";

export interface FolderPickerPopoverProps {
  /** Workspace & SSH project rows (excluding the built-in Dialogue slot). */
  options: () => readonly FolderPickerOption[];
  /** Currently active workspace root URI (e.g. `awb://...`, `ssh://...`, or `awb://default`). */
  activeRootUri: () => string;
  /** Whether to show the top "Dialogue" (no-project chat) section. */
  allowDialogue?: boolean;
  /** Trigger element (defaults to compact Composer workspace pill if omitted). */
  trigger?: JSX.Element;
  /** Trigger display name when default pill is used. */
  activeLabel?: () => string;
  activeIsSsh?: () => boolean;
  onSelectDialogue?: () => void;
  onSelectProject: (option: FolderPickerOption) => void;
  onDeleteAwbProject?: (option: FolderPickerOption) => void | Promise<void>;
  onImportLocalFolder?: () => void | Promise<void>;
  onAddRemoteProject?: () => void;
  testID?: string;
}

export function FolderPickerPopover(props: FolderPickerPopoverProps) {
  const tokens = () => activeTheme().tokens;
  const open = signal(false);
  const query = signal("");
  const imeComposing = signal(false);
  const hoveredKey = signal<string | null>(null);
  const busy = signal(false);

  const allOptions = () => props.options();
  const showSearch = () => allOptions().length >= PROJECT_SEARCH_MIN_COUNT;
  const filteredOptions = () => filterFolderPickerOptions(allOptions(), query());

  function closePopover(): void {
    open.set(false);
    query.set("");
    hoveredKey.set(null);
  }

  function handleSelectProject(opt: FolderPickerOption): void {
    if (busy()) return;
    closePopover();
    props.onSelectProject(opt);
  }

  async function handleDeleteProject(opt: FolderPickerOption): Promise<void> {
    if (busy() || !props.onDeleteAwbProject) return;
    if (!opt.awbWorkspace || !isAwbWorkspaceDeletable(opt.path)) return;
    // Close popover first so ConfirmDialog modal is never trapped beneath popover outside-click handling.
    closePopover();
    const ok = await requestConfirm({
      testID: "folder-picker-delete-confirm",
      title: trVars("newChat.folderPicker.deleteAwbConfirmTitle", { name: opt.name }),
      description: tr("newChat.folderPicker.deleteAwbConfirmDesc"),
      confirmLabel: tr("newChat.folderPicker.deleteAwbConfirmAction"),
      cancelLabel: tr("common.cancel"),
      destructive: true,
    });
    if (!ok) return;
    busy.set(true);
    try {
      await props.onDeleteAwbProject(opt);
    } finally {
      busy.set(false);
    }
  }

  const defaultTrigger = () => (
    <Button
      testID={props.testID ?? "composer-folder-picker-trigger"}
      accessibilityLabel={tr("newChat.folderPicker.selectProject")}
      hoverStyle={{
        backgroundColor: themeColor("folder-item-hover", tokens().surfaceHover),
      }}
      activeStyle={{ opacity: 0.8 }}
      style={{
        height: 28,
        paddingHorizontal: SPACE["2.5"],
        borderRadius: RADIUS.full,
        borderWidth: 1,
        borderColor: themeColor("folder-btn-border", tokens().borderSubtle),
        backgroundColor: themeColor("folder-btn-bg", tokens().surfaceChip),
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE["1.5"],
        maxWidth: 180,
      }}
    >
      <Icon
        name={props.activeIsSsh?.() ? "cloud" : "folder"}
        size={13}
        color={themeColor("folder-btn-icon", tokens().textSecondary)}
      />
      <Text
        style={{
          fontSize: FONT.xs,
          fontWeight: WEIGHT.medium,
          color: themeColor("folder-btn-text", tokens().textPrimary),
          numberOfLines: 1,
          textOverflow: "ellipsis",
        }}
      >
        {props.activeLabel?.() || tr("newChat.folderPicker.selectProject")}
      </Text>
      <Icon
        name="chevron-down"
        size={11}
        color={themeColor("folder-btn-icon", tokens().textTertiary)}
      />
    </Button>
  );

  return (
    <AppPopover
      open={open()}
      placement="top"
      align="start"
      offset={6}
      onOpenChange={({ open: next, reason }) => {
        if (!next && imeComposing()) return;
        if (!next && reason === "cancel" && query().trim().length > 0) {
          // Upstream FolderPickerPopover.tsx:522-525: first Esc clears search, second Esc closes; outside click closes immediately.
          query.set("");
          return;
        }
        open.set(next);
        if (!next) {
          query.set("");
          hoveredKey.set(null);
        }
      }}
      popupStyle={{
        width: 320,
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderColor: themeColor("folder-picker-border", tokens().borderDefault),
        backgroundColor: themeColor("folder-picker-bg", tokens().surfaceElevated),
        padding: SPACE["2"],
        boxShadow: themeShadow("menu"),
      }}
      trigger={props.trigger ?? defaultTrigger()}
    >
      <View testID="folder-picker-popover" style={{ width: "100%", gap: SPACE["0.5"] }}>
        {/* Dialogue section (upstream FolderPickerPopover.tsx:531-554) */}
        <If when={Boolean(props.allowDialogue && props.onSelectDialogue)}>
          <View style={{ paddingHorizontal: SPACE["3"], paddingVertical: SPACE["2"] }}>
            <Text
              style={{
                fontSize: FONT.xs,
                fontWeight: WEIGHT.normal,
                color: themeColor("folder-label", tokens().textTertiary),
              }}
            >
              {tr("newChat.folderPicker.dialogueOrSelectProject")}
            </Text>
          </View>
          <Button
            testID="folder-picker-dialogue-btn"
            disabled={busy()}
            onPress={() => {
              closePopover();
              props.onSelectDialogue?.();
            }}
            hoverStyle={{
              backgroundColor: themeColor("folder-item-hover", tokens().surfaceHover),
            }}
            activeStyle={{ opacity: 0.78 }}
            style={{
              width: "100%",
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE["3"],
              borderRadius: RADIUS.lg,
              paddingHorizontal: SPACE["3"],
              paddingVertical: SPACE["2.5"],
              backgroundColor:
                props.activeRootUri() === "awb://default"
                  ? themeColor("folder-item-hover", tokens().surfaceHover)
                  : "transparent",
            }}
          >
            <Icon
              name="message-circle"
              size={20}
              color={themeColor("folder-item-icon", tokens().textSecondary)}
            />
            <Text
              style={{
                fontSize: FONT.sm,
                fontWeight: WEIGHT.medium,
                color: themeColor("folder-item-name", tokens().textPrimary),
              }}
            >
              {tr("newChat.folderPicker.dialogue")}
            </Text>
          </Button>
        </If>

        {/* Projects header (upstream FolderPickerPopover.tsx:555-559) */}
        <View
          style={{
            paddingHorizontal: SPACE["3"],
            paddingTop: props.allowDialogue ? SPACE["3"] : SPACE["2"],
            paddingBottom: SPACE["1"],
          }}
        >
          <Text
            style={{
              fontSize: FONT.xs,
              fontWeight: WEIGHT.normal,
              color: themeColor("folder-label", tokens().textTertiary),
            }}
          >
            {tr("newChat.folderPicker.projects")}
          </Text>
        </View>

        {/* Pill search box shown when >= 5 projects (upstream FolderPickerPopover.tsx:560-597) */}
        <If when={showSearch()}>
          <View style={{ paddingHorizontal: SPACE["1"], paddingBottom: SPACE["1"] }}>
            <View
              style={{
                height: SPACE["8"],
                borderRadius: RADIUS.full,
                borderWidth: 1,
                borderColor: themeColor("folder-picker-border", tokens().borderDefault),
                paddingHorizontal: SPACE["2.5"],
                flexDirection: "row",
                alignItems: "center",
                gap: SPACE["1.5"],
              }}
            >
              <Icon
                name="search"
                size={12}
                color={themeColor("folder-item-path", tokens().textTertiary)}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Input
                  testID="folder-picker-search-input"
                  autoFocus
                  value={query()}
                  placeholder={tr("newChat.folderPicker.searchProjects")}
                  onChange={({ value }) => query.set(value)}
                  onCompositionChange={({ composing }) => imeComposing.set(composing)}
                  onSubmit={() => {
                    if (imeComposing()) return;
                    const first = query().trim() ? filteredOptions()[0] : undefined;
                    if (first) handleSelectProject(first);
                  }}
                  style={{
                    width: "100%",
                    backgroundColor: "transparent",
                    borderWidth: 0,
                    paddingHorizontal: 0,
                    paddingVertical: 0,
                    fontSize: FONT["13"],
                    color: themeColor("folder-item-name", tokens().textPrimary),
                    placeholderColor: themeColor("text-placeholder", tokens().textTertiary),
                  }}
                />
              </View>
            </View>
          </View>
        </If>

        {/* Scrollable projects list (max-h-[252px] = 4.5 rows, upstream line 84) */}
        <Scroll style={{ maxHeight: PROJECT_LIST_MAX_HEIGHT }}>
          <If
            when={filteredOptions().length > 0}
            else={
              <View style={{ paddingHorizontal: SPACE["3"], paddingVertical: SPACE["2.5"] }}>
                <Text
                  testID="folder-picker-empty"
                  style={{
                    fontSize: FONT.sm,
                    color: themeColor("folder-item-path", tokens().textSecondary),
                  }}
                >
                  {query().trim()
                    ? tr("newChat.folderPicker.noMatchingProjects")
                    : tr("newChat.folderPicker.noProjects")}
                </Text>
              </View>
            }
          >
            <View style={{ gap: 2 }}>
              <Each of={filteredOptions()} key={(opt) => opt.key}>
                {(opt) => {
                  const isActive = () => opt().path === props.activeRootUri();
                  const isHovered = () => hoveredKey() === opt().key;
                  const canDelete = () =>
                    Boolean(
                      props.onDeleteAwbProject &&
                        opt().awbWorkspace &&
                        isAwbWorkspaceDeletable(opt().path),
                    );
                  return (
                    <View
                      testID={`folder-picker-row-${opt().workspaceId}`}
                      onMouseEnter={() => hoveredKey.set(opt().key)}
                      onMouseLeave={() => {
                        if (hoveredKey() === opt().key) hoveredKey.set(null);
                      }}
                      style={{
                        width: "100%",
                        flexDirection: "row",
                        alignItems: "center",
                        borderRadius: RADIUS.lg,
                        paddingRight: SPACE["1.5"],
                        backgroundColor:
                          isHovered() || isActive()
                            ? themeColor("folder-item-hover", tokens().surfaceHover)
                            : "transparent",
                      }}
                    >
                      <Button
                        testID={`folder-picker-select-${opt().workspaceId}`}
                        disabled={busy()}
                        onPress={() => handleSelectProject(opt())}
                        activeStyle={{ opacity: 0.78 }}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: SPACE["3"],
                          paddingHorizontal: SPACE["3"],
                          paddingVertical: SPACE["2.5"],
                        }}
                      >
                        <Icon
                          name={opt().sshProject ? "cloud" : "folder"}
                          size={20}
                          color={themeColor("folder-item-icon", tokens().textSecondary)}
                        />
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <Text
                            style={{
                              fontSize: FONT.sm,
                              fontWeight: WEIGHT.medium,
                              color: themeColor("folder-item-name", tokens().textPrimary),
                              opacity: opt().missing ? 0.5 : 1,
                              numberOfLines: 1,
                              textOverflow: "ellipsis",
                            }}
                          >
                            {opt().name}
                          </Text>
                          <If when={Boolean(opt().description || opt().missing)}>
                            <Text
                              style={{
                                fontSize: FONT.xs,
                                color: opt().missing
                                  ? themeColor("error-fg", tokens().destructive)
                                  : themeColor("folder-item-path", tokens().textSecondary),
                                opacity: opt().missing ? 0.85 : 1,
                                numberOfLines: 1,
                                textOverflow: "ellipsis",
                              }}
                            >
                              {opt().missing
                                ? `${tr("newChat.folderPicker.missingDir")}${opt().description ? ` · ${opt().description}` : ""}`
                                : (opt().description ?? "")}
                            </Text>
                          </If>
                        </View>
                      </Button>

                      <If when={canDelete() && isHovered()}>
                        <Button
                          testID={`folder-picker-delete-${opt().workspaceId}`}
                          disabled={busy()}
                          accessibilityLabel={tr("newChat.folderPicker.deleteAwbProject")}
                          onPress={() => void handleDeleteProject(opt())}
                          hoverStyle={{
                            backgroundColor: themeColor("surface-hover", tokens().surfaceHover),
                          }}
                          activeStyle={{ opacity: 0.75 }}
                          style={{
                            width: SPACE["6"],
                            height: SPACE["6"],
                            borderRadius: RADIUS.full,
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          <Icon
                            name="x"
                            size={14}
                            color={themeColor("folder-item-path", tokens().textSecondary)}
                          />
                        </Button>
                      </If>
                    </View>
                  );
                }}
              </Each>
            </View>
          </If>
        </Scroll>

        {/* Divider (upstream FolderPickerPopover.tsx:674) */}
        <If when={Boolean(props.onImportLocalFolder || props.onAddRemoteProject)}>
          <View
            style={{
              height: 1,
              marginHorizontal: SPACE["2"],
              marginVertical: SPACE["1"],
              backgroundColor: themeColor("folder-picker-border", tokens().borderDefault),
            }}
          />
        </If>

        {/* Choose another project folder — AWB local archive/folder upload & bind (upstream line 724-744) */}
        <If when={Boolean(props.onImportLocalFolder)}>
          <Button
            testID="folder-picker-import-local-btn"
            disabled={busy()}
            onPress={() => {
              closePopover();
              void props.onImportLocalFolder?.();
            }}
            hoverStyle={{
              backgroundColor: themeColor("folder-item-hover", tokens().surfaceHover),
            }}
            activeStyle={{ opacity: 0.78 }}
            style={{
              width: "100%",
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE["3"],
              borderRadius: RADIUS.lg,
              paddingHorizontal: SPACE["3"],
              paddingVertical: SPACE["2.5"],
            }}
          >
            <Icon
              name="folder"
              size={20}
              color={themeColor("folder-item-icon", tokens().textSecondary)}
            />
            <Text
              style={{
                fontSize: FONT.sm,
                fontWeight: WEIGHT.medium,
                color: themeColor("folder-item-name", tokens().textPrimary),
              }}
            >
              {tr("newChat.folderPicker.browseProjectFolder")}
            </Text>
          </Button>
        </If>

        {/* Add remote project — SSH hosts only (upstream line 760-780; device-link excluded per AWB) */}
        <If when={Boolean(props.onAddRemoteProject)}>
          <Button
            testID="folder-picker-add-remote-btn"
            disabled={busy()}
            onPress={() => {
              closePopover();
              props.onAddRemoteProject?.();
            }}
            hoverStyle={{
              backgroundColor: themeColor("folder-item-hover", tokens().surfaceHover),
            }}
            activeStyle={{ opacity: 0.78 }}
            style={{
              width: "100%",
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE["3"],
              borderRadius: RADIUS.lg,
              paddingHorizontal: SPACE["3"],
              paddingVertical: SPACE["2.5"],
            }}
          >
            <Icon
              name="cloud"
              size={20}
              color={themeColor("folder-item-icon", tokens().textSecondary)}
            />
            <Text
              style={{
                fontSize: FONT.sm,
                fontWeight: WEIGHT.medium,
                color: themeColor("folder-item-name", tokens().textPrimary),
              }}
            >
              {tr("newChat.projectPicker.addRemoteProject")}
            </Text>
          </Button>
        </If>
      </View>
    </AppPopover>
  );
}
