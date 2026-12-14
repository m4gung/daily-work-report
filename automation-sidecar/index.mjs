import { chromium } from "playwright";
import fs from "node:fs";

function readStdinJson() {
  return new Promise((resolve, reject) => {
    let raw = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      raw += chunk;
    });
    process.stdin.on("end", () => {
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(new Error(`Invalid JSON input: ${err.message}`));
      }
    });
    process.stdin.on("error", reject);
  });
}

function emit(event) {
  process.stdout.write(`${JSON.stringify(event)}\n`);
}

async function launchContext(userDataDir) {
  fs.mkdirSync(userDataDir, { recursive: true });
  // Remove stale lock files if a previous browser session exited abruptly.
  for (const lockName of ["SingletonLock", "SingletonCookie", "SingletonSocket"]) {
    const lockPath = `${userDataDir}/${lockName}`;
    try {
      if (fs.existsSync(lockPath)) fs.unlinkSync(lockPath);
    } catch {
      // Ignore if actively held.
    }
  }
  return await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    viewport: null,
  });
}

async function attemptAutoLogin(page, creds) {
  if (!creds || !creds.username || !creds.password) return;
  try {
    const userField = page
      .locator('input[name="username"], input[name="email"], input[type="email"]')
      .first();
    const passField = page
      .locator('input[name="password"], input[type="password"]')
      .first();
    await userField.waitFor({ state: "visible", timeout: 3000 });
    await passField.waitFor({ state: "visible", timeout: 3000 });

    await userField.fill(creds.username);
    await passField.fill(creds.password);

    const submitBtn = page
      .locator('form.login-form button[type="submit"], button[type="submit"]')
      .first();
    await submitBtn.click();
    await page.waitForTimeout(2500);
  } catch {
    // Login form not present (already authenticated) or custom layout.
  }
}

async function openAndPick(job) {
  const context = await launchContext(job.userDataDir);
  const page = context.pages()[0] ?? (await context.newPage());

  await page.exposeFunction("__devreportPickedSelector", (payload) => {
    emit({ type: "picked", ...payload });
  });

  await page.addInitScript(() => {
    window.addEventListener("DOMContentLoaded", () => {
      if (document.getElementById("__devreport-picker-bar")) return;

      let picking = false;
      let lastOutline = null;

      const bar = document.createElement("div");
      bar.id = "__devreport-picker-bar";
      bar.style.cssText =
        "position:fixed;bottom:16px;right:16px;z-index:2147483647;background:#18181b;color:#faf9f6;padding:10px 14px;border-radius:8px;font:12px/1.4 -apple-system,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,0.3);display:flex;align-items:center;gap:10px;";

      const btn = document.createElement("button");
      btn.textContent = "Pick Field: OFF";
      btn.style.cssText =
        "background:#c85a32;color:#fff;border:none;padding:6px 10px;border-radius:5px;cursor:pointer;font-weight:600;";

      const status = document.createElement("span");
      status.textContent = "Log in if needed, then toggle Pick Field.";

      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        picking = !picking;
        btn.textContent = picking ? "Pick Field: ON" : "Pick Field: OFF";
        btn.style.background = picking ? "#16a34a" : "#c85a32";
      });

      bar.appendChild(btn);
      bar.appendChild(status);
      document.body.appendChild(bar);

      function buildSelector(el) {
        if (el.id) return `#${CSS.escape(el.id)}`;
        const name = el.getAttribute("name");
        if (name) return `${el.tagName.toLowerCase()}[name="${name}"]`;
        const testId = el.getAttribute("data-testid");
        if (testId) return `[data-testid="${testId}"]`;
        const aria = el.getAttribute("aria-label");
        if (aria) return `${el.tagName.toLowerCase()}[aria-label="${aria}"]`;

        const parts = [];
        let cur = el;
        while (cur && cur.nodeType === 1 && cur !== document.body && parts.length < 4) {
          let sel = cur.tagName.toLowerCase();
          const parent = cur.parentElement;
          if (parent) {
            const siblings = Array.from(parent.children).filter(
              (c) => c.tagName === cur.tagName,
            );
            if (siblings.length > 1) {
              sel += `:nth-of-type(${siblings.indexOf(cur) + 1})`;
            }
          }
          parts.unshift(sel);
          cur = cur.parentElement;
        }
        return parts.join(" > ");
      }

      document.addEventListener(
        "mouseover",
        (e) => {
          if (!picking || bar.contains(e.target)) return;
          if (lastOutline) lastOutline.el.style.outline = lastOutline.prev;
          lastOutline = { el: e.target, prev: e.target.style.outline };
          e.target.style.outline = "2px solid #c85a32";
        },
        true,
      );

      document.addEventListener(
        "click",
        (e) => {
          if (!picking || bar.contains(e.target)) return;
          e.preventDefault();
          e.stopPropagation();
          const selector = buildSelector(e.target);
          status.textContent = `Picked: ${selector}`;
          window.__devreportPickedSelector({
            selector,
            tag: e.target.tagName.toLowerCase(),
          });
        },
        true,
      );
    });
  });

  await page.goto(job.targetUrl, { waitUntil: "domcontentloaded" });
  await attemptAutoLogin(page, job.loginCredentials);

  if (job.submitMode === "auto_fill_only") {
    await page.evaluate(mountFillBarScript).catch(() => {});
  }
  emit({ type: "ready", url: page.url() });

  await new Promise((resolve) => {
    context.on("close", resolve);
  });

  emit({ type: "closed" });
}

async function fillElementWithValue(page, locator, actionType, value) {
  await locator.scrollIntoViewIfNeeded({ timeout: 5000 });
  await locator.click({ timeout: 5000 });
  await page.waitForTimeout(200);

  switch (actionType) {
    case "fill":
      await locator.fill(value ?? "", { timeout: 5000 });
      break;
    case "type":
      await locator.type(value ?? "", { delay: 10, timeout: 10000 });
      break;
    case "select":
      await locator.selectOption(value ?? "", { timeout: 5000 });
      break;
    case "click":
      break;
    case "rich_text": {
      const contentEditable = await locator.getAttribute("contenteditable", { timeout: 5000 });
      if (contentEditable === "true" || contentEditable === "") {
        const selectAllShortcut = process.platform === "darwin" ? "Meta+a" : "Control+a";
        await page.keyboard.press(selectAllShortcut);
        await page.keyboard.press("Backspace");
        await page.keyboard.insertText(value ?? "");
      } else {
        await locator.fill(value ?? "", { timeout: 5000 });
      }
      break;
    }
    default:
      await locator.fill(value ?? "", { timeout: 5000 });
      break;
  }
}

async function ensureTaigaDescriptionEditor(page) {
  const descContainer = page.locator("section.duty-content tg-item-wysiwyg").first();
  if ((await descContainer.count()) === 0) return null;

  const descEditor = descContainer.locator('.ck-editor__editable[contenteditable="true"]').first();
  if (!(await descEditor.isVisible().catch(() => false))) {
    // Taiga keeps Description in read mode until the rendered wysiwyg block is clicked.
    const readView = descContainer.locator(".js-wysiwyg-html, .wysiwyg, .editor").first();
    if (await readView.isVisible().catch(() => false)) {
      await readView.click();
      await descEditor.waitFor({ state: "visible", timeout: 3000 }).catch(() => {});
    }
  }

  return (await descEditor.isVisible().catch(() => false)) ? descEditor : null;
}

async function applySteps(page, steps, preferLastFocused = false) {
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];

    // On Taiga detail pages, always target the top Description editor rather than Comments or stale focus.
    if (i === 0) {
      const taigaDescEditor = await ensureTaigaDescriptionEditor(page);
      if (taigaDescEditor) {
        await fillElementWithValue(page, taigaDescEditor, step.actionType, step.value);
        continue;
      }
    }

    // On generic pages, if user clicked a visible input/editor before pressing Fill Report Now, fill it.
    if (preferLastFocused && i === 0) {
      const hasFocused = await page.evaluate(() => {
        const el = window.__devreportLastFocused;
        if (!el || !document.contains(el)) return false;
        const resolved =
          el.closest && el.closest('[contenteditable="true"]')
            ? el.closest('[contenteditable="true"]')
            : el;
        const rect = resolved.getBoundingClientRect ? resolved.getBoundingClientRect() : null;
        if (!rect || rect.width === 0 || rect.height === 0) return false;
        const isEditableInput =
          resolved.tagName === "TEXTAREA" ||
          (resolved.tagName === "INPUT" && resolved.type !== "hidden" && resolved.type !== "submit") ||
          resolved.isContentEditable;
        if (!isEditableInput) return false;
        resolved.setAttribute("data-devreport-target", "1");
        return true;
      });

      if (hasFocused) {
        try {
          const focusedLoc = page.locator('[data-devreport-target="1"]').first();
          await focusedLoc.waitFor({ state: "visible", timeout: 2000 });
          await fillElementWithValue(page, focusedLoc, step.actionType, step.value);
          await page.evaluate(() => {
            const el = document.querySelector('[data-devreport-target="1"]');
            if (el) el.removeAttribute("data-devreport-target");
          });
          continue;
        } catch {
          await page
            .evaluate(() => {
              const el = document.querySelector('[data-devreport-target="1"]');
              if (el) el.removeAttribute("data-devreport-target");
            })
            .catch(() => {});
        }
      }
    }

    // Filter to visible elements so hidden template textareas do not shadow the active editor.
    const locator = page.locator(step.targetSelector).locator("visible=true").first();
    await locator.waitFor({ state: "visible", timeout: 5000 });
    await fillElementWithValue(page, locator, step.actionType, step.value);
  }
}

function mountFillBarScript() {
  if (document.getElementById("__devreport-fill-bar")) return;

  if (!window.__devreportFocusBound) {
    window.__devreportFocusBound = true;
    document.addEventListener(
      "focusin",
      (e) => {
        const barEl = document.getElementById("__devreport-fill-bar");
        if (barEl && barEl.contains(e.target)) return;
        const target =
          e.target && e.target.closest
            ? e.target.closest('[contenteditable="true"]') || e.target
            : e.target;
        window.__devreportLastFocused = target;
      },
      true,
    );
  }

  const bar = document.createElement("div");
  bar.id = "__devreport-fill-bar";
  bar.style.cssText =
    "position:fixed;bottom:16px;right:16px;z-index:2147483647;background:#18181b;color:#faf9f6;padding:10px 14px;border-radius:8px;font:12px/1.4 -apple-system,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,0.35);display:flex;align-items:center;gap:10px;";

  const btn = document.createElement("button");
  btn.textContent = "Fill Report Now";
  btn.style.cssText =
    "background:#c85a32;color:#fff;border:none;padding:7px 12px;border-radius:5px;cursor:pointer;font-weight:600;";

  const msg = document.createElement("span");
  msg.textContent = "Klik kolom/editor yang ingin diisi, lalu klik Fill Report Now.";

  btn.addEventListener("click", async (e) => {
    e.stopPropagation();
    btn.disabled = true;
    msg.textContent = "Filling report...";
    const res = await window.__devreportTriggerFill();
    btn.disabled = false;
    if (res && res.ok) {
      msg.textContent = "Report terisi! Silakan cek lalu klik Save manual.";
      btn.style.background = "#16a34a";
    } else {
      msg.textContent =
        (res && res.error) || "Klik dulu kolom input/editor yang ingin diisi.";
    }
  });

  bar.appendChild(btn);
  bar.appendChild(msg);
  document.body.appendChild(bar);
}

async function injectFillControlBar(page, steps) {
  await page.exposeFunction("__devreportTriggerFill", async () => {
    try {
      await applySteps(page, steps, true);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });

  await page.addInitScript(() => {
    const mount = () => {
      if (document.getElementById("__devreport-fill-bar") || !document.body) return;
      if (!window.__devreportFocusBound) {
        window.__devreportFocusBound = true;
        document.addEventListener(
          "focusin",
          (e) => {
            const barEl = document.getElementById("__devreport-fill-bar");
            if (barEl && barEl.contains(e.target)) return;
            const target =
          e.target && e.target.closest
            ? e.target.closest('[contenteditable="true"]') || e.target
            : e.target;
        window.__devreportLastFocused = target;
          },
          true,
        );
      }
      const bar = document.createElement("div");
      bar.id = "__devreport-fill-bar";
      bar.style.cssText =
        "position:fixed;bottom:16px;right:16px;z-index:2147483647;background:#18181b;color:#faf9f6;padding:10px 14px;border-radius:8px;font:12px/1.4 -apple-system,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,0.35);display:flex;align-items:center;gap:10px;";

      const btn = document.createElement("button");
      btn.textContent = "Fill Report Now";
      btn.style.cssText =
        "background:#c85a32;color:#fff;border:none;padding:7px 12px;border-radius:5px;cursor:pointer;font-weight:600;";

      const msg = document.createElement("span");
      msg.textContent = "Klik kolom/editor yang ingin diisi, lalu klik Fill Report Now.";

      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        btn.disabled = true;
        msg.textContent = "Filling report...";
        const res = await window.__devreportTriggerFill();
        btn.disabled = false;
        if (res && res.ok) {
          msg.textContent = "Report terisi! Silakan cek lalu klik Save manual.";
          btn.style.background = "#16a34a";
        } else {
          msg.textContent =
            (res && res.error) || "Klik dulu kolom input/editor yang ingin diisi.";
        }
      });

      bar.appendChild(btn);
      bar.appendChild(msg);
      document.body.appendChild(bar);
    };
    if (document.body) {
      mount();
    } else {
      window.addEventListener("DOMContentLoaded", mount);
    }
  });
}

async function runAutomation(job) {
  if (job.submitMode === "auto_submit" && !job.confirmed) {
    throw new Error("Explicit confirmation is required for auto_submit mode");
  }

  const context = await launchContext(job.userDataDir);
  const page = context.pages()[0] ?? (await context.newPage());

  if (job.submitMode === "auto_fill_only") {
    await injectFillControlBar(page, job.steps);
  }

  await page.goto(job.targetUrl, { waitUntil: "domcontentloaded" });
  await attemptAutoLogin(page, job.loginCredentials);

  if (job.submitMode === "auto_fill_only") {
    await page.evaluate(mountFillBarScript).catch(() => {});
  }

  if (job.loginCheckSelector) {
    await page.waitForSelector(job.loginCheckSelector, { timeout: 120000 });
  }

  if (job.submitMode === "auto_submit") {
    await applySteps(page, job.steps);
    if (job.submitSelector) {
      const submitBtn = page.locator(job.submitSelector).first();
      await submitBtn.waitFor({ state: "visible", timeout: 15000 });
      await submitBtn.click();
      await page.waitForTimeout(2000);
    }
    emit({ type: "completed", status: "submitted" });
    await context.close();
    return;
  }

  // Try immediate auto-fill if the target field is already visible; otherwise user can click Fill Report Now after login/opening a Kanban card.
  try {
    await applySteps(page, job.steps);
  } catch {
    // Keep browser open with the floating Fill Report Now bar.
  }

  emit({ type: "completed", status: "awaiting_manual_submit" });
  await new Promise((resolve) => {
    context.on("close", resolve);
  });
}

async function main() {
  const job = await readStdinJson();
  if (job.command === "open_and_pick") {
    await openAndPick(job);
  } else if (job.command === "run_automation") {
    await runAutomation(job);
  } else {
    throw new Error(`Unknown command: ${job.command}`);
  }
}

main().catch((err) => {
  emit({ type: "error", message: err.message || String(err) });
  process.exit(1);
});
