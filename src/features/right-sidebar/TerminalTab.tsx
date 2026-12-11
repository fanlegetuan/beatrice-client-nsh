import { Text, View, effect, signal } from "nsh";
import { Terminal, type TerminalRef } from "nsh/base";
import { tr } from "../../i18n";
import { activeWorkspace, connectionMode, credentials } from "../../state/appStore";
import { activeTheme } from "../../theme/themeStore";
import { openNodeTermSession } from "../../transport/nodeClient";

/** Right Sidebar Terminal tab supporting demo PTY and real `/term` or `/ssh-term` WebSocket. */
export function TerminalTab() {
  const tokens = () => activeTheme().tokens;
  const termNode = signal<TerminalRef | null>(null);
  const termStatus = signal("Ready (Demo PTY)");
  let lineBuffer = "";
  let remoteTerm: {
    write(data: string): Promise<void>;
    resize(cols: number, rows: number): Promise<void>;
    close(): Promise<void>;
  } | null = null;

  effect(() => {
    const mode = connectionMode();
    const creds = credentials();
    const ws = activeWorkspace();
    const term = termNode();
    if (!term) return;

    if (remoteTerm) {
      void remoteTerm.close().catch(() => undefined);
      remoteTerm = null;
    }

    if (mode === "real" && creds && ws) {
      const targetEndpoint = ws.rootUri.startsWith("ssh://") ? "/ssh-term" : "/term";
      termStatus.set(`Connecting ${targetEndpoint} (${ws.name})…`);
      let cancelled = false;
      void openNodeTermSession(creds, {
        workdir: ws.rootUri,
        cols: 80,
        rows: 24,
        onReady: (pid) => {
          if (!cancelled) termStatus.set(`Connected ${targetEndpoint} PID ${pid}`);
        },
        onData: (chunk) => term.write(chunk),
        onExit: (code) => {
          if (!cancelled) termStatus.set(`Exited (${code})`);
        },
        onError: (err) => {
          if (cancelled) return;
          termStatus.set(`Error: ${err.message}`);
          term.write(`\r\n[term error] ${err.message}\r\n`);
        },
      }).then(
        (handle) => {
          if (cancelled) {
            void handle.close().catch(() => undefined);
            return;
          }
          remoteTerm = handle;
        },
        (err) => {
          if (!cancelled) {
            termStatus.set(err instanceof Error ? err.message : String(err));
          }
        },
      );
      return () => {
        cancelled = true;
        if (remoteTerm) {
          void remoteTerm.close().catch(() => undefined);
          remoteTerm = null;
        }
      };
    }

    termStatus.set("Local Demo PTY");
    term.reset();
    term.write("\x1b[33mBeatrice NSH Terminal\x1b[0m — CJK/UTF-8 ready.\r\n$ ");
    return undefined;
  });

  function handleTermData(data: string): void {
    if (remoteTerm) {
      void remoteTerm.write(data).catch(() => undefined);
      return;
    }
    const term = termNode();
    if (!term) return;
    if (data === "\r" || data === "\n") {
      const cmd = lineBuffer.trim();
      lineBuffer = "";
      term.write("\r\n");
      if (cmd === "help") {
        term.write("Commands: help, ls, uname, clear\r\n");
      } else if (cmd === "ls") {
        term.write("nsh.json  App.tsx  ext/beatrice-native  src/  tools/\r\n");
      } else if (cmd === "uname") {
        term.write("Beatrice NSH (GPUI + beatrice-native 0.1.0)\r\n");
      } else if (cmd === "clear") {
        term.reset();
      } else if (cmd.length > 0) {
        term.write(`echo: ${cmd}\r\n`);
      }
      term.write("$ ");
      return;
    }
    if (data === "\x7f" || data === "\b") {
      if (lineBuffer.length > 0) {
        lineBuffer = lineBuffer.slice(0, -1);
        term.write("\b \b");
      }
      return;
    }
    lineBuffer += data;
    term.write(data);
  }

  return (
    <View style={{ flex: 1, minHeight: 0, gap: 6 }}>
      <View style={{ flexDirection: "column", gap: 2 }}>
        <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textSecondary }}>
          {termStatus()}
        </Text>
        <Text style={{ fontSize: 11, color: tokens().textTertiary }}>{tr("rsb.termHint")}</Text>
      </View>
      <View
        style={{
          flex: 1,
          minHeight: 0,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: tokens().borderSubtle,
          overflow: "hidden",
        }}
      >
        <Terminal
          testID="right-sidebar-terminal"
          ref={(node) => {
            termNode.set(node);
          }}
          fontSize={13}
          onData={({ data }) => handleTermData(data)}
          onResize={({ cols, rows }) => {
            if (remoteTerm) {
              void remoteTerm.resize(cols, rows).catch(() => undefined);
            }
          }}
          style={{ flex: 1 }}
        />
      </View>
    </View>
  );
}
