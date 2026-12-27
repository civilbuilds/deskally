const { parentPort, workerData } = require("node:worker_threads");
const { unzipSync } = require("fflate");
const { DOMParser } = require("@xmldom/xmldom");
const all = (node, name) => Array.from(node.getElementsByTagNameNS("*", name));
const textRuns = (node) =>
  all(node, "t")
    .map((t) => t.textContent)
    .join("");
function office(bytes, kind) {
  let size = 0;
  const files = unzipSync(bytes, {
    filter(entry) {
      if (
        !(
          kind === "docx"
            ? /^word\/(document|header\d+|footer\d+|footnotes|endnotes)\.xml$/
            : /^xl\/(_rels\/workbook\.xml\.rels|(workbook|sharedStrings|worksheets\/sheet\d+)\.xml)$/
        ).test(entry.name)
      )
        return false;
      size += entry.originalSize;
      if (size > 16 * 1024 * 1024) throw Error("large");
      return true;
    },
  });
  function xml(name) {
    const raw = files[name];
    if (!raw) throw Error("invalid");
    const source = new TextDecoder("utf-8", { fatal: true }).decode(raw);
    if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw Error("invalid");
    return new DOMParser({
      onError: () => {
        throw Error("invalid");
      },
    }).parseFromString(source, "application/xml");
  }
  if (kind === "docx") {
    const main = "word/document.xml";
    return [main, ...Object.keys(files).filter((n) => n !== main)]
      .map((n) => all(xml(n), "p").map(textRuns).join("\n"))
      .join("\n");
  }
  const strings = files["xl/sharedStrings.xml"]
    ? all(xml("xl/sharedStrings.xml"), "si").map(textRuns)
    : [];
  const rels = new Map(
    all(xml("xl/_rels/workbook.xml.rels"), "Relationship").map((r) => [
      r.getAttribute("Id"),
      r.getAttribute("Target"),
    ]),
  );
  const output = [];
  let count = 0;
  for (const sheet of all(xml("xl/workbook.xml"), "sheet")) {
    if (["hidden", "veryHidden"].includes(sheet.getAttribute("state")))
      continue;
    const target = rels.get(sheet.getAttribute("r:id"));
    if (!target) throw Error("invalid");
    const name = target.startsWith("/") ? target.slice(1) : "xl/" + target;
    if (!/^xl\/worksheets\/sheet\d+\.xml$/.test(name)) continue;
    output.push("Sheet: " + sheet.getAttribute("name"));
    for (const row of all(xml(name), "row")) {
      const cells = [];
      for (const c of all(row, "c")) {
        const type = c.getAttribute("t");
        const value = all(c, "v")[0]?.textContent;
        const content =
          type === "inlineStr"
            ? textRuns(c)
            : type === "s"
              ? strings[Number(value)]
              : type === "b"
                ? value === "1"
                  ? "TRUE"
                  : "FALSE"
                : (value ?? all(c, "f")[0]?.textContent);
        if (!content) continue;
        count += content.length + 10;
        if (count > 500000)
          return output
            .concat(cells.join("\t"), "[Remaining cells omitted]")
            .join("\n");
        cells.push(c.getAttribute("r") + "=" + content);
      }
      if (cells.length) output.push(cells.join("\t"));
    }
  }
  return output.join("\n");
}
async function extract(bytes, kind) {
  let text;
  if (kind === "pdf") {
    const { extractText } = await import("unpdf");
    const result = await extractText(new Uint8Array(bytes), {
      mergePages: false,
    });
    text = result.text
      .map((s, i) => (s.trim() ? "Page " + (i + 1) + "\n" + s : ""))
      .join("\n");
  } else text = office(bytes, kind);
  text = text.trim();
  if (!text) throw Error("empty");
  if (text.length > 500000)
    text = text.slice(0, 500000) + "\n[Remaining text omitted]";
  return text;
}
if (parentPort && workerData?.deskDocument)
  extract(workerData.bytes, workerData.kind).then(
    (text) => parentPort.postMessage({ text }),
    (e) =>
      parentPort.postMessage({
        error: ["large", "empty"].includes(e.message) ? e.message : "invalid",
      }),
  );
module.exports = { extract };
