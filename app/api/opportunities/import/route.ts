import { get } from "node:https";
import { lookup } from "node:dns";
import { greenhousePath, publicIPv4 } from "@/services/opportunities/jobSource";

export const runtime = "nodejs";
const host = "boards-api.greenhouse.io";

function fetchJob(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    // Keep the TLS hostname. Validate the actual connection address in the
    // socket lookup, with no second DNS resolution or pooled connection.
    const request = get({
      hostname: host, path, agent: false, family: 4, signal: AbortSignal.timeout(10000),
      headers: { Accept: "application/json" },
      lookup(name, _, done) {
        lookup(name, { family: 4 }, (error, address) => {
          if (error || !publicIPv4(address)) {
            done(error ?? new Error("Blocked address"), "", 4);
          } else {
            done(null, address, 4);
          }
        });
      },
    }, response => {
      response.on("error", reject);
      // Never follow redirects, even within the approved host.
      if (response.statusCode !== 200 || !response.headers["content-type"]?.startsWith("application/json")) {
        response.destroy();
        reject(new Error("Unexpected job response"));
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > 1024 * 1024) response.destroy(new Error("Job too large"));
        else chunks.push(chunk);
      });
      response.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    });
    request.on("error", reject);
  });
}

export async function POST(request: Request) {
  let path: string;
  try {
    const { url } = await request.json();
    if (typeof url !== "string" || url.length > 2048) throw new Error();
    path = greenhousePath(url);
  } catch {
    return Response.json({ error: "Use a public Greenhouse job link or paste the description below." }, { status: 400 });
  }
  try {
    const job = JSON.parse(await fetchJob(path));
    if (typeof job.content !== "string" || !job.content.trim() || !path.endsWith("/" + job.id)) throw new Error();
    return Response.json({
      company: typeof job.company_name === "string" ? job.company_name : "",
      title: typeof job.title === "string" ? job.title : "",
      location: typeof job.location?.name === "string" ? job.location.name : "",
      content: job.content,
      deadline: typeof job.application_deadline === "string" ? job.application_deadline : "",
    });
  } catch {
    return Response.json({ error: "Could not read this job. Paste the description below to continue." }, { status: 502 });
  }
}
