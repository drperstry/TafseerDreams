import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { Avatar, Badge, Button, Card, Empty, Row, Screen, Stars, Txt } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useFeatures } from "@/lib/features";
import { money, timeAgo } from "@/lib/format";
import { serviceKindLabel, t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { space, useTheme } from "@/lib/theme";
import type { Profile, Service } from "@/lib/types";

export default function MofaserProfile() {
  const { id, offer: offerId } = useLocalSearchParams<{ id: string; offer?: string }>();
  const { profile: me } = useAuth();
  const c = useTheme();
  const [p, setP] = useState<Profile | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [offer, setOffer] = useState<any>(null);
  const [following, setFollowing] = useState(false);
  const { features } = useFeatures();

  const load = useCallback(async () => {
    const [prof, svc, rev, fol, off] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", id).single(),
      supabase.from("services").select("*").eq("mofaser_id", id).eq("active", true).order("price_cents"),
      supabase.from("reviews").select("rating, comment, mofaser_reply, created_at").eq("mofaser_id", id).order("created_at", { ascending: false }).limit(20),
      supabase.from("follows").select("mofaser_id").eq("mofaser_id", id).eq("follower_id", me!.id).maybeSingle(),
      offerId
        ? supabase.from("offers").select("*").eq("id", offerId).single()
        : supabase.from("offers").select("*").eq("mofaser_id", id).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    setP(prof.data as Profile);
    setServices((svc.data as Service[]) ?? []);
    setReviews(rev.data ?? []);
    setFollowing(!!fol.data);
    const o = off.data;
    setOffer(o && o.discount_percent && (!o.expires_at || new Date(o.expires_at) > new Date()) ? o : null);
  }, [id, me, offerId]);
  useEffect(() => { load(); }, [load]);
  // One cheap call per visit; SQL dedupes per viewer per day and ignores self-views.
  useEffect(() => { if (me && me.id !== id) supabase.rpc("record_profile_view", { mofaser: id }).then(() => {}); }, [id, me]);

  async function toggleFollow() {
    if (following) await supabase.from("follows").delete().eq("mofaser_id", id).eq("follower_id", me!.id);
    else {
      const { error } = await supabase.from("follows").insert({ mofaser_id: id, follower_id: me!.id });
      if (error) return Alert.alert(t("error"), error.message);
    }
    setFollowing(!following);
    setP((x) => x && { ...x, followers_count: x.followers_count + (following ? -1 : 1) });
  }

  if (!p) return <Screen><Empty /></Screen>;
  const isSelf = me?.id === p.id;
  const visible = services.filter((s) => (s.kind === "voice_call" ? features.voice_calls : features.text_orders) && (!s.is_express || features.express));

  return (
    <Screen onRefresh={load}>
      <Stack.Screen options={{ title: p.display_name }} />
      <View style={{ alignItems: "center", gap: space(2) }}>
        <Avatar uri={p.avatar_url} name={p.display_name} size={96} />
        <Row><Txt size={22} bold>{p.display_name}</Txt>{p.is_verified ? <Txt>✅</Txt> : null}</Row>
        <Stars value={Number(p.rating_avg)} count={p.rating_count} />
        <Row>
          <Badge text={p.is_available ? t("availableNow") : t("unavailable")} tone={p.is_available ? "success" : "muted"} />
          <Txt muted size={13}>{p.followers_count} {t("followers")} · {p.completed_orders} {t("completed")}</Txt>
        </Row>
        {!isSelf && me?.role === "user" && (features.follows || following) ? (
          <Button title={following ? `✓ ${t("following")}` : `+ ${t("follow")}`} variant={following ? "secondary" : "primary"} onPress={toggleFollow} style={{ minWidth: 160 }} />
        ) : null}
      </View>
      {p.bio ? (
        <Card>
          <Txt bold>{t("aboutMofaser")}</Txt>
          <Txt>{p.bio}</Txt>
        </Card>
      ) : null}

      {p.years_experience != null || p.contact_hours ? (
        <Card>
          {p.years_experience != null ? <InfoRow icon="🎓" label={t("yearsExperience")} value={t("yearsCount", { n: p.years_experience })} /> : null}
          {p.contact_hours ? <InfoRow icon="🕰️" label={t("contactHours")} value={p.contact_hours} /> : null}
        </Card>
      ) : null}

      <Txt bold size={18}>{t("achievements")}</Txt>
      <Row style={{ flexWrap: "wrap" }}>
        <Stat icon="🌟" value={p.fulfilled_count} label={t("fulfilledDreams")} />
        <Stat icon="📜" value={p.completed_orders} label={t("interpretations")} />
        <Stat icon="👁️" value={p.profile_views} label={t("profileViews")} />
        <Stat icon="❤️" value={p.followers_count} label={t("favorites")} />
      </Row>

      {offer ? (
        <Card style={{ borderColor: c.accent, borderWidth: 1.5 }}>
          <Txt bold>🎁 {offer.title} — {offer.discount_percent}%</Txt>
          <Txt muted>{offer.body}</Txt>
        </Card>
      ) : null}

      <Txt bold size={18}>{t("services")}</Txt>
      {!features.new_orders ? <Txt muted>{t("newOrdersPaused")}</Txt> : null}
      {visible.length === 0 ? <Empty /> : visible.map((s) => {
        const discounted = offer && (!offer.service_id || offer.service_id === s.id) ? Math.round(s.price_cents * (1 - offer.discount_percent / 100)) : null;
        return (
          <Card key={s.id}>
            <Row style={{ justifyContent: "space-between" }}>
              <Txt bold>{s.title}</Txt>
              {s.is_express ? <Badge text={`⚡ ${t("express")}`} tone="accent" /> : null}
            </Row>
            <Txt muted size={13}>
              {serviceKindLabel(s.kind)} · {t("withinHours", { h: s.sla_hours })}{s.kind === "voice_call" && s.call_minutes ? ` · ${t("minutes", { m: s.call_minutes })}` : ""}
            </Txt>
            {s.description ? <Txt size={14}>{s.description}</Txt> : null}
            <Row style={{ justifyContent: "space-between" }}>
              <Row>
                {discounted != null ? <Txt muted style={{ textDecorationLine: "line-through" }}>{money(s.price_cents)}</Txt> : null}
                <Txt bold size={18}>{s.price_cents === 0 ? t("free") : money(discounted ?? s.price_cents)}</Txt>
              </Row>
              {!isSelf && me?.role === "user" ? (
                <Button title={t("request")} disabled={!p.is_available || !features.new_orders}
                  onPress={() => router.push({ pathname: "/order/new", params: { serviceId: s.id, offerId: discounted != null ? offer.id : "" } })} />
              ) : null}
            </Row>
          </Card>
        );
      })}

      <Txt bold size={18}>{t("reviews")} ({p.rating_count})</Txt>
      {reviews.length === 0 ? <Empty /> : reviews.map((r, i) => (
        <Card key={i}>
          <Row style={{ justifyContent: "space-between" }}><Stars value={r.rating} /><Txt muted size={12}>{timeAgo(r.created_at)}</Txt></Row>
          {r.comment ? <Txt>{r.comment}</Txt> : null}
          {r.mofaser_reply ? <Txt muted size={13}>↩︎ {r.mofaser_reply}</Txt> : null}
        </Card>
      ))}
    </Screen>
  );
}

function InfoRow({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <Row style={{ justifyContent: "space-between" }}>
      <Txt muted>{icon} {label}</Txt>
      <Txt bold style={{ flexShrink: 1 }}>{value}</Txt>
    </Row>
  );
}

function Stat({ icon, value, label }: { icon: string; value: number; label: string }) {
  return (
    <Card style={{ flexBasis: "47%", flexGrow: 1, alignItems: "center", gap: 2 }}>
      <Txt size={20}>{icon}</Txt>
      <Txt bold size={20}>{value}</Txt>
      <Txt muted size={12}>{label}</Txt>
    </Card>
  );
}
