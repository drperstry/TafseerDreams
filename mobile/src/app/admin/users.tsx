import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { Alert } from "react-native";
import { Avatar, Badge, Button, Card, Chip, Input, Row, Screen, Txt } from "@/components/ui";
import { timeAgo } from "@/lib/format";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { PROFILE_COLUMNS, type Profile, type Role } from "@/lib/types";

export default function Users() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Role | "reports">((params.tab as any) ?? "mofaser");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Profile[]>([]);
  const [overrides, setOverrides] = useState<Record<string, number | null>>({});
  const [reports, setReports] = useState<any[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [override, setOverride] = useState("");

  const load = useCallback(async () => {
    if (tab === "reports") {
      const { data } = await supabase.from("reports").select("*, target:profiles!reports_target_user_id_fkey(display_name), messages(body)")
        .eq("resolved", false).order("created_at", { ascending: false });
      setReports(data ?? []);
      return;
    }
    let query = supabase.from("profiles").select(PROFILE_COLUMNS).eq("role", tab).order("created_at", { ascending: false }).limit(100);
    if (q.trim()) query = query.ilike("display_name", `%${q.trim()}%`);
    const { data } = await query;
    const list = (data as unknown as Profile[]) ?? [];
    setRows(list);
    // commission_override is not readable by clients; admins get it through an RPC.
    if (tab === "mofaser" && list.length) {
      const { data: o } = await supabase.rpc("admin_commission_overrides", { ids: list.map((p) => p.id) });
      setOverrides(Object.fromEntries(((o as { id: string; commission_override: number | null }[]) ?? []).map((r) => [r.id, r.commission_override])));
    }
  }, [tab, q]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function setRole(id: string, role: Role) {
    const { error } = await supabase.rpc("set_user_role", { target: id, new_role: role });
    if (error) Alert.alert(t("error"), error.message);
    load();
  }
  async function update(id: string, patch: Partial<Profile> & { commission_override?: number | null }) {
    const { error } = await supabase.from("profiles").update(patch).eq("id", id);
    if (error) Alert.alert(t("error"), error.message);
    load();
  }
  async function contact(id: string) {
    const { data, error } = await supabase.rpc("open_admin_channel", { mofaser: id });
    if (error) return Alert.alert(t("error"), error.message);
    router.push(`/chat/${data}`);
  }
  async function notify(id: string) {
    Alert.prompt?.(t("broadcast"), "", async (msg) => {
      if (!msg) return;
      const { error } = await supabase.rpc("admin_broadcast", { audience: "all", title: t("adminTitle"), body: msg, target: id });
      Alert.alert(error ? t("error") : t("ok"), error?.message);
    });
  }

  return (
    <Screen onRefresh={load}>
      <Row style={{ flexWrap: "wrap" }}>
        <Chip text={t("mofasers")} selected={tab === "mofaser"} onPress={() => setTab("mofaser")} />
        <Chip text={t("users")} selected={tab === "user"} onPress={() => setTab("user")} />
        <Chip text={t("admin")} selected={tab === "admin"} onPress={() => setTab("admin")} />
        <Chip text={t("reports")} selected={tab === "reports"} onPress={() => setTab("reports")} />
      </Row>
      {tab !== "reports" ? <Input placeholder={t("search")} value={q} onChangeText={setQ} onSubmitEditing={load} /> : null}

      {tab === "reports" ? reports.map((r) => (
        <Card key={r.id}>
          <Txt bold>{r.target?.display_name} · {r.reason}</Txt>
          {r.messages?.body ? <Txt muted>“{r.messages.body}”</Txt> : null}
          <Txt muted size={12}>{timeAgo(r.created_at)}</Txt>
          <Row>
            <Button title={t("suspend")} variant="danger" onPress={async () => { await update(r.target_user_id, { is_suspended: true }); await supabase.from("reports").update({ resolved: true }).eq("id", r.id); load(); }} />
            <Button title={t("resolved")} icon="checkmark" variant="secondary" onPress={async () => { await supabase.from("reports").update({ resolved: true }).eq("id", r.id); load(); }} />
          </Row>
        </Card>
      )) : rows.map((p) => (
        <Card key={p.id} onPress={() => { setOpen(open === p.id ? null : p.id); setOverride(overrides[p.id]?.toString() ?? ""); }}>
          <Row gap={3}>
            <Avatar uri={p.avatar_url} name={p.display_name} size={40} />
            <Txt bold style={{ flex: 1 }}>{p.display_name}</Txt>
            {p.is_suspended ? <Badge text={t("suspend")} tone="danger" /> : null}
            {p.role === "mofaser" ? <Badge text={`${Number(p.rating_avg).toFixed(1)} / 5`} tone="accent" /> : null}
          </Row>
          {open === p.id ? (
            <>
              {p.role === "mofaser" ? (
                <Row>
                  <Input placeholder={t("commissionOverride")} value={override} onChangeText={setOverride} keyboardType="decimal-pad" style={{ minWidth: 140 }} />
                  <Button title={t("save")} variant="secondary" onPress={() => update(p.id, { commission_override: override ? parseFloat(override) : null })} />
                </Row>
              ) : null}
              <Row style={{ flexWrap: "wrap" }}>
                {p.role !== "mofaser" ? <Button title={t("makeMofaser")} variant="secondary" onPress={() => setRole(p.id, "mofaser")} /> : null}
                {p.role !== "user" ? <Button title={t("makeUser")} variant="secondary" onPress={() => setRole(p.id, "user")} /> : null}
                {p.role !== "admin" ? <Button title={t("makeAdmin")} variant="secondary" onPress={() => setRole(p.id, "admin")} /> : null}
                <Button title={p.is_suspended ? t("unsuspend") : t("suspend")} variant="danger" onPress={() => update(p.id, { is_suspended: !p.is_suspended })} />
                {p.role === "mofaser" ? <Button title={t("contactAdmin")} icon="chatbubble-ellipses-outline" variant="secondary" onPress={() => contact(p.id)} /> : null}
                <Button title={t("notifications")} icon="notifications-outline" variant="secondary" onPress={() => notify(p.id)} />
              </Row>
            </>
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}
