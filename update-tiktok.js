import fs from "fs";
import fetch from "node-fetch";

const USERNAME = "furrybellyhub";

function getPreviousFollowers() {
  try {
    const xml = fs.readFileSync("tiktok.xml", "utf8");
    const match = xml.match(/<followers>(\d+)<\/followers>/);
    return match ? parseInt(match[1], 10) : null;
  } catch {
    return null;
  }
}

function parseTikTokProfile(html) {
  // TikTok embeds the profile stats as JSON in the page, e.g.
  // "stats":{"followerCount":456,"followingCount":642,...}
  let match = html.match(/"stats":\{"followerCount":(\d+)/);
  if (match) return parseInt(match[1], 10);
  // Escaped variant: \"followerCount\":456
  match = html.match(/followerCount\\":(\d+)/);
  if (match) return parseInt(match[1], 10);
  return null;
}

function parseSocialBlade(html) {
  // Pattern 1: the Instagram counter's pattern — number before the
  // "Followers" label, e.g. <span>18,742</span><span>Followers</span>
  let match = html.match(/([\d,]+)<\/span>\s*<span[^>]*>Followers/i);
  if (match) return parseInt(match[1].replace(/,/g, ""), 10);

  // Pattern 2: SocialBlade's TikTok page renders the label first and the
  // number after it, e.g. "Followers" ... "456" ... "Following".
  match = html.match(/Followers(?:<[^>]+>|\s|&nbsp;)*([\d,]+)/i);
  if (match) return parseInt(match[1].replace(/,/g, ""), 10);

  return null;
}

async function fetchText(url, headers) {
  const response = await fetch(url, { headers });
  if (!response.ok) {
    console.warn(`Fetch ${url} returned HTTP ${response.status}`);
    return null;
  }
  return response.text();
}

async function run() {
  const browserHeaders = {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9"
  };

  let followers = null;
  let source = null;

  // Source 1: TikTok's own profile page (exact count in embedded JSON).
  const tiktokHtml = await fetchText(
    `https://www.tiktok.com/@${USERNAME}`,
    browserHeaders
  );
  if (tiktokHtml) {
    followers = parseTikTokProfile(tiktokHtml);
    if (followers !== null) source = "tiktok.com";
  }

  // Source 2: SocialBlade, as a fallback.
  if (followers === null) {
    const sbHtml = await fetchText(
      `https://socialblade.com/tiktok/user/${USERNAME}`,
      {
        "User-Agent": "Mozilla/5.0",
        "Accept-Language": "en-US,en;q=0.9"
      }
    );
    if (sbHtml) {
      followers = parseSocialBlade(sbHtml);
      if (followers !== null) source = "socialblade.com";
    }
  }

  if (followers === null || Number.isNaN(followers)) {
    console.log("Follower count not found from any source, keeping previous value");
    return;
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<data>
  <tiktok>
    <username>${USERNAME}</username>
    <followers>${followers}</followers>
  </tiktok>
</data>`;

  fs.writeFileSync("tiktok.xml", xml);
  console.log(`Updated followers: ${followers} (source: ${source})`);
}

run();
