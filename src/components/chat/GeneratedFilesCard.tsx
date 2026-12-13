/**
 * GeneratedFilesCard — 1:1 port of upstream `components/chat/GeneratedFilesCard.tsx`.
 *
 * Displays files created during an assistant turn:
 * - Standard file chips: 28px `RADIUS.full` pills (`max-w-[280px]`, `msg-md-inline-code-bg`)
 *   with file-type icon + truncated filename + click to open in Files tab + right-click native
 *   context menu (`Menu.popup`) to copy path.
 * - Rich document artifact cards (`pdf`/`docx`/`pptx`/`xlsx`): `max-w-[420px]`, `rounded-xl`,
 *   with `DocumentCoverPreview` (142px), `SlidePreview` (measured 16:9), or `SheetPreview` grid.
 * - Collapses beyond `MAX_VISIBLE_FILES` (6) with "Show N more" / "Show less" pill toggles.
 *
 * Deviation: Upstream desktop runs local `fsBrowse.statPath` / OS "Open With" Electron IPC.
 * NSH operates on `awb://` / `ssh://` workspaces over Execution Node RPC, so clicking a chip
 * opens the file directly in the Right Sidebar Files tab (`openWorkspaceFile`) and right-clicking
 * opens a native `Menu.popup` with Copy Path.
 */
import { Clipboard, Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { Menu } from "nsh/desktop";
import { tr, trVars } from "../../i18n";
import { compositeHexOver, withHexAlpha } from "../../theme/elevation";
import { FONT, LINE_HEIGHT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { beatriceTooltip, showToast } from "../ui";
import {
  MAX_VISIBLE_FILES,
  classifyFileTypeIcon,
  formatArtifactSummaryValue,
  type DocumentArtifactMetadata,
  type GeneratedFileRef,
} from "./chatCardsModel";

interface CoverPalette {
  surface: string;
  tint: string;
  accent: string;
  ink: string;
  muted: string;
}

function resolveDocumentCoverPalette(theme: DocumentArtifactMetadata["theme"] = "light"): CoverPalette {
  const tokens = activeTheme().tokens;
  const surface = themeColor("surface", tokens.surface);
  const elevated = themeColor("surface-elevated", tokens.surfaceElevated);
  const hover = themeColor("surface-hover", tokens.surfaceHover);
  const accentCta = themeColor("accent-cta-bg", tokens.accentBg);
  const focusRing = themeColor("focus-ring", tokens.accentBg);
  const textPrimary = themeColor("text-primary", tokens.textPrimary);
  const textSecondary = themeColor("text-secondary", tokens.textSecondary);
  const textTertiary = themeColor("text-tertiary", tokens.textTertiary);

  if (theme === "dark") {
    return {
      surface,
      tint: compositeHexOver(surface, withHexAlpha(textPrimary, 0.12)),
      accent: textPrimary,
      ink: textPrimary,
      muted: textSecondary,
    };
  }
  if (theme === "navy") {
    return {
      surface: compositeHexOver(elevated, withHexAlpha(focusRing, 0.12)),
      tint: compositeHexOver(elevated, withHexAlpha(focusRing, 0.24)),
      accent: focusRing,
      ink: textPrimary,
      muted: textSecondary,
    };
  }
  return {
    surface: elevated,
    tint: hover,
    accent: accentCta,
    ink: textPrimary,
    muted: textTertiary,
  };
}

function formatSummaryLabel(artifact: DocumentArtifactMetadata): string | null {
  if (!artifact.summary) return null;
  return trVars(`chat.generatedFiles.summary.${artifact.summary.kind}`, {
    count: formatArtifactSummaryValue(artifact.summary),
  });
}

function DocumentCoverPreview(props: { artifact: DocumentArtifactMetadata; title: string }) {
  const tokens = () => activeTheme().tokens;
  const palette = () => resolveDocumentCoverPalette(props.artifact.theme);
  const border = () => themeColor("border-default", tokens().borderDefault);
  const outerSurface = () => themeColor("surface", tokens().surface);
  const formatLabel = () => tr(`chat.generatedFiles.formats.${props.artifact.format}`);
  const summaryLabel = () => formatSummaryLabel(props.artifact);

  return (
    <View
      style={{
        height: 142,
        width: "100%",
        borderBottomWidth: 1,
        borderColor: border(),
        backgroundColor: outerSurface(),
        padding: SPACE["3"],
      }}
    >
      <View
        style={{
          flex: 1,
          width: "100%",
          borderRadius: RADIUS.lg,
          borderWidth: 1,
          borderColor: border(),
          backgroundColor: palette().surface,
          paddingHorizontal: SPACE["4"],
          paddingVertical: SPACE["3.5"],
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"] }}>
          <Text
            style={{
              fontSize: FONT["11"],
              fontWeight: WEIGHT.medium,
              color: palette().muted,
            }}
          >
            {formatLabel().toUpperCase()}
          </Text>
          <If when={Boolean(summaryLabel())}>
            <Text style={{ fontSize: FONT["11"], color: palette().muted }}>{summaryLabel()!}</Text>
          </If>
        </View>
        <View
          style={{
            marginTop: SPACE["5"],
            height: 4,
            width: 36,
            borderRadius: RADIUS.full,
            backgroundColor: palette().accent,
          }}
        />
        <Text
          style={{
            marginTop: SPACE["3"],
            fontSize: FONT["15"],
            fontWeight: WEIGHT.semibold,
            lineHeight: LINE_HEIGHT.sm,
            color: palette().ink,
            numberOfLines: 2,
            textOverflow: "ellipsis",
          }}
        >
          {props.title}
        </Text>
        <If when={Boolean(props.artifact.subtitle)}>
          <Text
            style={{
              marginTop: SPACE["1"],
              fontSize: FONT["11"],
              color: palette().muted,
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {props.artifact.subtitle!}
          </Text>
        </If>
      </View>
    </View>
  );
}

function SlidePreview(props: { artifact: DocumentArtifactMetadata; title: string }) {
  const tokens = () => activeTheme().tokens;
  const measuredWidth = signal(0);
  const palette = () => resolveDocumentCoverPalette(props.artifact.theme);
  const border = () => themeColor("border-default", tokens().borderDefault);
  const preview = () =>
    props.artifact.preview?.kind === "slide" ? props.artifact.preview : undefined;
  const previewTitle = () => preview()?.title || props.title;
  const previewSubtitle = () => preview()?.subtitle || props.artifact.subtitle;
  const summaryLabel = () => formatSummaryLabel(props.artifact);
  // Upstream SlidePreview uses aspect-[16/9]; derive exact 16:9 height from measured card width.
  const slideHeight = () =>
    measuredWidth() > 0 ? Math.max(120, Math.round((measuredWidth() * 9) / 16)) : 202;

  return (
    <View
      onLayout={({ bounds }) => {
        if (Math.round(bounds.size.width) !== Math.round(measuredWidth())) {
          measuredWidth.set(bounds.size.width);
        }
      }}
      style={{
        height: slideHeight(),
        width: "100%",
        position: "relative",
        alignItems: "center",
        justifyContent: "center",
        borderBottomWidth: 1,
        borderColor: border(),
        backgroundColor: palette().surface,
        paddingHorizontal: SPACE["8"],
      }}
    >
      <View style={{ alignItems: "center", minWidth: 0 }}>
        <View
          style={{
            marginBottom: SPACE["3"],
            height: 4,
            width: 36,
            borderRadius: RADIUS.full,
            backgroundColor: palette().accent,
          }}
        />
        <Text
          style={{
            fontSize: FONT["15"],
            fontWeight: WEIGHT.semibold,
            lineHeight: LINE_HEIGHT.sm,
            color: palette().ink,
            textAlign: "center",
            numberOfLines: 2,
            textOverflow: "ellipsis",
          }}
        >
          {previewTitle()}
        </Text>
        <If when={Boolean(previewSubtitle())}>
          <Text
            style={{
              marginTop: SPACE["1"],
              fontSize: FONT["11"],
              color: palette().muted,
              textAlign: "center",
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {previewSubtitle()!}
          </Text>
        </If>
      </View>
      <If when={Boolean(summaryLabel())}>
        <View
          style={{
            position: "absolute",
            bottom: SPACE["2"],
            right: SPACE["2"],
            borderRadius: RADIUS.full,
            borderWidth: 1,
            borderColor: border(),
            paddingHorizontal: SPACE["2"],
            paddingVertical: SPACE["0.5"],
          }}
        >
          <Text style={{ fontSize: FONT["11"], color: palette().muted }}>{summaryLabel()!}</Text>
        </View>
      </If>
    </View>
  );
}

function SheetPreview(props: { artifact: DocumentArtifactMetadata; title: string }) {
  const tokens = () => activeTheme().tokens;
  const palette = () => resolveDocumentCoverPalette(props.artifact.theme);
  const border = () => themeColor("border-default", tokens().borderDefault);
  const preview = () =>
    props.artifact.preview?.kind === "sheet" ? props.artifact.preview : undefined;
  const rows = () => preview()?.rows ?? [];
  const columnCount = () => Math.max(1, ...rows().map((r) => r.length));

  return (
    <If
      when={rows().length > 0}
      else={<DocumentCoverPreview artifact={props.artifact} title={props.title} />}
    >
      <View
        style={{
          width: "100%",
          borderBottomWidth: 1,
          borderColor: border(),
          backgroundColor: palette().surface,
        }}
      >
        <Each
          of={rows().map((cells, rowIndex) => ({
            rowIndex,
            cells: Array.from({ length: columnCount() }, (_, colIndex) => cells[colIndex] ?? ""),
          }))}
          key={(r) => String(r.rowIndex)}
        >
          {(rowEntry) => {
            const isHeader = () => rowEntry().rowIndex === 0 && Boolean(preview()?.hasHeader);
            const isLast = () => rowEntry().rowIndex === rows().length - 1;
            const totalCols = () => rowEntry().cells.length;
            return (
              <View
                style={{
                  minHeight: SPACE["8"],
                  flexDirection: "row",
                  borderBottomWidth: isLast() ? 0 : 1,
                  borderColor: border(),
                  backgroundColor: isHeader() ? palette().tint : "transparent",
                }}
              >
                <Each
                  of={rowEntry().cells.map((cell, colIndex) => ({ colIndex, cell }))}
                  key={(c) => String(c.colIndex)}
                >
                  {(cellEntry) => {
                    const isLastCol = () => cellEntry().colIndex === totalCols() - 1;
                    return (
                      <View
                        style={{
                          flex: totalCols() === 3 && cellEntry().colIndex === 1 ? 1.6 : 1,
                          minWidth: 0,
                          borderRightWidth: isLastCol() ? 0 : 1,
                          borderColor: border(),
                          paddingHorizontal: SPACE["2.5"],
                          paddingVertical: SPACE["1.5"],
                          justifyContent: "center",
                        }}
                      >
                        <Text
                          style={{
                            fontSize: isHeader() ? FONT["11"] : FONT.xs,
                            lineHeight: LINE_HEIGHT.sm,
                            color: isHeader() ? palette().muted : palette().ink,
                            numberOfLines: 1,
                            textOverflow: "ellipsis",
                          }}
                        >
                          {cellEntry().cell || "\u00a0"}
                        </Text>
                      </View>
                    );
                  }}
                </Each>
              </View>
            );
          }}
        </Each>
      </View>
    </If>
  );
}

function ArtifactPreview(props: { artifact: DocumentArtifactMetadata; title: string }) {
  if (props.artifact.format === "xlsx") {
    return <SheetPreview artifact={props.artifact} title={props.title} />;
  }
  if (props.artifact.format === "pptx") {
    return <SlidePreview artifact={props.artifact} title={props.title} />;
  }
  return <DocumentCoverPreview artifact={props.artifact} title={props.title} />;
}

function GeneratedFileChip(props: {
  file: GeneratedFileRef;
  onOpenFile?: (path: string) => void;
}) {
  const tokens = () => activeTheme().tokens;
  const artifact = () => props.file.artifact;
  const iconName = () => classifyFileTypeIcon(props.file.name);
  const chipBg = () => themeColor("msg-md-inline-code-bg", tokens().surfaceCard);
  const chipHover = () => themeColor("cmd-palette-item-hover", tokens().surfaceHover);
  const chipText = () => themeColor("msg-assistant-text", tokens().textPrimary);
  const cardBg = () => themeColor("surface-elevated", tokens().surfaceElevated);
  const borderDefault = () => themeColor("border-default", tokens().borderDefault);
  const textPrimary = () => themeColor("text-primary", tokens().textPrimary);
  const textTertiary = () => themeColor("text-tertiary", tokens().textTertiary);

  const copyPath = () => {
    Clipboard.writeText(props.file.path);
    showToast({ title: tr("chat.generatedFiles.pathCopied"), tone: "info" });
  };

  const handleOpen = () => {
    if (props.onOpenFile) {
      props.onOpenFile(props.file.path);
    } else {
      copyPath();
    }
  };

  const handleContextMenu = (e: { pagePosition?: { x: number; y: number } }) => {
    void Menu.popup(
      [
        {
          label: tr("chat.generatedFiles.copyPath"),
          onSelect: copyPath,
        },
      ],
      e.pagePosition,
    ).catch(() => {});
  };

  return (
    <If
      when={artifact()}
      else={
        <Button
          testID={`generated-file-chip-${props.file.name}`}
          tooltip={beatriceTooltip(props.file.path)}
          onPress={handleOpen}
          onContextMenu={handleContextMenu}
          hoverStyle={{ backgroundColor: chipHover() }}
          style={{
            height: SPACE["7"],
            maxWidth: 280,
            alignSelf: "flex-start",
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["1.5"],
            borderRadius: RADIUS.full,
            backgroundColor: chipBg(),
            paddingHorizontal: SPACE["2.5"],
            paddingVertical: SPACE["1.5"],
          }}
        >
          <View style={{ opacity: 0.7 }}>
            <Icon name={iconName()} size={14} color={chipText()} />
          </View>
          <Text
            style={{
              flexShrink: 1,
              minWidth: 0,
              fontSize: FONT["13"],
              fontWeight: WEIGHT.medium,
              color: chipText(),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {props.file.name}
          </Text>
        </Button>
      }
    >
      {(art) => {
        const title = () => art().title || props.file.name;
        const formatLabel = () => tr(`chat.generatedFiles.formats.${art().format}`);
        const summaryLabel = () => formatSummaryLabel(art());
        return (
          <Button
            testID={`generated-artifact-card-${props.file.name}`}
            tooltip={beatriceTooltip(props.file.path)}
            onPress={handleOpen}
            onContextMenu={handleContextMenu}
            hoverStyle={{ borderColor: textTertiary() }}
            style={{
              width: "100%",
              maxWidth: 420,
              overflow: "hidden",
              borderRadius: RADIUS.xl,
              borderWidth: 1,
              borderColor: borderDefault(),
              backgroundColor: cardBg(),
            }}
          >
            <ArtifactPreview artifact={art()} title={title()} />
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: SPACE["3"],
                paddingHorizontal: SPACE["3"],
                paddingVertical: SPACE["2.5"],
              }}
            >
              <View style={{ flex: 1, minWidth: 0, gap: SPACE["0.5"] }}>
                <Text
                  style={{
                    fontSize: FONT["13"],
                    fontWeight: WEIGHT.medium,
                    lineHeight: LINE_HEIGHT.sm,
                    color: textPrimary(),
                    numberOfLines: 1,
                    textOverflow: "ellipsis",
                  }}
                >
                  {title()}
                </Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"], minWidth: 0 }}>
                  <Text style={{ fontSize: FONT["11"], color: textTertiary(), flexShrink: 0 }}>
                    {formatLabel()}
                  </Text>
                  <If when={Boolean(summaryLabel())}>
                    <Text style={{ fontSize: FONT["11"], color: textTertiary() }}>·</Text>
                    <Text style={{ fontSize: FONT["11"], color: textTertiary(), flexShrink: 0 }}>
                      {summaryLabel()!}
                    </Text>
                  </If>
                  <Text style={{ fontSize: FONT["11"], color: textTertiary() }}>·</Text>
                  <Text
                    style={{
                      flexShrink: 1,
                      minWidth: 0,
                      fontSize: FONT["11"],
                      color: textTertiary(),
                      numberOfLines: 1,
                      textOverflow: "ellipsis",
                    }}
                  >
                    {props.file.name}
                  </Text>
                </View>
              </View>
              <Icon name={iconName()} size={15} color={textTertiary()} />
            </View>
          </Button>
        );
      }}
    </If>
  );
}

export interface GeneratedFilesCardProps {
  files: readonly GeneratedFileRef[];
  onOpenFile?: (path: string) => void;
  testID?: string;
}

export function GeneratedFilesCard(props: GeneratedFilesCardProps) {
  const tokens = () => activeTheme().tokens;
  const expanded = signal(false);

  const visible = () =>
    expanded() ? props.files : props.files.slice(0, MAX_VISIBLE_FILES);
  const hiddenCount = () => Math.max(0, props.files.length - visible().length);
  const hasArtifacts = () => props.files.some((f) => Boolean(f.artifact));
  const hasOnlyArtifacts = () => props.files.length > 0 && props.files.every((f) => Boolean(f.artifact));

  const textSecondary = () => themeColor("text-secondary", tokens().textSecondary);
  const pillHover = () => themeColor("cmd-palette-item-hover", tokens().surfaceHover);

  return (
    <If when={props.files.length > 0}>
      <View
        testID={props.testID ?? "solo-generated-files-card"}
        style={{
          marginVertical: SPACE["1"],
          gap: SPACE["2"],
        }}
      >
        <If when={!hasOnlyArtifacts()}>
          <Text
            style={{
              fontSize: FONT.xs,
              fontWeight: WEIGHT.medium,
              color: textSecondary(),
            }}
          >
            {tr("chat.generatedFiles.title")}
          </Text>
        </If>

        <View
          style={{
            flexDirection: hasArtifacts() ? "column" : "row",
            flexWrap: hasArtifacts() ? "nowrap" : "wrap",
            gap: SPACE["2"],
          }}
        >
          <Each of={visible()} key={(f) => f.path}>
            {(f) => <GeneratedFileChip file={f()} onOpenFile={props.onOpenFile} />}
          </Each>

          <If when={hiddenCount() > 0}>
            <Button
              testID="generated-files-show-more"
              onPress={() => expanded.set(true)}
              hoverStyle={{ backgroundColor: pillHover() }}
              style={{
                height: SPACE["7"],
                flexDirection: "row",
                alignItems: "center",
                gap: SPACE["1"],
                borderRadius: RADIUS.full,
                paddingHorizontal: SPACE["2.5"],
                paddingVertical: SPACE["1.5"],
                alignSelf: "flex-start",
              }}
            >
              <Text style={{ fontSize: FONT["13"], color: textSecondary() }}>
                {trVars("chat.generatedFiles.showMore", { count: hiddenCount() })}
              </Text>
              <Icon name="chevron-down" size={14} color={textSecondary()} />
            </Button>
          </If>

          <If when={expanded() && props.files.length > MAX_VISIBLE_FILES}>
            <Button
              testID="generated-files-show-less"
              onPress={() => expanded.set(false)}
              hoverStyle={{ backgroundColor: pillHover() }}
              style={{
                height: SPACE["7"],
                flexDirection: "row",
                alignItems: "center",
                gap: SPACE["1"],
                borderRadius: RADIUS.full,
                paddingHorizontal: SPACE["2.5"],
                paddingVertical: SPACE["1.5"],
                alignSelf: "flex-start",
              }}
            >
              <Text style={{ fontSize: FONT["13"], color: textSecondary() }}>
                {tr("chat.generatedFiles.showLess")}
              </Text>
              <Icon name="chevron-up" size={14} color={textSecondary()} />
            </Button>
          </If>
        </View>
      </View>
    </If>
  );
}
