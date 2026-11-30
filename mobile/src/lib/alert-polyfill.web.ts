// react-native-web's Alert.alert is a no-op, which would hide every error and
// confirmation on the web build. Map it to the browser's alert/confirm.
import { Alert, type AlertButton } from "react-native";

Alert.alert = (title: string, message?: string, buttons?: AlertButton[]) => {
  const text = [title, message].filter(Boolean).join("\n\n");
  const actions = (buttons ?? []).filter((b) => b.style !== "cancel");
  const cancel = (buttons ?? []).find((b) => b.style === "cancel");
  if (!buttons || buttons.length <= 1) {
    window.alert(text);
    buttons?.[0]?.onPress?.();
    return;
  }
  // Confirm dialog: OK runs the main (last non-cancel) action.
  if (window.confirm(text)) actions[actions.length - 1]?.onPress?.();
  else cancel?.onPress?.();
};
