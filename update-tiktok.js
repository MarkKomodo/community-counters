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

function parseFollowers(html) {
  // Pattern 1: the Instagram counter's pattern — number before the
  // "Followers" label, e.g. <span>18,742</span><span>Followers</span>
  let match = html.match(/([\d,]+)<\/span>\s*<span[^>]*>Followers/i);
  if (match) return parseInt(match[1].replace(/,/g, ""), 10);

  // Pattern 2: SocialBlade's TikTok page renders the label first and the
  // number after it, e.g. "Followers" ... "456" ... "Following".
  // Take the first number that follows the Followers label.
  match = html.match(/Followers(?:<[^>]+>|\s|&nbsp;)*([\d,]+)/i);
  if (match) return parseInt(match[1].replace(/,/g, ""), 10);

  return null;
}

async function run() {
  const response = await fetch(
    `https://socialblade.com/tiktok/user/${USERNAME}`,
    {
      headers: {
        "User-Agent": "Mozilla/5.0",
        "Accept-Language": "en-US,en;q=0.9"
      }
    }
  );

  const html = await response.text();
  const followers = parseFollowers(html);

  if (followers === null || Number.isNaN(followers)) {
    console.log("SocialBlade follower count not found, keeping previous value");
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
  console.log("Updated followers:", followers);
}

run();
