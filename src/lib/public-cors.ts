/** CORS для ручек, которые вызывает лендинг. */
const LANDING_ORIGINS = ["https://qrstars.ru", "https://www.qrstars.ru", "http://localhost:4321", "http://127.0.0.1:4321"];

export function landingCorsHeaders(request: Request, methods = "GET, POST, OPTIONS") {
  const origin = request.headers.get("origin");
  return {
    "Access-Control-Allow-Origin": origin && LANDING_ORIGINS.includes(origin) ? origin : LANDING_ORIGINS[0],
    "Access-Control-Allow-Methods": methods,
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
    "Cache-Control": "no-store",
  };
}
