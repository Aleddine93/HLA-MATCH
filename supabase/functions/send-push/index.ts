// Football Organisation — sends background push notifications (match reminder + "rate the players").
// Runs every 5 minutes (see supabase_push_cron.sql). Needs 3 secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const TZ = "Europe/Zurich";   // time zone the match time is in (Hochdorf)
const MATCH_MINUTES = 90;     // same as the app
const AVAIL_REMIND_H = 24;    // availability reminder: 24h before kick-off
const RATE_WINDOW_H = 48;     // players can rate for 48h after the final whistle

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
webpush.setVapidDetails(
  Deno.env.get("VAPID_SUBJECT") || "mailto:admin@example.com",
  Deno.env.get("VAPID_PUBLIC_KEY")!,
  Deno.env.get("VAPID_PRIVATE_KEY")!,
);

/* ---------- time helpers (the match time is local time in TZ) ---------- */
function tzOffsetMs(utcMs: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric",
    hour: "numeric", minute: "numeric", second: "numeric",
  }).formatToParts(new Date(utcMs));
  const g = (t: string) => Number(parts.find((x) => x.type === t)!.value);
  return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - Math.floor(utcMs / 1000) * 1000;
}
function zonedMs(dateStr: string, timeStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [H, M] = timeStr.slice(0, 5).split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, H, M);
  let t = guess - tzOffsetMs(guess);
  t = guess - tzOffsetMs(t);
  return t;
}
const ymdInTz = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
function addDays(dateStr: string, n: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
function dayOfWeek(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
/* same rule as the app: a one-off date set by the admin, otherwise the next weekly match */
function nextMatchDate(S: any, now: number): string {
  if (S.match_date && zonedMs(S.match_date, S.match_time) > now) return S.match_date;
  const today = ymdInTz(now);
  let d = addDays(today, (Number(S.match_day) - dayOfWeek(today) + 7) % 7);
  if (zonedMs(d, S.match_time) <= now) d = addDays(d, 7);
  return d;
}

Deno.serve(async (req) => {
  const now = Date.now();
  let body: any = {};
  try { body = await req.json(); } catch (_) { /* no body */ }
  const out: any = { sent: 0, removed: 0, errors: [] as string[] };

  const [setR, subR, plR] = await Promise.all([
    sb.from("settings").select("*").eq("id", 1).maybeSingle(),
    sb.from("push_subscriptions").select("*"),
    sb.from("players").select("id,user_id,name"),
  ]);
  const S = { match_day: 3, match_time: "19:00", match_date: null, ...(setR.data || {}) } as any;
  S.match_time = String(S.match_time).slice(0, 5);
  const subsByUser = new Map<string, any[]>();
  for (const s of subR.data || []) subsByUser.set(s.user_id, [...(subsByUser.get(s.user_id) || []), s]);
  const players: any[] = plR.data || [];

  async function pushTo(userId: string, payload: any): Promise<boolean> {
    let ok = false;
    for (const s of subsByUser.get(userId) || []) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth_key } },
          JSON.stringify(payload), { TTL: 6 * 3600, urgency: "high" },
        );
        ok = true; out.sent++;
      } catch (e: any) {
        if (e?.statusCode === 404 || e?.statusCode === 410) {   // phone unsubscribed → forget it
          await sb.from("push_subscriptions").delete().eq("endpoint", s.endpoint); out.removed++;
        } else out.errors.push(String(e?.statusCode || e?.message || e));
      }
    }
    return ok;
  }

  /* manual test: invoke with {"test":true} to send a test notification to every subscribed device */
  if (body.test) {
    for (const uid of subsByUser.keys()) {
      await pushTo(uid, { title: "🔔 Test Organisation Football", body: "Les notifications en arrière-plan fonctionnent !", tag: "hf-test" });
    }
    return Response.json(out);
  }

  const tasks: { key: string; userId: string; payload: any }[] = [];

  /* 1) availability reminder, 24h before kick-off, to everyone not already marked IN */
  const date = nextMatchDate(S, now);
  const start = zonedMs(date, S.match_time);
  if (start > now && start - now <= AVAIL_REMIND_H * 3600000) {
    const av = await sb.from("availability").select("player_id").eq("match_date", date);
    const isIn = new Set((av.data || []).map((r: any) => r.player_id));
    const hrs = Math.max(1, Math.ceil((start - now) / 3600000));
    for (const p of players) {
      if (!p.user_id || isIn.has(p.id)) continue;
      tasks.push({
        key: `avail:${date}:${p.user_id}`, userId: p.user_id,
        payload: {
          title: `📅 Match dans ${hrs === 1 ? "1 heure" : hrs + " heures"} — jouez-vous ?`,
          body: "Ouvrez Organisation Football pour confirmer ou modifier votre disponibilité.", tag: "avail-" + date,
        },
      });
    }
  }

  /* 2) "Full time!" after the final whistle, to players who played and haven't rated yet */
  const since = addDays(ymdInTz(now), -4);
  const mr = await sb.from("matches").select("id,match_date,teams").gte("match_date", since);
  for (const m of mr.data || []) {
    const end = zonedMs(m.match_date, S.match_time) + MATCH_MINUTES * 60000;
    if (!(now >= end && now < end + RATE_WINDOW_H * 3600000)) continue;
    const ids = new Set<string>([...(m.teams?.a || []), ...(m.teams?.b || [])]);
    const rr = await sb.from("match_ratings").select("voter_id").eq("match_id", m.id);
    const done = new Set((rr.data || []).map((r: any) => r.voter_id));
    for (const p of players) {
      if (!p.user_id || !ids.has(p.id) || done.has(p.id)) continue;
      tasks.push({
        key: `rate:${m.id}:${p.user_id}`, userId: p.user_id,
        payload: { title: "⏱ Fin du match !", body: "Le match est terminé — notez les joueurs de 1 à 10.", tag: "rate-" + m.id },
      });
    }
  }

  /* send each notification only once */
  if (tasks.length) {
    const seen = await sb.from("push_sent").select("key").in("key", tasks.map((t) => t.key));
    const already = new Set((seen.data || []).map((r: any) => r.key));
    const sentKeys: { key: string }[] = [];
    for (const t of tasks) {
      if (already.has(t.key) || !subsByUser.has(t.userId)) continue;
      if (await pushTo(t.userId, t.payload)) sentKeys.push({ key: t.key });
    }
    if (sentKeys.length) await sb.from("push_sent").upsert(sentKeys, { onConflict: "key", ignoreDuplicates: true });
  }
  await sb.from("push_sent").delete().lt("sent_at", new Date(now - 30 * 86400000).toISOString()); // tidy up

  out.nextMatch = date; out.candidates = tasks.length;
  return Response.json(out);
});
