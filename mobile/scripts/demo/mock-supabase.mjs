// Playwright-side Supabase emulator: a tiny PostgREST over the in-memory fixtures,
// RPC fixtures, auth endpoints and Edge Function stubs. Realtime websockets are
// accepted and left silent. Nothing here touches a real backend.

export const SUPABASE_URL = "https://demo.supabase.co";
export const STORAGE_KEY = "sb-demo-auth-token";

const b64url = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");

/** JWT-shaped (unsigned) token; the mock never verifies it. */
export function fakeJwt(persona) {
  return `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({
    sub: persona.uid, role: "authenticated", aud: "authenticated", email: persona.email, exp: 4102444800, iat: 1700000000,
  })}.demo-signature`;
}

export function demoUser(persona) {
  return {
    id: persona.uid, aud: "authenticated", role: "authenticated", email: persona.email, phone: persona.phone,
    email_confirmed_at: "2026-01-01T00:00:00Z", phone_confirmed_at: "2026-01-01T00:00:00Z",
    app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, identities: [],
    created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z",
  };
}

export function demoSession(persona) {
  return {
    access_token: fakeJwt(persona), refresh_token: "demo-refresh-token", token_type: "bearer",
    expires_in: 3600 * 24 * 365 * 50, expires_at: 4102444800, user: demoUser(persona),
  };
}

// ── PostgREST filter helpers ─────────────────────────────────────────────
const RESERVED = new Set(["select", "order", "limit", "offset", "or", "and", "on_conflict", "columns"]);

function parseList(v) {
  return v.replace(/^\(/, "").replace(/\)$/, "").split(",").map((x) => x.trim().replace(/^"(.*)"$/, "$1"));
}

function cmp(a, b) {
  if (a == null) return -1;
  const na = Number(a), nb = Number(b);
  if (typeof a === "number" || (!Number.isNaN(na) && !Number.isNaN(nb) && String(a).trim() !== "" && !/[-:T]/.test(String(a)))) return na - nb;
  const da = Date.parse(a), db = Date.parse(b);
  if (!Number.isNaN(da) && !Number.isNaN(db)) return da - db;
  return String(a).localeCompare(String(b));
}

function test(row, col, expr) {
  if (!(col in row)) return true; // unknown column: don't filter (fixtures only carry what screens read)
  let neg = false;
  if (expr.startsWith("not.")) { neg = true; expr = expr.slice(4); }
  const dot = expr.indexOf(".");
  const op = expr.slice(0, dot);
  const val = expr.slice(dot + 1);
  const v = row[col];
  let ok;
  switch (op) {
    case "eq": ok = String(v) === val; break;
    case "neq": ok = String(v) !== val; break;
    case "in": ok = parseList(val).includes(String(v)); break;
    case "is": ok = val === "null" ? v == null : String(v) === val; break;
    case "gt": ok = v != null && cmp(v, val) > 0; break;
    case "gte": ok = v != null && cmp(v, val) >= 0; break;
    case "lt": ok = v != null && cmp(v, val) < 0; break;
    case "lte": ok = v != null && cmp(v, val) <= 0; break;
    case "like": case "ilike": {
      const re = new RegExp("^" + val.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/\\\*/g, ".*") + "$", "i");
      ok = re.test(String(v ?? ""));
      break;
    }
    default: ok = true;
  }
  return neg ? !ok : ok;
}

function query(rows, params) {
  let out = rows.slice();
  for (const [k, v] of params) {
    if (RESERVED.has(k) || k.includes(".")) continue; // embedded-resource filters are ignored
    out = out.filter((r) => test(r, k, v));
  }
  const order = params.get("order");
  if (order) {
    const keys = order.split(",").map((s) => { const [col, dir] = s.split("."); return { col, desc: dir === "desc" }; });
    out.sort((a, b) => {
      for (const { col, desc } of keys) {
        const c = cmp(a[col], b[col]);
        if (c) return desc ? -c : c;
      }
      return 0;
    });
  }
  const total = out.length;
  const offset = Number(params.get("offset") ?? 0);
  const limit = params.get("limit") != null ? Number(params.get("limit")) : undefined;
  out = out.slice(offset, limit != null ? offset + limit : undefined);
  return { rows: out, total, offset };
}

/**
 * Install the mock on a page. `fx` = buildFixtures(lang); `persona` = fx.personas[x] or null (signed out).
 * Options: hangFunctions: names of Edge Functions whose requests never answer (call screen stays "connecting").
 */
export async function installMock(page, fx, persona, { hangFunctions = ["calls"], log = false } = {}) {
  const ctx = { uid: persona?.uid ?? null, role: persona?.role ?? null };
  const db = structuredClone(fx.tables);
  let idSeq = 1;

  const cors = (req) => ({
    "access-control-allow-origin": req.headers()["origin"] ?? "*",
    "access-control-allow-credentials": "true",
    "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,HEAD,OPTIONS",
    "access-control-allow-headers": req.headers()["access-control-request-headers"] ?? "*",
    "access-control-expose-headers": "Content-Range, X-Supabase-Api-Version",
  });
  const json = (route, status, body, extra = {}) => route.fulfill({
    status, contentType: "application/json", headers: { ...cors(route.request()), ...extra },
    body: body === undefined ? "" : JSON.stringify(body),
  });

  await page.route(`${SUPABASE_URL}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    const path = url.pathname;
    if (log) console.log("   ·", method, path + url.search);
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers: cors(req) });

    // ── auth ──
    if (path.startsWith("/auth/v1/")) {
      if (path === "/auth/v1/user") return persona ? json(route, 200, demoUser(persona)) : json(route, 401, { message: "no session" });
      if (path === "/auth/v1/token") return persona ? json(route, 200, demoSession(persona)) : json(route, 400, { error: "invalid_grant" });
      if (path === "/auth/v1/logout") return route.fulfill({ status: 204, headers: cors(req) });
      return json(route, 200, {});
    }

    // ── edge functions ──
    if (path.startsWith("/functions/v1/")) {
      const fn = path.split("/")[3];
      if (hangFunctions.includes(fn)) return; // never answered
      if (fn === "push") return json(route, 200, { followers: 1240 });
      return json(route, 200, {});
    }

    // ── RPC ──
    if (path.startsWith("/rest/v1/rpc/")) {
      const name = path.split("/").pop();
      let args = {};
      try { args = req.postDataJSON() ?? {}; } catch {}
      const fnc = fx.rpc[name];
      if (!fnc) return route.fulfill({ status: 204, headers: cors(req) }); // void RPCs (mark_*, review_*, …)
      return json(route, 200, fnc(args, ctx));
    }

    // ── tables ──
    if (path.startsWith("/rest/v1/")) {
      const table = path.split("/")[3];
      const rows = (db[table] ??= []);
      const headers = req.headers();
      const wantsObject = (headers["accept"] ?? "").includes("vnd.pgrst.object");
      const prefer = headers["prefer"] ?? "";
      const params = url.searchParams;

      if (method === "GET" || method === "HEAD") {
        const visible = fx.rls?.[table] ? rows.filter((r) => fx.rls[table](r, ctx)) : rows;
        const { rows: out, total, offset } = query(visible, params);
        const range = { "content-range": `${out.length ? `${offset}-${offset + out.length - 1}` : "*"}/${prefer.includes("count=") ? total : "*"}` };
        if (method === "HEAD") return route.fulfill({ status: 200, headers: { ...cors(req), ...range } });
        if (wantsObject) {
          if (out.length !== 1) {
            return json(route, 406, { code: "PGRST116", details: `The result contains ${out.length} rows`, hint: null, message: "JSON object requested, multiple (or no) rows returned" });
          }
          return json(route, 200, out[0], range);
        }
        return json(route, 200, out, range);
      }

      let body = null;
      try { body = req.postDataJSON(); } catch {}
      const returning = prefer.includes("return=representation");
      if (method === "POST") {
        const list = (Array.isArray(body) ? body : [body]).filter(Boolean).map((r) => ({ id: `new-${idSeq++}`, created_at: new Date().toISOString(), ...r }));
        rows.push(...list);
        if (!returning) return route.fulfill({ status: 201, headers: cors(req) });
        return json(route, 201, wantsObject ? list[0] : list);
      }
      if (method === "PATCH") {
        const { rows: hit } = query(rows, params);
        hit.forEach((r) => Object.assign(r, body ?? {}));
        if (!returning) return route.fulfill({ status: 204, headers: cors(req) });
        return json(route, 200, wantsObject ? (hit[0] ?? { id: "x", ...body }) : hit);
      }
      if (method === "DELETE") {
        const { rows: hit } = query(rows, params);
        db[table] = rows.filter((r) => !hit.includes(r));
        if (!returning) return route.fulfill({ status: 204, headers: cors(req) });
        return json(route, 200, hit);
      }
    }
    return json(route, 404, { message: "not mocked" });
  });

  // Realtime: accept the socket and stay silent (channels simply never join).
  await page.routeWebSocket(/demo\.supabase\.co\/realtime/, () => {});

  // Anything else external (Stripe, fonts CDNs, …): block so pages settle quickly.
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost|demo\.supabase\.co)/, (route) => route.abort());
}

/** Init script: seed the supabase-js session + app preferences before the bundle runs. */
export async function seedStorage(context, { persona, lang }) {
  await context.addInitScript(({ key, session, lang }) => {
    try {
      localStorage.clear();
      if (session) localStorage.setItem(key, JSON.stringify(session));
      localStorage.setItem("tafseer.locale", lang);
      localStorage.setItem("tafseer.fontScale", "normal");
    } catch {}
  }, { key: STORAGE_KEY, session: persona ? demoSession(persona) : null, lang });
}
