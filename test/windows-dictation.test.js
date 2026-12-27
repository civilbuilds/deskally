const test = require("node:test");
const assert = require("node:assert/strict");
const { dictate } = require("../app/windows-dictation");

test("Windows speech isolates capture and discards cancelled or failed results", async () => {
  for (const outcome of ["success", "error", "cancel"]) {
    const request = new AbortController();
    const result = await dictate(request.signal, (exe, args, options, done) => {
      assert.match(exe, /powershell\.exe$/i);
      assert.equal(options.signal, request.signal);
      assert.equal(options.windowsHide, true);
      assert.equal(options.env.OPENAI_API_KEY, undefined);
      if (outcome === "cancel") request.abort();
      done(outcome === "error" ? Error("failed") : null, " Hello 世界 ");
    });
    assert.equal(result, outcome === "success" ? "Hello 世界" : null);
  }
});

test("Windows speech reports only a sanitized stage and HRESULT", async () => {
  const events = [];
  await dictate(
    new AbortController().signal,
    (_exe, _args, _options, done) =>
      done(Error("private"), "", "DESKALLY microphone 80070005"),
    (...args) => events.push(args),
  );
  assert.deepEqual(events, [["microphone", "80070005"]]);
});
