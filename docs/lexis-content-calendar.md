# Lexis Content Studio

Admin-only calendar (`/admin/calendar.html`) for editorial planning, production tracking, and assigning existing Insight drafts.

## Setup

1. Apply `database/lexis-content-calendar.sql` to the Lexis database once (migration `lexis_content_calendar`). The Vercel `DATABASE_URL` must point to Lexis, and `ADMIN_PASSWORD` remains the existing admin credential. Do not expose either to client code.
2. Deploy FAReader on Vercel. No new serverless function or environment variable is required; calendar requests are dispatched by the existing authenticated `/api/admin/books` endpoint.
3. Sign into FAReader Admin and open **Content Calendar**. The calendar starts with no invented plans. Create a plan or select an existing Insight from search; attach its ID to the plan, then choose a date and channel.

## Data contract

`content_calendar` holds the planned date (calendar day in Asia/Jakarta), title, platform/channel, editorial category, format, objective, brief, CTA, assignee, workflow status, optional `draft_id`, and audit/version fields. Multiple plans can reference one Insight for distinct channels. `content_drafts` remains the canonical content bank. A calendar status of `published` means the editor has manually marked the channel posting complete; it does not publish the Insight or post to a third party.

| Request | Result |
|---|---|
| GET `?resource=calendar&month=YYYY-MM` | Month plans, linked draft titles/statuses, backlog count |
| GET `?resource=calendar&action=drafts&q=...` | Up to 40 relevant existing non-rejected Insight drafts |
| POST `?resource=calendar` | Create a plan |
| PATCH `?resource=calendar&id=<uuid>` | Update using the current `version` (conflict = 409) |

Use `X-Admin-Password` via the existing authenticated admin session for all calls. RLS is enabled with no client policies; `anon` and `authenticated` grants are revoked. Direct SQL is used only on the server, after admin authorization.

## Scheduler integration (next stage)

The current hourly Insight-production scheduler is deliberately unchanged. Once editorial dates/briefs are approved, agents should prioritize unlinked planned items, atomically claim work, use the editorial brief to generate content, validate and save in `content_drafts`, then link the resulting `draft_id` and advance to review. Calendar and Insight publication states stay separate. No automatic external posting is implemented in V1. Agents must not automatically publish or overwrite existing drafts.

The calendar supports planned, production, review, ready, published, and cancelled states; cancellation preserves the record. The admin UI currently targets the existing Vercel deployment, not the older standalone local admin server.
