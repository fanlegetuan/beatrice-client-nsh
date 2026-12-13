/**
 * Inline Create Digital Employee Form extracted from `TeamEmployeesView.tsx`
 * to keep every source file cleanly under 1000 lines.
 */
import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { showToast } from "../../components/ui";
import { tr } from "../../i18n";
import { createEmployeeInSpace } from "../../state/appStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { AgentEngine, TeamEmployeeDetail } from "../../transport/types";
import {
  EMP_NAME_MAX,
  concurrencyValid,
  identityTooLong,
} from "./employeesChatModel";

export function EmployeeCreateForm(props: {
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
  onCancel: () => void;
  onCreated: (employee: TeamEmployeeDetail) => void;
}) {
  const tokens = () => activeTheme().tokens;
  const newEmpName = signal("");
  const newEmpEngine = signal<AgentEngine>("claude-code");
  const newEmpModel = signal("claude-sonnet-4-6");
  const newEmpDesc = signal("");
  const newEmpInstructions = signal("");
  const newEmpAccess = signal<"private" | "space" | "members">("space");
  const newEmpMaxConcurrent = signal("6");
  const newEmpError = signal<string | null>(null);

  async function handleCreateEmployee(): Promise<void> {
    newEmpError.set(null);
    if (identityTooLong({ name: newEmpName(), description: newEmpDesc() })) {
      newEmpError.set(
        newEmpName().length > EMP_NAME_MAX
          ? tr("team.emp.detail.nameTooLong")
          : tr("team.emp.detail.descTooLong"),
      );
      return;
    }
    const maxConc = Number(newEmpMaxConcurrent().trim() || "6");
    if (!concurrencyValid(maxConc)) {
      newEmpError.set(tr("team.emp.detail.concurrencyRange"));
      return;
    }
    const res = await createEmployeeInSpace({
      name: newEmpName(),
      engine: newEmpEngine(),
      model: newEmpModel(),
      description: newEmpDesc(),
      instructions: newEmpInstructions(),
      access: newEmpAccess(),
      max_concurrent: maxConc,
    });
    if (!res.ok) {
      newEmpError.set(res.error);
      return;
    }
    newEmpName.set("");
    newEmpDesc.set("");
    newEmpInstructions.set("");
    newEmpMaxConcurrent.set("6");
    showToast({
      title: tr("team.emp.created"),
      description: res.employee.display_name,
      tone: "success",
    });
    props.onCreated(res.employee);
  }

  return (
    <View testID="team-new-emp-form" style={{ ...props.cardStyle(), gap: SPACE["2.5"] }}>
      <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
        {tr("team.emp.createTitle")}
      </Text>
      <View style={{ flexDirection: "row", gap: SPACE["2"], flexWrap: "wrap" }}>
        <View style={{ flex: 1, minWidth: 160 }}>
          <Input
            testID="team-new-emp-name"
            value={newEmpName()}
            placeholder={tr("team.emp.namePlaceholder")}
            onChange={({ value }) => newEmpName.set(value)}
            style={props.inputStyle()}
          />
        </View>
        <Button
          testID="team-new-emp-engine-claude"
          onPress={() => {
            newEmpEngine.set("claude-code");
            newEmpModel.set("claude-sonnet-4-6");
          }}
          style={{
            paddingHorizontal: SPACE["2.5"],
            paddingVertical: SPACE["1.5"],
            borderRadius: RADIUS.lg,
            borderWidth: 1,
            borderColor:
              newEmpEngine() === "claude-code"
                ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                : themeColor("border-default", tokens().borderDefault),
            backgroundColor:
              newEmpEngine() === "claude-code"
                ? themeColor("accent-soft", tokens().accentSoft)
                : themeColor("surface-elevated", tokens().surfaceElevated),
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
            Claude Code
          </Text>
        </Button>
        <Button
          testID="team-new-emp-engine-codex"
          onPress={() => {
            newEmpEngine.set("codex");
            newEmpModel.set("gpt-5.4");
          }}
          style={{
            paddingHorizontal: SPACE["2.5"],
            paddingVertical: SPACE["1.5"],
            borderRadius: RADIUS.lg,
            borderWidth: 1,
            borderColor:
              newEmpEngine() === "codex"
                ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                : themeColor("border-default", tokens().borderDefault),
            backgroundColor:
              newEmpEngine() === "codex"
                ? themeColor("accent-soft", tokens().accentSoft)
                : themeColor("surface-elevated", tokens().surfaceElevated),
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
            Codex
          </Text>
        </Button>
      </View>

      <View style={{ flexDirection: "row", gap: SPACE["2"] }}>
        <View style={{ flex: 1 }}>
          <Input
            testID="team-new-emp-model"
            value={newEmpModel()}
            placeholder={tr("team.emp.modelPlaceholder")}
            onChange={({ value }) => newEmpModel.set(value)}
            style={props.inputStyle()}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Input
            testID="team-new-emp-desc"
            value={newEmpDesc()}
            placeholder={tr("team.emp.descPlaceholder")}
            onChange={({ value }) => newEmpDesc.set(value)}
            style={props.inputStyle()}
          />
        </View>
        <View style={{ width: 90 }}>
          <Input
            testID="team-new-emp-concurrency"
            value={newEmpMaxConcurrent()}
            placeholder="1–50"
            onChange={({ value }) => newEmpMaxConcurrent.set(value)}
            style={props.inputStyle()}
          />
        </View>
      </View>

      <Input
        testID="team-new-emp-instructions"
        value={newEmpInstructions()}
        placeholder={tr("team.emp.instructionsPlaceholder")}
        onChange={({ value }) => newEmpInstructions.set(value)}
        style={props.inputStyle()}
      />

      <If when={Boolean(newEmpError())}>
        <Text testID="team-new-emp-error" style={{ fontSize: FONT["13"], color: themeColor("error-fg", tokens().destructive) }}>
          {newEmpError() ?? ""}
        </Text>
      </If>

      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: SPACE["2"] }}>
        <View style={{ flexDirection: "row", gap: SPACE["1"] }}>
          {(["private", "members", "space"] as const).map((acc) => (
            <Button
              testID={`team-new-emp-access-${acc}`}
              onPress={() => newEmpAccess.set(acc)}
              style={{
                paddingHorizontal: SPACE["2"],
                paddingVertical: SPACE["1"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor:
                  newEmpAccess() === acc
                    ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                    : themeColor("border-default", tokens().borderDefault),
              }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                {tr(`team.emp.access.${acc}`)}
              </Text>
            </Button>
          ))}
        </View>
        <View style={{ flexDirection: "row", gap: SPACE["2"] }}>
          <Button
            onPress={() => props.onCancel()}
            style={{ paddingHorizontal: SPACE["2.5"], paddingVertical: SPACE["1.5"], borderRadius: RADIUS.lg }}
          >
            <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
              {tr("dialog.cancel")}
            </Text>
          </Button>
          <Button
            testID="team-new-emp-submit"
            onPress={() => void handleCreateEmployee()}
            style={{
              paddingHorizontal: SPACE["3.5"],
              paddingVertical: SPACE["1.5"],
              borderRadius: RADIUS.lg,
              backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
            }}
          >
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
              {tr("team.emp.createSubmit")}
            </Text>
          </Button>
        </View>
      </View>
    </View>
  );
}
