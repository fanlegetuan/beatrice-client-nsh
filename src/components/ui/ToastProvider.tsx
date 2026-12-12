import { effect, Overlay, signal, Text, View } from "nsh";
import { Button, Toast, ToastManager, ToastStack } from "nsh/base";
import { activeTheme } from "../../theme/themeStore";
import { Icon, type IconName } from "../Icon";
import { themeShadow } from "../../theme/elevation";

export type ToastTone = "info" | "success" | "warning" | "error";

export interface ShowToastOptions {
  id?: string;
  title: string;
  description?: string;
  tone?: ToastTone;
  durationMs?: number;
}

interface ToastPayload {
  title: string;
  description?: string;
  tone: ToastTone;
}

const manager = new ToastManager({ duration: 2800, exitDuration: 180 });
const toastTick = signal(0);
const stackPaused = signal(false);
let seq = 0;

function toneVisual(tone: ToastTone): { icon: IconName; color: string } {
  const tokens = activeTheme().tokens;
  if (tone === "success") return { icon: "check", color: tokens.success };
  if (tone === "warning") return { icon: "shield", color: tokens.warning };
  if (tone === "error") return { icon: "x", color: tokens.destructive };
  return { icon: "info", color: tokens.info };
}

/** Pushes a transient notification onto the Beatrice bottom-right ToastStack. */
export function showToast(opts: ShowToastOptions): string {
  const id = opts.id ?? `toast-${++seq}`;
  const payload: ToastPayload = {
    title: opts.title,
    description: opts.description,
    tone: opts.tone ?? "info",
  };
  manager.push(id, payload, { timeout: opts.durationMs ?? 2800 });
  toastTick.update((n) => n + 1);
  return id;
}

/** Dismisses an active toast immediately. */
export function dismissToast(id: string): void {
  if (manager.dismiss(id)) {
    toastTick.update((n) => n + 1);
  }
}

/** Global bottom-right ToastStack overlay host using NSH native ToastManager + Overlay. */
export function AppToastHost() {
  const tokens = () => activeTheme().tokens;
  const entries = () => {
    void toastTick();
    return manager.visible(2);
  };

  effect(() => {
    void toastTick();
    const isPaused = stackPaused();
    if (manager.isEmpty() || isPaused) return;
    const handle = setTimeout(() => {
      const adv = manager.advance(stackPaused());
      if (adv.changed || !manager.isEmpty()) {
        toastTick.update((n) => n + 1);
      }
    }, 180);
    return () => clearTimeout(handle);
  });

  return (
    <If when={entries().length > 0}>
      <Overlay
        style={{
          position: "absolute",
          right: 16,
          bottom: 16,
          width: 320,
          maxWidth: "90%",
          pointerEvents: "box-none",
        }}
      >
        <ToastStack
          testID="app-toast-stack"
          placement="bottomRight"
          onExpandedChange={({ expanded }) => stackPaused.set(expanded)}
          onCancel={() => {
            const list = manager.entries();
            const newest = list[list.length - 1];
            if (newest) dismissToast(newest.id);
          }}
        >
          <Each of={entries()} key={(entry) => entry.id}>
            {(entry) => {
              const payload = () => (entry().value ?? { title: "", tone: "info" }) as ToastPayload;
              const visual = () => toneVisual(payload().tone);
              return (
                <Toast
                  testID={`app-toast-${entry().id}`}
                  transitionStatus={entry().status}
                  onDismissRequest={() => dismissToast(entry().id)}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: tokens().borderDefault,
                    backgroundColor: tokens().surfaceElevated,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    boxShadow: themeShadow("menu"),
                  }}
                >
                  <Icon name={visual().icon} size={15} color={visual().color} />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                      {payload().title}
                    </Text>
                    <If when={payload().description ?? null}>
                      {(desc) => (
                        <Text
                          style={{
                            fontSize: 11,
                            color: tokens().textSecondary,
                            numberOfLines: 2,
                            textOverflow: "ellipsis",
                          }}
                        >
                          {desc()}
                        </Text>
                      )}
                    </If>
                  </View>
                  <Button
                    testID={`toast-dismiss-${entry().id}`}
                    onPress={() => dismissToast(entry().id)}
                    hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 12,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name="x" size={12} color={tokens().textTertiary} />
                  </Button>
                </Toast>
              );
            }}
          </Each>
        </ToastStack>
      </Overlay>
    </If>
  );
}
