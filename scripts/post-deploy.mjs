import { execSync } from "node:child_process";

const args = process.argv.slice(2);
const envIdx = args.indexOf("--env");
const targetEnv = envIdx !== -1 ? args[envIdx + 1] : undefined;
const isStaging = targetEnv === "staging";
const dryRun = args.includes("--dry-run");

const dbName = isStaging ? "gencar-db-staging" : "gencar-db";
const envArg = targetEnv ? ` --env ${targetEnv}` : "";
const healthUrl = isStaging
  ? "https://gencar-v2-staging.smamalik33.workers.dev/api/health"
  : "https://gencar.my.id/api/health";

const migrateCmd = `npx wrangler d1 migrations apply ${dbName} --remote${envArg}`;
const seedCmd = `node --import tsx/esm server/seed.ts --remote${envArg}`;

function runStep(label, command) {
  console.log(`\n▶ [post-deploy] ${label}`);
  console.log(`  $ ${command}`);
  if (dryRun) return;
  execSync(command, {
    stdio: ["ignore", "inherit", "inherit"],
    env: { ...process.env, CI: "true" },
  });
}

async function verifyHealth() {
  console.log(`\n▶ [post-deploy] Cek health endpoint: ${healthUrl}`);
  if (dryRun) return;
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(healthUrl, { signal: AbortSignal.timeout(10000) });
      if (res.ok) {
        const body = await res.text();
        console.log(`✅ Health check OK (${res.status}): ${body.slice(0, 160)}`);
        return;
      }
      console.warn(`⚠️ Attempt ${attempt}/${maxAttempts} status ${res.status}`);
    } catch (err) {
      console.warn(`⚠️ Attempt ${attempt}/${maxAttempts} error: ${err?.message || err}`);
    }
    if (attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  console.warn("⚠️ Health check belum merespons 200, cek manual di dashboard Cloudflare.");
}

async function main() {
  console.log(`\n🚀 Menjalankan otomatisasi pasca-deploy (${isStaging ? "STAGING" : "PRODUCTION"}${dryRun ? " / DRY-RUN" : ""})...`);
  runStep(`Apply migrasi D1 (${dbName})`, migrateCmd);
  runStep(`Jalankan seed idempoten (${dbName})`, seedCmd);
  await verifyHealth();
  console.log("\n🎉 Semua skrip pasca-deploy selesai!\n");
}

main().catch((err) => {
  console.error("\n❌ Post-deploy gagal:", err?.message || err);
  process.exit(1);
});
