import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { AppPopover, beatriceTooltip, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  TASK_TAG_COLOR_HEX,
  TASK_TAG_COLOR_ORDER,
  clearTagFilter,
  createTaskTag,
  deleteTaskTag,
  selectedTagFilterIds,
  tagsForSession,
  taskTags,
  toggleSessionTag,
  toggleTagFilter,
  type TaskTagColor,
} from "../../state/taskTagsStore";
import { activeTheme } from "../../theme/themeStore";

/** Displays compact colored dots on a sidebar session row for assigned task tags. */
export function TaskTagDots(props: { sessionId: string; maxDots?: number }) {
  const tokens = () => activeTheme().tokens;
  const maxDots = props.maxDots ?? 3;
  const assigned = () => tagsForSession(props.sessionId);
  const visible = () => assigned().slice(0, maxDots);
  const overflow = () => Math.max(0, assigned().length - maxDots);

  return (
    <If when={assigned().length > 0}>
      <View
        testID={`solo-session-tags-${props.sessionId}`}
        style={{ flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 0 }}
      >
        <Each of={visible()} key={(tag) => tag.id}>
          {(tag) => (
            <View
              style={{
                width: 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: TASK_TAG_COLOR_HEX[tag().color],
              }}
            />
          )}
        </Each>
        <If when={overflow() > 0}>
          <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().textTertiary }}>
            {`+${overflow()}`}
          </Text>
        </If>
      </View>
    </If>
  );
}

/** Renders cross-project sidebar filter pills for assigned task tags. */
export function TaskTagFilterBar() {
  const tokens = () => activeTheme().tokens;

  return (
    <If when={taskTags().length > 0}>
      <View
        testID="solo-tag-filter-bar"
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 4,
          paddingTop: 2,
        }}
      >
        <Each of={taskTags()} key={(tag) => tag.id}>
          {(tag) => {
            const active = () => selectedTagFilterIds().includes(tag().id);
            return (
              <Button
                testID={`solo-tag-filter-${tag().id}`}
                onPress={() => toggleTagFilter(tag().id)}
                hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
                style={{
                  height: 20,
                  paddingHorizontal: 7,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: active() ? tokens().accentBg : tokens().borderSubtle,
                  backgroundColor: active() ? tokens().sidebarItemActive : tokens().surfaceCard,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <View
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: TASK_TAG_COLOR_HEX[tag().color],
                  }}
                />
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: active() ? "600" : "500",
                    color: active() ? tokens().textPrimary : tokens().textSecondary,
                  }}
                >
                  {tag().name}
                </Text>
              </Button>
            );
          }}
        </Each>
        <If when={selectedTagFilterIds().length > 0}>
          <Button
            testID="solo-tag-filter-clear"
            tooltip={beatriceTooltip(tr("tags.clearFilter"))}
            onPress={() => clearTagFilter()}
            hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
            style={{
              width: 20,
              height: 20,
              borderRadius: 10,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="x" size={11} color={tokens().textTertiary} />
          </Button>
        </If>
      </View>
    </If>
  );
}

/** Header popover for toggling, creating, and deleting task tags on the active Solo session. */
export function TaskTagAssignPopover(props: { sessionId: string }) {
  const tokens = () => activeTheme().tokens;
  const open = signal(false);
  const newName = signal("");
  const newColor = signal<TaskTagColor>("blue");
  const assigned = () => tagsForSession(props.sessionId);

  function handleCreate(): void {
    const clean = newName().trim();
    if (!clean) return;
    const created = createTaskTag(clean, newColor(), props.sessionId);
    if (!created) return;
    newName.set("");
    showToast({ id: "tag-created", title: `${tr("tags.created")}: ${created.name}`, tone: "success" });
  }

  return (
    <AppPopover
      testID="solo-tags-popover"
      open={open()}
      onOpenChange={({ open: next }) => open.set(next)}
      placement="bottom"
      align="end"
      popupStyle={{ width: 256, padding: 12 }}
      trigger={
        <Button
          testID="solo-tags-btn"
          tooltip={beatriceTooltip(tr("tooltip.tags"))}
          hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: assigned().length > 0 ? tokens().accentBg : tokens().borderSubtle,
            backgroundColor: assigned().length > 0 ? tokens().sidebarItemActive : "transparent",
            alignItems: "center",
            justifyContent: "center",
            flexDirection: "row",
          }}
        >
          <Icon
            name="tag"
            size={13}
            color={assigned().length > 0 ? tokens().accentBg : tokens().textSecondary}
          />
        </Button>
      }
    >
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
            {tr("tags.title")}
          </Text>
          <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
            {`${assigned().length}`}
          </Text>
        </View>

        <View style={{ gap: 3 }}>
          <Each of={taskTags()} key={(tag) => tag.id}>
            {(tag) => {
              const checked = () => assigned().some((item) => item.id === tag().id);
              return (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Button
                    testID={`solo-tag-toggle-${tag().id}`}
                    onPress={() => toggleSessionTag(props.sessionId, tag().id)}
                    hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      height: 26,
                      paddingHorizontal: 8,
                      borderRadius: 6,
                      backgroundColor: checked() ? tokens().sidebarItemActive : "transparent",
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 6,
                    }}
                  >
                    <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <View
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 4,
                          backgroundColor: TASK_TAG_COLOR_HEX[tag().color],
                        }}
                      />
                      <Text
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: 12,
                          color: tokens().textPrimary,
                          numberOfLines: 1,
                          textOverflow: "ellipsis",
                        }}
                      >
                        {tag().name}
                      </Text>
                    </View>
                    <If when={checked()}>
                      <Icon name="check" size={12} color={tokens().accentBg} />
                    </If>
                  </Button>
                  <Button
                    testID={`solo-tag-delete-${tag().id}`}
                    onPress={() => deleteTaskTag(tag().id)}
                    hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name="trash-2" size={11} color={tokens().textTertiary} />
                  </Button>
                </View>
              );
            }}
          </Each>
        </View>

        <View
          style={{
            borderTopWidth: 1,
            borderColor: tokens().borderSubtle,
            paddingTop: 8,
            gap: 8,
          }}
        >
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            <Each of={TASK_TAG_COLOR_ORDER} key={(c) => c}>
              {(color) => (
                <Button
                  testID={`solo-tag-color-${color()}`}
                  onPress={() => newColor.set(color())}
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: 8,
                    borderWidth: newColor() === color() ? 2 : 1,
                    borderColor: newColor() === color() ? tokens().textPrimary : tokens().borderSubtle,
                    backgroundColor: TASK_TAG_COLOR_HEX[color()],
                  }}
                />
              )}
            </Each>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Input
                testID="solo-tag-create-input"
                value={newName()}
                placeholder={tr("tags.createPlaceholder")}
                onChange={({ value }) => newName.set(value)}
                onSubmit={() => handleCreate()}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 12,
                  color: tokens().textPrimary,
                  placeholderColor: tokens().textTertiary,
                  caretColor: tokens().accentBg,
                }}
              />
            </View>
            <Button
              testID="solo-tag-create-btn"
              onPress={() => handleCreate()}
              hoverStyle={{ opacity: 0.9 }}
              style={{
                height: 26,
                paddingHorizontal: 10,
                borderRadius: 6,
                backgroundColor: tokens().accentBg,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                {tr("common.create")}
              </Text>
            </Button>
          </View>
        </View>
      </View>
    </AppPopover>
  );
}
