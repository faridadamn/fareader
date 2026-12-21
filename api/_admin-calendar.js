import { getSql } from "./_admin-data.js";

const channels = new Set(["Threads", "Instagram", "LinkedIn", "FAReader", "Other", "YouTube", "TikTok", "Podcast", "Facebook", "X"]);
const statuses = new Set(["planned", "production", "review", "ready", "published", "cancelled"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });

function text(value, limit, field) {
  if (typeof value !== "string" && value != null) throw fail(`${field} tidak valid.`);
  const clean = (value || "").trim();
  if (clean.length > limit) throw fail(`${field} maksimal ${limit} karakter.`);
  return clean;
}
export function validateDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "2000-01-01" || value > "2099-12-31") throw fail("Tanggal harus valid (2000–2099). ");
  const parsed = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw fail("Tanggal tidak valid.");
  return value;
}
export function monthBounds(month) {
  if (typeof month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw fail("Bulan harus dalam format YYYY-MM.");
  const start = validateDate(`${month}-01`);
  const next = new Date(`${start}T00:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return [start, next.toISOString().slice(0, 10)];
}
export function validatePlan(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw fail("Data rencana tidak valid.");
  const title = text(body.title, 500, "Judul");
  if (!title) throw fail("Judul wajib diisi.");
  const planned_date = validateDate(body.planned_date);
  if (!channels.has(body.channel)) throw fail("Channel tidak valid.");
  if (!statuses.has(body.status)) throw fail("Status tidak valid.");
  const draft_id = body.draft_id || null;
  if (draft_id && (typeof draft_id !== "string" || !uuid.test(draft_id))) throw fail("Draft insight tidak valid.");
  return { title, planned_date, channel: body.channel, status: body.status, draft_id,
    category: text(body.category, 100, "Pilar"), format: text(body.format, 100, "Format"),
    objective: text(body.objective, 300, "Tujuan"), brief: text(body.brief, 8000, "Brief"),
    cta: text(body.cta, 500, "CTA"), assignee: text(body.assignee, 150, "PIC") };
}

export async function loadCalendar(month) {
  const [start, end] = monthBounds(month);
  const sql = getSql();
  const items = await sql`
    SELECT c.*, c.planned_date::text AS planned_date, d.title AS draft_title, d.status AS draft_status
    FROM public.content_calendar c LEFT JOIN public.content_drafts d ON d.id = c.draft_id
    WHERE c.planned_date >= ${start}::date AND c.planned_date < ${end}::date
    ORDER BY c.planned_date, c.created_at, c.id`;
  const [backlog] = await sql`SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'draft')::int AS draft, count(*) FILTER (WHERE status = 'ready')::int AS ready FROM public.content_drafts WHERE status <> 'rejected'`;
  return { items, backlog };
}

export async function findDrafts(query = "") {
  query = text(query, 160, "Pencarian");
  const sql = getSql();
  const pattern = `%${query}%`;
  const items = await sql`SELECT id, title, status, format, created_at FROM public.content_drafts WHERE status <> 'rejected' AND title ILIKE ${pattern} ORDER BY (status = 'ready') DESC, created_at DESC, id LIMIT 40`;
  return { items };
}

export async function savePlan(body, id = null) {
  const p = validatePlan(body);
  if (id !== null && !uuid.test(id)) throw fail("ID rencana tidak valid.");
  if (id !== null && (!Number.isInteger(body.version) || body.version < 1)) throw fail("Versi rencana tidak valid. Muat ulang kalender.");
  const sql = getSql();
  try {
    return await sql.begin(async tx => {
      if (p.draft_id) {
        const [draft] = await tx`SELECT id, status FROM public.content_drafts WHERE id = ${p.draft_id}::uuid`;
        if (!draft || draft.status === "rejected") throw fail("Draft tidak ditemukan atau sudah ditolak.");
      }
      let result;
      if (id === null) {
        [result] = await tx`INSERT INTO public.content_calendar (planned_date, title, channel, category, format, objective, brief, cta, assignee, status, draft_id) VALUES (${p.planned_date}::date, ${p.title}, ${p.channel}, ${p.category}, ${p.format}, ${p.objective}, ${p.brief}, ${p.cta}, ${p.assignee}, ${p.status}, ${p.draft_id}::uuid) RETURNING *, planned_date::text AS planned_date`;
      } else {
        [result] = await tx`UPDATE public.content_calendar SET planned_date = ${p.planned_date}::date, title = ${p.title}, channel = ${p.channel}, category = ${p.category}, format = ${p.format}, objective = ${p.objective}, brief = ${p.brief}, cta = ${p.cta}, assignee = ${p.assignee}, status = ${p.status}, draft_id = ${p.draft_id}::uuid, updated_at = now(), version = version + 1 WHERE id = ${id}::uuid AND version = ${body.version} AND idea_id IS NULL RETURNING *, planned_date::text AS planned_date`;
        if (!result) throw fail("Rencana sudah berubah atau tidak ditemukan. Muat ulang kalender sebelum menyimpan.", 409);
      }
      return result;
    });
  } catch (error) {
    if (error.code === "23503") throw fail("Draft yang dipilih sudah tidak tersedia.", 409);
    throw error;
  }
}

