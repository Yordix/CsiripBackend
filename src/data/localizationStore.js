import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const filePath = path.resolve(__dirname, "../../../frontend/src/i18n/translations.json");

function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function ensureFile() {
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify({ hu: {}, en: {} }, null, 2), "utf8");
  }
}

export function readLocalization() {
  ensureFile();
  const raw = fs.readFileSync(filePath, "utf8");
  return JSON.parse(stripBom(raw));
}

export function writeLocalization(data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
}

function setByPath(obj, dotPath, value) {
  const parts = dotPath.split(".").filter(Boolean);
  if (!parts.length) return;

  let cursor = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const part = parts[i];
    if (!cursor[part] || typeof cursor[part] !== "object" || Array.isArray(cursor[part])) {
      cursor[part] = {};
    }
    cursor = cursor[part];
  }

  cursor[parts[parts.length - 1]] = value;
}

export function upsertLocalizationEntry({ key, hu, en }) {
  const data = readLocalization();
  setByPath(data.hu, key, hu);
  setByPath(data.en, key, en);
  writeLocalization(data);
  return data;
}
