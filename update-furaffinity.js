import fs from "fs";

// List your FurAffinity accounts here
const accounts = [
  { name: "furrybellyhub", user: "furrybellyhub" }
];

// Target: watcher count ("Watched by N")
const STAT = "watchers";

// Multiple patterns because FA's markup around the watchlist link varies.
// The count appears in text like:  View List (Watched by 1)
const PATTERNS = [
  /View List \(Watched by\s*([\d,]+)\)/i,
  /Watched by\s*([\d,]+)/i,
  /watchlist\/[^"]*"[^>]*>\s*(?:<[^>]+>\s*)*Watched by\s*([\d,]+)/i
];

function getPreviousValue(name) {
  try {
    const xml = fs.readFileSync("furaffinity.xml", "utf8");
    const re = new RegExp(`<${name}>(\\d+)</${name}>`);
    const match = xml.match(re);
    return match ? parseInt(match[1], 10) : null;
  } catch {
    return null;
  }
}

function parseWatchers(html, user) {
  for (const re of PATTERNS) {
    const m = html.match(re);
    if (m) return parseInt(m[1].replace(/,/g, ""), 10);
  }
  throw new Error(
    `"Watched by" not found on ${user}'s page - FA may hide it from logged-out visitors`
  );
}

// Fetch the FA userpage HTML - direct first, then via reader proxy if blocked
async function fetchPage(user) {
  const target = `https://www.furaffinity.net/user/${encodeURIComponent(user)}`;

  // Attempt 1: direct, with a full set of browser-like headers
  try {
    const res = await fetch(target, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept":
          "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Accept-Encoding": "identity",
        "Upgrade-Insecure-Requests": "1",
        "Sec-Fetch-Dest": "document",
        "Sec-Fetch-Mode": "navigate",
        "Sec-Fetch-Site": "none",
        "Sec-Fetch-User": "?1",
        "Cache-Control": "max-age=0"
      }
    });
    if (res.ok) {
      const text = await res.text();
      if (text.includes("Watched by")) {
        console.log("direct fetch OK");
        return text;
      }
      console.log("direct fetch OK but no 'Watched by' (likely a bot check), trying reader proxy...");
    } else {
      console.log(`direct fetch HTTP ${res.status}, trying reader proxy...`);
    }
  } catch (err) {
    console.log(`direct fetch error (${err.message}), trying reader proxy...`);
  }

  // Attempt 2: r.jina.ai reader proxy - fetches from their servers instead
  // (free tier is fine for a 30-minute cron)
  try {
    const res2 = await fetch(`https://r.jina.ai/${target}`, {
      headers: { "X-Return-Format": "html" }
    });
    if (res2.ok) {
      const text2 = await res2.text();
      if (text2.includes("Watched by")) {
        console.log("reader proxy fetch OK");
        return text2;
      }
      console.log("reader proxy fetch OK but no 'Watched by' (likely a bot check), trying FAExport...");
    } else {
      console.log(`reader proxy HTTP ${res2.status}, trying FAExport...`);
    }
  } catch (err) {
    console.log(`reader proxy error (${err.message}), trying FAExport...`);
  }

  // Attempt 3: FAExport API - returns the profile as JSON, including
  // watchers.count. It fetches FA from its own servers, so it can work
  // when FA blocks the runner directly.
  try {
    const res3 = await fetch(
      `https://faexport.spangle.org.uk/user/${encodeURIComponent(user)}.json`,
      { headers: { "User-Agent": "community-counters/1.0" } }
    );
    if (res3.ok) {
      const data = await res3.json();
      const count = data?.watchers?.count;
      if (typeof count === "number") {
        console.log(`FAExport fetch OK, watchers: ${count}`);
        return `Watched by ${count}`;
      }
      console.log("FAExport fetch OK but no watchers.count, trying browser...");
    } else {
      console.log(`FAExport HTTP ${res3.status}, trying browser...`);
    }
  } catch (err) {
    console.log(`FAExport error (${err.message}), trying browser...`);
  }

  // Attempt 4: headless browser - a real Chromium can clear FA's
  // Cloudflare check the way a plain fetch cannot. Needs the
  // `playwright` package and a Chromium install (see workflow file).
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
    });
    await page.goto(target, { waitUntil: "domcontentloaded", timeout: 60000 });
    try {
      await page.waitForFunction(
        () => document.body.innerText.includes("Watched by"),
        { timeout: 30000 }
      );
    } catch {
      console.log("browser loaded but 'Watched by' never appeared");
    }
    const text = await page.evaluate(() => document.body.innerText);
    console.log("browser fetch OK");
    return text;
  } finally {
    await browser.close();
  }
}

// Fetch watcher count for one user
async function getWatchers(user) {
  const html = await fetchPage(user);
  return parseWatchers(html, user);
}

// Main runner
async function run() {
  let xml = `<furaffinity stat="${STAT}">\n`;

  for (const acc of accounts) {
    const previous = getPreviousValue(acc.name);
    try {
      const value = await getWatchers(acc.user);
      xml += `  <${acc.name}>${value}</${acc.name}>\n`;
      console.log(`${acc.name}: ${value} watchers`);
    } catch (err) {
      // Fail loudly: do NOT silently keep the previous value and report
      // success. The file on disk keeps the last good value, but the
      // workflow run must show as failed so a stale count is visible.
      // (previous value ${previous} is left untouched in furaffinity.xml)
      throw new Error(
        `${acc.name}: all fetch methods failed (${err.message}); keeping previous value ${previous} in the file, failing the run so the stale count is not mistaken for a fresh one`
      );
    }
  }

  xml += `</furaffinity>\n`;

  fs.writeFileSync("furaffinity.xml", xml);
  console.log("FurAffinity XML updated!");
}

run();
