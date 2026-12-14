import { useRef, useState, type ComponentProps } from "react";
import { Text, TextInput, View } from "react-native";

import { AccountSaveError } from "../api/accountClient";
import { accountStyles } from "./styles";
import { useTheme } from "../settings/ThemeProvider";

type ProfileFieldProps = Pick<
  ComponentProps<typeof TextInput>,
  "autoCapitalize" | "autoComplete" | "autoCorrect" | "keyboardType"
> & {
  label: string;
  initialValue: string;
  onSave: (value: string) => Promise<void>;
  normalize?: (value: string) => string;
  validate?: (value: string) => string | undefined;
  successMessage?: string;
};

export function ProfileField({
  label,
  initialValue,
  onSave,
  normalize = (value) => value.trim(),
  validate,
  successMessage = "Changes saved.",
  ...inputProps
}: ProfileFieldProps) {
  const { theme } = useTheme();
  const [value, setValue] = useState(initialValue);
  const [status, setStatus] = useState<{
    message: string;
    kind: "saving" | "saved" | "error";
  }>();
  const draft = useRef(initialValue);
  const lastSaved = useRef(initialValue);
  const saving = useRef(false);

  async function saveDraft() {
    if (saving.current) return;
    const next = normalize(draft.current);
    if (next === lastSaved.current) {
      if (next !== draft.current) {
        draft.current = next;
        setValue(next);
      }
      return;
    }

    const error = validate?.(next);
    if (error) {
      setStatus({ kind: "error", message: error });
      return;
    }

    saving.current = true;
    setStatus({ kind: "saving", message: "Saving…" });
    try {
      await onSave(next);
      lastSaved.current = next;
      draft.current = next;
      setValue(next);
      setStatus({ kind: "saved", message: successMessage });
    } catch (error) {
      setStatus({
        kind: "error",
        message:
          error instanceof AccountSaveError
            ? error.message
            : "Couldn’t save. Try again.",
      });
    } finally {
      saving.current = false;
    }
  }

  return (
    <View style={accountStyles.inputGroup}>
      <Text style={[accountStyles.label, { color: theme.text }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        editable={status?.kind !== "saving"}
        onBlur={() => void saveDraft()}
        onSubmitEditing={() => void saveDraft()}
        onChangeText={(next) => {
          if (saving.current) return;
          draft.current = next;
          setValue(next);
          setStatus(undefined);
        }}
        placeholderTextColor="#7A7A7A"
        returnKeyType="done"
        submitBehavior="blurAndSubmit"
        style={[
          accountStyles.input,
          { color: theme.text, borderBottomColor: theme.border },
        ]}
        value={value}
        {...inputProps}
      />
      {status ? (
        <Text
          accessibilityLiveRegion="polite"
          accessibilityRole={status.kind === "error" ? "alert" : undefined}
          style={
            status.kind === "error"
              ? [accountStyles.validation, { color: theme.text }]
              : [accountStyles.helper, { color: theme.mutedText }]
          }
        >
          {status.message}
        </Text>
      ) : null}
    </View>
  );
}
