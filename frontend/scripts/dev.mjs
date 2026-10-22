import { spawn, spawnSync } from "node:child_process";
import { X509Certificate, createPrivateKey } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const frontend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const certDirectory = path.join(process.env.LOCALAPPDATA ?? path.join(homedir(), "AppData", "Local"), "WebChangeRadar", "https");
const certificatePath = path.join(certDirectory, "localhost.pem");
const keyPath = path.join(certDirectory, "localhost.key");

try {
  if (process.platform !== "win32") throw new Error("Este comando usa os certificados do Windows. Consulte a execução manual no README.");
  if (Number(process.versions.node.split(".")[0]) < 22 || !process.allowedNodeEnvironmentFlags.has("--use-system-ca")) {
    throw new Error("Instale Node.js 22.19+ ou 24.6+ com suporte a --use-system-ca.");
  }
  if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0") throw new Error("Remova NODE_TLS_REJECT_UNAUTHORIZED=0: TLS deve permanecer ativo.");
  if (process.argv.includes("--check-runtime")) process.exit(0);
  const certificate = new X509Certificate(readFileSync(certificatePath));
  if (!certificate.checkHost("localhost") || !certificate.checkPrivateKey(createPrivateKey(readFileSync(keyPath))) ||
      Date.parse(certificate.validTo) <= Date.now() || Date.parse(certificate.validFrom) > Date.now()) {
    throw new Error("Certificado inválido, expirado ou sem chave correspondente.");
  }
  if (process.argv.includes("--check")) process.exit(0);
  const apiOrigin = process.env.API_ORIGIN ?? "https://localhost:7010";
  if (new URL(apiOrigin).protocol !== "https:") throw new Error("API_ORIGIN deve usar HTTPS.");
  const environment = {
    ...process.env,
    API_ORIGIN: apiOrigin,
    // This process and Next workers only; the caller's environment is untouched.
    NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --use-system-ca`.trim(),
  };
  // Validate Node -> API trust before starting Next. No bypass or extra CA file.
  const trust = spawnSync(process.execPath, ["-e", 'require("node:https").get(process.argv[1]+"/health",r=>{r.resume();process.exitCode=r.statusCode===200?0:1}).on("error",()=>{console.error("API HTTPS inacessível ou certificado não confiável.");process.exitCode=1})', apiOrigin],
    { env: environment, stdio: "inherit", timeout: 10000, windowsHide: true });
  if (trust.status !== 0) throw new Error("Inicie a API e verifique a confiança HTTPS antes do frontend.");
  const next = spawn(process.execPath, [path.join(frontend, "node_modules", "next", "dist", "bin", "next"), "dev",
    "--hostname", "localhost", "--port", process.env.WEBCHANGE_DEV_PORT ?? "3000", "--experimental-https",
    "--experimental-https-key", keyPath, "--experimental-https-cert", certificatePath],
    { cwd: frontend, env: environment, stdio: "inherit", windowsHide: true });
  next.on("error", () => { console.error("Não foi possível iniciar o Next.js."); process.exitCode = 1; });
  next.on("exit", (code) => { process.exitCode = code ?? 1; });
  process.on("SIGINT", () => next.kill("SIGINT"));
  process.on("SIGTERM", () => next.kill("SIGTERM"));
} catch (error) {
  console.error(`[WEB] ${error.code === "ENOENT" ? "Certificados ausentes." : error.message} Execute .\\setup-dev.ps1 na raiz para preparar HTTPS.`);
  process.exitCode = 1;
}
