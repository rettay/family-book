// Read the skill's output locally. Never render report text as HTML.
const picker = document.querySelector("#genealogy-file");
const report = document.querySelector("#genealogy-report");

function renderAncestor(row) {
  if (!/^A-[1-9]\d*$/.test(row.id) ||
      !["title", "status", "confidence", "summary", "warmingEvidenceNeeded"]
        .every(key => typeof row[key] === "string")) throw new Error("Invalid ancestor");
  const details = document.createElement("details");
  const label = document.createElement("summary");
  label.textContent = [row.id, row.title, row.status, row.confidence].join(" · ");
  details.append(label);
  for (const text of [row.summary, row.warmingEvidenceNeeded]) {
    if (!text) continue;
    const paragraph = document.createElement("p");
    paragraph.textContent = text;
    details.append(paragraph);
  }
  return details;
}

picker.addEventListener("change", async () => {
  const file = picker.files[0];
  report.replaceChildren();
  if (!file) return;
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error("File too large");
    const { ancestors } = JSON.parse(await file.text());
    if (picker.files[0] !== file) return;
    if (!Array.isArray(ancestors) || !ancestors.length || ancestors.length > 4095)
      throw new Error("Invalid tree");
    report.replaceChildren(...ancestors.map(renderAncestor));
  } catch {
    if (picker.files[0] === file) report.textContent = picker.dataset.error;
  }
});
