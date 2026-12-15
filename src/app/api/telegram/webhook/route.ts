import { getBot } from "@/bot";

export const maxDuration = 60;

export async function POST(request: Request) {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET;
  const received = request.headers.get("x-telegram-bot-api-secret-token");
  if (!expected || received !== expected) {
    return new Response("unauthorized", { status: 401 });
  }
  if (!process.env.TELEGRAM_BOT_TOKEN) {
    return new Response("bot not configured", { status: 500 });
  }
  const update = await request.json();
  const bot = await getBot();
  await bot.handleUpdate(update);
  return new Response("ok");
}
