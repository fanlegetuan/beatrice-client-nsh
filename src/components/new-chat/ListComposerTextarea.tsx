/**
 * ListComposerTextarea — drop-in multiline `<Input>` wrapper that adds composer
 * list continuation (`Shift+Enter` / `Alt+Enter`), empty-item single-Backspace exit,
 * and `tabular-nums` alignment for numbered lists.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/new-chat/ListComposerTextarea.tsx`
 *   - `client/apps/desktop/src/renderer/lib/composerListTextarea.ts`
 *
 * NSH integration notes:
 *   - Focused native `<Input>` keeps hardware editing keys natively; we bind
 *     `keymap.bind(..., { when: "always", overFocused: true })` ONLY while focused,
 *     not composing IME, not readonly, and ONLY when the specific list condition
 *     matches (`shift+enter` on list lines, `backspace` at end of empty list prefix,
 *     `alt+enter` always inserts newline / list continuation without submitting).
 */
import { cleanup, effect, keymap, signal, type InputRef } from "nsh";
import { Input, type InputProps } from "nsh/base";
import {
  computeTextareaBackspace,
  computeTextareaContinuation,
  plainNewlineEdit,
  withinMaxLength,
  type TextareaListEdit,
} from "./composerEditorNodesModel";

export interface ListComposerTextareaProps extends Omit<InputProps, "multiline"> {
  /** Optional controlled value getter or string (matches `<Input value={...} />`). */
  value?: string;
}

export function ListComposerTextarea(props: ListComposerTextareaProps) {
  const focused = signal(false);
  const composing = signal(false);
  const currentValue = signal(props.value ?? props.defaultValue ?? "");
  const selection = signal<{ start: number; end: number }>({
    start: (props.value ?? props.defaultValue ?? "").length,
    end: (props.value ?? props.defaultValue ?? "").length,
  });
  let inputRef: InputRef | null = null;

  // Keep internal value mirror synchronized with controlled prop updates.
  effect(() => {
    const nextVal = props.value;
    if (typeof nextVal === "string" && nextVal !== currentValue()) {
      const prevLen = currentValue().length;
      const sel = selection();
      currentValue.set(nextVal);
      if (sel.start === prevLen && sel.end === prevLen) {
        selection.set({ start: nextVal.length, end: nextVal.length });
      } else {
        selection.set({
          start: Math.min(sel.start, nextVal.length),
          end: Math.min(sel.end, nextVal.length),
        });
      }
    }
  });

  function applyEdit(edit: TextareaListEdit): void {
    const prevValue = currentValue();
    currentValue.set(edit.value);
    selection.set({ start: edit.caret, end: edit.caret });
    if (props.value === undefined) {
      // Uncontrolled `<Input>`: push the rewritten buffer directly into the native control
      // before notifying `onChange`, then place the caret at `edit.caret`.
      inputRef?.setSelection(0, prevValue.length);
      inputRef?.insertText(edit.value);
      inputRef?.setSelection(edit.caret, edit.caret);
      props.onChange?.({ value: edit.value });
      return;
    }
    // Controlled `<Input>`: notify parent first and defer `setSelection` past the reactive
    // `value` prop commit so the native cursor is not reset to the end of the text.
    props.onChange?.({ value: edit.value });
    setTimeout(() => {
      inputRef?.setSelection(edit.caret, edit.caret);
    }, 0);
  }

  let unbindShiftEnter: (() => void) | null = null;
  let unbindAltEnter: (() => void) | null = null;
  let unbindBackspace: (() => void) | null = null;

  function clearBindings(): void {
    unbindShiftEnter?.();
    unbindShiftEnter = null;
    unbindAltEnter?.();
    unbindAltEnter = null;
    unbindBackspace?.();
    unbindBackspace = null;
  }

  effect(() => {
    clearBindings();
    if (!focused() || composing() || props.readonly || props.disabled) return;

    const val = currentValue();
    const sel = selection();
    const maxLen = props.maxLength;

    // Alt+Enter ALWAYS inserts a newline or list continuation — never falls through to submit
    // (upstream ListComposerTextarea.tsx:77-84).
    unbindAltEnter = keymap.bind(
      "alt+enter",
      () => {
        const latestVal = currentValue();
        const latestSel = selection();
        const edit = computeTextareaContinuation(latestVal, latestSel.start, latestSel.end);
        if (edit && withinMaxLength(maxLen, edit.value)) {
          applyEdit(edit);
          return;
        }
        const nl = plainNewlineEdit(latestVal, latestSel.start, latestSel.end);
        if (withinMaxLength(maxLen, nl.value)) {
          applyEdit(nl);
        }
      },
      { when: "always", overFocused: true },
    );

    // Shift+Enter: only intercept when current line is a list item and within maxLength;
    // otherwise native multiline Input Shift+Enter inserts a normal newline with zero overhead.
    const shiftEdit = computeTextareaContinuation(val, sel.start, sel.end);
    if (shiftEdit && withinMaxLength(maxLen, shiftEdit.value)) {
      unbindShiftEnter = keymap.bind(
        "shift+enter",
        () => {
          const latestVal = currentValue();
          const latestSel = selection();
          const edit = computeTextareaContinuation(latestVal, latestSel.start, latestSel.end);
          if (edit && withinMaxLength(maxLen, edit.value)) {
            applyEdit(edit);
          }
        },
        { when: "always", overFocused: true },
      );
    }

    // Backspace: only intercept at end of an empty list prefix to remove the prefix in one press
    // while keeping the newline (upstream ListComposerTextarea.tsx:86-94).
    const bsEdit = computeTextareaBackspace(val, sel.start, sel.end);
    if (bsEdit) {
      unbindBackspace = keymap.bind(
        "backspace",
        () => {
          const latestVal = currentValue();
          const latestSel = selection();
          const edit = computeTextareaBackspace(latestVal, latestSel.start, latestSel.end);
          if (edit) {
            applyEdit(edit);
          }
        },
        { when: "always", overFocused: true },
      );
    }
  });

  cleanup(() => {
    clearBindings();
  });

  return (
    <Input
      {...props}
      multiline
      ref={(r) => {
        inputRef = r;
        if (typeof props.ref === "function") {
          props.ref(r);
        }
      }}
      style={[{ fontVariant: "tabular-nums" }, props.style]}
      onFocus={() => {
        focused.set(true);
        props.onFocus?.();
      }}
      onBlur={() => {
        focused.set(false);
        clearBindings();
        props.onBlur?.();
      }}
      onCompositionChange={(e) => {
        composing.set(e.composing);
        props.onCompositionChange?.(e);
      }}
      onSelectionChange={(e) => {
        selection.set({ start: e.start, end: e.end });
        props.onSelectionChange?.(e);
      }}
      onChange={(e) => {
        const prevLen = currentValue().length;
        const sel = selection();
        currentValue.set(e.value);
        if (sel.start === prevLen && sel.end === prevLen) {
          selection.set({ start: e.value.length, end: e.value.length });
        } else {
          selection.set({
            start: Math.min(sel.start, e.value.length),
            end: Math.min(sel.end, e.value.length),
          });
        }
        props.onChange?.(e);
      }}
    />
  );
}
