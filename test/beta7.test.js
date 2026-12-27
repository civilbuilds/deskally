const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { latestRequest, latestWord } = require("../app/latest-word");
const {
  resolveActiveWordDocument,
  documents,
  documentRequest,
  refersToCurrentDocument,
} = require("../app/documents");
test("the Downloads Documents child is distinct from the Windows Documents library", async (t) => {
  const root = await fs.mkdtemp(path.join(tmpdir(), "desk-latest-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const folder = path.join(root, "Documents");
  await fs.mkdir(folder);
  for (const [name, time] of [
    ["old.docx", 100],
    ["new.DOCX", 200],
    ["~$draft.docx", 300],
    ["backup_recovery-codes.docx", 340],
    ["script.docm", 400],
    ["other.docx.exe", 500],
  ]) {
    const file = path.join(folder, name);
    await fs.writeFile(file, "sample");
    await fs.utimes(file, time, time);
  }
  await fs.writeFile(path.join(root, "not-in-subfolder.docx"), "other");
  for (const input of [
    "open downloads folder, then open the documents, and open the latest word document.",
    "Go to Downloads, open the subfolder called Documents and open the most recent Word file.",
  ]) {
    const request = latestRequest(input);
    assert.equal(request.child, true);
    assert.equal(
      (await latestWord(root, request)).path,
      path.join(folder, "new.DOCX"),
    );
  }
  assert.equal(
    latestRequest("Open the latest downloaded Word document and summarize it")
      .summary,
    true,
  );
  assert.equal(
    latestRequest("Open the latest Word document in Downloads").child,
    false,
  );
  for (const input of [
    "Don't open the latest Word document",
    "Open the latest Word document and email it",
    "Open latest Word document in Documents",
    "Open the latest Word document in Downloads/private",
    "Open Downloads and delete latest Word document",
  ])
    assert.equal(latestRequest(input), null);
  const tie = path.join(folder, "tie.docx");
  await fs.writeFile(tie, "x");
  await fs.utimes(tie, 200, 200);
  await assert.rejects(latestWord(root, { child: true }), /same/);
});
test("an implicit latest Word request stays in the verified Explorer downloads subfolder", async () => {
  const { downloadsFolder } = require("../app/latest-word");
  const signal = new AbortController().signal;
  for (const [output, child] of [
    ["child", true],
    ["root", false],
    ["child\nroot", null],
    ["other", null],
  ]) {
    const result = await downloadsFolder(
      "C:\\Downloads",
      "42",
      signal,
      async (_file, args, options) => {
        assert.equal(options.env.DESKALLY_WINDOW, "42");
        assert.equal(options.windowsHide, true);
        assert(!args.join(" ").includes("C:\\Downloads"));
        return { stdout: output };
      },
    );
    assert.equal(result, child);
  }
});
test("Word phrasing and live text work without opening a picker, even when snapshots are unsaved or cloud-backed", async () => {
  for (const q of [
    "Please summarize the document I have open",
    "Summarize the document",
    "Read my Word document",
    "Summarize it",
    "Read my open Word document",
    "Can you summarize this?",
    "Summarize the currently open document",
  ]) {
    assert(documentRequest(q), q);
    assert(refersToCurrentDocument(q), q);
  }
  for (const q of [
    "Read a document",
    "Compare two files",
    "Summarize another file",
  ])
    assert(!refersToCurrentDocument(q));
  let consent = 0;
  const signal = new AbortController().signal;
  const source = await resolveActiveWordDocument({
    signal,
    run: (_exe, _args, _opts, done) =>
      done(
        null,
        JSON.stringify({
          name: "Draft.docx",
          text: "unsaved edits",
          status: "ok",
        }),
      ),
  });
  const answer = await documents({
    input: "Summarize it",
    source,
    signal,
    log() {},
    google: null,
    dialog: {
      showMessageBox: async () => {
        consent++;
        return { response: 2 };
      },
    },
  });
  assert.match(answer, /unsaved edits/);
  assert.equal(consent, 0);
});

test("Word OK hit on the lower edge centers on its native pixels, without snapping misses", async () => {
  const { Guard } = require("../app/controls/guard");
  const { controlMap } = require("../app/controls/map");
  const { gridPoint } = require("../app/pointer");
  const { windowsClick } = require("../app/input-guard");
  const bounds = { x: -2560, y: -720, width: 2560, height: 1440 };
  const ok = {
    id: "ok",
    role: "button",
    name: "OK",
    x: -1100,
    y: 150,
    width: 120,
    height: 36,
  };
  const items = controlMap({ window: "dialog", controls: [ok] }, bounds);
  const guard = new Guard({ access: { close() {} }, report: () => {} });
  guard.observation = { map: Promise.resolve(items) };
  const step = {
    action: "click",
    x: (1000 * 1520) / 2560,
    y: (1000 * 904) / 1440,
  };
  const center = await guard.centeredButton(step);
  const point = gridPoint(bounds, center);
  assert.deepEqual(point, { x: -1040, y: 168 });
  const encoded = windowsClick(point, [-2560, -720, 4480, 2160], 2, 1);
  assert.equal(Math.floor((encoded.readInt32LE(12) * 2160) / 65536) - 720, 168);
  const outside = { ...step, y: (1000 * 908) / 1440 };
  assert.equal(await guard.centeredButton(outside), outside);
  guard.observation.map = [...items, ...items];
  assert.equal(await guard.centeredButton(step), step);
});
test("one explicit latest-file command dispatches once, and Stop prevents opening", async (t) => {
  const { openLatest } = require("../app/latest-word");
  const root = await fs.mkdtemp(path.join(tmpdir(), "desk-open-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.writeFile(path.join(root, "sample.docx"), "x");
  const request = latestRequest(
    "Open the latest word document and summarize it",
  );
  const calls = [];
  const launch = async (p) => {
    calls.push(p);
    return "";
  };
  const controller = new AbortController();
  await openLatest(root, request, controller.signal, launch);
  controller.abort();
  await assert.rejects(
    openLatest(root, request, controller.signal, launch),
    /aborted/,
  );
  assert.deepEqual(calls, [path.join(root, "sample.docx")]);
});
