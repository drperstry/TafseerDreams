import { router, Stack } from "expo-router";
import { Seo } from "@/components/Seo";
import { Button, Empty, Screen } from "@/components/ui";
import { t } from "@/lib/i18n";

/** Unknown URL (the web export also serves it as 404.html). */
export default function NotFound() {
  return (
    <Screen>
      <Stack.Screen options={{ title: t("notFoundTitle") }} />
      <Seo title={t("notFoundTitle")} noindex />
      <Empty text={t("notFoundBody")} />
      <Button title={t("home")} onPress={() => router.replace("/")} />
    </Screen>
  );
}
