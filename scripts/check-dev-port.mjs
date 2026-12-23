import { createServer } from "node:net";

// A second IPv6 listener would make localhost resolve to different apps.
for (const host of ["127.0.0.1", "::1"]) {
  const probe = createServer();
  try {
    await new Promise((resolve, reject) => {
      probe.once("error", reject);
      probe.listen({ port: 3000, host, ipv6Only: host === "::1" }, resolve);
    });
  } catch (error) {
    if (host === "::1" && ["EAFNOSUPPORT", "EADDRNOTAVAIL"].includes(error.code)) continue;
    console.error("Polaris cannot start on localhost:3000 (" + error.code + "). Check the listener before retrying. No alternate port was selected.");
    process.exitCode = 1;
    break;
  } finally {
    if (probe.listening) probe.close();
  }
}
