export function greenhousePath(input: string) {
  const url = new URL(input);
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      !["boards.greenhouse.io", "job-boards.greenhouse.io"].includes(url.hostname)) {
    throw new Error("Unsupported source");
  }
  const parts = /^\/([a-zA-Z0-9_-]{1,100})\/jobs\/([0-9]{1,16})\/?$/.exec(url.pathname);
  if (!parts) throw new Error("Expected a Greenhouse job link");
  return "/v1/boards/" + parts[1] + "/jobs/" + parts[2];
}

// Only DNS A records are used. Exclude special-purpose, shared, link-local,
// private, documentation, multicast and reserved space before opening a socket.
export function publicIPv4(address: string) {
  const octets = address.split(".");
  if (octets.length !== 4 || octets.some(part => !/^(0|[1-9]\d{0,2})$/.test(part) || +part > 255)) return false;
  const [a, b, c] = octets.map(Number);
  return a !== 0 && a !== 10 && a !== 127 && a < 224 &&
    !(a === 100 && b >= 64 && b <= 127) && !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) &&
    !(a === 192 && (b === 168 || (b === 0 && [0, 2].includes(c)) || (b === 88 && c === 99))) &&
    !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) &&
    !(a === 203 && b === 0 && c === 113);
}
