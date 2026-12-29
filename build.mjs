import {cp, mkdir, readFile, readdir, rm, writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const url = (process.env.SUPABASE_URL || "").trim();
const key = (process.env.SUPABASE_PUBLISHABLE_KEY || "").trim();
if (Boolean(url) !== Boolean(key)) throw new Error("Configure SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY juntas.");
if (url && new URL(url).protocol !== "https:") throw new Error("Use a URL HTTPS do projeto Supabase.");
if (key && !key.startsWith("sb_publishable_")) {
  let role;
  try { role = JSON.parse(Buffer.from(key.split(".")[1], "base64url")).role; } catch {}
  if (role !== "anon") throw new Error("Use somente a chave pública publishable ou anon.");
}
await readFile("index.html");
await rm("dist", {recursive:true,force:true});
await mkdir("dist");
for (const item of await readdir(".", {withFileTypes:true})) {
  const webFile = item.isFile() && /\.(html|js|css|svg|png|ico|webp|jpg|avif|woff2?|webmanifest)$/.test(item.name);
  const webFolder = item.isDirectory() && ["assets","images","icons","fonts"].includes(item.name);
  if (webFile || webFolder) await cp(item.name, "dist/" + item.name, {recursive:webFolder});
}
// Vídeo e capa da hero moram codificados em texto no repo e são
// decodificados aqui para dist/assets, sem arquivo binário no Git.
await mkdir("dist/assets", {recursive:true});
for (const nome of ["hero-tour.mp4", "hero-tour.webm", "hero-poster.jpg", "og-adilielson.jpg", "og-adilielson-corretor-v2.jpg", "og-adilielson-corretor-v3.jpg", "og-locatario.jpg"]) {
  const codificado = await readFile(nome + ".b64", "utf8");
  await writeFile("dist/assets/" + nome, Buffer.from(codificado.replace(/\s/g, ""), "base64"));
}
await writeFile("dist/config.js", "window.IMOVIA_CONFIG = " + JSON.stringify({url,key}) + ";\n");
