import { Picker, platform, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { buildSessionDeepLink } from "../../components/chat/inlineChipsModel";
import { AgentSelect } from "../../components/new-chat/AgentSelect";
import { AtMentionPanel } from "../../components/new-chat/AtMentionPanel";
import { ComposerRichInput } from "../../components/new-chat/ComposerRichInput";
import { ExtraDirsButton } from "../../components/new-chat/ExtraDirsButton";
import { FolderPickerPopover } from "../../components/new-chat/FolderPickerPopover";
import { ModelSelector } from "../../components/new-chat/ModelSelector";
import { PermissionSelector } from "../../components/new-chat/PermissionSelector";
import { PlanModeIndicator } from "../../components/new-chat/PlanModeIndicator";
import { SendButton } from "../../components/new-chat/SendButton";
import { SendDeliveryTip } from "../../components/new-chat/SendDeliveryTip";
import { WorktreeChipsRow } from "../../components/new-chat/WorktreeChipsRow";
import { WorktreeCreatingOverlay } from "../../components/new-chat/WorktreeCreatingOverlay";
import { composerHasAtomChips } from "../../components/new-chat/composerEditorBus";
import { insertComposerMentionChip } from "../../components/new-chat/composerEditorCommands";
import { buildFolderPickerOptions } from "../../components/new-chat/composerPalettesModel";
import {
  agentKindOfEngine,
  engineOfAgentKind,
} from "../../components/new-chat/unifiedModelSelectionModel";
import { alternateFollowUpMode } from "../../components/new-chat/worktreeQueueModel";
import { beatriceTooltip, requestConfirm } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import {
  activeMessages,
  activeSession,
  activeSessionId,
  activeWorkspace,
  applyUnifiedSessionModelSelection,
  attachFilesToComposer,
  capabilitiesByEngine,
  composerComposing,
  composerDraft,
  connectionMode,
  credentials,
  deleteWorkspaceAction,
  exitPlanMode,
  filesEntries,
  importWorkspaceFromFilesAction,
  isStreaming,
  openSettingsAt,
  refreshCurrentCredentials,
  selectWorkspace,
  sendSoloMessage,
  sessions,
  setSessionEffort,
  setSessionEngine,
  setSessionFastMode,
  setSessionModel,
  setSessionPermissionMode,
  stopStreaming,
  streamingTokenCount,
  streamingTokensPerSec,
  workspaces,
} from "../../state/appStore";
import {
  createModelMemoryAccessors,
  getSessionFavoriteAnchor,
  setSessionFavoriteAnchor,
} from "../../state/modelPrefsStore";
import {
  addReferenceDirForWorkspace,
  addRemoteProjectModalOpen,
  composerAttachments,
  composerExtraDirsOpen,
  composerMentionOpen,
  composerPaletteFocusIndex,
  composerSendKey,
  composerSlashOpen,
  pluginsByEngine,
  referenceDirsByWorkspace,
  refreshWorktreeBranchesAction,
  removeReferenceDirForWorkspace,
  setWorktreeEnabledPref,
  worktreeBranch,
  worktreeBranchesCurrent,
  worktreeBranchesFailed,
  worktreeBranchesList,
  worktreeBranchesLoading,
  worktreeCreatingBranch,
  worktreeDetectData,
  worktreeDetectLoading,
  worktreeEnabled,
} from "../../state/m3Store";
import { followUpBehavior, setFollowUpBehavior } from "../../state/soloInteractionStore";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import {
  acceptOpenComposerPalette,
  ComposerPalettes,
  stepOpenComposerPalette,
} from "./ComposerPalettes";
import { themeShadow } from "../../theme/elevation";

const MODEL_MEMORY = createModelMemoryAccessors();

/** Beatrice floating rounded ChatInput card with PlanModeIndicator, attachments, slash/@, FolderPickerPopover, ExtraDirsButton, WorktreeChipsRow, AgentSelect, unified ModelSelector, PermissionSelector, SendDeliveryTip, and WorktreeCreatingOverlay. */
export function BeatriceComposer(props: { variant: "home" | "chat" }) {
  const tokens = () => activeTheme().tokens;
  const maxWidth = () => (props.variant === "home" ? 780 : 860);
  const previewAlternateDelivery = signal(false);
  const extraDirsQuery = signal("");

  const hasSendableDraft = () =>
    composerDraft().trim().length > 0 ||
    composerHasAtomChips() ||
    composerAttachments().length > 0;
  // Upstream ChatInput.tsx:8244-8246: default SendButton keeps paper-plane; only morphs when previewing alternate delivery.
  const runningGlyph = () =>
    previewAlternateDelivery() ? alternateFollowUpMode(followUpBehavior()) : null;

  return (
    <View
      style={{
        width: "100%",
        maxWidth: maxWidth(),
        alignSelf: "center",
        gap: 8,
      }}
    >
      <If
        when={Boolean(worktreeCreatingBranch())}
        else={
          <View style={{ width: "100%", gap: 8 }}>
            <If when={activeSession()?.permissionMode === "plan"}>
              <PlanModeIndicator onExit={() => exitPlanMode()} />
            </If>

            <ComposerPalettes />

            <View
              style={{
                borderRadius: 16,
                borderWidth: 1,
                borderColor: tokens().chatInputBorder,
                backgroundColor: withBackdropAlpha(tokens().chatInputBg, wallpaperMode(), "f2"),
                paddingHorizontal: 14,
                paddingTop: 12,
                paddingBottom: 10,
                gap: 8,
                boxShadow: themeShadow("softPanel"),
              }}
            >
              <If when={composerAttachments().length > 0}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  <Each of={composerAttachments()} key={(a) => a.id}>
                    {(att) => (
                      <View
                        testID={`composer-att-${att().id}`}
                        style={{
                          height: 26,
                          paddingHorizontal: 8,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor: tokens().borderSubtle,
                          backgroundColor: tokens().surfaceCard,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <Icon name="file-code" size={12} color={tokens().textSecondary} />
                        <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{att().name}</Text>
                        <Button
                          onPress={() =>
                            composerAttachments.update((list) =>
                              list.filter((x) => x.id !== att().id),
                            )
                          }
                          style={{
                            width: 16,
                            height: 16,
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Icon name="x" size={11} color={tokens().textTertiary} />
                        </Button>
                      </View>
                    )}
                  </Each>
                </View>
              </If>

              <If when={composerComposing()}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text testID="solo-ime-indicator" style={{ fontSize: 12, color: tokens().info }}>
                    {tr("solo.imeComposing")}
                  </Text>
                </View>
              </If>

              <ComposerRichInput
                variant={props.variant}
                onStepPalette={stepOpenComposerPalette}
                onAcceptPalette={acceptOpenComposerPalette}
              />

              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <View
                  style={{
                    flex: 1,
                    minWidth: 0,
                    flexDirection: "row",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 6,
                  }}
                >
                  <Button
                    testID="composer-attach-btn"
                    tooltip={beatriceTooltip(tr("tooltip.attachFiles"), undefined, "top")}
                    onPress={() => {
                      void attachFilesToComposer();
                    }}
                    hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor: tokens().borderSubtle,
                      backgroundColor: tokens().surfaceCard,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name="paperclip" size={13} color={tokens().textSecondary} />
                  </Button>

                  <Button
                    testID="composer-slash-btn"
                    tooltip={beatriceTooltip(tr("tooltip.slashCommands"), undefined, "top")}
                    onPress={() => {
                      composerMentionOpen.set(false);
                      composerSlashOpen.set(!composerSlashOpen());
                    }}
                    hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor: composerSlashOpen() ? tokens().accentBg : tokens().borderSubtle,
                      backgroundColor: composerSlashOpen()
                        ? tokens().accentSoft
                        : tokens().surfaceCard,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name="command" size={12} color={tokens().textSecondary} />
                  </Button>

                  <ExtraDirsButton
                    extraDirsCount={() => {
                      const root = activeWorkspace()?.rootUri ?? "";
                      return root ? (referenceDirsByWorkspace()[root]?.length ?? 0) : 0;
                    }}
                    hasReferenceDirs={() => Boolean(activeWorkspace()?.rootUri)}
                    open={composerExtraDirsOpen}
                    onOpenChange={(next) => {
                      composerExtraDirsOpen.set(next);
                      if (next) {
                        composerSlashOpen.set(false);
                        composerMentionOpen.set(false);
                      } else {
                        extraDirsQuery.set("");
                      }
                    }}
                    visualVariant={props.variant === "home" ? "create-agent" : "default"}
                    panel={
                      <AtMentionPanel
                        embedded
                        query={extraDirsQuery}
                        onQueryChange={(q) => extraDirsQuery.set(q)}
                        files={filesEntries}
                        plugins={() =>
                          pluginsByEngine()[activeSession()?.engine ?? "claude-code"] ?? []
                        }
                        sessions={sessions}
                        activeSessionId={activeSessionId}
                        workingDir={() => activeWorkspace()?.rootUri ?? ""}
                        referenceDirs={() => {
                          const root = activeWorkspace()?.rootUri ?? "";
                          return root ? (referenceDirsByWorkspace()[root] ?? []) : [];
                        }}
                        onAddReferenceDir={(dirPath) => {
                          const root = activeWorkspace()?.rootUri ?? "";
                          if (root) addReferenceDirForWorkspace(root, dirPath);
                        }}
                        onRemoveReferenceDir={(dirPath) => {
                          const root = activeWorkspace()?.rootUri ?? "";
                          if (root) removeReferenceDirForWorkspace(root, dirPath);
                        }}
                        onAttachFiles={() => void attachFilesToComposer()}
                        onSelectFile={(relPath) => {
                          composerExtraDirsOpen.set(false);
                          extraDirsQuery.set("");
                          const base = relPath.split(/[\\/]/).filter(Boolean).pop() || relPath;
                          insertComposerMentionChip({
                            kind: relPath.endsWith("/") ? "dir" : "file",
                            label: base,
                            path: relPath.replace(/\/+$/, ""),
                          });
                        }}
                        onSelectSession={({ sessionId, title }) => {
                          composerExtraDirsOpen.set(false);
                          extraDirsQuery.set("");
                          insertComposerMentionChip({
                            kind: "session",
                            label: title || sessionId,
                            path: buildSessionDeepLink(sessionId),
                            titled: Boolean(title),
                          });
                        }}
                        onSelectPlugin={(pluginName) => {
                          composerExtraDirsOpen.set(false);
                          extraDirsQuery.set("");
                          insertComposerMentionChip(
                            {
                              kind: "slash",
                              label: pluginName.replace(/^\/+/, ""),
                              path: pluginName.replace(/^\/+/, ""),
                            },
                            "/",
                          );
                        }}
                        onClose={() => {
                          composerExtraDirsOpen.set(false);
                          extraDirsQuery.set("");
                        }}
                      />
                    }
                  />

                  <FolderPickerPopover
                    options={() => buildFolderPickerOptions(workspaces())}
                    activeRootUri={() => activeWorkspace()?.rootUri ?? ""}
                    activeLabel={() => activeWorkspace()?.name ?? ""}
                    activeIsSsh={() => activeWorkspace()?.kind === "ssh"}
                    onSelectProject={(opt) => selectWorkspace(opt.workspaceId)}
                    onDeleteAwbProject={(opt) => deleteWorkspaceAction(opt.workspaceId)}
                    onImportLocalFolder={async () => {
                      const picked = await Picker.pickFiles({ multiple: true }).catch(() => []);
                      if (!picked.length) return;
                      const payloads: Array<{ name: string; bytes: Uint8Array; mimeType?: string }> = [];
                      for (const item of picked) {
                        if (!item.file || item.status === "tooLarge") continue;
                        payloads.push({
                          name: item.name,
                          bytes: new Uint8Array(await item.file.arrayBuffer()),
                          mimeType: item.type,
                        });
                      }
                      if (!payloads.length) return;
                      const baseName = payloads[0].name.replace(/\.[^.]+$/, "") || "imported-workspace";
                      await importWorkspaceFromFilesAction(baseName, payloads);
                    }}
                    onAddRemoteProject={() => addRemoteProjectModalOpen.set(true)}
                  />

                  <WorktreeChipsRow
                    compact
                    cwd={() => activeWorkspace()?.rootUri ?? null}
                    enabled={worktreeEnabled}
                    onEnabledChange={(next) => setWorktreeEnabledPref(next)}
                    sourceBranch={worktreeBranch}
                    onSourceBranchChange={(branch) => worktreeBranch.set(branch)}
                    branches={worktreeBranchesList}
                    branchesCurrent={worktreeBranchesCurrent}
                    branchesLoading={worktreeBranchesLoading}
                    branchesFailed={worktreeBranchesFailed}
                    detectLoading={worktreeDetectLoading}
                    detectData={worktreeDetectData}
                    onOpenBranches={() => {
                      const root = activeWorkspace()?.rootUri ?? "";
                      void refreshWorktreeBranchesAction(
                        connectionMode(),
                        credentials(),
                        root,
                        refreshCurrentCredentials,
                      );
                    }}
                    onRetryBranches={() => {
                      const root = activeWorkspace()?.rootUri ?? "";
                      void refreshWorktreeBranchesAction(
                        connectionMode(),
                        credentials(),
                        root,
                        refreshCurrentCredentials,
                      );
                    }}
                  />

                  <If when={props.variant === "home"}>
                    <AgentSelect
                      testID="solo-engine-select"
                      value={engineOfAgentKind(activeSession()?.engine ?? "claude-code")}
                      visualVariant="create-agent"
                      onChange={(vendor) => setSessionEngine(agentKindOfEngine(vendor))}
                    />
                  </If>

                  <ModelSelector
                    testID="solo-model-select"
                    unifiedPanel
                    scope={props.variant === "home" ? "draft" : "session"}
                    capabilitiesByEngine={capabilitiesByEngine()}
                    engine={activeSession()?.engine ?? "claude-code"}
                    modelId={activeSession()?.model ?? "claude-sonnet-4-6"}
                    effort={activeSession()?.effort ?? null}
                    fastMode={Boolean(activeSession()?.fastMode)}
                    engineMarkVendor={engineOfAgentKind(activeSession()?.engine ?? "claude-code")}
                    modelMemory={MODEL_MEMORY}
                    selectedFavoriteUid={getSessionFavoriteAnchor(activeSession()?.id)}
                    onSessionFavoriteAnchorChange={(uid) => {
                      const sess = activeSession();
                      if (sess) setSessionFavoriteAnchor(sess.id, uid);
                    }}
                    onModelChange={(model) => setSessionModel(model)}
                    onEffortChange={(eff) => setSessionEffort(eff)}
                    onFastModeChange={(enabled) => setSessionFastMode(enabled)}
                    onNavigateToProviders={() => openSettingsAt("providers")}
                    onUnifiedSelect={
                      props.variant === "home"
                        ? (sel) => {
                            applyUnifiedSessionModelSelection({
                              engine: agentKindOfEngine(sel.engine),
                              model: sel.modelId,
                              effort: sel.effort ?? null,
                              fastMode: sel.fast,
                              favoriteUid: sel.favoriteUid,
                            });
                          }
                        : undefined
                    }
                    sessionEngineFilter={
                      props.variant === "chat"
                        ? {
                            currentAgent: activeSession()?.engine ?? "claude-code",
                            runtimeAgent: activeSession()?.engine ?? "claude-code",
                            onCrossEngineSelect: async (args) => {
                              const hasHistory = activeMessages().length > 0;
                              if (hasHistory) {
                                const targetLabel =
                                  args.targetAgent === "codex" ? "Codex" : "Claude Code";
                                const confirmed = await requestConfirm({
                                  testID: "cross-engine-switch-confirm",
                                  title: trVars("newChat.modelSelector.agentSwitch.confirmTitle", {
                                    agent: targetLabel,
                                  }),
                                  description: trVars(
                                    "newChat.modelSelector.agentSwitch.confirmDesc",
                                    {
                                      agent: targetLabel,
                                    },
                                  ),
                                  confirmLabel: tr(
                                    "newChat.modelSelector.agentSwitch.confirmAction",
                                  ),
                                  cancelLabel: tr("common.cancel"),
                                });
                                if (!confirmed) return false;
                              }
                              applyUnifiedSessionModelSelection({
                                engine: args.targetAgent,
                                model: args.modelId,
                                effort: args.effort === "" ? null : args.effort,
                                fastMode: args.fast ?? false,
                                favoriteUid: args.favoriteUid ?? null,
                              });
                              return true;
                            },
                          }
                        : undefined
                    }
                  />

                  <PermissionSelector
                    testID="solo-permission-select"
                    engine={activeSession()?.engine ?? "claude-code"}
                    capabilityModes={
                      capabilitiesByEngine()[activeSession()?.engine ?? "claude-code"]
                        ?.permissionModes
                    }
                    permissionMode={activeSession()?.permissionMode ?? "default"}
                    visualVariant={props.variant === "home" ? "create-agent" : "default"}
                    onPermissionModeChange={(mode) => setSessionPermissionMode(mode)}
                  />
                </View>

                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 }}>
                  <If when={isStreaming() || streamingTokenCount() > 0}>
                    <View
                      testID="solo-running-token-pill"
                      style={{
                        height: 24,
                        paddingHorizontal: 8,
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: isStreaming() ? tokens().info : tokens().borderSubtle,
                        backgroundColor: tokens().surfaceCard,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 4,
                      }}
                    >
                      <Icon
                        name="gauge"
                        size={11}
                        color={isStreaming() ? tokens().info : tokens().textTertiary}
                      />
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: "600",
                          color: isStreaming() ? tokens().info : tokens().textSecondary,
                        }}
                      >
                        {isStreaming()
                          ? `${streamingTokenCount()} tok · ${streamingTokensPerSec()} t/s`
                          : `${streamingTokenCount()} tok`}
                      </Text>
                    </View>
                  </If>

                  <If when={isStreaming() && hasSendableDraft()}>
                    <SendButton
                      testID="solo-stop-btn"
                      isStreaming
                      disabled={false}
                      visualVariant={props.variant === "home" ? "create-agent" : "default"}
                      onPress={() => stopStreaming()}
                    />
                  </If>

                  <If
                    when={isStreaming() && hasSendableDraft()}
                    else={
                      <SendButton
                        testID={isStreaming() ? "solo-stop-btn" : "solo-send-btn"}
                        isStreaming={isStreaming()}
                        disabled={!isStreaming() && !hasSendableDraft()}
                        visualVariant={props.variant === "home" ? "create-agent" : "default"}
                        onPress={() => {
                          if (isStreaming()) {
                            stopStreaming();
                            return;
                          }
                          composerSlashOpen.set(false);
                          composerMentionOpen.set(false);
                          void sendSoloMessage();
                        }}
                      />
                    }
                  >
                    <SendDeliveryTip
                      enabled={() => isStreaming() && hasSendableDraft()}
                      defaultMode={followUpBehavior}
                      modifierSendsAlternate={() => composerSendKey() === "enter"}
                      platform={platform.os}
                      onSend={(mode) => {
                        composerSlashOpen.set(false);
                        composerMentionOpen.set(false);
                        void sendSoloMessage(undefined, { delivery: mode });
                      }}
                      onDefaultChange={(mode) => setFollowUpBehavior(mode)}
                      onAlternatePreviewChange={(active) => previewAlternateDelivery.set(active)}
                    >
                      <SendButton
                        testID="solo-queue-send-btn"
                        disabled={false}
                        suppressTooltip
                        alternateGlyph={runningGlyph()}
                        visualVariant={props.variant === "home" ? "create-agent" : "default"}
                        onPress={() => {
                          composerSlashOpen.set(false);
                          composerMentionOpen.set(false);
                          void sendSoloMessage();
                        }}
                      />
                    </SendDeliveryTip>
                  </If>
                </View>
              </View>
            </View>
          </View>
        }
      >
        <WorktreeCreatingOverlay branchName={() => worktreeCreatingBranch() ?? ""} />
      </If>
    </View>
  );
}
