import { Bot, session } from "grammy";
import { registerHandlers } from "./handlers";
import { initialSession, sessionStorage } from "./session";
import type { BotContext } from "./types";

export type { BotContext };

export function createBot() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not set");
  const bot = new Bot<BotContext>(token);
  bot.use(session({ initial: initialSession, storage: sessionStorage }));
  registerHandlers(bot);
  bot.catch((error) => {
    console.error("Telegram bot error", error.error);
  });
  return bot;
}

let starting: Promise<Bot<BotContext>> | null = null;

export function getBot() {
  if (!starting) {
    const bot = createBot();
    starting = bot.init().then(() => bot).catch((error) => {
      starting = null;
      throw error;
    });
  }
  return starting;
}
