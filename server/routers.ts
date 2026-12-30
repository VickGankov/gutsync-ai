import { foodWeek } from "@shared/foodWeek";
import { firstTriggerProgress } from "../shared/triggerProgress";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { invokeLLM } from "./_core/llm";
import { storagePut, storageDelete, avatarKeyFromUrl } from "./storage";
import { ENV } from "./_core/env";
import { isDemoAccount } from "./demoAccount";
import { LEGAL_VERSION } from "@shared/legal";
import { checkBirthDate } from "@shared/profileStats";
import bcrypt from "bcrypt";
import { hasFeature, founderCodeMatches, type GatedFeature } from "@shared/plans";
import { confirmationFor, type FinishedChallenge } from "@shared/triggerConfirm";
import { gutScore, trackingStreak } from "@shared/gutScore";
import { OFFER_VERSION } from "@shared/launch";
import { getLaunchAvailability, partnersEnabled } from "./offers";
import { currentBill, cancelWeb, startCheckout, abandon, openOrder } from "./billing";
import { billingConfigured, stripe } from "./stripe";
import { z } from "zod";
import { nanoid } from "nanoid";
import {
  createMeal,
  saveFoodFiber,
  createWaistLog, getWaistLogs, deleteWaistLog,
  getSupplements, addSupplement, archiveSupplement, getSupplementLogs, setSupplementTaken,
  setSupplementDose, setUserAvatar, getSupplementHistory, getLabResults, exportUserData, setUserSensitivities, getNotificationPrefs, saveNotificationPrefs, addScheduleHistory, getScheduleHistory, getVials, addVial, setVialFinished, deleteVial, getCompoundEnds, setCompoundEnded, saveSubscription, getSubscriptions, deleteSubscription, addLabResults, updateLabResult, renameLabMarker, deleteLabResult,
  updateMeal,
  deleteMeal,
  getMealsByUser,
  getMealsInRange, getWeekChecks,
  createSymptom,
  createSymptoms,
  getSymptomsByUser,
  updateSymptomFields,
  deleteSymptom,
  getFoodFactsByKeys, getProductCache, saveProductCache,
  saveFoodFacts,
  upsertCorrelation,
  getCorrelationsByUser,

  getSubscription,
  getEntitlement,
  claimFounder,
  redeemInviteCode,
  recordTermsAcceptance,
  deleteUserAccount,
  setBirthDate,
  upsertSubscription,
  cancelSubscription,
  getTodayScanCount,
  incrementScanCount,
  listScanEvents,
  getScanHistory,
  getReintroChallenges,
  getActiveReintroChallenge,
  createReintroChallenge,
  updateReintroCheckIns,
  finishReintroChallenge,
  getFitnessProfile,
  upsertFitnessProfile,
  createWeightLog,
  deleteWeightLog,
  createIntakeLog,
  deleteIntakeLog,
  createLiftLog,
  deleteLiftLog,
  getFitnessDataInRange,
  createDose, getDosesByUser, updateDose, deleteDose, getDoseSchedules, setDoseSchedule, deleteAllDoseData,
} from "./db";
import {
  REINTRO_GROUPS,
  assessChallenge,
  currentChallengeDay,
  type ReintroCheckIn,
} from "@shared/reintro";
import { buildFitnessSummary, DAY_MS } from "./fitness";
import { findProduct } from "./productLookup";
import { LOOKBACK_DAYS, loadTriggerMeals, loadTriggers, getOrCreateExplanation, triggerKey } from "./triggerInsights";
import { ofMeals, pct } from "../shared/triggers";
import { SITES, compoundKey, fmtMg } from "../shared/dose";
import { CUSTOM_LABEL_MAX, CUSTOM_LABEL_MIN, cleanCustomLabel, isCustomSymptomType } from "../shared/customSymptom";
import { POSITIVE_SYMPTOM_TYPES } from "../shared/today";
import { checkOnset } from "../shared/onset";
import { CALORIE_TARGET_MAX, CALORIE_TARGET_MIN } from "../shared/calories";
import { calorieInsights } from "../shared/calorieInsights";
import { minGapDays, describeSchedule, parseSchedule, type Schedule } from "../shared/doseSchedule";
import { googleConfigured } from "./googleAuth";
import { pushConfigured, vapidPublicKey, sendToUser } from "./reminders";
import { cleanSensitivities } from "../shared/sensitivities";
import { DEFAULT_MEAL_TIMES, isValidTime, isValidTimeZone, normalizeTimes } from "../shared/reminders";
import { buildRuns, matchExisting, normalizeMarker, type Run } from "../shared/labs";
import { dateKeyOf } from "../shared/weekly";
import { extractLabs, pdfToText } from "./labExtract";
import { analyzeWithCache, identifyFoods, identifyFoodsFromText, lookupFoodFacts, ensureFoodSeed, readLabelImage, applyLabelToFoods } from "./foodAnalysis";
import { classifyIngredients } from "../shared/ingredients";
import { TRPCError } from "@trpc/server";
import type { MealFood } from "../drizzle/schema";


function getRequestBaseUrl(req: { protocol?: string; headers?: Record<string, string | string[] | undefined>; get?: (name: string) => string | undefined }) {
  const origin = req.get?.('origin') || req.headers?.origin;
  if (typeof origin === 'string' && origin) return origin;

  const forwardedProto = req.headers?.['x-forwarded-proto'];
  const forwardedHost = req.headers?.['x-forwarded-host'];
  const host = forwardedHost || req.headers?.host;
  const proto = forwardedProto || req.protocol || 'https';

  if (typeof host === 'string') return `${Array.isArray(proto) ? proto[0] : proto}://${host}`;
  return undefined;
}

// ─── AI Food Analysis ───

async function analyzeFood(imageUrl: string): Promise<{
  foods: MealFood[];
  mealType: "breakfast" | "lunch" | "dinner" | "snack";
  summary: string;
}> {
  const result = await invokeLLM({
    messages: [
      {
        role: "system",
        content: `You are Triggerplate, a specialized food analysis assistant for people with IBS and gut health issues.
Analyze the food photo and return a JSON object with:
- foods: array of food items, each with { name, category, fodmap, hiddenIngredients, proteinGrams, calories, carbsGrams, fatGrams }
  - category: one of "protein", "carb", "fat", "vegetable", "fruit", "dairy", "grain", "other"
  - fodmap: one of "low", "moderate", "high" (based on Monash University FODMAP guidelines)
  - hiddenIngredients: array of likely hidden ingredients (e.g. garlic powder, onion, HFCS, wheat)
  - proteinGrams: your best estimate of grams of protein in the visible portion (number, 0 if negligible)
  - calories, carbsGrams, fatGrams: your best estimate of kcal and grams of carbohydrate and fat in the visible portion (use a nutrition label's numbers when one is legible)
- mealType: one of "breakfast", "lunch", "dinner", "snack" (infer from the food items)
- summary: a brief 1-sentence description of the meal

Be thorough about hidden ingredients that are common IBS triggers. Consider:
- Garlic and onion (in sauces, seasonings, dressings)
- High-fructose corn syrup (in breads, condiments)
- Wheat (in sauces, coatings)
- Lactose (in cream-based items)
- Sugar alcohols (in "sugar-free" items)`,
      },
      {
        role: "user",
        content: [
          { type: "text", text: "Analyze this meal photo for gut health tracking. Identify all foods, their FODMAP levels, and any likely hidden ingredients." },
          { type: "image_url", image_url: { url: imageUrl, detail: "auto" } },
        ],
      },
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "food_analysis",
        strict: true,
        schema: {
          type: "object",
          properties: {
            foods: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  name: { type: "string", description: "Name of the food item" },
                  category: {
                    type: "string",
                    enum: ["protein", "carb", "fat", "vegetable", "fruit", "dairy", "grain", "other"],
                  },
                  fodmap: {
                    type: "string",
                    enum: ["low", "moderate", "high"],
                  },
                  hiddenIngredients: {
                    type: "array",
                    items: { type: "string" },
                    description: "Likely hidden ingredients that could trigger IBS",
                  },
                  proteinGrams: {
                    type: "number",
                    description: "Estimated grams of protein in the visible portion",
                  },
                  calories: { type: "number", description: "Estimated kcal in the visible portion" },
                  carbsGrams: { type: "number", description: "Estimated grams of carbohydrate in the visible portion" },
                  fatGrams: { type: "number", description: "Estimated grams of fat in the visible portion" },
                },
                required: ["name", "category", "fodmap", "hiddenIngredients", "proteinGrams", "calories", "carbsGrams", "fatGrams"],
                additionalProperties: false,
              },
            },
            mealType: {
              type: "string",
              enum: ["breakfast", "lunch", "dinner", "snack"],
            },
            summary: { type: "string" },
          },
          required: ["foods", "mealType", "summary"],
          additionalProperties: false,
        },
      },
    },
  });

  const content = result.choices[0]?.message?.content;
  if (!content || typeof content !== "string") {
    throw new Error("AI analysis returned empty response");
  }
  return JSON.parse(content);
}

/** Fast path: identify foods, read facts from the shared cache, ask the AI only about new foods. */
async function analyzeMeal(imageUrl: string) {
  await ensureFoodSeed(saveFoodFacts);
  return analyzeWithCache(imageUrl, {
    identify: identifyFoods,
    lookup: lookupFoodFacts,
    getFacts: getFoodFactsByKeys,
    saveFacts: saveFoodFacts,
    saveFiber: saveFoodFiber,
    findProduct: name => findProduct(name, { get: getProductCache, save: saveProductCache }),
    legacy: analyzeFood,
  });
}

/** Same pipeline for a typed description: "2 eggs, toast with butter, coffee". */
async function analyzeMealText(text: string) {
  await ensureFoodSeed(saveFoodFacts);
  return analyzeWithCache(text, {
    identify: identifyFoodsFromText,
    lookup: lookupFoodFacts,
    getFacts: getFoodFactsByKeys,
    saveFacts: saveFoodFacts,
    saveFiber: saveFoodFiber,
    findProduct: name => findProduct(name, { get: getProductCache, save: saveProductCache }),
    // There is no single-call fallback for text: surface the real error instead.
    legacy: async () => { throw new Error("Could not analyze that description. Try again or add the items by hand."); },
  });
}

/** The person's UTC offset in minutes (Date#getTimezoneOffset), sent by the app on every request. 0 if absent or odd. */
export function tzFromRequest(req: { headers?: Record<string, unknown> } | undefined): number {
  const raw = Number(req?.headers?.["x-tz-offset"]);
  return Number.isInteger(raw) && raw >= -840 && raw <= 840 ? raw : 0;
}

/**
 * Throws when the user has used today's scans for their plan. Free users get FREE_LIMIT_REACHED (which opens the
 * upgrade prompt); founders and premium get a plain message. Returns true when scans are not counted (unlimited).
 */
async function enforceScanLimit(userId: number, tz = 0): Promise<boolean> {
  const ent = await getEntitlement(userId);
  if (ent.dailyLimit !== null) {
    const todayCount = await getTodayScanCount(userId, tz);
    if (todayCount >= ent.dailyLimit) {
      if (ent.plan === 'free') throw new TRPCError({ code: 'FORBIDDEN', message: `FREE_LIMIT_REACHED:${todayCount}` });
      throw new TRPCError({ code: 'FORBIDDEN', message: `You've used today's ${ent.dailyLimit} scans. They reset at midnight.` });
    }
  }
  return ent.unlimited;
}

/** Throws PREMIUM_REQUIRED:<feature> for free users once the paywall is on. */
async function requireFeature(userId: number, feature: GatedFeature): Promise<void> {
  if (!ENV.paywallEnabled) return;
  const { plan } = await getEntitlement(userId);
  if (!hasFeature(plan, feature, true)) throw new TRPCError({ code: 'FORBIDDEN', message: `PREMIUM_REQUIRED:${feature}` });
}

const labRowInput = z.object({
  marker: z.string().trim().min(1).max(60),
  value: z.number().finite().min(-1e9).max(1e9),
  unit: z.string().trim().min(1).max(24),
  refLow: z.number().finite().nullable().optional(),
  refHigh: z.number().finite().nullable().optional(),
  drawnOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().trim().max(200).optional(),
});

function cleanLabRow(r: z.infer<typeof labRowInput>, existing: string[] = []) {
  const today = new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10); // allow any timezone's "today"
  if (r.drawnOn > today) throw new TRPCError({ code: "BAD_REQUEST", message: "The draw date can't be in the future." });
  let refLow = r.refLow ?? null, refHigh = r.refHigh ?? null;
  if (refLow !== null && refHigh !== null && refLow > refHigh) { refLow = null; refHigh = null; }
  return { marker: matchExisting(normalizeMarker(r.marker), existing), value: r.value, unit: r.unit, refLow, refHigh, drawnOn: r.drawnOn, notes: r.notes || null };
}

// ─── Router ───

const testSentAt = new Map<number, number>();

/** The marker names this user already has, so new entries fold into them. */
async function existingMarkers(userId: number) {
  return Array.from(new Set((await getLabResults(userId)).map(r => r.marker)));
}


/** Remember when a compound's schedule changed so before/after comparisons have a date. Skips no-op saves. */
async function recordScheduleChange(userId: number, compound: string, next: Schedule) {
  const key = compoundKey(compound).slice(0, 80);
  const prev = (await getDoseSchedules(userId)).find(r => r.compoundKey === key);
  const description = describeSchedule(next);
  if (prev && describeSchedule(parseSchedule(prev)) === description) return;
  await addScheduleHistory(userId, { compoundKey: key, label: compound.slice(0, 80), description: description.slice(0, 80), effectiveAt: Date.now() });
}

const symptomInput = z.object({
  type: z.enum(["bloating", "abdominal_pain", "gas", "nausea", "fatigue", "headache", "diarrhea", "constipation", "acid_reflux", "vomiting", "low_appetite", "energy_boost", "better_digestion", "improved_mood", "better_sleep", "clearer_skin", "reduced_brain_fog", "injection_site_reaction", "dizziness", "racing_heart", "flushing", "water_retention", "joint_pain", "less_food_noise", "fewer_cravings", "better_recovery", "skin_sensitivity", "poor_sleep", "jitteriness", "other_symptom", "other_positive"]),
  customLabel: z.string().max(120).optional(),
  severity: z.number().int().min(1).max(5),
});

function symptomTime(at?: number) {
  const now = Date.now();
  const error = at === undefined ? null : checkOnset(at, now);
  if (error) throw new TRPCError({ code: "BAD_REQUEST", message: error });
  return Math.min(at ?? now, now);
}

function symptomRow(input: z.infer<typeof symptomInput>, userId: number, loggedAt: number) {
  const custom = isCustomSymptomType(input.type);
  const customLabel = custom ? cleanCustomLabel(input.customLabel) : null;
  if (custom && !customLabel) {
    throw new TRPCError({ code: "BAD_REQUEST", message: `Name it in ${CUSTOM_LABEL_MIN} to ${CUSTOM_LABEL_MAX} characters.` });
  }
  return {
    userId, type: input.type, customLabel, severity: input.severity,
    source: "manual" as const, loggedAt,
  };
}

const weekInput = z.object({
  timeZone: z.string().max(80).refine(zone => {
    try { new Intl.DateTimeFormat("en", { timeZone: zone }); return true; } catch { return false; }
  }),
  weeksAgo: z.number().int().min(0).max(3),
});

async function loadFoodWeek(userId: number, { timeZone, weeksAgo }: z.infer<typeof weekInput>) {
  const now = Date.now();
  const from = now - (15 + weeksAgo * 7) * 86_400_000;
  const [meals, checks] = await Promise.all([getMealsInRange(userId, from, now), getWeekChecks(userId, from, now)]);
  return foodWeek(meals.map(m => ({ id: m.id, loggedAt: m.loggedAt, foods: m.foods as MealFood[] })), checks, now, timeZone, weeksAgo);
}

export const appRouter = router({
  launchInfo: publicProcedure.query(async () => {
    const url = process.env.MAILERLITE_PUBLIC_FORM || "";
    const signup = process.env.ENABLE_CAPTURE === "true" && /^https:\/\/(?:[a-z0-9-]+\.)*(?:mailerlite\.com|mailerpage\.com|subscribepage\.io|subscribepage\.com|mailerlite\.io)\/[-a-zA-Z0-9_/.]+$/.test(url) ? url : null;
    return { signup, remaining: await getLaunchAvailability().catch(()=>null) };
  }),
  system: systemRouter,
  auth: router({
    /** Only fields the app needs. The full row holds the password hash, which must never reach the browser. */
    me: publicProcedure.query(opts => {
      const u = opts.ctx.user;
      return u ? { id: u.id, email: u.email, name: u.name, role: u.role, avatarUrl: u.avatarUrl ?? null, sensitivities: cleanSensitivities(u.sensitivities), isDemo: isDemoAccount(u), termsAccepted: u.termsVersion === LEGAL_VERSION && !!u.birthDate, hasPassword: !!u.password, birthDate: u.birthDate ?? null } : null;
    }),
    /** Which sign-in methods the server has set up, so the sign-in page only shows buttons that work. */
    providers: publicProcedure.query(() => ({ google: googleConfigured() })),
    registerEmail: publicProcedure.input(z.object({ email: z.string().email(), password: z.string().min(8), name: z.string().optional() })).mutation(async ({ input, ctx }) => {
      const { registerEmail } = await import('./emailAuth');
      const user = await registerEmail(input.email, input.password, input.name);
      const { sdk } = await import('./_core/sdk');
      const token = await sdk.createSessionToken(user.id.toString(), { name: user.name || '' });
      const opts = getSessionCookieOptions(ctx.req);
      ctx.res.cookie(COOKIE_NAME, token, { ...opts, maxAge: 365*24*60*60*1000 });
      return { success: true, user };
    }),
    loginEmail: publicProcedure.input(z.object({ email: z.string().email(), password: z.string() })).mutation(async ({ input, ctx }) => {
      const { loginEmail } = await import('./emailAuth');
      const user = await loginEmail(input.email, input.password);
      const { sdk } = await import('./_core/sdk');
      const token = await sdk.createSessionToken(user.id.toString(), { name: user.name || '' });
      const opts = getSessionCookieOptions(ctx.req);
      ctx.res.cookie(COOKIE_NAME, token, { ...opts, maxAge: 365*24*60*60*1000 });
      return { success: true, user };
    }),
    forgotPassword: publicProcedure
      .input(z.object({ email: z.string().email() }))
      .mutation(async ({ input, ctx }) => {
        const { requestPasswordReset } = await import('./emailAuth');
        await requestPasswordReset(input.email, getRequestBaseUrl(ctx.req));
        return { success: true } as const;
      }),
    resetPassword: publicProcedure
      .input(z.object({ token: z.string().min(1), newPassword: z.string().min(8) }))
      .mutation(async ({ input }) => {
        const { resetPasswordWithToken } = await import('./emailAuth');
        await resetPasswordWithToken(input.token, input.newPassword);
        return { success: true } as const;
      }),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),

  meals: router({
    list: protectedProcedure
      .input(z.object({ limit: z.number().min(1).max(1000).optional() }).optional())
      .query(async ({ ctx, input }) => {
        return getMealsByUser(ctx.user.id, input?.limit ?? 20);
      }),

    analyzePhoto: protectedProcedure
      .input(z.object({
        imageBase64: z.string(),
        mimeType: z.string().optional(),
        /** Optional photo of the ingredient label, analysed together with the food photo as one scan. */
        labelBase64: z.string().optional(),
        labelMimeType: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const unlimited = await enforceScanLimit(ctx.user.id, tzFromRequest(ctx.req));

        // Upload the photo and run the AI analysis at the same time.
        // The image is sent inline so the AI provider never has to fetch it from storage.
        const fileKey = `meals/${ctx.user.id}/${nanoid()}.jpg`;
        const imageBuffer = Buffer.from(input.imageBase64, "base64");
        const labelPromise = input.labelBase64
          ? readLabelImage(`data:${input.labelMimeType || "image/jpeg"};base64,${input.labelBase64}`).catch(() => null)
          : Promise.resolve(null);
        const [{ url: photoUrl }, analysis, label] = await Promise.all([
          storagePut(fileKey, imageBuffer, input.mimeType || "image/jpeg"),
          analyzeMeal(`data:${input.mimeType || "image/jpeg"};base64,${input.imageBase64}`),
          labelPromise,
        ]);
        const labelUsed = !!label && label.ingredients.length >= 2;
        if (label && analysis.foods?.length) analysis.foods = applyLabelToFoods(analysis.foods, label);

        // ── Reject if no food detected ──────────────────────────────
        if (!analysis.foods || analysis.foods.length === 0) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'NO_FOOD_DETECTED',
          });
        }

        // Increment scan usage for free-tier tracking
        if (!unlimited) {
          await incrementScanCount(ctx.user.id, "photo", tzFromRequest(ctx.req));
        }

        return {
          photoUrl,
          mealType: analysis.mealType,
          foods: analysis.foods,
          summary: analysis.summary,
          timings: analysis.timings ?? null,
          labelRead: input.labelBase64 ? labelUsed : null,
        };
      }),

    /** Typed meal description instead of a photo. Counts as one scan, like a photo. */
    analyzeText: protectedProcedure
      .input(z.object({ text: z.string().trim().min(2).max(600) }))
      .mutation(async ({ ctx, input }) => {
        const unlimited = await enforceScanLimit(ctx.user.id, tzFromRequest(ctx.req));
        const analysis = await analyzeMealText(input.text);
        if (!analysis.foods || analysis.foods.length === 0) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'NO_FOOD_DETECTED' });
        }
        if (!unlimited) await incrementScanCount(ctx.user.id, "text", tzFromRequest(ctx.req));
        return {
          photoUrl: null,
          mealType: analysis.mealType,
          foods: analysis.foods,
          summary: analysis.summary,
          timings: analysis.timings ?? null,
        };
      }),

    /** Read an ingredient label from a photo and classify its FODMAP triggers. Counts as one scan. */
    readLabel: protectedProcedure
      .input(z.object({ imageBase64: z.string(), mimeType: z.string().optional() }))
      .mutation(async ({ ctx, input }) => {
        const unlimited = await enforceScanLimit(ctx.user.id, tzFromRequest(ctx.req));
        const label = await readLabelImage(`data:${input.mimeType || "image/jpeg"};base64,${input.imageBase64}`);
        if (label.ingredients.length < 2) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'LABEL_NOT_READABLE' });
        }
        if (!unlimited) await incrementScanCount(ctx.user.id, "label", tzFromRequest(ctx.req));
        const verdict = classifyIngredients(label.ingredients);
        return {
          productName: label.productName || null,
          ingredients: label.ingredients,
          fodmap: verdict.fodmap,
          hiddenIngredients: verdict.triggers,
          proteinGrams: label.proteinGrams > 0 ? Math.round(label.proteinGrams) : null,
          allIngredients: label.ingredients,
        };
      }),

    logManual: protectedProcedure
      .input(z.object({
        mealType: z.enum(["breakfast", "lunch", "dinner", "snack"]),
        foods: z.array(z.object({
          name: z.string(),
          category: z.enum(["protein", "carb", "fat", "vegetable", "fruit", "dairy", "grain", "other"]),
          fodmap: z.enum(["low", "moderate", "high", "unknown"]),
          hiddenIngredients: z.array(z.string()),
          proteinGrams: z.number().min(0).max(500).optional(),
          fiberGrams: z.number().min(0).max(200).optional(),
          calories: z.number().min(0).max(5000).optional(),
          carbsGrams: z.number().min(0).max(1000).optional(),
          fatGrams: z.number().min(0).max(500).optional(),
          ingredients: z.array(z.string().max(160)).max(80).optional(),
          volumeMl: z.number().int().min(0).max(5000).optional(),
        })),
        notes: z.string().optional(),
        photoUrl: z.string().optional(),
        /** When it was eaten (ms). Defaults to now; must be in the past 30 days and not in the future. */
        loggedAt: z.number().int().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const now = Date.now();
        if (input.loggedAt !== undefined && (input.loggedAt > now + 5 * 60_000 || input.loggedAt < now - 30 * 86_400_000)) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'The time must be within the last 30 days and not in the future.' });
        }
        const mealId = await createMeal({
          userId: ctx.user.id,
          mealType: input.mealType,
          foods: input.foods,
          notes: input.notes ?? null,
          photoUrl: input.photoUrl,
          loggedAt: Math.min(input.loggedAt ?? now, now),
        });
        return { id: mealId };
      }),

    update: protectedProcedure
      .input(z.object({
        id: z.number(),
        mealType: z.enum(["breakfast", "lunch", "dinner", "snack"]).optional(),
        foods: z.array(z.object({
          name: z.string(),
          category: z.enum(["protein", "carb", "fat", "vegetable", "fruit", "dairy", "grain", "other"]),
          fodmap: z.enum(["low", "moderate", "high", "unknown"]),
          hiddenIngredients: z.array(z.string()),
          proteinGrams: z.number().min(0).max(500).optional(),
          fiberGrams: z.number().min(0).max(200).optional(),
          calories: z.number().min(0).max(5000).optional(),
          carbsGrams: z.number().min(0).max(1000).optional(),
          fatGrams: z.number().min(0).max(500).optional(),
          ingredients: z.array(z.string().max(160)).max(80).optional(),
          volumeMl: z.number().int().min(0).max(5000).optional(),
        })).optional(),
        notes: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        await updateMeal(ctx.user.id, input.id, {
          ...(input.mealType && { mealType: input.mealType }),
          ...(input.foods && { foods: input.foods }),
          ...(input.notes !== undefined && { notes: input.notes }),
        });
        return { success: true };
      }),

    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await deleteMeal(ctx.user.id, input.id);
        return { success: true };
      }),
  }),

  symptoms: router({
    list: protectedProcedure
      .input(z.object({ limit: z.number().min(1).max(1000).optional() }).optional())
      .query(async ({ ctx, input }) => {
        return getSymptomsByUser(ctx.user.id, input?.limit ?? 20);
      }),

    log: protectedProcedure
      .input(symptomInput.extend({
        source: z.enum(["manual"]).optional(),
        notes: z.string().optional(),
        loggedAt: z.number().int().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const row = symptomRow(input, ctx.user.id, symptomTime(input.loggedAt));
        return { id: await createSymptom({ ...row, notes: input.notes ?? null }) };
      }),

    logMany: protectedProcedure
      .input(z.object({
        entries: z.array(symptomInput).min(2).max(symptomInput.shape.type.options.length)
          .refine(items => new Set(items.map(item => item.type)).size === items.length,
            "Choose each symptom only once.")
          .refine(items => items.every(item => !POSITIVE_SYMPTOM_TYPES.has(item.type)),
            "Log positive changes separately."),
        loggedAt: z.number().int().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const loggedAt = symptomTime(input.loggedAt);
        const rows = input.entries.map(entry => symptomRow(entry, ctx.user.id, loggedAt));
        await createSymptoms(rows);
        return { count: rows.length, loggedAt };
      }),

    update: protectedProcedure
      .input(z.object({
        id: z.number().int(),
        severity: z.number().int().min(1).max(5).optional(),
        /** When it started. */
        loggedAt: z.number().int().optional(),
      }).refine(v => v.severity !== undefined || v.loggedAt !== undefined, { message: "Nothing to update" }))
      .mutation(async ({ ctx, input }) => {
        const now = Date.now();
        const onsetError = input.loggedAt === undefined ? null : checkOnset(input.loggedAt, now);
        if (onsetError) throw new TRPCError({ code: "BAD_REQUEST", message: onsetError });
        await updateSymptomFields(ctx.user.id, input.id, {
          ...(input.severity !== undefined ? { severity: input.severity } : {}),
          ...(input.loggedAt !== undefined ? { loggedAt: Math.min(input.loggedAt, now) } : {}),
        });
        return { success: true } as const;
      }),

    delete: protectedProcedure
      .input(z.object({ id: z.number().int() }))
      .mutation(async ({ ctx, input }) => {
        await deleteSymptom(ctx.user.id, input.id);
        return { success: true } as const;
      }),
  }),

  reintro: router({
    list: protectedProcedure.query(async ({ ctx }) => {
      return getReintroChallenges(ctx.user.id);
    }),

    start: protectedProcedure
      .input(z.object({
        foodGroup: z.enum(REINTRO_GROUPS),
        testFood: z.string().trim().min(1).max(100),
        doses: z.tuple([z.string().trim().min(1).max(40), z.string().trim().min(1).max(40), z.string().trim().min(1).max(40)]),
      }))
      .mutation(async ({ ctx, input }) => {
        // The first test is free for everyone, so a free user can reach one confirmed result of their own.
        if ((await getReintroChallenges(ctx.user.id)).length > 0) await requireFeature(ctx.user.id, "protocol");
        const active = await getActiveReintroChallenge(ctx.user.id);
        if (active) {
          throw new TRPCError({ code: "CONFLICT", message: "Finish or stop your current challenge before starting another." });
        }
        const id = await createReintroChallenge({ userId: ctx.user.id, ...input, startedAt: Date.now() });
        return { id };
      }),

    checkIn: protectedProcedure
      .input(z.object({
        id: z.number(),
        day: z.union([z.literal(1), z.literal(2), z.literal(3)]),
        severity: z.number().int().min(0).max(5),
        stressed: z.boolean(),
        poorSleep: z.boolean(),
        ateDose: z.boolean(),
        note: z.string().max(500).optional(),
        tzOffsetMinutes: z.number().int().min(-840).max(840).default(0),
      }))
      .mutation(async ({ ctx, input }) => {
        const challenge = await getActiveReintroChallenge(ctx.user.id);
        if (!challenge || challenge.id !== input.id) {
          throw new TRPCError({ code: "NOT_FOUND", message: "No active challenge with that id." });
        }
        const now = Date.now();
        const dueDay = currentChallengeDay(challenge.startedAt, now, input.tzOffsetMinutes);
        if (input.day > dueDay) {
          throw new TRPCError({ code: "BAD_REQUEST", message: `Day ${input.day} hasn't started yet.` });
        }
        const checkIn: ReintroCheckIn = {
          day: input.day,
          severity: input.severity,
          stressed: input.stressed,
          poorSleep: input.poorSleep,
          ateDose: input.ateDose,
          ...(input.note ? { note: input.note } : {}),
          loggedAt: now,
        };
        const checkIns = [...(challenge.checkIns ?? []).filter(c => c.day !== input.day), checkIn]
          .sort((a, b) => a.day - b.day);
        await updateReintroCheckIns(ctx.user.id, challenge.id, checkIns);

        // assessChallenge returns a result once all 3 days are in, or early on a reaction
        // (the dose is never increased after symptoms).
        const assessment = assessChallenge(checkIns);
        if (assessment) {
          await finishReintroChallenge(ctx.user.id, challenge.id, {
            status: "completed",
            outcome: assessment.outcome,
            toleratedDay: assessment.toleratedDay,
            lowConfidence: assessment.lowConfidence,
            finishedAt: now,
          });
        }
        return { assessment };
      }),

    abandon: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await finishReintroChallenge(ctx.user.id, input.id, {
          status: "abandoned", outcome: null, toleratedDay: null, lowConfidence: false, finishedAt: Date.now(),
        });
        return { success: true };
      }),
  }),

  profile: router({
    /** Foods the user says they suspect. Unknown keys are dropped. */
    /**
     * Required before using the app: date of birth (must be 18+) and agreement to the Terms and Privacy Policy.
     * An under-18 birth date deletes the just-created account (nothing is kept) and signs the person out.
     */
    acceptTerms: protectedProcedure
      .input(z.object({ birthDate: z.string().max(10), agreed: z.literal(true) }))
      .mutation(async ({ ctx, input }) => {
        const check = checkBirthDate(input.birthDate);
        if (check === "under18") {
          await deleteUserAccount(ctx.user.id);
          ctx.res.clearCookie(COOKIE_NAME, { ...getSessionCookieOptions(ctx.req), maxAge: -1 });
          throw new TRPCError({ code: "FORBIDDEN", message: "UNDER_18" });
        }
        if (check !== "ok") throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a valid date of birth." });
        await recordTermsAcceptance(ctx.user.id, LEGAL_VERSION, input.birthDate);
        return { success: true } as const;
      }),

    setBirthDate: protectedProcedure
      .input(z.object({ birthDate: z.string().max(10) }))
      .mutation(async ({ ctx, input }) => {
        const check = checkBirthDate(input.birthDate);
        if (check === "under18") throw new TRPCError({ code: "BAD_REQUEST", message: "You must be 18 or older to use Triggerplate." });
        if (check !== "ok") throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a valid date of birth." });
        await setBirthDate(ctx.user.id, input.birthDate);
        return { success: true } as const;
      }),


    /** Permanently deletes the account and all of its data. Needs the word DELETE and, for password accounts, the password. */
    deleteAccount: protectedProcedure
      .input(z.object({ confirm: z.string().max(20), password: z.string().max(200).optional() }))
      .mutation(async ({ ctx, input }) => {
        if (input.confirm.trim().toUpperCase() !== "DELETE") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Type DELETE to confirm." });
        }
        if (ctx.user.password) {
          if (!input.password || !(await bcrypt.compare(input.password, ctx.user.password))) {
            throw new TRPCError({ code: "UNAUTHORIZED", message: "That password is not correct." });
          }
        }
        const sub = await getSubscription(ctx.user.id);
        if (billingConfigured() && await openOrder(ctx.user.id)) throw new TRPCError({code:"BAD_REQUEST",message:"Close checkout in Plan & billing before deleting this account."});
        if (sub?.tier === "premium" && !(sub.expiresAt && sub.expiresAt < Date.now())) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Cancel your subscription first so you are not billed again, then delete your account." });
        }
        const keys = await deleteUserAccount(ctx.user.id);
        await Promise.all(keys.map(k => storageDelete(k)));
        ctx.res.clearCookie(COOKIE_NAME, { ...getSessionCookieOptions(ctx.req), maxAge: -1 });
        return { success: true } as const;
      }),

    setSensitivities: protectedProcedure
      .input(z.object({ keys: z.array(z.string().max(30)).max(20) }))
      .mutation(async ({ ctx, input }) => {
        const keys = cleanSensitivities(input.keys);
        await setUserSensitivities(ctx.user.id, keys);
        return { keys };
      }),

    /** All of the user's own logged data as one JSON document. */
    exportData: protectedProcedure.query(async ({ ctx }) => exportUserData(ctx.user.id)),

    /** Replace the profile photo. The browser sends a small square JPEG; we check it really is one before storing. */
    setAvatar: protectedProcedure
      .input(z.object({ imageBase64: z.string().max(400_000) }))
      .mutation(async ({ ctx, input }) => {
        const buf = Buffer.from(input.imageBase64, "base64");
        const isJpeg = buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
        if (!isJpeg || buf.length > 250_000) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "That photo couldn't be used. Try a different one." });
        }
        let url: string;
        try {
          ({ url } = await storagePut(`avatars/${ctx.user.id}/${nanoid()}.jpg`, buf, "image/jpeg"));
        } catch (e) {
          console.error("[profile.setAvatar] upload failed:", e);
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Couldn't save your photo. Try again in a moment." });
        }
        const oldKey = avatarKeyFromUrl(ctx.user.avatarUrl, ctx.user.id);
        await setUserAvatar(ctx.user.id, url);
        if (oldKey) await storageDelete(oldKey);
        return { avatarUrl: url };
      }),

    removeAvatar: protectedProcedure.mutation(async ({ ctx }) => {
      const oldKey = avatarKeyFromUrl(ctx.user.avatarUrl, ctx.user.id);
      await setUserAvatar(ctx.user.id, null);
      if (oldKey) await storageDelete(oldKey);
      return { success: true };
    }),
  }),

  supplement: router({
    /** The user's checklist with which items are checked on the given local dates. */
    list: protectedProcedure
      .input(z.object({ dateKeys: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).min(1).max(14) }))
      .query(async ({ ctx, input }) => {
        const [items, logs] = await Promise.all([getSupplements(ctx.user.id), getSupplementLogs(ctx.user.id, input.dateKeys)]);
        return {
          items: items.map(i => ({ id: i.id, name: i.name, dose: i.dose ?? null })),
          taken: logs.map(l => ({ supplementId: l.supplementId, dateKey: l.dateKey })),
        };
      }),

    add: protectedProcedure
      .input(z.object({ name: z.string().trim().min(1).max(60), dose: z.string().trim().max(40).optional() }))
      .mutation(async ({ ctx, input }) => {
        const existing = await getSupplements(ctx.user.id);
        if (existing.length >= 20) throw new TRPCError({ code: 'BAD_REQUEST', message: 'You can keep up to 20 supplements.' });
        if (existing.some(e => e.name.toLowerCase() === input.name.toLowerCase())) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'That one is already on your list.' });
        }
        const id = await addSupplement(ctx.user.id, input.name);
        if (input.dose) await setSupplementDose(ctx.user.id, id, input.dose);
        return { id };
      }),

    /** Optional free-text dose, e.g. "2000 IU". Empty clears it. If it was ticked today, today's record follows. */
    setDose: protectedProcedure
      .input(z.object({ id: z.number().int(), dose: z.string().trim().max(40), dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }))
      .mutation(async ({ ctx, input }) => {
        await setSupplementDose(ctx.user.id, input.id, input.dose || null, input.dateKey);
        return { success: true };
      }),

    remove: protectedProcedure
      .input(z.object({ id: z.number().int() }))
      .mutation(async ({ ctx, input }) => {
        await archiveSupplement(ctx.user.id, input.id);
        return { success: true };
      }),

    toggle: protectedProcedure
      .input(z.object({ id: z.number().int(), dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), taken: z.boolean() }))
      .mutation(async ({ ctx, input }) => {
        await setSupplementTaken(ctx.user.id, input.id, input.dateKey, input.taken);
        return { success: true };
      }),
  }),

  reminders: router({
    /** Settings plus whether the server can send at all, and how many devices this account has. */
    get: protectedProcedure.query(async ({ ctx }) => {
      const [prefs, subs] = await Promise.all([getNotificationPrefs(ctx.user.id), getSubscriptions(ctx.user.id)]);
      return {
        available: pushConfigured(),
        publicKey: vapidPublicKey(),
        devices: subs.length,
        prefs: prefs ?? { mealReminders: false, mealTimes: DEFAULT_MEAL_TIMES, symptomCheckins: false, doseReminders: false, doseReminderTime: "09:00", timeZone: "UTC" },
      };
    }),

    save: protectedProcedure
      .input(z.object({
        mealReminders: z.boolean(),
        mealTimes: z.array(z.string()).max(10),
        symptomCheckins: z.boolean(),
        doseReminders: z.boolean().optional(),
        doseReminderTime: z.string().optional(),
        timeZone: z.string().max(64),
      }))
      .mutation(async ({ ctx, input }) => {
        if (!isValidTimeZone(input.timeZone)) throw new TRPCError({ code: "BAD_REQUEST", message: "Unknown time zone." });
        if (input.mealTimes.some(t => !isValidTime(t))) throw new TRPCError({ code: "BAD_REQUEST", message: "Use times like 08:00." });
        const mealTimes = normalizeTimes(input.mealTimes);
        if (input.mealReminders && mealTimes.length === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "Add at least one reminder time." });
        if (input.doseReminderTime !== undefined && !isValidTime(input.doseReminderTime)) throw new TRPCError({ code: "BAD_REQUEST", message: "Use a time like 09:00." });
        const prev = await getNotificationPrefs(ctx.user.id);
        await saveNotificationPrefs(ctx.user.id, {
          mealReminders: input.mealReminders, mealTimes: mealTimes.length ? mealTimes : DEFAULT_MEAL_TIMES, symptomCheckins: input.symptomCheckins,
          doseReminders: input.doseReminders ?? prev?.doseReminders ?? false, doseReminderTime: input.doseReminderTime ?? prev?.doseReminderTime ?? "09:00",
          timeZone: input.timeZone,
        });
        return { success: true };
      }),

    subscribe: protectedProcedure
      .input(z.object({
        endpoint: z.string().url().max(600).startsWith("https://"),
        p256dh: z.string().min(1).max(200),
        auth: z.string().min(1).max(100),
      }))
      .mutation(async ({ ctx, input }) => {
        await saveSubscription(ctx.user.id, input);
        return { success: true };
      }),

    unsubscribe: protectedProcedure
      .input(z.object({ endpoint: z.string().max(600) }))
      .mutation(async ({ ctx, input }) => {
        await deleteSubscription(input.endpoint, ctx.user.id);
        return { success: true };
      }),

    /** Send a test notification to this account's devices, at most once every 15 seconds. */
    test: protectedProcedure.input(z.object({ resubscribed: z.boolean().optional() }).optional()).mutation(async ({ ctx, input }) => {
      if (!pushConfigured()) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Reminders aren't set up on the server yet." });
      const last = testSentAt.get(ctx.user.id) ?? 0;
      // One retry straight after the app re-registers this device is allowed without waiting.
      if (!input?.resubscribed && Date.now() - last < 15_000) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Wait a few seconds and try again." });
      testSentAt.set(ctx.user.id, Date.now());
      const devices = (await getSubscriptions(ctx.user.id)).length;
      const delivered = await sendToUser(ctx.user.id, { title: "Triggerplate test", body: "Notifications are working on this device.", url: "/profile", tag: "test" }, 300);
      return { delivered, devices };
    }),
  }),

  labs: router({
    list: protectedProcedure.query(async ({ ctx }) => getLabResults(ctx.user.id)),

    add: protectedProcedure
      .input(labRowInput)
      .mutation(async ({ ctx, input }) => {
        await requireFeature(ctx.user.id, "labs");
        await addLabResults(ctx.user.id, [cleanLabRow(input, await existingMarkers(ctx.user.id))]);
        return { success: true };
      }),

    /** Save the rows the user reviewed and confirmed from an imported report. */
    addMany: protectedProcedure
      .input(z.object({ rows: z.array(labRowInput).min(1).max(100) }))
      .mutation(async ({ ctx, input }) => {
        await requireFeature(ctx.user.id, "labs");
        const existing = await existingMarkers(ctx.user.id);
        const saved = await addLabResults(ctx.user.id, input.rows.map(r => cleanLabRow(r, existing)));
        return { saved };
      }),

    update: protectedProcedure
      .input(z.object({ id: z.number().int(), row: labRowInput }))
      .mutation(async ({ ctx, input }) => {
        await updateLabResult(ctx.user.id, input.id, cleanLabRow(input.row, await existingMarkers(ctx.user.id)));
        return { success: true };
      }),

    /** Rename a marker, or merge it into another one the user already has (e.g. "LDL" and "LDLC"). */
    renameMarker: protectedProcedure
      .input(z.object({ from: z.string().trim().min(1).max(60), to: z.string().trim().min(1).max(60) }))
      .mutation(async ({ ctx, input }) => {
        const to = normalizeMarker(input.to);
        if (to === input.from) return { success: true };
        await renameLabMarker(ctx.user.id, input.from, to);
        return { success: true, marker: to };
      }),

    delete: protectedProcedure
      .input(z.object({ id: z.number().int() }))
      .mutation(async ({ ctx, input }) => {
        await deleteLabResult(ctx.user.id, input.id);
        return { success: true };
      }),

    /** Read a report photo, screenshot or text PDF into draft rows. Nothing is saved and the file is not kept. Counts as one scan. */
    extract: protectedProcedure
      .input(z.object({ fileBase64: z.string().max(14_000_000), mimeType: z.string().max(60) }))
      .mutation(async ({ ctx, input }) => {
        await requireFeature(ctx.user.id, "labs");
        const unlimited = await enforceScanLimit(ctx.user.id, tzFromRequest(ctx.req));
        const isPdf = input.mimeType === "application/pdf";
        if (!isPdf && !/^image\/(jpeg|png|webp|heic|heif)$/.test(input.mimeType)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Upload a photo, screenshot or PDF of your report." });
        }
        let result;
        try {
          if (isPdf) {
            const text = await pdfToText(Buffer.from(input.fileBase64, "base64"));
            if (text.length < 40) {
              throw new TRPCError({ code: "BAD_REQUEST", message: "This PDF looks like a scan with no readable text. Upload a photo or screenshot of the results instead." });
            }
            result = await extractLabs({ kind: "text", text });
          } else {
            result = await extractLabs({ kind: "image", dataUrl: `data:${input.mimeType};base64,${input.fileBase64}` });
          }
        } catch (e) {
          if (e instanceof TRPCError) throw e;
          console.error("[labs.extract] failed:", e);
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Couldn't read that report. Try a clearer photo, or enter the values by hand." });
        }
        if (result.rows.length === 0) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "No numeric results found in that file. Try a clearer photo, or enter the values by hand." });
        }
        if (!unlimited) await incrementScanCount(ctx.user.id, "lab", tzFromRequest(ctx.req));
        // Fold names into markers the user already tracks, so a new report extends the same chart.
        const existing = await existingMarkers(ctx.user.id);
        return { ...result, rows: result.rows.map(r => ({ ...r, marker: matchExisting(r.marker, existing) })) };
      }),

    /** What the user was taking between two dates: supplement runs (with dose changes) and logged compound doses. */
    overlay: protectedProcedure
      .input(z.object({
        fromKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        toKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        tzOffsetMinutes: z.number().int().min(-840).max(840),
      }))
      .query(async ({ ctx, input }): Promise<{ runs: Run[] }> => {
        const [hist, doses] = await Promise.all([
          getSupplementHistory(ctx.user.id, input.fromKey, input.toKey),
          getDosesByUser(ctx.user.id, 1000),
        ]);
        const runs: Run[] = [];
        const bySupp = new Map<number, { dateKey: string; dose: string | null }[]>();
        for (const l of hist.logs) bySupp.set(l.supplementId, [...(bySupp.get(l.supplementId) ?? []), { dateKey: l.dateKey, dose: l.dose ?? null }]);
        bySupp.forEach((entries, id) => runs.push(...buildRuns(hist.names.get(id) ?? "Supplement", "supplement", entries, 3)));

        const byCompound = new Map<string, { label: string; entries: { dateKey: string; dose: string | null }[] }>();
        for (const d of doses) {
          const key = compoundKey(d.compound);
          const dateKey = dateKeyOf(d.loggedAt, input.tzOffsetMinutes);
          if (dateKey < input.fromKey || dateKey > input.toKey) continue;
          const g = byCompound.get(key) ?? { label: d.compound, entries: [] };
          g.entries.push({ dateKey, dose: fmtMg(d.doseMcg) });
          byCompound.set(key, g);
        }
        byCompound.forEach(g => runs.push(...buildRuns(g.label, "compound", g.entries, 21)));
        return { runs: runs.sort((a, b) => a.startOn.localeCompare(b.startOn)) };
      }),
  }),

  dose: router({
    list: protectedProcedure.query(async ({ ctx }) => {
      const [doses, schedules, history, vials, ends] = await Promise.all([getDosesByUser(ctx.user.id, 200), getDoseSchedules(ctx.user.id), getScheduleHistory(ctx.user.id), getVials(ctx.user.id), getCompoundEnds(ctx.user.id)]);
      return {
        doses,
        history: history.map(h => ({ compoundKey: h.compoundKey, label: h.label, description: h.description, effectiveAt: h.effectiveAt })),
        vials,
        ended: ends.map(e => ({ compoundKey: e.compoundKey, endedAt: e.endedAt })),
        schedules: schedules.map(s => ({ compound: s.compoundKey, intervalDays: s.intervalDays, kind: s.kind, weekdays: s.weekdays, cycleOn: s.cycleOn, cycleOff: s.cycleOff, cycleStart: s.cycleStart })),
      };
    }),

    log: protectedProcedure
      .input(z.object({
        compound: z.string().trim().min(1).max(80),
        doseMcg: z.number().int().min(1).max(50_000),
        site: z.enum(SITES).optional(),
        notes: z.string().max(500).optional(),
        loggedAt: z.number().int().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const now = Date.now();
        const at = input.loggedAt ?? now;
        if (at > now + 5 * 60_000 || at < now - 366 * 86_400_000) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Dose time must be within the last year and not in the future" });
        }
        const id = await createDose({
          userId: ctx.user.id,
          compound: input.compound,
          doseMcg: input.doseMcg,
          site: input.site ?? null,
          notes: input.notes?.trim() || null,
          loggedAt: at,
        });
        return { id };
      }),

    update: protectedProcedure
      .input(z.object({
        id: z.number().int(),
        compound: z.string().trim().min(1).max(80),
        doseMcg: z.number().int().min(1).max(50_000),
        site: z.enum(SITES).nullable(),
        notes: z.string().max(500).nullable(),
        loggedAt: z.number().int(),
      }))
      .mutation(async ({ ctx, input }) => {
        const now = Date.now();
        if (input.loggedAt > now + 5 * 60_000 || input.loggedAt < now - 5 * 366 * 86_400_000) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Dose time can't be in the future or more than 5 years ago" });
        }
        const ok = await updateDose(ctx.user.id, input.id, {
          compound: input.compound,
          doseMcg: input.doseMcg,
          site: input.site,
          notes: input.notes?.trim() || null,
          loggedAt: input.loggedAt,
        });
        if (!ok) throw new TRPCError({ code: "NOT_FOUND", message: "Dose not found" });
        return { success: true } as const;
      }),

    delete: protectedProcedure
      .input(z.object({ id: z.number().int() }))
      .mutation(async ({ ctx, input }) => {
        await deleteDose(ctx.user.id, input.id);
        return { success: true } as const;
      }),

    setInterval: protectedProcedure
      .input(z.object({ compound: z.string().trim().min(1).max(80), days: z.number().int().min(1).max(60) }))
      .mutation(async ({ ctx, input }) => {
        await recordScheduleChange(ctx.user.id, input.compound, { kind: "interval", days: input.days });
        await setDoseSchedule(ctx.user.id, compoundKey(input.compound).slice(0, 80), { kind: "interval", intervalDays: input.days });
        return { success: true } as const;
      }),

    /** Weekday or on/off cycle schedule. intervalDays keeps the smallest gap so older code still reads a sensible number. */
    setSchedule: protectedProcedure
      .input(z.object({
        compound: z.string().trim().min(1).max(80),
        schedule: z.discriminatedUnion("kind", [
          z.object({ kind: z.literal("interval"), days: z.number().int().min(1).max(60) }),
          z.object({ kind: z.literal("weekdays"), days: z.array(z.number().int().min(0).max(6)).min(1).max(7) }),
          z.object({ kind: z.literal("cycle"), on: z.number().int().min(1).max(60), off: z.number().int().min(0).max(60), start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
        ]),
      }))
      .mutation(async ({ ctx, input }) => {
        const s = input.schedule;
        const key = compoundKey(input.compound).slice(0, 80);
        await recordScheduleChange(ctx.user.id, input.compound, s.kind === "weekdays" ? { kind: "weekdays", days: Array.from(new Set(s.days)).sort((a, b) => a - b) } : s);
        if (s.kind === "interval") await setDoseSchedule(ctx.user.id, key, { kind: "interval", intervalDays: s.days });
        else if (s.kind === "weekdays") {
          const days = Array.from(new Set(s.days)).sort((a, b) => a - b);
          await setDoseSchedule(ctx.user.id, key, { kind: "weekdays", intervalDays: minGapDays({ kind: "weekdays", days }), weekdays: days.join(",") });
        } else {
          await setDoseSchedule(ctx.user.id, key, { kind: "cycle", intervalDays: minGapDays(s), cycleOn: s.on, cycleOff: s.off, cycleStart: s.start });
        }
        return { success: true } as const;
      }),

    /** A vial being worked through. The user chooses the beyond-use days; the app only counts down. */
    addVial: protectedProcedure
      .input(z.object({
        compound: z.string().trim().min(1).max(80),
        totalMcg: z.number().int().min(1).max(1_000_000),
        beyondUseDays: z.number().int().min(1).max(365),
        mixedAt: z.number().int().optional(),
        label: z.string().trim().max(60).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const now = Date.now();
        const mixedAt = input.mixedAt ?? now;
        if (mixedAt > now + 5 * 60_000 || mixedAt < now - 366 * 86_400_000) throw new TRPCError({ code: "BAD_REQUEST", message: "Mixed date must be within the last year and not in the future" });
        const id = await addVial(ctx.user.id, { compound: input.compound, totalMcg: input.totalMcg, mixedAt, beyondUseDays: input.beyondUseDays, label: input.label || null });
        return { id };
      }),

    finishVial: protectedProcedure
      .input(z.object({ id: z.number().int(), finished: z.boolean() }))
      .mutation(async ({ ctx, input }) => {
        const ok = await setVialFinished(ctx.user.id, input.id, input.finished ? Date.now() : null);
        if (!ok) throw new TRPCError({ code: "NOT_FOUND", message: "Vial not found" });
        return { success: true } as const;
      }),

    /** Finished with a compound (vial used up, protocol over): hides it and stops reminders. A newer dose revives it. */
    endCompound: protectedProcedure
      .input(z.object({ compound: z.string().trim().min(1).max(80), ended: z.boolean() }))
      .mutation(async ({ ctx, input }) => {
        await setCompoundEnded(ctx.user.id, compoundKey(input.compound), input.ended);
        return { success: true } as const;
      }),

    removeVial: protectedProcedure
      .input(z.object({ id: z.number().int() }))
      .mutation(async ({ ctx, input }) => {
        await deleteVial(ctx.user.id, input.id);
        return { success: true } as const;
      }),

    /** Deletes every logged dose and schedule. Cannot be undone. */
    deleteAll: protectedProcedure.mutation(async ({ ctx }) => {
      await deleteAllDoseData(ctx.user.id);
      return { success: true } as const;
    }),
  }),

  fitness: router({
    profile: protectedProcedure.query(async ({ ctx }) => {
      const p = await getFitnessProfile(ctx.user.id);
      return {
        proteinTargetG: p?.proteinTargetG ?? 150,
        waterTargetMl: p?.waterTargetMl ?? 3785,
        goalWeightLb: p?.goalWeightLb10 != null ? p.goalWeightLb10 / 10 : null,
        calorieTarget: p?.calorieTarget ?? null,
      };
    }),


    setProfile: protectedProcedure
      .input(z.object({
        proteinTargetG: z.number().int().min(20).max(500),
        waterTargetMl: z.number().int().min(500).max(10000),
        /** Omit to leave the goal alone; null clears it. */
        goalWeightLb: z.number().min(80).max(600).nullable().optional(),
        /** Omit to leave it alone; null clears it. */
        calorieTarget: z.number().int().min(CALORIE_TARGET_MIN).max(CALORIE_TARGET_MAX).nullable().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { goalWeightLb, calorieTarget, ...targets } = input;
        await upsertFitnessProfile(ctx.user.id, {
          ...targets,
          ...(goalWeightLb === undefined ? {} : { goalWeightLb10: goalWeightLb === null ? null : Math.round(goalWeightLb * 10) }),
          ...(calorieTarget === undefined ? {} : { calorieTarget }),
        });
        return { success: true };
      }),

    /** Premium: what the calorie data says about symptoms and weight. Empty until there is enough data. */
    calorieInsights: protectedProcedure
      .input(z.object({ tzOffsetMinutes: z.number().int().min(-840).max(840).default(0) }))
      .query(async ({ ctx, input }) => {
        await requireFeature(ctx.user.id, "calories");
        const now = Date.now();
        const from = now - 30 * DAY_MS;
        const [mealsData, symptomsData, fitnessData] = await Promise.all([
          getMealsInRange(ctx.user.id, from, now),
          getSymptomsByUser(ctx.user.id, 500),
          getFitnessDataInRange(ctx.user.id, from, now),
        ]);
        return calorieInsights({
          now, tzOffsetMinutes: input.tzOffsetMinutes,
          meals: mealsData.map(m => ({ mealType: m.mealType, foods: m.foods as MealFood[], loggedAt: m.loggedAt })),
          symptoms: symptomsData.filter(s => s.loggedAt >= from).map(s => ({ type: s.type, loggedAt: s.loggedAt })),
          weights: fitnessData.weights,
        });
      }),

    logWeight: protectedProcedure
      .input(z.object({ weightLb: z.number().min(50).max(800) }))
      .mutation(async ({ ctx, input }) => {
        const id = await createWeightLog(ctx.user.id, Math.round(input.weightLb * 10), Date.now());
        return { id };
      }),

    deleteWeight: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await deleteWeightLog(ctx.user.id, input.id);
        return { success: true };
      }),

    logIntake: protectedProcedure
      .input(z.object({
        kind: z.enum(["protein", "water"]),
        amount: z.number().int().min(1).max(5000),
      }))
      .mutation(async ({ ctx, input }) => {
        const id = await createIntakeLog(ctx.user.id, input.kind, input.amount, Date.now());
        return { id };
      }),

    deleteIntake: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await deleteIntakeLog(ctx.user.id, input.id);
        return { success: true };
      }),

    logLift: protectedProcedure
      .input(z.object({
        exercise: z.string().trim().min(1).max(100),
        weightLb: z.number().int().min(0).max(2000),
        reps: z.number().int().min(1).max(100),
        sets: z.number().int().min(1).max(20).optional(),
        notes: z.string().max(500).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const id = await createLiftLog(ctx.user.id, {
          exercise: input.exercise,
          weightLb: input.weightLb,
          reps: input.reps,
          sets: input.sets ?? 1,
          notes: input.notes ?? null,
          loggedAt: Date.now(),
        });
        return { id };
      }),

    deleteLift: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await deleteLiftLog(ctx.user.id, input.id);
        return { success: true };
      }),

    logWaist: protectedProcedure
      .input(z.object({ waistIn: z.number().min(15).max(80) }))
      .mutation(async ({ ctx, input }) => {
        const id = await createWaistLog(ctx.user.id, Math.round(input.waistIn * 10), Date.now());
        return { id };
      }),

    deleteWaist: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await deleteWaistLog(ctx.user.id, input.id);
        return { success: true };
      }),

    waists: protectedProcedure.query(async ({ ctx }) => {
      const rows = await getWaistLogs(ctx.user.id, Date.now() - 120 * DAY_MS);
      return rows.map(w => ({ id: w.id, waistIn: w.waistIn10 / 10, loggedAt: w.loggedAt }));
    }),

    summary: protectedProcedure
      .input(z.object({
        days: z.number().int().min(1).max(120).default(28),
        tzOffsetMinutes: z.number().int().min(-840).max(840).default(0),
      }))
      .query(async ({ ctx, input }) => {
        const now = Date.now();
        const fromTs = now - (input.days + 1) * DAY_MS;
        const [mealsData, fitnessData, profile] = await Promise.all([
          getMealsInRange(ctx.user.id, fromTs, now),
          getFitnessDataInRange(ctx.user.id, fromTs, now),
          getFitnessProfile(ctx.user.id),
        ]);
        const summary = buildFitnessSummary({
          now,
          days: input.days,
          tzOffsetMinutes: input.tzOffsetMinutes,
          meals: mealsData.map(m => ({ foods: m.foods as MealFood[], loggedAt: m.loggedAt })),
          intake: fitnessData.intake,
          weights: fitnessData.weights,
          lifts: fitnessData.lifts,
        });
        return {
          ...summary,
          targets: {
            proteinTargetG: profile?.proteinTargetG ?? 150,
            waterTargetMl: profile?.waterTargetMl ?? 3785,
            goalWeightLb: profile?.goalWeightLb10 != null ? profile.goalWeightLb10 / 10 : null,
            calorieTarget: profile?.calorieTarget ?? null,
          },
          recentIntake: fitnessData.intake.slice(0, 10),
          recentWeights: fitnessData.weights.slice(0, 10).map(w => ({ id: w.id, weightLb: w.weightLb10 / 10, loggedAt: w.loggedAt })),
          recentLifts: fitnessData.lifts.slice(0, 15),
        };
      }),
  }),

  insights: router({
    foodWeek: protectedProcedure.input(weekInput).query(async ({ ctx, input }) => {
      const premium = !ENV.paywallEnabled || hasFeature((await getEntitlement(ctx.user.id)).plan, "weekly", true);
      if (input.weeksAgo > 0 && !premium) throw new TRPCError({ code: "FORBIDDEN", message: "PREMIUM_REQUIRED:weekly" });
      const { current, previous, foods, pattern } = await loadFoodWeek(ctx.user.id, input);
      const snapshot = { start: current.start, end: current.end, meals: current.meals, mealDays: current.mealDays, checkDays: current.checkDays };
      return { snapshot, detail: premium ? { current, previous, foods, pattern: pattern ?? null } : null };
    }),
    explainWeek: protectedProcedure.input(weekInput).mutation(async ({ ctx, input }) => {
      await requireFeature(ctx.user.id, "weekly");
      const { pattern, current } = await loadFoodWeek(ctx.user.id, input);
      if (!pattern) throw new TRPCError({ code: "NOT_FOUND", message: "No qualifying food pattern for this week." });
      const explanation = await getOrCreateExplanation(ctx.user.id, pattern);
      return { week: current.start, key: triggerKey(pattern), explanation };
    }),

    correlations: protectedProcedure.query(async ({ ctx }) => {
      return getCorrelationsByUser(ctx.user.id);
    }),

    /** Triggers found by counting (no AI): see shared/triggers.ts. */
    triggers: protectedProcedure.query(async ({ ctx }) => {
      const [{ triggers, mealCount, symptomCount }, challenges] = await Promise.all([
        loadTriggers(ctx.user.id),
        getReintroChallenges(ctx.user.id),
      ]);
      return {
        mealCount, symptomCount, lookbackDays: LOOKBACK_DAYS,
        triggers: triggers.map(t => ({ ...t, key: triggerKey(t), confirmation: confirmationFor(t.names, challenges as FinishedChallenge[]) })),
      };
    }),

    /** The meals behind one comparison card, including meals with no symptom logged. */
    triggerMeals: protectedProcedure
      .input(z.object({ name: z.string().trim().min(1).max(120), symptom: z.string().trim().min(1).max(40) }))
      .query(async ({ ctx, input }) => ({ lookbackDays: LOOKBACK_DAYS, rows: await loadTriggerMeals(ctx.user.id, input.name, input.symptom) })),

    /** Where the person is on the way to a first confirmed trigger, and the one next step. */
    firstTrigger: protectedProcedure
      .input(z.object({ tzOffsetMinutes: z.number().int().min(-840).max(840).default(0) }).optional())
      .query(async ({ ctx, input }) => {
        const now = Date.now();
        const [found, challenges, meals, symptoms] = await Promise.all([
          loadTriggers(ctx.user.id, now),
          getReintroChallenges(ctx.user.id),
          getMealsInRange(ctx.user.id, now - 90 * 24 * 60 * 60 * 1000, now),
          getSymptomsByUser(ctx.user.id, 500),
        ]);
        return firstTriggerProgress({
          now,
          tzOffsetMinutes: input?.tzOffsetMinutes ?? 0,
          meals: meals.map(m => ({ loggedAt: m.loggedAt, foods: (m.foods as MealFood[]).map(f => ({ name: f.name })) })),
          symptoms: symptoms.map(s => ({ type: s.type, loggedAt: s.loggedAt })),
          triggers: found.triggers.map(t => ({ ...t, confirmation: confirmationFor(t.names, challenges as FinishedChallenge[]) })),
          challenges,
        });
      }),

    /** AI write-up for one trigger, built from the counts and cached until they change. */
    explain: protectedProcedure
      .input(z.object({ key: z.string().min(1).max(255) }))
      .mutation(async ({ ctx, input }) => {
        const { triggers } = await loadTriggers(ctx.user.id);
        const stat = triggers.find(t => triggerKey(t) === input.key);
        if (!stat) throw new TRPCError({ code: "NOT_FOUND", message: "That pattern is no longer in your data" });
        try {
          return await getOrCreateExplanation(ctx.user.id, stat);
        } catch (err) {
          console.error("[insights.explain] failed:", err instanceof Error ? err.message : err);
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Could not write the explanation right now" });
        }
      }),

    dashboard: protectedProcedure
      .input(z.object({ tzOffsetMinutes: z.number().int().min(-840).max(840).default(0) }).optional())
      .query(async ({ ctx, input }) => {
      const now = Date.now();
      const fortyEightHoursAgo = now - 48 * 60 * 60 * 1000;

      const [allMeals, recentMeals, allSymptoms, found, streakMeals] = await Promise.all([
        getMealsByUser(ctx.user.id, 50),
        getMealsInRange(ctx.user.id, fortyEightHoursAgo, now),
        getSymptomsByUser(ctx.user.id, 300),
        loadTriggers(ctx.user.id),
        getMealsInRange(ctx.user.id, now - 90 * 24 * 60 * 60 * 1000, now),
      ]);
      const top = found.triggers.find(t => t.status === "trigger");

      // Score from the last 7 days of symptoms only (shared/gutScore.ts); the streak counts real days with a log.
      const { score: gutHealthScore, symptomCount: scoreSymptomCount, trend: scoreTrend } = gutScore(allSymptoms, now);
      const streakDays = trackingStreak([...streakMeals.map(m => m.loggedAt), ...allSymptoms.map(s => s.loggedAt)], now, input?.tzOffsetMinutes ?? 0);

      return {
        gutHealthScore,
        scoreSymptomCount,
        scoreTrend,
        streakDays,
        totalMeals: allMeals.length,
        totalSymptoms: allSymptoms.length,
        recentMeals: recentMeals.slice(0, 5),
        recentSymptoms: allSymptoms.slice(0, 5),
        topCorrelation: top ? {
          trigger: top.names.join(" + "),
          hits: top.hits, exposures: top.exposures,
          symptom: top.symptom.replace(/_/g, " "),
          discoveredAt: top.lastHitAt,
          recommendation: `${ofMeals(top.hits, top.exposures)} with this were followed by ${top.symptom.replace(/_/g, " ")} (${pct(top.rate)}, vs ${pct(top.otherRate)} otherwise).`,
        } : null,

      };
    }),
  }),

  subscription: router({
    /** Get the current user's subscription status and scan usage. */
    status: protectedProcedure.query(async ({ ctx }) => {
      const tz = tzFromRequest(ctx.req);
      const now = Date.now();
      const dayMs = 86_400_000;
      const startOfToday = Math.floor((now - tz * 60_000) / dayMs) * dayMs + tz * 60_000;
      const [sub, todayScans, ent, events, history] = await Promise.all([
        getSubscription(ctx.user.id),
        getTodayScanCount(ctx.user.id, tz),
        getEntitlement(ctx.user.id),
        listScanEvents(ctx.user.id, startOfToday),
        getScanHistory(ctx.user.id, 7, tz),
      ]);
      return {
        tier: sub?.tier ?? 'free',
        plan: ent.plan,

        isPremium: ent.plan === 'premium',
        isFounder: ent.founderAt != null,
        isTester: ent.founderAt == null && ent.testerAt != null,
        paywallEnabled: ENV.paywallEnabled,
        billingEnabled: billingConfigured(),
        canManageBilling: !!sub?.stripeCustomerId,
        productId: sub?.productId ?? null,
        platform: sub?.platform ?? null,
        expiresAt: sub?.expiresAt ?? null,
        activatedAt: sub?.activatedAt ?? null,
        cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
        billingInterval: sub?.billingInterval ?? null,
        todayScans,
        /** Next local midnight: when today's scans reset. */
        scansResetAt: startOfToday + dayMs,
        /** Scans counted today, newest first, so the number can be checked against what was done. */
        scanEventsToday: events.map(e => ({ kind: e.kind, at: e.at })),
        scanHistory: history,
        dailyLimit: ent.dailyLimit,
        scansRemaining: ent.dailyLimit === null ? null : Math.max(0, ent.dailyLimit - todayScans),
      };
    }),

    /** Redeem the founding-member invite code. Founders get every feature and a higher daily scan limit. */
    redeemFounder: protectedProcedure
      .input(z.object({ code: z.string().trim().min(1).max(64) }))
      .mutation(async ({ ctx, input }) => {
        if (!ENV.founderCode || !founderCodeMatches(input.code, ENV.founderCode)) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: "That code isn't valid." });
        }
        const result = await claimFounder(ctx.user.id, ENV.founderLimit);
        if (result === 'full') throw new TRPCError({ code: 'BAD_REQUEST', message: 'All founding spots are taken.' });
        return { founder: true, alreadyFounder: result === 'already' };
      }),

    /**
     * Redeem an invite code (typed in Profile or arriving through an invite link). Codes live in the invite_codes
     * table; the old FOUNDER_CODE env var still works as a founder code.
     */
    redeemInvite: protectedProcedure
      .input(z.object({ code: z.string().trim().min(1).max(64) }))
      .mutation(async ({ ctx, input }) => {
        const r = await redeemInviteCode(ctx.user.id, input.code);
        if (r.status === 'ok' || r.status === 'already') {
          return { plan: r.plan, already: r.status === 'already' };
        }
        if (r.status === 'invalid' && ENV.founderCode && founderCodeMatches(input.code, ENV.founderCode)) {
          const legacy = await claimFounder(ctx.user.id, ENV.founderLimit);
          if (legacy === 'full') throw new TRPCError({ code: 'BAD_REQUEST', message: 'All founding spots are taken.' });
          return { plan: 'founder' as const, already: legacy === 'already' };
        }
        const message = r.status === 'full' ? 'That invite has no spots left.'
          : r.status === 'expired' ? 'That invite has expired.'
          : "That code isn't valid.";
        throw new TRPCError({ code: 'BAD_REQUEST', message });
      }),

    details: protectedProcedure.query(({ ctx }) => currentBill(ctx.user.id)),
    cancel: protectedProcedure.input(z.object({ confirm: z.literal(true) })).mutation(({ctx}) => cancelWeb(ctx.user.id,ctx.user.email)),
    offers: protectedProcedure.query(async ({ctx}) => {
      const [sub,order]=await Promise.all([getSubscription(ctx.user.id),openOrder(ctx.user.id)]);
      return { held:!!order, remaining:sub ? null : await getLaunchAvailability(), partners:!sub && partnersEnabled() };
    }),
    abandon: protectedProcedure.mutation(({ctx})=>abandon(ctx.user.id)),
    checkout: protectedProcedure
      .input(z.object({ interval: z.enum(["month", "year","founding","partner"]), consent:z.literal(true),version:z.literal(OFFER_VERSION), code:z.string().trim().max(48).optional() }))
      .mutation(async ({ ctx, input }) => {
        if (!billingConfigured()) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Payments aren't switched on yet." });
        const ent = await getEntitlement(ctx.user.id);
        if (ent.plan !== "free" || !ctx.user.birthDate || !ctx.user.termsAcceptedAt || !ctx.user.email || isDemoAccount(ctx.user)) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Check your plan before upgrading." });
        }
        return startCheckout(ctx.user.id,ctx.user.email,input.interval,input.code??"");
      }),

    /** Stripe's hosted page for cancelling, changing card or downloading receipts. */
    portal: protectedProcedure.mutation(async ({ ctx }) => {
      const sub = await getSubscription(ctx.user.id);
      if (!billingConfigured() || !sub?.stripeCustomerId) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "No paid subscription to manage." });
      const base = (process.env.APP_BASE_URL || getRequestBaseUrl(ctx.req) || "https://triggerplate.com").replace(/\/+$/, "");
      const session = await stripe().billingPortal.sessions.create({ customer: sub.stripeCustomerId, return_url: `${base}/profile` });
      return { url: session.url };
    }),
  }),

});

export type AppRouter = typeof appRouter;
