import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { Seo } from "@/components/Seo";
import { Avatar, Badge, Button, Card, Empty, LoadError, Row, Screen, Stars, Txt, Verified, IconText } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { dbErrorKey } from "@/lib/db-errors";
import { useFeatures } from "@/lib/features";
import { money, responseLabel, timeAgo } from "@/lib/format";
import { serviceKindLabel, t, type TKey } from "@/lib/i18n";
import { absUrl, breadcrumbLd, clip, SITE_NAME } from "@/lib/seo";
import { supabase } from "@/lib/supabase";
import { space, useTheme } from "@/lib/theme";
import { LinearGradient } from "expo-linear-gradient";
import { StoryCard } from "@/components/stories";
import { STORY_COLS, type Story } from "@/lib/stories";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { Profile, Service } from "@/lib/types";

export default function MofaserProfile() {
  const { id, offer: offerId } = useLocalSearchParams<{ id: string; offer?: string }>();
  const { profile: me } = useAuth();
  const c = useTheme();
  const [p, setP] = useState<Profile | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [offer, setOffer] = useState<any>(null);
  const [following, setFollowing] = useState(false);
  const [stories, setStories] = useState<Story[]>([]);
  const [freeLeft, setFreeLeft] = useState<number | null>(null);
  const { features } = useFeatures();

  const load = useCallback(async () => {
    const [prof, svc, rev, fol, off, sto] = await Promise.all([
      supabase.from("profiles").select("id, display_name, avatar_url, bio, role, is_available, is_verified, rating_avg, rating_count, followers_count, completed_orders, fulfilled_count, profile_views, years_experience, contact_hours, avg_response_minutes, daily_free_quota").eq("id", id).maybeSingle(),
      supabase.from("services").select("*").eq("mofaser_id", id).eq("active", true).order("price_cents"),
      supabase.from("reviews").select("rating, comment, mofaser_reply, created_at").eq("mofaser_id", id).order("created_at", { ascending: false }).limit(20),
      // Signed out (public web page): no follow state.
      me ? supabase.from("follows").select("mofaser_id").eq("mofaser_id", id).eq("follower_id", me.id).maybeSingle() : Promise.resolve({ data: null, error: null }),
      offerId
        ? supabase.from("offers").select("*").eq("id", offerId).maybeSingle()
        : supabase.from("offers").select("*").eq("mofaser_id", id).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("fulfilled_stories").select(STORY_COLS).eq("mofaser_id", id).eq("status", "approved").order("published_at", { ascending: false }).limit(3),
    ]);
    // Show every part that loaded; a part that failed keeps what is on screen. Stories are shown to signed-in readers only.
    const error = prof.error ?? svc.error ?? rev.error ?? fol.error ?? off.error ?? (me ? sto.error : null);
    setLoadError(error ? dbErrorKey(error.message) : null);
    setLoaded(true);
    if (!sto.error) setStories((sto.data as unknown as Story[]) ?? []);
    if (!prof.error) setP(prof.data as Profile | null);
    if (!svc.error) setServices((svc.data as Service[]) ?? []);
    if (!rev.error) setReviews(rev.data ?? []);
    if (!fol.error) setFollowing(!!fol.data);
    const o = off.data;
    if (!off.error) setOffer(o && o.discount_percent && (!o.expires_at || new Date(o.expires_at) > new Date()) ? o : null);
  }, [id, me, offerId]);
  useEffect(() => { load(); }, [load]);
  // Only when the interpreter caps free requests and offers a free service: one RPC per visit.
  const hasFree = p?.daily_free_quota != null && services.some((s) => s.price_cents === 0);
  useEffect(() => {
    if (!hasFree || !me) return setFreeLeft(null);
    supabase.rpc("free_quota_left", { mofaser: id }).then(({ data }) => setFreeLeft(typeof data === "number" ? data : null));
  }, [hasFree, id, me]);
  // One cheap call per visit; SQL dedupes per viewer per day and ignores self-views.
  useEffect(() => { if (me && me.id !== id) supabase.rpc("record_profile_view", { mofaser: id }).then(() => {}); }, [id, me]);

  async function toggleFollow() {
    if (!me) return;
    const { error } = following
      ? await supabase.from("follows").delete().eq("mofaser_id", id).eq("follower_id", me.id)
      : await supabase.from("follows").insert({ mofaser_id: id, follower_id: me.id });
    if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
    setFollowing(!following);
    setP((x) => x && { ...x, followers_count: x.followers_count + (following ? -1 : 1) });
  }

  if (!p) return <Screen><Seo title={t("topMofasers")} noindex />{loadError ? <LoadError error={loadError} onRetry={load} /> : loaded ? <Empty /> : <Txt muted>…</Txt>}</Screen>;
  const isSelf = me?.id === p.id;
  const visible = services.filter((s) => (s.kind === "voice_call" ? features.voice_calls : features.text_orders) && (!s.is_express || features.express) && (s.bundle_size <= 1 || features.bundles));

  return (
    <Screen onRefresh={load}>
      <Stack.Screen options={{ title: p.display_name }} />
      <Seo
        title={t("seoMofaserTitle", { name: p.display_name })}
        description={clip(p.bio || t("seoMofaserDesc", { name: p.display_name }))}
        path={`/mofaser/${p.id}`}
        type="article"
        noindex={p.role !== "mofaser"}
        jsonLd={[
          {
            "@context": "https://schema.org",
            "@type": "ProfilePage",
            url: absUrl(`/mofaser/${p.id}`),
            mainEntity: { "@type": "Person", name: p.display_name, ...(p.bio ? { description: clip(p.bio, 300) } : {}), jobTitle: t("seoMofaserJob") },
          },
          breadcrumbLd([{ name: SITE_NAME, path: "/" }, { name: p.display_name, path: `/mofaser/${p.id}` }]),
        ]}
      />
      <LoadError error={loadError} onRetry={load} />
      <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={{ alignItems: "center", gap: space(2), borderRadius: 28, padding: space(5) }}>
        <View style={{ padding: 4, borderRadius: 56, backgroundColor: c.card }}>
          <Avatar uri={p.avatar_url} name={p.display_name} size={96} />
        </View>
        <Row><Txt size={22} bold>{p.display_name}</Txt>{p.is_verified ? <Verified size={22} /> : null}</Row>
        <Stars value={Number(p.rating_avg)} count={p.rating_count} />
        <Row>
          <Badge text={p.is_available ? t("availableNow") : t("unavailable")} tone={p.is_available ? "success" : "muted"} />
          {p.avg_response_minutes != null ? <Badge text={t("repliesWithin", { t: responseLabel(p.avg_response_minutes) })} tone="accent" /> : null}
          <Txt muted size={13}>{p.followers_count} {t("followers")} · {p.completed_orders} {t("completed")}</Txt>
        </Row>
        {!isSelf && me?.role === "user" && (features.follows || following) ? (
          <Button title={following ? t("following") : t("follow")} icon={following ? "checkmark" : "add"} variant={following ? "secondary" : "primary"} onPress={toggleFollow} style={{ minWidth: 160 }} />
        ) : null}
      </LinearGradient>
      {p.bio ? (
        <Card>
          <Txt bold>{t("aboutMofaser")}</Txt>
          <Txt>{p.bio}</Txt>
        </Card>
      ) : null}

      {p.years_experience != null || p.contact_hours ? (
        <Card>
          {p.years_experience != null ? <InfoRow icon="school-outline" label={t("yearsExperience")} value={t("yearsCount", { n: p.years_experience })} /> : null}
          {p.contact_hours ? <InfoRow icon="time-outline" label={t("contactHours")} value={p.contact_hours} /> : null}
        </Card>
      ) : null}

      <Txt bold size={18}>{t("achievements")}</Txt>
      <Row style={{ flexWrap: "wrap" }}>
        <Stat icon="ribbon" tint="accent" value={p.fulfilled_count} label={t("fulfilledDreams")} />
        <Stat icon="document-text" tint="primary" value={p.completed_orders} label={t("interpretations")} />
        <Stat icon="eye" tint="primary" value={p.profile_views} label={t("profileViews")} />
        <Stat icon="heart" tint="accent" value={p.followers_count} label={t("favorites")} />
      </Row>

      {me && features.fulfilled_stories && stories.length ? (
        <>
          <Row style={{ justifyContent: "space-between" }}>
            <IconText icon="ribbon-outline" bold size={18}>{t("storiesTitle")}</IconText>
            <Button title={t("seeAll")} variant="ghost" onPress={() => router.push(`/stories/mofaser/${p.id}`)} style={{ paddingVertical: 6 }} />
          </Row>
          {stories.map((s) => <StoryCard key={s.id} s={s} compact />)}
        </>
      ) : null}

      {offer ? (
        <Card style={{ backgroundColor: c.accentSoft }}>
          <IconText icon="gift-outline" bold>{`${offer.title} — ${offer.discount_percent}%`}</IconText>
          <Txt muted>{offer.body}</Txt>
        </Card>
      ) : null}

      <Txt bold size={18}>{t("services")}</Txt>
      {!features.new_orders ? <Txt muted>{t("newOrdersPaused")}</Txt> : null}
      {visible.length === 0 ? (loadError ? null : <Empty />) : visible.map((s) => {
        const discounted = offer && (!offer.service_id || offer.service_id === s.id) ? Math.round(s.price_cents * (1 - offer.discount_percent / 100)) : null;
        return (
          <Card key={s.id}>
            <Row style={{ justifyContent: "space-between" }}>
              <Txt bold>{s.title}</Txt>
              {s.is_express ? <Badge text={t("express")} tone="accent" /> : null}
            </Row>
            {s.bundle_size > 1 ? <Badge text={t("bundleOf", { n: s.bundle_size })} tone="accent" /> : null}
            <Txt muted size={13}>
              {serviceKindLabel(s.kind)} · {t("withinHours", { h: s.sla_hours })}{s.kind === "voice_call" && s.call_minutes ? ` · ${t("minutes", { m: s.call_minutes })}` : ""}
            </Txt>
            {s.description ? <Txt size={14}>{s.description}</Txt> : null}
            {s.price_cents === 0 && freeLeft != null ? (
              <Badge text={freeLeft > 0 ? t("freeLeftToday", { n: freeLeft }) : t("freeQuotaFull")} tone={freeLeft > 0 ? "accent" : "muted"} />
            ) : null}
            <Row style={{ justifyContent: "space-between" }}>
              <Row>
                {discounted != null ? <Txt muted style={{ textDecorationLine: "line-through" }}>{money(s.price_cents)}</Txt> : null}
                <Txt bold size={18}>{s.price_cents === 0 ? t("free") : money(discounted ?? s.price_cents)}</Txt>
              </Row>
              {!me ? (
                <Button title={t("request")} disabled={!p.is_available || !features.new_orders} onPress={() => router.navigate("/sign-in")}
                  accessibilityLabel={t("signInToAsk")} />
              ) : !isSelf && me.role === "user" ? (
                <Button title={t("request")} disabled={!p.is_available || !features.new_orders || (s.price_cents === 0 && freeLeft === 0)}
                  onPress={() => router.push({ pathname: "/order/new", params: { serviceId: s.id, offerId: discounted != null ? offer.id : "" } })} />
              ) : null}
            </Row>
          </Card>
        );
      })}

      <Txt bold size={18}>{t("reviews")} ({p.rating_count})</Txt>
      {reviews.length === 0 ? (loadError ? null : <Empty />) : reviews.map((r, i) => (
        <Card key={i}>
          <Row style={{ justifyContent: "space-between" }}><Stars value={r.rating} /><Txt muted size={12}>{timeAgo(r.created_at)}</Txt></Row>
          {r.comment ? <Txt>{r.comment}</Txt> : null}
          {r.mofaser_reply ? <Txt muted size={13}>↩︎ {r.mofaser_reply}</Txt> : null}
        </Card>
      ))}
    </Screen>
  );
}

function InfoRow({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  const c = useTheme();
  return (
    <Row gap={3}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.primarySoft, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={icon} size={20} color={c.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Txt muted size={12}>{label}</Txt>
        <Txt bold>{value}</Txt>
      </View>
    </Row>
  );
}

type IconName = keyof typeof Ionicons.glyphMap;

function Stat({ icon, tint, value, label }: { icon: IconName; tint: "primary" | "accent"; value: number; label: string }) {
  const c = useTheme();
  return (
    <Card style={{ flexBasis: "47%", flexGrow: 1, alignItems: "center", gap: 2 }}>
      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: tint === "primary" ? c.primarySoft : c.accentSoft, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={icon} size={22} color={tint === "primary" ? c.primary : c.accent} />
      </View>
      <Txt bold size={20}>{value}</Txt>
      <Txt muted size={12}>{label}</Txt>
    </Card>
  );
}
