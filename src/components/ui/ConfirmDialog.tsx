import { computed, signal, Text, View, type JSX } from "nsh";
import { Button, Dialog } from "nsh/base";
import { tr } from "../../i18n";
import { activeTheme } from "../../theme/themeStore";
import { Icon, type IconName } from "../Icon";
import { modalOverlayColor, themeShadow } from "../../theme/elevation";

export interface ConfirmOptions {
  title: string;
  description?: string;
  body?: () => JSX.Element;
  icon?: IconName;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  testID?: string;
}

interface ConfirmRequest extends ConfirmOptions {
  resolve: (confirmed: boolean) => void;
}

const pendingConfirm = signal<ConfirmRequest | null>(null);

export const hasPendingConfirm = computed(() => pendingConfirm() !== null);

/** Opens a Beatrice-themed confirmation dialog and resolves true on confirm or false on cancel/dismiss. */
export function requestConfirm(options: ConfirmOptions): Promise<boolean> {
  const previous = pendingConfirm();
  if (previous) {
    previous.resolve(false);
  }
  return new Promise<boolean>((resolve) => {
    pendingConfirm.set({ ...options, resolve });
  });
}

function resolveConfirm(confirmed: boolean): void {
  const current = pendingConfirm();
  if (!current) return;
  pendingConfirm.set(null);
  current.resolve(confirmed);
}

/** Global modal confirmation dialog host styled with active Beatrice theme tokens. */
export function ConfirmDialogHost() {
  const tokens = () => activeTheme().tokens;
  const current = () => pendingConfirm();

  return (
    <If when={current()}>
      {(req) => {
        const destructive = () => Boolean(req().destructive);
        return (
          <Dialog
            testID={req().testID ?? "confirm-dialog"}
            open={Boolean(current())}
            role="alertdialog"
            animation="fade"
            accessibilityLabel={req().title}
            accessibilityDescription={req().description ?? req().title}
            onOpenChange={({ open }) => {
              if (!open) resolveConfirm(false);
            }}
            backdropStyle={{
              backgroundColor: modalOverlayColor(),
            }}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              alignItems: "center",
              justifyContent: "center",
              padding: 20,
              pointerEvents: "box-none",
            }}
          >
            <View
              testID="confirm-dialog-card"
              style={{
                width: req().body ? 440 : 400,
                maxWidth: "90%",
                padding: 20,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: tokens().borderDefault,
                backgroundColor: tokens().surfaceElevated,
                gap: 14,
                pointerEvents: "auto",
                boxShadow: themeShadow("softPanel"),
              }}
            >
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
              <View
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 15,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: destructive() ? tokens().surfaceCard : tokens().accentSoft,
                  borderWidth: 1,
                  borderColor: destructive() ? tokens().destructive : tokens().borderSubtle,
                }}
              >
                <Icon
                  name={req().icon ?? (destructive() ? "trash-2" : "info")}
                  size={15}
                  color={destructive() ? tokens().destructive : tokens().accentBg}
                />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <Text style={{ fontSize: 15, fontWeight: "600", color: tokens().textPrimary }}>
                  {req().title}
                </Text>
                <If when={req().description ?? null}>
                  {(desc) => (
                    <Text style={{ fontSize: 12, lineHeight: 18, color: tokens().textSecondary }}>
                      {desc()}
                    </Text>
                  )}
                </If>
              </View>
            </View>

            <If when={Boolean(req().body)}>
              <View>{req().body?.()}</View>
            </If>

            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
              <Button
                testID="confirm-dialog-cancel"
                onPress={() => resolveConfirm(false)}
                hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                style={{
                  height: 32,
                  paddingHorizontal: 14,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  backgroundColor: tokens().surfaceCard,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "500", color: tokens().textPrimary }}>
                  {req().cancelLabel ?? tr("dialog.cancel")}
                </Text>
              </Button>
              <Button
                testID="confirm-dialog-confirm"
                onPress={() => resolveConfirm(true)}
                hoverStyle={{ opacity: 0.92 }}
                style={{
                  height: 32,
                  paddingHorizontal: 14,
                  borderRadius: 8,
                  backgroundColor: destructive() ? tokens().destructive : tokens().accentBg,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: "600",
                    color: destructive() ? "#ffffff" : tokens().accentFg,
                  }}
                >
                  {req().confirmLabel ?? (destructive() ? tr("dialog.confirmDelete") : tr("dialog.confirm"))}
                </Text>
              </Button>
            </View>
            </View>
          </Dialog>
        );
      }}
    </If>
  );
}
