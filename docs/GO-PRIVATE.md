# Making the repo private: what has to change first

**Nothing here has been done.** The repository `YOUR-GITHUB-NAME/fieldbook` is still public. This page says what breaks if you press "Make private" today, and the best free way to avoid it. Do it in the order below, and the iPhone updates never stop.

## What breaks if it just goes private

Three things use the public repo, and a private repo hides all three from the outside:

1. **The iPhone file (`Fieldbook.ipa`).** SideStore downloads it from the release named **latest**. A private release asks for a GitHub sign-in, which SideStore can't do. Nobody could install or renew Fieldbook.
2. **Over-the-air updates.** The installed app checks `github.com/YOUR-GITHUB-NAME/fieldbook/releases/download/latest/bundle.json` (the address is baked into each build as `VITE_OTA_URL`, see `.github/workflows/ios.yml` and `apps/ios/src/ota.ts`). Private means it answers "not found", and every phone quietly stops getting updates.
3. **The iPhone build itself.** GitHub gives Mac build time free only to public repos. On a private repo on the free plan, the monthly 2,000 free minutes count a Mac minute as 10, so you get about 200 Mac minutes, which is roughly 13 to 20 builds. The workflow currently builds on **every push**, which would use that up in a week or two. (GitHub's own billing page, checked 2026-12-24: [docs.github.com/en/billing/concepts/product-billing/github-actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions). Some outside articles say GitHub is moving to a dollar allowance in late 2026. Look at your own billing page, Settings > Billing, for the numbers that apply to you.)

Not affected: the web version (Cloudflare Pages), the Windows app (built on your PC), Supabase, PowerSync, and the AI connector. None of them read GitHub.

## The best free way: private code, a tiny public "downloads" repo

The code goes private. A second, empty, public repo holds only the finished files (the `.ipa` and the update bundle). Nobody can read the source, SideStore and the phones can still download, and it costs nothing and needs no card.

What the downloads repo shows to the world: the compiled app, which is the same thing every agent's phone carries anyway. It contains the Supabase address and publishable key, which are made to be public (see `backend/SETUP.md`). No client data is ever in a build.

### Steps, in this order

1. **You:** on GitHub, make a new **public** repo named `fieldbook-downloads`, with a README that says "Builds of Fieldbook." Nothing else goes in it.
2. **You:** make a **fine-grained personal access token** (GitHub, Settings > Developer settings > Personal access tokens > Fine-grained). Owner: you. Only select repositories: `fieldbook-downloads`. Permission: **Contents: Read and write**. Nothing else. Expiry: the longest it allows (1 year), and write the renewal date in your calendar. Copy it once.
3. **You:** in the `fieldbook` repo, Settings > Secrets and variables > Actions > **Secrets**, add one named `DOWNLOADS_TOKEN` with that token. Never paste the token anywhere else, and never send it to Claude.
4. **Claude Code, when you say go:** changes `.github/workflows/ios.yml`:
   - `VITE_OTA_URL` becomes `https://github.com/YOUR-GITHUB-NAME/fieldbook-downloads/releases/download/latest`.
   - The "Publish release" step publishes to `YOUR-GITHUB-NAME/fieldbook-downloads` with `GH_TOKEN: ${{ secrets.DOWNLOADS_TOKEN }}` and `gh release create ... --repo YOUR-GITHUB-NAME/fieldbook-downloads`.
   - The `push` trigger is removed, so builds only start when you press **Run workflow**. That keeps a private repo inside the free Mac minutes. (Or it builds only when `apps/ios` or `packages/**` change.)
   - The release notes and `docs/PHONE-TEST.md` point at the new place.
5. **You:** press **Run workflow** once. Check the new release page in `fieldbook-downloads` has `Fieldbook.ipa`, `bundle.zip` and `bundle.json`.
6. **Every phone:** install that new `.ipa` through SideStore once. **This step is not optional.** The update address is built into each app, so a phone on an old build keeps looking at the old repo. Until it is reinstalled, it will never see updates from the new one.
7. **Only now, you:** `fieldbook` > Settings > General > Danger zone > **Change visibility** > Private.
8. Check on a phone that **More > Settings > Sync and account** still says it is up to date, and that SideStore still finds the app.

## Other things to know before it goes private

- **Things already seen stay seen.** Anyone who copied or forked the repo while it was public still has it. Making it private later hides it from now on and doesn't take back what was copied. That is one more reason the repo never held a real name, number, address or key.
- **Your own email is in the commit history.** Every commit is signed with the email on your git setup, and in a public repo that is visible. Going private hides it from now on. If you want it gone from the history for good, that needs the history rewritten, which is a big one-way step, so ask Claude Code before anyone does it.
- **Actions variables stay private** once it is private (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `POWERSYNC_URL`). They are public values anyway.
- **The AI connector's "latest" file** is not read from GitHub. Nothing to change there.
- **If you ever want to skip the second repo:** the web version on Cloudflare Pages could host `bundle.json` and `bundle.zip` as well (free, no card), but Pages has a 25 MB limit per file and the `.ipa` may be bigger, and Cloudflare's other file hosting wants a card. That is why the second repo is the better free choice.
