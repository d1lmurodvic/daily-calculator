import { Telegraf, Markup, session } from "telegraf";
import { PrismaClient } from "@prisma/client";
import dotenv from "dotenv";

dotenv.config();

const bot = new Telegraf(process.env.BOT_TOKEN!);
const prisma = new PrismaClient();

const amounts = [
  "5000",
  "10000",
  "20000",
  "50000",
  "100000",
  "200000"
];

const categories = [
  "🍔 Food",
  "🚕 Transport",
  "🎮 Entertainment",
  "🛍 Shopping",
  "📚 Education",
  "💼 Work",
  "➕ Other"
];

interface SessionData {
  amount?: number;
  category?: string;
  waitingCustomAmount?: boolean;
  waitingDescription?: boolean;
  waitingDate?: boolean;
  waitingMonth?: boolean;
}

bot.use(session());

bot.start(async (ctx: any) => {
  ctx.session = {};

  await ctx.reply(
    "💰 Kunlik Sarf Hisob Botiga xush kelibsiz!",
    Markup.keyboard([
      ["➕ Ishlatilgan pul qo'shish"],
      ["📋 Ishlatilgan pulni ko'rish"],
      ["📊 Oylik Hisobot"]
    ]).resize()
  );
});

bot.hears("➕ Ishlatilgan pul qo'shish", async (ctx: any) => {
  const rows = [];

  for (let i = 0; i < amounts.length; i += 2) {
    rows.push([
      Markup.button.callback(`💸 ${Number(amounts[i]).toLocaleString()} so'm`, `amount_${amounts[i]}`),
      Markup.button.callback(`💸 ${Number(amounts[i + 1]).toLocaleString()} so'm`, `amount_${amounts[i + 1]}`)
    ]);
  }

  rows.push([
    Markup.button.callback("✍️ Boshqa summa", "custom_amount")
  ]);

  await ctx.reply(
    `📅 Bugungi sana: ${new Date().toLocaleDateString("en-GB")}\n\nIshlatilgan summani tanlang:`,
    Markup.inlineKeyboard(rows)
  );
});

bot.action(/amount_(.+)/, async (ctx: any) => {
  ctx.session.amount = Number(ctx.match[1]);

  await ctx.reply(
    "📂 Category tanlang:",
    Markup.inlineKeyboard(
      categories.map((c) => [Markup.button.callback(c, `cat_${c}`)])
    )
  );
});

bot.action("custom_amount", async (ctx: any) => {
  ctx.session.waitingCustomAmount = true;
  await ctx.reply("✍️ Aniq summani kiriting:");
});

bot.on("text", async (ctx: any, next) => {
  if (ctx.session.waitingCustomAmount) {
    const amount = Number(ctx.message.text.replace(/\s/g, ""));

    if (isNaN(amount)) {
      return ctx.reply("❌ Faqat son kiriting.");
    }

    ctx.session.amount = amount;
    ctx.session.waitingCustomAmount = false;

    return ctx.reply(
      "📂 Category tanlang:",
      Markup.inlineKeyboard(
        categories.map((c) => [Markup.button.callback(c, `cat_${c}`)])
      )
    );
  }

  if (ctx.session.waitingDescription) {
    const today = new Date().toLocaleDateString("en-GB");

    await prisma.expense.create({
      data: {
        telegramId: String(ctx.from.id),
        amount: ctx.session.amount!,
        category: ctx.session.category!,
        description: ctx.message.text,
        date: today
      }
    });

    ctx.session = {};

    return ctx.reply(
      `✅ Sizning sarflagan pulingiz ${today} sanaga saqlandi.`
    );
  }

  if (ctx.session.waitingDate) {
    const expenses = await prisma.expense.findMany({
      where: {
        telegramId: String(ctx.from.id),
        date: ctx.message.text
      }
    });

    if (!expenses.length) {
      ctx.session.waitingDate = false;
      return ctx.reply("❌ Bu sanada ma'lumot topilmadi.");
    }

    let total = 0;

    const text = expenses.map((e) => {
      total += e.amount;
      return `💸 ${e.amount.toLocaleString()} so'm -> ${e.description}`;
    }).join("\n");

    ctx.session.waitingDate = false;

    return ctx.reply(
      `📅 ${ctx.message.text} kuni xarajatlaringiz:\n\n${text}\n\n💹 Umumiy: ${total.toLocaleString()} so'm`
    );
  }

  if (ctx.session.waitingMonth) {
    const month = ctx.message.text.toLowerCase();

    const expenses = await prisma.expense.findMany({
      where: {
        telegramId: String(ctx.from.id)
      }
    });

    const filtered = expenses.filter(e =>
      e.date.toLowerCase().includes(month)
    );

    if (!filtered.length) {
      ctx.session.waitingMonth = false;
      return ctx.reply("❌ Bu oy uchun ma'lumot topilmadi.");
    }

    let total = 0;

    const categoriesMap: Record<string, number> = {};

    filtered.forEach((e) => {
      total += e.amount;

      if (!categoriesMap[e.category]) {
        categoriesMap[e.category] = 0;
      }

      categoriesMap[e.category] += e.amount;
    });

    const categoryText = Object.entries(categoriesMap)
      .map(([k, v]) => `${k}: ${v.toLocaleString()} so'm`)
      .join("\n");

    ctx.session.waitingMonth = false;

    return ctx.reply(
      `📊 Oylik Hisobot\n\n${categoryText}\n\n💰 Umumiy: ${total.toLocaleString()} so'm`
    );
  }

  return next();
});

bot.action(/cat_(.+)/, async (ctx: any) => {
  ctx.session.category = ctx.match[1];
  ctx.session.waitingDescription = true;

  await ctx.reply("📝 Nimaga ishlatganingizni yozing:");
});

bot.hears("📋 Ishlatilgan pulni ko'rish", async (ctx: any) => {
  await ctx.reply(
    "Kerakli bo'limni tanlang:",
    Markup.inlineKeyboard([
      [Markup.button.callback("📅 Bugungi sarf", "today_expense")],
      [Markup.button.callback("🗓 Boshqa kun", "other_day")]
    ])
  );
});

bot.action("today_expense", async (ctx: any) => {
  const today = new Date().toLocaleDateString("en-GB");

  const expenses = await prisma.expense.findMany({
    where: {
      telegramId: String(ctx.from.id),
      date: today
    }
  });

  if (!expenses.length) {
    return ctx.reply("❌ Bugun hali xarajat qo'shilmagan.");
  }

  let total = 0;

  const text = expenses.map((e) => {
    total += e.amount;
    return `💸 ${e.amount.toLocaleString()} so'm -> ${e.description}`;
  }).join("\n");

  await ctx.reply(
    `📅 Bugungi xarajatlaringiz:\n\n${text}\n\n💹 Umumiy: ${total.toLocaleString()} so'm`
  );
});

bot.action("other_day", async (ctx: any) => {
  ctx.session.waitingDate = true;
  await ctx.reply("📅 Sanani kiriting: 05/11/2026");
});

bot.hears("📊 Oylik Hisobot", async (ctx: any) => {
  ctx.session.waitingMonth = true;

  await ctx.reply(
    "📆 Oyni kiriting:\n\nMasalan: May"
  );
});

bot.launch();

console.log("✅ Bot ishga tushdi");
