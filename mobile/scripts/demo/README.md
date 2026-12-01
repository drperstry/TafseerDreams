# Demo screenshots

Screenshots of every screen of the web build, with Supabase mocked in Playwright
(no backend needed). Three personas (dreamer, interpreter, admin) and a signed-out
visitor; Arabic light, English light, and Arabic dark for the key screens.

- `fixtures.mjs`: the in-memory demo data in Arabic and English, RPC results and personas.
- `mock-supabase.mjs`: a small PostgREST emulator (filters, order, limit/offset,
  single-object responses, counts, writes), RPCs, auth, Edge Function stubs, and a
  silent realtime socket. It also seeds the session and language in `localStorage`.
- `capture-all.mjs`: serves the build, opens each route and saves the screenshots and a manifest.

## Run

```bash
cd mobile
EXPO_PUBLIC_SUPABASE_URL=https://demo.supabase.co EXPO_PUBLIC_SUPABASE_ANON_KEY=demo-anon \
  npx expo export -p web --clear --output-dir /tmp/demo-dist
node scripts/demo/capture-all.mjs --dist /tmp/demo-dist --out /tmp/demo-shots
```

Options: `--sets ar-light,en-light,ar-dark` (default: all three) and `--only <slug>`
(captures only the screens whose slug contains that text).

Output: `<out>/<lang>-<theme>/<NN>-<slug>.jpg` (390×844 at 2×, JPEG quality 82) and
`<out>/manifest.json`, with one entry per shot: `{file, route, persona, title_ar, title_en, description_en, …}`.
The script lists anything suspicious at the end: dialogs, page errors, or text such as `undefined`.

The build must use the URL `https://demo.supabase.co`, because the mock intercepts that
host and the session key (`sb-demo-auth-token`) comes from it. Playwright must be
installed. The script also finds a global install. Put the build output outside the repo.
