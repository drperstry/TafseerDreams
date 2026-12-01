import { router } from "expo-router";
import { View } from "react-native";
import { SymbolsList } from "@/components/symbols";
import { Button, Txt } from "@/components/ui";
import { t } from "@/lib/i18n";
import { space } from "@/lib/theme";

/** Admin: manage the dream-symbols dictionary (drafts included). */
export default function AdminSymbols() {
  return (
    <SymbolsList
      admin
      header={
        <View style={{ gap: space(2) }}>
          <Txt muted size={13}>{t("symbolsAdminHint")}</Txt>
          <Button title={t("symbolAdd")} onPress={() => router.push("/admin/symbol")} />
        </View>
      }
    />
  );
}
