import { View } from "nsh";
import { buildSessionDeepLink } from "../../components/chat/inlineChipsModel";
import { AtMentionPanel } from "../../components/new-chat/AtMentionPanel";
import { SlashCommandPalette } from "../../components/new-chat/SlashCommandPalette";
import { composerDocJson } from "../../components/new-chat/composerEditorBus";
import { insertComposerMentionChip } from "../../components/new-chat/composerEditorCommands";
import { detectComposerTriggers } from "../../components/new-chat/composerEditorNodesModel";
import {
  buildAtMentionView,
  buildSlashCommandCatalog,
  filterAndGroupSlashCommands,
  isAtMentionEntryDisabled,
  MAX_EXTRA_DIRS,
  nextEnabledMentionIndex,
  nextSlashCommandIndex,
  type AtMentionEntry,
  type SlashCommandItem,
} from "../../components/new-chat/composerPalettesModel";
import { tr, trVars } from "../../i18n";
import {
  activeSession,
  activeSessionId,
  activeWorkspace,
  attachFilesToComposer,
  composerDraft,
  filesEntries,
  sessions,
} from "../../state/appStore";
import {
  composerMentionOpen,
  composerPaletteFocusIndex,
  composerSlashOpen,
  personalSkills,
  pluginsByEngine,
  referenceDirsByWorkspace,
} from "../../state/m3Store";

function activeEngineForPalette() {
  return activeSession()?.engine ?? "claude-code";
}

function getSlashQuery(): string {
  const doc = composerDocJson();
  if (doc) {
    const t = detectComposerTriggers(doc);
    if (t.slashOpen) return t.slashQuery;
  }
  const m = composerDraft().trimStart().match(/^\/([^\s]*)/);
  return m?.[1] ?? "";
}

function getMentionQuery(): string {
  const doc = composerDocJson();
  if (doc) {
    const t = detectComposerTriggers(doc);
    if (t.mentionOpen) return t.mentionQuery;
  }
  const m = composerDraft().match(/(?:^|\s)@([^\s@]*)$/);
  return m?.[1] ?? "";
}

function getSlashCatalog(): SlashCommandItem[] {
  const engine = activeEngineForPalette();
  return buildSlashCommandCatalog({
    engine,
    skills: personalSkills(),
    plugins: pluginsByEngine()[engine] ?? [],
    personalSkillFallback: tr("solo.slash.personalSkill"),
    descriptions: {
      help: tr("commandPalette.commands.help"),
      clear: tr("commandPalette.commands.clear"),
      goal: tr("commandPalette.commands.goal"),
      plan: tr("commandPalette.commands.plan"),
      savepoint: tr("commandPalette.commands.savepoint"),
      pwd: tr("commandPalette.commands.pwd"),
      status: tr("commandPalette.commands.status"),
      compact: tr("commandPalette.commands.compact"),
      context: tr("commandPalette.commands.context"),
      cost: tr("commandPalette.commands.cost"),
      issue: trVars("commandPalette.commands.issue", { appTitle: tr("app.title") }),
    },
  });
}

function getStandaloneMentionView() {
  const engine = activeEngineForPalette();
  const root = activeWorkspace()?.rootUri ?? "";
  return buildAtMentionView({
    query: getMentionQuery(),
    embedded: false,
    files: filesEntries(),
    plugins: pluginsByEngine()[engine] ?? [],
    sessions: sessions(),
    activeSessionId: activeSessionId(),
    referenceDirsCount: root ? (referenceDirsByWorkspace()[root]?.length ?? 0) : 0,
    disabledPluginsLabel: tr("extraDirs.pluginDisabled"),
    atLimitLabel: trVars("extraDirs.atLimit", { max: MAX_EXTRA_DIRS }),
  });
}

function applySlashCommand(cmd: SlashCommandItem): void {
  composerSlashOpen.set(false);
  composerPaletteFocusIndex.set(0);
  if (cmd.name === "/clear") {
    composerDraft.set("");
    return;
  }
  const cleanName = cmd.name.replace(/^\/+/, "");
  insertComposerMentionChip(
    { kind: "slash", label: cleanName, path: cleanName },
    "/",
  );
}

function applyMentionFile(relPath: string): void {
  composerMentionOpen.set(false);
  composerPaletteFocusIndex.set(0);
  const cleanPath = relPath.replace(/\/+$/, "");
  const base = cleanPath.split(/[\\/]/).filter(Boolean).pop() || cleanPath;
  insertComposerMentionChip(
    { kind: relPath.endsWith("/") ? "dir" : "file", label: base, path: cleanPath },
    "@",
  );
}

function applyMentionSession(sessionId: string, title?: string): void {
  composerMentionOpen.set(false);
  composerPaletteFocusIndex.set(0);
  insertComposerMentionChip(
    {
      kind: "session",
      label: title || sessionId,
      path: buildSessionDeepLink(sessionId),
      titled: Boolean(title),
    },
    "@",
  );
}

function applyMentionPlugin(name: string): void {
  composerMentionOpen.set(false);
  composerPaletteFocusIndex.set(0);
  const cleanName = name.replace(/^\/+/, "");
  insertComposerMentionChip(
    { kind: "slash", label: cleanName, path: cleanName },
    "@",
  );
}

function applyStandaloneMentionEntry(entry: AtMentionEntry): void {
  if (isAtMentionEntryDisabled(entry)) return;
  if (entry.kind === "action" && entry.id === "add-files") {
    composerMentionOpen.set(false);
    composerPaletteFocusIndex.set(0);
    void attachFilesToComposer();
    return;
  }
  if (entry.kind === "file") {
    applyMentionFile(entry.relPath);
    return;
  }
  if (entry.kind === "session") {
    applyMentionSession(entry.sessionId, entry.title);
    return;
  }
  if (entry.kind === "plugin") {
    applyMentionPlugin(entry.name);
  }
}

/** Moves keyboard focus inside an open standalone `/` or `@` composer palette. Returns true if consumed. */
export function stepOpenComposerPalette(delta: 1 | -1): boolean {
  if (composerSlashOpen()) {
    const flat = filterAndGroupSlashCommands(getSlashCatalog(), getSlashQuery()).flat;
    if (flat.length === 0) return false;
    composerPaletteFocusIndex.set(
      nextSlashCommandIndex(composerPaletteFocusIndex(), delta, flat.length),
    );
    return true;
  }
  if (composerMentionOpen()) {
    const flat = getStandaloneMentionView().flatNavigable;
    if (flat.length === 0) return false;
    composerPaletteFocusIndex.set(
      nextEnabledMentionIndex(flat, composerPaletteFocusIndex(), delta),
    );
    return true;
  }
  return false;
}

/** Accepts the focused item of an open standalone `/` or `@` palette on Enter. Returns true if consumed. */
export function acceptOpenComposerPalette(): boolean {
  if (composerSlashOpen()) {
    const flat = filterAndGroupSlashCommands(getSlashCatalog(), getSlashQuery()).flat;
    if (flat.length === 0) return false;
    const idx = Math.max(0, Math.min(composerPaletteFocusIndex(), flat.length - 1));
    const target = flat[idx];
    if (!target) return false;
    applySlashCommand(target);
    return true;
  }
  if (composerMentionOpen()) {
    const flat = getStandaloneMentionView().flatNavigable;
    if (flat.length === 0) return false;
    const idx = Math.max(0, Math.min(composerPaletteFocusIndex(), flat.length - 1));
    const target = flat[idx];
    if (!target || isAtMentionEntryDisabled(target)) return false;
    applyStandaloneMentionEntry(target);
    return true;
  }
  return false;
}

/** Popover palettes for Slash commands (`/`) and `@` workspace resource mentions inside BeatriceComposer. */
export function ComposerPalettes() {
  return (
    <View style={{ gap: 6 }}>
      <If when={composerSlashOpen()}>
        <SlashCommandPalette
          commands={getSlashCatalog}
          query={getSlashQuery}
          focusedIndex={composerPaletteFocusIndex}
          onFocusedIndexChange={(idx) => composerPaletteFocusIndex.set(idx)}
          onSelect={(cmd) => applySlashCommand(cmd)}
        />
      </If>

      <If when={composerMentionOpen()}>
        <AtMentionPanel
          query={getMentionQuery}
          files={filesEntries}
          plugins={() => pluginsByEngine()[activeEngineForPalette()] ?? []}
          sessions={sessions}
          activeSessionId={activeSessionId}
          workingDir={() => activeWorkspace()?.rootUri ?? ""}
          focusedIndex={composerPaletteFocusIndex}
          onFocusedIndexChange={(idx) => composerPaletteFocusIndex.set(idx)}
          onAttachFiles={() => void attachFilesToComposer()}
          onSelectFile={(relPath) => applyMentionFile(relPath)}
          onSelectSession={({ sessionId, title }) => applyMentionSession(sessionId, title)}
          onSelectPlugin={(name) => applyMentionPlugin(name)}
          onClose={() => {
            composerMentionOpen.set(false);
            composerPaletteFocusIndex.set(0);
          }}
        />
      </If>
    </View>
  );
}
