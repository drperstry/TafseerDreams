import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { Avatar, Badge, Button, Card, Chip, Input, LoadError, Row, Screen, Txt } from "@/components/ui";
import { dbErrorKey } from "@/lib/db-errors";
import { timeAgo, toLatinDigits } from "@/lib/format";
import { t, type TKey } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { PROFILE_COLUMNS, type Profile, type Role } from "@/lib/types";

export default function Users() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Role | "reports">((params.tab as any) ?? "mofaser");
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [msg, setMsg] = useState("");
  const [sending, setSending] = useState(false);
  // Search as you type (debounced).
  useEffect(() => { const h = setTimeout(() => setTerm(q.trim()), 350); return () => clearTimeout(h); }, [q]);
  const [rows, setRows] = useState<Profile[]>([]);
  const [overrides, setOverrides] = useState<Record<string, number | null>>({});
  const [reports, setReports] = useState<any[]>([]);
  const [closing, setClosing] = useState<string | null>(null); // the report being closed
  const [open, setOpen] = useState<string | null>(null);
  const [override, setOverride] = useState<string | null>(null); // null = not edited
  const [loadError, setLoadError] = useState<TKey | null>(null);
  const reqId = useRef(0);
  const shown = useRef(""); // the tab + search the rows on screen belong to

  const load = useCallback(async () => {
    const id = ++reqId.current;
    const key = `${tab}|${tab === "reports" ? "" : term}`;
    const failed = (message: string) => {
      setLoadError(dbErrorKey(message));
      if (shown.current !== key) { shown.current = key; setRows([]); setReports([]); } // rows of another tab or search
    };
    if (tab === "reports") {
      const { data, error } = await supabase.from("reports").select("*, target:profiles!reports_target_user_id_fkey(display_name), messages(body)")
        .eq("resolved", false).order("created_at", { ascending: false });
      if (id !== reqId.current) return; // another tab was chosen meanwhile
      if (error) return failed(error.message);
      shown.current = key;
      setLoadError(null);
      setReports(data ?? []);
      return;
    }
    let query = supabase.from("profiles").select(PROFILE_COLUMNS).eq("role", tab).order("created_at", { ascending: false }).limit(100);
    if (term) query = query.ilike("display_name", `%${term.replace(/[%_]/g, "")}%`);
    const { data, error } = await query;
    if (id !== reqId.current) return; // a newer tab or search replaced this one
    if (error) return failed(error.message);
    shown.current = key;
    setLoadError(null);
    const list = (data as unknown as Profile[]) ?? [];
    setRows(list);
    // commission_override is not readable by clients; admins get it through an RPC.
    if (tab === "mofaser" && list.length) {
      const { data: o, error: oErr } = await supabase.rpc("admin_commission_overrides", { ids: list.map((p) => p.id) });
      if (id !== reqId.current) return;
      // Without the saved values the commission field stays hidden, so saving cannot erase one.
      if (oErr) { setOverrides({}); return setLoadError(dbErrorKey(oErr.message)); }
      setOverrides(Object.fromEntries(((o as { id: string; commission_override: number | null }[]) ?? []).map((r) => [r.id, r.commission_override])));
    }
  }, [tab, term]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  function confirmThen(title: string, run: () => Promise<void>) {
    Alert.alert(title, t("reqConfirmBody"), [{ text: t("cancel"), style: "cancel" }, { text: t("confirm"), onPress: () => { run(); } }]);
  }
  async function setRole(id: string, role: Role) {
    const { error } = await supabase.rpc("set_user_role", { target: id, new_role: role });
    if (error) Alert.alert(t("error"), t(dbErrorKey(error.message)));
    load();
  }
  function saveOverride(id: string) {
    if (override == null || !(id in overrides)) return; // nothing typed, or the saved value is not loaded
    const raw = toLatinDigits(override).replace(",", ".").trim();
    const value = raw ? parseFloat(raw) : null;
    if (value != null && !(value >= 0 && value <= 100)) return Alert.alert(t("error"), t("commissionRange"));
    update(id, { commission_override: value });
  }
  async function update(id: string, patch: Partial<Profile> & { commission_override?: number | null }) {
    await save("profiles", id, patch);
    load();
  }
  /** Saves one row; shows why and returns false when nothing was changed (RLS skips a row without an error). */
  async function save(table: "profiles" | "reports", id: string, patch: Record<string, unknown>): Promise<boolean> {
    const { data, error } = await supabase.from(table).update(patch).eq("id", id).select("id");
    if (!error && data.length) return true;
    Alert.alert(t("error"), t(error ? dbErrorKey(error.message) : "errNotAllowed"));
    return false;
  }
  /** Closes a report; with `suspend` only after the suspension worked, so a refused one stays in the list. */
  async function closeReport(r: { id: string; target_user_id: string | null }, suspend: boolean) {
    if (closing) return;
    setClosing(r.id);
    try {
      if (suspend && !(r.target_user_id && await save("profiles", r.target_user_id, { is_suspended: true }))) return;
      await save("reports", r.id, { resolved: true });
      await load();
    } finally { setClosing(null); }
  }
  async function contact(id: string) {
    const { data, error } = await supabase.rpc("open_admin_channel", { mofaser: id });
    if (error) return Alert.alert(t("error"), t(dbErrorKey(error.message)));
    router.push(`/chat/${data}`);
  }
  // Works on every platform (Alert.prompt is iOS-only).
  async function notify(id: string) {
    const body = msg.trim();
    if (!body || sending) return;
    setSending(true);
    const { error } = await supabase.rpc("admin_broadcast", { audience: "all", title: t("adminTitle"), body: body.slice(0, 500), target: id });
    setSending(false);
    if (!error) setMsg("");
    Alert.alert(error ? t("error") : t("ok"), error ? t(dbErrorKey(error.message)) : undefined);
  }

  return (
    <Screen onRefresh={load}>
      <Row style={{ flexWrap: "wrap" }}>
        <Chip text={t("mofasers")} selected={tab === "mofaser"} onPress={() => setTab("mofaser")} />
        <Chip text={t("users")} selected={tab === "user"} onPress={() => setTab("user")} />
        <Chip text={t("admin")} selected={tab === "admin"} onPress={() => setTab("admin")} />
        <Chip text={t("reports")} selected={tab === "reports"} onPress={() => setTab("reports")} />
      </Row>
      {tab !== "reports" ? <Input placeholder={t("search")} value={q} onChangeText={setQ} accessibilityLabel={t("search")} /> : null}

      <LoadError error={loadError} onRetry={load} />
      {tab === "reports" ? reports.map((r) => (
        <Card key={r.id}>
          <Txt bold>{r.target?.display_name} · {r.reason}</Txt>
          {r.messages?.body ? <Txt muted>“{r.messages.body}”</Txt> : null}
          <Txt muted size={12}>{timeAgo(r.created_at)}</Txt>
          <Row>
            {r.target_user_id ? <Button title={t("suspend")} variant="danger" disabled={!!closing} onPress={() => closeReport(r, true)} /> : null}
            <Button title={t("resolved")} icon="checkmark" variant="secondary" disabled={!!closing} onPress={() => closeReport(r, false)} />
          </Row>
        </Card>
      )) : rows.map((p) => (
        <Card key={p.id} onPress={() => { setOpen(open === p.id ? null : p.id); setOverride(null); setMsg(""); }}>
          <Row gap={3}>
            <Avatar uri={p.avatar_url} name={p.display_name} size={40} />
            <Txt bold style={{ flex: 1 }}>{p.display_name}</Txt>
            {p.is_verified ? <Badge text={t("verifiedBadge")} tone="success" /> : null}
            {p.is_suspended ? <Badge text={t("suspend")} tone="danger" /> : null}
            {p.role === "mofaser" ? <Badge text={`${Number(p.rating_avg).toFixed(1)} / 5`} tone="accent" /> : null}
          </Row>
          {open === p.id ? (
            <>
              {p.role === "mofaser" && p.id in overrides ? (
                <Row>
                  <Input placeholder={t("commissionOverride")} value={override ?? overrides[p.id]?.toString() ?? ""} onChangeText={setOverride} keyboardType="decimal-pad" style={{ minWidth: 140 }} />
                  <Button title={t("save")} variant="secondary" onPress={() => saveOverride(p.id)} />
                </Row>
              ) : null}
              <Row style={{ flexWrap: "wrap" }}>
                {p.role === "mofaser" ? <Button title={p.is_verified ? t("unmarkVerified") : t("markVerified")} icon="checkmark-circle-outline" variant="secondary"
                  onPress={() => update(p.id, { is_verified: !p.is_verified })} /> : null}
                {p.role !== "mofaser" ? <Button title={t("makeMofaser")} variant="secondary" onPress={() => confirmThen(t("makeMofaser"), () => setRole(p.id, "mofaser"))} /> : null}
                {p.role !== "user" ? <Button title={t("makeUser")} variant="secondary" onPress={() => confirmThen(t("makeUser"), () => setRole(p.id, "user"))} /> : null}
                {p.role !== "admin" ? <Button title={t("makeAdmin")} variant="secondary" onPress={() => confirmThen(t("makeAdmin"), () => setRole(p.id, "admin"))} /> : null}
                <Button title={p.is_suspended ? t("unsuspend") : t("suspend")} variant="danger"
                  onPress={() => confirmThen(p.is_suspended ? t("unsuspend") : t("suspend"), () => update(p.id, { is_suspended: !p.is_suspended }))} />
                {p.role === "mofaser" ? <Button title={t("contactAdmin")} icon="chatbubble-ellipses-outline" variant="secondary" onPress={() => contact(p.id)} /> : null}
              </Row>
              <Row>
                <Input placeholder={t("notifyUserPlaceholder")} value={msg} onChangeText={setMsg} maxLength={500} style={{ minWidth: 180 }} />
                <Button title={t("send")} icon="notifications-outline" variant="secondary" loading={sending} disabled={!msg.trim()} onPress={() => notify(p.id)} />
              </Row>
            </>
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}
