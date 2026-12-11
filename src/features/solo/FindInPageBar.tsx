import { Text, View } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { beatriceTooltip } from "../../components/ui";
import { tr } from "../../i18n";
import { activeMessages } from "../../state/appStore";
import {
  closeFindBar,
  findBarOpen,
  findCaseSensitive,
  findMatchIndex,
  findQuery,
  findSessionMatches,
  setFindQuery,
  stepFindMatch,
  toggleFindCaseSensitive,
} from "../../state/findInPageStore";
import { activeTheme } from "../../theme/themeStore";

/** Floating search bar inside Solo chat for stepping through conversation matches. */
export function FindInPageBar() {
  const tokens = () => activeTheme().tokens;
  const matches = () =>
    findSessionMatches(
      activeMessages().map((m) => ({ id: m.id, text: m.content })),
      findQuery(),
      findCaseSensitive(),
    );

  const countText = () => {
    const q = findQuery();
    const list = matches();
    if (!q) return "";
    if (list.length === 0) return tr("find.noMatches");
    const active = Math.min(findMatchIndex() + 1, list.length);
    return `${active} / ${list.length}`;
  };

  return (
    <If when={findBarOpen()}>
      <View
        testID="solo-find-bar"
        style={{
          marginHorizontal: 24,
          marginTop: 10,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: tokens().borderDefault,
          backgroundColor: tokens().surfaceElevated,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
        }}
      >
        <Icon name="search" size={13} color={tokens().textTertiary} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Input
            testID="find-in-page-input"
            value={findQuery()}
            placeholder={tr("find.placeholder")}
            onChange={({ value }) => setFindQuery(value)}
            onSubmit={() => stepFindMatch(1, matches().length)}
            style={{
              backgroundColor: "transparent",
              borderWidth: 0,
              paddingVertical: 2,
              fontSize: 12,
              color: tokens().textPrimary,
              placeholderColor: tokens().textTertiary,
              caretColor: tokens().accentBg,
            }}
          />
        </View>

        <If when={Boolean(findQuery())}>
          <Text
            testID="find-in-page-count"
            style={{ fontSize: 11, color: matches().length === 0 ? tokens().warning : tokens().textSecondary }}
          >
            {countText()}
          </Text>
        </If>

        <Button
          testID="find-case-btn"
          tooltip={beatriceTooltip(tr("find.caseSensitive"))}
          onPress={() => toggleFindCaseSensitive()}
          hoverStyle={{ backgroundColor: tokens().surfaceHover }}
          style={{
            height: 24,
            paddingHorizontal: 6,
            borderRadius: 6,
            borderWidth: 1,
            borderColor: findCaseSensitive() ? tokens().accentBg : tokens().borderSubtle,
            backgroundColor: findCaseSensitive() ? tokens().sidebarItemActive : "transparent",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              fontSize: 11,
              fontWeight: "600",
              color: findCaseSensitive() ? tokens().accentBg : tokens().textSecondary,
            }}
          >
            Aa
          </Text>
        </Button>

        <Button
          testID="find-prev-btn"
          tooltip={beatriceTooltip(tr("find.prev"))}
          onPress={() => stepFindMatch(-1, matches().length)}
          disabled={matches().length === 0}
          hoverStyle={{ backgroundColor: tokens().surfaceHover }}
          style={{
            width: 24,
            height: 24,
            borderRadius: 6,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="chevron-up" size={13} color={tokens().textSecondary} />
        </Button>

        <Button
          testID="find-next-btn"
          tooltip={beatriceTooltip(tr("find.next"))}
          onPress={() => stepFindMatch(1, matches().length)}
          disabled={matches().length === 0}
          hoverStyle={{ backgroundColor: tokens().surfaceHover }}
          style={{
            width: 24,
            height: 24,
            borderRadius: 6,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="chevron-down" size={13} color={tokens().textSecondary} />
        </Button>

        <Button
          testID="find-close-btn"
          tooltip={beatriceTooltip(tr("find.close"))}
          onPress={() => closeFindBar()}
          hoverStyle={{ backgroundColor: tokens().surfaceHover }}
          style={{
            width: 24,
            height: 24,
            borderRadius: 6,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="x" size={13} color={tokens().textTertiary} />
        </Button>
      </View>
    </If>
  );
}
