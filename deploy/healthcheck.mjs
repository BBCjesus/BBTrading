import fs from "node:fs";
import https from "node:https";
import { ACCESS_COOKIE } from "../frontend/remote-access.ts";

const token = fs.readFileSync(`${process.env.BBTRADING_INSTANCE_ROOT}/config/access.token`, "utf8").trim();
// Verify the exact provisioned leaf certificate, even for a private LAN CA.
const expectedCert = fs.readFileSync(process.env.BBTRADING_TLS_CERT_FILE, "utf8");
const { X509Certificate } = await import("node:crypto");
const fingerprint = new X509Certificate(expectedCert).fingerprint256;
const response = await new Promise((resolve, reject) => {
  const request = https.get({ hostname: "127.0.0.1", port: Number(process.env.BBTRADING_UI_PORT), path: "/api/health", rejectUnauthorized: false, headers: { Cookie: `${ACCESS_COOKIE}=${token}` }, timeout: 5000 }, res => {
    if (res.socket.getPeerCertificate().fingerprint256 !== fingerprint) { res.destroy(); reject(new Error("Unexpected TLS certificate")); return; }
    let body = "";
    res.on("data", chunk => { body += chunk; });
    res.on("end", () => resolve({ status: res.statusCode, body }));
  });
  request.on("timeout", () => request.destroy(new Error("Health timeout")));
  request.on("error", reject);
});
if (response.status !== 200 || JSON.parse(response.body).ok !== true) process.exit(1);
