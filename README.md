# Our 3D Museum

A free, guest-created 3D museum gift. Add a title, creator and recipient names, a gift note, and up to 15 framed photos or clips. Preview the layout before publishing. Visitors can walk through as Nova or Nexus and use their own display name. The marked bench in the right room supports sitting and standing with the on-screen button or **E**.

[Open the live museum](https://sushilnepali.com.np/museum/) · [Privacy policy](https://sushilnepali.com.np/museum/privacy.html) · [Terms of Service](https://sushilnepali.com.np/museum/terms.html)

## Create and share a museum

1. Open the editor and follow **How to create your first museum**.
2. Create a draft, choose your files, and click **Add selected files**. Wait for the files to show **Added to frame**. Use **Crop, trim, or replace a frame** for individual adjustments.
3. Walk through the preview, agree to the Terms of Service and Privacy Policy, confirm your permission to share the uploaded content, and acknowledge the fixed expiry and unrecoverable edit link. Both checkboxes must be selected before publishing.
4. Share the view link. Save the secret edit link privately so you can make changes later. Museum access ends 15 days after creation.

Viewers on devices without WebGL can browse the photos and play clips using the fallback viewer.

## Media formats and limits

| Media | Accepted inputs and limits |
| --- | --- |
| Photos | Browser readable images such as JPEG, PNG, GIF, and WebP. Input limit is 15 MB per photo. The editor saves a WebP image up to 2048 px on the longest side. Animated images are saved as a still frame. |
| Video | The picker offers common video formats including MP4, MOV, WebM, and MKV. Import and conversion depend on the container, codec, and browser support. Saved clips use H.264 MP4, run up to 15 seconds, and are at most 20 MB. |

Each museum has **15 frames total**, including up to **5 video clips**. The editor shows how many frames are available and rejects a bulk selection that exceeds that number.

The editor converts supported clips in the browser and targets 720p where supported. Already compliant H.264 MP4 clips can be uploaded directly. If a clip fails to convert, try an H.264 MP4 within the duration and size limits.

## Run locally

Use Node.js 22.12+ and npm.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

The gallery demo can run without Supabase. The editor and shared links require the API URL in `.env.local`. Treat the edit link as a password. The API stores a hash of its random token. The link token uses a URL fragment and is sent to Supabase in a request header.

## Supabase Free backend

The museum API and cleanup job are set up on Supabase project `ubiedoyqlgstendiuqmi`. Run these setup steps only for a new project.

1. Apply the SQL files in `supabase/migrations` in filename order. They set up the museum tables, private media bucket, service-role-only functions, and upload checks.
2. Deploy `supabase/functions/museum` as the `museum` Edge Function using the project’s Supabase CLI or connector. Preserve its `verify_jwt = false` setting so guests can create drafts. The function checks a secret edit token on every creator write after initial draft creation. Leave the service-role key in the Edge Function environment.
3. Apply `deployment/schedule.sql` after the API is deployed. It schedules daily media cleanup at 02:15 UTC. The API stops serving museums 15 days after creation. Cleanup deletes files before their database records. Check the Cron run history and the Edge Function logs after the first run.

The API defaults to accepting browser requests from `https://sushilnepali.com.np` and `http://localhost:5173`. Set the Edge Function variable `MUSEUM_ORIGINS` to a comma-separated list if the deployment origin changes. The 750 MB shared media cap includes pending reservations. The project remains subject to its Supabase Free storage, database, and egress quotas.

## Publishing consent

New publications require explicit consent on both checkboxes. The API rejects requests unless expiry confirmation and terms acceptance are both boolean `true` and the submitted terms version matches the API's current version. The version is declared in `edit.html` and `supabase/functions/museum/publish-consent.ts` and must match the date in `terms.html`. Selecting both is required again if the gallery is changed before publishing. The API does not retain a separate acceptance history or collect an account identifier. Existing published museums remain accessible until their original expiry and can still be edited under the Terms of Service.

Run `node --test tests/publish-consent.test.mjs` (Node.js 22.12+). When releasing this feature, deploy the updated Edge Function and frontend together; old editor tabs will need to reload to submit the current version.

## Deploy from GitHub through Cloudflare

1. Put this source package at the root of your chosen GitHub repository. If replacing the legacy prototype, remove `admin.html`, the old `css/` files, and `js/admin.js` and `js/museum.js` from that copy.
2. In **Cloudflare Workers & Pages**, connect the repository to a Worker using **Workers Builds**. Use repository root, Node.js 22.12 or later, **`npm run build`** as the build command, and **`npx wrangler deploy`** as the deploy command.
3. Set the build variable `VITE_MUSEUM_API_URL` to `https://ubiedoyqlgstendiuqmi.supabase.co/functions/v1/museum` or to the chosen project’s corresponding endpoint.
4. The included Wrangler config targets `https://sushilnepali.com.np/museum/` and matches only the museum routes. Deploy into the Cloudflare account that controls this zone. The existing portfolio root keeps its current routing.
5. After both deployments, create a test draft, add a photo and short clip, verify the preview, and publish. Confirm the view link works in a separate browser and the edit page continues to show the same deadline.

Run `npm run build` for the static bundle and `npx wrangler deploy --dry-run` to verify the Cloudflare Worker and asset configuration locally.
