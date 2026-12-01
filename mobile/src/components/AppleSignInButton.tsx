import * as AppleAuthentication from "expo-apple-authentication";
import { useColorScheme } from "react-native";
import { t } from "@/lib/i18n";
import { radius } from "@/lib/theme";

/** Apple's official button (Human Interface Guidelines): black in light mode, white in dark mode. iOS only. */
export function AppleSignInButton({ onPress }: { onPress: () => void }) {
  const dark = useColorScheme() === "dark";
  return (
    <AppleAuthentication.AppleAuthenticationButton
      buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
      buttonStyle={dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
      cornerRadius={radius}
      style={{ width: "100%", height: 50 }}
      accessibilityLabel={t("signInApple")}
      onPress={onPress}
    />
  );
}
