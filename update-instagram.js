import fs from "fs";
import fetch from "node-fetch";

const USERNAME = "furrybellyhub";

function getPreviousFollowers() {
  try {
    const xml = fs.readFileSync("instagram.xml", "utf8");
    const match = xml.match(/<followers>(\d+)<\/followers>/);
    return match ? parseInt(match[1], 10) : null;
  } catch {
    return null;
  }
}

async function run() {
  const response = await fetch(
    `https://dumpor.io/v/${USERNAME}`,
    {
      headers: {
        "User-Agent": "Mozilla/5.0",
        "Accept-Language": "en-US,en;q=0.9"
      }
    }
  );

  if (!response.ok) {
    console.log(`Fetch failed with status ${response.status}, keeping previous value`);
    return;
  }

  const html = await response.text();

  /*
    The source renders followers like:

    <span>Followers</span>
    ...
    <dd>106</dd>
  */

  const match = html.match(
    /Followers<\/span>[\s\S]{0,800}?<dd[^>]*>\s*([\d,]+)\s*<\/dd>/i
  );

  const oldFollowers = getPreviousFollowers();

  if (!match) {
    console.log("Follower count not found, keeping previous value");
    return;
  }

  const followers = parseInt(match[1].replace(/,/g, ""), 10);

  if (Number.isNaN(followers)) {
    console.log("Parsed NaN, keeping previous value");
    return;
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<data>
  <instagram>
    <username>${USERNAME}</username>
    <followers>${followers}</followers>
  </instagram>
</data>`;

  fs.writeFileSync("instagram.xml", xml);
  console.log("Updated followers:", followers);
}

run();
