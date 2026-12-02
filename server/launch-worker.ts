import { fileURLToPath } from "node:url";
import path from "node:path";
import { db, home } from "./store.ts";

db.close();
const binary = process.env.OJ_JUDGE || fileURLToPath(new URL("../judge/build/catsilicide", import.meta.url));
process.execve!(path.resolve(binary), [binary, "worker", home], process.env as Record<string, string>);
