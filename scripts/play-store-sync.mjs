#!/usr/bin/env node
/**
 * Google Play Android Developer API v3 automation for FinScholar.
 *
 * Zero external dependencies — signs RS256 service-account JWTs with node:crypto
 * and talks directly to androidpublisher.googleapis.com.
 *
 * Usage:
 *   node scripts/play-store-sync.mjs verify
 *   node scripts/play-store-sync.mjs sync [--images] [--commit] [--hold-review]
 *   node scripts/play-store-sync.mjs release-notes --track production [--commit]
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const APP_JSON_PATH = path.join(ROOT, 'app.json');
const DEFAULT_KEY_PATH = path.join(ROOT, 'google-play-key.json');
const METADATA_ROOT = path.join(ROOT, 'store-metadata');
const DEFAULT_LOCALE = 'en-US';

const API_BASE = 'https://androidpublisher.googleapis.com/androidpublisher/v3';
const UPLOAD_BASE = 'https://androidpublisher.googleapis.com/upload/androidpublisher/v3';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/androidpublisher';

const LIMITS = {
  title: 30,
  shortDescription: 80,
  fullDescription: 4000,
  changelog: 500,
};

function base64Url(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input, 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function readPackageName() {
  const appJson = JSON.parse(fs.readFileSync(APP_JSON_PATH, 'utf8'));
  const pkg = appJson?.expo?.android?.package;
  if (!pkg) throw new Error('Could not find expo.android.package in app.json');
  return pkg;
}

function loadServiceAccountKey() {
  const keyPath = process.env.GOOGLE_PLAY_KEY_PATH || DEFAULT_KEY_PATH;
  if (!fs.existsSync(keyPath)) {
    throw new Error(
      `Google Play service account key not found at ${keyPath}.\n` +
      `Place the downloaded JSON key at ./google-play-key.json (gitignored) or set GOOGLE_PLAY_KEY_PATH.`
    );
  }
  const key = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
  if (!key.client_email || !key.private_key) {
    throw new Error(`Invalid service account key JSON at ${keyPath} (missing client_email or private_key).`);
  }
  return { key, keyPath };
}

async function getAccessToken(serviceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64Url(
    JSON.stringify({
      iss: serviceAccount.client_email,
      scope: SCOPE,
      aud: OAUTH_TOKEN_URL,
      iat: now,
      exp: now + 3600,
    })
  );
  const signingInput = `${header}.${payload}`;
  const signature = crypto
    .createSign('RSA-SHA256')
    .update(signingInput)
    .sign(serviceAccount.private_key);
  const assertion = `${signingInput}.${base64Url(signature)}`;

  const res = await fetch(OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`OAuth token exchange failed (${res.status}): ${text}`);
  }
  return JSON.parse(text).access_token;
}

async function apiRequest(token, method, url, { body, contentType } = {}) {
  const headers = { Authorization: `Bearer ${token}` };
  let payload = body;
  if (body !== undefined && !Buffer.isBuffer(body)) {
    headers['Content-Type'] = contentType || 'application/json';
    payload = typeof body === 'string' ? body : JSON.stringify(body);
  } else if (Buffer.isBuffer(body) && contentType) {
    headers['Content-Type'] = contentType;
  }

  const res = await fetch(url, { method, headers, body: payload });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const errMsg = json?.error?.message || text || `HTTP ${res.status}`;
    const err = new Error(`Play API ${method} ${url} failed (${res.status}): ${errMsg}`);
    err.status = res.status;
    err.details = json;
    throw err;
  }
  return json;
}

async function withEdit(token, pkg, fn) {
  const edit = await apiRequest(token, 'POST', `${API_BASE}/applications/${pkg}/edits`, { body: {} });
  const editId = edit.id;
  let committed = false;
  try {
    const result = await fn(editId, {
      markCommitted: () => {
        committed = true;
      },
    });
    return result;
  } finally {
    if (!committed) {
      await apiRequest(token, 'DELETE', `${API_BASE}/applications/${pkg}/edits/${editId}`).catch(() => {});
    }
  }
}

function readTrimmedFile(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n').trim();
}

function listImages(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  return fs
    .readdirSync(dirPath)
    .filter((f) => /\.(png|jpe?g)$/i.test(f))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((f) => path.join(dirPath, f));
}

function mimeTypeFor(filePath) {
  return /\.png$/i.test(filePath) ? 'image/png' : 'image/jpeg';
}

function loadLocalMetadata(locale) {
  const dir = path.join(METADATA_ROOT, locale);
  const title = readTrimmedFile(path.join(dir, 'title.txt'));
  const shortDescription = readTrimmedFile(path.join(dir, 'short_description.txt'));
  const fullDescription = readTrimmedFile(path.join(dir, 'full_description.txt'));
  const changelog = readTrimmedFile(path.join(dir, 'changelogs', 'default.txt'));
  const featureGraphics = listImages(path.join(dir, 'images', 'featureGraphic'));
  const phoneScreenshots = listImages(path.join(dir, 'images', 'phoneScreenshots'));
  return { dir, title, shortDescription, fullDescription, changelog, featureGraphics, phoneScreenshots };
}

function validateMetadata(meta) {
  const errors = [];
  if (!meta.title) errors.push('Missing title.txt');
  else if (meta.title.length > LIMITS.title) {
    errors.push(`title.txt is ${meta.title.length} chars (max ${LIMITS.title})`);
  }

  if (!meta.shortDescription) errors.push('Missing short_description.txt');
  else if (meta.shortDescription.length > LIMITS.shortDescription) {
    errors.push(`short_description.txt is ${meta.shortDescription.length} chars (max ${LIMITS.shortDescription})`);
  }

  if (!meta.fullDescription) errors.push('Missing full_description.txt');
  else if (meta.fullDescription.length > LIMITS.fullDescription) {
    errors.push(`full_description.txt is ${meta.fullDescription.length} chars (max ${LIMITS.fullDescription})`);
  }

  if (meta.changelog && meta.changelog.length > LIMITS.changelog) {
    errors.push(`changelogs/default.txt is ${meta.changelog.length} chars (max ${LIMITS.changelog})`);
  }

  if (meta.phoneScreenshots.length > 8) {
    errors.push(`Found ${meta.phoneScreenshots.length} phoneScreenshots (max 8)`);
  }

  return errors;
}

function parseFlags(argv) {
  const args = argv.slice(2);
  const command = args[0] || 'verify';
  const flags = {
    commit: args.includes('--commit'),
    images: args.includes('--images'),
    holdReview: args.includes('--hold-review'),
    locale: DEFAULT_LOCALE,
    track: 'production',
  };
  for (let i = 1; i < args.length; i++) {
    if (args[i] === '--locale' && args[i + 1]) flags.locale = args[++i];
    if (args[i] === '--track' && args[i + 1]) flags.track = args[++i];
    if (args[i] === '--version-code' && args[i + 1]) flags.versionCode = args[++i];
  }
  return { command, flags };
}

async function cmdVerify(token, pkg, locale) {
  console.log(`\nVerifying Google Play Developer API access for ${pkg}...`);
  await withEdit(token, pkg, async (editId) => {
    const [listing, tracksRes, screenshotsRes, featureRes] = await Promise.all([
      apiRequest(token, 'GET', `${API_BASE}/applications/${pkg}/edits/${editId}/listings/${locale}`),
      apiRequest(token, 'GET', `${API_BASE}/applications/${pkg}/edits/${editId}/tracks`),
      apiRequest(token, 'GET', `${API_BASE}/applications/${pkg}/edits/${editId}/listings/${locale}/phoneScreenshots`).catch(() => ({ images: [] })),
      apiRequest(token, 'GET', `${API_BASE}/applications/${pkg}/edits/${editId}/listings/${locale}/featureGraphic`).catch(() => ({ images: [] })),
    ]);

    console.log('\n[OK] Authenticated & verified read/edit access!');
    console.log(`\nLive Store Listing (${locale}):`);
    console.log(`  Title (${listing.title?.length ?? 0}/${LIMITS.title}): ${listing.title}`);
    console.log(`  Short (${listing.shortDescription?.length ?? 0}/${LIMITS.shortDescription}): ${listing.shortDescription}`);
    console.log(`  Full  (${listing.fullDescription?.length ?? 0}/${LIMITS.fullDescription} chars)`);
    console.log(`  Feature Graphic: ${featureRes.images?.length ?? 0}`);
    console.log(`  Phone Screenshots: ${screenshotsRes.images?.length ?? 0}`);

    console.log('\nRelease Tracks:');
    for (const t of tracksRes.tracks || []) {
      const summary = (t.releases || [])
        .map((r) => `${r.name || '(unnamed)'} [${(r.versionCodes || []).join(',')}] (${r.status})`)
        .join(' | ');
      console.log(`  - ${t.track}: ${summary || '(empty)'}`);
    }
  });
  console.log('\nTemporary verification edit cleaned up (no changes committed).');
}

async function cmdSync(token, pkg, flags) {
  const meta = loadLocalMetadata(flags.locale);
  const errors = validateMetadata(meta);
  if (errors.length > 0) {
    console.error('Metadata validation failed:');
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }

  console.log(`\nSyncing store listing for ${pkg} (${flags.locale}) — mode: ${flags.commit ? 'COMMIT' : 'DRY-RUN (validate only)'}`);
  console.log(`  Title (${meta.title.length}/${LIMITS.title}): ${meta.title}`);
  console.log(`  Short (${meta.shortDescription.length}/${LIMITS.shortDescription}): ${meta.shortDescription}`);
  console.log(`  Full  (${meta.fullDescription.length}/${LIMITS.fullDescription} chars)`);
  if (flags.images) {
    console.log(`  Feature Graphic: ${meta.featureGraphics.length ? path.basename(meta.featureGraphics[0]) : 'none (skipped)'}`);
    console.log(`  Phone Screenshots: ${meta.phoneScreenshots.length} file(s)`);
  }

  await withEdit(token, pkg, async (editId, { markCommitted }) => {
    const current = await apiRequest(
      token,
      'GET',
      `${API_BASE}/applications/${pkg}/edits/${editId}/listings/${flags.locale}`
    );

    console.log('\nDiff vs Live:');
    console.log(`  Title changed: ${current.title !== meta.title}`);
    console.log(`  Short changed: ${current.shortDescription !== meta.shortDescription}`);
    console.log(`  Full  changed: ${(current.fullDescription || '').trim() !== meta.fullDescription}`);

    await apiRequest(
      token,
      'PUT',
      `${API_BASE}/applications/${pkg}/edits/${editId}/listings/${flags.locale}`,
      {
        body: {
          language: flags.locale,
          title: meta.title,
          shortDescription: meta.shortDescription,
          fullDescription: meta.fullDescription,
          video: current.video || undefined,
        },
      }
    );

    if (flags.images) {
      if (meta.featureGraphics.length > 0) {
        const fgPath = meta.featureGraphics[0];
        const buf = fs.readFileSync(fgPath);
        await apiRequest(
          token,
          'DELETE',
          `${API_BASE}/applications/${pkg}/edits/${editId}/listings/${flags.locale}/featureGraphic`
        ).catch(() => {});
        await apiRequest(
          token,
          'POST',
          `${UPLOAD_BASE}/applications/${pkg}/edits/${editId}/listings/${flags.locale}/featureGraphic?uploadType=media`,
          { body: buf, contentType: mimeTypeFor(fgPath) }
        );
        console.log(`  Uploaded featureGraphic: ${path.basename(fgPath)}`);
      }

      if (meta.phoneScreenshots.length > 0) {
        await apiRequest(
          token,
          'DELETE',
          `${API_BASE}/applications/${pkg}/edits/${editId}/listings/${flags.locale}/phoneScreenshots`
        ).catch(() => {});
        for (const imgPath of meta.phoneScreenshots) {
          const buf = fs.readFileSync(imgPath);
          await apiRequest(
            token,
            'POST',
            `${UPLOAD_BASE}/applications/${pkg}/edits/${editId}/listings/${flags.locale}/phoneScreenshots?uploadType=media`,
            { body: buf, contentType: mimeTypeFor(imgPath) }
          );
          console.log(`  Uploaded phoneScreenshot: ${path.basename(imgPath)}`);
        }
      }
    }

    if (flags.commit) {
      const qs = flags.holdReview ? '?changesNotSentForReview=true' : '';
      await apiRequest(token, 'POST', `${API_BASE}/applications/${pkg}/edits/${editId}:commit${qs}`);
      markCommitted();
      console.log(
        `\n[COMMITTED] Store listing updated on Google Play${flags.holdReview ? ' (held in Publishing overview — not sent for review yet)' : ''}!`
      );
    } else {
      await apiRequest(token, 'POST', `${API_BASE}/applications/${pkg}/edits/${editId}:validate`);
      console.log('\n[DRY-RUN OK] Edit validated cleanly by Google Play. Re-run with --commit to publish.');
    }
  });
}

async function cmdReleaseNotes(token, pkg, flags) {
  const meta = loadLocalMetadata(flags.locale);
  if (!meta.changelog) {
    throw new Error(`Missing changelog at ${path.join(meta.dir, 'changelogs', 'default.txt')}`);
  }
  if (meta.changelog.length > LIMITS.changelog) {
    throw new Error(`Changelog is ${meta.changelog.length} chars (max ${LIMITS.changelog})`);
  }

  console.log(`\nUpdating ${flags.track} track release notes (${meta.changelog.length}/${LIMITS.changelog} chars) — mode: ${flags.commit ? 'COMMIT' : 'DRY-RUN'}`);

  await withEdit(token, pkg, async (editId, { markCommitted }) => {
    const track = await apiRequest(
      token,
      'GET',
      `${API_BASE}/applications/${pkg}/edits/${editId}/tracks/${flags.track}`
    );
    if (!track.releases || track.releases.length === 0) {
      throw new Error(`No releases found on track "${flags.track}". Upload an AAB with eas submit first.`);
    }

    const updatedReleases = track.releases.map((rel, idx) => {
      if (idx !== 0) return rel;
      const otherNotes = (rel.releaseNotes || []).filter((n) => n.language !== flags.locale);
      return {
        ...rel,
        releaseNotes: [...otherNotes, { language: flags.locale, text: meta.changelog }],
      };
    });

    await apiRequest(
      token,
      'PUT',
      `${API_BASE}/applications/${pkg}/edits/${editId}/tracks/${flags.track}`,
      { body: { track: flags.track, releases: updatedReleases } }
    );

    if (flags.commit) {
      const qs = flags.holdReview ? '?changesNotSentForReview=true' : '';
      await apiRequest(token, 'POST', `${API_BASE}/applications/${pkg}/edits/${editId}:commit${qs}`);
      markCommitted();
      console.log(`\n[COMMITTED] Updated release notes on "${flags.track}" track.`);
    } else {
      await apiRequest(token, 'POST', `${API_BASE}/applications/${pkg}/edits/${editId}:validate`);
      console.log('\n[DRY-RUN OK] Track release notes validated cleanly. Re-run with --commit to apply.');
    }
  });
}

// Puts an already-uploaded bundle on another track as a completed release.
// Play's policy checks run against the bundles on *every* track, so an old
// testing-track bundle can block a submission until it is replaced.
async function cmdPromote(token, pkg, flags) {
  if (!flags.versionCode) throw new Error('promote needs --version-code <n>');
  if (flags.track === 'production') throw new Error('promote is for testing tracks; production goes through eas submit');
  console.log(`\nPutting version code ${flags.versionCode} on "${flags.track}" — mode: ${flags.commit ? 'COMMIT' : 'DRY-RUN'}`);
  await withEdit(token, pkg, async (editId, { markCommitted }) => {
    await apiRequest(token, 'PUT', `${API_BASE}/applications/${pkg}/edits/${editId}/tracks/${flags.track}`, {
      body: { track: flags.track, releases: [{ versionCodes: [String(flags.versionCode)], status: 'completed' }] },
    });
    if (flags.commit) {
      const qs = flags.holdReview ? '?changesNotSentForReview=true' : '';
      await apiRequest(token, 'POST', `${API_BASE}/applications/${pkg}/edits/${editId}:commit${qs}`);
      markCommitted();
      console.log(`\n[COMMITTED] "${flags.track}" now serves version code ${flags.versionCode}.`);
    } else {
      await apiRequest(token, 'POST', `${API_BASE}/applications/${pkg}/edits/${editId}:validate`);
      console.log('\n[DRY-RUN OK] Re-run with --commit to apply.');
    }
  });
}

async function main() {
  const { command, flags } = parseFlags(process.argv);
  const pkg = readPackageName();
  const { key, keyPath } = loadServiceAccountKey();
  console.log(`Using service account: ${key.client_email} (${path.relative(ROOT, keyPath)})`);
  const token = await getAccessToken(key);

  if (command === 'verify') {
    await cmdVerify(token, pkg, flags.locale);
  } else if (command === 'sync') {
    await cmdSync(token, pkg, flags);
  } else if (command === 'release-notes') {
    await cmdReleaseNotes(token, pkg, flags);
  } else if (command === 'promote') {
    await cmdPromote(token, pkg, flags);
  } else {
    throw new Error(`Unknown command "${command}". Supported: verify, sync, release-notes, promote`);
  }
}

main().catch((err) => {
  console.error(`\n[ERROR] ${err.message}`);
  process.exit(1);
});
