# GoStudio · Version 01

A conversational creative workspace built for the [GoStudio Product Engineering assignment](https://app.notion.com/p/Product-Engineering-Assignment-GoStudio-ai-42cdad62b1bd81bd81f6c02cbe90cfba). Built with Next.js, React, TypeScript, and the **official fal Agent SDK**, shipped in `@fal-ai/client@1.11.0-alpha.4`.

## Selected features

1. **Create through conversation.** Describe an image, see live agent activity, answer clarifications, and approve generation plans. Results appear in the thread. Follow-ups continue the same fal conversation.
2. **Bring a reference and iterate.** Upload up to three JPG, PNG, or WebP images (5 MB each), or attach a public HTTPS image URL. Choose an aspect ratio and use a result as the reference for the next edit.
3. **Return to your work.** Conversations and generated results persist in IndexedDB. Browse a searchable library, preview images, download originals, reopen chats, or delete local conversations.

The focus is an end-to-end image workflow. Video generation, authentication, teams, billing, and cross-device sync are intentionally deferred.

## Run locally

Use **Node.js 22.22+** (the fal SDK's documented runtime) and npm.

```sh
npm install
cp .env.example .env.local
npm run dev
```

Open [localhost:3000](http://localhost:3000). With no credentials, the app opens in clearly labeled **demo mode**. Demo mode previews bundled photographs and simulates progress; it does **not** generate images or perform edits.

### Enable live generation

1. Create a [fal API key](https://fal.ai/dashboard/keys) with the **AGENT permission preset**.
2. Set `FAL_KEY` in `.env.local`. Set `SESSION_SECRET` to a random secret of at least 32 characters to keep task access valid across server restarts.
3. Restart the server and refresh the browser. New chats will use live mode; settings lets you switch back to demo.

Keys stay on the server. Never use `NEXT_PUBLIC_FAL_KEY`. Live generations use the connected fal account's credits. No paid generation was run during development because credentials were not supplied.

## Demo walkthrough

1. Select the “A fresh perspective” inspiration card and send its prefilled prompt.
2. Watch the sample progress and open the result preview.
3. Click the refine icon, attach a reference, and send another instruction.
4. Open **My library**, search for the creation, and download the sample.
5. Refresh and reopen a saved conversation from the sidebar.

The same UI uses real SDK snapshots when live credentials are configured. The agent's clarifications and approvals appear as forms in the conversation.

## Architecture and reliability

```text
Browser (React + IndexedDB)
  → same-origin Next.js API routes
    → fal Agent SDK
      → fal creative agent / generation models
```

- `POST /api/agent` creates a background task with a client-generated idempotency key. Its response ID is saved immediately. Answering and cancelling address the existing response.
- `GET /api/agent` retrieves snapshots; the browser polls every 1.8 seconds. Reloads resume saved unfinished tasks. A disconnected task can be reconnected without submitting a new generation.
- “Recover request” replays the exact original request with its saved idempotency key if initial submission acknowledgement was lost. It does not generate a fresh key.
- SDK convenience getters are normalized explicitly before JSON serialization. Each snapshot **replaces** displayed text rather than duplicating it.
- Task tokens are signed and scoped to an HttpOnly browser-session cookie. Another browser cannot read or mutate a task just by knowing its ID. Use a persistent `SESSION_SECRET` on deployment.
- Input validation, image signature checks, same-origin mutation checks, and a per-process creation/upload rate limit protect the prototype API.
- The API supports cancellation explicitly; navigating away or closing a tab does not imply cancellation at fal.
- IndexedDB keeps reference previews without the small limits of localStorage. There is no cross-device database. fal retains its own copy of live conversations under the account's retention settings.

Relevant code: `components/studio.tsx` (workspace), `lib/agent-data.ts` (SDK adapter), `lib/access.ts` (task ownership), `app/api/agent/route.ts` (task lifecycle), `app/api/upload/route.ts` (reference uploads), `lib/storage.ts` (persistence).

## Checks

```sh
npm run typecheck
npm test
npm run build
```

Tests exercise the application's request mapper and result adapter against the **actual SDK with a mocked HTTP transport**: reference images, conversation continuity, idempotency headers, pending approvals, cancellation, partial failures, media filtering, and task access isolation. They make no paid API calls. Browser checks cover the demo flow and responsive layout. Live API credentials and billing must be verified before submission as a working live demo.

## Deployment

Deploy as a Next.js application (for example on Vercel), set `FAL_KEY` and a stable `SESSION_SECRET`, then redeploy. Set `STUDIO_ACCESS_CODE` before sharing a live instance publicly. Visitors enter the code under Connection settings; it is kept in sessionStorage. This is a shared-prototype gate, not a user account system. Without it, anyone who can reach a configured server can start billable generations.

For production, add authenticated users, durable user-to-conversation ownership records, a shared rate limiter, persistent media storage, cost budgets, and account-aware deletion. Current rate limits are process-local. Generated URLs can expire according to fal retention; download results you want to keep. A shared fal account is used by this prototype.

## Design and assets

Warm paper, forest green, editorial serif typography, and a calm image-first workspace. Responsive navigation, keyboard-friendly dialogs, `⌘ / Ctrl K` for a new creation, Enter to send, Shift+Enter for a newline, and reduced-motion support.

Bundled sample photography: [skincare](https://images.unsplash.com/photo-1608571423902-eed4a5ad8108), [mountains](https://images.unsplash.com/photo-1464822759023-fed622ff2c3b), [forest](https://images.unsplash.com/photo-1441974231531-c6227db76b6e), [architecture](https://images.unsplash.com/photo-1490312278390-ab64016e0aa9), from Unsplash. Fonts: DM Sans and Instrument Serif (Google Fonts; SIL Open Font License), served locally. Icons: Lucide (ISC).

SDK documentation: [quickstart](https://fal.ai/docs/documentation/agent/sdk/quickstart), [questions and approvals](https://fal.ai/docs/documentation/agent/sdk/inputs), [media](https://fal.ai/docs/documentation/agent/sdk/media).
