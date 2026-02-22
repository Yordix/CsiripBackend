import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const storePath = path.resolve(__dirname, "../../data/store.json");

function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function readStore() {
  const raw = fs.readFileSync(storePath, "utf8");
  return JSON.parse(stripBom(raw));
}

export function writeStore(data) {
  fs.writeFileSync(storePath, JSON.stringify(data, null, 2), "utf8");
}

export function mutateStore(mutator) {
  const current = readStore();
  const next = mutator(current) || current;
  writeStore(next);
  return next;
}
