import { router } from "expo-router";
import { LegalDoc, SupportContacts } from "@/components/LegalDoc";
import { Button, Card, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";

// Public route (/delete-account): account deletion explained outside the app
// (App Store 5.1.1(v), Google Play account deletion policy). Content: lib/legal.ts.
export default function DeleteAccountInfo() {
  const { session } = useAuth();
  return (
    <LegalDoc kind="deleteAccount">
      <Card>
        <Txt>{session ? t("deleteAccountSignedIn") : t("deleteAccountSignInFirst")}</Txt>
        <Button title={session ? t("deleteAccountOpenProfile") : t("deleteAccountSignIn")}
          onPress={() => (session ? router.push("/profile") : router.replace("/"))} />
        <SupportContacts />
      </Card>
    </LegalDoc>
  );
}
