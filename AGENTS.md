<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Showing payment IDs

Render on-screen `@username` with `<Handle name={...} />` from `components/AdminBadge.tsx` (puts a 👑 crown after @KingDavid, no "Admin" label). Plain-text strings shown to users (notices, alerts, tooltips) use `atName(...)`. Keep data that is stored or exported (transaction titles, reports, CSV) as plain `@username`.

## Search rule (all searches, including new ones)

Searches match from the first character in typed order, case-insensitive: "dav" finds David, "v" and "davd" do not. Never use contains/`%term%` matching. All helpers live in `lib/search.ts`:
- Pay Someone matches payment IDs only (`paymentIdPrefix`/`paymentIdPattern`); input allows letters and numbers only. Empty result: `PAYMENT_ID_MISSING`.
- User searches (members, friends, messages, live streams lobby) use `cleanUserSearchInput` (letters, numbers, spaces, leading @) and `userSearchFilter`/`userSearchMatches`: "@id" matches payment IDs only, plain text matches payment ID or first/last/full name. The admin (KingDavid) is only ever matched by payment ID, never by real name. Empty result: `userSearchMissingText` (Payment ID message for @, otherwise `USER_MISSING`). Loading: `SEARCHING_TEXT`.
- Client-side text filters use `cleanTextFilterInput` and `startsWithText`. Suggestion lists show at most `SEARCH_RESULT_LIMIT` (fetch one extra to show `MORE_MATCHES_HINT`) and support arrow keys, Enter and Escape.
