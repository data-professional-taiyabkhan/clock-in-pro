export function log(message: string, source = "express") {
  const time = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  console.log(`${time} [${source}] ${message}`);
}
