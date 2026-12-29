import { useCallback, useEffect, useState } from "react";
import { Alert } from "react-native";
import { Badge, Card, LoadError, Row, Screen, Toggle, Txt } from "@/components/ui";
import { CRITICAL_FEATURES, FEATURE_GROUPS } from "@/lib/admin";
import { dbErrorKey } from "@/lib/db-errors";
import { useFeatures, type FeatureKey, type Features } from "@/lib/features";
import { t, type TKey } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/lib/theme";

// Admin › Features: each switch applies at once (public.admin_set_feature, audited) and is
// enforced on the server; the app hides switched-off features for everyone.
export default function AdminFeatures() {
  const c = useTheme();
  const { features, loaded, refresh } = useFeatures();
  const [local, setLocal] = useState<Features>(features);
  const [saving, setSaving] = useState<FeatureKey | null>(null);
  const [savedKey, setSavedKey] = useState<FeatureKey | null>(null);

  const [loadError, setLoadError] = useState<TKey | null>(null);

  const load = useCallback(async () => { setLoadError(await refresh()); }, [refresh]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (!saving) setLocal(features); }, [features, saving]);

  async function apply(key: FeatureKey, on: boolean) {
    setSaving(key);
    setLocal((f) => ({ ...f, [key]: on })); // optimistic
    const { error } = await supabase.rpc("admin_set_feature", { flag: key, enabled: on });
    if (error) {
      setLocal((f) => ({ ...f, [key]: !on }));
      Alert.alert(t("error"), t(dbErrorKey(error.message)));
    } else {
      setSavedKey(key);
      setTimeout(() => setSavedKey((k) => (k === key ? null : k)), 1500);
    }
    await load();
    setSaving(null);
  }

  function toggle(key: FeatureKey, on: boolean) {
    if (saving) return;
    if (!on && CRITICAL_FEATURES.includes(key)) {
      Alert.alert(t(`feat_${key}` as any), t("featCriticalOff"), [
        { text: t("cancel"), style: "cancel" },
        { text: t("featTurnOff"), style: "destructive", onPress: () => apply(key, false) },
      ]);
      return;
    }
    apply(key, on);
  }

  const total = FEATURE_GROUPS.reduce((n, g) => n + g.keys.length, 0);
  const enabled = FEATURE_GROUPS.reduce((n, g) => n + g.keys.filter((k) => local[k]).length, 0);

  return (
    <Screen onRefresh={load}>
      <Txt muted>{t("featuresHint")}</Txt>
      <LoadError error={loadError} onRetry={load} />
      {/* The switches show only once their real state is known, not the defaults. */}
      {loaded ? <Badge text={t("featEnabledCount", { n: enabled, total })} tone="accent" /> : loadError ? null : <Txt muted>…</Txt>}
      {loaded && FEATURE_GROUPS.map((g) => (
        <Card key={g.title}>
          <Txt bold size={17} accessibilityRole="header">{t(g.title)}</Txt>
          <Txt muted size={13}>{t(g.hint)}</Txt>
          {g.keys.map((k) => (
            <Row key={k} style={{ justifyContent: "space-between", paddingVertical: 4 }}>
              <Txt style={{ flex: 1 }}>{t(`feat_${k}` as any)}</Txt>
              {savedKey === k ? <Txt size={12} style={{ color: c.success }}>{t("saved")}</Txt> : null}
              <Toggle value={local[k]} onValueChange={(v) => toggle(k, v)} disabled={saving === k}
                accessibilityLabel={t(`feat_${k}` as any)} />
            </Row>
          ))}
        </Card>
      ))}
    </Screen>
  );
}
