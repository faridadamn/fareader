import {
  handleOptions,
  loadAdminContent,
  loadBooks,
  readJsonBody,
  requestUrl,
  requireAdmin,
  sendError,
  sendJson,
  updateAdminContent,
} from "../../_admin-data.js";
import {
  handleCreate,
  handleGenerate,
  handleModels,
} from "../../_admin-insight.js";
import { studioRequest } from "../../_admin-studio.js";
import { loadCalendar, findDrafts, savePlan } from "../../_admin-calendar.js";
import { loadBookSections } from "../../_admin-ai.js";

export default async function handler(request, response) {
  if (handleOptions(request, response)) return;
  if (!requireAdmin(request, response)) return;
  try {
    const url = requestUrl(request);
    const resource = String(url.searchParams.get("resource") || "books");
    const action = String(url.searchParams.get("action") || "").trim();

    if (resource === "studio") {
      const body = ["POST","PATCH"].includes(request.method) ? await readJsonBody(request) : null;
      return sendJson(request,response,request.method === "POST" ? 201 : 200,await studioRequest(request.method,url.searchParams,body));
    }
    if (resource === "calendar") {
      if (request.method === "GET") {
        const result = action === "drafts"
          ? await findDrafts(url.searchParams.get("q") || "")
          : await loadCalendar(url.searchParams.get("month"));
        return sendJson(request, response, 200, result);
      }
      if (request.method === "POST") return sendJson(request, response, 201, await savePlan(await readJsonBody(request)));
      if (request.method === "PATCH") return sendJson(request, response, 200, await savePlan(await readJsonBody(request), String(url.searchParams.get("id") || "")));
      return sendJson(request, response, 405, { error: "Method not allowed" });
    }

    // ===== resource insights/topics: PATCH (update), POST (create/generate), GET (list/detail)
    if (resource !== "books") {
      const id = String(url.searchParams.get("id") || "");

      // GET ?action=models → daftar model AI (resource=insights)
      if (request.method === "GET" && resource === "insights" && action === "models") {
        return sendJson(request, response, 200, await handleModels());
      }

      // GET ?action=sections&id=<book-slug> → daftar chapter buku buat multi-insight
      if (request.method === "GET" && resource === "insights" && action === "sections") {
        if (!id) return sendJson(request, response, 400, { error: "Parameter id (slug buku) wajib ada." });
        const result = await loadBookSections(id);
        return result ? sendJson(request, response, 200, result) : sendJson(request, response, 404, { error: "Buku tidak ditemukan." });
      }

      // POST resource=insights: action=generate → draft AI; tanpa action → create draft baru
      if (request.method === "POST") {
        if (resource !== "insights") {
          return sendJson(request, response, 405, { error: "Method not allowed" });
        }
        const body = await readJsonBody(request);
        if (action === "generate") {
          return sendJson(request, response, 200, await handleGenerate(body));
        }
        const item = await handleCreate(body);
        return sendJson(request, response, 201, item);
      }

      if (request.method === "PATCH") {
        return sendJson(request, response, 200, await updateAdminContent(resource, id, await readJsonBody(request)));
      }
      if (request.method !== "GET") {
        return sendJson(request, response, 405, { error: "Method not allowed" });
      }
      const result = await loadAdminContent(url, resource);
      return result ? sendJson(request, response, 200, result) : sendJson(request, response, 404, { error: "Konten tidak ditemukan." });
    }

    // ===== resource books
    if (!["GET"].includes(request.method)) {
      return sendJson(request, response, 405, { error: "Method not allowed" });
    }
    return sendJson(request, response, 200, await loadBooks(url));
  } catch (error) {
    return sendError(request, response, error);
  }
}

