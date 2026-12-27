const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { tmpdir } = require("node:os");
const { zipSync, strToU8 } = require("fflate");
const {
  documents,
  documentRequest,
  refersToCurrentDocument,
  requestsLocalReading,
  readFile,
} = require("../app/documents");
const { diagnostics } = require("../app/diagnostic-log");
const { latestRequest, latestWord } = require("../app/latest-word");
test("Read locally is a choice, not a request to choose another file", () => {
  assert(
    refersToCurrentDocument("Summarize the document. Choose Read Locally."),
  );
  assert(documentRequest("Can you choose Read locally?"));
  assert(documentRequest("Give me a summary about it."));
  assert(refersToCurrentDocument("Read it locally."));
  assert(
    latestRequest("Open the most recent Word file. Choose Read locally.").local,
  );
});
function temporary(t) {
  const dir = fs.mkdtempSync(path.join(tmpdir(), "desk-doc-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test("a spoken document choice can cancel or read, never authorize transmission", async () => {
  const {
    documentChoice,
    askDocumentChoice,
  } = require("../app/document-choice");
  for (const input of [
    "yes",
    "Send to Google",
    "don't read locally",
    "allow",
    "open Gemini and send it",
  ])
    assert.equal(documentChoice(input), null);
  assert.equal(documentChoice("Can you choose Read Locally?"), "local");
  assert.equal(documentChoice("Cancel."), "cancel");
  for (const [choice, response] of [
    ["local", 2],
    ["cancel", 0],
    ["gemini", 0],
    ["stop", 0],
  ]) {
    const controller = new AbortController();
    let reply,
      closed = false;
    const result = askDocumentChoice({
      signal: controller.signal,
      dialog: {
        showMessageBox: ({ signal }) =>
          new Promise((resolve) =>
            signal.addEventListener("abort", () => resolve({ response: 0 })),
          ),
      },
      listen: (cb) => {
        reply = cb;
        return () => {
          closed = true;
        };
      },
      options: {},
    });
    if (choice === "stop") controller.abort();
    reply(choice);
    const answer = await result;
    assert.equal(answer.response, response);
    assert.equal(answer.launch, choice === "gemini" ? "gemini" : undefined);
    assert(closed);
  }
});
test("a rate-limited summary offers bounded local highlights without another provider", async () => {
  const answer = await documents({
    input: "Give me a summary about it.",
    signal: new AbortController().signal,
    log() {},
    source: {
      name: "A.docx",
      text: Array.from(
        { length: 40 },
        (_, i) =>
          "Inspection " +
          i +
          " found missing protective equipment on the job site.",
      ).join("\n"),
    },
    google: async () => ({ key: "test" }),
    dialog: { showMessageBox: async () => ({ response: 1 }) },
    retryDelay: async () => {},
    send: async () => ({ ok: false, status: 429 }),
  });
  assert.match(answer, /local highlights/i);
  assert.match(answer, /protective equipment/);
  assert(answer.length < 1200);
});
function pdf() {
  const stream = "BT /F1 14 Tf 40 700 Td (Example PDF text) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream",
  ];
  let s = "%PDF-1.4\n",
    xref = "xref\n0 6\n0000000000 65535 f \n";
  objects.forEach((o, i) => {
    xref += String(s.length).padStart(10, "0") + " 00000 n \n";
    s += i + 1 + " 0 obj\n" + o + "\nendobj\n";
  });
  return (
    s +
    xref +
    "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" +
    s.length +
    "\n%%EOF"
  );
}
test("worker reads Word paragraphs, Excel sheets and PDF pages", async (t) => {
  const dir = temporary(t);
  for (const [name, data, match] of [
    [
      "a.docx",
      zipSync({
        "word/document.xml": strToU8(
          '<w:document xmlns:w="word"><w:p><w:r><w:t>Test &amp; sample</w:t></w:r></w:p><w:p><w:t>Last</w:t></w:p></w:document>',
        ),
      }),
      /Test & sample\nLast/,
    ],
    [
      "b.xlsx",
      zipSync({
        "xl/workbook.xml": strToU8(
          '<workbook xmlns:r="rel"><sheet name="Totals" r:id="rId1"/></workbook>',
        ),
        "xl/_rels/workbook.xml.rels": strToU8(
          '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
        ),
        "xl/sharedStrings.xml": strToU8("<sst><si><t>Sales</t></si></sst>"),
        "xl/worksheets/sheet1.xml": strToU8(
          '<worksheet><row><c r="A1" t="s"><v>0</v></c><c r="B1"><v>42</v></c></row></worksheet>',
        ),
      }),
      /Totals\nA1=Sales\tB1=42/,
    ],
    ["c.pdf", pdf(), /Page 1\nExample PDF text/],
  ]) {
    const file = path.join(dir, name);
    fs.writeFileSync(file, data);
    assert.match(await readFile(file, new AbortController().signal), match);
  }
});
test("local reading, cancellation and consent isolate file data", async () => {
  assert(documentRequest("Summarize this Word document"));
  assert(!documentRequest("Open Downloads"));
  for (const response of [0, 1, 2, 3]) {
    let sent = 0;
    const options = {
      input: response === 3 ? "Read file" : "Summarize file",
      dialog: {
        showOpenDialog: async () => ({ filePaths: ["secret.docx"] }),
        showMessageBox: async () => ({ response }),
      },
      read: async () => "sample",
      google: async () => ({ key: "test", model: "test" }),
      signal: new AbortController().signal,
      log: () => {},
      send: async (url, options) => {
        sent++;
        assert(!options.body.includes("secret"));
        assert(!JSON.parse(options.body).tools);
        return Response.json({
          choices: [{ message: { content: "summary" } }],
        });
      },
    };
    const reply = await documents(options);
    assert.equal(sent, Number(response !== 3));
    assert.equal(reply, response === 3 ? "Document 1\nsample" : "summary");
  }
});
test("an explicit Read Locally choice skips the modal consent prompt", async () => {
  let prompts = 0;
  let sent = 0;
  const reply = await documents({
    input: "Summarize this Word document and choose Read Locally",
    source: { name: "report.docx", text: "Private document text." },
    signal: new AbortController().signal,
    log() {},
    google: async () => ({ key: "must not be used" }),
    dialog: {
      showMessageBox: async () => {
        prompts++;
        return { response: 1 };
      },
    },
    send: async () => {
      sent++;
    },
  });
  assert.equal(requestsLocalReading("Please read it locally"), true);
  assert.equal(requestsLocalReading("Summarize this document"), false);
  assert.equal(prompts, 0);
  assert.equal(sent, 0);
  assert.equal(
    reply,
    "Local highlights (selected excerpts)\n\n• Private document text.",
  );
});
test("diagnostics drop arbitrary messages and paths", (t) => {
  const dir = temporary(t),
    log = diagnostics(dir);
  log("speech", "microphone", "80070005");
  log("document", "read", "secret.docx");
  log("speech", "private transcript");
  const text = fs.readFileSync(path.join(dir, "diagnostics.log"), "utf8");
  assert.match(text, /80070005/);
  assert.doesNotMatch(text, /secret|private/);
});

test("document picker cancellation and oversized extraction cannot upload anything", async () => {
  for (const mode of ["cancel", "stop", "offline"]) {
    const controller = new AbortController();
    let prompts = 0,
      sends = 0;
    const reply = await documents({
      input: "Summarize file",
      signal: controller.signal,
      log: () => {},
      dialog: {
        showOpenDialog: async () => ({
          canceled: mode === "cancel",
          filePaths: ["a.pdf"],
        }),
        showMessageBox: async () => {
          prompts++;
          return { response: 1 };
        },
      },
      read: async () => {
        if (mode === "stop") controller.abort();
        return mode === "large" ? "x".repeat(180001) : "test";
      },
      google: mode === "offline" ? null : async () => ({ key: "test" }),
      send: async () => {
        sends++;
      },
    });
    assert.equal(sends, 0);
    assert.equal(prompts, 0);
    if (["stop", "cancel"].includes(mode)) assert.equal(reply, "");
    else assert(reply);
  }
});

test("refersToCurrentDocument targets active singular document and skips multi-document compare", () => {
  assert.equal(refersToCurrentDocument("Summarize this Word document"), true);
  assert.equal(refersToCurrentDocument("Read the current PDF"), true);
  assert.equal(refersToCurrentDocument("Analyze the open report"), true);
  assert.equal(refersToCurrentDocument("Summarize the document"), true);
  assert.equal(refersToCurrentDocument("Read my Word document"), true);
  assert.equal(refersToCurrentDocument("Compare two documents"), false);
  assert.equal(refersToCurrentDocument("Summarize these documents"), false);
});

test("trusted active document source skips file chooser while preserving Google consent", async () => {
  let chooserCalls = 0;
  let consentCalls = 0;
  let sends = 0;
  const reply = await documents({
    input: "Summarize this Word document",
    source: { path: "C:\\Users\\demo\\report.docx", origin: "word" },
    signal: new AbortController().signal,
    log: () => {},
    dialog: {
      showOpenDialog: async () => {
        chooserCalls++;
        return { filePaths: [] };
      },
      showMessageBox: async () => {
        consentCalls++;
        return { response: 1 };
      },
    },
    read: async () => "Document body",
    google: async () => ({ key: "test", model: "test" }),
    send: async () => {
      sends++;
      return Response.json({
        choices: [{ message: { content: "Short summary" } }],
      });
    },
  });
  assert.equal(chooserCalls, 0);
  assert.equal(consentCalls, 0);
  assert.equal(sends, 1);
  assert.equal(reply, "Short summary");
});

test("summarizing the document uses the active Word source when DeskAlly owns foreground", async () => {
  assert.equal(documentRequest("Summarize the document"), true);
  assert.equal(refersToCurrentDocument("Summarize the document"), true);
  let chooserCalls = 0;
  const reply = await documents({
    input: "Summarize the document",
    source: { name: "Open report.docx", text: "Current Word contents." },
    signal: new AbortController().signal,
    log() {},
    google: async () => ({ key: "test", model: "test" }),
    dialog: {
      showOpenDialog: async () => {
        chooserCalls++;
        return { canceled: true, filePaths: [] };
      },
      showMessageBox: async () => ({ response: 1 }),
    },
    send: async () =>
      Response.json({
        choices: [{ message: { content: "A short summary." } }],
      }),
  });
  assert.equal(chooserCalls, 0);
  assert.equal(reply, "A short summary.");
});

test("document analysis retries a transient 429 without sending another consent request", async () => {
  let sends = 0;
  let prompts = 0;
  const codes = [];
  const answer = await documents({
    input: "Summarize this Word document",
    source: { name: "report.docx", text: "A short document." },
    signal: new AbortController().signal,
    log: (_area, code) => codes.push(code),
    google: async () => ({ key: "test", model: "test" }),
    dialog: {
      showMessageBox: async () => {
        prompts++;
        return { response: 1 };
      },
    },
    send: async () =>
      ++sends === 1
        ? { status: 429, ok: false, headers: { get: () => "0.001" } }
        : Response.json({ choices: [{ message: { content: "A summary." } }] }),
  });
  assert.equal(answer, "A summary.");
  assert.equal(prompts, 0);
  assert.equal(sends, 2);
  assert(codes.includes("retry"));
});

test("persistent Google rate limiting gives an honest local-text next step", async () => {
  let sends = 0;
  const answer = await documents({
    input: "Summarize this Word document",
    source: { name: "report.docx", text: "A short document." },
    signal: new AbortController().signal,
    log() {},
    google: async () => ({ key: "test", model: "test" }),
    dialog: { showMessageBox: async () => ({ response: 1 }) },
    retryDelay: async () => {},
    send: async () => {
      sends++;
      return { status: 429, ok: false, headers: { get: () => null } };
    },
  });
  assert.equal(sends, 3);
  assert.match(answer, /could not summarize/);
  assert.match(answer, /read the extracted text locally/);
  assert.doesNotMatch(answer, /Document 1\nA short document/);
});
test("long summaries are chunked and combined after one Google consent", async () => {
  let prompts = 0;
  const bodies = [];
  const answer = await documents({
    input: "Summarize this document",
    source: {
      name: "report.docx",
      text: "A useful sentence about operations.\n".repeat(6000),
    },
    signal: new AbortController().signal,
    log() {},
    google: async () => ({ key: "test", model: "test" }),
    dialog: { showMessageBox: async () => (prompts++, { response: 1 }) },
    send: async (_url, options) => {
      const body = JSON.parse(options.body);
      bodies.push(body);
      return Response.json({
        choices: [
          {
            message: {
              content: body.messages[1].content.includes(
                "Combine these partial",
              )
                ? "Combined summary"
                : "Partial summary",
            },
          },
        ],
      });
    },
  });
  assert.equal(prompts, 0);
  assert(bodies.length > 1);
  assert(bodies.every((body) => JSON.stringify(body).length < 14000));
  assert.equal(answer, "Combined summary");
});
test("latest Word selection skips sensitive filenames", async (t) => {
  const dir = temporary(t);
  fs.writeFileSync(path.join(dir, "report.docx"), "safe");
  for (const name of [
    "recovery-codes",
    "password",
    "credential",
    "secret",
    "backup-codes",
    "2fa",
    "seed",
    "private-key",
    "wallet",
    ".env",
  ])
    fs.writeFileSync(path.join(dir, name + ".docx"), "sensitive");
  const chosen = await latestWord(dir, { child: false });
  assert.equal(path.basename(chosen.path), "report.docx");
});

function officeRunner(calls) {
  return (_exe, args, options, callback) => ({
    stdin: {
      end(body) {
        const request = JSON.parse(body);
        calls.push({
          request,
          script: Buffer.from(args.at(-1), "base64").toString("utf16le"),
        });
        const result = {
          status: "ok",
          origin: "word",
          name: "Draft",
          identity: "private-identity",
          sheet: "Sheet1",
          selection: "secret selection",
          start: 1,
          end: 8,
          text: "Document content",
          sheets: [{ name: "Sheet1", index: 1 }],
          cells: [{ address: "A1", value: 3, formula: "=1+2" }],
        };
        callback(null, JSON.stringify(result));
      },
    },
  });
}
test("session context supports a follow-up without a chooser", async () => {
  const { documentFollowup } = require("../app/documents");
  let context;
  const options = {
    input: "Read this document",
    source: {
      origin: "word",
      name: "Draft",
      text: "Operations improved this year.",
    },
    signal: new AbortController().signal,
    log() {},
    onRead: (value) => (context = value),
  };
  await documents(options);
  assert.equal(context.name, "Draft");
  assert(context.updatedAt > 0);
  assert(documentFollowup("Why did that improve?", context));
  assert(!documentFollowup("Why did that improve?", null));
  const answer = await documents({
    ...options,
    input: "Explain the result",
    source: context,
    google: async () => ({ key: "test" }),
    dialog: { showOpenDialog: () => assert.fail("chooser") },
    send: async () =>
      Response.json({ choices: [{ message: { content: "An explanation." } }] }),
  });
  assert.equal(answer, "An explanation.");
});
test("Excel list switch and range reads do not ask for confirmation", async () => {
  const { officeRequest, officeAction } = require("../app/documents");
  for (const [input, action] of [
    ["list sheets", "list_sheets"],
    ["go to the first tab", "switch_sheet"],
    ["go to the second tab", "switch_sheet"],
    ["go to the Revenue tab", "switch_sheet"],
    ["read A1:B2", "read_range"],
  ]) {
    const calls = [];
    const request = officeRequest(input);
    assert.equal(request.action, action);
    await officeAction(request, {
      run: officeRunner(calls),
      confirm: () => assert.fail("confirmation"),
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].request.action, action);
  }
});
test("Excel writes and Word UndoRecord edits require fresh confirmation and never log secrets", async () => {
  const { officeAction } = require("../app/documents");
  for (const request of [
    { action: "write_cells", cells: [{ address: "A1", formula: "=1+2" }] },
    { action: "word_apply_edit", text: "secret replacement" },
  ]) {
    for (const allow of [false, true]) {
      const calls = [],
        logs = [];
      let confirmations = 0;
      await officeAction(request, {
        run: officeRunner(calls),
        confirm: async (preview) => {
          confirmations++;
          assert.equal(preview.name, "Draft");
          return allow;
        },
        log: (...args) => logs.push(args),
      });
      assert.equal(confirmations, 1);
      assert.equal(calls.length, allow ? 2 : 1);
      if (allow) {
        assert.equal(calls[1].request.confirmed, true);
        assert.equal(calls[1].request.identity, "private-identity");
        if (request.action === "word_apply_edit") {
          assert.match(calls[1].script, /StartCustomRecord/);
          assert.match(calls[1].script, /finally.*EndCustomRecord/);
          assert.equal(calls[1].request.selection, "secret selection");
        }
      }
      assert.doesNotMatch(
        JSON.stringify(logs),
        /secret|Draft|private-identity|A1/,
      );
    }
  }
});
test("Stop during Office confirmation prevents the write", async () => {
  const { officeAction } = require("../app/documents");
  const controller = new AbortController(),
    calls = [];
  await assert.rejects(
    officeAction(
      { action: "word_apply_edit", text: "replacement" },
      {
        signal: controller.signal,
        run: officeRunner(calls),
        confirm: async () => {
          controller.abort();
          return true;
        },
      },
    ),
  );
  assert.equal(calls.length, 1);
});
