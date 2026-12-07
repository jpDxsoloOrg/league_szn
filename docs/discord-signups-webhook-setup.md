# Discord setup: "Sign-ups are open" announcements

The SLW website can post in a Discord channel, with an @everyone ping, whenever a GM opens sign-ups for an event. The post looks like this:

> @everyone Sign-ups are open for **Mayhem Monday**, Monday, December 14 at The Dome!
> Sign up here: https://leagueszn.jpdxsolo.com/events/...

There is no bot to invite and nothing to host. Discord calls this a channel **webhook**: a private link that lets the website post into one channel. Setup takes about two minutes.

## For the Discord server owner

You need the **Manage Webhooks** permission on the server. Server owners and admins have it.

1. In Discord, find the channel where the announcements should go (for example `#announcements` or `#sign-ups`).
2. Hover over the channel name and click the **gear icon** (Edit Channel).
3. Go to **Integrations**, then **Webhooks**.
4. Click **New Webhook**. Discord creates one with a random name.
5. Click the new webhook to open it:
   - **Name:** set it to `SLW Sign-ups` (this is the name shown on the posts).
   - **Avatar (optional):** upload the SLW logo.
   - **Channel:** check it's the right channel.
6. Click **Save Changes**.
7. Click **Copy Webhook URL**. It looks like `https://discord.com/api/webhooks/123456789012345678/AbCdEf...`
8. **Send that URL privately** to the person running the website, in a direct message and never in a public channel.

### Keep the URL private

Anyone who has the webhook URL can post in that channel as the webhook, including @everyone pings. Treat it like a password.

If it ever leaks, go back to **Edit Channel → Integrations → Webhooks**, click the webhook and choose **Delete Webhook**. Then make a new one and send the new URL privately again.

### If the post shows up but doesn't ping anyone

The website asks Discord to allow the @everyone ping. If the message arrives but nobody gets notified, check the channel's permissions (**Edit Channel → Permissions**) and make sure nothing blocks **Mention @everyone, @here, and All Roles** for webhooks in that channel. Also check that members haven't muted the channel or turned on "Suppress @everyone and @here" in their own notification settings.

### Optional: a test channel

For testing on the dev site without pinging the whole server, make a second webhook the same way in a private test channel (one only staff can see) and send that URL as well, labelled "test".

## For the website owner (after you receive the URL)

1. In GitHub, open **jpDxsoloOrg/league_szn → Settings → Secrets and variables → Actions**.
2. Click **New repository secret**:
   - **Name:** `DISCORD_SIGNUPS_WEBHOOK_URL`
   - **Secret:** the webhook URL from the server owner.
3. Optional, for the dev site: add `DEV_DISCORD_SIGNUPS_WEBHOOK_URL` with the test channel's URL. Without it, dev never posts.
4. Run **Deploy to Production** (`gh workflow run deploy-prod.yml --ref main`) so the backend picks up the secret.
5. Test it: create an event (sign-ups now start closed), then click **Open sign-ups** on the event page. The post should appear in the channel within a few seconds.

Posts go out only when a GM opens sign-ups on an **upcoming** event that had them closed. Locking sign-ups and opening them again posts again. If Discord is down or the URL is wrong, the event still opens normally; the error is only logged.
